import { apiHandler, one, pageLimit, pageNumber } from "@/server/api";
import { query } from "@/server/db";
import { teamMemberSchema } from "@/server/validation";
import { uploadDataUri } from "@/server/uploads";
import type { TeamMember } from "@/types/domain";
import { assertCurrentSession, getRequestUser, requireRole } from "@/server/auth";
import { AppError } from "@/server/errors";

type TeamRow = TeamMember & { totalCount: string; studentCount?: number; classNames?: string[] };

export const config = { api: { bodyParser: { sizeLimit: "10mb" } } };

export default apiHandler<TeamMember[]>(
  { methods: ["GET", "POST"], auth: false },
  async (req, res) => {
    // Team data is public read-only for the mobile directory. Creating a
    // member, however, must always use the authenticated principal tenant;
    // accepting a tenantId from the request body would permit cross-tenant
    // writes.
    const includePrivate = req.method === "GET" && one(req.query.includePrivate) === "1";
    const user = req.method === "POST" || includePrivate ? await getRequestUser(req) : null;
    if (req.method === "POST" || includePrivate) {
      requireRole(user!, ["PRINCIPAL"]);
      await assertCurrentSession(user!);
    }
    const tenantId = user?.tenantId ?? one(req.query.tenantId);
    if (!tenantId) {
      res.status(422).json({
        ok: false,
        error: { code: "TENANT_REQUIRED", message: "A tenantId query parameter is required." },
      });
      return;
    }
    if (req.method === "POST") {
      const input = teamMemberSchema.parse(req.body);
      const branch = await query<{ id: string }>(
        "SELECT id FROM branches WHERE id = $1 AND tenant_id = $2 LIMIT 1",
        [input.branchId, tenantId],
      );
      if (!branch.rows[0]) {
        throw new AppError(
          422,
          "BRANCH_NOT_FOUND",
          "That campus is no longer available. Refresh the page and select a current campus.",
        );
      }
      const upload = await uploadDataUri(input.imageData, "team");
      const result = await query<TeamRow>(
        `INSERT INTO team_members (
          tenant_id, branch_id, name, title, bio, years_experience, image_url,
          image_public_id, is_principal, contact_email, contact_phone, id_number,
          date_of_birth, residential_address, emergency_contact_name,
          emergency_contact_phone, employment_type, employment_start_date,
          qualifications, professional_registration_number, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULLIF($13,'')::date,$14,$15,$16,$17,NULLIF($18,'')::date,$19,$20,$21)
        RETURNING id, branch_id AS "branchId", '' AS "branchName", name, title, bio,
          years_experience AS "yearsExperience", image_url AS "imageUrl",
          is_principal AS "isPrincipal", contact_email::text AS "contactEmail",
          contact_phone AS "contactPhone", id_number AS "idNumber",
          date_of_birth::text AS "dateOfBirth", residential_address AS "residentialAddress",
          emergency_contact_name AS "emergencyContactName",
          emergency_contact_phone AS "emergencyContactPhone", employment_type AS "employmentType",
          employment_start_date::text AS "employmentStartDate", qualifications,
          professional_registration_number AS "professionalRegistrationNumber", notes,
          created_at::text AS "createdAt",
          '1' AS "totalCount"`,
        [
          tenantId,
          input.branchId,
          input.name,
          input.title,
          input.bio ?? null,
          input.yearsExperience,
          upload.url,
          upload.publicId,
          input.isPrincipal,
          input.contactEmail || null,
          input.contactPhone || null,
          input.idNumber || null,
          input.dateOfBirth || "",
          input.residentialAddress || null,
          input.emergencyContactName || null,
          input.emergencyContactPhone || null,
          input.employmentType || null,
          input.employmentStartDate || "",
          input.qualifications || null,
          input.professionalRegistrationNumber || null,
          input.notes || null,
        ],
      );
      const member=result.rows[0];
      const classNames=[...new Set([input.title,...(input.classNames??[])].map(value=>value.trim()).filter(Boolean))].slice(0,2);
      for(const [index,className] of classNames.entries()){
        await query("INSERT INTO team_member_classes(team_member_id,class_name,position) VALUES($1,$2,$3)",[member.id,className,index+1]);
      }
      member.classNames=classNames;
      res.status(201).json({ ok: true, data: result.rows });
      return;
    }

    const limit = pageLimit(req.query.limit);
    const page = pageNumber(req.query.page);
    const search = (one(req.query.search) ?? "").trim();
    const branchId = one(req.query.branchId);
    const result = await query<TeamRow>(
      `SELECT t.id, t.branch_id AS "branchId", b.name AS "branchName", t.name, t.title,
        COALESCE(classes.names,ARRAY[t.title]::text[]) AS "classNames",
        t.bio, t.years_experience AS "yearsExperience", t.image_url AS "imageUrl",
        t.is_principal AS "isPrincipal", t.contact_email::text AS "contactEmail",
        t.contact_phone AS "contactPhone", CASE WHEN $6::boolean THEN t.id_number END AS "idNumber",
        CASE WHEN $6::boolean THEN t.date_of_birth::text END AS "dateOfBirth",
        CASE WHEN $6::boolean THEN t.residential_address END AS "residentialAddress",
        CASE WHEN $6::boolean THEN t.emergency_contact_name END AS "emergencyContactName",
        CASE WHEN $6::boolean THEN t.emergency_contact_phone END AS "emergencyContactPhone",
        CASE WHEN $6::boolean THEN t.employment_type END AS "employmentType",
        CASE WHEN $6::boolean THEN t.employment_start_date::text END AS "employmentStartDate",
        CASE WHEN $6::boolean THEN t.qualifications END AS qualifications,
        CASE WHEN $6::boolean THEN t.professional_registration_number END AS "professionalRegistrationNumber",
        CASE WHEN $6::boolean THEN t.notes END AS notes,
        CASE WHEN $6::boolean THEN COALESCE(documents.items, '[]'::json) ELSE '[]'::json END AS documents,
        t.created_at::text AS "createdAt",
        (SELECT COUNT(*)::int FROM students s WHERE s.tenant_id=t.tenant_id AND s.branch_id=t.branch_id AND s.enrollment_status IN ('ENROLLED','ACTIVE')) AS "studentCount",
        count(*) OVER()::text AS "totalCount"
       FROM team_members t
       JOIN branches b ON b.id = t.branch_id
       LEFT JOIN LATERAL (
         SELECT array_agg(tmc.class_name ORDER BY tmc.position) AS names
         FROM team_member_classes tmc WHERE tmc.team_member_id=t.id
       ) classes ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'id', d.id, 'kind', d.kind, 'originalName', d.original_name,
           'mimeType', d.mime_type, 'bytes', d.bytes, 'uploadedAt', d.uploaded_at::text
         ) ORDER BY d.uploaded_at DESC) AS items
         FROM team_member_documents d WHERE d.team_member_id=t.id
       ) documents ON true
       WHERE t.tenant_id = $1
         AND ($2::text IS NULL OR t.branch_id = $2::uuid)
         AND ($3 = '' OR t.name ILIKE $3 OR t.title ILIKE $3)
       ORDER BY t.is_principal DESC, t.display_order, t.id
       LIMIT $4 OFFSET $5`,
      [tenantId, branchId ?? null, search ? `%${search}%` : "", limit, (page - 1) * limit, includePrivate],
    );
    res.status(200).json({
      ok: true,
      data: result.rows,
      meta: {
        page,
        pageSize: limit,
        total: Number(result.rows[0]?.totalCount ?? 0),
        totalPages: Math.ceil(Number(result.rows[0]?.totalCount ?? 0) / limit),
      },
    });
  },
);
