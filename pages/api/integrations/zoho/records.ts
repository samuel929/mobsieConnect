import { z } from "zod";
import { apiHandler, one } from "@/server/api";
import { requireDashboardPermission } from "@/server/auth";
import { cachedZohoRecords, manageZohoRecord, syncAllZohoData, type ZohoRecordType } from "@/server/zoho";

const typeSchema = z.enum(["CONTACT", "ESTIMATE", "INVOICE", "PAYMENT", "EXPENSE", "ITEM"]);

export default apiHandler<Record<string, unknown> | Record<string, unknown>[]>({
  methods: ["GET", "POST", "PUT", "DELETE"], roles: ["PRINCIPAL"],
}, async (req, res, { user }) => {
  await requireDashboardPermission(user!, "Finance");
  const type = typeSchema.parse(String(one(req.query.type) ?? "").toUpperCase()) as ZohoRecordType;
  const id = one(req.query.id);
  const action = one(req.query.action);
  if (req.method === "GET") {
    if (!id) {
      if (one(req.query.refresh) === "true") await syncAllZohoData(user!.tenantId);
      res.status(200).json({ ok: true, data: await cachedZohoRecords(user!.tenantId, type) });
      return;
    }
    res.status(200).json({ ok: true, data: await manageZohoRecord(type, { id }) });
    return;
  }
  const data = await manageZohoRecord(type, { id, action, method: req.method, body: req.body });
  await syncAllZohoData(user!.tenantId);
  res.status(req.method === "POST" ? 201 : 200).json({ ok: true, data });
});
