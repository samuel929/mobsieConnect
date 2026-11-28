import { apiHandler } from "@/server/api";
import { query } from "@/server/db";
import { requireTeacherScope } from "@/server/teacherScope";
import { cached } from "@/server/cache";

type LearnerStats = {
  totalLearners: number;
  activeLearners: number;
  addedThisMonth: number;
  activePercentage: number;
  monthly?: Array<{ label:string; total:number; added:number }>;
};

export default apiHandler<LearnerStats>({ methods: ["GET"], roles: ["PRINCIPAL", "TEACHER"] }, async (_req, res, { user }) => {
  const teacherScope=await requireTeacherScope(user!);
  const branchId = teacherScope?.branchId??null;
  const scopeKey = `${branchId ?? "all"}:${(teacherScope?.classNames ?? []).slice().sort().join(",")}`;
  const data = await cached(`student-stats:${user!.tenantId}:${scopeKey}`, 30, async () => {
    const [result, monthly] = await Promise.all([query<LearnerStats>(
    `SELECT COUNT(*)::int AS "totalLearners",
       COUNT(*) FILTER (WHERE enrollment_status IN ('ENROLLED','ACTIVE'))::int AS "activeLearners",
       COUNT(*) FILTER (WHERE created_at >= date_trunc('month',now()))::int AS "addedThisMonth",
       COALESCE(ROUND(100.0*COUNT(*) FILTER (WHERE enrollment_status IN ('ENROLLED','ACTIVE'))/NULLIF(COUNT(*),0),1),0)::float8 AS "activePercentage"
     FROM students WHERE tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
       AND ($3::text[] IS NULL OR EXISTS (SELECT 1 FROM unnest($3::text[]) allowed(class_name) WHERE regexp_replace(lower(trim(grade)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.class_name)),'[_ -]+','','g') OR regexp_replace(lower(trim(class_name)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.class_name)),'[_ -]+','','g')))`,
    [user!.tenantId, branchId,teacherScope?.classNames??null],
  ), query<{ label:string; total:number; added:number }>(`WITH months AS (
      SELECT generate_series(date_trunc('month',now())-INTERVAL '5 months',date_trunc('month',now()),INTERVAL '1 month') AS month
    ) SELECT to_char(months.month,'Mon') AS label,
      COUNT(student.id) FILTER (WHERE student.created_at<months.month+INTERVAL '1 month')::int AS total,
      COUNT(student.id) FILTER (WHERE student.created_at>=months.month AND student.created_at<months.month+INTERVAL '1 month')::int AS added
    FROM months LEFT JOIN students student ON student.tenant_id=$1 AND ($2::uuid IS NULL OR student.branch_id=$2)
      AND ($3::text[] IS NULL OR EXISTS (SELECT 1 FROM unnest($3::text[]) allowed(class_name) WHERE regexp_replace(lower(trim(student.grade)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.class_name)),'[_ -]+','','g') OR regexp_replace(lower(trim(student.class_name)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.class_name)),'[_ -]+','','g')))
    GROUP BY months.month ORDER BY months.month`, [user!.tenantId, branchId,teacherScope?.classNames??null])]);
    return { ...result.rows[0], monthly: monthly.rows };
  });
  res.status(200).json({ ok: true, data });
});
