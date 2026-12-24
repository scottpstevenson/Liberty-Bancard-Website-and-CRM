/** Targeted real-owner AC probes on a fresh full-chain DB. All transports are local fakes. */
import * as pathUtils from 'node:path';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
const h=await stage3BHttpFixture(async app=>{
  (await import("../../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../../server/routes/templates-settings")).registerTemplatesSettingsRoutes(app);
  (await import("../../server/routes/admin")).registerAdminRoutes(app);
  (await import("../../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../../server/routes/merchants")).registerMerchantsRoutes(app);
  (await import("../../server/routes/crm-directory")).registerDirectory(app);
  (await import("../../server/routes/campaigns")).registerCampaignsRoutes(app);
  (await import("../../server/routes/search")).registerSearchRoutes(app);
  (await import("../../server/routes/routes-revenue")).registerRevenueRoutes(app);
  (await import("../../server/routes/deals")).registerDealsRoutes(app);
  (await import("../../server/routes/analytics")).registerAnalyticsRoutes(app);
  (await import("../../server/routes/partners")).registerPartnersRoutes(app);
  (await import("../../server/routes/intake-center")).registerIntakeCenterRoutes(app);
  (await import("../../server/routes/notifications")).registerNotificationsRoutes(app);
  (await import("../../server/routes/training")).registerTrainingRoutes(app);
  (await import("../../server/routes/inbox")).registerInboxRoutes(app);
  (await import("../../server/routes/inbox-ownership")).registerInboxOwnershipRoutes(app);
  (await import("../../server/routes/residuals")).registerResidualsRoutes(app);
  (await import("../../server/routes/statement-review")).registerStatementReviewRoutes(app);
  (await import("../../server/routes/toolkit")).registerToolkitRoutes(app);
  (await import("../../server/routes/workflows")).registerWorkflowsRoutes(app);
  (await import("../../server/routes/prospects")).registerProspectsRoutes(app);
  (await import("../../server/routes/lead-ops")).registerLeadOpsRoutes(app);
  (await import("../../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
  (await import("../../server/routes/contact-deletion")).registerContactDeletionRoutes(app);
  app.use("/api",(_req,res)=>res.status(501).json({message:"Reader unavailable in isolated walkthrough"}));
  const root=pathUtils.resolve("dist/public");
  app.use((await import("express")).static(root));
  app.use((_req,res)=>res.sendFile("index.html",{root}));
},undefined,{backgroundProfile:'off'});
const q=async(sql:string,args:unknown[]=[]) => (await h.pool.query(sql,args)).rows as any[];
const one=async(sql:string,args:unknown[]=[]) =>(await q(sql,args))[0];
const createContact=async(name:string)=>one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class) VALUES($1,'Scenario',$2,'+15555550131','Scenario Example',$3,'production') RETURNING id,email",[name,randomUUID()+'@example.test',h.email('agent')]);
try{
 const person=await createContact('Morgan');
  const {recordCommunicationEvent}=await import('../../server/services/communication-events');
  const account='scenario@example.test',message='native-'+randomUUID();
  await one("INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,reason,evidence_hash) VALUES($1,$2,'thread-one','reply','unapplied','QA_NO_ADMISSION','qa') RETURNING id",[account,message]);
  const event={contactId:person.id,channel:'email',direction:'inbound',status:'received',provider:'gmail',externalMessageId:message,subject:'Same subject',metadata:{providerAccountId:account,nativeAccountId:account,nativeMessageId:message,nativeThreadId:'thread-one'}};
  const id=await recordCommunicationEvent(event as never);assert.ok(id);
  assert.equal(await recordCommunicationEvent(event as never),id);
  const links=await q('SELECT canonical_event_id FROM crm_communication_identity_links l JOIN crm_communication_receipts r ON r.id=l.observation_id WHERE r.source=$1 AND r.account_id=$2 AND r.provider_message_id=$3',['gmail',account,message]);
  assert.equal(links.length,2);assert.ok(links.every(r=>r.canonical_event_id===id));
  const different=await recordCommunicationEvent({...event,externalMessageId:message+'-two',metadata:{...event.metadata,nativeMessageId:message+'-two',nativeThreadId:'thread-two'}} as never);
  assert.notEqual(different,id,'same subject is never a deduplication key');
 const path='/api/contacts/'+person.id+'/communication-timeline';
 const read=()=>h.request('admin','GET',path);
 const url='/api/inbox/timeline/'+person.id+'/'+id+'/review';
 // Staff access to the contact alone must never authorize the private Gmail message.
 for(const role of ['manager','admin']){
  const hidden=await h.request(role,'GET',path);
  assert.equal(hidden.status,200);
  assert.deepEqual(hidden.body.events,[]);
  assert.equal((await h.request(role,'POST',url,{expectedActorId:h.userId(role),expectedAccountVersion:1,commandId:randomUUID()})).status,404);
 }
 assert.equal((await q("SELECT id FROM inbox_items WHERE source_namespace='timeline' AND contact_id=$1",[person.id])).length,0);
 // Bind the disposable admin to the restricted mailbox only inside this isolated fixture.
 await q('UPDATE users SET email=$1 WHERE id=$2',['scott@libertybancard.com',h.userId('admin')]);
 const before=await read();
 assert.equal(before.status,200,JSON.stringify(before.body));
 const events=before.body.events;
 assert.equal(events.filter((e:any)=>e.subject==='Same subject').length,2);
 assert.equal(events.find((e:any)=>e.id===id).review.references.length,2);
 assert.equal(events.find((e:any)=>e.id===different).review,undefined);
 const command={expectedActorId:h.userId('admin'),expectedAccountVersion:1,commandId:randomUUID()};
 const post=()=>h.request('admin','POST',url,command);
 const pair=await Promise.all([post(),post()]);
 assert.ok(pair.every(r=>r.status===200),JSON.stringify(pair.map(r=>r.body)));
 const task=pair[0].body.taskId;
 assert.ok(task);assert.equal(task,pair[1].body.taskId);
 assert.equal((await h.request('agent','POST',url,command)).status,403);
 assert.equal((await h.request('admin','POST',url,{...command,commandId:randomUUID()})).status,409);
 assert.equal((await read()).body.events.find((e:any)=>e.id===id).review.taskId,task);
 assert.equal(Number((await one("select count(*) n from tasks where contact_id=$1",[person.id])).n),1);
 if(process.argv.includes('--browser')){
  await one("UPDATE users SET tour_completed_at=now() WHERE id=$1",[h.userId("admin")]);
  const b=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,'.local/timeline-work',{realInput:true,startupTimeoutMs:30000});
  try {
   const href='/dashboard/contacts/'+person.id+'?area=conversations&section=comm-timeline';
   await b.navigate(href);
   await b.waitFor(/Open review task #/);
   assert.equal(await b.evaluate(`document.querySelectorAll('[data-testid^="comm-event-subject-"]').length`),2);
   assert.ok((await b.text()).includes('Open review task #'+task));
   await b.click(`[data-testid="comm-event-row-${id}"] summary`);
   await b.waitFor(/gmail-evidence:/);
   await b.screenshot('timeline-receipts');
   await b.click(`[data-testid="comm-event-row-${id}"] a[href*="taskId="]`);
   await b.waitFor(/Inbox management review/);
   const selected=`section[aria-label="Selected task ${task}"]`;
   for(let i=0;i<80;i++){
     if(await b.evaluate(`!!document.querySelector('${selected}')`))break;
     await new Promise(resolve=>setTimeout(resolve,100));
   }
   assert.equal(await b.evaluate(`(()=>{const el=document.querySelector('${selected}');if(!el)return false;el.scrollIntoView({block:"center"});return el.innerText.includes('Inbox management review')&&!document.querySelector('[data-testid="button-tour-skip-text"]')})()`),true);
   await b.screenshot('timeline-review-task');
   console.log("PASS same-subject messages and source evidence open the single review task in Chromium");
  } finally {await b.close()}
 }
 await q('UPDATE users SET email=$1 WHERE id=$2',[h.email('admin'),h.userId('admin')]);
 assert.equal((await post()).status,404);
 for(const role of ['manager','admin']){
  const rows=await h.request(role,'GET','/api/inbox/items?q=timeline');
  assert.equal(rows.status,200);
  assert.equal(rows.body.knownFilteredCount,0);
  assert.deepEqual(rows.body.items,[]);
 }
 const item='/api/inbox/items/'+encodeURIComponent('timeline::'+id);
 for(const role of ['admin','manager']){
  assert.equal((await h.request(role,'GET',item+'/ownership')).status,404);
  assert.equal((await h.request(role,'POST',item+'/escalate',{...command,expectedActorId:h.userId(role),expectedVersion:1,contactId:person.id,reason:'Manager review of timeline message #'+id})).status,404);
 }
 const {commandInboxWork}=await import('../../server/services/inbox-work-command');
 const user=await one('SELECT auth_epoch FROM users WHERE id=$1',[h.userId('admin')]);
 await assert.rejects(commandInboxWork({actor:{id:h.userId('admin'),authEpoch:user.auth_epoch,accountVersion:1},sourceKey:'timeline::'+id,operation:'escalate',fields:{...command,expectedVersion:1,contactId:person.id,reason:'Manager review of timeline message #'+id}}),{status:404,message:'Message unavailable'});
 assert.deepEqual((await read()).body.events,[]);
 assert.equal(Number((await one("select count(*) n from tasks where contact_id=$1",[person.id])).n),1);
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log("PASS duplicate Gmail + CRM receipts, two same-subject timeline events, one review task, retry, role denial");
}finally{await h.close()}
