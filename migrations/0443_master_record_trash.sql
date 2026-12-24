-- Reversible LOCAL master Trash, separate from Archive. Source rows and all
-- relationships remain retained. No expiry, cascade, purge or provider effects.
ALTER TABLE crm_master_record_retention ADD COLUMN IF NOT EXISTS restore_state text;
ALTER TABLE crm_master_record_retention DROP CONSTRAINT IF EXISTS crm_master_record_retention_state_check;
ALTER TABLE crm_master_record_retention ADD CONSTRAINT crm_master_record_retention_state_check CHECK(state IN ('active','archived','trashed'));
ALTER TABLE crm_master_record_retention DROP CONSTRAINT IF EXISTS crm_master_record_retention_restore_state_check;
ALTER TABLE crm_master_record_retention ADD CONSTRAINT crm_master_record_retention_restore_state_check CHECK(
 (state='trashed' AND restore_state IS NOT NULL AND restore_state IN ('active','archived')) OR
 (state<>'trashed' AND restore_state IS NULL)
);
CREATE INDEX IF NOT EXISTS crm_master_retention_trash ON crm_master_record_retention(kind,record_id) WHERE state='trashed';
