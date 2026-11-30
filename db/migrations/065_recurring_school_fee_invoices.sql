ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS application_id uuid REFERENCES applications(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invoice_type text NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS billing_period date;

DO $$ BEGIN
  ALTER TABLE invoices ADD CONSTRAINT invoices_invoice_type_check
    CHECK (invoice_type IN ('MANUAL','ACCEPTANCE','SCHOOL_FEES'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_acceptance_once
  ON invoices (tenant_id, application_id, invoice_type)
  WHERE application_id IS NOT NULL AND invoice_type = 'ACCEPTANCE';

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_school_fees_period
  ON invoices (tenant_id, application_id, invoice_type, billing_period)
  WHERE application_id IS NOT NULL AND invoice_type = 'SCHOOL_FEES' AND billing_period IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoices_open_school_fees
  ON invoices (tenant_id, status, due_on, billing_period)
  WHERE invoice_type = 'SCHOOL_FEES' AND status = 'DUE';
