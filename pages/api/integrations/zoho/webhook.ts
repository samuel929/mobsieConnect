import type { NextApiRequest, NextApiResponse } from "next";
import { timingSafeEqual } from "crypto";
import { query } from "@/server/db";
import { reconcileZohoInvoice, webhookEventKey } from "@/server/zoho";

function equalSecret(received: string, expected: string) {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  const expected = process.env.ZOHO_WEBHOOK_SECRET?.trim();
  const header = Array.isArray(req.headers["x-zoho-webhook-secret"])
    ? req.headers["x-zoho-webhook-secret"][0]
    : req.headers["x-zoho-webhook-secret"];
  const querySecret = Array.isArray(req.query.secret) ? req.query.secret[0] : req.query.secret;
  const received = String(header ?? querySecret ?? "");
  if (!expected || !equalSecret(received, expected)) {
    res.status(401).json({ ok: false, error: "Invalid webhook secret" });
    return;
  }
  const payload = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
  const eventKey = String(req.headers["x-zoho-event-id"] ?? webhookEventKey(payload));
  const inserted = await query(
    `INSERT INTO zoho_webhook_events(event_key,payload) VALUES($1,$2::jsonb)
     ON CONFLICT(event_key) DO NOTHING RETURNING id`,
    [eventKey, JSON.stringify(payload)],
  );
  if (!inserted.rowCount) {
    res.status(200).json({ ok: true, duplicate: true });
    return;
  }
  const result = await reconcileZohoInvoice(payload);
  res.status(200).json({ ok: true, ...result });
}
