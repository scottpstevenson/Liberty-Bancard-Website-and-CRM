/** Targeted real-owner AC probes on a fresh full-chain DB. All transports are local fakes. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/inbox')).registerInboxRoutes(app,{config:()=>null as never,read:async()=>{throw Error('No native network in fixture')}});
 (await import('../../server/routes/inbox-ownership')).registerInboxOwnershipRoutes(app);
 (await import('../../server/routes/message-drafts')).registerMessageDraftRoutes(app);
 (await import('../../server/routes/department-report')).registerDepartmentReports(app);
},undefined,{backgroundProfile:'off'});
const q=async(sql:string,args:unknown[]=[]) => (await h.pool.query(sql,args)).rows as any[];
const one=async(sql:string,args:unknown[]=[]) =>(await q(sql,args))[0];
const results:Array<{id:string;verdict:string;proven:string;remaining:string}>=[];
async function check(id:string,remaining:string,fn:()=>Promise<string>){
 try{results.push({id,verdict:'PASS',proven:await fn(),remaining})}
 catch(e){results.push({id,verdict:'FAIL',proven:e instanceof Error?e.stack??String(e):String(e),remaining})}
}
const createContact=async(name:string)=>one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class) VALUES($1,'Scenario',$2,'+15555550131','Scenario Example',$3,'production') RETURNING id,email",[name,randomUUID()+'@example.test',h.email('agent')]);
try{
 const person=await createContact('Morgan');
 const {upsertInboxItem}=await import('../../server/storage/inbox');
 await check('AC01','This proves native observation/canonical identity and idempotent local work; automatic dual-provider callback -> one UI timeline/task journey remains open.',async()=>{
  const {recordCommunicationEvent}=await import('../../server/services/communication-events');
  const account='scenario@example.test',message='native-'+randomUUID();
  await one("INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,reason,evidence_hash) VALUES($1,$2,'thread-one','reply','unapplied','QA_NO_ADMISSION','qa') RETURNING id",[account,message]);
  const event={contactId:person.id,channel:'email',direction:'inbound',provider:'gmail',externalMessageId:message,subject:'Same subject',metadata:{providerAccountId:account,nativeAccountId:account,nativeMessageId:message,nativeThreadId:'thread-one'}};
  const id=await recordCommunicationEvent(event as never);assert.ok(id);
  assert.equal(await recordCommunicationEvent(event as never),id);
  const links=await q('SELECT canonical_event_id FROM crm_communication_identity_links l JOIN crm_communication_receipts r ON r.id=l.observation_id WHERE r.source=$1 AND r.account_id=$2 AND r.provider_message_id=$3',['gmail',account,message]);
  assert.equal(links.length,2);assert.ok(links.every(r=>r.canonical_event_id===id));
  const different=await recordCommunicationEvent({...event,externalMessageId:message+'-two',metadata:{...event.metadata,nativeMessageId:message+'-two',nativeThreadId:'thread-two'}} as never);
  assert.notEqual(different,id,'same subject is never a deduplication key');
  const key='qa-native::'+message;
  await upsertInboxItem({sourceItemId:key,contactId:person.id,sourceItemType:'email',sourceBody:'Original native observation'});
  const command={expectedVersion:1,expectedActorId:h.userId('manager'),expectedAccountVersion:1,commandId:randomUUID(),reason:'Independent native message review'};
  const post=()=>h.request('manager','POST','/api/inbox/items/'+encodeURIComponent(key)+'/escalate',command);
  const pair=await Promise.all([post(),post()]);assert.ok(pair.every(r=>r.status===200),JSON.stringify(pair));
  assert.equal(pair[0].body.taskId,pair[1].body.taskId);
  assert.equal(Number((await one('SELECT count(*) n FROM tasks WHERE id=$1',[pair[0].body.taskId])).n),1);
  return 'Real Gmail-evidence and canonical writers retain two native observations -> one canonical event; replay is one event; distinct same-subject message remains separate; concurrent retained work command produces one task.';
 });
 await check('AC02','Full two-browser UI draft/focus race and native mailbox mark-read semantics remain open; this fixture covers persisted HTTP state and actual mounted draft hook separately.',async()=>{
  const source='qa-tabs::'+randomUUID();
  await upsertInboxItem({sourceItemId:source,contactId:person.id,sourceItemType:'email',sourceBody:'First incoming observation'});
  const context={contextType:'inbox',contextId:source,channel:'email'};
  const draftPath='/api/message-drafts?'+new URLSearchParams(context);
  const tabs=await Promise.all([h.request('agent','GET',draftPath),h.request('agent','GET',draftPath)]);
  assert.ok(tabs.every(t=>t.status===200&&t.body.draft===null));
  const first={context,subject:'Reply draft',body:'Original local draft',expectedVersion:0,commandId:randomUUID()};
  assert.equal((await h.request('agent','PUT','/api/message-drafts',first)).status,200);
  const stale=await h.request('agent','PUT','/api/message-drafts',{...first,body:'Other tab unsaved text',commandId:randomUUID()});assert.equal(stale.status,409);
  const before=(await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(source)+'/ownership')).body;
  const arrival=await one("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','contact',$1,$2) RETURNING id",[person.id,JSON.stringify({subject:'Reply arrived between read and resolve',body:'Please keep this actionable',isRead:false})]);
  const resolve=await h.request('agent','PATCH','/api/inbox/items/'+encodeURIComponent(source)+'/ownership',{expectedVersion:before.version,expectedActorId:h.userId('agent'),expectedAccountVersion:1,commandId:randomUUID(),status:'resolved'});
  assert.equal(resolve.status,200,JSON.stringify(resolve.body));
  const feed=await h.request('agent','GET','/api/inbox/items?channel=email&filter=unread&limit=60');
  assert.equal(feed.status,200,JSON.stringify(feed.body));
  assert.ok(feed.body.items.some((r:any)=>r.id==='audit:local::email:'+arrival.id&&r.isRead===false));
  assert.equal((await h.request('agent','GET',draftPath)).body.draft.body,first.body);
  assert.equal(Number((await one("SELECT count(*) n FROM communication_events WHERE contact_id=$1 AND direction='outbound'",[person.id])).n),0);
  const {draftFocusProbe}=await import('./draft-focus-probe');
  const focus=await draftFocusProbe(h,source);
  return 'Two HTTP draft reads, first save/stale second-tab409; new incoming observation before resolving old work stays unread/actionable; no send. '+focus;
 });
 await check('AC03','Full native historical backfill is not implemented by this reader; expired cursor intentionally requires resync. Sales/GHL/provider restart and stale UI badge remain open.',async()=>{
  const {storage}=await import('../../server/storage');const account='accounts@libertybancard.com';
  await storage.setSystemSetting('gmail_oauth_email',account);
  await one("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor,last_success_at,phase7_history_complete) VALUES($1,'active','100',now(),true)",[account]);
  const {pollMailboxOnce}=await import('../../server/services/gmail-mailbox-reader');
  let fail=true,cursor='',gets=0;
  const fake={users:{
   getProfile:async()=>({data:{historyId:'100'}}),
   history:{list:async(args:any)=>{cursor=args.startHistoryId;return {data:{history:[{id:'110',messagesAdded:[{message:{id:'ac03-message'}}]}],historyId:'110'}}}},
   messages:{get:async()=>{
    gets++;if(fail)throw Object.assign(Error('Injected reader outage'),{code:503});
    return {data:{id:'ac03-message',threadId:'ac03-thread',internalDate:String(Date.now()),payload:{headers:[
     {name:'From',value:'unmatched@example.test'},
     {name:'Subject',value:'Independent lost callback recovery'},
     {name:'Message-ID',value:'<ac03@example.test>'},
    ]}}};
   }},
  }};
  const deps={getClient:async()=>({ok:true as const,gmail:fake,account})};
  const outage=await pollMailboxOnce(deps);assert.equal(outage.status,'error');
  assert.equal((await one('SELECT history_cursor FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).history_cursor,'100');
  fail=false;const recovered=await pollMailboxOnce(deps);assert.equal(recovered.status,'polled');assert.equal(cursor,'100');
  assert.equal((await one('SELECT history_cursor FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).history_cursor,'110');
  assert.equal(Number((await one('SELECT count(*) n FROM website_inbound_evidence WHERE account_email=$1 AND provider_message_id=$2',[account,'ac03-message'])).n),1);
  await pollMailboxOnce(deps);assert.ok(gets>=3);assert.equal(Number((await one('SELECT count(*) n FROM website_inbound_evidence WHERE account_email=$1 AND provider_message_id=$2',[account,'ac03-message'])).n),1);
  const expired={getClient:async()=>({ok:true as const,account,gmail:{users:{...fake.users,history:{list:async()=>{throw Object.assign(Error('Expired cursor'),{code:404})}}}}})};
  const result=await pollMailboxOnce(expired);assert.equal(result.status,'needs_resync');
  const state=await one('SELECT state,history_cursor,last_error FROM gmail_mailbox_reader_state WHERE account_email=$1',[account]);assert.equal(state.history_cursor,'110');assert.equal(state.last_error,'HISTORY_CURSOR_EXPIRED');
  assert.equal((await one("SELECT last_error FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1",[account])).last_error,'HISTORY_CURSOR_EXPIRED');
  return 'Actual Gmail poller with fake metadata transport: outage holds cursor100; next poll rereads100 and commits evidence before110; duplicate replay stays one evidence; expired404 retains110 and durably reports needs_resync in reader and mirrored health.';
 });
 await check('AC14','Production history before capture remains unavailable. This fixture tests the persisted event population/reducer and actual scoped report, not historical production balances.',async()=>{
  const {rebuildMovementReport,departmentReportBoundary}=await import('../../shared/department-report');
  const {readDepartmentReport}=await import('../../server/services/department-report');
  const {bindWorkActor}=await import('../../server/services/work-item-command');
  const user=await one('SELECT id,role,email,auth_epoch AS "authEpoch",account_version AS "accountVersion" FROM users WHERE id=$1',[h.userId('manager')]);
  const actor=bindWorkActor(user);
  await one("UPDATE crm_movement_coverage SET started_at='2026-10-01T04:00:00Z'");
  const deal=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[person.id,h.email('agent')]);
  const state=(stage:string,owner=h.email('agent'))=>({stage,owner,pipeline:'sales',recordClass:'production',archived:false});
  const sequence=[
   {at:'2026-10-31T23:59:59-04:00',kind:'baseline',before:null,after:state('New Lead')},
   {at:'2026-11-01T00:00:00-04:00',kind:'changed',before:state('New Lead'),after:state('Closed Won')},
   {at:'2026-11-01T01:30:00-04:00',kind:'changed',before:state('Closed Won'),after:state('New Lead')},
   {at:'2026-11-01T01:30:00-05:00',kind:'changed',before:state('New Lead'),after:state('Closed Won')},
   {at:'2026-11-30T18:00:00-05:00',kind:'changed',before:state('Closed Won'),after:state('Closed Won',h.email('manager'))},
   {at:'2026-12-01T00:00:00-05:00',kind:'changed',before:state('Closed Won',h.email('manager')),after:state('New Lead',h.email('manager'))},
  ];
  const ids:number[]=[];
  for(const e of sequence)ids.push(Number((await one('INSERT INTO crm_deal_movements(deal_id,recorded_at,event_kind,before_state,after_state) VALUES($1,$2,$3,$4,$5) RETURNING id',[deal.id,e.at,e.kind,JSON.stringify(e.before),JSON.stringify(e.after)])).id));
  const rows=await q('SELECT id,deal_id AS "dealId",recorded_at AS "recordedAt",event_kind AS "eventKind",before_state AS before,after_state AS after FROM crm_deal_movements WHERE id=ANY($1::bigint[])',[ids]);
  const events=rows.map(r=>({...r,id:Number(r.id),recordedAt:new Date(r.recordedAt).toISOString()}));
  const query={from:departmentReportBoundary('2026-11-01')!,to:departmentReportBoundary('2026-12-01')!,timezone:'America/New_York' as const,stage:'Closed Won',pipeline:'sales',owner:''};
  const pure=rebuildMovementReport([...events,events[2]],query);
  assert.deepEqual([pure.opening,pure.entered.length,pure.exited.length,pure.closing,pure.reconciles],[0,2,1,1,true]);
  const actual=await readDepartmentReport(actor,query);assert.ok(actual.closingIds.includes(deal.id));assert.equal(actual.reconciles,true);
  const owner=await readDepartmentReport(actor,{...query,owner:h.email('agent')});assert.ok(!owner.closingIds.includes(deal.id));assert.equal(owner.reconciles,true);
  assert.ok(actual.movements.every(m=>m.at<query.to));
  await assert.rejects(()=>q('UPDATE crm_deal_movements SET after_state=after_state WHERE id=$1',[ids[0]]),/append only/);
  return 'Persisted month-boundary baseline/win/reopen/correction/late owner events, DST repeated hour, half-open closing exclusion and duplicated reducer input reconcile opening+in-out=closing under actual report scope; ledger update refused.';
 });
 // Send-lane cases use the real warm request-specific owner, not cold campaign release.
 const {storage}=await import('../../server/storage');
 const lane=await import('../../server/services/website-email-lane-store');
 const warm=await import('../../server/services/website-email-runtime');
 const contactability=await import('../../server/services/contactability');
 const account='accounts@libertybancard.com';await storage.setSystemSetting('gmail_oauth_email',account);
 await one("UPDATE gmail_mailbox_reader_state SET state='active',last_error=NULL,last_success_at=now(),phase7_history_complete=true WHERE account_email=$1",[account]);
 const seq=await one("INSERT INTO follow_up_sequences(name,status,trigger_type,total_steps) VALUES('Independent warm target','paused','manual',2) RETURNING id");
 await one("INSERT INTO sequence_steps(sequence_id,step_order,action_type,delay_days,delay_hours,subject,body) VALUES($1,1,'email',0,0,'Independent response','<p>Thank you for your request.</p>'),($1,2,'email',3,0,'Follow up','<p>Any questions?</p>')",[seq.id]);
 const revision=await lane.createWarmRevisionFromSequence({sequenceId:seq.id,program:'requested_followup',actorId:h.userId('admin')});assert.equal(revision.ok,true,JSON.stringify(revision));
 const revisionId=(revision as any).revisionId;
 assert.equal((await lane.approveWarmRevision({revisionId,actorId:h.userId('admin')})).ok,true);
 const config=await lane.appendLaneConfigRevision({actorId:h.userId('admin'),expectedRevision:0,proposed:{status:'open',sourceProgramMap:{'website_form|estimate_form':{requested_followup:revisionId}},senderAccount:account,eligibilityStartsAt:new Date(Date.now()-60000),dailyLimit:20},gmail:{account,aliases:[]},now:new Date(Date.now()-60000)});
 assert.equal(config.ok,true,JSON.stringify(config));
 const admit=async(name:string)=>{
  const c=await createContact(name);
  const req=await one("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id,submitted_email) VALUES($1,$2,$5,'website_form','estimate_form','sales_request','test:critical','system','cro05a-v4',$5,$3,$4) RETURNING id",[randomUUID(),randomUUID(),c.id,c.email,'a'.repeat(64)]);
  const result=await lane.admitWebsiteWarmEffect({effectId:randomUUID(),effectKey:'warm_requested_followup',requestId:req.id,effectCreatedAt:new Date()});
  assert.equal(result.state,'admitted',JSON.stringify(result));
  const a=await one('SELECT * FROM website_lifecycle_admissions WHERE contact_id=$1',[c.id]);
  return {...c,requestId:req.id,admissionId:a.id};
 };
 await check('AC07','Warm requested-followup owner only. Exact-recipient cold campaign preview/release suppression-at-claim remains unexecuted.',async()=>{
  const blocked=await admit('Blocked'),control=await admit('Control');
  await one('UPDATE contacts SET do_not_contact=true WHERE id=$1',[blocked.id]);
  const sent:number[]=[];
  const result=await warm.processWebsiteWarmEnrollments({deps:{evaluateContactability:contactability.evaluateContactability,now:()=>new Date(),sendGmail:async m=>{sent.push(m.contactId!);return {success:true,outcome:'accepted',messageId:'fake-control',threadId:'control-thread'} as any}}});
  assert.ok(!sent.includes(blocked.id));assert.ok(sent.includes(control.id),JSON.stringify(result));
  assert.equal(Number((await one('SELECT count(*) n FROM website_email_send_receipts WHERE contact_id=$1',[blocked.id])).n),0);
  const refusal=await one('SELECT metadata FROM sequence_enrollments WHERE website_admission_id=$1',[blocked.admissionId]);assert.match(JSON.stringify(refusal),/CONTACTABILITY_BLOCKED|suppres|do_not_contact/i);
  return 'Real warm runtime revalidates after admission: newly DNC recipient has no transport call/receipt and recorded block, while another recipient is independently accepted by fake transport.';
 });
 await check('AC08','Warm lane acceptance-loss/receipt ownership only; campaign/SFP release and real provider inbox evidence remain open.',async()=>{
  const c=await admit('Uncertain');let attempted=0;
  const result=await warm.processWebsiteWarmEnrollments({deps:{evaluateContactability:contactability.evaluateContactability,now:()=>new Date(),sendGmail:async()=>{attempted++;throw Error('Fake provider accepted, response lost')}}});
  assert.equal(attempted,1);assert.equal(result.uncertain,1);
  const receipt=await one('SELECT * FROM website_email_send_receipts WHERE contact_id=$1',[c.id]);assert.equal(receipt.outcome,'uncertain');
  const {spawnCertificationTsx,waitForCertificationChild}=await import('../certification-child-process');
  await waitForCertificationChild(spawnCertificationTsx('scripts/qa/warm-restart-probe.ts'));
  const {applyMailboxMessage}=await import('../../server/services/gmail-mailbox-reader');
  const sentMeta={providerMessageId:'sent-evidence-'+randomUUID(),threadId:'sent-thread',labelIds:['SENT'],receivedAt:new Date(),headers:{from:account,subject:'Independent response',messageId:receipt.rfc_message_id,inReplyTo:null,references:null,autoSubmitted:null,precedence:null,xAutoreply:null,xFailedRecipients:null,contentType:null,labelIds:['SENT']}};
  assert.equal(await applyMailboxMessage(account,sentMeta as never),'applied');
  assert.equal((await one('SELECT outcome FROM website_email_send_receipts WHERE id=$1',[receipt.id])).outcome,'accepted');
  assert.equal((await one('SELECT current_step FROM sequence_enrollments WHERE website_admission_id=$1',[c.admissionId])).current_step,1);
  assert.equal(Number((await one("SELECT count(*) n FROM communication_events WHERE contact_id=$1 AND direction='outbound'",[c.id])).n),1);
  assert.equal(await applyMailboxMessage(account,sentMeta as never),'duplicate');
  assert.equal(attempted,1);
  return 'Fake acceptance then thrown response leaves uncertain receipt. Separate Node process proves restart makes zero sends. Actual Gmail Sent evidence settles once, creates one outbound event and advances one step; evidence replay is duplicate.';
 });
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
}finally{
 await h.close();assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha);
 const artifact={sha,applicationCandidate:sha,fixture:h.prefix,results,externalFetchCalls:h.externalCalls()};
 writeFileSync(process.env.CRM_QA_CRITICAL_RESULT_PATH??'docs/crm-completion/qa/critical/runtime-results.json',JSON.stringify(artifact,null,2)+'\n');
 for(const r of results)console.log(r.verdict,r.id,r.proven);
 if(results.some(r=>r.verdict==='FAIL'))process.exitCode=1;
}
