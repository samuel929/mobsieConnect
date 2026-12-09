import { z } from "zod";
import { apiHandler } from "@/server/api";
import { getParent } from "@/server/parentAuth";
import { query } from "@/server/db";
import { reportColumns, reportGroups, type Report } from "@/server/developmentReports";

export default apiHandler<unknown>({ methods: ["GET"], auth: false }, async (req, res) => {
  const parent = await getParent(req);
  const studentId = z.string().uuid().parse(req.query.studentId);
  const { rows } = await query<Report & { year: number; term: number }>(`
    SELECT ${reportColumns},r.year,r.term
      FROM development_reports r
      JOIN students s ON s.id=r.student_id AND s.tenant_id=r.tenant_id
      LEFT JOIN applications a ON a.id=s.application_id AND a.tenant_id=s.tenant_id
     WHERE r.tenant_id=$1 AND r.student_id=$3 AND r.term IN (2,4)
       AND (s.parent_account_id=$2 OR (s.parent_account_id IS NULL AND a.parent_account_id=$2))
     ORDER BY r.year DESC,r.term DESC
  `, [parent.tenantId, parent.id, studentId]);
  res.status(200).json({ ok: true, data: rows.map((report) => ({
    ...report, groups: reportGroups(report.term, report.band),
  })) });
});
