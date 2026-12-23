ALTER TABLE companies ADD COLUMN IF NOT EXISTS steward_user_id varchar REFERENCES users(id) ON DELETE RESTRICT;
UPDATE companies SET steward_user_id=created_by_user_id WHERE steward_user_id IS NULL AND created_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS companies_steward_idx ON companies(steward_user_id,id);
CREATE OR REPLACE FUNCTION crm_company_creator_and_steward() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.steward_user_id := coalesce(NEW.steward_user_id,NEW.created_by_user_id);
 ELSIF NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id THEN
  RAISE EXCEPTION 'COMPANY_CREATOR_IS_IMMUTABLE';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_company_creator_and_steward ON companies;
CREATE TRIGGER crm_company_creator_and_steward BEFORE INSERT OR UPDATE ON companies
 FOR EACH ROW EXECUTE FUNCTION crm_company_creator_and_steward();
