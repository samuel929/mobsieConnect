import { createHash } from "crypto";
import { query } from "./db";

type ZohoConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  organizationId: string;
  accountsUrl: string;
  apiBaseUrl: string;
};

type TokenCache = { value: string; expiresAt: number };

declare global {
  var __mobsieZohoToken: TokenCache | undefined;
}

function cleanUrl(value: string) {
  return value.trim().replace(/\/$/, "");
}

export function zohoConfiguration() {
  const values = {
    clientId: process.env.ZOHO_CLIENT_ID?.trim(),
    clientSecret: process.env.ZOHO_CLIENT_SECRET?.trim(),
    refreshToken: process.env.ZOHO_REFRESH_TOKEN?.trim(),
    organizationId: process.env.ZOHO_ORGANIZATION_ID?.trim(),
  };
  const missing = Object.entries(values)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  return {
    enabled: process.env.ZOHO_ENABLED?.trim().toLowerCase() === "true",
    configured: missing.length === 0,
    missing,
    organizationId: values.organizationId ?? null,
  };
}

function getConfig(): ZohoConfig | null {
  const state = zohoConfiguration();
  if (!state.enabled || !state.configured) return null;
  return {
    clientId: process.env.ZOHO_CLIENT_ID!.trim(),
    clientSecret: process.env.ZOHO_CLIENT_SECRET!.trim(),
    refreshToken: process.env.ZOHO_REFRESH_TOKEN!.trim(),
    organizationId: process.env.ZOHO_ORGANIZATION_ID!.trim(),
    accountsUrl: cleanUrl(process.env.ZOHO_ACCOUNTS_URL ?? "https://accounts.zoho.com"),
    apiBaseUrl: cleanUrl(process.env.ZOHO_API_BASE_URL ?? "https://www.zohoapis.com/invoice/v3")
      .replace(/\/books\/v3$/i, "/invoice/v3"),
  };
}

async function accessToken(config: ZohoConfig) {
  const cached = global.__mobsieZohoToken;
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
  const body = new URLSearchParams({
    refresh_token: config.refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
  });
  const response = await fetch(`${config.accountsUrl}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !data.access_token) {
    throw new Error(`Zoho OAuth failed: ${data.error ?? response.status}`);
  }
  global.__mobsieZohoToken = {
    value: data.access_token,
    expiresAt: Date.now() + Math.max(300, Number(data.expires_in ?? 3600)) * 1000,
  };
  return data.access_token;
}

export async function zohoRequest<T>(
  config: ZohoConfig,
  path: string,
  init: { method?: string; body?: unknown } = {},
) {
  const token = await accessToken(config);
  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(
    `${config.apiBaseUrl}${path}${separator}organization_id=${encodeURIComponent(config.organizationId)}`,
    {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        Accept: "application/json",
        "X-com-zoho-invoice-organizationid": config.organizationId,
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
  );
  const data = await response.json().catch(() => ({})) as T & { code?: number; message?: string };
  if (!response.ok || (typeof data.code === "number" && data.code !== 0)) {
    throw new Error(`Zoho Invoice request failed (${response.status}): ${data.message ?? "Unknown error"}`);
  }
  return data;
}

function errorMessage(error: unknown) {
  return (error instanceof Error ? error.message : "Zoho Invoice synchronization failed").slice(0, 1000);
}

const RESOURCES = {
  CONTACT: { path: "/contacts", key: "contacts", id: "contact_id" },
  ESTIMATE: { path: "/estimates", key: "estimates", id: "estimate_id" },
  INVOICE: { path: "/invoices", key: "invoices", id: "invoice_id" },
  PAYMENT: { path: "/customerpayments", key: "customerpayments", id: "payment_id" },
  EXPENSE: { path: "/expenses", key: "expenses", id: "expense_id" },
  ITEM: { path: "/items", key: "items", id: "item_id" },
} as const;
export type ZohoRecordType = keyof typeof RESOURCES;

function resource(type: string) {
  const value = RESOURCES[type.toUpperCase() as ZohoRecordType];
  if (!value) throw new Error("Unsupported Zoho Invoice record type.");
  return value;
}

async function listZohoRecords(config: ZohoConfig, type: ZohoRecordType) {
  const definition = resource(type);
  const records: Record<string, unknown>[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await zohoRequest<Record<string, unknown>>(config, `${definition.path}?page=${page}&per_page=200`);
    const batch = Array.isArray(response[definition.key]) ? response[definition.key] as Record<string, unknown>[] : [];
    records.push(...batch);
    const context = response.page_context as { has_more_page?: boolean } | undefined;
    if (!context?.has_more_page || batch.length === 0) break;
  }
  return records;
}

async function cacheRecords(tenantId: string, type: ZohoRecordType, records: Record<string, unknown>[]) {
  const definition = resource(type);
  for (const record of records) {
    const id = String(record[definition.id] ?? "").trim();
    if (!id) continue;
    await query(
      `INSERT INTO zoho_records(tenant_id,record_type,zoho_id,payload,zoho_modified_at,synced_at)
       VALUES($1,$2,$3,$4::jsonb,$5,now())
       ON CONFLICT(tenant_id,record_type,zoho_id) DO UPDATE SET payload=excluded.payload,
         zoho_modified_at=excluded.zoho_modified_at,synced_at=now()`,
      [tenantId, type, id, JSON.stringify(record), record.last_modified_time || record.updated_time || null],
    );
  }
}

type LocalParent = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  zohoContactId: string | null;
  branchId: string | null;
};

function textValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function contactEmail(contact: Record<string, unknown> | undefined) {
  if (!contact) return "";
  const direct = textValue(contact.email);
  if (direct) return direct.toLowerCase();
  const persons = Array.isArray(contact.contact_persons)
    ? contact.contact_persons as Record<string, unknown>[]
    : [];
  const primary = persons.find(person => Boolean(person.is_primary_contact)) ?? persons[0];
  return textValue(primary?.email).toLowerCase();
}

function contactPayload(parent: Pick<LocalParent, "id" | "name" | "email" | "phone">, contactName = parent.name) {
  const names = parent.name.trim().split(/\s+/);
  return {
    contact_name: contactName,
    contact_type: "customer",
    contact_persons: [{
      first_name: names.shift() || parent.name,
      last_name: names.join(" ") || undefined,
      email: parent.email,
      phone: parent.phone ?? undefined,
      mobile: parent.phone ?? undefined,
      is_primary_contact: true,
    }],
    notes: `Mobsie parent account ${parent.id}`,
  };
}

async function syncParentsToZoho(
  config: ZohoConfig,
  tenantId: string,
  contacts: Record<string, unknown>[],
) {
  const parentResult = await query<LocalParent>(
    `SELECT id,name,email::text AS email,phone,zoho_contact_id AS "zohoContactId",
       preferred_branch_id AS "branchId"
     FROM parent_accounts
     WHERE tenant_id=$1 AND is_active=true
     ORDER BY created_at ASC`,
    [tenantId],
  );
  const contactsById = new Map(contacts.map(contact => [textValue(contact.contact_id), contact]));
  const contactsByEmail = new Map<string, Record<string, unknown>>();
  const usedNames = new Set<string>();
  for (const contact of contacts) {
    const email = contactEmail(contact);
    if (email && !contactsByEmail.has(email)) contactsByEmail.set(email, contact);
    const name = textValue(contact.contact_name).toLowerCase();
    if (name) usedNames.add(name);
  }

  let created = 0;
  let linked = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const parent of parentResult.rows) {
    const email = parent.email.trim().toLowerCase();
    if (!email) {
      failed += 1;
      errors.push(`${parent.name}: missing email address`);
      continue;
    }
    try {
      const existing = (parent.zohoContactId && contactsById.get(parent.zohoContactId))
        || contactsByEmail.get(email);
      let contactId = textValue(existing?.contact_id);
      if (!contactId) {
        const baseName = parent.name.trim() || email;
        const contactName = usedNames.has(baseName.toLowerCase())
          ? `${baseName} (${email})`.slice(0, 200)
          : baseName;
        const response = await zohoRequest<{ contact?: Record<string, unknown> }>(config, "/contacts", {
          method: "POST",
          body: contactPayload(parent, contactName),
        });
        contactId = textValue(response.contact?.contact_id);
        if (!contactId) throw new Error("Zoho Invoice did not return a contact ID.");
        const createdContact = response.contact ?? {
          contact_id: contactId,
          contact_name: contactName,
          contact_persons: contactPayload(parent, contactName).contact_persons,
        };
        contacts.push(createdContact);
        contactsById.set(contactId, createdContact);
        contactsByEmail.set(email, createdContact);
        usedNames.add(contactName.toLowerCase());
        created += 1;
      } else if (parent.zohoContactId !== contactId) {
        linked += 1;
      }
      await query(
        `UPDATE parent_accounts SET zoho_contact_id=$2,updated_at=now()
         WHERE id=$1 AND zoho_contact_id IS DISTINCT FROM $2`,
        [parent.id, contactId],
      );
    } catch (error) {
      failed += 1;
      errors.push(`${parent.name}: ${errorMessage(error)}`);
    }
  }
  return { total: parentResult.rowCount ?? parentResult.rows.length, created, linked, failed, errors };
}

function invoiceDescription(invoice: Record<string, unknown>) {
  const subject = textValue(invoice.subject);
  if (subject) return subject;
  const items = Array.isArray(invoice.line_items)
    ? invoice.line_items as Record<string, unknown>[]
    : [];
  const firstItem = items[0];
  return textValue(firstItem?.description)
    || textValue(firstItem?.name)
    || textValue(invoice.reference_number)
    || textValue(invoice.invoice_number)
    || "Zoho invoice";
}

function localInvoiceStatus(value: unknown) {
  const status = textValue(value).toLowerCase();
  if (status === "paid") return "PAID";
  if (["void", "cancelled", "canceled"].includes(status)) return "CANCELLED";
  return "DUE";
}

async function importZohoInvoices(
  tenantId: string,
  invoices: Record<string, unknown>[],
  contacts: Record<string, unknown>[],
) {
  const parentResult = await query<LocalParent>(
    `SELECT id,name,email::text AS email,phone,zoho_contact_id AS "zohoContactId",
       preferred_branch_id AS "branchId"
     FROM parent_accounts WHERE tenant_id=$1`,
    [tenantId],
  );
  const parents = parentResult.rows;
  const contactsById = new Map(contacts.map(contact => [textValue(contact.contact_id), contact]));
  let linked = 0;
  let unmatched = 0;

  for (const invoice of invoices) {
    const zohoInvoiceId = textValue(invoice.invoice_id);
    const invoiceNumber = textValue(invoice.invoice_number);
    const zohoContactId = textValue(invoice.customer_id);
    if (!zohoInvoiceId || !invoiceNumber || !zohoContactId) {
      unmatched += 1;
      continue;
    }

    const contact = contactsById.get(zohoContactId);
    const email = (textValue(invoice.email) || contactEmail(contact)).toLowerCase();
    const customerName = textValue(invoice.customer_name).toLowerCase();
    let parent = parents.find(item => item.zohoContactId === zohoContactId);
    if (!parent && email) parent = parents.find(item => item.email.toLowerCase() === email);
    if (!parent && customerName) {
      const nameMatches = parents.filter(item => item.name.trim().toLowerCase() === customerName);
      if (nameMatches.length === 1) parent = nameMatches[0];
    }
    if (!parent) {
      unmatched += 1;
      continue;
    }

    if (!parent.zohoContactId) {
      await query(
        `UPDATE parent_accounts SET zoho_contact_id=$2,updated_at=now()
         WHERE id=$1 AND zoho_contact_id IS NULL`,
        [parent.id, zohoContactId],
      );
      parent.zohoContactId = zohoContactId;
    }

    const total = Number(invoice.total ?? invoice.balance ?? 0);
    const amountCents = Math.max(1, Math.round((Number.isFinite(total) ? total : 0) * 100));
    const issuedOn = textValue(invoice.date) || new Date().toISOString().slice(0, 10);
    const dueOn = textValue(invoice.due_date) || issuedOn;
    const status = localInvoiceStatus(invoice.status);
    const paidAt = status === "PAID"
      ? textValue(invoice.last_payment_date) || textValue(invoice.updated_time) || issuedOn
      : null;
    const description = invoiceDescription(invoice);

    const existing = await query<{ id: string }>(
      `SELECT id FROM invoices WHERE tenant_id=$1 AND zoho_invoice_id=$2 LIMIT 1`,
      [tenantId, zohoInvoiceId],
    );
    if (existing.rows[0]) {
      await query(
        `UPDATE invoices SET parent_account_id=$2,branch_id=$3,invoice_number=$4,
           description=$5,amount_cents=$6,issued_on=$7,due_on=$8,status=$9,
           paid_at=$10,zoho_sync_status='SYNCED',zoho_sync_error=NULL,
           zoho_synced_at=now(),updated_at=now()
         WHERE id=$1`,
        [existing.rows[0].id, parent.id, parent.branchId, invoiceNumber, description,
          amountCents, issuedOn, dueOn, status, paidAt],
      );
    } else {
      await query(
        `INSERT INTO invoices(
           tenant_id,parent_account_id,branch_id,invoice_number,description,
           amount_cents,issued_on,due_on,status,paid_at,zoho_invoice_id,
           zoho_sync_status,zoho_synced_at
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'SYNCED',now())
         ON CONFLICT(tenant_id,invoice_number) DO UPDATE SET
           parent_account_id=excluded.parent_account_id,
           branch_id=excluded.branch_id,
           description=excluded.description,
           amount_cents=excluded.amount_cents,
           issued_on=excluded.issued_on,
           due_on=excluded.due_on,
           status=excluded.status,
           paid_at=excluded.paid_at,
           zoho_invoice_id=excluded.zoho_invoice_id,
           zoho_sync_status='SYNCED',zoho_sync_error=NULL,
           zoho_synced_at=now(),updated_at=now()`,
        [tenantId, parent.id, parent.branchId, invoiceNumber, description, amountCents,
          issuedOn, dueOn, status, paidAt, zohoInvoiceId],
      );
    }
    linked += 1;
  }

  return { linked, unmatched };
}

export async function syncAllZohoData(tenantId: string) {
  const config = getConfig();
  if (!config) throw new Error("Zoho Invoice is not enabled or is missing credentials.");
  await query(
    `INSERT INTO zoho_sync_state(tenant_id,organization_id,status,last_attempt_at,updated_at)
     VALUES($1,$2,'RUNNING',now(),now()) ON CONFLICT(tenant_id) DO UPDATE SET status='RUNNING',last_attempt_at=now(),last_error=NULL,updated_at=now()`,
    [tenantId, config.organizationId],
  );
  const counts: Record<string, number> = {};
  try {
    const recordsByType = new Map<ZohoRecordType, Record<string, unknown>[]>();
    for (const type of Object.keys(RESOURCES) as ZohoRecordType[]) {
      const records = await listZohoRecords(config, type);
      recordsByType.set(type, records);
      await cacheRecords(tenantId, type, records);
      counts[type.toLowerCase()] = records.length;
    }
    const contacts = recordsByType.get("CONTACT") ?? [];
    const parentSync = await syncParentsToZoho(config, tenantId, contacts);
    counts.parents = parentSync.total;
    counts.parentContactsCreated = parentSync.created;
    counts.parentContactsLinked = parentSync.linked;
    counts.parentContactsFailed = parentSync.failed;
    counts.contact = contacts.length;
    await cacheRecords(tenantId, "CONTACT", contacts);
    const imported = await importZohoInvoices(
      tenantId,
      recordsByType.get("INVOICE") ?? [],
      contacts,
    );
    counts.invoicesLinked = imported.linked;
    counts.invoicesUnmatched = imported.unmatched;
    await query(`UPDATE zoho_sync_state SET status='SYNCED',last_sync_at=now(),last_error=NULL,record_counts=$2::jsonb,updated_at=now() WHERE tenant_id=$1`, [tenantId, JSON.stringify(counts)]);
    return counts;
  } catch (error) {
    await query(`UPDATE zoho_sync_state SET status='FAILED',last_error=$2,updated_at=now() WHERE tenant_id=$1`, [tenantId, errorMessage(error)]);
    throw error;
  }
}

export async function zohoSyncState(tenantId: string) {
  const result = await query<Record<string, unknown>>(
    `SELECT status,organization_id AS "organizationId",last_attempt_at::text AS "lastAttemptAt",
       last_sync_at::text AS "lastSyncAt",last_error AS "lastError",record_counts AS counts
     FROM zoho_sync_state WHERE tenant_id=$1`, [tenantId]);
  return result.rows[0] ?? null;
}

export async function cachedZohoRecords(tenantId: string, type: ZohoRecordType) {
  const result = await query<{ payload: Record<string, unknown> }>(
    `SELECT payload FROM zoho_records WHERE tenant_id=$1 AND record_type=$2 ORDER BY zoho_modified_at DESC NULLS LAST,synced_at DESC`,
    [tenantId, type]);
  return result.rows.map(row => row.payload);
}

export async function manageZohoRecord(type: ZohoRecordType, options: { id?: string; method?: string; body?: unknown; action?: string }) {
  const config = getConfig();
  if (!config) throw new Error("Zoho Invoice is not enabled or is missing credentials.");
  const definition = resource(type);
  let path = options.id ? `${definition.path}/${encodeURIComponent(options.id)}` : definition.path;
  if (options.action === "send") path += "/email";
  if (options.action === "mark-sent") path += "/status/sent";
  if (options.action === "accept") path += "/status/accepted";
  if (type === "ESTIMATE" && options.action === "convert") {
    path = `/invoices/fromestimates?estimate_ids=${encodeURIComponent(options.id ?? "")}`;
  }
  return zohoRequest<Record<string, unknown>>(config, path, { method: options.method, body: options.body });
}

export async function zohoInvoicePdf(invoiceId: string) {
  const config = getConfig();
  if (!config) throw new Error("Zoho Invoice is not enabled or is missing credentials.");
  const token = await accessToken(config);
  const response = await fetch(`${config.apiBaseUrl}/invoices/${encodeURIComponent(invoiceId)}?accept=pdf&organization_id=${encodeURIComponent(config.organizationId)}`, {
    headers: { Authorization: `Zoho-oauthtoken ${token}`, "X-com-zoho-invoice-organizationid": config.organizationId, Accept: "application/pdf" },
  });
  if (!response.ok) throw new Error(`Zoho Invoice PDF request failed (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

type InvoiceRecord = {
  id: string;
  tenantId: string;
  zohoInvoiceId: string | null;
  invoiceNumber: string;
  description: string;
  amountCents: number;
  issuedOn: string;
  dueOn: string;
  parentId: string;
  parentName: string;
  parentEmail: string;
  parentPhone: string | null;
  zohoContactId: string | null;
};

async function invoiceRecord(invoiceId: string) {
  const result = await query<InvoiceRecord>(
    `SELECT invoice.id,invoice.tenant_id AS "tenantId",invoice.zoho_invoice_id AS "zohoInvoiceId",
       invoice.invoice_number AS "invoiceNumber",invoice.description,invoice.amount_cents AS "amountCents",
       invoice.issued_on::text AS "issuedOn",invoice.due_on::text AS "dueOn",
       parent.id AS "parentId",parent.name AS "parentName",parent.email::text AS "parentEmail",
       parent.phone AS "parentPhone",parent.zoho_contact_id AS "zohoContactId"
     FROM invoices invoice JOIN parent_accounts parent ON parent.id=invoice.parent_account_id
     WHERE invoice.id=$1 LIMIT 1`,
    [invoiceId],
  );
  return result.rows[0] ?? null;
}

async function ensureContact(config: ZohoConfig, invoice: InvoiceRecord) {
  if (invoice.zohoContactId) return invoice.zohoContactId;
  const response = await zohoRequest<{ contact?: { contact_id?: string } }>(config, "/contacts", {
    method: "POST",
    body: contactPayload({
      id: invoice.parentId,
      name: invoice.parentName,
      email: invoice.parentEmail,
      phone: invoice.parentPhone,
    }),
  });
  const contactId = response.contact?.contact_id;
  if (!contactId) throw new Error("Zoho Invoice did not return a contact ID.");
  await query(
    `UPDATE parent_accounts SET zoho_contact_id=COALESCE(zoho_contact_id,$2),updated_at=now()
     WHERE id=$1`,
    [invoice.parentId, contactId],
  );
  return contactId;
}

export async function syncInvoiceToZoho(invoiceId: string) {
  const config = getConfig();
  if (!config) {
    await query(`UPDATE invoices SET zoho_sync_status='DISABLED',zoho_sync_error=NULL WHERE id=$1`, [invoiceId]);
    return { synced: false, disabled: true };
  }
  try {
    const invoice = await invoiceRecord(invoiceId);
    if (!invoice) throw new Error("Local invoice was not found.");
    if (invoice.zohoInvoiceId) {
      await query(
        `UPDATE invoices SET zoho_sync_status='SYNCED',zoho_sync_error=NULL,zoho_synced_at=COALESCE(zoho_synced_at,now()) WHERE id=$1`,
        [invoiceId],
      );
      return { synced: true, zohoInvoiceId: invoice.zohoInvoiceId };
    }
    const customerId = await ensureContact(config, invoice);
    const response = await zohoRequest<{ invoice?: { invoice_id?: string } }>(config, "/invoices", {
      method: "POST",
      body: {
        customer_id: customerId,
        invoice_number: invoice.invoiceNumber,
        ignore_auto_number_generation: true,
        date: invoice.issuedOn,
        due_date: invoice.dueOn,
        reference_number: invoice.invoiceNumber,
        notes: `Created by Mobsie Connect. Local invoice ID: ${invoice.id}`,
        line_items: [{
          name: invoice.description,
          description: invoice.description,
          quantity: 1,
          rate: invoice.amountCents / 100,
        }],
      },
    });
    const zohoInvoiceId = response.invoice?.invoice_id;
    if (!zohoInvoiceId) throw new Error("Zoho Invoice did not return an invoice ID.");
    await query(
      `UPDATE invoices SET zoho_invoice_id=$2,zoho_sync_status='SYNCED',zoho_sync_error=NULL,zoho_synced_at=now()
       WHERE id=$1`,
      [invoiceId, zohoInvoiceId],
    );
    return { synced: true, zohoInvoiceId };
  } catch (error) {
    await query(
      `UPDATE invoices SET zoho_sync_status='FAILED',zoho_sync_error=$2 WHERE id=$1`,
      [invoiceId, errorMessage(error)],
    );
    return { synced: false, error: errorMessage(error) };
  }
}

export async function emailZohoInvoice(invoiceId: string) {
  const config = getConfig();
  if (!config) return { sent: false, disabled: true };
  try {
    let invoice = await invoiceRecord(invoiceId);
    if (!invoice) throw new Error("Local invoice was not found.");
    if (!invoice.zohoInvoiceId) {
      const sync = await syncInvoiceToZoho(invoiceId);
      if (!sync.synced) throw new Error(sync.error ?? "The invoice could not be synchronized to Zoho.");
      invoice = await invoiceRecord(invoiceId);
    }
    if (!invoice?.zohoInvoiceId) throw new Error("Zoho invoice ID is unavailable.");
    if (!invoice.parentEmail.trim()) throw new Error("The parent does not have an email address.");
    await zohoRequest<Record<string, unknown>>(
      config,
      `/invoices/${encodeURIComponent(invoice.zohoInvoiceId)}/email?send_attachment=true`,
      {
        method: "POST",
        body: {
          send_from_org_email_id: false,
          to_mail_ids: [invoice.parentEmail.trim()],
          subject: `Invoice ${invoice.invoiceNumber} from Mobsie Connect`,
          body: `Dear ${invoice.parentName},<br><br>Your invoice ${invoice.invoiceNumber} for ${invoice.description} is attached.<br><br>Thank you.<br>Mobsie Connect`,
        },
      },
    );
    return { sent: true, email: invoice.parentEmail, zohoInvoiceId: invoice.zohoInvoiceId };
  } catch (error) {
    return { sent: false, error: errorMessage(error) };
  }
}

function zohoPaymentMode(value: string | null) {
  const code = (value ?? "payfast").toLowerCase();
  if (code === "eft") return "banktransfer";
  if (["cc", "dc", "ap"].includes(code)) return "creditcard";
  return "onlinepayment";
}

export async function syncInvoicePaymentToZoho(paymentId: string) {
  const config = getConfig();
  if (!config) {
    await query(`UPDATE invoice_payments SET zoho_sync_status='DISABLED',zoho_sync_error=NULL WHERE id=$1`, [paymentId]);
    return { synced: false, disabled: true };
  }
  try {
    const paymentResult = await query<{
      id: string; invoiceId: string; zohoPaymentId: string | null; reference: string;
      amountCents: number; paidAt: string | null; paymentMethod: string | null;
    }>(
      `SELECT payment.id,payment.invoice_id AS "invoiceId",payment.zoho_payment_id AS "zohoPaymentId",
         COALESCE(payment.pf_payment_id,payment.merchant_payment_id) AS reference,
         COALESCE(payment.amount_gross_cents,payment.amount_cents) AS "amountCents",
         payment.paid_at::text AS "paidAt",payment.payment_method AS "paymentMethod"
       FROM invoice_payments payment WHERE payment.id=$1 AND payment.status='COMPLETE'`,
      [paymentId],
    );
    const payment = paymentResult.rows[0];
    if (!payment) throw new Error("A completed local payment was not found.");
    if (payment.zohoPaymentId) return { synced: true, zohoPaymentId: payment.zohoPaymentId };
    let invoice = await invoiceRecord(payment.invoiceId);
    if (!invoice) throw new Error("Local invoice was not found.");
    if (!invoice.zohoInvoiceId) {
      const invoiceSync = await syncInvoiceToZoho(invoice.id);
      if (!invoiceSync.synced) throw new Error(invoiceSync.error ?? "Invoice must synchronize before its payment.");
      invoice = await invoiceRecord(payment.invoiceId);
    }
    if (!invoice?.zohoInvoiceId) throw new Error("Zoho invoice ID is unavailable.");
    const customerId = await ensureContact(config, invoice);
    const response = await zohoRequest<{ payment?: { payment_id?: string } }>(config, "/customerpayments", {
      method: "POST",
      body: {
        customer_id: customerId,
        payment_mode: zohoPaymentMode(payment.paymentMethod),
        amount: payment.amountCents / 100,
        date: (payment.paidAt ?? new Date().toISOString()).slice(0, 10),
        reference_number: payment.reference,
        description: `PayFast payment for ${invoice.invoiceNumber}`,
        invoices: [{ invoice_id: invoice.zohoInvoiceId, amount_applied: payment.amountCents / 100 }],
      },
    });
    const zohoPaymentId = response.payment?.payment_id;
    if (!zohoPaymentId) throw new Error("Zoho Invoice did not return a customer payment ID.");
    await query(
      `UPDATE invoice_payments SET zoho_payment_id=$2,zoho_sync_status='SYNCED',zoho_sync_error=NULL,zoho_synced_at=now()
       WHERE id=$1`,
      [paymentId, zohoPaymentId],
    );
    return { synced: true, zohoPaymentId };
  } catch (error) {
    await query(
      `UPDATE invoice_payments SET zoho_sync_status='FAILED',zoho_sync_error=$2 WHERE id=$1`,
      [paymentId, errorMessage(error)],
    );
    return { synced: false, error: errorMessage(error) };
  }
}

export function webhookEventKey(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function reconcileZohoInvoice(payload: Record<string, unknown>) {
  const invoice = (payload.invoice && typeof payload.invoice === "object" ? payload.invoice : payload) as Record<string, unknown>;
  const zohoInvoiceId = String(invoice.invoice_id ?? invoice.invoiceId ?? "").trim();
  if (!zohoInvoiceId) return { matched: false };
  const status = String(invoice.status ?? "").toLowerCase();
  const nextStatus = status === "paid" ? "PAID" : ["void", "cancelled"].includes(status) ? "CANCELLED" : null;
  const result = await query(
    `UPDATE invoices SET
       status=COALESCE($2,status),
       paid_at=CASE WHEN $2='PAID' THEN COALESCE(paid_at,now()) ELSE paid_at END,
       zoho_sync_status='SYNCED',zoho_sync_error=NULL,zoho_synced_at=now(),updated_at=now()
     WHERE zoho_invoice_id=$1 RETURNING id`,
    [zohoInvoiceId, nextStatus],
  );
  return { matched: result.rowCount === 1 };
}

export async function verifyZohoConnection() {
  const config = getConfig();
  const state = zohoConfiguration();
  if (!config) return { ...state, connected: false };
  try {
    const response = await zohoRequest<{ organizations?: Array<{ organization_id?: string; name?: string; currency_code?: string }> }>(config, "/organizations");
    const organization = response.organizations?.find(item => String(item.organization_id) === config.organizationId) ?? null;
    return {
      ...state,
      connected: Boolean(organization?.organization_id),
      organization,
    };
  } catch (error) {
    return { ...state, connected: false, error: errorMessage(error) };
  }
}

export async function retryPendingZohoSync(tenantId: string) {
  const invoices = await query<{id:string}>(
    `SELECT id FROM invoices
     WHERE tenant_id=$1 AND zoho_sync_status IN ('PENDING','FAILED','DISABLED')
     ORDER BY created_at ASC LIMIT 50`,
    [tenantId],
  );
  let invoicesSynced = 0;
  for (const invoice of invoices.rows) {
    if ((await syncInvoiceToZoho(invoice.id)).synced) invoicesSynced += 1;
  }
  const payments = await query<{id:string}>(
    `SELECT payment.id FROM invoice_payments payment
     JOIN invoices invoice ON invoice.id=payment.invoice_id
     WHERE invoice.tenant_id=$1 AND payment.status='COMPLETE'
       AND payment.zoho_sync_status IN ('PENDING','FAILED','DISABLED')
     ORDER BY payment.created_at ASC LIMIT 50`,
    [tenantId],
  );
  let paymentsSynced = 0;
  for (const payment of payments.rows) {
    if ((await syncInvoicePaymentToZoho(payment.id)).synced) paymentsSynced += 1;
  }
  return {
    invoicesFound: invoices.rowCount,
    invoicesSynced,
    paymentsFound: payments.rowCount,
    paymentsSynced,
  };
}
