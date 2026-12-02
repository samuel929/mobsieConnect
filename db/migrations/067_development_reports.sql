CREATE TABLE IF NOT EXISTS development_reports (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2027 AND 2200),
  term smallint NOT NULL CHECK (term BETWEEN 1 AND 4),
  band text NOT NULL CHECK (band IN ('Stage 1 & 2', 'Stage 3 & 4', 'Grade R')),
  ratings jsonb NOT NULL DEFAULT '{}',
  comments text NOT NULL DEFAULT '',
  days_absent integer CHECK (days_absent >= 0),
  teacher_name text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, student_id, year, term)
);

INSERT INTO dashboard_role_permissions (role_id, permission_key, granted)
SELECT id, 'Reports & analytics', true
FROM dashboard_roles
WHERE name = 'Teacher' AND is_system
ON CONFLICT (role_id, permission_key) DO UPDATE SET granted = EXCLUDED.granted;
