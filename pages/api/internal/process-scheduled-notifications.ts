import { apiHandler } from "@/server/api";
import { AppError } from "@/server/errors";
import { processDueScheduledNotifications } from "@/server/scheduledNotifications";
import { ensureMonthlySchoolFeeInvoices } from "@/server/schoolFeeBilling";

export default apiHandler(
  { methods: ["POST", "GET"], auth: false, rateLimit: false },
  async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      throw new AppError(401, "UNAUTHENTICATED", "Unauthorized scheduled job request.");
    }
    const [notifications, invoices] = await Promise.allSettled([
      processDueScheduledNotifications(),
      ensureMonthlySchoolFeeInvoices(),
    ]);
    if (notifications.status === "rejected") throw notifications.reason;
    if (invoices.status === "rejected") throw invoices.reason;
    res.status(200).json({ ok: true, data: { notifications: notifications.value, invoices: invoices.value } });
  },
);
