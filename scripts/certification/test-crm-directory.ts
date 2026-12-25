import {coverageQuery,screenSelection,saveChecks,summarizeScreen,unpackScreen} from "../../server/services/merchant-coverage";
import {directoryFixture} from "./crm-directory-fixture";
import {merchantPage,merchantQueues,merchantSummary} from "../../server/services/merchant-opportunities";
import assert from "node:assert/strict";
import pg from "pg";
import { saveDirectory,directorySummary,directoryFilters,directoryPage } from "../../server/services/crm-directory";

const host = process.argv[2];
assert.match(host,/^\/tmp\/ldir\.[a-zA-Z0-9]+$/);
const pool = new pg.Pool({host,port:55452,database:"postgres",user:process.env.USER});
try {
  await pool.query(directoryFixture);
  await pool.query(`alter table contacts add column assigned_to text; create table tasks(id int, contact_id int, assigned_to text,due_date timestamp, completed_at timestamp, deleted_at timestamp,authority_state text,status text,source text,title text,canonical_assignee text);
  create table crm_intake_accountability(source_kind text,source_id text,owner_id text,response_due_at timestamptz,responded_at timestamptz,closed_at timestamptz,paused_at timestamptz,trashed_at timestamptz);
  create table intake_operations(source_kind text,source_id text,request_id uuid,task_id integer);
  create table communication_events(id int,contact_id int,direction text,automation_stop_reason text,metadata jsonb,sent_by text,status text,created_at timestamp);
  create table audit_logs(action text,details jsonb);
  create table inbound_request_work_links(request_id uuid,work_type text,task_id int);
  create table inbound_requests(id uuid,contact_id int,assigned_to text,source_type text,lifecycle_state text default 'completed',sla_due_at timestamptz);`);
  assert(await saveDirectory(pool));
  assert.throws(()=>unpackScreen("invalid"));
  const data={"mail.test":{status:"ok" as const,mxHosts:2,detail:null,checkedAt:new Date().toISOString()}};
  assert.throws(()=>summarizeScreen(data,["changed.test"]));
  assert.equal(summarizeScreen(data,["mail.test","mail.test"]).ok,2);
  const db=await pool.connect();
  try {
    await db.query("begin");
    await db.query(`alter table contacts add email_token_hash text;
      create table contact_email_prefilter(contact_id int,status text,domain text);
      create table validation_intents(contact_id int,attempt_count int);
      create table provider_observations(subject_type text,subject_id int,provider text,email_token_hash text);
      create temp table merchant_opportunities_v2 as select id source_id,true included,'contact' kind,'ready' action,0 email_points,10 phone_points from contacts order by id limit 4;
      update contacts set email=null,email_validation_updated_at=null,email_status=null;
      update contacts set email='owner@mail.test' where id=1;
      update contacts set email='old@mail.test',email_status='valid',email_validation_updated_at=now()-interval '100 days' where id=2;
      update contacts set email='bad' where id=3;`);
    const [counts]=(await db.query(coverageQuery)).rows;
    assert.deepEqual([counts.total,counts.unvalidated,counts.stale,counts.unusable,counts.missing],[4,1,1,1,1]);
    assert.deepEqual((await db.query(screenSelection)).rows[0].domains,["mail.test"]);
    await db.query("insert into validation_intents values (1,1)");
    assert.equal((await db.query(screenSelection)).rows[0].n,0);
    assert.equal((await db.query(saveChecks,[data])).rowCount,1);
    assert.equal((await db.query(saveChecks,[{"mail.test":{...data["mail.test"],checkedAt:"2020-01-01"}}])).rowCount,0);
    await db.query("drop table pg_temp.merchant_opportunities_v2");
    const page=async()=> (await db.query(merchantPage("contacts"),["","","",0])).rows.find(x=>x.source_id===1);
    assert.equal((await page()).domain_status,"ok");
    await db.query("update contacts set email='one@changed.test' where id=1");
    assert.equal((await page()).domain_status,null);
  } finally {await db.query("rollback");db.release();}
  const read=async()=> (await pool.query(directorySummary)).rows[0];
  const first=await read();
  const scores=async()=> (await pool.query("select * from merchant_opportunities_v2 order by kind,source_id")).rows;
  const all=await scores();
  assert.equal(all.length,10);
  assert.equal(all.filter(r=>r.pick).length,1);
  assert.equal(all.find(r=>r.pick).action,"ready");
  assert.equal(all.find(r=>r.pick).region,"FL");
  const cid=all.find(r=>r.pick).source_id;
  const current=async()=>{await saveDirectory(pool);return (await scores()).find(r=>r.kind==="contact" && r.source_id===cid)};
  await pool.query("insert into tasks values (1,$1,'owner',now()-interval '1 day',null,null,'open','pending','manual','Callback')",[cid]);
  assert.equal((await current()).action,'follow_up');
  await pool.query("insert into inbound_requests values(gen_random_uuid(),$1,'owner','statement')",[cid]);
  await pool.query("insert into crm_intake_accountability select 'forms',id::text,'owner',now(),null,null,null,null from inbound_requests");
  assert.equal((await current()).action,'respond');
  await pool.query("update crm_intake_accountability set responded_at=now();update tasks set due_date=now()+interval '1 day'");
  assert.equal((await current()).action,'scheduled');
  await pool.query("update tasks set authority_state='completed'");
  assert.equal((await current()).action,'ready');
  await pool.query(`insert into communication_events values(1,$1,'inbound','sfp_sales_reply','{"sfp":{"salesMessageId":"receipt"}}',null,'received',now())`,[cid]);
  assert.equal((await current()).action,'respond');
  await pool.query(`insert into audit_logs values('sales_inbox_reply_sent','{"sourceMessage":"receipt"}')`);
  assert.equal((await current()).action,'ready');
  assert(all.find(r=>r.pick).score>0);
  assert(all.every(r=>r.score>=0 && r.score<=100 && r.volume_points===0 && r.industry_points===0));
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
  const cafe=(await scores()).find(r=>r.kind==="contact" && r.source_id===7);
  assert.equal(cafe.action,"research");
  assert.equal(cafe.pick,false);
  assert.equal(cafe.region,"FL");
  assert.equal(cafe.volume_points,0);
  assert.equal(cafe.industry,"Restaurants");
  for(const queue of Object.keys(merchantQueues) as (keyof typeof merchantQueues)[]){
    const sql=merchantPage(queue);
    const {rows}=await pool.query(sql,["","","",0]);
    assert(!rows.some(r=>r.kind==="contact" && r.source_id===8));
    assert.equal((await pool.query(sql,["","","",50])).rows.length,0);
  }
  assert.equal((await pool.query(merchantPage("contacts"),["Restaurants","FL","cafe",0])).rows.length,1);
  assert.equal((await pool.query(merchantPage("ranked"),["Restaurants","CA","",0])).rows.length,0);
  const totals=(await pool.query(merchantSummary)).rows;
  assert.equal(totals.reduce((s,r)=>s+Number(r.picks),0),0);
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
  assert.equal(row('contact',22).company_id,null);
  assert.equal(row('contact',22).decision,'review','Name and corporate domain without location evidence stay suggestions');
  for(const id of [23,24,25])assert.equal(row('contact',id).company_id,null);
  assert.equal(row('contact',24).decision,'review');
  assert.equal(row('contact',25).pick,false);
  await pool.query(`
    insert into businesses(id,canonical_name,website_domain,city,state,street_address) values
      (60,'Orbit Parts','orbitparts.com','Miami','FL','1 Main St'),
      (61,'Rival','rival.com','Miami','FL',null);
    insert into business_locations values(67,60,'53 Pine St','Orlando','FL','4075551100','place-67');
    insert into contacts(id,company_name,website,email,first_name,last_name,address,city,state,phone)
    select i,'Orbit Parts','orbitparts.com',lower(n)||'@orbitparts.com',n,'Smith',a,t,'FL',p from
      (values (60,'Alison','1 Main St','Tampa',null),(61,'Robert','53 Pine St','Orlando',null),
       (62,'Robin',null,'Orlando','4075551100'),(63,'Doris',null,'Naples',null),
       (64,'Chris',null,'Tampa',null),(65,'Mike',null,'Tampa',null)) x(i,n,a,t,p);
    insert into contact_business_link_candidates values(63,61);
    insert into contact_business_link_decisions values(64,null,'rejected',null);
    insert into contact_business_link_dispositions values(65,'awaiting_review')`);
  await saveDirectory(pool);
  const affiliations=async()=> (await pool.query("select contact_id,parent_key,branch_location_id from crm_affiliations_v1 where contact_id>=60 order by 1")).rows;
  await pool.query("insert into contacts(id,company_name,website,email,first_name,last_name,address,city,state) values(59,'Orbit Parts','orbitparts.com','randy@orbitparts.com','Randy','Smith','1 Main St','Miami','FL')");
  await saveDirectory(pool);
  assert.equal((await pool.query("select branch_business_id from crm_affiliations_v1 where contact_id=59")).rows[0].branch_business_id,60);
  const people = async (withAffiliations = true) => {
    const rows = [];
    for (let offset = 0; ; offset += 25) {
      const page = (await pool.query(directoryPage("people", withAffiliations), [offset])).rows[0].items;
      rows.push(...page.slice(0, 25));
      if (page.length <= 25) return rows;
    }
  };
  const displayed = await people();
  const legacy = await people(false);
  assert.deepEqual(displayed.map(x=>[x.source_id,x.company_id,x.score]), legacy.map(x=>[x.source_id,x.company_id,x.score]));
  const parent = displayed.find(x=>x.source_id===60);
  assert.equal(parent.affiliation_scope, "parent");
  assert.ok(parent.parent_name && parent.affiliation_evidence);
  assert.equal(parent.branch_business_id, null);
  assert.equal(displayed.find(x=>x.source_id===61).branch_location_id, 67);
  assert.equal(displayed.find(x=>x.source_id===63).affiliation_scope, "held");
  const sample=await affiliations();
  assert.equal(sample.length,6);
  assert.deepEqual(sample.map(x=>Boolean(x.parent_key)),[true,true,true,false,false,false]);
  assert.deepEqual(sample.map(x=>x.branch_location_id),[null,67,67,null,null,null]);
  assert.equal((await pool.query("select count(*) from contacts where id>=60 and business_id is not null")).rows[0].count,'0');
  await pool.query("insert into business_locations values(68,60,'53 Pine St','Orlando','FL','4075551100','different-place')");
  await saveDirectory(pool);
  assert((await affiliations()).every(x=>x.branch_location_id===null));
  await pool.query("update contacts set email='alison@rival.com' where id=60");
  await saveDirectory(pool);
  assert.equal((await affiliations())[0].parent_key,null);
  await pool.query(`
    insert into businesses(id,canonical_name,street_address,city,state) values(500,'Local Store','100 Main St','Miami','FL');
    insert into contacts(id,business_id,company_name,title,address,city,state,email,email_status,email_validation_updated_at)
    select n,500,'Local Store','Owner',case n when 503 then '102 Main St' when 504 then '100 Main St Suite 2'
      when 502 then '100 Main St, Miami, FL 33101' else '100 Main Street' end,'Miami','Florida',
      case n when 501 then 'owner501@gmail.com' when 502 then 'info@store.test' when 507 then null else n||'@store.test' end,
      'valid',case n when 505 then now()-interval '100 days' when 506 then null else now() end from generate_series(501,510) n;
    insert into contact_business_link_decisions select n,500,'verified',null from generate_series(501,510) n;
    update contacts set phone='(305) 234-6678',email_status=null where id=508;
    update contacts set bounced_at=now() where id=509;
    update contacts set do_not_contact=true where id=510;
  `);
  await saveDirectory(pool);
  const batch=(await scores()).filter(r=>r.kind==='contact' && r.source_id>=501);
  assert.deepEqual(batch.map(r=>r.action),['ready','ready','hold','hold','check_email','check_email','research','ready','hold','hold']);
  assert(batch.every(r=>!r.pick));
  await pool.query("update businesses set street_address='100 Main St, Miami, Florida, United States, 33139' where id=500");
  await pool.query("update contacts set address='100 Main St' where id=501");
  await saveDirectory(pool);
  const fullAddress=(await scores()).filter(r=>r.kind==='contact' && r.source_id>=501);
  assert.deepEqual(fullAddress.map(r=>r.action),batch.map(r=>r.action),'Country and ZIP in the business street field must not change qualification');
  await pool.query("update businesses set street_address='100 Main St, Suite 9, Miami, FL 33139, USA' where id=500");
  await saveDirectory(pool);
  assert.equal((await scores()).find(r=>r.kind==='contact' && r.source_id===501).decision,'conflict');
  await pool.query("update businesses set street_address='100 Main St, Miami, Florida, United States, 33139' where id=500");
  await pool.query("update businesses set city=null,state=null where id=500");
  await saveDirectory(pool);
  assert.equal((await scores()).find(r=>r.kind==='contact' && r.source_id===501).action,'ready');
  await pool.query("update businesses set main_phone='305-234-9876' where id=500");
  await saveDirectory(pool);
  const mainLine=(await scores()).find(r=>r.kind==='contact' && r.source_id===507);
  assert.equal(mainLine.action,'ready');assert.equal(mainLine.phone_points,5);
  await pool.query("insert into outbound_send_log values(null,' OWNER501@GMAIL.COM ',now(),'bounced'),(502,'info@store.test',now(),'sent')");
  await saveDirectory(pool);
  const afterBounce=(await scores()).filter(r=>r.kind==='contact' && [501,502].includes(r.source_id));
  assert.deepEqual(afterBounce.map(r=>r.action),['hold','ready']);
  assert.equal(afterBounce[0].reason,'suppressed or bounced');
  assert.equal(afterBounce[0].score,0);
  console.log("Directory coverage, matching, holds, consent, locks, repeat refresh and rollback passed");
} finally {await pool.end();}
