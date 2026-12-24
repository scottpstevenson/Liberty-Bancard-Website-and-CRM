-- Shared child claims coexist; the Trash owner retains its exclusive parent lock.
CREATE OR REPLACE FUNCTION crm_guard_draft_trash_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb;k text;parent_id integer;old_parent integer;related_parent integer;enrollment integer;old_data jsonb;
BEGIN
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 k:=TG_ARGV[0];parent_id:=(row_data->>TG_ARGV[1])::integer;
 IF TG_OP<>'INSERT' THEN old_data:=to_jsonb(OLD);old_parent:=(old_data->>TG_ARGV[1])::integer; END IF;
 IF TG_TABLE_NAME='campaign_queue_items' THEN SELECT campaign_id INTO parent_id FROM campaign_queue_runs WHERE id=(row_data->>'queue_run_id')::uuid; SELECT campaign_id INTO old_parent FROM campaign_queue_runs WHERE id=(old_data->>'queue_run_id')::uuid; END IF;
 IF TG_TABLE_NAME='outbound_send_log' THEN SELECT sequence_id INTO related_parent FROM sequence_enrollments WHERE id=(row_data->>'sequence_enrollment_id')::integer; END IF;
 IF k='campaign' THEN PERFORM id FROM campaigns WHERE id IN(parent_id,old_parent,related_parent) ORDER BY id FOR KEY SHARE;
 ELSE PERFORM id FROM follow_up_sequences WHERE id IN(parent_id,old_parent,related_parent) ORDER BY id FOR KEY SHARE; END IF;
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

DROP TRIGGER IF EXISTS crm_campaign_trash_steps ON campaign_steps;
CREATE TRIGGER crm_campaign_trash_steps BEFORE INSERT OR UPDATE OF campaign_id,step_order,step_type,delay_days,subject,body_template,channel OR DELETE ON campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
DROP TRIGGER IF EXISTS crm_campaign_trash_messages ON outbound_messages;
CREATE TRIGGER crm_campaign_trash_messages BEFORE INSERT OR UPDATE OF campaign_id,step_id,status,scheduled_for,sending_at,sent_at,metadata,ghl_message_id,to_email,to_phone,subject,body,personalized_subject,personalized_body,contact_id,prospect_id,channel OR DELETE ON outbound_messages FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
DROP TRIGGER IF EXISTS crm_campaign_trash_queues ON campaign_queue_runs;
CREATE TRIGGER crm_campaign_trash_queues BEFORE INSERT OR UPDATE OF campaign_id,state,failure_code,claim_token,lease_expires_at OR DELETE ON campaign_queue_runs FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
DROP TRIGGER IF EXISTS crm_campaign_trash_previews ON campaign_previews;
CREATE TRIGGER crm_campaign_trash_previews BEFORE INSERT OR UPDATE OF campaign_id,status,targeting_hash,expires_at,consumed_at OR DELETE ON campaign_previews FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
DROP TRIGGER IF EXISTS crm_campaign_trash_approvals ON campaign_approvals;
CREATE TRIGGER crm_campaign_trash_approvals BEFORE INSERT OR UPDATE OF campaign_id,revision,scope_hash OR DELETE ON campaign_approvals FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','campaign_id');
DROP TRIGGER IF EXISTS crm_sequence_trash_steps ON sequence_steps;
CREATE TRIGGER crm_sequence_trash_steps BEFORE INSERT OR UPDATE OF sequence_id,step_order,action_type,delay_days,delay_hours,subject,body,config,template_id,variant_b_subject,variant_b_body OR DELETE ON sequence_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
DROP TRIGGER IF EXISTS crm_sequence_trash_members ON sequence_enrollments;
CREATE TRIGGER crm_sequence_trash_members BEFORE INSERT OR UPDATE OF sequence_id,contact_id,deal_id,current_step,status,next_action_at,metadata,website_admission_id OR DELETE ON sequence_enrollments FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
DROP TRIGGER IF EXISTS crm_sequence_trash_claims ON outbound_send_log;
CREATE TRIGGER crm_sequence_trash_claims BEFORE INSERT OR UPDATE OF sequence_id,sequence_enrollment_id,contact_id,channel,status,idempotency_key ON outbound_send_log FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
DROP TRIGGER IF EXISTS crm_campaign_trash_queue_items ON campaign_queue_items;
CREATE TRIGGER crm_campaign_trash_queue_items BEFORE INSERT OR UPDATE OF queue_run_id,step_id,contact_id,disposition,outbound_message_id OR DELETE ON campaign_queue_items FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('campaign','unused_parent');
DROP TRIGGER IF EXISTS crm_sequence_trash_intakes ON post_enrichment_enrollment_intents;
CREATE TRIGGER crm_sequence_trash_intakes BEFORE INSERT OR UPDATE OF sequence_id,status,last_error_code,claim_token,lease_expires_at OR DELETE ON post_enrichment_enrollment_intents FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child('sequence','sequence_id');
