ALTER TABLE parent_accounts
  ADD COLUMN IF NOT EXISTS zoho_contact_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_parent_accounts_zoho_contact
  ON parent_accounts (tenant_id, zoho_contact_id)
  WHERE zoho_contact_id IS NOT NULL;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS zoho_invoice_id text,
  ADD COLUMN IF NOT EXISTS zoho_sync_status text NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS zoho_sync_error text,
  ADD COLUMN IF NOT EXISTS zoho_synced_at timestamptz;

ALTER TABLE invoices
  DROP CONSTRAINT IF EXISTS invoices_zoho_sync_status_check;

ALTER TABLE invoices
  ADD CONSTRAINT invoices_zoho_sync_status_check
  CHECK (zoho_sync_status IN ('PENDING','SYNCED','FAILED','DISABLED'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_zoho_invoice
  ON invoices (tenant_id, zoho_invoice_id)
  WHERE zoho_invoice_id IS NOT NULL;

ALTER TABLE invoice_payments
  ADD COLUMN IF NOT EXISTS zoho_payment_id text,
  ADD COLUMN IF NOT EXISTS zoho_sync_status text NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS zoho_sync_error text,
  ADD COLUMN IF NOT EXISTS zoho_synced_at timestamptz;

ALTER TABLE invoice_payments
  DROP CONSTRAINT IF EXISTS invoice_payments_zoho_sync_status_check;

ALTER TABLE invoice_payments
  ADD CONSTRAINT invoice_payments_zoho_sync_status_check
  CHECK (zoho_sync_status IN ('PENDING','SYNCED','FAILED','DISABLED'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_payments_zoho_payment
  ON invoice_payments (zoho_payment_id)
  WHERE zoho_payment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS zoho_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
