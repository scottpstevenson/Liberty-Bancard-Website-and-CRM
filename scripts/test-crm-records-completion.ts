/** Bounded real-Postgres records acceptance; only the private socket fixture is permitted. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const target=new URL(process.env.DATABASE_URL??'');
assert.equal(target.pathname,'/test_crm_records');assert.equal(target.hostname,'localhost');
assert.match(target.searchParams.get('host')??'',/^\/tmp\/lb-records-[a-z0-9_-]+\/socket$/);
let externalCalls=0;globalThis.fetch=async()=>{externalCalls++;throw Error('PROVIDER_EGRESS_DENIED')};
const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();
const {pool}=await import('../server/db');
const {proposeCompanyIdentity,archiveCompanyIdentity}=await import('../server/services/records-company-workspace');
const {previewCompanyMigration,applyCompanyMigration,rollbackCompanyMigration,readCompanyHierarchy,changeCompanyHierarchy}=await import('../server/services/records-company-migration');
let checks=0;
function eq(actual:unknown,expected:unknown,label:string){assert.deepEqual(actual,expected,label);console.log('PASS',label);checks++}
async function conflict(fn:()=>Promise<unknown>,label:string){await assert.rejects(fn,(e:any)=>e.status===409);console.log('PASS',label);checks++}
const one=async(q:string,params:unknown[]=[]) => (await c.query(q,params)).rows[0];
try{
 await c.query(`INSERT INTO users(id,email,role) VALUES ('completion-admin','completion-admin@example.test','admin'),('completion-agent','completion-agent@example.test','agent')`);
 const u=await one(`SELECT * FROM users WHERE id='completion-admin'`),a=await one(`SELECT * FROM users WHERE id='completion-agent'`);
 const actor={id:u.id,authEpoch:u.auth_epoch,accountVersion:u.account_version},agent={id:a.id,authEpoch:a.auth_epoch,accountVersion:a.account_version};
 const co1=await one(`INSERT INTO companies(legal_name,dba,created_by_user_id,record_class) VALUES ('Fixture Parent','Shared DBA','completion-admin','production') RETURNING id`);
 const co2=await one(`INSERT INTO companies(legal_name,dba,created_by_user_id,record_class) VALUES ('Fixture Child','Shared DBA','completion-admin','production') RETURNING id`);
 const b1=await one(`INSERT INTO businesses(canonical_name,normalized_name) VALUES ('Shared DBA','shared dba') RETURNING id`);
 const b2=await one(`INSERT INTO businesses(canonical_name,normalized_name) VALUES ('Shared DBA','shared dba') RETURNING id`);
 const people=(await c.query(`INSERT INTO contacts(first_name,last_name,phone,email,record_class) VALUES ('Ambiguous One','Fixture','+15555550121','shared-free@example.test','production'),('Ambiguous Two','Fixture','+15555550122','shared-free@example.test','production') RETURNING id`)).rows;
 await c.query(`INSERT INTO merchant_mids(contact_id,mid,monthly_volume_cap) VALUES ($1,'fixture-mid-one',12000),($1,'fixture-mid-two',34000)`,[people[0].id]);
 const before={people:(await c.query('SELECT * FROM contacts ORDER BY id')).rows,mids:(await c.query('SELECT * FROM merchant_mids ORDER BY id')).rows};
 const propose=(companyId:number,businessId:number,sourceId:string)=>proposeCompanyIdentity(actor,{companyId,businessId,sourceId,sourceKind:'manual_review',reason:'Human verified fixture source evidence; DBA and email are ambiguous',commandId:randomUUID()});
 const p1=await propose(co1.id,b1.id,'fixture-source-one'),p2=await propose(co2.id,b2.id,'fixture-source-two');
 const plan={items:[p1,p2].map(p=>({reviewId:p.id,expectedVersion:1,relationship:'location' as const}))};
 const dry=await previewCompanyMigration(actor,plan);eq(dry.eligible,2,'AC11 exact human proposals eligible despite duplicate DBAs');
 eq(Number((await one('SELECT count(*) FROM crm_business_company_links')).count),0,'AC11 dry run creates no links');
 const competing=await propose(co2.id,b1.id,'competing-fixture-source');
 eq((await previewCompanyMigration(actor,{items:[plan.items[0],{reviewId:competing.id,expectedVersion:1,relationship:'location'}]})).blocked,2,'AC11 competing proposals stay in manual conflict queue');
 const body={...plan,fingerprint:dry.fingerprint,reason:'Reviewed fixture migration source one and source two',commandId:randomUUID(),confirmed:true};
 // Simulate an interrupted transaction on its second insert. PostgreSQL must
 // discard the first insert, review status, and command receipt together.
 await c.query(`CREATE FUNCTION fixture_interrupt_link() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.business_id=${b2.id} THEN RAISE EXCEPTION 'fixture interruption'; END IF; RETURN NEW; END$$`);
 await c.query(`CREATE TRIGGER fixture_interrupt BEFORE INSERT ON crm_business_company_links FOR EACH ROW EXECUTE FUNCTION fixture_interrupt_link()`);
 await assert.rejects(()=>applyCompanyMigration(actor,body),(e:any)=>e.cause?.message==='fixture interruption');checks++;
 eq(Number((await one('SELECT count(*) FROM crm_business_company_links')).count),0,'AC11 interrupted migration rolls back every link');
 eq((await one('SELECT status FROM crm_company_relationship_reviews WHERE id=$1',[p1.id])).status,'pending','AC11 interrupted migration retains pending review');
 await c.query('DROP TRIGGER fixture_interrupt ON crm_business_company_links');
 const applied=await applyCompanyMigration(actor,body);eq(applied.changed,2,'AC11 atomic migration creates both reviewed links');
 eq(await applyCompanyMigration(actor,body),applied,'AC11 response-loss retry returns original receipt');
 eq(Number((await one('SELECT count(*) FROM crm_business_company_links WHERE archived_at IS NULL')).count),2,'AC11 retry preserves stable active link count');
 await c.query(`UPDATE companies SET notes='intervening company edit' WHERE id=$1`,[co1.id]);
 await c.query(`UPDATE businesses SET city='Intervening city' WHERE id=$1`,[b1.id]);
 const roll={migrationCommandId:body.commandId,reason:'Rollback only fixture migration links after later edits',commandId:randomUUID(),confirmed:true};
 const rolled=await rollbackCompanyMigration(actor,roll);eq(rolled.changed,2,'AC11 exact rollback archives batch links');
 eq(await rollbackCompanyMigration(actor,roll),rolled,'AC11 rollback retry is replay safe');
 eq((await one('SELECT notes FROM companies WHERE id=$1',[co1.id])).notes,'intervening company edit','AC11 rollback preserves newer company edits');
 eq((await one('SELECT city FROM businesses WHERE id=$1',[b1.id])).city,'Intervening city','AC11 rollback preserves newer business edits');
 eq((await c.query('SELECT * FROM contacts ORDER BY id')).rows,before.people,'AC11 no shared-email contact merge or rewrite');
 eq((await c.query('SELECT * FROM merchant_mids ORDER BY id')).rows,before.mids,'AC11 preserves exact multiple MID identities, limits and timestamps');
 const p3=await propose(co1.id,b1.id,'second-fixture-run'),dry2=await previewCompanyMigration(actor,{items:[{reviewId:p3.id,expectedVersion:1,relationship:'location'}]});
 const second=await applyCompanyMigration(actor,{items:[{reviewId:p3.id,expectedVersion:1,relationship:'location'}],fingerprint:dry2.fingerprint,reason:'Second fixture migration for intervening link changes',commandId:randomUUID(),confirmed:true});
 await archiveCompanyIdentity(actor,second.mappings[0].linkId,1,true,randomUUID());
 await conflict(()=>rollbackCompanyMigration(actor,{...roll,migrationCommandId:second.commandId,commandId:randomUUID()}),'AC11 rollback rejects intervening link changes');
 const read=await readCompanyHierarchy(actor,co1.id);
 const parent={parentId:co1.id,childId:co2.id,relationship:'parent' as const,reason:'Verified parent-child source evidence for fixture',expectedFingerprint:read.fingerprint,archived:false,commandId:randomUUID()};
 const edge=await changeCompanyHierarchy(actor,parent);eq(await changeCompanyHierarchy(actor,parent),edge,'AC11 hierarchy response-loss retry creates one edge');
 const after=await readCompanyHierarchy(actor,co1.id);eq(after.edges.length,1,'AC11 explicit parent edge visible');
 await conflict(()=>changeCompanyHierarchy(actor,{...parent,parentId:co2.id,childId:co1.id,expectedFingerprint:after.fingerprint,commandId:randomUUID()}),'AC11 company cycle is blocked');
 await conflict(()=>changeCompanyHierarchy(actor,{...parent,archived:true,commandId:randomUUID()}),'AC11 stale hierarchy confirmation is blocked');
 await assert.rejects(()=>readCompanyHierarchy(agent,co1.id),(e:any)=>e.status===404);checks++;
 await changeCompanyHierarchy(actor,{...parent,archived:true,expectedFingerprint:after.fingerprint,commandId:randomUUID()});
 eq((await readCompanyHierarchy(actor,co1.id)).edges.filter(e=>!e.archived_at).length,0,'AC11 parent unlink is local archive and retains history');
 const {readOperationalDocuments}=await import('../server/services/records-identity-scope');
 const {listMerchantApplicationsPage,countPendingMerchantApplications}=await import('../server/services/merchant-application-read-model');
 const {readPipelineAnalytics}=await import('../server/services/revenue-read-authority');
 const {sql}=await import('drizzle-orm');const {db}=await import('../server/db');
 const {revenuePredicateSql}=await import('../server/services/revenue-read-authority');
 const classes=['production','test','demo','synthetic','unknown','archived'];const populations=[];
 for(const cls of classes){
  const person=await one(`INSERT INTO contacts(first_name,last_name,phone,email,record_class,archived_at) VALUES ($1,'Parity','+15555550123',$2,$3,$4) RETURNING id`,['Identity '+cls,cls+'@example.test',cls==='archived'?'production':cls,cls==='archived'?new Date():null]);
  const deal=await one(`INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id`,[person.id,u.email]);
  const app=await one(`INSERT INTO merchant_applications(contact_id,deal_id,status) VALUES($1,$2,'submitted') RETURNING id`,[person.id,deal.id]);
  const doc=await one(`INSERT INTO documents(contact_id,deal_id,type,file_name) VALUES($1,$2,'other',$3) RETURNING id`,[person.id,deal.id,cls+'.txt']);populations.push({cls,person:person.id,deal:deal.id,app:app.id,doc:doc.id});
 }
 const orphan=await one(`INSERT INTO merchant_applications(status) VALUES('submitted') RETURNING id`);
 await c.query(`INSERT INTO documents(type,file_name) VALUES('other','unlinked.txt')`);
 const expected=populations[0];
 eq((await readOperationalDocuments({role:'admin'},{recordScope:'production'})).map(r=>r.id),[expected.doc],'LB01 document default uses exact production identity IDs');
 eq((await readOperationalDocuments({role:'admin'},{recordScope:'all'})).length,7,'LB01 history retains excluded and unlinked documents');
 const apps=await listMerchantApplicationsPage({recordScope:'production'});
 eq(apps.rows.map(r=>r.id),[expected.app],'LB01 application default excludes unknown, unlinked and archived identities');
 eq(apps.hiddenByRecordClass,6,'LB01 application exclusion count includes every non-production identity');
 eq(await countPendingMerchantApplications(),1,'LB01 application badge matches production list');
 eq((await listMerchantApplicationsPage({recordScope:'all'})).rows.length,7,'LB01 excluded applications remain reviewable');
 const scoped=(await db.execute(sql`SELECT deals.id FROM deals WHERE ${revenuePredicateSql({role:'admin'},'deal')}`)).rows;
 eq(scoped.map(r=>r.id),[expected.deal],'LB01 pipeline excludes linked non-production and archived identities');
 eq((await readPipelineAnalytics({role:'admin'})).data.sales.total,1,'LB01 actual pipeline report matches list identity population');
 eq(externalCalls,0,'No provider calls');console.log(`PASS ${checks} completion checks`);
}finally{await c.end();await pool.end()}
