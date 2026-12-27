\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database()<>'liberty_integrated_1227_test' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port()<>55973
 THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
END $$;
DELETE FROM conversion_evidence_checkpoints WHERE source_type='inbound_request';
DELETE FROM system_settings WHERE key='ghl_export_policy';
INSERT INTO contacts(id,first_name,last_name,phone,email_status) SELECT -g,'Synthetic','Migration', '555010'||g,'valid' FROM generate_series(1,12) g;
INSERT INTO contacts(first_name,last_name,phone,email_status,email_validation_updated_at) VALUES ('Synthetic','Dated','5559999','valid',now());
\ir current-effects.sql
\ir current-effects.sql
DO $$ BEGIN
 IF (SELECT count(*) FROM contacts WHERE last_name='Migration' AND email_status='unvalidated')<>12
 OR NOT EXISTS(SELECT FROM contacts WHERE last_name='Dated' AND email_status='valid')
 OR NOT EXISTS(SELECT FROM conversion_evidence_checkpoints WHERE source_type='inbound_request' AND status='partial')
 OR NOT EXISTS(SELECT FROM system_settings WHERE key='ghl_export_policy' AND value #> '{existingPopulation,enabled}'='false'::jsonb AND value->>'currentIntakeSince'='2026-10-23T04:00:00Z')
 THEN RAISE EXCEPTION 'Data postcondition failed'; END IF;
END $$;
ROLLBACK;
