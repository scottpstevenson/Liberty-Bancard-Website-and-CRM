#!/usr/bin/env bash
# Disposable PostgreSQL only. Never connects to an application database.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d /tmp/liberty-backlog.XXXXXX)
cleanup() {
  pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGDATABASE PGUSER PGPASSWORD PGPORT
initdb -D "$tmp/db" -U owner -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$tmp/db" -o "-c listen_addresses='' -k $tmp -p 55481" -l "$tmp/log" -w start >/dev/null
db=(psql -X -qAt -v ON_ERROR_STOP=1 -h "$tmp" -p 55481 -U owner -d postgres)
node_modules/.bin/tsx scripts/reports/enrichment-backlog.ts >"$tmp/report.sql"
"${db[@]}" <<'SQL'
CREATE TABLE sfp_programs(is_active boolean,taxonomy_version int);
INSERT INTO sfp_programs VALUES(true,2);
CREATE TABLE businesses(id int primary key,state text,country text,record_class text,status text);
INSERT INTO businesses SELECT n,'FL','US','canonical','new' FROM generate_series(1,12)n;
CREATE TABLE contacts(id int primary key,business_id int,status text,state text,email text,archived_at date,bounced_at date,bounce_date date,contact_bounced_at date,do_not_contact boolean,do_not_auto_contact boolean,opted_out_email boolean,bounce_status text,suppression_reason text,email_status text,opt_out_status text,unsubscribe_status text,complaint_status text);
INSERT INTO contacts(id,business_id,email) SELECT id,id,id||'@example.org' FROM businesses;
CREATE TABLE contact_business_link_decisions AS SELECT id contact_id,id business_id,'verified'::text decision,null::date superseded_at FROM businesses;
CREATE TABLE deals(contact_id int,stage text);
CREATE TABLE outbound_send_log(sequence_id int,contact_id int,to_address text,sent_at date);
CREATE TABLE follow_up_sequences(id int,sequence_family text);
INSERT INTO follow_up_sequences VALUES(1,'sfp-v2-cold-demo');
CREATE TABLE free_discovery_candidates AS SELECT id,business_id,id contact_id,'email'::text field,'staged'::text disposition,
 encode(sha256(convert_to('email','UTF8')||decode('00','hex')||convert_to(email,'UTF8')),'hex') normalized_value_hash FROM contacts;
UPDATE free_discovery_candidates SET field='phone' WHERE id=2;
UPDATE free_discovery_candidates SET business_id=NULL WHERE id=3;
UPDATE businesses SET country='CA' WHERE id=4;
UPDATE free_discovery_candidates SET contact_id=6 WHERE id=5;
UPDATE contact_business_link_decisions SET decision='rejected' WHERE contact_id=6;
INSERT INTO outbound_send_log VALUES(1,7,NULL,now());
UPDATE contacts SET do_not_contact=true WHERE id=8;
UPDATE free_discovery_candidates SET disposition='suppressed' WHERE id=9;
UPDATE free_discovery_candidates SET contact_id=NULL WHERE id IN(10,11);
INSERT INTO contacts(id,business_id,email) VALUES(13,10,'10@example.org');
INSERT INTO deals VALUES(12,'open');
CREATE TABLE provider_controls(provider text,enabled boolean,circuit_state text,last_completed_at timestamp);
CREATE TABLE provider_attempts(operation_id int,dispatch_marked_at timestamptz);
CREATE TABLE provider_operations(id serial primary key,completed_at timestamp,provider text,operation_type text default 'lookup',state text,billing_state text,provider_request_id text,sfp_dispatch_receipt jsonb,started_at timestamp,attempt_count int default 0,cancel_requested_at timestamp,created_at timestamp default now());
INSERT INTO provider_operations(provider,state,billing_state) VALUES
 ('openai','pending','reserved'),('apollo','running','none'),('zerobounce','completed','ambiguous'),
 ('outscraper','deferred','none'),('serper','completed','settled'),('other','pending','reserved');
INSERT INTO provider_attempts SELECT id, now()-interval '1 day' FROM provider_operations WHERE provider='outscraper';
INSERT INTO provider_attempts SELECT * FROM provider_attempts;
UPDATE provider_operations SET created_at=now()-interval '35 days' WHERE provider='outscraper';
SQL
for n in 1 2; do
  "${db[@]}" -f "$tmp/report.sql" >"$tmp/result$n"
done
cmp "$tmp/result1" "$tmp/result2"
python3 - "$tmp/result1" <<'PY'
import sys
raw=open(sys.argv[1]).read()
assert '@' not in raw
rows=[s.split('|') for s in raw.splitlines()]
p=[r for r in rows if len(r)==8 and r[1]=='lookup']
a=[r for r in rows if len(r)==8 and r[1]!='lookup']
assert len(a)==5 and sum(int(r[-1]) for r in a)==1
d=[r for r in rows if len(r)==4]
assert len(p)==4 and sum(int(r[-2]) for r in p)==4 and all(r[-1]=='4' for r in p),p
assert {r[4] for r in p}=={'hold: ambiguous billing','hold: reserved units','review dispatch evidence','check lease'}
assert any(r[0]=='outscraper' and r[5]=='30+ days' for r in p)
assert all(r[-1]=='11' for r in d) and sum(int(r[2]) for r in d)==11
assert {r[1]:int(r[2]) for r in d}=={'in current scope':2,'other discovery field':1,'missing business':1,
 'business, geography or program hold':1,'contact mismatch for existing address':1,
 'missing verified association':1,'previously contacted':1,'other identity, suppression or policy hold':3},d
print('Passed: 11 staged candidates, 4 provider operations, identical aggregate reruns')
PY
