-- Local retention only. No provider dispatch, status conversion, cascade or purge.
CREATE TABLE IF NOT EXISTS crm_work_trash (
 object_kind text NOT NULL CHECK(object_kind IN ('task','ticket','rfi')),
 object_id integer NOT NULL CHECK(object_id>0),
 trashed_at timestamptz NOT NULL DEFAULT now(), trashed_by text NOT NULL,
 reason text NOT NULL, restored_at timestamptz, restored_by text,
 PRIMARY KEY(object_kind,object_id)
);
CREATE INDEX IF NOT EXISTS crm_work_trash_active ON crm_work_trash(object_kind,object_id) WHERE restored_at IS NULL;
CREATE TABLE IF NOT EXISTS crm_work_trash_receipts (
 actor_id text NOT NULL, command_id uuid NOT NULL, intent_hash text NOT NULL,
 result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,command_id)
);
-- Fence older/background writers too. Restoration alone may clear retained state.
CREATE OR REPLACE FUNCTION crm_guard_trashed_work() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM crm_work_trash WHERE object_kind=TG_ARGV[0] AND object_id=OLD.id AND restored_at IS NULL)
 AND (TG_OP='DELETE' OR current_setting('crm.work_trash_command',true) IS DISTINCT FROM 'on') THEN
  RAISE EXCEPTION 'Work is in local Trash. Restore it before changing it.' USING ERRCODE='55000';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_task_trash_guard ON tasks;
CREATE TRIGGER crm_task_trash_guard BEFORE UPDATE OR DELETE ON tasks FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work('task');
DROP TRIGGER IF EXISTS crm_ticket_trash_guard ON tickets;
CREATE TRIGGER crm_ticket_trash_guard BEFORE UPDATE OR DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work('ticket');
DROP TRIGGER IF EXISTS crm_rfi_trash_guard ON rfis;
CREATE TRIGGER crm_rfi_trash_guard BEFORE UPDATE OR DELETE ON rfis FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work('rfi');

CREATE OR REPLACE FUNCTION crm_work_is_active(kind text, work_id integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS(SELECT 1 FROM crm_work_trash WHERE object_kind=kind AND object_id=work_id AND restored_at IS NULL)
$$;

-- Serialize child writes against case Trash without removing retained evidence.
CREATE OR REPLACE FUNCTION crm_guard_trashed_case_child() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM tickets WHERE id=NEW.ticket_id FOR SHARE;
 IF NOT crm_work_is_active('ticket',NEW.ticket_id) THEN
  RAISE EXCEPTION 'Case is in local Trash. Restore it before adding linked effects.' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_ticket_comment_trash_guard ON ticket_comments;
CREATE TRIGGER crm_ticket_comment_trash_guard BEFORE INSERT OR UPDATE ON ticket_comments FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child();
DROP TRIGGER IF EXISTS crm_ticket_action_trash_guard ON crm_service_actions;
CREATE TRIGGER crm_ticket_action_trash_guard BEFORE INSERT OR UPDATE ON crm_service_actions FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child();
DROP TRIGGER IF EXISTS crm_ticket_reply_trash_guard ON crm_portal_replies;
CREATE TRIGGER crm_ticket_reply_trash_guard BEFORE INSERT OR UPDATE ON crm_portal_replies FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child();

CREATE OR REPLACE FUNCTION crm_guard_trashed_rfi_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_type='rfi' THEN
  PERFORM id FROM rfis WHERE id=NEW.source_id FOR SHARE;
  IF NOT crm_work_is_active('rfi',NEW.source_id) THEN
   RAISE EXCEPTION 'RFI is in local Trash. Restore it before linked review actions.' USING ERRCODE='55000';
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_rfi_review_trash_guard ON review_queue;
CREATE TRIGGER crm_rfi_review_trash_guard BEFORE INSERT OR UPDATE ON review_queue FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_rfi_review();

DROP TRIGGER IF EXISTS crm_task_case_trash_guard ON tasks;
CREATE TRIGGER crm_task_case_trash_guard BEFORE INSERT OR UPDATE OF ticket_id ON tasks FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child();
