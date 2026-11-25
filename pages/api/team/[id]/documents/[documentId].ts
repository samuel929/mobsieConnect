import { apiHandler, one } from "@/server/api";
import { cloudinaryClient } from "@/server/cloudinary";
import { query } from "@/server/db";
import { AppError } from "@/server/errors";

type StoredDocument = {
  id: string;
  fileUrl: string;
  publicId: string;
  originalName: string;
  mimeType: string;
};

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 180) || "teacher-document";
}

export default apiHandler<StoredDocument>(
  { methods: ["GET", "DELETE"], roles: ["PRINCIPAL"] },
  async (req, res, context) => {
    const teamMemberId = one(req.query.id);
    const documentId = one(req.query.documentId);
    if (!teamMemberId || !documentId) throw new AppError(422, "DOCUMENT_ID_REQUIRED", "A teacher document id is required.");

    const result = await query<StoredDocument>(
      `SELECT d.id, d.file_url AS "fileUrl", d.public_id AS "publicId",
        d.original_name AS "originalName", d.mime_type AS "mimeType"
       FROM team_member_documents d
       JOIN team_members t ON t.id=d.team_member_id
       WHERE d.id=$1 AND d.team_member_id=$2 AND t.tenant_id=$3 LIMIT 1`,
      [documentId, teamMemberId, context.user!.tenantId],
    );
    const document = result.rows[0];
    if (!document) throw new AppError(404, "DOCUMENT_NOT_FOUND", "This teacher document no longer exists.");

    if (req.method === "DELETE") {
      await query("DELETE FROM team_member_documents WHERE id=$1", [document.id]);
      try {
        await cloudinaryClient().uploader.destroy(document.publicId, {
          resource_type: document.mimeType === "application/pdf" ? "raw" : "image",
        });
      } catch (error) {
        console.error("Could not remove teacher document from Cloudinary", error);
      }
      res.status(200).json({ ok: true, data: document });
      return;
    }

    const upstream = await fetch(document.fileUrl);
    if (!upstream.ok) throw new AppError(502, "DOCUMENT_UNAVAILABLE", "The teacher document could not be opened.");
    const body = Buffer.from(await upstream.arrayBuffer());
    const disposition = one(req.query.disposition) === "attachment" ? "attachment" : "inline";
    res.setHeader("Content-Type", document.mimeType);
    res.setHeader("Content-Length", String(body.length));
    res.setHeader("Content-Disposition", `${disposition}; filename="${safeFilename(document.originalName)}"`);
    res.status(200).end(body);
  },
);
