-- Index the high-volume access paths used by the parent app and dashboard.
-- Keep these indexes tenant-scoped so a large tenant cannot force scans across
-- every other tenant's records.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_applications_tenant_parent_created
  ON applications (tenant_id, parent_account_id, created_at DESC, id DESC)
  WHERE parent_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_applications_tenant_effective_submitted
  ON applications (tenant_id, (COALESCE(submitted_at, created_at)) DESC, status, id)
  WHERE status <> 'DRAFT';

CREATE INDEX IF NOT EXISTS idx_students_tenant_parent_created
  ON students (tenant_id, parent_account_id, created_at DESC, id DESC)
  WHERE parent_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_tenant_application
  ON students (tenant_id, application_id)
  WHERE application_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_tenant_branch_enrollment_class
  ON students (tenant_id, branch_id, enrollment_status, class_name, grade, id);

CREATE INDEX IF NOT EXISTS idx_attendance_tenant_student_date
  ON attendance_registers (tenant_id, student_id, attendance_date DESC)
  INCLUDE (status, branch_id);

CREATE INDEX IF NOT EXISTS idx_attendance_tenant_date_branch
  ON attendance_registers (tenant_id, attendance_date DESC, branch_id, student_id)
  INCLUDE (status);

CREATE INDEX IF NOT EXISTS idx_application_documents_review_cover
  ON application_documents (application_id, review_status, kind);

CREATE INDEX IF NOT EXISTS idx_mobile_deliveries_parent_notification
  ON mobile_notification_deliveries (parent_account_id, notification_id, created_at DESC)
  INCLUDE (read_at);

CREATE INDEX IF NOT EXISTS idx_parent_messages_tenant_parent_created
  ON parent_messages (tenant_id, parent_account_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_consent_parent_tenant_signed
  ON consent_form_completions (parent_account_id, tenant_id, signed_at DESC);

CREATE INDEX IF NOT EXISTS idx_newsletters_tenant_status_branch_published
  ON newsletters (tenant_id, status, branch_id, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_shop_order_payments_status_paid
  ON shop_order_payments (status, paid_at DESC, order_id)
  INCLUDE (amount_gross_cents, amount_cents)
  WHERE status = 'COMPLETE';

CREATE INDEX IF NOT EXISTS idx_shop_orders_tenant_parent_created
  ON shop_orders (tenant_id, parent_account_id, created_at DESC, id DESC)
  WHERE parent_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_parent_accounts_tenant_name_trgm
  ON parent_accounts USING gin (lower(name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_parent_accounts_tenant_email_trgm
  ON parent_accounts USING gin (lower(email::text) gin_trgm_ops);

