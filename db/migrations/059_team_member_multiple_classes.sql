CREATE TABLE IF NOT EXISTS team_member_classes (
  team_member_id uuid NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  class_name text NOT NULL,
  position smallint NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_member_id, class_name),
  UNIQUE (team_member_id, position)
);

CREATE INDEX IF NOT EXISTS team_member_classes_member_idx
  ON team_member_classes (team_member_id, position);

INSERT INTO team_member_classes (team_member_id, class_name, position)
SELECT id, title, 1
FROM team_members
WHERE NULLIF(trim(title), '') IS NOT NULL
ON CONFLICT DO NOTHING;
