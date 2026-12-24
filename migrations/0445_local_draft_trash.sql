-- Reversible local draft retention only. No DELETE, provider operation or cascade.
CREATE TABLE IF NOT EXISTS crm_draft_trash (
 kind text NOT NULL CHECK(kind IN ('campaign','sequence')),object_id integer NOT NULL,
 state text NOT NULL CHECK(state IN ('trashed','restored')),version integer NOT NULL DEFAULT 1,
 before_snapshot jsonb NOT NULL,reason text NOT NULL,trashed_by text NOT NULL,
 trashed_at timestamptz NOT NULL DEFAULT now(),restored_by text,restored_at timestamptz,
 PRIMARY KEY(kind,object_id)
);
CREATE INDEX IF NOT EXISTS crm_draft_trash_state_idx ON crm_draft_trash(kind,state,object_id);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_guard_draft_trash_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text;
BEGIN
 k:=CASE WHEN TG_TABLE_NAME='campaigns' THEN 'campaign' ELSE 'sequence' END;
 IF TG_OP='DELETE' AND EXISTS(SELECT 1 FROM crm_draft_trash WHERE kind=k AND object_id=OLD.id) THEN
  RAISE EXCEPTION 'DRAFT_TRASH_HISTORY_RETAINED' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM crm_draft_trash WHERE kind=k AND object_id=OLD.id AND state='trashed') THEN
  RAISE EXCEPTION 'DRAFT_IN_TRASH_RESTORE_REQUIRED' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER crm_campaign_trash_parent BEFORE UPDATE OR DELETE ON campaigns FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_parent();
CREATE TRIGGER crm_sequence_trash_parent BEFORE UPDATE OR DELETE ON follow_up_sequences FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_parent();
--> statement-breakpoint
-- Writers serialize against the parent's Trash command before any local claim.
CREATE OR REPLACE FUNCTION crm_guard_draft_trash_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb;k text;parent_id integer;old_parent integer;related_parent integer;enrollment integer;old_data jsonb;
BEGIN
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 k:=TG_ARGV[0];parent_id:=(row_data->>TG_ARGV[1])::integer;
 IF TG_OP<>'INSERT' THEN old_data:=to_jsonb(OLD);old_parent:=(old_data->>TG_ARGV[1])::integer; END IF;
 IF TG_TABLE_NAME='campaign_queue_items' THEN SELECT campaign_id INTO parent_id FROM campaign_queue_runs WHERE id=(row_data->>'queue_run_id')::uuid; SELECT campaign_id INTO old_parent FROM campaign_queue_runs WHERE id=(old_data->>'queue_run_id')::uuid; END IF;
 IF TG_TABLE_NAME='outbound_send_log' THEN SELECT sequence_id INTO related_parent FROM sequence_enrollments WHERE id=(row_data->>'sequence_enrollment_id')::integer; END IF;
 IF k='campaign' THEN PERFORM id FROM campaigns WHERE id IN(parent_id,old_parent,related_parent) ORDER BY id FOR UPDATE;
 ELSE PERFORM id FROM follow_up_sequences WHERE id IN(parent_id,old_parent,related_parent) ORDER BY id FOR UPDATE; END IF;
 IF EXISTS(SELECT 1 FROM crm_draft_trash WHERE kind=k AND object_id IN(parent_id,old_parent,related_parent) AND state='trashed') THEN
  RAISE EXCEPTION 'DRAFT_IN_TRASH_WORK_REFUSED' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME IN ('sequence_enrollments','outbound_messages') AND old_data->'metadata' ? 'draftTrashHold' THEN
  IF TG_OP='DELETE' OR row_data->'metadata'->'draftTrashHold' IS DISTINCT FROM old_data->'metadata'->'draftTrashHold' OR
   (TG_TABLE_NAME='sequence_enrollments' AND (row_data->>'status' IS DISTINCT FROM 'paused' OR row_data->>'next_action_at' IS NOT NULL)) OR
   (TG_TABLE_NAME='outbound_messages' AND (row_data->>'status' IS DISTINCT FROM 'cancelled' OR row_data->>'scheduled_for' IS NOT NULL)) THEN
   RAISE EXCEPTION 'TRASHED_SCHEDULE_REQUIRES_NEW_REVIEWED_WORK' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_TABLE_NAME='campaign_queue_runs' AND old_data->>'failure_code'='DRAFT_IN_TRASH' AND
  (TG_OP='DELETE' OR row_data->>'state' IS DISTINCT FROM 'cancelled' OR row_data->>'failure_code' IS DISTINCT FROM 'DRAFT_IN_TRASH' OR row_data->>'claim_token' IS NOT NULL) THEN
  RAISE EXCEPTION 'TRASHED_QUEUE_CANNOT_RESUME' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='campaign_queue_items' AND EXISTS(SELECT 1 FROM campaign_queue_runs WHERE id=(row_data->>'queue_run_id')::uuid AND failure_code='DRAFT_IN_TRASH') THEN
  RAISE EXCEPTION 'TRASHED_QUEUE_ITEM_RETAINED' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='post_enrichment_enrollment_intents' AND old_data->>'last_error_code'='DRAFT_IN_TRASH' AND (TG_OP='DELETE' OR row_data->>'status' IS DISTINCT FROM 'cancelled' OR row_data->>'last_error_code' IS DISTINCT FROM 'DRAFT_IN_TRASH') THEN
  RAISE EXCEPTION 'TRASHED_INTAKE_INTENT_CANNOT_RESUME' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='outbound_send_log' AND TG_OP<>'DELETE' THEN
  enrollment:=(row_data->>'sequence_enrollment_id')::integer;
  IF EXISTS(SELECT 1 FROM sequence_enrollments WHERE id=enrollment AND metadata ? 'draftTrashHold') THEN
   RAISE EXCEPTION 'TRASHED_SCHEDULE_DISPATCH_REFUSED' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER crm_campaign_trash_steps BEFORE INSERT OR UPDATE OR DELETE ON campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
CREATE TRIGGER crm_campaign_trash_messages BEFORE INSERT OR UPDATE OR DELETE ON outbound_messages FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
CREATE TRIGGER crm_campaign_trash_queues BEFORE INSERT OR UPDATE OR DELETE ON campaign_queue_runs FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
CREATE TRIGGER crm_campaign_trash_previews BEFORE INSERT OR UPDATE OR DELETE ON campaign_previews FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
CREATE TRIGGER crm_campaign_trash_approvals BEFORE INSERT OR UPDATE OR DELETE ON campaign_approvals FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
CREATE TRIGGER crm_sequence_trash_steps BEFORE INSERT OR UPDATE OR DELETE ON sequence_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
CREATE TRIGGER crm_sequence_trash_members BEFORE INSERT OR UPDATE OR DELETE ON sequence_enrollments FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
CREATE TRIGGER crm_sequence_trash_claims BEFORE INSERT OR UPDATE ON outbound_send_log FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');

CREATE TRIGGER crm_campaign_trash_queue_items BEFORE INSERT OR UPDATE OR DELETE ON campaign_queue_items FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','unused_parent');
--> statement-breakpoint
-- Editable step removal leaves a full undo record, including its original ID.
CREATE TABLE IF NOT EXISTS crm_campaign_step_trash (
 step_id integer PRIMARY KEY,campaign_id integer NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
 state text NOT NULL CHECK(state IN ('trashed','restored')),version integer NOT NULL DEFAULT 1,
 snapshot jsonb NOT NULL,removed_by text NOT NULL,removed_at timestamptz NOT NULL DEFAULT now(),
 restored_by text,restored_at timestamptz
);
CREATE INDEX IF NOT EXISTS crm_campaign_step_trash_parent_idx ON crm_campaign_step_trash(campaign_id,state,step_id);
CREATE OR REPLACE FUNCTION crm_guard_campaign_step_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM crm_campaign_step_trash WHERE step_id=OLD.id AND campaign_id=OLD.campaign_id AND state='trashed' AND snapshot=to_jsonb(OLD)) THEN
  RAISE EXCEPTION 'STEP_REMOVAL_REQUIRES_RETAINED_TRASH_SNAPSHOT' USING ERRCODE='23514';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER crm_retain_removed_campaign_step BEFORE DELETE ON campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_campaign_step_removal();

CREATE TRIGGER crm_sequence_trash_intakes BEFORE INSERT OR UPDATE OR DELETE ON post_enrichment_enrollment_intents FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
