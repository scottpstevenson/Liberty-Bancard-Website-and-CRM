#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d /tmp/liberty-snapshot.XXXXXX)
cleanup() {
  pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGDATABASE PGUSER PGPASSWORD PGPORT
initdb -D "$tmp/db" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$tmp/db" -o "-c listen_addresses='' -k $tmp -p 55482" -l "$tmp/log" -w start >/dev/null
psql -X -qAt -v ON_ERROR_STOP=1 -h "$tmp" -p 55482 -d postgres <<'SQL'
CREATE TABLE businesses(id int,canonical_name text,record_class text default 'canonical',website_domain text,main_email text,industry_primary text,industry_secondary text,vertical text,sub_vertical text,effective_vertical_id text,effective_vertical_status text,city text default 'Town',state text default 'FL',main_phone text default '3055550143');
ALTER TABLE businesses ADD do_not_visit boolean;
CREATE TABLE sunbiz_bootstrap_claims(business_id int,sunbiz_entity_id int,status text);
CREATE TABLE sunbiz_entities(id int,entity_name text,principal_city text,principal_state text,vertical text);
CREATE TABLE staff_test_records(source_kind text,source_id text);
CREATE TABLE contact_business_link_dispositions(contact_id int,outcome text);
CREATE TABLE sdr_merchants(id int,business_id int,business_name text,city text,state text,main_phone text,source_ref text,vertical text,subvertical text,website text,domain text,manual_vertical_override boolean);
CREATE TABLE contacts(id int,business_id int,email text,archived_at date,record_class text);
ALTER TABLE contacts ADD website text, ADD first_name text, ADD last_name text, ADD phone text;
CREATE TABLE contact_business_link_decisions(contact_id int,business_id int,decision text,superseded_at date);
CREATE TABLE sfp_identity_quarantines(business_id int,cleared_at date);
INSERT INTO businesses(id,canonical_name) VALUES(1,'Alpha Motors'),(2,'Beta Place'),(3,'Gamma Clinic'),(4,'Delta Place');
INSERT INTO sdr_merchants SELECT id,id,canonical_name,city,state,main_phone,'stored','Auto Repair',NULL,
 'https://demo'||id||'.com?unused=example@example.com',NULL,id=4 FROM businesses;
UPDATE sdr_merchants SET main_phone=NULL WHERE id=2;
INSERT INTO sfp_identity_quarantines VALUES(3,NULL);
INSERT INTO contacts VALUES (1,1,'synthetic@different.com',NULL,'production');
INSERT INTO contact_business_link_decisions VALUES(1,1,'rejected',NULL);
INSERT INTO businesses(id,canonical_name,effective_vertical_status) VALUES
 (5,'Five LLC','missing'),(6,'Six LLC','excluded'),(7,'Seven LLC','unresolved'),
 (8,'Eight LLC','conflicting'),(9,'Nine LLC',NULL),(10,'Ten LLC','missing');
INSERT INTO sunbiz_entities VALUES (5,'Five LLC','Town','FL','Auto'),(6,'Six LLC','Town','FL','Legal'),
 (7,'Seven LLC','Wrong town','FL','Dentist'),(8,'Eight LLC','Town','FL','Dentist'),
 (9,'Nine LLC','Town','FL','Dentist'),(11,'Eight LLC','Town','FL','Plumber');
INSERT INTO sunbiz_bootstrap_claims VALUES(5,5,'created'),(5,5,'created'),(6,6,'matched_existing'),
 (7,7,'created'),(8,8,'created'),(8,11,'created'),(9,9,'deferred_collision');
INSERT INTO contacts(id,business_id,record_class,website) VALUES
 (5,5,'production','https://www.five-demo.biz/path?private=1'),(6,6,'production','shared-shops.biz'),
 (7,7,'production','shared-shops.biz/branch'),(8,8,'production','private1.biz'),
 (9,9,'production','private2.biz'),(10,10,'production','private3.biz');
INSERT INTO contact_business_link_decisions SELECT id,id,'verified',NULL FROM contacts WHERE id>=5;
INSERT INTO contact_business_link_decisions VALUES(8,6,'verified',NULL);
INSERT INTO staff_test_records VALUES('contacts','9');
INSERT INTO contact_business_link_dispositions VALUES(10,'awaiting_review');
SQL
bash scripts/reports/local-business-snapshot.sh "$tmp" 55482 postgres > "$tmp/counts"
python3 - "$tmp/counts" <<'PY'
import json,sys
s=open(sys.argv[1]).read()
assert not any(t in s for t in ['Alpha Motors','different.com','demo1.com','@'])
d=json.loads(s)
assert d['industry']['byStatus']=={'preserved_manual':1,'substantiated':1,'suggestion':4,'conflicting':1,'unresolved_evidence':3},d
assert d['industry']['baselineByStatus']=={'preserved_manual':1,'substantiated':1,'suggestion':2,'unresolved_evidence':6}
assert d['industry']['byStoredStatus']['excluded']['current']=={'suggestion':1}
assert d['industry']['byStoredStatus']['missing']['current']=={'suggestion':1,'unresolved_evidence':1}
assert d['industry']['canonicalConfidence']=={'preserved':1,'high':1,'suggestion':4,'hold':4}
assert d['industry']['registryTransitions']=={'unresolved_evidence -> suggestion':2,'unresolved_evidence -> conflicting':1}
assert d['domain']['baselineByStatus']=={'recoverable_recorded_domain':2,'suggestion':2,'missing_evidence':6}
assert d['domain']['linkedWebsiteTransitions']=={'missing_evidence -> shared_host_review':2,'missing_evidence -> suggestion':1}
assert d['domain']['byStatus']=={'recoverable_recorded_domain':2,'suggestion':3,'missing_evidence':3,'shared_host_review':2},d
print('Passed registry and contact website boundaries, status reconciliation, manual decisions and private output')
PY
