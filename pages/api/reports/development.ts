import { apiHandler } from "@/server/api";
import { requireDashboardPermission } from "@/server/auth";
import { query } from "@/server/db";
import { learnerBand, reportColumns, reportGroups, reportInput, reportPeriod, type Report } from "@/server/developmentReports";
import { developmentReportPdf } from "@/server/developmentReportPdf";
import { AppError } from "@/server/errors";
import { requireTeacherScope, teacherCanAccessClass } from "@/server/teacherScope";

type Learner = { id: string; name: string; grade: string; className: string; branchId: string; branchName: string; dateOfBirth: string };

export default apiHandler<unknown>({ methods: ["GET", "PUT"], roles: ["PRINCIPAL", "TEACHER"] },
  async (req, res, { user }) => {
    const staff = user!;
    await requireDashboardPermission(staff, "Reports & analytics");
    const scope = await requireTeacherScope(staff);
    if (req.method === "GET" && req.query.history === "1") {
      const { rows } = await query<Omit<Learner, "dateOfBirth"> & {
        year: number; term: number; teacherName: string; savedAt: string;
      }>(`
        SELECT s.id,s.name,s.grade,s.class_name AS "className",s.branch_id AS "branchId",b.name AS "branchName",
               r.year,r.term,
               r.teacher_name AS "teacherName",r.updated_at::text AS "savedAt"
          FROM development_reports r
          JOIN students s ON s.id=r.student_id AND s.tenant_id=r.tenant_id
          JOIN branches b ON b.id=s.branch_id
         WHERE r.tenant_id=$1 AND r.term IN (2,4)
           AND ($2::uuid IS NULL OR s.branch_id=$2)
         ORDER BY r.updated_at DESC,r.year DESC,r.term DESC,s.id
      `, [staff.tenantId, scope?.branchId ?? staff.branchId ?? null]);
      res.status(200).json({ ok: true, data: rows.filter((row) => teacherCanAccessClass(scope, row.grade, row.className)) });
      return;
    }
    const input = req.method === "PUT" ? reportInput.parse(req.body) : null;
    const { year, term } = input ?? reportPeriod.parse(req.query);
    const studentId = input?.studentId ?? reportInput.shape.studentId.optional().parse(req.query.studentId);
    const download = !input && req.query.format === "pdf";
    if (download && !studentId) throw new AppError(400, "LEARNER_REQUIRED", "Choose a learner report to download.");
    const { rows } = await query<Learner>(`
      SELECT s.id,s.name,s.grade,s.class_name AS "className",s.branch_id AS "branchId",b.name AS "branchName",
             s.date_of_birth::text AS "dateOfBirth"
        FROM students s JOIN branches b ON b.id=s.branch_id
       WHERE s.tenant_id=$1 AND ($2::uuid IS NULL OR s.branch_id=$2)
         AND ($3::uuid IS NULL OR s.id=$3)
         AND (s.enrollment_status IN ('ENROLLED','ACTIVE') OR EXISTS (
           SELECT 1 FROM development_reports r
           WHERE r.tenant_id=s.tenant_id AND r.student_id=s.id AND r.year=$4 AND r.term=$5
         ))
       ORDER BY s.name,s.id
    `, [staff.tenantId, scope?.branchId ?? staff.branchId ?? null, studentId ?? null, year, term]);
    const learners = rows.filter((row) => teacherCanAccessClass(scope, row.grade, row.className));
    const { rows: saved } = await query<Report>(`
      SELECT ${reportColumns} FROM development_reports r
      WHERE r.tenant_id=$1 AND r.year=$2 AND r.term=$3 AND r.student_id=ANY($4::uuid[])
    `, [staff.tenantId, year, term, learners.map((learner) => learner.id)]);
    const reports = new Map(saved.map((report) => [report.studentId, report]));

    if (input) {
      const learner = learners[0];
      if (!learner) throw new AppError(404, "STUDENT_NOT_FOUND", "Choose a learner in your assigned campus and class.");
      const previous = reports.get(learner.id);
      if ((previous?.revision ?? null) !== input.revision) {
        throw new AppError(409, "REPORT_CHANGED", "Another user saved this report. Reload this term before saving.");
      }
      const band = previous?.band ?? learnerBand(learner.grade, learner.className);
      if (!band) throw new AppError(422, "REPORT_BAND_REQUIRED", "This learner needs a supported stage or grade.");
      const skillIds = new Set(reportGroups(term, band).flatMap((group) => group.skills.map((skill) => skill.id)));
      if (Object.keys(input.ratings).some((id) => !skillIds.has(id))) {
        throw new AppError(422, "INVALID_SKILL", "One or more skills are outside this report template.");
      }
      const result = await query<Report>(`
        INSERT INTO development_reports AS r
          (tenant_id,student_id,year,term,band,ratings,comments,days_absent,teacher_name)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)
        ON CONFLICT (tenant_id,student_id,year,term) DO UPDATE SET
          ratings=EXCLUDED.ratings,comments=EXCLUDED.comments,days_absent=EXCLUDED.days_absent,
          teacher_name=EXCLUDED.teacher_name,updated_at=now()
        WHERE r.band=EXCLUDED.band AND r.updated_at=$10::timestamptz
        RETURNING ${reportColumns}
      `, [staff.tenantId, learner.id, year, term, band, JSON.stringify(input.ratings),
        input.comments, input.daysAbsent, staff.name, input.revision]);
      if (!result.rows[0]) throw new AppError(409, "REPORT_CHANGED", "Reload this term before saving.");
      res.status(200).json({ ok: true, data: result.rows[0] });
      return;
    }

    if (download) {
      const learner = learners[0];
      const report = learner && reports.get(learner.id);
      if (!report) throw new AppError(404, "REPORT_NOT_FOUND", "The saved report could not be found.");
      const pdf = developmentReportPdf(learner, report, year, term);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="development-report-${year}-term-${term}-${learner.id}.pdf"`);
      res.status(200).end(pdf);
      return;
    }

    res.status(200).json({ ok: true, data: learners.map((learner) => {
      const report = reports.get(learner.id);
      const band = report?.band ?? learnerBand(learner.grade, learner.className);
      return { ...learner, band, report: report ?? null, groups: band ? reportGroups(term, band) : [] };
    }) });
  },
);
