#!/usr/bin/env bash
# Disposable socket-only Postgres. No application startup or external connections.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
tmp=$(mktemp -d /tmp/discovery-check.XXXXXXXX)
unset PGHOSTADDR PGHOST PGPORT PGSERVICE PGSERVICEFILE PGOPTIONS PGUSER PGDATABASE PGPASSWORD
cleanup(){ if [[ -e "$tmp/db/postmaster.pid" ]]; then pg_ctl -D "$tmp/db" -m fast -w stop >/dev/null; fi; rm -rf -- "$tmp"; }
trap cleanup EXIT
initdb -D "$tmp/db" -A trust -U fixture --no-locale -E UTF8 >/dev/null
pg_ctl -D "$tmp/db" -o "-h '' -k $tmp -p 55487" -l "$tmp/log" -w start >/dev/null
db=(psql -XqAtw -h "$tmp" -p 55487 -U fixture -d postgres -v ON_ERROR_STOP=1)
report="$tmp/report.sql"
node scripts/reports/queries.mjs recovery-discovery > "$report"
"${db[@]}" <<'SQL'
CREATE TABLE businesses(id integer primary key, state text default 'Florida', country text default 'US', record_class text default 'canonical',status text default 'new',do_not_visit boolean,main_email text);
CREATE TABLE sfp_programs(is_active boolean,taxonomy_version int);
CREATE TABLE free_discovery_candidates(business_id int,contact_id int,normalized_value_hash text,field text default 'email',disposition text default 'staged');
CREATE TABLE contacts(id int primary key,business_id int,email text,status text,existing_merchant_customer boolean,record_class text default 'production',archived_at timestamp,do_not_contact boolean,do_not_auto_contact boolean,opted_out_email boolean,suppression_reason text,bounced_at timestamp,bounce_date timestamp,contact_bounced_at timestamp,bounce_status text,email_status text,opt_out_status text,unsubscribe_status text,complaint_status text,last_contacted_at timestamp);
CREATE TABLE consent_subjects(id int,normalized_email text);
CREATE TABLE consent_subject_global_suppressions(subject_id int,is_suppressed boolean);
CREATE TABLE consent_subject_channel_states(subject_id int,channel text,permission_state text);
CREATE TABLE deals(contact_id int,stage text);
CREATE TABLE sfp_identity_quarantines(business_id int,cleared_at timestamp);
CREATE TABLE outbound_send_log(contact_id int,to_address text,sent_at timestamp);
CREATE TABLE staff_test_records(source_kind text,source_id text);
CREATE TABLE contact_business_link_candidates(contact_id int,business_id int);
CREATE TABLE contact_business_link_dispositions(contact_id int,outcome text);
CREATE TABLE contact_business_link_decisions(contact_id int,superseded_at timestamp);
INSERT INTO sfp_programs VALUES(true,2);
INSERT INTO businesses(id) SELECT generate_series(1,22);
INSERT INTO free_discovery_candidates(business_id,normalized_value_hash)
 SELECT id,encode(sha256(convert_to('email','UTF8')||decode('00','hex')||convert_to(id||'@demo.invalid','UTF8')),'hex') FROM businesses;
UPDATE businesses SET main_email=' '||id||'@DEMO.invalid ' WHERE id IN (1,2,3,13,14,16,17);
INSERT INTO contacts(id,business_id,email) SELECT id,NULL,id||'@demo.invalid' FROM businesses WHERE id IN (1,4,5,6,7,8,11,12,15,16,18,19,20,21);
UPDATE contacts SET business_id=4 WHERE id=4;
UPDATE contacts SET business_id=3 WHERE id=5;
UPDATE contacts SET opted_out_email=true WHERE id=6;
INSERT INTO contacts(id,email) VALUES(30,'7@Demo.invalid');
INSERT INTO contact_business_link_decisions VALUES(8,NULL);
UPDATE businesses SET main_email='support@demo.invalid' WHERE id=22;
UPDATE free_discovery_candidates SET normalized_value_hash=encode(sha256(convert_to('email','UTF8')||decode('00','hex')||convert_to('support@demo.invalid','UTF8')),'hex') WHERE business_id=22;
UPDATE businesses SET state='XX' WHERE id=9;
INSERT INTO free_discovery_candidates SELECT 9,NULL,normalized_value_hash,'email','staged' FROM free_discovery_candidates WHERE business_id=10;
UPDATE free_discovery_candidates SET contact_id=99 WHERE business_id=11;
INSERT INTO free_discovery_candidates SELECT * FROM free_discovery_candidates WHERE business_id=1;
INSERT INTO sfp_identity_quarantines VALUES(13,NULL);
INSERT INTO consent_subjects VALUES(14,'14@demo.invalid');
INSERT INTO consent_subject_channel_states VALUES(14,'email','withdrawn');
INSERT INTO outbound_send_log VALUES(NULL,'15@demo.invalid',now());
INSERT INTO deals VALUES(16,'open');
UPDATE businesses SET do_not_visit=true WHERE id=17;
UPDATE free_discovery_candidates SET normalized_value_hash=NULL WHERE business_id=18;
UPDATE free_discovery_candidates SET field='phone' WHERE business_id=19;
UPDATE free_discovery_candidates SET disposition='suppressed' WHERE business_id=20;
UPDATE free_discovery_candidates SET normalized_value_hash=encode(sha256('other@demo.invalid'::bytea),'hex') WHERE business_id=21;
SQL
for n in 1 2; do "${db[@]}" -f "$report" > "$tmp/out$n"; done
cmp "$tmp/out1" "$tmp/out2"
python3 - "$tmp/out1" "$report" <<'PY'
import re,sys,pathlib
raw=pathlib.Path(sys.argv[1]).read_text()
assert '@' not in raw and not re.search('[a-f0-9]{64}',raw)
rows=[r.split('|') for r in raw.splitlines()]
assert sum(int(r[2]) for r in rows)==19 and all(r[-1]=='19' for r in rows),rows
grades={r[1]:(int(r[2]),int(r[3])) for r in rows if r[0]=='no linked contact'}
assert grades=={
 'review: unlinked CRM contact and business mailbox agree':(2,1),
 'review: exact business mailbox without CRM contact':(1,1),
 'review: unlinked CRM contact only':(1,1),
 'hold: already linked elsewhere':(1,1),
 'hold: protected contact':(2,2),
 'hold: duplicate CRM address':(1,1),
 'hold: existing decision or competing match':(1,1),
 'hold: competing business':(1,1),
 'hold: candidate contact mismatch':(1,1),
 'hold: restricted business or active deal':(2,2),
 'hold: mailbox suppression or prior send':(2,2),
 'hold: invalid evidence':(1,0),
 'hold: restricted or malformed mailbox':(1,1),
 'hold: no stored mailbox corroboration':(1,1)},grades
assert [r for r in rows if r[0]=='address absent']==[['address absent','review: exact business mailbox without CRM contact','1','1','1','19']]
src=pathlib.Path('server/services/sfp-national-scope.ts').read_text()
states=re.search(r'const states = "([^"]+)"',src)[1]
assert '|'.join(k for pair in states.upper().split('|') for k in (pair[:2],pair[3:])) in pathlib.Path(sys.argv[2]).read_text()
print('PASS: 19 gaps, duplicate observations, ownership conflicts, holds, exclusions, region alignment, deterministic aggregate-only output')
PY
"${db[@]}" -c 'UPDATE sfp_programs SET is_active=false'
"${db[@]}" -f "$report" > "$tmp/inactive"
test ! -s "$tmp/inactive"
