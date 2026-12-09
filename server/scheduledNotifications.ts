import { query } from "./db";
import { sendExpoPush } from "./expoPush";
import { acquireCacheLock } from "./cache";

type ScheduledNotification = {
  id: string;
  tenantId: string;
  branchId: string | null;
  title: string;
  body: string;
  data: Record<string, unknown>;
};

/**
 * Atomically claims and sends due notifications. The optional tenant scope lets
 * normal mobile traffic keep scheduled pushes moving on Vercel Hobby, where
 * cron jobs may only run once a day.
 */
export async function processDueScheduledNotifications(tenantId?: string) {
  const due = await query<ScheduledNotification>(
    `UPDATE mobile_notifications SET status='SENDING'
     WHERE id IN (
       SELECT id FROM mobile_notifications
       WHERE status='SCHEDULED' AND scheduled_at<=now()
         AND ($1::uuid IS NULL OR tenant_id=$1)
       ORDER BY scheduled_at LIMIT 100 FOR UPDATE SKIP LOCKED
     )
     RETURNING id,tenant_id AS "tenantId",branch_id AS "branchId",title,body,data`,
    [tenantId ?? null],
  );

  let sent = 0;
  let failed = 0;
  for (const item of due.rows) {
    try {
      // Scheduled notifications no longer retain the original function
      // arguments. Scope delivery using the recipient rows created with the
      // notification instead of falling back to a branch-wide broadcast.
      const result = await sendExpoPush({ ...item, notificationId: item.id });
      sent += result.sent;
      failed += result.failed;
      await query(
        "UPDATE mobile_notifications SET status=$2,sent_at=now(),sent_count=$3,failed_count=$4 WHERE id=$1",
        [item.id, result.failed > 0 && result.sent === 0 ? "FAILED" : "SENT", result.sent, result.failed],
      );
    } catch {
      failed += 1;
      await query("UPDATE mobile_notifications SET status='FAILED',failed_count=failed_count+1 WHERE id=$1", [item.id]);
    }
  }
  return { processed: due.rows.length, sent, failed };
}

/** Prevent every mobile feed request from repeating the same scheduler query. */
export async function processDueScheduledNotificationsThrottled(tenantId: string) {
  const acquired = await acquireCacheLock(`scheduled-notifications:${tenantId}`, 45);
  if (!acquired) return { processed: 0, sent: 0, failed: 0, skipped: true };
  return { ...(await processDueScheduledNotifications(tenantId)), skipped: false };
}
