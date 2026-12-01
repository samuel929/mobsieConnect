import { z } from "zod";

import { apiHandler } from "@/server/api";
import { approximateDataUriBytes, uploadDataUri } from "@/server/uploads";
import { AppError } from "@/server/errors";
import { cloudinaryClient } from "@/server/cloudinary";

export const config = { api: { bodyParser: { sizeLimit: "14mb" } } };

const uploadSchema = z.object({
  fileData: z.string().regex(/^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/i),
  originalName: z.string().trim().min(1).max(180),
  purpose: z.enum(["gallery", "documents", "newsletters", "school", "branches", "profiles", "shop"]),
});

const deleteSchema = z.object({
  publicId: z.string().trim().min(1).max(500),
});

type UploadResult = {
  url: string;
  publicId: string;
  bytes: number;
  originalName: string;
};

export default apiHandler<UploadResult>(
  { methods: ["POST", "DELETE"], roles: ["PRINCIPAL"] },
  async (req, res, context) => {
    if (req.method === "DELETE") {
      const input = deleteSchema.parse(req.body);
      const tenantId = context.user!.tenantId;
      const managedPrefixes = [
        `mobsie-connect/${tenantId}/gallery/`,
        `${tenantId}/gallery/`,
      ];
      if (!managedPrefixes.some((prefix) => input.publicId.startsWith(prefix))) {
        // Older gallery entries may reference imported or externally hosted assets.
        // They can safely be detached from the album, but must not be deleted from
        // a Cloudinary folder that is outside this tenant.
        res.status(200).json({ ok: true, data: { publicId: input.publicId } as UploadResult });
        return;
      }
      await cloudinaryClient().uploader.destroy(input.publicId, { resource_type: "image" });
      res.status(200).json({ ok: true, data: { publicId: input.publicId } as UploadResult });
      return;
    }
    const input = uploadSchema.parse(req.body);
    const bytes = approximateDataUriBytes(input.fileData);
    if (bytes > 8 * 1024 * 1024) {
      throw new AppError(413, "FILE_TOO_LARGE", "Files must be smaller than 8 MB.");
    }
    const isPdf = input.fileData.toLowerCase().startsWith("data:application/pdf");
    const uploaded = await uploadDataUri(
      input.fileData,
      `${context.user!.tenantId}/${input.purpose}`,
      isPdf ? "raw" : "image",
    );
    res.status(201).json({
      ok: true,
      data: {
        ...uploaded,
        bytes: uploaded.bytes || bytes,
        originalName: input.originalName,
      },
    });
  },
);
