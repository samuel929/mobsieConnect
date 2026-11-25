import { apiHandler } from "@/server/api";
import { withTransaction } from "@/server/db";
import { attendanceRegisterSchema } from "@/server/validation";
import { AppError } from "@/server/errors";
import { requireTeacherScope } from "@/server/teacherScope";

export default apiHandler<{ saved: number }>(
  { methods: ["POST"], roles: ["PRINCIPAL", "TEACHER"] },
  async (req, res, context) => {
    const input = attendanceRegisterSchema.parse(req.body);
    const user = context.user!;
    const teacherScope = await requireTeacherScope(user);
    if (user.role === "TEACHER" && user.branchId !== input.branchId) {
      res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "Teachers can only capture their own branch." } });
      return;
    }
    await withTransaction(async (client) => {
      const valid = await client.query(
        `SELECT count(*)::int AS count FROM students
         WHERE tenant_id = $1 AND branch_id = $2 AND id = ANY($3::uuid[])
           AND ($4::text[] IS NULL OR EXISTS (SELECT 1 FROM unnest($4::text[]) allowed(allowed_class) WHERE regexp_replace(lower(trim(grade)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.allowed_class)),'[_ -]+','','g') OR regexp_replace(lower(trim(class_name)),'[_ -]+','','g')=regexp_replace(lower(trim(allowed.allowed_class)),'[_ -]+','','g')))`,
        [user.tenantId, input.branchId, input.entries.map((entry) => entry.studentId),teacherScope?.classNames??null],
      );
      if (valid.rows[0].count !== input.entries.length) {
        throw new AppError(422, "INVALID_STUDENTS", "One or more learners are outside your assigned campus or class.");
      }
      for (const entry of input.entries) {
        await client.query(
          `INSERT INTO attendance_registers
             (tenant_id, branch_id, student_id, attendance_date, status, captured_by)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (tenant_id, student_id, attendance_date) DO UPDATE SET
             status = EXCLUDED.status, captured_by = EXCLUDED.captured_by, updated_at = now()`,
          [user.tenantId, input.branchId, entry.studentId, input.attendanceDate, entry.status, user.id],
        );
      }
    });
    res.status(200).json({ ok: true, data: { saved: input.entries.length } });
  },
);
