CREATE TABLE IF NOT EXISTS user_teacher_classes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_name text NOT NULL,
  position smallint NOT NULL DEFAULT 1 CHECK (position BETWEEN 1 AND 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, class_name),
  UNIQUE (user_id, position)
);

CREATE INDEX IF NOT EXISTS user_teacher_classes_user_idx
  ON user_teacher_classes (user_id, position);

-- Preserve existing teacher scopes as the primary assignment.
INSERT INTO user_teacher_classes (user_id, class_name, position)
SELECT u.id, member.title, 1
FROM users u
JOIN LATERAL (
  SELECT tm.title
  FROM team_members tm
  WHERE tm.tenant_id=u.tenant_id
    AND tm.branch_id=u.branch_id
    AND lower(tm.contact_email::text)=lower(u.email::text)
    AND NULLIF(trim(tm.title),'') IS NOT NULL
  ORDER BY tm.updated_at DESC, tm.created_at DESC
  LIMIT 1
) member ON true
WHERE u.role='TEACHER'
ON CONFLICT DO NOTHING;
