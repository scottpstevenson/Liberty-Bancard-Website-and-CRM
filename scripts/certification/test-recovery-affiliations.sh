#!/usr/bin/env bash
# Socket-only PostgreSQL, using the real directory and affiliation definitions.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPORT PGUSER PGDATABASE DATABASE_URL
dir=$(mktemp -d /tmp/lib-affiliation.XXXXXXXX)
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then pg_ctl -D "$dir/data" -m immediate -w stop >/dev/null; fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
initdb -D "$dir/data" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$dir/data" -o "-h '' -k $dir -p 55483" -l "$dir/pg.log" -w start >/dev/null
SOCKET_DIR="$dir" node_modules/.bin/tsx - <<'TS'
import assert from "node:assert/strict";
import pg from "pg";
import {readFileSync} from "node:fs";
import {directoryFixture} from "./scripts/certification/crm-directory-fixture";
import {saveDirectory} from "./server/services/crm-directory";
const host=process.env.SOCKET_DIR;
assert.match(host,/^\/tmp\/lib-affiliation\.[A-Za-z0-9]+$/);
const pool=new pg.Pool({host,port:55483,database:'postgres',max:1});
try {
  await pool.query("set time zone 'UTC'");
  await pool.query(directoryFixture);
  await pool.query(`
    truncate contacts,businesses;
    alter table businesses add status text;
    create table sfp_identity_quarantines(business_id int,cleared_at timestamp);
    create table outbound_send_log(contact_id int,to_address text,sent_at timestamp);
    create table live_directory(kind text,source_id int,company_id int,decision text);
    create table live_affiliations(contact_id int,scope text);
    insert into businesses(id,canonical_name,website_domain,main_phone,state,city)
      select i,'Group '||i,'group'||i||'.test','30599900'||i,'FL','Tampa' from generate_series(10,23) i;
    insert into contacts(id,company_name,website,email,first_name,last_name,phone,title,state,city)
      select id,canonical_name,website_domain,'alice@'||website_domain,'Alice','Jones',main_phone,'Owner',
        case when id<20 then 'FL' else 'GA' end,'Tampa' from businesses;
    insert into live_directory select 'contact',id,id,'corroborated' from contacts where id<20;
    insert into live_affiliations select id,'held' from contacts;
    update contacts set phone=null where id=11;
    update contacts set opted_out_email=true where id=12;
    insert into sfp_identity_quarantines values (13,null);
    insert into businesses(id,canonical_name,website_domain,main_phone,state,city)
      values (101,'Rival','rival.test','3059990014','SC','York'),
             (102,'Different','group15.test','3059994400','SC','York'),
             (103,'Group 20','group20.test','3059990020','SC','York');
    update businesses set google_place_id='marked' where id=16;
    insert into outbound_send_log values(17,null,now());
    update live_directory set company_id=101 where source_id=18;
    insert into deals values(19,'open');
    delete from businesses where id=21;
    insert into contact_business_link_decisions values (22,22,'rejected',null);
  `);
  assert(await saveDirectory(pool));
  await pool.query("update contacts set updated_at=now()+interval '1 hour' where id=23");
  const report=(await import('./scripts/reports/queries.mjs')).reports['recovery-affiliations'];
  async function run(){
    const res=await pool.query(report);
    assert.equal(res.at(-1).command,'ROLLBACK');
    assert.equal((await pool.query("select to_regclass('pg_temp.recovery_affiliations') as temp")).rows[0].temp,null);
    return res.at(-2).rows;
  }
  const rows=await run();
  assert.deepEqual(rows,await run());
  assert(!JSON.stringify(rows).includes('group10.test'));
  const get=(cohort:string)=>Object.fromEntries(rows.filter(r=>r.cohort===cohort).map(r=>[r.outcome,+r.contacts]));
  assert.deepEqual(get('downgraded'),{
    'parent proposal':1,'needs independent evidence':2,'relationship or policy hold':3,
    'business or industry hold':1,'shared domain or name conflict':1,'already affiliated':1,'changed candidate':1
  });
  assert.deepEqual(get('unmatched leaders'),{'parent proposal':1,'no business on domain':1,'snapshot hold':1});
  assert(rows.every(r=>Number(r.cohort_total)===(r.cohort==='downgraded'?10:3)));
  assert.equal((await pool.query("select count(*) from contacts where business_id is not null")).rows[0].count,'0');
  assert.deepEqual((await pool.query("select contact_id from crm_affiliations_v1 where scope='branch'")).rows,[{contact_id:16}]);
  console.log('PASS parent-only recovery, conflicts, consent, customer, historical, quarantine, stale and shared-phone holds, exclusions, repeatability and rollback');
} finally {await pool.end()}
TS
