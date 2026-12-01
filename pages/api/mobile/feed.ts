import { apiHandler } from "@/server/api";
import { query } from "@/server/db";
import { getParent } from "@/server/parentAuth";
import { getParentDailyActivities } from "@/server/dailyActivities";
import { getParentEvents } from "@/server/parentScope";
import { processDueScheduledNotificationsThrottled } from "@/server/scheduledNotifications";
import { cached } from "@/server/cache";
import { ensureMonthlySchoolFeeInvoicesThrottled } from "@/server/schoolFeeBilling";

type ControlCentreStateRow = { state: Record<string, unknown> };

function listFromState(state: Record<string, unknown> | undefined, key: string) {
  const value = state?.[key];
  return Array.isArray(value) ? value : [];
}

export default apiHandler<Record<string, unknown>>(
  { methods: ["GET"], auth: false },
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const parent = await getParent(req);
    // Vercel Hobby only allows a daily cron. Mobile feed traffic acts as a
    // secure, tenant-scoped wake-up so due pushes are still delivered promptly
    // to every registered device without exposing the cron endpoint.
    await processDueScheduledNotificationsThrottled(parent.tenantId).catch(() => undefined);
    await ensureMonthlySchoolFeeInvoicesThrottled(parent.tenantId).catch(() => undefined);
    const data = await cached(`mobile-feed:${parent.tenantId}:${parent.id}`, 5, async () => {
      const [
      students,
      applications,
      academics,
      attendance,
      events,
      notifications,
      forms,
      dailyActivities,
      messages,
      controlCentre,
      newsletters,
      ] = await Promise.all([
      query(`SELECT s.id,s.name,s.date_of_birth::text AS "dateOfBirth",s.grade,s.class_name AS "className",s.attendance_rate::float AS "attendanceRate",s.enrollment_status AS "enrollmentStatus",s.branch_id AS "branchId",b.name AS "branchName"
             FROM students s JOIN branches b ON b.id=s.branch_id
             WHERE s.tenant_id=$1
               AND (
                 s.parent_account_id=$2
                 OR (
                   s.parent_account_id IS NULL
                   AND EXISTS (
                     SELECT 1 FROM applications a
                      WHERE a.id=s.application_id
                        AND a.tenant_id=s.tenant_id
                        AND a.parent_account_id=$2
                   )
                 )
               )
             ORDER BY s.created_at DESC`, [parent.tenantId,parent.id]),
      query(`SELECT a.id,a.reference,a.child_name AS "childName",a.current_grade AS "currentGrade",a.status,ap.branch_id AS "branchId",b.name AS "branchName",ap.preferred_start_date::text AS "preferredStartDate"
             FROM applications a LEFT JOIN application_preferences ap ON ap.application_id=a.id LEFT JOIN branches b ON b.id=ap.branch_id
             WHERE a.tenant_id=$1
               AND a.parent_account_id=$2
             ORDER BY a.created_at DESC`, [parent.tenantId,parent.id]),
      query(`SELECT ar.student_id AS "studentId",ar.subject,ar.term,ar.year,
                    ar.score::float AS score,ar.grade,ar.teacher_comment AS "teacherComment"
               FROM academic_records ar
               JOIN students s ON s.id=ar.student_id
              WHERE ar.tenant_id=$1
                AND (
                  s.parent_account_id=$2
                  OR (
                    s.parent_account_id IS NULL
                    AND EXISTS (
                      SELECT 1 FROM applications a
                       WHERE a.id=s.application_id
                         AND a.tenant_id=s.tenant_id
                         AND a.parent_account_id=$2
                    )
                  )
                )
              ORDER BY ar.year DESC,ar.term DESC,ar.subject ASC`, [parent.tenantId,parent.id]),
      query(`SELECT r.student_id AS "studentId",r.attendance_date::text AS date,r.status
               FROM attendance_registers r
               JOIN students s ON s.id=r.student_id
              WHERE r.tenant_id=$1
                AND (
                  s.parent_account_id=$2
                  OR (
                    s.parent_account_id IS NULL
                    AND EXISTS (
                      SELECT 1 FROM applications a
                       WHERE a.id=s.application_id
                         AND a.tenant_id=s.tenant_id
                         AND a.parent_account_id=$2
                    )
                  )
                )
              ORDER BY r.attendance_date DESC LIMIT 365`, [parent.tenantId,parent.id]),
      getParentEvents(parent),
      query(`SELECT n.id,n.title,n.body,n.data,n.created_at::text AS "createdAt",d.read_at::text AS "readAt"
             FROM mobile_notification_deliveries d JOIN mobile_notifications n ON n.id=d.notification_id
             WHERE d.parent_account_id=$1 ORDER BY n.created_at DESC LIMIT 100`, [parent.id]),
      query(`SELECT id,template_id AS "templateId",title,signed_at::text AS "signedAt",student_id AS "studentId",true AS completed
             FROM consent_form_completions WHERE tenant_id=$1 AND parent_account_id=$2 ORDER BY signed_at DESC`, [parent.tenantId,parent.id]),
      getParentDailyActivities(parent),
      query(`SELECT id,sender_type AS "senderType",sender_name AS "senderName",body,
                    read_at::text AS "readAt",created_at::text AS "createdAt"
               FROM parent_messages
              WHERE tenant_id=$1 AND parent_account_id=$2
              ORDER BY created_at ASC,id ASC LIMIT 200`, [parent.tenantId, parent.id]),
      query<ControlCentreStateRow>(
        `SELECT state FROM control_centre_state WHERE tenant_id=$1 LIMIT 1`,
        [parent.tenantId],
      ),
      query(`WITH parent_branches AS (
               SELECT DISTINCT s.branch_id AS id,b.name
                 FROM students s
                 JOIN branches b ON b.id=s.branch_id
                WHERE s.tenant_id=$1
                  AND (
                    s.parent_account_id=$2
                    OR (
                      s.parent_account_id IS NULL
                      AND EXISTS (
                        SELECT 1 FROM applications linked_application
                         WHERE linked_application.id=s.application_id
                           AND linked_application.tenant_id=s.tenant_id
                           AND linked_application.parent_account_id=$2
                      )
                    )
                  )
               UNION
               SELECT DISTINCT ap.branch_id AS id,b.name
                 FROM applications a
                 JOIN application_preferences ap ON ap.application_id=a.id
                 JOIN branches b ON b.id=ap.branch_id
                WHERE a.tenant_id=$1 AND a.parent_account_id=$2
             )
             SELECT n.id,n.title,n.body,n.audience,n.content,n.published_at::text AS "publishedAt"
               FROM newsletters n
              WHERE n.tenant_id=$1
                AND n.status='SENT'
                AND (
                  (n.branch_id IS NULL AND lower(trim(n.audience)) IN ('all campuses','all campus'))
                  OR n.branch_id IN (SELECT id FROM parent_branches)
                  OR (
                    n.branch_id IS NULL
                    AND EXISTS (
                      SELECT 1 FROM parent_branches pb
                       WHERE lower(trim(pb.name))=lower(trim(n.audience))
                    )
                  )
                )
              ORDER BY n.published_at DESC LIMIT 100`,[parent.tenantId,parent.id]),
    ]);
      const state = controlCentre.rows[0]?.state;
      const parentBranchNames = new Set(
        [...students.rows, ...applications.rows]
          .map((record) => String((record as { branchName?: string }).branchName ?? "").trim().toLowerCase())
          .filter(Boolean),
      );
      const gallery = listFromState(state, "albums").filter((album) => {
        if (!album || typeof album !== "object") return false;
        const branch = String((album as { branch?: string }).branch ?? "").trim().toLowerCase();
        return branch === "all campuses" || branch === "all campus" || parentBranchNames.has(branch);
      });
      return {
        applications: applications.rows, students: students.rows, events,
        notifications: notifications.rows, forms: forms.rows, dailyActivities,
        academics: academics.rows,
        attendance: attendance.rows,
        messages: messages.rows,
        homework: listFromState(state, "homeworkList"),
        newsletters: newsletters.rows,
        gallery,
      };
    });
    res.status(200).json({ ok: true, data });
  },
);
