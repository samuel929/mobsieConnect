import { apiHandler, one } from "@/server/api";
import { cloudinaryClient } from "@/server/cloudinary";
import { query } from "@/server/db";
import { AppError } from "@/server/errors";
import { approximateDataUriBytes, uploadDataUri } from "@/server/uploads";
import { z } from "zod";

const documentSchema = z.object({
  kind: z.enum(["ID_COPY", "CV", "QUALIFICATION", "POLICE_CLEARANCE", "CONTRACT", "OTHER"]),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"]),
  fileData: z.string().startsWith("data:").max(12_000_000),
});

type DocumentRow = {
  id: string;
  kind: string;
  originalName: string;
  mimeType: string;
  bytes: number;
  uploadedAt: string;
  publicId?: string;
};

export const config = { api: { bodyParser: { sizeLimit: "12mb" } } };

async function cleanup(publicId: string | undefined, mimeType: string | undefined) {
  if (!publicId) return;
  try {
    await cloudinaryClient().uploader.destroy(publicId, {
      resource_type: mimeType === "application/pdf" ? "raw" : "image",
    });
  } catch (error) {
    console.error("Could not remove replaced teacher document", error);
  }
}

export default apiHandler<DocumentRow[] | DocumentRow>(
  { methods: ["GET", "POST"], roles: ["PRINCIPAL"] },
  async (req, res, context) => {
    const teamMemberId = one(req.query.id);
    if (!teamMemberId) throw new AppError(422, "TEAM_MEMBER_ID_REQUIRED", "A teacher id is required.");

    const owner = await query<{ id: string }>(
      "SELECT id FROM team_members WHERE id=$1 AND tenant_id=$2 LIMIT 1",
      [teamMemberId, context.user!.tenantId],
    );
    if (!owner.rows[0]) throw new AppError(404, "TEAM_MEMBER_NOT_FOUND", "This teacher no longer exists.");

    if (req.method === "GET") {
      const documents = await query<DocumentRow>(
        `SELECT id, kind, original_name AS "originalName", mime_type AS "mimeType",
          bytes::int, uploaded_at::text AS "uploadedAt"
         FROM team_member_documents WHERE team_member_id=$1 ORDER BY uploaded_at DESC`,
        [teamMemberId],
      );
      res.status(200).json({ ok: true, data: documents.rows });
      return;
    }

    const input = documentSchema.parse(req.body);
    const expectedPrefix = `data:${input.mimeType};base64,`;
    if (!input.fileData.startsWith(expectedPrefix)) {
      throw new AppError(422, "FILE_TYPE_MISMATCH", "The uploaded file type does not match the selected file.");
    }
    const bytes = approximateDataUriBytes(input.fileData);
    if (bytes > 8 * 1024 * 1024) throw new AppError(413, "FILE_TOO_LARGE", "Teacher documents must be 8 MB or smaller.");

    const previous = await query<{ publicId: string; mimeType: string }>(
      `SELECT public_id AS "publicId", mime_type AS "mimeType"
       FROM team_member_documents WHERE team_member_id=$1 AND kind=$2 LIMIT 1`,
      [teamMemberId, input.kind],
    );
    const upload = await uploadDataUri(
      input.fileData,
      `${context.user!.tenantId}/team/${teamMemberId}`,
      input.mimeType === "application/pdf" ? "raw" : "image",
    );
    const saved = await query<DocumentRow>(
      `INSERT INTO team_member_documents
        (team_member_id, kind, file_url, public_id, original_name, mime_type, bytes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (team_member_id, kind) DO UPDATE SET
         file_url=EXCLUDED.file_url, public_id=EXCLUDED.public_id,
         original_name=EXCLUDED.original_name, mime_type=EXCLUDED.mime_type,
         bytes=EXCLUDED.bytes, uploaded_at=now()
       RETURNING id, kind, original_name AS "originalName", mime_type AS "mimeType",
         bytes::int, uploaded_at::text AS "uploadedAt"`,
      [teamMemberId, input.kind, upload.url, upload.publicId, input.originalName, input.mimeType, upload.bytes],
    );
    await cleanup(previous.rows[0]?.publicId, previous.rows[0]?.mimeType);
    res.status(201).json({ ok: true, data: saved.rows[0] });
  },
);
