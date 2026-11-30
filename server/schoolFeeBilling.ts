import { randomUUID } from "crypto";

import { acquireCacheLock } from "./cache";
import { query } from "./db";
import { createAndSendNotification } from "./expoPush";
import { emailZohoInvoice, syncInvoiceToZoho } from "./zoho";

type BillingCandidate = {
  tenantId: string;
  applicationId: string;
  parentAccountId: string;
  branchId: string | null;
  childName: string;
  monthlyFeeCents: number;
  preferredStartDate: string;
};

type CreatedInvoice = {
  id: string;
  tenantId: string;
  parentAccountId: string;
  branchId: string | null;
  invoiceNumber: string;
  description: string;
  amountCents: number;
  dueOn: string;
};

function invoiceNumber() {
  return `INV-${new Date().getFullYear()}-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}

async function deliverInvoice(
  invoice: CreatedInvoice,
  monthlyReminder = false,
  firstInstallment = false,
) {
  const amount = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" })
    .format(invoice.amountCents / 100);
  const zohoSync = await syncInvoiceToZoho(invoice.id).catch(error => ({
    synced: false,
    error: error instanceof Error ? error.message : "Zoho synchronization failed.",
  }));
  if (zohoSync.synced) await emailZohoInvoice(invoice.id).catch(() => undefined);
  await createAndSendNotification({
    tenantId: invoice.tenantId,
    parentAccountId: invoice.parentAccountId,
    branchId: invoice.branchId,
    title: firstInstallment
      ? "Pay your first school-fee installment"
      : monthlyReminder
        ? "Monthly school fees invoice"
        : "Acceptance balance invoice",
    body: firstInstallment
      ? `Enrollment is complete. Your first school-fee installment of ${amount} is ready in Invoices. Tap to pay.`
      : `${invoice.description}: ${amount}. Due ${invoice.dueOn}.`,
    sourceType: firstInstallment
      ? "FIRST_SCHOOL_FEE_INVOICE"
      : monthlyReminder
        ? "SCHOOL_FEE_INVOICE"
        : "ACCEPTANCE_INVOICE",
    sourceId: invoice.id,
    data: { screen: "Invoices", invoiceId: invoice.id },
  }).catch(() => undefined);

  if (monthlyReminder) {
    const reminderAt = new Date(`${invoice.dueOn}T08:00:00+02:00`);
    reminderAt.setDate(reminderAt.getDate() - 3);
    if (reminderAt.getTime() > Date.now() + 60_000) {
      await createAndSendNotification({
        tenantId: invoice.tenantId,
        parentAccountId: invoice.parentAccountId,
        branchId: invoice.branchId,
        title: "School fees payment reminder",
        body: `${invoice.invoiceNumber} for ${amount} is due on ${invoice.dueOn}. Tap to pay securely.`,
        sourceType: "SCHOOL_FEE_REMINDER",
        sourceId: invoice.id,
        scheduledAt: reminderAt.toISOString(),
        data: { screen: "Invoices", invoiceId: invoice.id },
      }).catch(() => undefined);
    }
  }
  return { zohoSync };
}

export async function ensureFirstSchoolFeeInvoice(tenantId: string, applicationId: string) {
  const candidates = await query<BillingCandidate>(
    `SELECT a.tenant_id AS "tenantId",a.id AS "applicationId",
       a.parent_account_id AS "parentAccountId",p.branch_id AS "branchId",
       a.child_name AS "childName",p.monthly_fee_cents AS "monthlyFeeCents",
       p.preferred_start_date::text AS "preferredStartDate"
     FROM applications a
     JOIN application_preferences p ON p.application_id=a.id
     JOIN students s ON s.application_id=a.id AND s.enrollment_status='ENROLLED'
     JOIN parent_accounts pa ON pa.id=a.parent_account_id AND pa.is_active=true
     WHERE a.tenant_id=$1 AND a.id=$2
       AND a.status IN ('APPROVED','ENROLLED')
       AND a.parent_account_id IS NOT NULL
       AND p.monthly_fee_cents > 0
     LIMIT 1`,
    [tenantId, applicationId],
  );
  const candidate = candidates.rows[0];
  if (!candidate) return null;

  // A future-start learner is invoiced now for their first month. When the
  // recurring job reaches that month, the unique billing key below prevents
  // a second invoice for the same installment.
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const today = `${todayParts.find(part => part.type === "year")?.value}-${todayParts.find(part => part.type === "month")?.value}-${todayParts.find(part => part.type === "day")?.value}`;
  const firstBillingDate = candidate.preferredStartDate > today
    ? candidate.preferredStartDate
    : today;
  const billingPeriod = `${firstBillingDate.slice(0, 7)}-01`;
  const number = invoiceNumber();
  const saved = await query<CreatedInvoice>(
    `INSERT INTO invoices(
       tenant_id,parent_account_id,branch_id,application_id,invoice_type,billing_period,
       invoice_number,description,amount_cents,due_on
     ) VALUES($1,$2,$3,$4,'SCHOOL_FEES',$5,$6,$7,$8,current_date + 7)
     ON CONFLICT (tenant_id,application_id,invoice_type,billing_period)
       WHERE application_id IS NOT NULL AND invoice_type='SCHOOL_FEES' AND billing_period IS NOT NULL
     DO NOTHING
     RETURNING id,tenant_id AS "tenantId",parent_account_id AS "parentAccountId",
       branch_id AS "branchId",invoice_number AS "invoiceNumber",description,
       amount_cents AS "amountCents",due_on::text AS "dueOn"`,
    [candidate.tenantId, candidate.parentAccountId, candidate.branchId, candidate.applicationId,
      billingPeriod, number, `First school-fee installment for ${candidate.childName}`,
      candidate.monthlyFeeCents],
  );
  const invoice = saved.rows[0];
  if (invoice) {
    await deliverInvoice(invoice, true, true);
    return invoice;
  }
  const existing = await query<CreatedInvoice>(
    `SELECT id,tenant_id AS "tenantId",parent_account_id AS "parentAccountId",
       branch_id AS "branchId",invoice_number AS "invoiceNumber",description,
       amount_cents AS "amountCents",due_on::text AS "dueOn"
     FROM invoices
     WHERE tenant_id=$1 AND application_id=$2 AND invoice_type='SCHOOL_FEES' AND billing_period=$3
     LIMIT 1`,
    [tenantId, applicationId, billingPeriod],
  );
  return existing.rows[0] ?? null;
}

export async function ensureAcceptanceInvoice(input: {
  tenantId: string;
  applicationId: string;
  parentAccountId: string;
  branchId: string | null;
  childName: string;
  amountCents: number;
  createdBy?: string | null;
}) {
  if (input.amountCents <= 0) return null;
  const number = invoiceNumber();
  const saved = await query<CreatedInvoice>(
    `INSERT INTO invoices(
       tenant_id,parent_account_id,branch_id,application_id,invoice_type,
       invoice_number,description,amount_cents,due_on,created_by
     ) VALUES($1,$2,$3,$4,'ACCEPTANCE',$5,$6,$7,current_date + 7,$8)
     ON CONFLICT (tenant_id,application_id,invoice_type)
       WHERE application_id IS NOT NULL AND invoice_type='ACCEPTANCE'
     DO NOTHING
     RETURNING id,tenant_id AS "tenantId",parent_account_id AS "parentAccountId",
       branch_id AS "branchId",invoice_number AS "invoiceNumber",description,
       amount_cents AS "amountCents",due_on::text AS "dueOn"`,
    [input.tenantId, input.parentAccountId, input.branchId, input.applicationId, number,
      `Acceptance balance for ${input.childName}`, input.amountCents, input.createdBy ?? null],
  );
  const invoice = saved.rows[0];
  if (invoice) await deliverInvoice(invoice, false);
  if (invoice) return invoice;
  const existing = await query<CreatedInvoice>(
    `SELECT id,tenant_id AS "tenantId",parent_account_id AS "parentAccountId",
       branch_id AS "branchId",invoice_number AS "invoiceNumber",description,
       amount_cents AS "amountCents",due_on::text AS "dueOn"
     FROM invoices WHERE tenant_id=$1 AND application_id=$2 AND invoice_type='ACCEPTANCE' LIMIT 1`,
    [input.tenantId, input.applicationId],
  );
  return existing.rows[0] ?? null;
}

export async function ensureMonthlySchoolFeeInvoices(tenantId?: string, applicationId?: string) {
  const candidates = await query<BillingCandidate>(
    `SELECT a.tenant_id AS "tenantId",a.id AS "applicationId",
       a.parent_account_id AS "parentAccountId",p.branch_id AS "branchId",
       a.child_name AS "childName",p.monthly_fee_cents AS "monthlyFeeCents",
       p.preferred_start_date::text AS "preferredStartDate"
     FROM applications a
     JOIN application_preferences p ON p.application_id=a.id
     JOIN students s ON s.application_id=a.id AND s.enrollment_status='ENROLLED'
     JOIN parent_accounts pa ON pa.id=a.parent_account_id AND pa.is_active=true
     WHERE a.status IN ('APPROVED','ENROLLED')
       AND a.parent_account_id IS NOT NULL
       AND p.monthly_fee_cents > 0
       AND p.preferred_start_date <= (date_trunc('month',current_date) + interval '1 month - 1 day')::date
       AND ($1::uuid IS NULL OR a.tenant_id=$1)
       AND ($2::uuid IS NULL OR a.id=$2)`,
    [tenantId ?? null, applicationId ?? null],
  );
  const period = new Date();
  period.setDate(1);
  const billingPeriod = period.toISOString().slice(0, 10);
  let created = 0;
  for (const candidate of candidates.rows) {
    const number = invoiceNumber();
    const saved = await query<CreatedInvoice>(
      `INSERT INTO invoices(
         tenant_id,parent_account_id,branch_id,application_id,invoice_type,billing_period,
         invoice_number,description,amount_cents,due_on
       ) VALUES($1,$2,$3,$4,'SCHOOL_FEES',$5,$6,$7,$8,
         GREATEST(current_date,($5::date + interval '6 days')::date))
       ON CONFLICT (tenant_id,application_id,invoice_type,billing_period)
         WHERE application_id IS NOT NULL AND invoice_type='SCHOOL_FEES' AND billing_period IS NOT NULL
       DO NOTHING
       RETURNING id,tenant_id AS "tenantId",parent_account_id AS "parentAccountId",
         branch_id AS "branchId",invoice_number AS "invoiceNumber",description,
         amount_cents AS "amountCents",due_on::text AS "dueOn"`,
      [candidate.tenantId, candidate.parentAccountId, candidate.branchId, candidate.applicationId,
        billingPeriod, number, `Monthly school fees for ${candidate.childName}`, candidate.monthlyFeeCents],
    );
    if (!saved.rows[0]) continue;
    created += 1;
    await deliverInvoice(saved.rows[0], true);
  }
  return { eligible: candidates.rows.length, created };
}

export async function ensureMonthlySchoolFeeInvoicesThrottled(tenantId: string) {
  const month = new Date().toISOString().slice(0, 7);
  const acquired = await acquireCacheLock(`school-fee-invoices:${tenantId}:${month}`, 86_400);
  if (!acquired) return { eligible: 0, created: 0, skipped: true };
  return { ...(await ensureMonthlySchoolFeeInvoices(tenantId)), skipped: false };
}
