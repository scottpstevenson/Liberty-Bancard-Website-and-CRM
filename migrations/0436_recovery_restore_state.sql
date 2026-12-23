-- Legacy restore callers must not leave a Trash marker behind for the next archive.
CREATE FUNCTION crm_clear_restored_recovery_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM crm_recovery_state WHERE kind=CASE WHEN TG_TABLE_NAME='contacts' THEN 'contact' ELSE 'deal' END AND record_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_clear_restored_contact_state AFTER UPDATE OF archived_at ON contacts
 FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL) EXECUTE FUNCTION crm_clear_restored_recovery_state();
CREATE TRIGGER crm_clear_restored_deal_state AFTER UPDATE OF archived_at ON deals
 FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL) EXECUTE FUNCTION crm_clear_restored_recovery_state();
