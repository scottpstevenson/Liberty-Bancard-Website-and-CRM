-- No scheduled purge. Local deletion is separately gated in the command handler.
CREATE TABLE IF NOT EXISTS crm_deletion_holds (
 kind text NOT NULL,record_key text NOT NULL, PRIMARY KEY(kind,record_key)
);
CREATE TABLE IF NOT EXISTS crm_deletion_audit (
 kind text NOT NULL,record_key text NOT NULL,actor_id text NOT NULL,
 deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason text NOT NULL CHECK(reason IN ('duplicate','entered_in_error','approved_request')),
 PRIMARY KEY(kind,record_key)
);
CREATE TABLE IF NOT EXISTS crm_user_trash (
 user_id varchar PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
 replacement_id varchar NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 trashed_by varchar NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 trashed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(user_id<>replacement_id AND user_id<>trashed_by)
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_deletion_protection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='crm_deletion_audit' THEN
  RAISE EXCEPTION 'Deletion audit cannot be changed' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM crm_deletion_audit WHERE kind='user' AND record_key=OLD.id) THEN
  RAISE EXCEPTION 'Deleted identity is retained for attribution only' USING ERRCODE='23514';
 END IF;
 IF NEW.account_state='active' AND EXISTS(SELECT 1 FROM crm_user_trash WHERE user_id=OLD.id) THEN
  RAISE EXCEPTION 'Restore the user from Trash before reactivation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_deletion_audit_guard ON crm_deletion_audit;
CREATE TRIGGER crm_deletion_audit_guard BEFORE UPDATE OR DELETE ON crm_deletion_audit FOR EACH ROW EXECUTE FUNCTION crm_deletion_protection();
DROP TRIGGER IF EXISTS crm_deleted_user_guard ON users;
CREATE TRIGGER crm_deleted_user_guard BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION crm_deletion_protection();
