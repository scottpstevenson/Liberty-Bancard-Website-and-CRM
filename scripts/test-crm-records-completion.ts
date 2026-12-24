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
 const residualReport=await one(`INSERT INTO residual_reports(month,total_revenue,net_revenue) VALUES('2026-11','180.50','75.25') RETURNING id`);
 await c.query(`INSERT INTO merchant_residuals(report_id,contact_id,merchant_mid,month,revenue,net_revenue) VALUES($1,$2,'fixture-mid-one','2026-11','120.50','50.25'),($1,$2,'fixture-mid-two','2026-11','60.00','25.00')`,[residualReport.id,people[0].id]);
 const financialBefore={reports:(await c.query('SELECT * FROM residual_reports ORDER BY id')).rows,balances:(await c.query('SELECT * FROM merchant_residuals ORDER BY id')).rows};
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
 eq(Number((await one('SELECT count(*) FROM crm_records_commands WHERE actor_id=$1 AND command_id=$2',[actor.id,body.commandId])).count),0,'AC11 interrupted migration leaves no successful command receipt');
 eq((await previewCompanyMigration(actor,plan)).fingerprint,dry.fingerprint,'AC11 interrupted migration keeps the original dry run valid');
 await c.query('DROP TRIGGER fixture_interrupt ON crm_business_company_links');
 const applied=await applyCompanyMigration(actor,body);eq(applied.changed,2,'AC11 atomic migration creates both reviewed links');
 eq(await applyCompanyMigration(actor,body),applied,'AC11 response-loss retry returns original receipt');
 eq(Number((await one('SELECT count(*) FROM crm_business_company_links WHERE archived_at IS NULL')).count),2,'AC11 retry preserves stable active link count');
 eq({reports:(await c.query('SELECT * FROM residual_reports ORDER BY id')).rows,balances:(await c.query('SELECT * FROM merchant_residuals ORDER BY id')).rows},financialBefore,'AC11 migration preserves exact report/merchant financial row IDs and balances');
 await c.query(`UPDATE merchant_residuals SET net_revenue='58.75' WHERE merchant_mid='fixture-mid-one'`);
 const interveningBalances=(await c.query('SELECT * FROM merchant_residuals ORDER BY id')).rows;
 await c.query(`UPDATE companies SET notes='intervening company edit' WHERE id=$1`,[co1.id]);
 await c.query(`UPDATE businesses SET city='Intervening city' WHERE id=$1`,[b1.id]);
 const roll={migrationCommandId:body.commandId,reason:'Rollback only fixture migration links after later edits',commandId:randomUUID(),confirmed:true};
 const rolled=await rollbackCompanyMigration(actor,roll);eq(rolled.changed,2,'AC11 exact rollback archives batch links');
 eq(await rollbackCompanyMigration(actor,roll),rolled,'AC11 rollback retry is replay safe');
 eq((await one('SELECT notes FROM companies WHERE id=$1',[co1.id])).notes,'intervening company edit','AC11 rollback preserves newer company edits');
 eq((await one('SELECT city FROM businesses WHERE id=$1',[b1.id])).city,'Intervening city','AC11 rollback preserves newer business edits');
 eq((await c.query('SELECT * FROM contacts ORDER BY id')).rows,before.people,'AC11 no shared-email contact merge or rewrite');
 eq((await c.query('SELECT * FROM merchant_mids ORDER BY id')).rows,before.mids,'AC11 preserves exact multiple MID identities, limits and timestamps');
 eq((await c.query('SELECT * FROM merchant_residuals ORDER BY id')).rows,interveningBalances,'AC11 rollback preserves newer merchant financial edits and IDs');
 eq((await c.query('SELECT * FROM residual_reports ORDER BY id')).rows,financialBefore.reports,'AC11 rollback preserves exact report totals, IDs and timestamps');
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
 const {previewLocalRecordChange,commitLocalRecordChange}=await import('../server/services/records-local-change');
 const metadata={kind:'contact' as const,ids:[expected.person],patch:{notes:'Reviewed local notes'}};
 const metaPreview=await previewLocalRecordChange(actor,metadata);eq(metaPreview.eligible,1,'LB39 exact contact metadata selection eligible');
 const metaCommand={...metadata,fingerprint:metaPreview.fingerprint,commandId:randomUUID(),confirmed:true};
 const metaChanged=await commitLocalRecordChange(actor,metaCommand);eq(metaChanged.changed,1,'LB39 metadata batch commits with named field preview');
 eq(await commitLocalRecordChange(actor,metaCommand),metaChanged,'LB39 metadata response-loss retry returns exact receipt');
 const stale=await previewLocalRecordChange(actor,{...metadata,patch:{notes:'Stale note'}});
 await c.query(`UPDATE contacts SET company_name='Intervening display change' WHERE id=$1`,[expected.person]);
 await conflict(()=>commitLocalRecordChange(actor,{...metadata,patch:{notes:'Stale note'},fingerprint:stale.fingerprint,commandId:randomUUID(),confirmed:true}),'LB41 stale metadata preview refuses overwrite');
 const mixed={...metadata,ids:[expected.person,populations[1].person]};const blocked=await previewLocalRecordChange(actor,mixed);eq(blocked.blocked,1,'LB39 excluded-class row has individual block reason');
 await conflict(()=>commitLocalRecordChange(actor,{...mixed,fingerprint:blocked.fingerprint,commandId:randomUUID(),confirmed:true}),'LB39 mixed eligible and blocked selection changes nothing');
 eq((await one('SELECT notes FROM contacts WHERE id=$1',[expected.person])).notes,'Reviewed local notes','LB39 rejected atomic batch preserves earlier notes');
 await assert.rejects(()=>previewLocalRecordChange(agent,{kind:'location',ids:[b1.id],patch:{city:'Forbidden'}}),(e:any)=>e.status===404);checks++;
 for(const [kind,id,patch] of [['deal',expected.deal,{name:'Fixture named opportunity'}],['location',b1.id,{city:'Reviewed local city'}]] as const){
  if(kind==='location')await c.query(`UPDATE businesses SET record_class='production' WHERE id=$1`,[id]);
  const plan={kind,ids:[id],patch};const view=await previewLocalRecordChange(actor,plan);
  eq((await commitLocalRecordChange(actor,{...plan,fingerprint:view.fingerprint,commandId:randomUUID(),confirmed:true})).changed,1,'LB38 '+kind+' authorized local editor commits');
 }
 const task=await one(`INSERT INTO tasks(title,contact_id) VALUES('Fixture original task',$1) RETURNING id`,[expected.person]);
 const ticket=await one(`INSERT INTO tickets(subject,description,contact_id) VALUES('Fixture ticket','Fixture ticket body',$1) RETURNING id`,[expected.person]);
 for(const [kind,id,patch] of [['task',task.id,{title:'Fixture edited task'}],['ticket',ticket.id,{priority:'High'}]] as const){
  const plan={kind,ids:[id],patch};const view=await previewLocalRecordChange(actor,plan);
  eq((await commitLocalRecordChange(actor,{...plan,fingerprint:view.fingerprint,commandId:randomUUID(),confirmed:true})).changed,1,'LB41 '+kind+' editor uses existing fenced work authority');
 }
 const {putProtectedObject,getProtectedObject}=await import('../server/services/protected-object');
 const bytes=Buffer.from('%PDF-1.4 fixture retained statement bytes');const object=await putProtectedObject({bytes,mimeType:'application/pdf',fileName:'fixture-statement.pdf',tenantScope:'contact:'+expected.person});
 const retained=await one(`INSERT INTO documents(contact_id,deal_id,type,file_name,file_size,storage_key,status) VALUES($1,$2,'statement','fixture-statement.pdf',$3,$4,'approved') RETURNING *`,[expected.person,expected.deal,bytes.length,object.objectRef]);
 const {retainedStatement}=await import('../server/services/task-evidence');
 const docShape={type:retained.type,category:retained.category,status:retained.status,contactId:retained.contact_id,storageKey:retained.storage_key,fileSize:retained.file_size};
 eq(await retainedStatement(docShape,true),true,'LB18 retained synthetic statement bytes verified');
 const {createStatementReview,updateStatementReview}=await import('../server/storage/inbox');
 const reviewInput={documentId:retained.id,contactId:expected.person,dealId:expected.deal,createCommandKey:'fixture-retained-document:'+retained.id,status:'received'};
 const review=await createStatementReview(reviewInput);eq((await createStatementReview(reviewInput)).id,review.id,'LB18 response-loss review create returns exact existing review');
 for(const status of ['archived','pending']){
  const plan={kind:'document' as const,ids:[retained.id],patch:{status}};const view=await previewLocalRecordChange(actor,plan);
  eq(view.results[0].dependencies.statement_reviews,1,'LB41 document preview names retained analyst dependency');
  await commitLocalRecordChange(actor,{...plan,fingerprint:view.fingerprint,commandId:randomUUID(),confirmed:true});
  eq((await getProtectedObject(object.objectRef,{tenantScope:'contact:'+expected.person,environmentScope:'test'})).equals(bytes),true,'LB38 '+status+' document preserves exact original bytes');
  eq((await one('SELECT document_id FROM statement_reviews WHERE id=$1',[review.id])).document_id,retained.id,'LB41 archive and restore retain exact analyst review link');
 }
 const campaign=await one(`INSERT INTO campaigns(name,status,created_by,approved_revision) VALUES('Fixture unsent draft','draft',$1,1) RETURNING id`,[u.id]);
 const sequence=await one(`INSERT INTO follow_up_sequences(name,status,created_by) VALUES('Fixture paused draft','paused',$1) RETURNING id`,[u.id]);
 for(const [kind,id,patch] of [['campaign',campaign.id,{status:'archived'}],['campaign',campaign.id,{status:'draft'}],['sequence',sequence.id,{retention:'retired'}],['sequence',sequence.id,{retention:'paused'}]] as const){
  const plan={kind,ids:[id],patch};const view=await previewLocalRecordChange(actor,plan);eq(view.blocked,0,'LB38 '+kind+' retention preview eligible');
  const cmd={...plan,fingerprint:view.fingerprint,commandId:randomUUID(),confirmed:true};const result=await commitLocalRecordChange(actor,cmd);
  eq(result.changed,1,'LB38 '+kind+' local retention committed');eq(await commitLocalRecordChange(actor,cmd),result,'LB39 '+kind+' retention response-loss retry safe');
 }
 eq((await one('SELECT status,approved_revision FROM campaigns WHERE id=$1',[campaign.id])),{status:'draft',approved_revision:null},'LB41 campaign restore never restores launch approval or activation');
 const restoredSequence=await one('SELECT status,retired_at FROM follow_up_sequences WHERE id=$1',[sequence.id]);eq(restoredSequence,{status:'paused',retired_at:null},'LB41 sequence restore never activates delivery');
 await c.query(`INSERT INTO outbound_messages(campaign_id,status) VALUES($1,'queued')`,[campaign.id]);
 const queuedPlan={kind:'campaign' as const,ids:[campaign.id],patch:{status:'archived'}};eq((await previewLocalRecordChange(actor,queuedPlan)).blocked,1,'LB41 campaign with scheduled work requires dedicated review');
 await c.query(`INSERT INTO users(id,email,role) VALUES('completion-manager','completion-manager@example.test','manager')`);const managerRow=await one(`SELECT * FROM users WHERE id='completion-manager'`);const manager={id:managerRow.id,authEpoch:managerRow.auth_epoch,accountVersion:managerRow.account_version};
 const foreign=await previewLocalRecordChange(manager,{kind:'campaign',ids:[campaign.id],patch:{name:'Forbidden'}});eq(foreign.results[0].label,'Unavailable record','LB38 unauthorized manager cannot preview another creator draft');
 const {readTaskRelationships,readTaskSourceReviewQueue}=await import('../server/services/records-task-context');
 const {readTaskEvidence}=await import('../server/services/task-evidence');
 const {taskRequestHref,taskEvidenceActions}=await import('../shared/task-evidence');
 const {statementReviewProgress}=await import('../shared/statement-review-progress');
 await c.query(`INSERT INTO contact_companies(contact_id,company_id,role,is_primary) VALUES($1,$2,'Owner',true)`,[expected.person,co1.id]);
 eq((await readTaskRelationships(actor,task.id)).companies.map(x=>x.id),[co1.id],'LB03 task company links use recorded membership IDs');
 await assert.rejects(()=>readTaskRelationships(agent,task.id),(e:any)=>e.status===404);checks++;
 const sourceTask=await one(`INSERT INTO tasks(title,source,contact_id) VALUES('Fixture statement task','inbound_request',$1) RETURNING id`,[expected.person]);
 const missingTask=await one(`INSERT INTO tasks(title,source,contact_id) VALUES('Fixture missing link task','inbound_request',$1) RETURNING id`,[expected.person]);
 eq((await readTaskSourceReviewQueue(actor)).items.map(x=>x.id),[sourceTask.id,missingTask.id],'LB03 unknown sources enter explicit manual queue');
 const receiptId=randomUUID();
 await c.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id,deal_id) VALUES($1::uuid,$1::text,$1::text,'fixture','website_form','statement_upload','sales_request','fixture','system','fixture','fixture',$2,$3)`,[receiptId,expected.person,expected.deal]);
 await c.query(`INSERT INTO inbound_request_work_links(request_id,work_type,task_id,command_key) VALUES($1,'task',$2,$3)`,[receiptId,sourceTask.id,randomUUID()]);
 await c.query(`INSERT INTO intake_operations(source_kind,source_id,request_id,task_id,ready) VALUES('forms',$1::text,$1::uuid,$2,true)`,[receiptId,sourceTask.id]);
 await c.query(`INSERT INTO statement_upload_commands(request_id,request_fingerprint,operation_scope,owner_scope,document_id,status) VALUES($1,'fixture','statement_upload','fixture',$2,'succeeded')`,[receiptId,retained.id]);
 const evidence=await readTaskEvidence({taskId:sourceTask.id,taskContactId:expected.person,role:'admin'});
 eq(evidence.file?.documentId,retained.id,'LB18 task evidence resolves exact retained upload document');
 eq(statementReviewProgress(evidence.file).key,'received','LB18 received statement does not claim analysis or proposal readiness');
 eq((await readTaskSourceReviewQueue(actor)).items.map(x=>x.id),[missingTask.id],'LB03 exact recorded source leaves manual queue');
 const ambiguousTask=await one(`INSERT INTO tasks(title,source,contact_id) VALUES('Fixture competing link task','inbound_request',$1) RETURNING id`,[expected.person]);
 for(const ambiguousId of [randomUUID(),randomUUID()]){
  await c.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id) VALUES($1::uuid,$1::text,$1::text,'fixture','website_form','general_inquiry','sales_request','fixture','system','fixture','fixture',$2)`,[ambiguousId,expected.person]);
  await c.query(`INSERT INTO inbound_request_work_links(request_id,work_type,task_id,command_key) VALUES($1,'task',$2,$3)`,[ambiguousId,ambiguousTask.id,randomUUID()]);
 }
 eq((await readTaskSourceReviewQueue(actor)).items.find(x=>x.id===ambiguousTask.id)?.state,'ambiguous','LB03 competing request IDs enter manual review without guessed destination');
 const href=taskRequestHref(evidence.request!);eq(new URL(href,'https://fixture.test').searchParams.get('reviewId'),receiptId,'LB03 task source href keeps full exact intake ID');
 const returnHref=taskEvidenceActions(evidence,'/dashboard/tasks-appointments?filterDue=overdue&taskId='+sourceTask.id)[0].href;
 eq(new URL(returnHref,'https://fixture.test').searchParams.get('from'),'/dashboard/tasks-appointments?filterDue=overdue&taskId='+sourceTask.id,'LB03 source return preserves Work selection and filters');
 // Exercise the mounted routes over loopback with synthetic, fixture-only auth.
 // This does not assert production login/session-cookie behavior.
 const express=(await import('express')).default;const {request:httpRequest}=await import('node:http');
 const app=express();app.use(express.json());app.use((req:any,_res,next)=>{req.user={...u,authEpoch:u.auth_epoch,accountVersion:u.account_version};req.isAuthenticated=()=>true;next()});
 (await import('../server/routes/documents')).registerDocumentsRoutes(app);
 (await import('../server/routes/statement-review')).registerStatementReviewRoutes(app);
 (await import('../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.on('listening',resolve));
 const port=(server.address() as any).port;
 const request=(method:string,path:string,body?:unknown)=>new Promise<{status:number;body:any}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=httpRequest({hostname:'127.0.0.1',port,path,method,headers:payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{}},res=>{let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode!,body:JSON.parse(text)}))});req.on('error',reject);req.end(payload)});
 try{
  const docs=await request('GET','/api/documents');eq(docs.status,200,'LB01 mounted default document index responds');
  eq(docs.body.some((d:any)=>d.id===populations[1].doc),false,'LB01 reproduced test-class leak absent through actual route');
  eq((await request('DELETE','/api/merchant-documents/'+retained.id)).status,409,'LB38 mounted permanent document delete is blocked');
  eq((await request('POST','/api/documents/bulk-delete',{ids:[retained.id]})).status,409,'LB38 mounted bulk permanent delete is blocked');
  eq((await request('GET','/api/merchant-documents?recordScope=all')).body.some((d:any)=>d.id===populations[1].doc),true,'LB01 actual history route retains excluded fixture identities');
  eq((await request('GET','/api/documents?recordScope=unexpected')).status,400,'LB01 unknown record scope fails explicitly');
  const identityBody={expectedActorId:actor.id,expectedAccountVersion:actor.accountVersion};
  const routePlan={kind:'contact',ids:[expected.person],patch:{notes:'Fixture through actual preview route'},...identityBody};
  const routePreview=await request('POST','/api/records/local-changes/preview',routePlan);eq(routePreview.status,200,'LB39 mounted field preview route is connected');
  const routeCommit={...routePlan,fingerprint:routePreview.body.fingerprint,commandId:randomUUID(),confirmed:true};
  eq((await request('POST','/api/records/local-changes/confirm',routeCommit)).body.changed,1,'LB41 actual route commits reviewed exact field set');
  eq((await request('POST','/api/records/local-changes/preview',{...routePlan,expectedActorId:'completion-agent'})).status,409,'LB41 actual route rejects retained intent from a different actor');
  eq((await request('GET','/api/records/tasks/'+sourceTask.id+'/relationships')).status,200,'LB03 source company projection route is connected');
  eq((await request('GET','/api/records/task-source-review')).body.items.some((t:any)=>t.id===ambiguousTask.id),true,'LB03 actual manual queue route exposes ambiguous relationship');
  const accountBody={sourceKind:'forms',sourceId:receiptId,expectedVersion:0,commandId:randomUUID(),nextAction:'Reviewed request complete; retain original source',ownerId:u.id,escalationOwnerId:u.id,responseDueAt:new Date(Date.now()+86400000).toISOString(),waitingReason:null,paused:false,responded:false,closed:true};
  const requestBefore=await one('SELECT * FROM inbound_requests WHERE id=$1',[receiptId]);
  const close=await request('POST','/api/records/intake/accountability',accountBody);eq(close.status,200,'LB38 actual request close uses accountability authority');
  eq((await one('SELECT * FROM inbound_requests WHERE id=$1',[receiptId])),requestBefore,'LB38 request close preserves immutable submitted source');
  eq((await request('POST','/api/records/intake/accountability',accountBody)).body.version,close.body.version,'LB39 request close retry preserves original receipt');
  const retry=await request('POST','/api/statement-reviews',reviewInput);eq(retry.status,201,'LB18 actual retained-file review create route accepts replay');eq(retry.body.id,review.id,'LB18 actual route retry opens same analyst review');
  const started=await request('PATCH','/api/statement-reviews/'+review.id,{status:'in_review',version:review.version});eq(started.status,200,'LB18 actual analyst route starts human review');
  const inReview=await readTaskEvidence({taskId:sourceTask.id,taskContactId:expected.person,role:'admin'});eq(statementReviewProgress(inReview.file).key,'in_review','LB18 intake projection follows actual analyst status');
  eq(inReview.file?.review.analystName,u.email,'LB18 analyst owner is visible from saved review');
  const staleReview=await request('PATCH','/api/statement-reviews/'+review.id,{status:'ai_analyzed',version:review.version});eq(staleReview.status,409,'LB18 lost/stale status update cannot overwrite later review');
  // Durable analysis is synthetic fixture evidence; no AI/provider is invoked.
  const analyzedEvidence=await updateStatementReview(review.id,{aiSummary:{processor:'Fixture Processor',documentId:retained.id}},started.body.version);assert.ok(analyzedEvidence);checks++;
  const analyzed=await request('PATCH','/api/statement-reviews/'+review.id,{status:'ai_analyzed',version:analyzedEvidence!.version});eq(analyzed.status,200,'LB18 actual analyst route records analyzed fixture evidence');
  const reviewed=await request('PATCH','/api/statement-reviews/'+review.id,{status:'reviewed',analystNotes:'Human reviewed retained fixture statement',savingsEstimateOverride:'1200.00',version:analyzed.body.version});eq(reviewed.status,200,'LB18 actual analyst route records reviewed savings with server-derived provenance');
  const completed=await request('PATCH','/api/statement-reviews/'+review.id,{status:'complete',version:reviewed.body.version});eq(completed.status,200,'LB18 actual draft-only workflow completes without delivery');
  const saved=completed.body;
  const ready=await readTaskEvidence({taskId:sourceTask.id,taskContactId:expected.person,role:'admin'});eq(statementReviewProgress(ready.file).key,'proposal_ready','LB18 proposal-ready derives from reviewed savings evidence and exact document');
  await updateStatementReview(review.id,{savingsEvidence:{documentId:retained.id+1,amount:'1200.00',currency:'USD',period:'annual',overriddenBy:u.id}},saved.version);
  eq(statementReviewProgress((await readTaskEvidence({taskId:sourceTask.id,taskContactId:expected.person,role:'admin'})).file).key,'reviewed','LB18 mismatched-document savings cannot mark proposal-ready');
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
 eq(externalCalls,0,'No provider calls');console.log(`PASS ${checks} completion checks`);
}finally{await c.end();await pool.end()}
