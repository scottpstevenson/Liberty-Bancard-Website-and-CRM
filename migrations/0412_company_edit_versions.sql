-- Version every company update, including existing callers. No business rows are created.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS edit_version integer NOT NULL DEFAULT 1;
CREATE OR REPLACE FUNCTION crm_bump_company_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.edit_version=OLD.edit_version+1; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS crm_company_edit_version ON companies;
CREATE TRIGGER crm_company_edit_version BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION crm_bump_company_version();
