ALTER TABLE application_preferences
  ADD COLUMN IF NOT EXISTS fee_payer_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fee_payer_phone text NOT NULL DEFAULT '';

UPDATE application_preferences p
SET fee_payer_email = COALESCE(NULLIF(trim(p.fee_payer_email), ''), a.parent_email::text, ''),
    fee_payer_phone = COALESCE(NULLIF(trim(p.fee_payer_phone), ''), a.parent_phone, '')
FROM applications a
WHERE a.id = p.application_id
  AND (trim(p.fee_payer_email) = '' OR trim(p.fee_payer_phone) = '');
