ALTER TABLE team_members
  ADD COLUMN IF NOT EXISTS id_number text,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS residential_address text,
  ADD COLUMN IF NOT EXISTS emergency_contact_name text,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone text,
  ADD COLUMN IF NOT EXISTS employment_type text,
  ADD COLUMN IF NOT EXISTS employment_start_date date,
  ADD COLUMN IF NOT EXISTS qualifications text,
  ADD COLUMN IF NOT EXISTS professional_registration_number text,
  ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS team_member_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_member_id uuid NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ID_COPY','CV','QUALIFICATION','POLICE_CLEARANCE','CONTRACT','OTHER')),
  file_url text NOT NULL,
  public_id text NOT NULL,
  original_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp')),
  bytes bigint NOT NULL CHECK (bytes > 0),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_member_id, kind)
);

CREATE INDEX IF NOT EXISTS team_member_documents_member_idx
  ON team_member_documents (team_member_id, uploaded_at DESC);
