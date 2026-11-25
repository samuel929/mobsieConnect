import type { SessionUser } from "@/types/domain";
import { query } from "./db";
import { AppError } from "./errors";

export type TeacherScope = {
  branchId: string;
  className: string;
  classNames: string[];
};

export function canonicalClassName(value: string) {
  const title=value.trim();
  return (title.match(/\b(?:stage|grade)\s*[_-]?\s*[a-z0-9]+\b/i)?.[0]??title).trim();
}

function normalizedClassName(value: string) {
  return canonicalClassName(value).replace(/[_\s-]+/g,"").toLowerCase();
}

export function teacherCanAccessClass(scope: TeacherScope | null, ...values: Array<string | null | undefined>) {
  if (!scope) return true;
  const allowed=new Set(scope.classNames.map(normalizedClassName));
  return values.some(value=>Boolean(value&&allowed.has(normalizedClassName(value))));
}

/**
 * Resolves a teacher's data boundary from their login and staff record.
 * Matching by tenant + login email keeps the scope attached to the actual
 * account while the staff record remains the source of campus/class details.
 */
export async function requireTeacherScope(user: SessionUser): Promise<TeacherScope | null> {
  if (user.role !== "TEACHER") return null;
  const result = await query<{branchId:string; fallbackClassName:string|null; classNames:string[]}>(
    `SELECT u.branch_id AS "branchId",team.title AS "fallbackClassName",
       COALESCE(classes.names,'{}'::text[]) AS "classNames"
     FROM users u
     LEFT JOIN LATERAL (
       SELECT member.title
       FROM team_members member
       WHERE member.tenant_id=u.tenant_id
         AND member.branch_id=u.branch_id
         AND lower(member.contact_email::text)=lower(u.email::text)
       ORDER BY member.updated_at DESC,member.created_at DESC
       LIMIT 1
     ) team ON true
     LEFT JOIN LATERAL (
       SELECT array_agg(utc.class_name ORDER BY utc.position) AS names
       FROM user_teacher_classes utc WHERE utc.user_id=u.id
     ) classes ON true
     WHERE u.id=$1 AND u.tenant_id=$2 AND u.is_active=true
     LIMIT 1`,
    [user.id, user.tenantId],
  );
  const scope = result.rows[0];
  const rawClassNames=(scope?.classNames?.length?scope.classNames:[scope?.fallbackClassName]).filter((value): value is string=>Boolean(value?.trim()));
  if (!scope?.branchId || !rawClassNames.length) {
    throw new AppError(
      403,
      "TEACHER_SCOPE_REQUIRED",
      "This teacher login is not linked to a campus and class. Match the login email to the teacher profile and assign a campus before continuing.",
    );
  }
  const classNames=[...new Set(rawClassNames.map(canonicalClassName))].slice(0,2);
  return { branchId: scope.branchId, className: classNames[0], classNames };
}

