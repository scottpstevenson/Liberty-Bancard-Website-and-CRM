import {launchSfp2060DisposableRedis} from "./sfp2060-disposable-redis";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {readFile} from "node:fs/promises";
import pg from "pg";
import {launchLocalPostgres16,buildLocalRehearsalEnvironment} from "./local-rehearsal-core";
if(!process.argv.includes("--child")){
 const cluster=await launchLocalPostgres16();let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
 try{
  const client=new pg.Client({host:cluster.socket.realpath,port:cluster.port,database:"postgres"});await client.connect();
  const name="test_operations_"+randomUUID().replaceAll("-","");await client.query(`CREATE DATABASE "${name}"`);await client.end();
  const url=`postgresql:///${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
  const env={...buildLocalRehearsalEnvironment(),DATABASE_URL:url,TEST_DATABASE_URL:url,EMAIL_TRANSPORT_FAILFAST:"true",SMS_TRANSPORT_FAILFAST:"true",BACKGROUND_JOB_PROFILE:"off",SESSION_SECRET:randomUUID(),APP_URL:"http://127.0.0.1:1"};
  if(process.argv.includes("--invitations")){redis=await launchSfp2060DisposableRedis(env);Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix})}
  const code=await new Promise<number>((resolve,reject)=>{const child=spawn(process.execPath,["node_modules/tsx/dist/cli.mjs",import.meta.filename,"--child",...(process.argv.includes("--invitations")?["--invitations"]:[])],{env,stdio:"inherit"});child.on("error",reject);child.on("exit",code=>resolve(code??1))});
  if(code)process.exitCode=code;
 }finally{await redis?.stop();await cluster.stop()}
}else{
 const {getTableConfig,PgDialect}=await import("drizzle-orm/pg-core");
 const {SQL}=await import("drizzle-orm");
 const schema=await import("../shared/schema");
 const {db,pool}=await import("../server/db");
 const tables=["inboundRequests","workflows","workflowRuns","followupEffectReceipts","sessions","systemSettings","notifications","users","userSessions","authActions","contacts","midDailyStats","deals","tasks","tickets","companies","inboxItems","agents","taskAuthorityEvents","ticketAuthorityEvents","ticketComments","auditLogs","contactLifecycleReceipts","documents","sequenceEnrollments","merchantProfiles","merchantApplications","merchantMids","agentMerchants","agentPayouts","merchantResiduals","residualImportRows","partnerOrganizations","partners","partnerApplications","partnerOrgUsers","contactCompanies"] as const;
 const dialect=new PgDialect();
 try{
  // Real production column types/defaults, without unrelated baseline indexes/FKs.
  // New operations migrations below run unchanged with all their constraints.
  for(const name of tables){
   const c=getTableConfig(schema[name] as any);
   const fields=c.columns.map(col=>{
    let def="";
    if(col.default!==undefined){const d=col.default;def=" DEFAULT "+(d instanceof SQL?dialect.sqlToQuery(d).sql:typeof d==="string"?"'"+d.replaceAll("'","''")+"'":typeof d==="object"?"'"+JSON.stringify(d)+"'":String(d));}
    return `"${col.name}" ${col.getSQLType()}${col.primary?" PRIMARY KEY":""}${col.notNull?" NOT NULL":""}${def}`;
   });
   for(const pk of c.primaryKeys)fields.push(`PRIMARY KEY (${pk.columns.map(col=>'"'+col.name+'"').join(',')})`);
   await pool.query(`CREATE TABLE "${c.name}" (${fields.join(',')})`);
  }
  await pool.query(`CREATE UNIQUE INDEX settings_key_fixture ON system_settings(key); CREATE TABLE commercial_purpose_policies(purpose text,policy_version integer,required_edges jsonb,mode text); CREATE UNIQUE INDEX task_command_fixture ON task_authority_events(task_id,event_key); CREATE UNIQUE INDEX ticket_command_fixture ON ticket_authority_events(ticket_id,event_key);
   CREATE TABLE crm_deal_changes(actor_id varchar,command_id uuid,operation text,selection jsonb,PRIMARY KEY(actor_id,command_id));
   CREATE TABLE staff_test_records(source_kind text,source_id text);`);
  await pool.query(await readFile(new URL("../migrations/0411_record_collaboration.sql",import.meta.url),"utf8"));
  for(const file of ["0430_operations_service.sql","0431_department_movement.sql","0432_finance_review.sql","0433_operations_admin.sql","0434_operations_recovery.sql","0435_partner_workspace.sql","0436_recovery_restore_state.sql","0437_service_reply_documents.sql","0438_partner_summary_visibility.sql","0439_report_summary_runs.sql"]){await pool.query(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));}
  if(process.argv.includes("--invitations")){
   const code=await new Promise<number>((resolve,reject)=>{const child=spawn(process.execPath,["node_modules/tsx/dist/cli.mjs","scripts/test-crm-invitation-acceptance.ts"],{env:process.env,stdio:"inherit"});child.on("error",reject);child.on("exit",code=>resolve(code??1))});
   assert.equal(code,0,"DOC-12 actual auth fixture");
  }else{
  await pool.query(`INSERT INTO users(id,email,role,first_name,last_name,password_hash) VALUES
   ('admin','admin@example.test','admin','Admin','Fixture','not-a-login'),('backup','backup@example.test','admin','Backup','Fixture','not-a-login'),
   ('manager','manager@example.test','manager','Manager','Fixture',null),('a','a@example.test','agent','A','Fixture',null),('b','b@example.test','agent','B','Fixture',null),('m1','m1@example.test','merchant','M1','Fixture',null),('m2','m2@example.test','merchant','M2','Fixture',null)`);
  const admin={id:"admin",authEpoch:0,accountVersion:1},a={id:"a",authEpoch:0,accountVersion:1},b={id:"b",authEpoch:0,accountVersion:1};
  const c1=Number((await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('One','Fixture','one@example.test','2025550101','a@example.test','production') RETURNING id`)).rows[0].id);
  const c2=Number((await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Two','Fixture','two@example.test','2025550102','b@example.test','production') RETURNING id`)).rows[0].id);
  const d1=Number((await pool.query(`INSERT INTO deals(contact_id,owner,record_class) VALUES($1,'a@example.test','production') RETURNING id`,[c1])).rows[0].id);
  const d2=Number((await pool.query(`INSERT INTO deals(contact_id,owner,record_class) VALUES($1,'b@example.test','production') RETURNING id`,[c2])).rows[0].id);
  await pool.query(`INSERT INTO merchant_mids(contact_id,deal_id,mid) VALUES($1,$2,'MID1')`,[c1,d1]);
  const {reviewFinanceBatch,readFinanceReview}=await import("../server/services/finance-review");
  const batch={id:randomUUID(),source:"processor fixture",period:"2026-12",currency:"USD",lines:[{sourceKey:"line1",revision:1,mid:"MID1",amountCents:"101"},{sourceKey:"unknown",revision:1,mid:"UNKNOWN",amountCents:"99"}]};
  const first=await reviewFinanceBatch(admin,batch);assert.equal(first.results.length,2);
  await reviewFinanceBatch(admin,{...batch,id:randomUUID()});
  let f=await readFinanceReview(admin,"2026-12");assert.equal(f.rows.length,2);assert.deepEqual(f.reconciled,[{currency:"USD",amountCents:"101"}]);assert.deepEqual(f.quarantined,[{currency:"USD",amountCents:"99"}]);
  await assert.rejects(()=>reviewFinanceBatch(a,batch),/access changed/);
  const original=Number(first.results[0].id);
  await reviewFinanceBatch(admin,{...batch,id:randomUUID(),lines:[{sourceKey:"line1",revision:2,mid:"MID1",amountCents:"-23",replacesId:original}]});
  f=await readFinanceReview(admin,"2026-12");assert.deepEqual(f.reconciled,[{currency:"USD",amountCents:"-23"}]);assert.equal(f.rows.length,3);assert.equal(f.rows.filter(r=>r.superseded).length,1);
  await assert.rejects(()=>reviewFinanceBatch(admin,{...batch,id:randomUUID(),lines:[{...batch.lines[0],amountCents:"500"}]}),/different values/);
  console.log("PASS AC15 exact cents, repeated source revision, correction lineage, unknown MID, finance role denial");
  const {readDepartmentReport}=await import("../server/services/department-report");
  const start=new Date(Date.now()-10).toISOString();
  await pool.query(`UPDATE deals SET stage='Closed Won' WHERE id=$1`,[d1]);await pool.query(`UPDATE deals SET stage='New Lead' WHERE id=$1`,[d1]);await pool.query(`UPDATE deals SET owner='b@example.test' WHERE id=$1`,[d1]);
  const coverage=(await pool.query(`SELECT started_at FROM crm_movement_coverage`)).rows[0].started_at.toISOString();
  const query={from:coverage,to:new Date(Date.now()+1000).toISOString(),timezone:"America/New_York" as const,stage:"",pipeline:"",owner:""};
  const report=await readDepartmentReport(admin,query);assert.equal(report.closing,2);assert.equal(report.reconciles,true);
  const scoped=await readDepartmentReport(a,query);assert.deepEqual(scoped.closingIds,[]);
  const other=await readDepartmentReport(b,query);assert.deepEqual(other.closingIds,[d1,d2]);assert.equal(other.reconciles,true);
  await assert.rejects(()=>readDepartmentReport(admin,{...query,from:"2020-01-01T00:00:00Z"}),/History before/);
  console.log("PASS AC14 recorded history, reopen, owner change, exact authorized IDs, pre-coverage denial");
  await pool.query(`UPDATE deals SET owner='a@example.test' WHERE id=$1`,[d1]);
  const {freezeRecoverySelection,commitRecoverySelection}=await import("../server/services/operations-recovery");
  const selection=await freezeRecoverySelection(admin,{kind:"contact",operation:"trash",ids:[c1],filterSnapshot:{q:"One"}});
  await pool.query(`INSERT INTO sequence_enrollments(contact_id,status) VALUES($1,'active')`,[c1]);
  await assert.rejects(()=>commitRecoverySelection(admin,{selectionId:selection.id,fingerprint:selection.fingerprint,commandId:randomUUID(),confirmed:true}),/dependency changed/);
  const fresh=await freezeRecoverySelection(admin,{kind:"contact",operation:"trash",ids:[c1],filterSnapshot:{q:"One"}});
  const cmd={selectionId:fresh.id,fingerprint:fresh.fingerprint,commandId:randomUUID(),confirmed:true};
  const done=await commitRecoverySelection(admin,cmd);assert.equal(done.changed,1);assert.equal((await commitRecoverySelection(admin,cmd)).replayed,true);
  assert.equal((await pool.query(`SELECT state FROM crm_recovery_state WHERE record_id=$1`,[c1])).rows[0].state,"trash");
  assert.equal((await pool.query(`SELECT status FROM sequence_enrollments WHERE contact_id=$1`,[c1])).rows[0].status,"paused");
  const restore=await freezeRecoverySelection(admin,{kind:"contact",operation:"restore",ids:[c1],filterSnapshot:{}});
  await commitRecoverySelection(admin,{selectionId:restore.id,fingerprint:restore.fingerprint,commandId:randomUUID(),confirmed:true});
  assert.equal((await pool.query(`SELECT status FROM sequence_enrollments WHERE contact_id=$1`,[c1])).rows[0].status,"paused");
  await assert.rejects(()=>freezeRecoverySelection(a,{kind:"deal",operation:"trash",ids:[d2],filterSnapshot:{}}),/access changed/);
  const duplicateArchived=Number((await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class,archived_at) VALUES('Duplicate','Fixture','one@example.test','2025550199','a@example.test','production',now()) RETURNING id`)).rows[0].id);
  const duplicatePreview=await freezeRecoverySelection(admin,{kind:"contact",operation:"restore",ids:[duplicateArchived],filterSnapshot:{}});assert.equal(duplicatePreview.blocked,1);assert.match(duplicatePreview.results[0].reason??"",/active contact uses this email/);
  const dealPreview=await freezeRecoverySelection(admin,{kind:"deal",operation:"archive",ids:[d2],filterSnapshot:{}});
  await pool.query(`INSERT INTO sequence_enrollments(deal_id,status) VALUES($1,'active')`,[d2]);
  await assert.rejects(()=>commitRecoverySelection(admin,{selectionId:dealPreview.id,fingerprint:dealPreview.fingerprint,commandId:randomUUID(),confirmed:true}),/dependency changed/);
  const dealFresh=await freezeRecoverySelection(admin,{kind:"deal",operation:"trash",ids:[d2],filterSnapshot:{}});
  await commitRecoverySelection(admin,{selectionId:dealFresh.id,fingerprint:dealFresh.fingerprint,commandId:randomUUID(),confirmed:true});
  assert.equal((await pool.query(`SELECT status FROM sequence_enrollments WHERE deal_id=$1`,[d2])).rows[0].status,"paused");
  await pool.query(`UPDATE deals SET archived_at=null WHERE id=$1`,[d2]);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_recovery_state WHERE kind='deal' AND record_id=$1`,[d2])).rows[0].n,0);
  console.log("PASS recovery duplicate preview/confirmation parity, deal enrollment conflict and pause, legacy restore marker cleanup");
  await assert.rejects(()=>freezeRecoverySelection(admin,{kind:"contact",operation:"archive",ids:[],allMatching:true,filterSnapshot:{pipeline:"sales"}}),/All matching supports/);
  const all=await freezeRecoverySelection(admin,{kind:"contact",operation:"archive",ids:[],allMatching:true,filterSnapshot:{owner:"a@example.test"}});assert.equal(all.matched,1);assert.equal(all.results[0].id,c1);
  console.log("PASS AC04/10/41 stale dependency rejection, distinct Trash, replay, restore retains history, no enrollment resume");
  const {default:express}=await import("express");
  const {registerCrmOperationsExtension}=await import("../server/routes/crm-operations-extension");
  const {registerCollaboration}=await import("../server/routes/collaboration");
  const {registerDocumentsRoutes}=await import("../server/routes/documents");
  const {registerTicketsTasksRoutes}=await import("../server/routes/tickets-tasks");
  const app=express();app.use(express.json());
  // Only authentication identity is supplied by this fixture. All production
  // role middleware, live DB principal checks, handlers and commands run unchanged.
  app.use(async(req,res,next)=>{
   const key=String(req.headers["x-fixture-user"]??"");
   const user=(await pool.query(`SELECT id,email,role,auth_epoch AS "authEpoch",account_version AS "accountVersion",account_state AS "accountState" FROM users WHERE id=$1`,[key])).rows[0];
   req.user=user;(req as any).isAuthenticated=()=>!!user;(req as any).session={
    partnerOrgUserId:req.headers["x-fixture-partner-user"]?Number(req.headers["x-fixture-partner-user"]):undefined,
    partnerOrgId:req.headers["x-fixture-partner-org"]?Number(req.headers["x-fixture-partner-org"]):undefined,
    partnerOrgSessionVersion:1};next();
  });
  registerCrmOperationsExtension(app);(await import("../server/routes/analytics")).registerAnalyticsRoutes(app);registerCollaboration(app);registerTicketsTasksRoutes(app);registerDocumentsRoutes(app);(await import("../server/routes/deals")).registerDealsRoutes(app);
  const listener=app.listen(0,"127.0.0.1");await new Promise<void>(resolve=>listener.once("listening",resolve));
  const base=`http://127.0.0.1:${(listener.address() as any).port}`;
  const originalFetch=globalThis.fetch;let providerCalls=0;
  globalThis.fetch=(async(input:any,init:any)=>{if(!String(input).startsWith(base+"/")){providerCalls++;throw new Error("PROVIDER_DENIED");}return originalFetch(input,init)}) as typeof fetch;
  async function request(user:string,method:string,path:string,body?:unknown,headers:Record<string,string>={}){const res=await fetch(base+path,{method,headers:{"Content-Type":"application/json","X-Fixture-User":user,"X-Operations-Actor":user,"X-Operations-Version":"1",...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,body:await res.json()};}
  try{
   for(const [sourceKey,source,touchedAt]of [["touch-1","search","2026-12-01T00:00:00Z"],["touch-2","referral","2026-12-02T00:00:00Z"]])assert.equal((await request("admin","POST","/api/attribution/touches",{dealId:d1,sourceKey,source,campaign:"fixture",touchedAt})).status,200);
   const attribution=await request("admin","GET","/api/attribution/revenue?period=2026-12");assert.equal(attribution.status,200,JSON.stringify(attribution.body));assert.deepEqual(attribution.body.attributedAmounts,[{currency:"USD",amountCents:"-23"}]);assert.deepEqual(attribution.body.unattributedAmounts,[{currency:"USD",amountCents:"99"}]);assert.equal(attribution.body.lines.find((l:any)=>l.attributed).influencedTouches.length,1);
   console.log("PASS AC09/15 two touches, independent influenced attribution, unmatched amount, no duplicated opportunity revenue");
   const {getAllAdapterStatuses}=await import("../server/services/processors/registry");
   const adapters=getAllAdapterStatuses(),payarc=adapters.find(a=>a.id==="payarc")!;
   assert.equal(payarc.configured,false);assert.equal(payarc.healthState,"missing_credentials");assert.equal(payarc.lastSuccessAt,null);assert.equal(payarc.metadata.owner,"Merchant Operations");assert.equal(payarc.callCount,0);
   console.log("PASS LB30 actual registry metadata and independent enabled/configured/unobserved connectivity states without provider calls");
   const roleQuery={...query,to:new Date(Date.now()+1000).toISOString()};
   const roleRequests=new Map<string,{id:string;runId:string;slot:string}>();
   for(const role of ["admin","manager","a","m1"]){
    const current=await request(role,"GET","/api/department-reports/movement?"+new URLSearchParams(roleQuery));
    const saved=await request(role,"POST","/api/department-reports/requests",{definition:roleQuery,cadence:"weekly"});
    if(role==="m1"){assert.equal(current.status,403);assert.equal(saved.status,403);continue;}
    assert.equal(current.status,200,JSON.stringify(current.body));assert.equal(saved.status,201,JSON.stringify(saved.body));
    const slot=new Date().toISOString(),run=await request(role,"POST",`/api/department-reports/requests/${saved.body.id}/run`,{scheduledFor:slot});assert.equal(run.status,201,JSON.stringify(run.body));
    const summary=await request(role,"GET",run.body.summaryUrl);assert.equal(summary.status,200,JSON.stringify(summary.body));
    const exported=await fetch(base+run.body.downloadUrl,{headers:{"X-Fixture-User":role}});assert.equal(exported.status,200);const csv=await exported.text();const ids=csv.trim().split('\n').slice(2).filter(Boolean).map(Number);
    assert.deepEqual(summary.body.summary.recordIds,current.body.closingIds);assert.deepEqual(ids,current.body.closingIds);assert.equal(summary.body.report.asOf,summary.body.summary.asOf);
    const replay=await request(role,"POST",`/api/department-reports/requests/${saved.body.id}/run`,{scheduledFor:slot});assert.equal(replay.body.id,run.body.id);assert.equal(replay.body.replayed,true);
    assert.equal((await request("m1","GET",run.body.summaryUrl)).status,403);
    assert.equal((await request(role==="a"?"manager":"a","GET",run.body.summaryUrl)).status,404);
    const concurrentSlot=new Date().toISOString();
    const concurrent=await Promise.all([request(role,"POST",`/api/department-reports/requests/${saved.body.id}/run`,{scheduledFor:concurrentSlot}),request(role,"POST",`/api/department-reports/requests/${saved.body.id}/run`,{scheduledFor:concurrentSlot})]);
    assert.equal(concurrent[0].status,201,JSON.stringify(concurrent[0].body));assert.equal(concurrent[1].status,201,JSON.stringify(concurrent[1].body));assert.equal(concurrent[0].body.id,concurrent[1].body.id);
    roleRequests.set(role,{id:saved.body.id,runId:run.body.id,slot});
   }
   const privateRun=roleRequests.get("a")!;
   await pool.query(`UPDATE deals SET owner='b@example.test' WHERE id=$1`,[d1]);
   for(const suffix of ["","/export"])assert.equal((await request("a","GET",`/api/department-reports/runs/${privateRun.runId}${suffix}`)).status,404);
   assert.equal((await request("a","POST",`/api/department-reports/requests/${privateRun.id}/run`,{scheduledFor:privateRun.slot})).status,404);
   await pool.query(`UPDATE deals SET owner='a@example.test' WHERE id=$1`,[d1]);
   const managerRun=roleRequests.get("manager")!;
   const {commandAccount:commandManager}=await import("../server/services/account-lifecycle");
   await commandManager({actorId:"admin",userId:"manager",expectedVersion:1,action:"deactivate"});
   const {executeScheduledReportRequest}=await import("../server/services/report-summary-runs");
   await assert.rejects(()=>executeScheduledReportRequest(managerRun.id,new Date().toISOString()),/unavailable|access changed/);
   for(const suffix of ["","/export"])assert.equal((await request("manager","GET",`/api/department-reports/runs/${managerRun.runId}${suffix}`)).status,404);
   console.log("PASS QA55 admin/manager/agent/merchant scheduled in-app execution, exact view/summary/export populations, slot replay, cross-account denial, ownership revocation and disabled-owner execution/download denial");
   const p1=Number((await pool.query(`INSERT INTO merchant_profiles(user_id,contact_id) VALUES('m1',$1) RETURNING id`,[c1])).rows[0].id);
   await pool.query(`INSERT INTO merchant_profiles(user_id,contact_id) VALUES('m2',$1)`,[c2]);
   const ticket=Number((await pool.query(`INSERT INTO tickets(contact_id,subject,description,producer,issue_key,authority_fence,canonical_assignee) VALUES($1,'Portal fixture','Merchant-safe request','merchant_portal',$2,0,'a@example.test') RETURNING id`,[c1,`portal:${p1}:${c1}:fixture`])).rows[0].id);
   await pool.query(`INSERT INTO ticket_comments(ticket_id,content,is_internal) VALUES($1,'PRIVATE INTERNAL NOTE',true)`,[ticket]);
   await pool.query(`INSERT INTO crm_merchant_milestones(profile_id,milestone,contact_name,updated_by) VALUES($1,'Equipment dispatch','Fixture contact','admin')`,[p1]);
   const milestoneRead=await request("admin","GET",`/api/operations/merchant-milestones?contactId=${c1}`);assert.equal(milestoneRead.status,200,JSON.stringify(milestoneRead.body));
   assert.equal((await request("m1","GET",`/api/operations/merchant-milestones?contactId=${c1}`)).status,403);
   const home=await request("m1","GET","/api/merchant-portal/service-home");assert.equal(home.status,200);assert.equal(home.body.milestone.milestone,"Equipment dispatch");assert.equal(home.body.nextAction.title,"Equipment dispatch");
   const path=`/api/merchant-portal/tickets/${ticket}/replies`;
   assert.equal((await request("m2","GET",path)).status,404);assert.equal((await request("m2","POST",path,{commandId:randomUUID(),content:"Forged"})).status,404);
   const allowedFile=Number((await pool.query(`INSERT INTO documents(contact_id,type,file_name,category,access_scope,status) VALUES($1,'fixture','approved.pdf','Application','merchant','approved') RETURNING id`,[c1])).rows[0].id);
   const restrictedFile=Number((await pool.query(`INSERT INTO documents(contact_id,type,file_name,category,access_scope,status) VALUES($1,'fixture','internal.pdf','Application','internal','approved') RETURNING id`,[c1])).rows[0].id);
   const otherFile=Number((await pool.query(`INSERT INTO documents(contact_id,type,file_name,category,access_scope,status) VALUES($1,'fixture','other.pdf','Application','merchant','approved') RETURNING id`,[c2])).rows[0].id);
   const fileList=await request("m1","GET",path.replace('/replies','/files'));assert.equal(fileList.status,200,JSON.stringify(fileList.body));assert.deepEqual(fileList.body.files.map((f:any)=>f.id),[allowedFile]);
   assert.equal((await request("m2","GET",path.replace('/replies','/files'))).status,404);
   for(const denied of [restrictedFile,otherFile])assert.equal((await request("m1","POST",path,{commandId:randomUUID(),content:"Cannot attach",documentIds:[denied]})).status,404);
   const reply={commandId:randomUUID(),content:"Please confirm the milestone.",documentIds:[allowedFile]};assert.equal((await request("m1","POST",path,reply)).status,201);assert.equal((await request("m1","POST",path,reply)).body.replayed,true);
   const thread=await request("m1","GET",path);assert.equal(thread.status,200);assert.equal(thread.body.replies.length,1);assert.equal(thread.body.replies[0].files[0].name,"approved.pdf");
   const fileToken=await request("m1","GET",`/api/merchant-documents/${allowedFile}/access-token`);assert.equal(fileToken.status,200,JSON.stringify(fileToken.body));
   assert.equal((await request("m2","GET",fileToken.body.url)).status,403);
   await pool.query(`UPDATE documents SET access_scope='internal' WHERE id=$1`,[allowedFile]);
   assert.equal((await request("m1","GET",fileToken.body.url)).status,403);
   assert.deepEqual((await request("m1","GET",path)).body.replies[0].files,[]);
   console.log("PASS LB28 approved service files, other merchant/internal file denial, copied token denial and permission recheck after withdrawal");assert.equal(JSON.stringify(thread.body).includes("PRIVATE INTERNAL NOTE"),false);
   const escalation=await request("admin","POST",`/api/operations/tickets/${ticket}/escalate`,{expectedFence:0});assert.equal(escalation.status,200,JSON.stringify(escalation.body));assert.equal((await request("admin","POST",`/api/operations/tickets/${ticket}/escalate`,{expectedFence:0})).body.taskId,escalation.body.taskId);
   assert.equal((await pool.query(`SELECT count(*)::int n FROM tasks WHERE ticket_id=$1`,[ticket])).rows[0].n,1);
   assert.equal((await request("admin","PUT",`/api/operations/tickets/${ticket}/next-action`,{expectedVersion:0,nextAction:"Confirm delivery",waitingOnMerchant:true})).status,200);
   const queue=await request("admin","GET","/api/tickets?scope=production&view=waiting");assert.equal(queue.status,200,JSON.stringify(queue.body));assert.equal(queue.body.total,1);assert.equal(queue.body.data[0].nextAction,"Confirm delivery");assert.equal(queue.body.data[0].ownerName,"A Fixture");
   console.log("PASS AC05 merchant isolation, copied-link denial, internal-note exclusion, idempotent reply, one escalation task, server waiting queue");
   const o1=Number((await pool.query(`INSERT INTO partner_organizations(name,slug,status) VALUES('One','org-one','active') RETURNING id`)).rows[0].id);
   const o2=Number((await pool.query(`INSERT INTO partner_organizations(name,slug,status) VALUES('Two','org-two','active') RETURNING id`)).rows[0].id);
   const pu=Number((await pool.query(`INSERT INTO partner_org_users(partner_org_id,email,first_name,password_hash,status,session_version) VALUES($1,'partner@example.test','Partner','unused','active',1) RETURNING id`,[o1])).rows[0].id);
   await pool.query(`UPDATE deals SET partner_org_id=$1 WHERE id=$2`,[o1,d1]);await pool.query(`UPDATE deals SET partner_org_id=$1 WHERE id=$2`,[o2,d2]);
   await pool.query(`UPDATE contacts SET partner_org_id=$1 WHERE id=$2`,[o1,c1]);await pool.query(`UPDATE contacts SET partner_org_id=$1 WHERE id=$2`,[o2,c2]);
   const qaContact=Number((await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,partner_org_id,record_class) VALUES('Marked','Fixture','marked@example.test','2025550188',$1,'production') RETURNING id`,[o1])).rows[0].id);
   await pool.query(`INSERT INTO staff_test_records(source_kind,source_id) VALUES('contacts',$1)`,[String(qaContact)]);
   await pool.query(`INSERT INTO deals(contact_id,partner_org_id,record_class) VALUES($1,$2,'production')`,[qaContact,o1]);
   const {storage}=await import("../server/storage");
   assert.deepEqual((await storage.getContactsByPartnerOrg(o1)).map(c=>c.id),[c1]);assert.deepEqual((await storage.getDealsByPartnerOrg(o1)).map(d=>d.id),[d1]);
   assert.equal((await request("admin","POST","/api/operations/recovery/preview",{kind:"contact",operation:"archive",allMatching:true,filterSnapshot:{pipeline:"sales"}})).status,400);
   const coverageResponse=await request("b","GET","/api/department-reports/coverage");assert.equal(coverageResponse.status,200);assert.ok(coverageResponse.body.coverageStart);
   const staffWs=await request("admin","GET",`/api/operations/partners/${o1}/workspace`);assert.equal(staffWs.status,200,JSON.stringify(staffWs.body));
   const ws=await request("","GET","/api/partner-org/workspace",undefined,{"X-Fixture-Partner-User":String(pu),"X-Fixture-Partner-Org":String(o1)});assert.equal(ws.status,200,JSON.stringify(ws.body));assert.deepEqual(ws.body.deals.map((d:any)=>d.id),[d1]);
   assert.equal((await request("","GET","/api/partner-org/workspace",undefined,{"X-Fixture-Partner-User":String(pu),"X-Fixture-Partner-Org":String(o2)})).status,404);
   assert.equal((await request("b","GET",`/api/operations/partners/${o1}/workspace`)).status,403);
   const person=Number((await pool.query(`INSERT INTO partners(company_name,contact_name,status,agreement_date) VALUES('Explicit Partner','Partner Contact','active',now()) RETURNING id`)).rows[0].id);
   await pool.query(`INSERT INTO partner_applications(inbound_request_id,partner_id,mailbox,path,consent_version,consent_text_sha256,consent_purpose,schema_version,decision_note) VALUES($1,$2,'partner@example.test','referral','fixture','fixture','fixture',1,'PRIVATE REVIEW NOTE')`,[randomUUID(),person]);
   assert.equal((await request("admin","POST",`/api/operations/partners/${o1}/people`,{partnerId:person,companyId:null})).status,200);
   const portalHeaders={"X-Fixture-Partner-User":String(pu),"X-Fixture-Partner-Org":String(o1)};
   const privateWorkspace=await request("","GET","/api/partner-org/workspace",undefined,portalHeaders);assert.deepEqual(privateWorkspace.body.people,[]);assert.deepEqual(privateWorkspace.body.applications,[]);
   assert.equal((await request("admin","PATCH",`/api/operations/partners/${o1}/people/${person}/visibility`,{expectedVersion:1,portalVisible:true})).status,200);
   const sharedWorkspace=await request("","GET","/api/partner-org/workspace",undefined,portalHeaders);assert.equal(sharedWorkspace.body.people.length,1);assert.equal(sharedWorkspace.body.applications.length,1);assert.equal(JSON.stringify(sharedWorkspace.body).includes("PRIVATE REVIEW NOTE"),false);
   assert.equal((await request("admin","PATCH",`/api/operations/partners/${o1}/people/${person}/visibility`,{expectedVersion:1,portalVisible:false})).status,409);
   assert.equal((await request("admin","PATCH",`/api/operations/partners/${o1}/people/${person}/visibility`,{expectedVersion:2,portalVisible:false})).status,200);
   assert.deepEqual((await request("","GET","/api/partner-org/workspace",undefined,portalHeaders)).body.people,[]);
   assert.equal((await request("admin","POST",`/api/operations/partners/${o1}/people`,{partnerId:person,companyId:null,portalVisible:true})).status,409);
   await pool.query(`UPDATE partner_org_users SET session_version=2 WHERE id=$1`,[pu]);
   assert.equal((await request("","GET","/api/partner-org/workspace",undefined,portalHeaders)).status,404);
   console.log("PASS LB29 private summary defaults, explicit sharing/revocation, stale version conflicts, no application notes and stale partner session denial");
   console.log("PASS AC05 two partner organizations, exact membership, cross-organization and staff-workspace denial");
   assert.equal((await request("b","GET",`/api/collaborations?kind=deal&recordId=${d1}`)).status,404);
   const share=await request("a","POST","/api/collaborations",{action:"share",actorId:"a",accountVersion:1,commandId:randomUUID(),kind:"deal",recordId:d1,ownerId:"a",memberId:"b",days:7,task:"Review the agreed summary"});assert.equal(share.status,200,JSON.stringify(share.body));
   const grantId=share.body.grantId,taskId=share.body.taskId;
   for(const action of ["accept","complete"])assert.equal((await request("b","POST","/api/collaborations",{action,actorId:"b",accountVersion:1,commandId:randomUUID(),grantId,taskId})).status,200);
   const full=await readDepartmentReport(b,query);assert.equal(full.closingIds.includes(d1),false,"summary share never grants full reporting access");
   assert.equal((await request("a","POST","/api/collaborations",{action:"revoke",actorId:"a",accountVersion:1,commandId:randomUUID(),grantId})).status,200);
   assert.equal((await request("b","GET",`/api/collaborations?grantId=${grantId}`)).status,404);
   assert.equal((await pool.query(`SELECT owner FROM deals WHERE id=$1`,[d1])).rows[0].owner,"a@example.test");
   console.log("PASS DOC05/11 private summary share, delegated acceptance/completion, revocation, owner and full-record scope unchanged");
   const reportRequest=await request("b","POST","/api/department-reports/requests",{definition:query,cadence:"weekly"});assert.equal(reportRequest.status,201,JSON.stringify(reportRequest.body));
   const exportBefore=await fetch(base+reportRequest.body.downloadUrl,{headers:{"X-Fixture-User":"b"}});assert.equal(exportBefore.status,200);assert.ok((await exportBefore.text()).includes(String(d2)));
   await pool.query(`UPDATE users SET account_version=account_version+1 WHERE id='b'`);
   assert.equal((await request("b","GET",reportRequest.body.downloadUrl)).status,404);
   await pool.query(`UPDATE users SET account_version=1 WHERE id='b'`);
   assert.equal((await request("admin","POST","/api/department-reports/requests",{definition:query,cadence:"once"},{"X-Operations-Actor":"b"})).status,409);
   const beforeProfile=await request("admin","PATCH","/api/operations/users/backup/profile",{expectedVersion:1,firstName:"Backup",lastName:"Updated",email:"new-backup@example.test",team:"Operations",isTest:false});assert.equal(beforeProfile.status,200,JSON.stringify(beforeProfile.body));
   assert.equal((await pool.query(`SELECT auth_epoch FROM users WHERE id='backup'`)).rows[0].auth_epoch,1);
   const {commandAccount}=await import("../server/services/account-lifecycle");
   await pool.query(`UPDATE users SET password_hash=null WHERE id='admin'`);
   await assert.rejects(()=>commandAccount({actorId:"admin",userId:"backup",expectedVersion:2,action:"deactivate"}),/At least one other active administrator/);
   await pool.query(`UPDATE users SET password_hash='fixture-not-login' WHERE id='admin'`);
   const agentId=Number((await pool.query(`INSERT INTO agents(first_name,last_name,email,user_id,status) VALUES('B','Fixture','b@example.test','b','active') RETURNING id`)).rows[0].id);
   const {resolveWorkAssignee}=await import("../server/services/work-item-command");
   await db.transaction(tx=>resolveWorkAssignee("b",tx));
   await pool.query(`UPDATE agents SET status='inactive' WHERE id=$1`,[agentId]);
   await assert.rejects(()=>db.transaction(tx=>resolveWorkAssignee("b",tx)),/inactive/);
   const agentImpact=await request("admin","GET",`/api/operations/agents/${agentId}/impact`);assert.equal(agentImpact.status,200,JSON.stringify(agentImpact.body));assert.equal(agentImpact.body.purgeAllowed,false);
   await pool.query(`UPDATE agents SET status='active' WHERE id=$1`,[agentId]);
   console.log("PASS LB36/37 profile edit, email epoch fence, last effective admin, inactive agent routing denial, retained dependency impact");
   console.log("PASS AC16 saved export definition, exact scoped IDs, execution/download version revocation");
   await pool.query(`INSERT INTO deals(contact_id,owner,mid,record_class) SELECT $1,'b@example.test','FILLER-'||n,'production' FROM generate_series(1,507)n`,[c2]);
   const signalIds:Record<string,number>={};
   for(const [name,owner]of [["down1","b@example.test"],["down2","b@example.test"],["down3","b@example.test"],["idle1","b@example.test"],["idle2","b@example.test"],["sparse","b@example.test"],["privateDown","a@example.test"]]){
    const dealId=Number((await pool.query(`INSERT INTO deals(contact_id,owner,mid,record_class) VALUES($1,$2,$3,'production') RETURNING id`,[owner==='a@example.test'?c1:c2,owner,name])).rows[0].id);signalIds[name]=dealId;
    await pool.query(`INSERT INTO mid_daily_stats(deal_id,mid,date,volume) SELECT $1,$2,to_char(day,'YYYY-MM-DD'),CASE WHEN $2 LIKE 'idle%' OR $2='sparse' THEN 0 WHEN day::date<(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-15 THEN 100 ELSE 50 END
     FROM generate_series((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-30,(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-1,interval '1 day')day WHERE $2<>'sparse' OR day::date>(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-30`,[dealId,name]);
   }
   const downPages=await Promise.all([request("b","GET","/api/deals?pipeline=sales&processingSignal=trending_down&limit=2&offset=0"),request("b","GET","/api/deals?pipeline=sales&processingSignal=trending_down&limit=2&offset=2")]);
   for(const page of downPages){assert.equal(page.status,200,JSON.stringify(page.body));assert.equal(page.body.total,3);assert.equal(page.body.stageDistribution['New Lead'],3);assert.equal(page.body.snapshotConsistency,'single_statement');}
   assert.deepEqual(downPages.flatMap(p=>p.body.data.map((d:any)=>d.id)),[signalIds.down3,signalIds.down2,signalIds.down1]);
   const idle=await request("b","GET","/api/deals?pipeline=sales&processingSignal=no_activity&limit=1&offset=1");assert.equal(idle.status,200,JSON.stringify(idle.body));assert.equal(idle.body.total,2);assert.equal(idle.body.data.length,1);assert.equal(idle.body.data[0].processingSummary.totalVolume,0);
   const allDown=await request("admin","GET","/api/deals?pipeline=sales&processingSignal=trending_down&limit=2");assert.equal(allDown.body.total,4);
   assert.equal((await request("b","GET","/api/deals?processingSignal=unrecognized")).status,400);
   console.log("PASS LB34 actual Pipeline HTTP 507-row boundary, complete declining/idle populations, same-statement totals/stages, two pages, private owners and missing-day exclusion");
   const {workflowDefinitionPin}=await import('../server/services/workflow-run-lease');
   const actions=[{type:'create_audit_log',logAction:'fixture_workflow_replay'}];
   const wid=(await pool.query(`INSERT INTO workflows(name,trigger_type,actions,enabled) VALUES('Replay fixture','manual',$1,true) RETURNING id`,[JSON.stringify(actions)])).rows[0].id;
   const rid=(await pool.query(`INSERT INTO workflow_runs(workflow_id,status,input_pin,input_context,log) VALUES($1,'failed',$2,'{}','[]') RETURNING id`,[wid,workflowDefinitionPin(actions)])).rows[0].id;
   assert.equal((await request('a','GET',`/api/operations/workflow-runs/${rid}/replay`)).status,403);
   assert.equal((await request('admin','PATCH',`/api/operations/workflows/${wid}/owner`,{expectedVersion:1,ownerUserId:'admin'})).status,200);
   assert.equal((await request('admin','PATCH',`/api/operations/workflows/${wid}/owner`,{expectedVersion:1,ownerUserId:'admin'})).status,409);
   const wfobs=await import('../server/services/communications/workflow-observation');
   let observation=(await wfobs.readWorkflowObservations()).get(wid)!;assert.equal(observation.credentials,'not_required');assert.equal(observation.owner,'admin@example.test');assert.equal(observation.heartbeatAt,null);
   await wfobs.recordWorkflowHeartbeat();observation=(await wfobs.readWorkflowObservations()).get(wid)!;assert.ok(observation.heartbeatAt);
   const review=await request('admin','GET',`/api/operations/workflow-runs/${rid}/replay`);assert.equal(review.body.eligible,true);
   await pool.query(`UPDATE workflow_runs SET log='[{"step":1,"action":"create_audit_log","status":"failed"}]' WHERE id=$1`,[rid]);
   assert.equal((await request('admin','POST',`/api/operations/workflow-runs/${rid}/replay`,{fingerprint:review.body.fingerprint,commandId:randomUUID(),confirmed:true})).status,409);
   const reviewed=await request('admin','GET',`/api/operations/workflow-runs/${rid}/replay`),replayCommand={fingerprint:reviewed.body.fingerprint,commandId:randomUUID(),confirmed:true};
   const replay=await request('admin','POST',`/api/operations/workflow-runs/${rid}/replay`,replayCommand);assert.equal(replay.status,200);assert.equal(replay.body.status,'completed');
   assert.equal((await request('admin','POST',`/api/operations/workflow-runs/${rid}/replay`,replayCommand)).body.replayed,true);
   assert.equal(Number((await pool.query(`SELECT count(*) FROM audit_logs WHERE action='fixture_workflow_replay'`)).rows[0].count),1);
   await pool.query(`UPDATE workflows SET actions='[{"type":"send_ghl_email"}]' WHERE id=$1`,[wid]);
   assert.equal((await request('admin','GET',`/api/operations/workflow-runs/${rid}/replay`)).body.eligible,false);
   console.log('PASS workflow evidence, staff ownership CAS, agent denial, stale preview, local replay receipt and provider-action exclusion');
   // Install the exact proposed migration in this disposable DB, without historical backfill.
   await pool.query(await readFile(new URL('../migrations/0441_attribution_occurrences.sql',import.meta.url),'utf8'));
   const captureStart=(await pool.query(`SELECT started_at FROM crm_attribution_coverage`)).rows[0].started_at.toISOString();
   const inquiryId=randomUUID(),unmatchedId=randomUUID();
   for(const id of [inquiryId,unmatchedId])await pool.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash) VALUES($1::uuid,$1::text,$1::text,'fixture','website_form','estimate_form','sales_request','public','visitor','fixture','fixture')`,[id]);
   const funnelDeal=(await pool.query(`INSERT INTO deals(contact_id,owner,record_class,inbound_request_id) VALUES($1,'b@example.test','production',$2) RETURNING id,updated_at`,[c2,inquiryId])).rows[0];
   await pool.query(`UPDATE inbound_requests SET deal_id=$1 WHERE id=$2`,[funnelDeal.id,inquiryId]);
   const occurred=new Date().toISOString();
   const appId=(await pool.query(`INSERT INTO merchant_applications(deal_id,contact_id,submitted_at) VALUES($1,$2,$3) RETURNING id`,[funnelDeal.id,c2,occurred])).rows[0].id;
   await pool.query(`UPDATE deals SET boarding_status='submitted' WHERE id=$1`,[funnelDeal.id]);
   await pool.query(`INSERT INTO merchant_mids(contact_id,deal_id,mid,status,activated_at) VALUES($1,$2,'fixture-funnel','active',$3)`,[c2,funnelDeal.id,occurred]);
   await reviewFinanceBatch(admin,{id:randomUUID(),source:'Funnel fixture',period:'2026-12',currency:'USD',lines:[{sourceKey:'funnel-revenue',revision:1,mid:'fixture-funnel',amountCents:'125'}]});
   const sourceKey='fixture-funnel-first';
   for(const [key,source] of [[sourceKey,'Search'],['fixture-funnel-influenced','Partner']])assert.equal((await request('admin','POST','/api/attribution/touches',{dealId:funnelDeal.id,sourceKey:key,source,campaign:null,touchedAt:captureStart})).status,200);
   const reviewedCommand={dealId:funnelDeal.id,expectedUpdatedAt:funnelDeal.updated_at.toISOString(),commandId:randomUUID()};
   assert.equal((await request('a','POST','/api/operations/attribution/review',reviewedCommand)).status,403);
   assert.equal((await request('admin','POST','/api/operations/attribution/review',reviewedCommand)).status,200);
   assert.equal((await request('admin','POST','/api/operations/attribution/review',reviewedCommand)).body.replayed,true);
   const beforeCorrection=new Date().toISOString(),from=new Date(Date.parse(captureStart)-1000).toISOString(),until=new Date(Date.parse(captureStart)+86400000).toISOString();
   const funnelPath=(asOf:string)=>'/api/operations/attribution/funnel?'+new URLSearchParams({from,until,asOf});
   const funnel=await request('admin','GET',funnelPath(beforeCorrection));assert.equal(funnel.status,200,JSON.stringify(funnel.body));
   const stage=(name:string)=>funnel.body.stages.find((s:any)=>s.stage===name);
   assert.equal(stage('inquiry').events,2);assert.equal(stage('inquiry').unmatched,1);assert.equal(stage('opportunity_created').opportunities,1);assert.equal(stage('opportunity_reviewed').opportunities,1);assert.equal(stage('live_merchant').opportunities,1);assert.equal(stage('residual_reconciled').opportunities,1);assert.equal(stage('boarding').opportunities,1);
   const applicationEvent=funnel.body.events.find((e:any)=>e.stage==='application');assert.equal(applicationEvent.firstTouch.source,'Search');assert.equal(applicationEvent.influencedTouches.length,1);
   await pool.query(`UPDATE merchant_applications SET submitted_at=NULL WHERE id=$1`,[appId]);
   assert.equal((await request('admin','GET',funnelPath(beforeCorrection))).body.stages.find((s:any)=>s.stage==='application').events,1,'old knowledge retains original occurrence');
   assert.equal((await request('admin','GET',funnelPath(new Date().toISOString()))).body.stages.find((s:any)=>s.stage==='application').events,0,'new knowledge sees retraction');
   assert.equal((await request('admin','GET',funnelPath(new Date(Date.parse(captureStart)-1).toISOString()))).status,409);
   assert.equal((await request('a','GET',funnelPath(new Date().toISOString()))).status,403);
   await assert.rejects(()=>pool.query(`DELETE FROM crm_attribution_occurrences WHERE id=$1`,[applicationEvent.id]));
   console.log('PASS attribution capture, inquiry linking, explicit reviewed opportunity, application/boarding/live, unmatched coverage, distinct touch counts, bitemporal correction and pre-capture/role denial');
   const {comparableMonthWindows,percentageChange}=await import('../shared/metric-contract');
   const bounded=comparableMonthWindows(new Date('2026-03-31T12:00:00Z'));assert.equal(Date.parse(bounded.currentUntil)-Date.parse(bounded.currentFrom),Date.parse(bounded.previousUntil)-Date.parse(bounded.previousFrom));assert.equal(bounded.previousUntil,'2026-03-01T00:00:00.000Z');assert.equal(percentageChange(1,0).change,null);assert.equal(percentageChange(0,2).change,-100);
   const comparisonBefore=await request('b','GET','/api/kpi/comparative');assert.equal(comparisonBefore.status,200,JSON.stringify(comparisonBefore.body));
   const windows=comparisonBefore.body.windows;
   await pool.query(`INSERT INTO deals(contact_id,owner,record_class,stage,created_at,closed_at,updated_at) VALUES($1,'b@example.test','production','Closed Won',$2,$2,$3)`,[c2,new Date(Date.parse(windows.currentFrom)+60000),windows.previousFrom]);
   await pool.query(`INSERT INTO deals(contact_id,owner,record_class,created_at) VALUES($1,'b@example.test','production',$2)`,[c2,new Date(Date.parse(windows.previousFrom)+60000)]);
   if(Date.parse(windows.previousUntil)+3600000<Date.parse(windows.currentFrom))await pool.query(`INSERT INTO deals(contact_id,owner,record_class,created_at) VALUES($1,'b@example.test','production',$2)`,[c2,new Date(Date.parse(windows.previousUntil)+3600000)]);
   const comparisonAfter=(await request('b','GET','/api/kpi/comparative')).body;
   assert.equal(comparisonAfter.newDeals.current,comparisonBefore.body.newDeals.current+1);assert.equal(comparisonAfter.newDeals.previous,comparisonBefore.body.newDeals.previous+1);assert.equal(comparisonAfter.closedWon.current,comparisonBefore.body.closedWon.current+1);assert.equal(comparisonAfter.closedWon.previous,comparisonBefore.body.closedWon.previous);
   console.log('PASS LB21 comparable equal elapsed UTC periods, shorter-month clamp, unavailable zero denominator, closed_at event basis and actual role-scoped HTTP counts');
   await pool.query(`INSERT INTO users(id,email,first_name,last_name,role) SELECT 'directory-user-'||n,'directory-'||lpad(n::text,3,'0')||'@fixture-directory.invalid','Directory',lpad(n::text,3,'0'),'agent' FROM generate_series(1,57)n`);
   await pool.query(`INSERT INTO agents(first_name,last_name,email,territory) SELECT 'Directory',lpad(n::text,3,'0'),'directory-'||n||'@fixture-directory.invalid','Directory test' FROM generate_series(1,57)n`);
   const directoryOne=await request('admin','GET','/api/operations/users-directory?q=fixture-directory.invalid&view=all&sort=email&page=1'),directoryTwo=await request('admin','GET','/api/operations/users-directory?q=fixture-directory.invalid&view=all&sort=email&page=2');
   assert.equal(directoryOne.status,200,JSON.stringify(directoryOne.body));assert.equal(directoryOne.body.total,57);assert.equal(directoryOne.body.items.length,50);assert.equal(directoryTwo.body.items.length,7);assert.equal(new Set([...directoryOne.body.items,...directoryTwo.body.items].map((u:any)=>u.id)).size,57);assert.equal(directoryOne.body.items[0].email,'directory-001@fixture-directory.invalid');assert.ok(!JSON.stringify(directoryOne.body).includes('passwordHash'));
   assert.equal((await request('manager','GET','/api/operations/users-directory')).status,403);assert.equal((await request('admin','GET','/api/operations/users-directory?sort=invalid')).status,400);
   await pool.query(`INSERT INTO users(id,email,role) VALUES('directory-manager','staff@managers.invalid','manager')`);
   const directoryAgents=await request('directory-manager','GET','/api/operations/agents-directory?q=Directory%20test&page=2&sort=email');assert.equal(directoryAgents.status,200,JSON.stringify(directoryAgents.body));assert.equal(directoryAgents.body.total,57);assert.equal(directoryAgents.body.items.length,7);assert.equal((await request('a','GET','/api/operations/agents-directory')).status,403);
   await pool.query(`UPDATE users SET account_state='deactivated' WHERE id='directory-user-1'; INSERT INTO crm_staff_directory(user_id,is_test,updated_by) VALUES('directory-user-2',true,'admin')`);
   assert.equal((await request('admin','GET','/api/operations/users-directory?q=fixture-directory.invalid&view=active')).body.total,55);
   assert.equal((await request('admin','GET','/api/operations/users-directory?q=fixture-directory.invalid&view=retired')).body.total,1);
   assert.equal((await request('admin','GET','/api/operations/users-directory?q=fixture-directory.invalid&view=test')).body.total,1);
   await pool.query(`UPDATE agents SET status='inactive' WHERE email='directory-1@fixture-directory.invalid'; INSERT INTO agents(first_name,last_name,email,territory) VALUES('Directory','Test','profile@example.test','Directory test')`);
   assert.equal((await request('directory-manager','GET','/api/operations/agents-directory?q=Directory%20test&view=active')).body.total,56);
   assert.equal((await request('directory-manager','GET','/api/operations/agents-directory?q=Directory%20test&view=archived')).body.total,1);
   assert.equal((await request('directory-manager','GET','/api/operations/agents-directory?q=Directory%20test&view=test')).body.total,1);
   console.log('PASS LB34 user/agent directories: server search/sort before 50-row pages, exact whole-population counts, private principal roles, no credential fields and invalid-sort denial');
   assert.equal(providerCalls,0);
  }finally{globalThis.fetch=originalFetch;await new Promise<void>(resolve=>listener.close(()=>resolve()))}
  const {previewAccountImpact,transferAndDeactivate}=await import("../server/services/account-impact");
  await pool.query(`INSERT INTO tasks(title,contact_id,deal_id,assigned_to,canonical_assignee,authority_state) VALUES('Fixture task',$1,$2,'a@example.test','a@example.test','open')`,[c1,d1]);
  const beforeDeactivation=await freezeRecoverySelection(admin,{kind:"contact",operation:"archive",ids:[c1],filterSnapshot:{}});
  const impact=await previewAccountImpact(admin,"a");assert.equal(impact.contacts.length,1);assert.equal(impact.tasks.length,2);
  const handoff={userId:"a",replacementId:"b",expectedVersion:1,fingerprint:impact.fingerprint,commandId:randomUUID()};
  await pool.query(`CREATE FUNCTION fixture_fail_handoff() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='user_work_handoff' THEN RAISE EXCEPTION 'fixture_audit_denied'; END IF; RETURN NEW; END $$;
   CREATE TRIGGER fixture_fail_handoff BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION fixture_fail_handoff()`);
  await assert.rejects(()=>transferAndDeactivate(admin,handoff));
  assert.equal((await pool.query(`SELECT assigned_to FROM contacts WHERE id=$1`,[c1])).rows[0].assigned_to,"a@example.test");
  assert.equal((await pool.query(`SELECT account_state FROM users WHERE id='a'`)).rows[0].account_state,"active");
  await pool.query(`DROP TRIGGER fixture_fail_handoff ON audit_logs; DROP FUNCTION fixture_fail_handoff()`);
  const transferred=await transferAndDeactivate(admin,handoff);assert.equal(transferred.providerEffects,false);
  assert.equal((await pool.query(`SELECT assigned_to FROM contacts WHERE id=$1`,[c1])).rows[0].assigned_to,"b@example.test");
  assert.equal((await pool.query(`SELECT canonical_assignee FROM tasks WHERE contact_id=$1`,[c1])).rows[0].canonical_assignee,"b@example.test");
  assert.equal((await pool.query(`SELECT account_state FROM users WHERE id='a'`)).rows[0].account_state,"deactivated");
  assert.equal((await transferAndDeactivate(admin,handoff)).replayed,true);
  await assert.rejects(()=>commitRecoverySelection(admin,{selectionId:beforeDeactivation.id,fingerprint:beforeDeactivation.fingerprint,commandId:randomUUID(),confirmed:true}),/dependency changed/);
  await assert.rejects(()=>readDepartmentReport(a,query),/access changed/);
  console.log("PASS AC10 atomic user handoff/deactivation through work authority, replay, stale principal rejection");
  console.log("CRM operations focused database checks passed; zero provider fetch calls; application auth login and browser review remain integration checks.");
  }
 }finally{await pool.end()}
}
