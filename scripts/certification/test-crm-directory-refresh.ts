import assert from "node:assert/strict";
import pg from "pg";
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import {createRequire} from "node:module";
import express from "express";
import {directoryFixture} from "./crm-directory-fixture";
import {saveDirectory,directoryAffiliationSummary,directoryContactCoverage,createDirectory} from "../../server/services/crm-directory";
import {createAffiliations} from "../../server/services/crm-affiliations";
import {createMerchants} from "../../server/services/merchant-opportunities";
import {directoryFreshness,refreshSavedDirectory} from "../../server/services/communications/directory-refresh";
import {DIRECTORY_STATE_KEY} from "../../server/services/directory-snapshot-status";
import {getQueuesForCapabilityGroups,getJobCapabilityGroup} from "../../server/services/background-profile";
import {validateManifest} from "../../server/services/logical-job-manifest";

const host=process.argv[2];assert.match(host,/^\/tmp\/ldir\.[a-zA-Z0-9]+$/);
const pool=new pg.Pool({host,port:55452,database:"postgres",user:process.env.USER});
const summary=async()=> (await pool.query(directoryAffiliationSummary)).rows[0];
const row=async(id:number)=>(await pool.query("select decision,reason,company_id from crm_directory_v2 where kind='contact' and source_id=$1",[id])).rows[0];
const generation=async()=>(await pool.query("select scored_at from crm_directory_v2 limit 1")).rows[0].scored_at.toISOString();
let server:ReturnType<ReturnType<typeof express>['listen']>|undefined;
try {
  await pool.query(directoryFixture);
  assert.equal((await directoryFreshness(pool)).state,"never_built");
  assert.deepEqual(await refreshSavedDirectory(pool),{refreshed:false,providerEffects:0});
  assert(await saveDirectory(pool));
  assert.equal((await directoryFreshness(pool)).state,"current");
  assert.equal((await directoryFreshness(pool,Date.now()+25*3_600_000)).state,"stale");
  const initial=await generation();
  assert.equal(await saveDirectory(pool,true),false);assert.equal(await generation(),initial);

  await pool.query(`insert into contact_business_link_decisions values(1,null,'rejected',null);
    insert into contact_business_link_dispositions values(3,'awaiting_review');
    insert into contacts(id,business_id,website,email,company_name,title,first_name,last_name,state)
      values(90,1,'mock.test','riley@mock.test','Unrelated','Owner','Riley','Test','FL');`);
  assert(await saveDirectory(pool));
  assert.equal((await row(1)).decision,"conflict","Explicit rejection dominates a derived exact match");
  assert.equal((await row(3)).decision,"ambiguous","Pending review dominates an existing FK");
  assert.equal((await row(90)).decision,"review","Missing location cannot validate an old direct link");
  assert.equal((await row(90)).company_id,null);

  await pool.query(`insert into businesses(id,canonical_name,website_domain,city,state,street_address,google_place_id)
    values(60,'Orbit Parts','orbitparts.com','Miami','FL','1 Main St','parent-place');
    insert into business_locations values(67,60,'53 Pine St','Orlando','FL','4075551100','place-67');
    insert into contacts(id,company_name,website,email,first_name,last_name,address,city,state) values
    (60,'Orbit Parts','orbitparts.com','alison@orbitparts.com','Alison','Smith',null,'Tampa','FL'),
    (61,'Orbit Parts','orbitparts.com','robert@orbitparts.com','Robert','Smith','53 Pine St','Orlando','FL');`);
  await saveDirectory(pool);
  const affiliations=(await pool.query("select scope,branch_location_id from crm_affiliations_v1 where contact_id in(60,61) order by contact_id")).rows;
  assert.deepEqual(affiliations,[{scope:'parent',branch_location_id:null},{scope:'branch',branch_location_id:67}]);
  const totals=await summary();
  const groups=(await pool.query(directoryContactCoverage)).rows;
  const countGroup=(test:(r:any)=>boolean)=>groups.filter(test).reduce((n,r)=>n+Number(r.contacts),0);
  const expected=(await pool.query(`select count(*) total,count(*) filter(where reason='reviewable') reviewable,
    count(*) filter(where site_pick and leadership and name_match) priority
    from crm_directory_v2 where kind='contact' and live`)).rows[0];
  assert.equal(countGroup(()=>true),Number(expected.total));
  assert.equal(countGroup(r=>r.cohort!=='outside review pool'),Number(expected.reviewable));
  assert.equal(countGroup(r=>r.cohort==='leadership pick'),Number(expected.priority));
  assert.equal(countGroup(r=>r.bucket==='parent'),Number(totals.parent_only));
  assert.equal(Number(totals.affiliated),Number(totals.confirmed_location)+Number(totals.parent_only));
  assert.equal(Number(totals.affiliated)+Number(totals.affiliation_uncertain)+Number(totals.unmatched),
    Number((await pool.query("select count(*) from contacts where archived_at is null and record_class='production'")).rows[0].count));
  assert.equal(totals.parent_only,'1');
  await pool.query("update contacts set business_id=null where id=90");
  assert.deepEqual(await summary(),totals,"Saved totals do not combine current edits with older matching evidence");
  await pool.query("update contacts set business_id=1 where id=90");
  const stable=await summary();await saveDirectory(pool);assert.deepEqual(await summary(),stable);
  assert.equal((await pool.query("select count(*) from contacts where id in(60,61) and business_id is not null")).rows[0].count,'0');

  // Every dependency participates in freshness; a recent merchant snapshot cannot hide an old affiliation snapshot.
  await pool.query("drop materialized view merchant_opportunities_v2; drop materialized view crm_affiliations_v1");
  assert.equal((await directoryFreshness(pool)).state,"incomplete");
  await pool.query(createAffiliations.replace('transaction_timestamp() saved_at',"transaction_timestamp()-interval '2 days' saved_at"));
  await pool.query(createMerchants);
  assert.equal((await directoryFreshness(pool)).state,"stale");
  await pool.query("drop materialized view merchant_opportunities_v2; drop materialized view crm_affiliations_v1");
  assert(await saveDirectory(pool,true),"The schedule repairs an activated but incomplete snapshot set");
  assert.equal((await directoryFreshness(pool)).state,"current");

  // Force the real refresh to fail after its first dependency has been refreshed.
  const beforeFailure=await generation();
  await pool.query("alter table business_locations rename to unavailable_locations");
  // Existing stored view SQL follows table renames, so force a versioned replacement to exercise rollback.
  await pool.query("update system_settings set value=value || '{\"definitionVersion\":0}' where key=$1",[DIRECTORY_STATE_KEY]);
  await assert.rejects(saveDirectory(pool));
  assert.equal(await generation(),beforeFailure,"Failed replacement preserves the previous complete generation");
  const failure=await directoryFreshness(pool);
  assert.equal(failure.state,"failed");assert.equal(failure.failureCode,'42P01');
  assert.equal(await saveDirectory(pool,true),false,"Scheduled ticks do not retry a failed refresh");
  await pool.query("alter table unavailable_locations rename to business_locations");
  assert(await saveDirectory(pool));assert.equal((await directoryFreshness(pool)).state,"current");

  // Installed legacy SQL must actually be replaced, rather than refreshing an obsolete definition forever.
  await pool.query("update system_settings set value=value || '{\"definitionVersion\":0}' where key=$1",[DIRECTORY_STATE_KEY]);
  assert(await saveDirectory(pool));
  assert.equal((await row(1)).decision,'conflict');
  assert((await directoryFreshness(pool)).definitionCurrent);
  assert.deepEqual(getQueuesForCapabilityGroups(['crm-directory-refresh']),['crm-directory-refresh']);
  assert.equal(getJobCapabilityGroup('crm-directory-refresh','tick'),'crm-directory-refresh');
  assert(!getQueuesForCapabilityGroups(['enrichment']).includes('crm-directory-refresh'));
  assert.equal(validateManifest().ok,true);
  const startup=readFileSync(new URL('../../server/index.ts',import.meta.url),'utf8');
  assert(!startup.includes('setInterval(checkInventory'),"No second directory scheduler");

  // Exercise real route SQL and response composition over local HTTP. Only auth context and the DB target are fixtures.
  (globalThis as any).__directoryAuditPool=pool;
  const route=await build({entryPoints:['server/routes/crm-directory.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',plugins:[{name:'disposable-route-context',setup(b){
    b.onResolve({filter:/^(\.\.\/db|\.\.\/replit_integrations\/auth)$/},a=>({path:a.path,namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='../db'?'export const pool=globalThis.__directoryAuditPool;':
      `export const isDashboardUser=(req,res,next)=>next();export const requireRole=()=> (req,res,next)=>next();`,loader:'js'}));
  }}]});
  const module={exports:{}};new Function('require','module','exports',route.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  const app=express();app.use(express.json());(module.exports as any).registerDirectory(app);
  server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server!.once('listening',resolve));
  const address=server.address();assert(address&&typeof address!=='string');const url=`http://127.0.0.1:${address.port}/api/admin/crm-directory`;
  const get=async(path='')=>{const r=await fetch(url+path);assert.equal(r.status,200);return r.json();};
  const api=await get();assert.equal(api.freshness.state,'current');assert.equal(api.parent_only,'1');
  assert.equal((await get('/merchants')).freshness.state,'current');

  // Simulate an installed pre-upgrade shape, then verify reads remain available before the explicit upgrade.
  const legacy=createDirectory.replace(',business_id direct_business_id,\n decision in (\'exact location\',\'corroborated\') or (decision=\'existing\' and verified_link) location_verified','')
    .replace(',registry_vertical,null::integer,false',',registry_vertical');
  assert(!legacy.includes('direct_business_id'));
  await pool.query('begin;drop materialized view merchant_opportunities_v2;drop materialized view crm_affiliations_v1;drop materialized view crm_directory_v2;'+legacy+';'+createAffiliations+';'+createMerchants.replaceAll('d.location_verified','false')+';commit;');
  await pool.query('delete from system_settings where key=$1',[DIRECTORY_STATE_KEY]);
  const old=await get();assert.equal(old.freshness.state,'stale');assert.equal(old.affiliated,undefined);
  assert(await saveDirectory(pool));assert.equal((await get()).parent_only,'1');

  await pool.query(`insert into businesses(id,canonical_name,website_domain,city,state) values(91,'Single Works','singleworks.test','Miami','FL');
    insert into contacts(id,business_id,website,email,company_name,first_name,last_name,city,state) values
    (91,null,'singleworks.test','staff@singleworks.test','Single Works','Staff','Fixture','Miami','FL'),
    (92,null,'singleworks.test','robin@singleworks.test','Single Works','Robin','Fixture','Miami','FL'),
    (93,91,'singleworks.test','alison@singleworks.test','Single Works','Alison','Fixture','Miami','FL');
    insert into staff_test_records values('contact','91');
    insert into contact_business_link_decisions values(93,91,'verified',null);`);
  await saveDirectory(pool);
  assert.equal((await row(91)).decision,'excluded','Staff markers survive a production record class');
  assert.equal((await row(92)).decision,'review','Corporate domain plus name/city/state cannot choose a branch');
  assert.equal((await row(93)).decision,'existing','An explicit verified decision is retained despite missing street evidence');
  await pool.query('update businesses set do_not_visit=true where id=91');await saveDirectory(pool);
  assert.equal((await row(93)).decision,'conflict','Business restrictions still dominate a verified affiliation');
  await pool.query(`insert into contacts(id,company_name,website,email,first_name,last_name,address,city,state)
    select 62,company_name,website,email,first_name,last_name,address,city,state from contacts where id=61`);
  await saveDirectory(pool);
  assert.equal((await pool.query("select count(*) from crm_affiliations_v1 where contact_id in(61,62) and scope='branch'")).rows[0].count,'0','Duplicate mailboxes cannot establish two branch affiliations');

  await pool.query('truncate contacts,businesses');await saveDirectory(pool);
  const empty=await get();assert.equal(empty.contacts,'0');assert.equal(empty.affiliated,'0');
  assert(empty.saved);assert.equal(empty.freshness.state,'current');
  assert.equal(await saveDirectory(pool,true),false,'An empty completed generation is current');
  console.log('PASS local HTTP directory/merchant reads, legacy snapshot compatibility, frozen totals and empty snapshot receipt');
  console.log('PASS directory protective matching, affiliation partition, parent/branch separation, repeat runs, dependency freshness, version upgrade, rollback, failure hold and isolated scheduling');
} finally {if(server)await new Promise<void>((resolve,reject)=>server!.close(e=>e?reject(e):resolve()));delete (globalThis as any).__directoryAuditPool;await pool.end();}
