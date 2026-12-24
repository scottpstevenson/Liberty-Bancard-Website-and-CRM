ALTER TABLE contacts ADD COLUMN IF NOT EXISTS edit_version integer NOT NULL DEFAULT 1;
CREATE OR REPLACE FUNCTION crm_contact_edit_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.edit_version := OLD.edit_version + 1;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_contact_edit_version ON contacts;
CREATE TRIGGER crm_contact_edit_version BEFORE UPDATE ON contacts
 FOR EACH ROW EXECUTE FUNCTION crm_contact_edit_version();
