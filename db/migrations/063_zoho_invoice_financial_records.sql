CREATE TABLE IF NOT EXISTS zoho_sync_state (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  organization_id text NOT NULL,
  status text NOT NULL DEFAULT 'NEVER' CHECK (status IN ('NEVER','RUNNING','SYNCED','FAILED')),
  last_attempt_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  record_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS zoho_records (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN ('CONTACT','ESTIMATE','INVOICE','PAYMENT','EXPENSE','ITEM')),
  zoho_id text NOT NULL,
  payload jsonb NOT NULL,
  zoho_modified_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, record_type, zoho_id)
);

CREATE INDEX IF NOT EXISTS zoho_records_type_idx ON zoho_records(tenant_id, record_type, synced_at DESC);
