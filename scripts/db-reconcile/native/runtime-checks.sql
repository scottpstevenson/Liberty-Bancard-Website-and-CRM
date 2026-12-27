-- Runtime helpers are confined to this connection's temporary schema.
CREATE FUNCTION pg_temp.native_expect_error(command text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE observed text;
BEGIN
  BEGIN
    EXECUTE command;
  EXCEPTION WHEN OTHERS THEN observed := SQLERRM;
  END;
  IF observed IS NULL OR position(expected IN observed)=0 THEN
    RAISE EXCEPTION 'Expected %, observed % for %',expected,coalesce(observed,'SUCCESS'),command;
  END IF;
END $$;
CREATE FUNCTION pg_temp.native_assert(ok boolean, message text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION '%',message; END IF; END $$;

-- Exercise every attached unconditional append-only function through its
-- actual trigger, including UPDATE OF variants and both forbidden operations.
DO $test$
DECLARE r record; col text; operation text; command text; observed text; attempts int:=0;
BEGIN
 FOR r IN
   SELECT t.tgrelid::regclass relation,t.tgname,t.tgtype,p.prosrc
   FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid
   WHERE c.relnamespace=pg_my_temp_schema() AND p.prosrc ~* '^\s*BEGIN\s+RAISE EXCEPTION'
 LOOP
   EXECUTE format('ALTER TABLE %s DISABLE TRIGGER USER',r.relation);
   EXECUTE format('INSERT INTO %s DEFAULT VALUES',r.relation);
   EXECUTE format('ALTER TABLE %s ENABLE TRIGGER USER',r.relation);
   SELECT a.attname INTO col FROM pg_attribute a JOIN pg_trigger t ON t.tgrelid=a.attrelid
     WHERE t.tgrelid=r.relation AND t.tgname=r.tgname AND a.attnum>0 AND NOT a.attisdropped
       AND (t.tgattr=''::int2vector OR a.attnum=ANY(t.tgattr)) ORDER BY a.attnum LIMIT 1;
   FOREACH operation IN ARRAY ARRAY['UPDATE','DELETE'] LOOP
     IF (operation='UPDATE' AND (r.tgtype & 16)=0) OR (operation='DELETE' AND (r.tgtype & 8)=0) THEN CONTINUE; END IF;
     IF operation='UPDATE' THEN command:=format('UPDATE %s SET %I=%I',r.relation,col,col);
     ELSE command:=format('DELETE FROM %s',r.relation); END IF;
     observed:=NULL;
     BEGIN EXECUTE command; EXCEPTION WHEN raise_exception THEN observed:=SQLERRM; END;
     IF observed IS NULL THEN RAISE EXCEPTION 'Append-only trigger % accepted %',r.tgname,operation; END IF;
     attempts:=attempts+1;
   END LOOP;
   EXECUTE format('ALTER TABLE %s DISABLE TRIGGER USER',r.relation);
   EXECUTE format('DELETE FROM %s',r.relation);
   EXECUTE format('ALTER TABLE %s ENABLE TRIGGER USER',r.relation);
 END LOOP;
 IF attempts<100 THEN RAISE EXCEPTION 'Insufficient append-only branch coverage: %',attempts; END IF;
 RAISE NOTICE '% append-only operation probes passed',attempts;
END $test$;

INSERT INTO cro03_source_subjects(id,subject_type,subject_key,source_system,created_at)
VALUES('11111111-1111-1111-1111-111111111111','business','native-test','native-test',now());
UPDATE cro03_source_subjects SET tombstoned_at=now();
UPDATE cro03_source_subjects SET tombstoned_at=NULL;
SELECT pg_temp.native_expect_error('UPDATE cro03_source_subjects SET subject_key=''changed''','CRO03_IMMUTABLE_ROW_GUARD');
SELECT pg_temp.native_expect_error('DELETE FROM cro03_source_subjects','CRO03_IMMUTABLE_ROW_GUARD');

INSERT INTO contact_source_events(id,contact_id,event_key,source_category,source_type,actor_type,last_seen_at)
VALUES(899,900,'test','test','test','test',now());
UPDATE contact_source_events SET last_seen_at=now()+interval '1 day';
SELECT pg_temp.native_expect_error('UPDATE contact_source_events SET last_seen_at=now()-interval ''1 day''','CRO02_SOURCE_EVENT_LAST_SEEN_REGRESSION');
SELECT pg_temp.native_expect_error('UPDATE contact_source_events SET event_key=''changed''','CRO02_SOURCE_EVENT_IMMUTABLE');

-- Same-contact enforcement retains the deferred constraint behavior.
INSERT INTO contacts(id,primary_source_event_id) VALUES(900,899);
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;
SELECT pg_temp.native_expect_error('INSERT INTO contacts(id,primary_source_event_id) VALUES(901,899); SET CONSTRAINTS ALL IMMEDIATE','CRO02_PRIMARY_SOURCE_CONTACT_MISMATCH');

-- Graph writer takes each table-specific branch and increments both revisions.
INSERT INTO contact_business_link_decisions(contact_id,business_id,created_at) VALUES(900,910,now());
INSERT INTO legacy_company_mapping_decisions(company_id,business_id,created_at) VALUES(920,910,now());
INSERT INTO commercial_relationship_reviews(contact_id,business_id,created_at) VALUES(900,910,now());
INSERT INTO contact_identity_observations(contact_id) VALUES(900);
INSERT INTO contact_merge_redirects(deprecated_contact_id,survivor_contact_id) VALUES(930,900);
SELECT pg_temp.native_assert((SELECT count(*)=5 FROM commercial_membership_revisions),'five graph edges expected');
SELECT pg_temp.native_assert((SELECT count(*)=4 FROM commercial_subject_revisions),'four graph subjects expected');
UPDATE contact_business_link_decisions SET superseded_at=now();
SELECT pg_temp.native_assert((SELECT revision=2 FROM commercial_membership_revisions WHERE edge_type='contact_business'),'edge revision did not increment');
SELECT pg_temp.native_expect_error('UPDATE contact_business_link_decisions SET superseded_at=now()+interval ''1 day''','CRO02_DECISION_IMMUTABLE');
SELECT pg_temp.native_expect_error('DELETE FROM contact_business_link_decisions','CRO02_DECISION_IMMUTABLE');

INSERT INTO cro07_attempts(provider_account_id,provider_source) VALUES('test','test');
UPDATE cro07_attempts SET provider_source=provider_source;
SELECT pg_temp.native_expect_error('UPDATE cro07_attempts SET provider_source=''changed''','cro07_attempts.provider_source is immutable');
INSERT INTO cro07_releases(sender_route,provider_source) VALUES('test','test');
SELECT pg_temp.native_expect_error('UPDATE cro07_releases SET sender_route=''changed''','cro07_releases.sender_route is immutable');

INSERT INTO provider_operations(sfp_dispatch_receipt,sfp_dispatch_receipt_fingerprint) VALUES(NULL,NULL);
UPDATE provider_operations SET sfp_dispatch_receipt='{}',sfp_dispatch_receipt_fingerprint='test';
SELECT pg_temp.native_expect_error('UPDATE provider_operations SET sfp_dispatch_receipt=''[1]''','SFP_DISPATCH_RECEIPT_IMMUTABLE');
INSERT INTO provider_operations(sfp_dispatch_receipt,sfp_dispatch_receipt_fingerprint) VALUES(NULL,NULL);
SELECT pg_temp.native_expect_error('UPDATE provider_operations SET sfp_dispatch_receipt=''{}'' WHERE sfp_dispatch_receipt IS NULL','SFP_DISPATCH_RECEIPT_PAIR_REQUIRED');

-- Deterministic serialization keys are observable as transaction-level locks.
INSERT INTO canonical_source_links(business_id) VALUES(987654);
INSERT INTO sdr_merchants(business_id) VALUES(987655);
INSERT INTO sfp_outreach_eligibility DEFAULT VALUES;
DO $test$ DECLARE key text; fingerprint bigint; BEGIN
 FOREACH key IN ARRAY ARRAY['sfp-business-safety-v1:987654','sfp-business-safety-v1:987655','sfp-eligibility-projection-global-v1'] LOOP
  fingerprint:=hashtextextended(key,0);
  IF NOT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory' AND pid=pg_backend_pid() AND granted
    AND classid::bigint=((fingerprint>>32)&4294967295) AND objid::bigint=(fingerprint&4294967295) AND objsubid=1) THEN
    RAISE EXCEPTION 'serialization lock missing: %',key;
  END IF;
 END LOOP;
END $test$;

INSERT INTO cr06_artifacts(id,artifact_kind,governance_state) VALUES('11111111-1111-1111-1111-111111111111','program','approved_inactive');
SELECT pg_temp.native_expect_error('INSERT INTO cr06_artifacts(artifact_kind,governance_state) VALUES(''content_version'',''approved_inactive'')','CR06_APPROVED_ARTIFACT_TOPOLOGY_INVALID');
SELECT pg_temp.native_expect_error('UPDATE cr06_artifacts SET governance_state=''draft''','CR06_ARTIFACT_STATE_TRANSITION_FORBIDDEN');
SELECT pg_temp.native_expect_error('UPDATE cr06_artifacts SET content_hash=''changed''','CR06_APPROVED_ARTIFACT_IMMUTABLE');
UPDATE cr06_artifacts SET governance_state='retired';
SELECT pg_temp.native_expect_error('DELETE FROM cr06_artifacts','CR06_HISTORY_DELETE_FORBIDDEN');

INSERT INTO cr06_preparation_runs(id,dependency_snapshot,dependency_version,state)
VALUES('11111111-1111-1111-1111-111111111111','{"v":1}',1,'building');
INSERT INTO cr06_manual_task_intents(preparation_run_id,dependency_snapshot,dependency_version)
VALUES('11111111-1111-1111-1111-111111111111','{}',1);
SELECT pg_temp.native_assert((SELECT dependency_snapshot='{"v":1}' FROM cr06_manual_task_intents),'task dependencies not derived');
SELECT pg_temp.native_expect_error('INSERT INTO cr06_manual_task_intents(preparation_run_id,dependency_snapshot,dependency_version) VALUES(''11111111-1111-1111-1111-111111111111'',''{"bad":1}'',1)','CR06_MANUAL_TASK_DEPENDENCY_MISMATCH');
UPDATE cr06_preparation_runs SET state='ready_held';
SELECT pg_temp.native_assert((SELECT receipt->>'state'='ready_held' FROM cr06_preparation_runs),'preparation receipt not derived');
SELECT pg_temp.native_expect_error('UPDATE cr06_preparation_runs SET prepared_count=5','CR06_PREPARATION_RUN_MUTATION_FORBIDDEN');

INSERT INTO cr06_prepared_enrollments(id,contact_id,state) VALUES('11111111-1111-1111-1111-111111111111',900,'ready_held');
INSERT INTO cr06_delivery_intents(prepared_enrollment_id) VALUES('11111111-1111-1111-1111-111111111111');
SELECT pg_temp.native_assert((SELECT recipient_contact_id=900 FROM cr06_delivery_intents),'recipient not derived');
SELECT pg_temp.native_expect_error('INSERT INTO cr06_delivery_intents(prepared_enrollment_id,recipient_contact_id) VALUES(''11111111-1111-1111-1111-111111111111'',901)','CR06_DELIVERY_INTENT_RECIPIENT_MISMATCH');
SELECT pg_temp.native_expect_error('UPDATE cr06_delivery_intents SET recipient_contact_id=901','CR06_DELIVERY_INTENT_MUTATION_FORBIDDEN');

INSERT INTO cr06_campaign_gates(id,revision,state,actor_id,dependency_snapshot)
VALUES('11111111-1111-1111-1111-111111111111',1,'closed','test','{}');
UPDATE cr06_campaign_gates SET revision=2,state='open';
SELECT pg_temp.native_assert((SELECT count(*)=2 FROM cr06_campaign_gate_revisions),'gate revisions not appended');
SELECT pg_temp.native_expect_error('UPDATE cr06_campaign_gates SET state=''closed''','CR06_GATE_MUTATION_FORBIDDEN');

INSERT INTO cr06_rollout_manifests(status) VALUES('dry_run');
SELECT pg_temp.native_expect_error('INSERT INTO cr06_rollout_manifests(status) VALUES(''verified'')','CR06_VERIFIED_MANIFEST_REQUIRES_TRANSITION');
UPDATE cr06_rollout_manifests SET status='applying';
SELECT pg_temp.native_expect_error('UPDATE cr06_rollout_manifests SET status=''verified''','CR06_VERIFIED_MANIFEST_INCOMPLETE');

-- Receipt lineage checks read the connected run, operation and ledger tables.
INSERT INTO provider_operations(id,provider) VALUES('11111111-1111-1111-1111-111111111111','serper');
INSERT INTO cro03_provider_runs(id,operation_id,provider)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','serper');
SELECT pg_temp.native_expect_error('INSERT INTO cro03_receipts(provider_run_id,provider_operation_id,provider,units,amount_micros,billing_disposition) VALUES(''11111111-1111-1111-1111-111111111111'',''11111111-1111-1111-1111-111111111111'',''serper'',1,1,''outstanding'')','CRO03_RECEIPT_LEDGER_LINEAGE_MISMATCH');
INSERT INTO cro03_provider_ledger(provider_run_id,provider_operation_id,provider,units,amount_micros,event_type,disposition)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','serper',1,1,'reservation','outstanding');
INSERT INTO cro03_receipts(provider_run_id,provider_operation_id,provider,units,amount_micros,billing_disposition)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','serper',1,1,'outstanding');

INSERT INTO cro03_source_observations(id,payload_hash) VALUES('11111111-1111-1111-1111-111111111111','test');
INSERT INTO cro03c_commands(id,stage_plan_hash) VALUES('11111111-1111-1111-1111-111111111111','test');
INSERT INTO cro03c_generations(id,command_id,stage_plan_hash) VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','test');
SELECT pg_temp.native_expect_error('INSERT INTO cro03c_stage_input_references(source_observation_id,generation_id,source_payload_hash) VALUES(''11111111-1111-1111-1111-111111111111'',''11111111-1111-1111-1111-111111111111'',''bad'')','CRO03C_STAGE_INPUT_INTEGRITY_MISMATCH');
INSERT INTO cro03c_stage_input_references(id,source_observation_id,generation_id,source_payload_hash,stage_key,evidence_hash)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','test','test','test');
SELECT pg_temp.native_expect_error('INSERT INTO cro03c_stage_dispositions(stage_input_reference_id,generation_id,stage_key,evidence_hash) VALUES(''11111111-1111-1111-1111-111111111111'',''11111111-1111-1111-1111-111111111111'',''bad'',''test'')','CRO03C_STAGE_INPUT_REFERENCE_MISMATCH');
INSERT INTO cro03c_stage_dispositions(stage_input_reference_id,generation_id,stage_key,evidence_hash)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','test','test');

INSERT INTO cr04_cohort_members(run_id,ordinal,contact_id,decision_id,dependency_fingerprint,included_at)
VALUES('11111111-1111-1111-1111-111111111111',1,900,'11111111-1111-1111-1111-111111111111','test',now());
SELECT pg_temp.native_expect_error('UPDATE cr04_cohort_members SET ordinal=2','CR04_FROZEN_MEMBER_IMMUTABLE');
UPDATE cr04_cohort_members SET removed_at=now(),removal_reason_code='test';
SELECT pg_temp.native_expect_error('UPDATE cr04_cohort_members SET removal_reason_code=''changed''','CR04_REMOVAL_IMMUTABLE');

UPDATE cr06_prepared_enrollments SET state='removed',removal_reason='test';
SELECT pg_temp.native_expect_error('UPDATE cr06_prepared_enrollments SET contact_id=901','CR06_PREPARED_ENROLLMENT_MUTATION_FORBIDDEN');

INSERT INTO cr06_feedback_receipts(processed_at) VALUES(NULL);
UPDATE cr06_feedback_receipts SET processed_at=now();
SELECT pg_temp.native_expect_error('UPDATE cr06_feedback_receipts SET processed_at=now()+interval ''1 day''','CR06_FEEDBACK_RECEIPT_IMMUTABLE');
SELECT pg_temp.native_expect_error('DELETE FROM cr06_feedback_receipts','CR06_IMMUTABLE_HISTORY');

INSERT INTO cr06_preparation_reservations(state,expires_at)
VALUES('held',now()+interval '1 day');
SELECT pg_temp.native_expect_error('UPDATE cr06_preparation_reservations SET state=''reconciled''','CR06_RESERVATION_RECONCILIATION_EVIDENCE_INVALID');
UPDATE cr06_preparation_reservations SET state='reconciled',reconciliation_receipt='{}',reconciliation_receipt_hash='test',
 reconciliation_actor_id='test',reconciliation_as_of=now(),reconciliation_key='test',reconciled_at=now();
SELECT pg_temp.native_expect_error('UPDATE cr06_preparation_reservations SET state=''held''','CR06_RESERVATION_RECONCILIATION_EVIDENCE_INVALID');
SELECT pg_temp.native_expect_error('DELETE FROM cr06_preparation_reservations','CR06_RESERVATION_IMMUTABLE');

INSERT INTO knowledge_sources(id) VALUES(1);
INSERT INTO knowledge_source_revisions(source_id) VALUES(1);
SELECT pg_temp.native_expect_error('DELETE FROM knowledge_sources','use archive instead');
INSERT INTO knowledge_sources(id) VALUES(2);
DELETE FROM knowledge_sources WHERE id=2;

-- Connected accounting refresh and mutation-authority admission.
INSERT INTO cro03_enrichment_batches(id,state) VALUES('11111111-1111-1111-1111-111111111111','queued');
INSERT INTO cro03_enrichment_items(id,batch_id,state)
VALUES('11111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','queued');
SELECT pg_temp.native_assert((SELECT outstanding_count=1 FROM cro03_enrichment_batches),'batch outstanding count not refreshed');
INSERT INTO cro03_mutation_commands(item_id) VALUES('11111111-1111-1111-1111-111111111111');
UPDATE cro03_enrichment_items SET state='completed';
SELECT pg_temp.native_assert((SELECT completed_count=1 AND outstanding_count=0 AND state='completed' FROM cro03_enrichment_batches),'batch completion not refreshed');
SELECT pg_temp.native_expect_error('INSERT INTO cro03_mutation_commands(item_id) VALUES(''11111111-1111-1111-1111-111111111111'')','CRO03_MUTATION_AUTHORITY_INACTIVE');
