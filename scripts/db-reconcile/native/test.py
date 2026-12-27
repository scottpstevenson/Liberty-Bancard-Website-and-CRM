#!/usr/bin/env python3
"""Targeted destructive tests, hard-pinned to the authorized disposable clone."""
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build import build, quote
M = json.loads((HERE / 'manifest.json').read_text())
REPAIR = (HERE / 'repair.sql').read_text()
PSQL = ['psql', '-X', '-h', '127.0.0.1', '-p', '55973', '-d', 'liberty_native_test', '-v', 'ON_ERROR_STOP=1', '-qAt']


def query(sql):
    return subprocess.run(PSQL, input=sql, capture_output=True, text=True)


def fingerprint():
    r = query("""SELECT md5(string_agg(value,E'\\n' ORDER BY value)) FROM (
      SELECT 'f:'||p.oid||':'||pg_get_functiondef(p.oid) AS value FROM pg_proc p
       WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
      UNION ALL SELECT 't:'||t.oid||':'||pg_get_triggerdef(t.oid)||':'||t.tgenabled::text
        FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace
    ) x;""")
    assert r.returncode == 0, r.stderr
    return r.stdout.strip()


COUNT = 0
BASELINE = fingerprint()


def case(name, sql, error=None):
    global COUNT
    result = query('BEGIN;\n' + sql + '\nROLLBACK;')
    if error:
        assert result.returncode != 0 and error in result.stderr, (name, result.returncode, result.stderr[-4000:])
    else:
        assert result.returncode == 0, (name, result.stderr[-4000:])
    assert fingerprint() == BASELINE, name + ': changes leaked past rollback'
    for line in result.stderr.splitlines():
        if 'append-only operation probes passed' in line:
            print(line, flush=True)
    COUNT += 1
    print('PASS ' + name, flush=True)


DROP_TRIGGERS = '\n'.join(f"DROP TRIGGER {t['n']} ON public.{t['t']};" for t in M['triggers'])
GAP = DROP_TRIGGERS + '\n' + '\n'.join(f"DROP FUNCTION public.{f['signature']};" for f in M['functions'])
ASSERT_CATALOG = '''DO $test$ BEGIN\n'''
for f in M['functions']:
    ASSERT_CATALOG += f"IF md5(pg_get_functiondef('public.{f['signature']}'::regprocedure)) <> {quote(f['hash'])} THEN RAISE EXCEPTION 'function mismatch'; END IF;\n"
for t in M['triggers']:
    ASSERT_CATALOG += f"IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.{t['t']}'::regclass AND tgname={quote(t['n'])} AND pg_get_triggerdef(oid)={quote(t['d'])} AND tgenabled='O') THEN RAISE EXCEPTION 'trigger mismatch'; END IF;\n"
ASSERT_CATALOG += "IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contacts'::regclass AND tgname='cro02_primary_source_same_contact' AND tgdeferrable AND tginitdeferred) THEN RAISE EXCEPTION 'deferred contract lost'; END IF; END $test$;"


def assert_sql(predicate, message):
    return f"DO $test$ BEGIN IF NOT ({predicate}) THEN RAISE EXCEPTION {quote(message)}; END IF; END $test$;"


# DML preservation and unknown production audit objects are checked across replay.
DATA_SNAPSHOT = """CREATE TEMP TABLE native_before(relation text PRIMARY KEY, digest text);
DO $test$ DECLARE t text; h text; BEGIN
 FOR t IN SELECT unnest(ARRAY[""" + ','.join(quote(t['name']) for t in M['tables']) + """]) LOOP
   EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(r)::text,E''\\n'' ORDER BY to_jsonb(r)::text),'''')) FROM public.%I r',t) INTO h;
   INSERT INTO native_before VALUES(t,h);
 END LOOP;
END $test$;"""
DATA_ASSERT = """DO $test$ DECLARE r record; h text; BEGIN
 FOR r IN SELECT * FROM native_before LOOP
   EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' ORDER BY to_jsonb(x)::text),'''')) FROM public.%I x',r.relation) INTO h;
   IF h IS DISTINCT FROM r.digest THEN RAISE EXCEPTION 'row mutation in %',r.relation; END IF;
 END LOOP;
END $test$;"""

CATALOG_SNAPSHOT = """CREATE TEMP TABLE native_oid_before AS
SELECT 'f' kind,p.oid,pg_get_functiondef(p.oid) definition FROM pg_proc p
 WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
UNION ALL SELECT 't',t.oid,pg_get_triggerdef(t.oid)||':'||t.tgenabled::text
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace;
"""
CATALOG_ASSERT = assert_sql("""NOT EXISTS (
(SELECT * FROM native_oid_before EXCEPT
 (SELECT 'f',p.oid,pg_get_functiondef(p.oid) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
 UNION ALL SELECT 't',t.oid,pg_get_triggerdef(t.oid)||':'||t.tgenabled::text FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace))
)""", 'existing object identity or definition changed')

assert REPAIR == build(), 'generated repair.sql is stale'
assert len(M['functions']) == 49 and len(M['triggers']) == 97
case('canonical rerun preserves rows and OIDs', DATA_SNAPSHOT + CATALOG_SNAPSHOT + REPAIR + REPAIR + ASSERT_CATALOG + DATA_ASSERT + CATALOG_ASSERT)
case('49 functions / 97 triggers restored, repeat is idempotent', GAP + DATA_SNAPSHOT + REPAIR + CATALOG_SNAPSHOT + REPAIR + ASSERT_CATALOG + DATA_ASSERT + CATALOG_ASSERT)
# Missing targets alongside exact installed targets, plus unrelated provider audit hooks.
restore = M['functions'][:20]
restore_names = {f['signature'].split('(')[0] for f in restore} | {'cro03_immutable_row_guard'}
partial = '\n'.join(f['definition']+';' for f in restore)
partial += '\n' + '\n'.join(t['d']+';' for t in M['triggers'] if t['d'].split('EXECUTE FUNCTION ')[1].split('(')[0] in restore_names)
sentinel = """CREATE FUNCTION public.native_test_audit_hook() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER native_test_extra_audit AFTER INSERT ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.native_test_audit_hook();
CREATE TEMP TABLE native_extra_oid AS SELECT oid FROM pg_trigger WHERE tgname='native_test_extra_audit';
"""
case('partial repair preserves unrelated audit hook', GAP + partial + sentinel + REPAIR + ASSERT_CATALOG + assert_sql("EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='native_test_extra_audit' AND oid=(SELECT oid FROM native_extra_oid))",'extra audit changed'))
case('changed function fails closed', "CREATE OR REPLACE FUNCTION public.field_visits_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;" + REPAIR, 'NATIVE_FUNCTION_DRIFT')
case('unexpected overload fails closed', "CREATE FUNCTION public.field_visits_append_only(integer) RETURNS integer LANGUAGE sql AS $$ SELECT $1 $$;" + REPAIR, 'NATIVE_FUNCTION_OVERLOAD_DRIFT')
case('disabled trigger fails closed', 'ALTER TABLE public.field_visits DISABLE TRIGGER trg_field_visits_no_update;' + REPAIR, 'NATIVE_TRIGGER_DRIFT')
case('changed trigger events fail closed', 'DROP TRIGGER trg_field_visits_no_update ON public.field_visits; CREATE TRIGGER trg_field_visits_no_update BEFORE DELETE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION public.field_visits_append_only();' + REPAIR, 'NATIVE_TRIGGER_DRIFT')
case('column drift fails closed', 'ALTER TABLE public.field_visits ADD COLUMN native_unreviewed text;' + REPAIR, 'NATIVE_COLUMN_DRIFT')
case('RLS drift fails closed', 'ALTER TABLE public.field_visits ENABLE ROW LEVEL SECURITY;' + REPAIR, 'NATIVE_RELATION_DRIFT')
case('replica role fails closed', "SET LOCAL session_replication_role='replica';" + REPAIR, 'NATIVE_REPAIR_REQUIRES_ORIGIN_REPLICATION_ROLE')
case('missing shared guard fails closed', DROP_TRIGGERS + 'DROP TRIGGER cro03_ledger_immutable ON public.cro03_provider_ledger; DROP TRIGGER cro03_source_observation_immutable ON public.cro03_source_observations; DROP FUNCTION public.cro03_immutable_row_guard();' + REPAIR, 'NATIVE_DEPENDENCY_MISSING')
case('missing ON CONFLICT key fails closed', 'ALTER TABLE public.commercial_subject_revisions DROP CONSTRAINT commercial_subject_revisions_pkey;' + REPAIR, 'NATIVE_UNIQUE_DEPENDENCY_DRIFT')
# Temp shadowing is refused even though every validator query is schema-qualified.
case('temporary relation shadowing fails closed', 'CREATE TEMP TABLE field_visits(id int);' + REPAIR, 'NATIVE_RELATION_SHADOWED')

# Real public-table fixture exercises row validation; replica mode is confined to
# this rollback-only test transaction and reset before invoking the repair.
contact_fixture = """SET LOCAL session_replication_role='replica';
INSERT INTO public.contacts(id,first_name,last_name,phone,primary_source_event_id)
VALUES(2147483000,'Synthetic','Native repair','+15555550123',2147482999);
SET LOCAL session_replication_role='origin';
"""
case('existing cross-contact primary source fails closed', GAP + contact_fixture + REPAIR, 'NATIVE_EXISTING_PRIMARY_SOURCE_CONTACT_MISMATCH')
case('existing dispatch receipt pair fails closed', "SET LOCAL session_replication_role='replica'; ALTER TABLE public.provider_operations DROP CONSTRAINT provider_operations_dispatch_receipt_contract_chk; INSERT INTO public.provider_operations(id,provider,operation_type,purpose,actor_type,target_fingerprint,idempotency_key,sfp_dispatch_receipt) VALUES(gen_random_uuid(),'serper','native_test','native_test','system','native_test','native-repair-test','{}'::jsonb); SET LOCAL session_replication_role='origin';" + REPAIR, 'NATIVE_EXISTING_DISPATCH_RECEIPT_PAIR_MISMATCH')

# Populate nullable mirrors to independently exercise historical validation
# predicates without constructing unrelated production FK trees. The repair's
# real public-table validation and rollback path are tested above.
row_setup = '\n'.join(f"CREATE TEMP TABLE {t['name']} AS SELECT * FROM public.{t['name']} WITH NO DATA;" for t in M['tables'])
row_checks = (HERE / 'row-checks.sql').read_text().replace('public.', 'pg_temp.')
u = "11111111-1111-1111-1111-111111111111"
row_cases = [
 ('supersession chronology', "INSERT INTO contact_business_link_decisions(created_at,superseded_at) VALUES(now(),now()-interval '1 day');", 'SUPERSESSION_TIME_INVALID'),
 ('delivery binding', f"INSERT INTO cr06_prepared_enrollments(id,contact_id) VALUES('{u}',1); INSERT INTO cr06_delivery_intents(prepared_enrollment_id,recipient_contact_id) VALUES('{u}',2);", 'DELIVERY_RECIPIENT_MISMATCH'),
 ('manual task dependency', f"INSERT INTO cr06_preparation_runs(id,state,receipt,dependency_snapshot,dependency_version) VALUES('{u}','ready_held','{{}}','{{}}',1); INSERT INTO cr06_manual_task_intents(preparation_run_id,dependency_snapshot,dependency_version) VALUES('{u}','{{}}',2);", 'MANUAL_TASK_DEPENDENCY_MISMATCH'),
 ('artifact topology', "INSERT INTO cr06_artifacts(governance_state,artifact_kind) VALUES('approved_inactive','content_version');", 'APPROVED_ARTIFACT_TOPOLOGY_INVALID'),
 ('gate revision history', f"INSERT INTO cr06_campaign_gates(id,revision) VALUES('{u}',1);", 'GATE_REVISION_MISSING_OR_MISMATCH'),
 ('preparation receipt', "INSERT INTO cr06_preparation_runs(state) VALUES('ready_held');", 'PREPARATION_RECEIPT_MISSING'),
 ('verified manifest', "INSERT INTO cr06_rollout_manifests(status) VALUES('verified');", 'VERIFIED_MANIFEST_INCOMPLETE'),
 ('receipt lineage', "INSERT INTO cro03_receipts(provider) VALUES('serper');", 'RECEIPT_LINEAGE_MISMATCH'),
 ('stage input integrity', "INSERT INTO cro03c_stage_input_references(source_payload_hash) VALUES('bad');", 'STAGE_INPUT_INTEGRITY_MISMATCH'),
 ('stage input reference', f"INSERT INTO cro03c_stage_dispositions(stage_input_reference_id) VALUES('{u}');", 'STAGE_INPUT_REFERENCE_MISMATCH'),
 ('batch counters', f"INSERT INTO cro03_enrichment_batches(id,blocked_count) VALUES('{u}',0); INSERT INTO cro03_enrichment_items(batch_id,state) VALUES('{u}','blocked');", 'BATCH_ACCOUNTING_MISMATCH'),
 ('batch terminal state', f"INSERT INTO cro03_enrichment_batches(id,blocked_count,completed_count,failed_count,cancelled_count,superseded_count,outstanding_count,state,completed_at) VALUES('{u}',0,1,0,0,0,0,'running',now()); INSERT INTO cro03_enrichment_items(batch_id,state) VALUES('{u}','completed');", 'BATCH_ACCOUNTING_MISMATCH'),
 ('graph revision coverage', "INSERT INTO contact_identity_observations(contact_id) VALUES(1);", 'GRAPH_REVISION_COVERAGE_MISSING'),
]
for name, fixture, error in row_cases:
    case('historical validator: '+name, row_setup + fixture + row_checks, 'NATIVE_EXISTING_'+error)
# A coherent nonempty graph and completed preparation row must pass together.
valid_rows = """INSERT INTO contact_identity_observations(contact_id) VALUES(1);
INSERT INTO commercial_membership_revisions(edge_type,left_subject_type,left_subject_id,right_subject_type,right_subject_id)
VALUES('identity','contact',1,'contact',1);
INSERT INTO commercial_subject_revisions(subject_type,subject_id) VALUES('contact',1);
INSERT INTO cr06_preparation_runs(state,receipt) VALUES('ready_held','{}');
INSERT INTO cr06_artifacts(governance_state,artifact_kind) VALUES('approved_inactive','program');
INSERT INTO cro03_enrichment_batches(id,blocked_count,completed_count,failed_count,cancelled_count,superseded_count,outstanding_count,state,completed_at) VALUES('11111111-1111-1111-1111-111111111111',0,1,0,0,0,0,'completed',now());
INSERT INTO cro03_enrichment_items(batch_id,state) VALUES('11111111-1111-1111-1111-111111111111','completed');
"""
case('historical validators accept coherent populated rows', row_setup + valid_rows + row_checks)

# Isolated trigger fixtures retain canonical table names, columns and all 97
# trigger definitions; nullable columns let us focus on trigger contracts rather
# than unrelated FK trees. Every statement and fixture rolls back.
setup_runtime = GAP + REPAIR + '\nSET LOCAL search_path=pg_temp,public,pg_catalog;\n'
for t in M['tables']:
    setup_runtime += f"CREATE TEMP TABLE {t['name']} AS SELECT * FROM public.{t['name']} WITH NO DATA;\n"
for t in M['triggers']:
    setup_runtime += t['d'].replace('ON public.'+t['t']+' ', 'ON pg_temp.'+t['t']+' ') + ';\n'
for idx in M['indexes']:
    setup_runtime += idx['d'].replace('ON public.'+idx['t']+' ', 'ON pg_temp.'+idx['t']+' ') + ';\n'

RUNTIME = (HERE / 'runtime-checks.sql').read_text()
case('connected trigger positive and negative branches', setup_runtime + RUNTIME)
print(f'{COUNT} targeted checks passed; reference database was read only; all test mutations rolled back.')
