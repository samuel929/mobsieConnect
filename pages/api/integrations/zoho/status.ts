import { apiHandler } from "@/server/api";
import { requireDashboardPermission } from "@/server/auth";
import { retryPendingZohoSync, syncAllZohoData, verifyZohoConnection, zohoSyncState } from "@/server/zoho";

export default apiHandler<Record<string, unknown>>(
  { methods: ["GET", "POST"], roles: ["PRINCIPAL"] },
  async (req, res, { user }) => {
    await requireDashboardPermission(user!, "Finance");
    if (req.method === "POST") {
      const connection = await verifyZohoConnection();
      if (!connection.connected) {
        res.status(503).json({
          ok: false,
          error: {
            code: "ZOHO_NOT_CONNECTED",
            message: ("error" in connection ? connection.error : undefined) ?? "Zoho Invoice is not configured or could not be reached.",
            requestId: String(res.getHeader("X-Request-Id") ?? ""),
          },
        });
        return;
      }
      const [outbound, imported] = await Promise.all([
        retryPendingZohoSync(user!.tenantId),
        syncAllZohoData(user!.tenantId),
      ]);
      res.status(200).json({ ok: true, data: { connection, sync: { outbound, imported }, state: await zohoSyncState(user!.tenantId) } });
      return;
    }
    res.status(200).json({ ok: true, data: { connection: await verifyZohoConnection(), state: await zohoSyncState(user!.tenantId) } });
  },
);
