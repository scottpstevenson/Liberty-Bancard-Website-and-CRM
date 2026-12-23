/** Real PostgreSQL local master archive/restore on this worker's private fixture only. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const target=new URL(process.env.DATABASE_URL??'');assert.equal(target.pathname,'/test_crm_records');assert.equal(target.hostname,'localhost');assert.match(target.searchParams.get('host')??'',/^\/tmp\/lb-records-[a-z0-9_-]+\/socket$/);
let external=0;globalThis.fetch=async()=>{external++;throw Error('PROVIDER_EGRESS_DENIED')};
const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();const {pool}=await import('../server/db');
const {previewLocalRecordChange,commitLocalRecordChange}=await import('../server/services/records-local-change');
const {readMasterArchive}=await import('../server/services/records-master-retention');
const {readCompanyDirectory,searchCompanyInventory,readCompanyIdentity}=await import('../server/services/records-company-workspace');
const {readCompanies,searchCompanies,updateOwnedCompany}=await import('../server/services/company-authority');
const one=async(q:string,args:unknown[]=[]) => (await c.query(q,args)).rows[0];
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
const denied=async(fn:()=>Promise<unknown>,status:number,label:string)=>{await assert.rejects(fn,(e:any)=>e.status===status);checks++;console.log('PASS',label)};
try{
 await c.query(`INSERT INTO users(id,email,role) VALUES('retain-admin','retain-admin@example.test','admin'),('retain-manager','retain-manager@example.test','manager'),('retain-agent','retain-agent@example.test','agent'),('retain-private','retain-private@example.test','agent')`);
 const actors=Object.fromEntries((await c.query(`SELECT id,auth_epoch,account_version FROM users WHERE id LIKE 'retain-%'`)).rows.map(r=>[r.id,{id:r.id,authEpoch:r.auth_epoch,accountVersion:r.account_version}]));
 const admin=actors['retain-admin'],manager=actors['retain-manager'],agent=actors['retain-agent'],other=actors['retain-private'];
 const company=await one(`INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Retained master fixture','production','retain-agent') RETURNING id`);
 const location=await one(`INSERT INTO businesses(canonical_name,normalized_name,record_class) VALUES('Retained location fixture','retained location fixture','production') RETURNING id`);
 const person=await one(`INSERT INTO contacts(first_name,last_name,phone,email,assigned_to,business_id,record_class) VALUES('Retained','Person','+15555550126','retained-person@example.test','retain-agent@example.test',$1,'production') RETURNING id`,[location.id]);
 await c.query(`INSERT INTO contact_companies(contact_id,company_id,role,is_primary) VALUES($1,$2,'Owner',true)`,[person.id,company.id]);
 await c.query(`INSERT INTO crm_business_company_links(company_id,business_id,relationship,source_kind,source_id,reason,reviewed_by,command_id) VALUES($1,$2,'location','manual_review','fixture','Verified fixture relationship retained through master archive','retain-admin',$3)`,[company.id,location.id,randomUUID()]);
 const deal=await one(`INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class) VALUES($1,$2,'retain-agent@example.test','sales','Closed Lost','production') RETURNING id`,[person.id,company.id]);
 const task=await one(`INSERT INTO tasks(title,contact_id,deal_id,status,authority_state) VALUES('Retained completed task',$1,$2,'completed','completed') RETURNING id`,[person.id,deal.id]);
 const ticket=await one(`INSERT INTO tickets(subject,description,contact_id,status,authority_state) VALUES('Retained ticket','Retained source history',$1,'Resolved','completed') RETURNING id`,[person.id]);
 const doc=await one(`INSERT INTO documents(contact_id,deal_id,type,file_name,status) VALUES($1,$2,'statement','retained-fixture.pdf','approved') RETURNING id`,[person.id,deal.id]);
 await c.query(`INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,'retained-mid-fixture','closed')`,[person.id,deal.id]);
 await c.query(`INSERT INTO merchant_residuals(contact_id,deal_id,merchant_mid,month,revenue,net_revenue) VALUES($1,$2,'retained-mid-fixture','2026-11','120.50','58.75')`,[person.id,deal.id]);
 const enrollment=await one(`INSERT INTO sequence_enrollments(contact_id,deal_id,status) VALUES($1,$2,'paused') RETURNING id`,[person.id,deal.id]);
 const message=await one(`INSERT INTO outbound_messages(contact_id,status,body) VALUES($1,'sent','Retained message fixture') RETURNING id`,[person.id]);
 const boarding=await one(`INSERT INTO deal_boarding_outbox(deal_id,idempotency_key,status) VALUES($1,$2,'delivered') RETURNING id`,[deal.id,randomUUID()]);
 const workflow=await one(`INSERT INTO workflow_runs(entity_type,entity_id,status) VALUES('contact',$1,'completed') RETURNING id`,[person.id]);
 const snapshot=async()=>Object.fromEntries(await Promise.all(['companies','businesses','contact_companies','crm_business_company_links','contacts','deals','documents','merchant_mids','merchant_residuals','tasks','tickets','sequence_enrollments','outbound_messages','workflow_runs','deal_boarding_outbox'].map(async table=>[table,(await c.query(`SELECT * FROM ${table} ORDER BY id`)).rows])));
 let before=await snapshot();const reason='Human reviewed all local dependencies; retain source records and relationships';
 const plan=(kind:'company'|'location',retention:string)=>({kind,ids:[kind==='company'?company.id:location.id],patch:{retention},reason});
 for(const kind of ['company','location'] as const){
  await denied(()=>previewLocalRecordChange(agent,plan(kind,'archived')),404,kind+' private rep cannot archive master');
  const initial=await previewLocalRecordChange(manager,plan(kind,'archived'));eq(initial.blocked,0,kind+' manager preview is eligible');
  eq(initial.results[0].dependencyDetails.some(d=>d.kind==='documents'&&d.id===doc.id),true,kind+' impact names retained original document');
  // A new scheduled target after preview invalidates the complete intent.
  await c.query(`UPDATE outbound_messages SET status='queued' WHERE id=$1`,[message.id]);
  await denied(()=>commitLocalRecordChange(admin,{...plan(kind,'archived'),fingerprint:initial.fingerprint,commandId:randomUUID(),confirmed:true}),409,kind+' stale graph changes nothing');
  const blocked=await previewLocalRecordChange(admin,plan(kind,'archived'));eq(blocked.blocked,1,kind+' queued delivery blocks archive');eq(blocked.results[0].dependencyDetails.find(d=>d.kind==='outbound_messages')?.blocking,true,kind+' preview names scheduled message blocker');
  await c.query(`UPDATE outbound_messages SET status='sent' WHERE id=$1`,[message.id]);
  for(const [table,id,field,active,settled] of [['tasks',task.id,'authority_state','open','completed'],['sequence_enrollments',enrollment.id,'status','active','paused'],['workflow_runs',workflow.id,'status','running','completed'],['deal_boarding_outbox',boarding.id,'status','pending','delivered']] as const){
   await c.query(`UPDATE ${table} SET ${field}=$1 WHERE id=$2`,[active,id]);
   eq((await previewLocalRecordChange(admin,plan(kind,'archived'))).blocked,1,kind+' blocks '+table+' pending work');
   await c.query(`UPDATE ${table} SET ${field}=$1 WHERE id=$2`,[settled,id]);
  }
  const preview=await previewLocalRecordChange(admin,plan(kind,'archived'));
  const body={...plan(kind,'archived'),fingerprint:preview.fingerprint,commandId:randomUUID(),confirmed:true};
  const receipt=await commitLocalRecordChange(admin,body);eq(receipt.changed,1,kind+' master archived locally');eq(await commitLocalRecordChange(admin,body),receipt,kind+' lost-response retry preserves receipt');
  eq(await snapshot(),before,kind+' archive changes no master fields, relationships, MIDs, balances, work or messages');
  eq((await readMasterArchive(manager,kind)).items.map(r=>r.id),body.ids,kind+' recoverable archive lists exact master ID');
  await denied(()=>readMasterArchive(other,kind),404,kind+' recovery inventory does not widen private rep rights');
  if(kind==='company'){
   eq((await readCompanyDirectory(agent,'Retained master')).items.length,0,'Archived company absent from active scoped directory');
   eq((await readCompanyDirectory(agent,'Retained master',0,'archived')).items.map(r=>r.id),[company.id],'Archived company stays visible in exact authorized retained scope');
   eq((await searchCompanies(agent,{q:String(company.id)})).items.length,0,'Archived company excluded from new relationship picker');
   eq((await readCompanies(agent,company.id) as any).localState,'archived','Exact authorized company remains readable with archive label');
   await denied(()=>readCompanies(other,company.id),404,'Archive grants no company access to unrelated rep');
   await denied(()=>updateOwnedCompany(agent,company.id,{notes:'Forbidden stale edit'},1),409,'Archived company protects existing versioned edit authority');
  }else{
   eq((await searchCompanyInventory(admin,String(location.id))).length,0,'Archived location excluded from relationship inventory picker');
   eq((await readCompanyIdentity(admin,company.id)).links[0].localState,'archived','Retained relationship shows exact local location archive state');
   await denied(()=>previewLocalRecordChange(admin,{kind:'location',ids:[location.id],patch:{city:'Stale editor'}}),409,'Archived location metadata requires restore');
  }
  const restorePreview=await previewLocalRecordChange(admin,plan(kind,'active'));
  // Another permitted source writer may update retained master/financial facts.
  // Restore must neither overwrite them nor accept a stale impact snapshot.
  if(kind==='company')await c.query(`UPDATE companies SET notes='Intervening retained company note' WHERE id=$1`,[company.id]);
  else await c.query(`UPDATE businesses SET city='Intervening retained city' WHERE id=$1`,[location.id]);
  await c.query(`UPDATE merchant_residuals SET net_revenue=net_revenue::numeric+1 WHERE contact_id=$1`,[person.id]);
  await denied(()=>commitLocalRecordChange(admin,{...plan(kind,'active'),fingerprint:restorePreview.fingerprint,commandId:randomUUID(),confirmed:true}),409,kind+' restore rechecks intervening master and financial facts');
  before=await snapshot();const freshRestore=await previewLocalRecordChange(admin,plan(kind,'active'));

  const restoreBody={...plan(kind,'active'),fingerprint:freshRestore.fingerprint,commandId:randomUUID(),confirmed:true};
  const restored=await commitLocalRecordChange(admin,restoreBody);eq(await commitLocalRecordChange(admin,restoreBody),restored,kind+' restore retry preserves receipt');
  eq(await snapshot(),before,kind+' restore preserves exact original rows and never resumes work');
  eq((await readMasterArchive(admin,kind)).items.length,0,kind+' restored master leaves archive');
 }
 eq(external,0,'No provider calls');console.log(`PASS ${checks} targeted master-retention checks`);
}finally{await c.end();await pool.end()}
