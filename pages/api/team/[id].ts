import { apiHandler, one } from "@/server/api";
import { cloudinaryClient } from "@/server/cloudinary";
import { query } from "@/server/db";
import { AppError } from "@/server/errors";
import { uploadDataUri } from "@/server/uploads";
import { teamMemberUpdateSchema } from "@/server/validation";
import type { TeamMember } from "@/types/domain";

type StoredTeamMember = TeamMember & { imagePublicId?: string | null };

async function removeImage(publicId?: string | null) {
  if (!publicId) return;
  try {
    await cloudinaryClient().uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    // The database mutation has already succeeded. Do not make the dashboard
    // report a failed delete/update solely because asset cleanup failed.
    console.error("Could not remove team member image from Cloudinary", error);
  }
}

export default apiHandler<TeamMember>(
  { methods: ["PUT", "DELETE"], roles: ["PRINCIPAL"] },
  async (req, res, context) => {
    const id = one(req.query.id);
    if (!id) {
      throw new AppError(422, "TEAM_MEMBER_ID_REQUIRED", "A teacher id is required.");
    }

    const tenantId = context.user!.tenantId;
    const current = await query<StoredTeamMember>(
      `SELECT id, branch_id AS "branchId", name, title, bio,
        years_experience AS "yearsExperience", image_url AS "imageUrl",
        image_public_id AS "imagePublicId", is_principal AS "isPrincipal",
        contact_email::text AS "contactEmail", contact_phone AS "contactPhone",
        id_number AS "idNumber", date_of_birth::text AS "dateOfBirth",
        residential_address AS "residentialAddress", emergency_contact_name AS "emergencyContactName",
        emergency_contact_phone AS "emergencyContactPhone", employment_type AS "employmentType",
        employment_start_date::text AS "employmentStartDate", qualifications,
        professional_registration_number AS "professionalRegistrationNumber", notes,
        created_at::text AS "createdAt"
       FROM team_members
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [id, tenantId],
    );
    const member = current.rows[0];
    if (!member) {
      throw new AppError(404, "TEAM_MEMBER_NOT_FOUND", "This teacher no longer exists.");
    }

    if (req.method === "DELETE") {
      const removed = await query<{ id: string }>(
        `DELETE FROM team_members
         WHERE id = $1 AND tenant_id = $2
         RETURNING id`,
        [id, tenantId],
      );
      if (!removed.rows[0]) {
        throw new AppError(404, "TEAM_MEMBER_NOT_FOUND", "This teacher no longer exists.");
      }

      await removeImage(member.imagePublicId);
      res.status(200).json({ ok: true, data: member });
      return;
    }

    const input = teamMemberUpdateSchema.parse({ ...req.body, id });
    if (input.branchId) {
      const branch = await query<{ id: string }>(
        "SELECT id FROM branches WHERE id = $1 AND tenant_id = $2 AND status <> 'INACTIVE' LIMIT 1",
        [input.branchId, tenantId],
      );
      if (!branch.rows[0]) {
        throw new AppError(422, "BRANCH_NOT_FOUND", "Select a current campus before saving this teacher.");
      }
    }

    const upload = input.imageData ? await uploadDataUri(input.imageData, "team") : null;
    const updated = await query<StoredTeamMember>(
      `UPDATE team_members
       SET branch_id = COALESCE($3::uuid, branch_id),
           name = COALESCE($4, name),
           title = COALESCE($5, title),
           bio = CASE WHEN $6::boolean THEN $7 ELSE bio END,
           years_experience = COALESCE($8::int, years_experience),
           image_url = COALESCE($9, image_url),
           image_public_id = COALESCE($10, image_public_id),
           is_principal = COALESCE($11::boolean, is_principal),
           contact_email = CASE WHEN $12::boolean THEN NULLIF($13, '') ELSE contact_email END,
           contact_phone = CASE WHEN $14::boolean THEN NULLIF($15, '') ELSE contact_phone END,
           id_number = CASE WHEN $16::boolean THEN NULLIF($17, '') ELSE id_number END,
           date_of_birth = CASE WHEN $18::boolean THEN NULLIF($19, '')::date ELSE date_of_birth END,
           residential_address = CASE WHEN $20::boolean THEN NULLIF($21, '') ELSE residential_address END,
           emergency_contact_name = CASE WHEN $22::boolean THEN NULLIF($23, '') ELSE emergency_contact_name END,
           emergency_contact_phone = CASE WHEN $24::boolean THEN NULLIF($25, '') ELSE emergency_contact_phone END,
           employment_type = CASE WHEN $26::boolean THEN NULLIF($27, '') ELSE employment_type END,
           employment_start_date = CASE WHEN $28::boolean THEN NULLIF($29, '')::date ELSE employment_start_date END,
           qualifications = CASE WHEN $30::boolean THEN NULLIF($31, '') ELSE qualifications END,
           professional_registration_number = CASE WHEN $32::boolean THEN NULLIF($33, '') ELSE professional_registration_number END,
           notes = CASE WHEN $34::boolean THEN NULLIF($35, '') ELSE notes END,
           updated_at = now()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, branch_id AS "branchId", name, title, bio,
         years_experience AS "yearsExperience", image_url AS "imageUrl",
         image_public_id AS "imagePublicId", is_principal AS "isPrincipal",
         contact_email::text AS "contactEmail", contact_phone AS "contactPhone",
         id_number AS "idNumber", date_of_birth::text AS "dateOfBirth",
         residential_address AS "residentialAddress", emergency_contact_name AS "emergencyContactName",
         emergency_contact_phone AS "emergencyContactPhone", employment_type AS "employmentType",
         employment_start_date::text AS "employmentStartDate", qualifications,
         professional_registration_number AS "professionalRegistrationNumber", notes,
         created_at::text AS "createdAt"`,
      [
        id,
        tenantId,
        input.branchId ?? null,
        input.name ?? null,
        input.title ?? null,
        Object.prototype.hasOwnProperty.call(input, "bio"),
        input.bio ?? null,
        input.yearsExperience ?? null,
        upload?.url ?? null,
        upload?.publicId ?? null,
        input.isPrincipal ?? null,
        Object.prototype.hasOwnProperty.call(input, "contactEmail"),
        input.contactEmail ?? null,
        Object.prototype.hasOwnProperty.call(input, "contactPhone"),
        input.contactPhone ?? null,
        Object.prototype.hasOwnProperty.call(input, "idNumber"), input.idNumber ?? null,
        Object.prototype.hasOwnProperty.call(input, "dateOfBirth"), input.dateOfBirth ?? null,
        Object.prototype.hasOwnProperty.call(input, "residentialAddress"), input.residentialAddress ?? null,
        Object.prototype.hasOwnProperty.call(input, "emergencyContactName"), input.emergencyContactName ?? null,
        Object.prototype.hasOwnProperty.call(input, "emergencyContactPhone"), input.emergencyContactPhone ?? null,
        Object.prototype.hasOwnProperty.call(input, "employmentType"), input.employmentType ?? null,
        Object.prototype.hasOwnProperty.call(input, "employmentStartDate"), input.employmentStartDate ?? null,
        Object.prototype.hasOwnProperty.call(input, "qualifications"), input.qualifications ?? null,
        Object.prototype.hasOwnProperty.call(input, "professionalRegistrationNumber"), input.professionalRegistrationNumber ?? null,
        Object.prototype.hasOwnProperty.call(input, "notes"), input.notes ?? null,
      ],
    );
    const saved = updated.rows[0];
    if (!saved) {
      if (upload) await removeImage(upload.publicId);
      throw new AppError(404, "TEAM_MEMBER_NOT_FOUND", "This teacher no longer exists.");
    }

    if(input.classNames){
      const classNames=[...new Set([input.title??member.title,...input.classNames].map(value=>value.trim()).filter(Boolean))].slice(0,2);
      await query("DELETE FROM team_member_classes WHERE team_member_id=$1",[id]);
      for(const [index,className] of classNames.entries()){
        await query("INSERT INTO team_member_classes(team_member_id,class_name,position) VALUES($1,$2,$3)",[id,className,index+1]);
      }
      saved.classNames=classNames;
      const linkedUser=await query<{id:string}>(`SELECT id FROM users WHERE tenant_id=$1 AND branch_id=$2 AND lower(email::text)=lower($3::text) LIMIT 1`,[tenantId,saved.branchId,saved.contactEmail]);
      if(linkedUser.rows[0]){
        await query("DELETE FROM user_teacher_classes WHERE user_id=$1",[linkedUser.rows[0].id]);
        for(const [index,className] of classNames.entries()){
          await query("INSERT INTO user_teacher_classes(user_id,class_name,position) VALUES($1,$2,$3)",[linkedUser.rows[0].id,className,index+1]);
        }
      }
    }

    if (upload) await removeImage(member.imagePublicId);
    res.status(200).json({ ok: true, data: saved });
  },
);
