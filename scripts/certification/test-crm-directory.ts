import {merchantPage,merchantQueues,merchantSummary} from "../../server/services/merchant-opportunities";
import assert from "node:assert/strict";
import pg from "pg";
import { saveDirectory,directorySummary,directoryFilters,directoryPage } from "../../server/services/crm-directory";

const host = process.argv[2];
assert.match(host,/^\/tmp\/ldir\.[a-zA-Z0-9]+$/);
const pool = new pg.Pool({host,port:55452,database:"postgres",user:process.env.USER});
try {
  await pool.query(String.raw`-- Disposable PostgreSQL fixture only. Never load into an existing database.
create table contacts(id int primary key, business_id int, website text, company_name text, email text, title text, state text, vertical text, first_name text, last_name text, existing_merchant_customer bool, status text, do_not_contact bool, do_not_auto_contact bool, opted_out_email bool, suppression_reason text, bounced_at timestamp, bounce_date timestamp, contact_bounced_at timestamp, bounce_status text,email_status text,opt_out_status text,unsubscribe_status text,complaint_status text, archived_at timestamp,record_class text default 'production',address text,city text);
create table businesses(id int primary key, record_class text default 'canonical',website_domain text,canonical_name text,state text,street_address text,city text,google_place_id text,main_phone text);
create table deals(contact_id int,stage text);
create table consent_subjects(id int,normalized_email text);
create table consent_subject_global_suppressions(subject_id int,is_suppressed bool);
create table consent_subject_channel_states(id int,subject_id int,channel text,permission_state text);
insert into businesses(id,website_domain,canonical_name,state,street_address,city) values
(1,'mock.test','Shop','FL','11 Main','Miami'),(2,'mock.test','Shop','FL','12 Main','Miami'),(3,'mock.test','Shop','FL','11 Main','Miami'),(4,null,'Solo',null,null,null);
insert into contacts(id,business_id,website,company_name,email,title,state,first_name,last_name,address,city) values
(1,null,'https://www.mock.test/','Shop','amy@mock.test','Owner','FL','Amy','Smith','11 Main','Miami'),
(2,null,'mock.test','Shop','Lee@mock.test','CEO','FL','Lee','Jones','12 Main','Miami'),
(3,2,'mock.test','Shop','lee@mock.test','CEO','FL','Lee','Jones','12 Main','Miami'),
(4,null,'mock.test','Shop','sam@mock.test','CEO','FL','Sam','Hall',null,'Miami'),
(5,null,null,null,null,null,null,null,null,null,null),
(6,2,'mock.test','Shop','sue@mock.test','Owner','FL','Sue','Hall','11 Main','Miami');
update contacts set opted_out_email=true where id=3;
update contacts set archived_at=now() where id=5;
create table staff_test_records(source_kind text,source_id text);
alter table contacts add phone text, add phone_type text, add management_type text, add is_decision_maker boolean, add monthly_volume text, add estimated_processing_volume text, add volume_confidence text, add email_validation_updated_at timestamp, add last_contacted_at timestamp, add updated_at timestamp;
alter table businesses add vertical text, add industry_primary text, add free_enrichment_completed_at timestamp, add free_enrichment_evidence jsonb, add do_not_visit boolean, add updated_at timestamp;
update contacts set vertical='Auto Repair',monthly_volume='$100,000',phone_type='direct',phone='3051234567',management_type='independent',email_status='valid',email_validation_updated_at=now() where id=1;
update businesses set free_enrichment_completed_at=now(), free_enrichment_evidence='{"contactPageEmailCount":1}' where id=1;
alter table contacts add last_contact_channel text, add call_attempts integer;
alter table businesses add effective_vertical_status text,add effective_vertical_id text,add industry_secondary text,add sub_vertical text;
alter table contacts add effective_vertical_status text,add effective_vertical_id text;
create table sunbiz_entities(id integer primary key,entity_name text,principal_city text,principal_state text,principal_address text,vertical text);
create table sunbiz_bootstrap_claims(business_id int,sunbiz_entity_id int,status text);
create table contact_business_link_dispositions(contact_id int,outcome text);
`);
  assert(await saveDirectory(pool));
  const read=async()=> (await pool.query(directorySummary)).rows[0];
  const first=await read();
  const scores=async()=> (await pool.query("select * from merchant_opportunities_v2 order by kind,source_id")).rows;
  const all=await scores();
  assert.equal(all.length,10);
  assert.equal(all.filter(r=>r.pick).length,1);
  assert.equal(all.find(r=>r.pick).score,100);
  assert.equal(all.find(r=>r.pick).region,"FL");
  assert.equal(all[0].score,100);
  assert.equal(all.filter(r=>r.queue==="match review").length,2);
  assert(!all.some(r=>r.pick && r.reason!=="reviewable"));
  assert.equal(await saveDirectory(pool,true),false);
  assert.deepEqual([first.contacts,first.businesses,first.locations,first.people,first.priority,first.uncertain],["6","4","3","4","1","2"]);
  assert.equal(first.shared_emails,"1");
  for (const view of Object.keys(directoryFilters) as (keyof typeof directoryFilters)[]) {
    const page = directoryPage(view);
    const result = (await pool.query(page,[0])).rows[0];
    assert.equal(result.contacts,"6");
    assert.equal((await pool.query(page,[25])).rows[0].items.length,0);
    if(view==="duplicates" || view==="shared") assert.equal(result.items.length,2);
  }
  const rows=(await pool.query("select * from crm_directory_v2 where kind='contact' order by source_id")).rows;
  assert.equal(rows[0].company_id,1);
  assert.equal(rows[0].score,100);
  assert.equal(rows[1].company_id,2);
  assert.equal(rows[2].representative_id,2);
  assert.equal(rows[1].reason,"suppressed or bounced");
  assert.equal(rows[3].decision,"ambiguous");
  assert.equal(rows[4].decision,"excluded");
  assert.equal(rows[5].decision,"conflict");
  const lock=await pool.connect();
  await lock.query("begin; select pg_advisory_xact_lock(261222,912)");
  assert.equal(await saveDirectory(pool),false);
  await lock.query("rollback");
  lock.release();
  await saveDirectory(pool);
  assert.deepEqual({...await read(),saved:null},{...first,saved:null});
  await pool.query("insert into consent_subjects values(1,'amy@mock.test'); insert into consent_subject_global_suppressions values(1,true)");
  await pool.query("alter table contacts rename to contacts_unavailable");
  await assert.rejects(saveDirectory(pool));
  assert.equal((await read()).priority,"1");
  await pool.query("alter table contacts_unavailable rename to contacts");
  await saveDirectory(pool);
  assert.equal((await read()).priority,"0");
  assert.equal((await pool.query("select count(*) from contacts where business_id is null")).rows[0].count,"4");
  assert.equal((await scores()).filter(r=>r.pick).length,0);
  await pool.query("insert into contacts(id,website,email,company_name,vertical,state,estimated_processing_volume,volume_confidence) values(7,'cafe.test','joe@cafe.test','Cafe','Restaurant','Florida','15k-50k','low'),(8,'demo.test','demo@demo.test','QA','Restaurant','FL',null,null);insert into staff_test_records values ('contacts','8')");
  await saveDirectory(pool);
  const picked=(await scores()).filter(r=>r.pick);
  assert.equal(picked.length,1);
  assert.equal(picked[0].source_id,7);
  assert.equal(picked[0].region,'FL');
  assert.equal(picked[0].volume_points,5);
  assert.equal(picked[0].industry,'Restaurants');
  for(const queue of Object.keys(merchantQueues) as (keyof typeof merchantQueues)[]){
    const sql=merchantPage(queue);
    const {rows}=await pool.query(sql,["","","",0]);
    assert(!rows.some(r=>r.kind==="contact" && r.source_id===8));
    assert.equal((await pool.query(sql,["","","",50])).rows.length,0);
  }
  assert.equal((await pool.query(merchantPage("ranked"),["Restaurants","FL","cafe",0])).rows.length,1);
  assert.equal((await pool.query(merchantPage("ranked"),["Restaurants","CA","",0])).rows.length,0);
  const totals=(await pool.query(merchantSummary)).rows;
  assert.equal(totals.reduce((s,r)=>s+Number(r.picks),0),1);
  // Four source businesses represent three locations. Rows 1 and 3 share 11 Main.
  assert.equal(totals.reduce((s,r)=>s+Number(r.businesses),0),3);
  assert.equal((await pool.query(merchantPage("companies"),["","","",0])).rows.length,3);
  assert.equal(all.find(row=>row.kind==="business" && row.source_id===3).best_contact,1);
  assert.ok(!(await pool.query(merchantPage("missing"),["","","",0])).rows.some(row=>row.source_id===3));
  await pool.query(`
    insert into businesses(id,canonical_name,state,city,website_domain) values
      (20,'Orbit LLC','FL','Miami',null),(21,'Focus Auto Repair','FL','Miami','focus.test'),
      (22,'Meridian LLC','FL','Miami','meridian.test'),(23,'Unknown LLC','FL','Miami',null);
    insert into sunbiz_entities values (10,'Orbit LLC','Miami','FL','12 First St','Real Estate'),(11,'Wrong LLC','Miami','FL','99 Other','Retail');
    insert into sunbiz_bootstrap_claims values (20,10,'created'),(23,11,'created');
    insert into contacts(id,company_name,state,city,address,website,email) values
      (21,'Orbit LLC','FL','Miami','12 First St.',null,null),
      (22,'Focus Auto Repair','FL','Miami',null,'focus.test','me@focus.test'),
      (23,'Meridian LLC','FL','Miami',null,'wrong.test','me@wrong.test'),
      (24,'Orbit LLC','FL','Miami',null,null,null),
      (25,'Focus Auto Repair','FL','Miami',null,'focus.test','joe@focus.test');
    insert into contact_business_link_dispositions values(25,'awaiting_review')`);
  await saveDirectory(pool);
  const updated=await scores();
  const row=(k:string,id:number)=>updated.find(x=>x.kind===k&&x.source_id===id);
  assert.equal(row('business',20).industry,'Real estate');
  assert.equal(row('business',21).industry,'Auto repair');
  assert.equal(row('business',23).industry,'Unknown');
  assert.equal(row('contact',21).company_id,20);
  assert.equal(row('contact',22).company_id,21);
  for(const id of [23,24,25])assert.equal(row('contact',id).company_id,null);
  assert.equal(row('contact',24).decision,'review');
  assert.equal(row('contact',25).pick,false);
  console.log("Directory coverage, matching, holds, consent, locks, repeat refresh and rollback passed");
} finally {await pool.end();}
