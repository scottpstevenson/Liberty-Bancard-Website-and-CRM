#!/usr/bin/env python3
"""Exercise aggregate detection against local synthetic rows, rolling all rows back."""
import collections,json,pathlib,subprocess
HERE=pathlib.Path(__file__).resolve().parent
PSQL=['psql','-X','-h','127.0.0.1','-p','55973','-d','liberty_history_test','-v','ON_ERROR_STOP=1','-At']
def execute(sql):
    r=subprocess.run(PSQL,input=sql,text=True,capture_output=True)
    if r.returncode:raise RuntimeError(r.stderr)
    return [json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')]
def local_guard():
    rows=execute("SELECT json_build_object('db',current_database(),'host',inet_server_addr()::text,'port',inet_server_port());")
    assert rows==[{'db':'liberty_history_test','host':'127.0.0.1/32','port':55973}],rows
local_guard()
before=execute((HERE/'data-checks.sql').read_text())
fixtures="""
BEGIN;
SET LOCAL lock_timeout='1500ms';
SET LOCAL statement_timeout='30s';
INSERT INTO contacts(first_name,last_name,email,phone,email_status,email_validation_updated_at,record_class)
 VALUES('History','Probe','history-probe@example.test','2025550144','valid',NULL,'synthetic');
DELETE FROM crm_inbox_backfill_progress WHERE source='site';
DELETE FROM conversion_evidence_checkpoints WHERE source_type='qualified_reply';
"""
probe=execute(fixtures+(HERE/'data-checks.sql').read_text()+"\nROLLBACK;\n")
def one(rows,key):return next(r for r in rows if r['check']==key)
assert one(probe,'0360_undated_valid_email')['candidates']==one(before,'0360_undated_valid_email')['candidates']+1
assert one(probe,'0454_inbox_backfill_progress')['missing']==one(before,'0454_inbox_backfill_progress')['missing']+1
assert one(probe,'0387_checkpoint_seeds')['missing']==one(before,'0387_checkpoint_seeds')['missing']+1
after=execute((HERE/'data-checks.sql').read_text())
assert after==before,'Fixture rollback must restore all aggregate results'
print(json.dumps({'database':'liberty_history_test','positive_probes':['0360 undated valid contact','0387 missing checkpoint seed','0454 missing inbox progress seed'],'rollback_all_aggregate_results_unchanged':True,'limitation':'Synthetic disposable data only; no production execution inference. Sequence values can advance on rolled-back inserts.'},indent=2))
