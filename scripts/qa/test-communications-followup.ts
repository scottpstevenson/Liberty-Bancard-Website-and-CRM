/** Real native owners, private DB, blocked network, metadata-only fake transport. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
let nativeMailbox:any;
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/scott-gmail')).registerScottGmailRoutes(app,{getReader:async()=>nativeMailbox,send:(async()=>{throw Error('LIVE_TRANSPORT_FORBIDDEN')}) as never});
 (await import('../../server/routes/inbox-ownership')).registerInboxOwnershipRoutes(app);
 (await import('../../server/routes/communications-workspace')).registerCommunicationsWorkspace(app);
},undefined,{backgroundProfile:'off'});
const q=async(s:string,p:unknown[]=[]) => (await h.pool.query(s,p)).rows as any[];
const one=async(s:string,p:unknown[]=[]) => (await q(s,p))[0];
try{
 await h.pool.query(readFileSync(new URL('../../migrations/0428_gmail_metadata_recovery.sql',import.meta.url),'utf8'));
 await h.pool.query(readFileSync(new URL('../../migrations/0429_exact_future_adoption.sql',import.meta.url),'utf8'));
 const {storage}=await import('../../server/storage');
 const {recoverGmailMetadata}=await import('../../server/services/communications/gmail-metadata-recovery');
 const {pollMailboxOnce}=await import('../../server/services/gmail-mailbox-reader');
 const account=h.email('admin');await storage.setSystemSetting('gmail_oauth_email',account);
 await q("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor,last_error,phase7_history_complete) VALUES($1,'needs_resync','expired','HISTORY_CURSOR_EXPIRED',false)",[account]);
 const u=await one('SELECT id,auth_epoch,account_version FROM users WHERE id=$1',[h.userId('admin')]);
 const actor={id:u.id,authEpoch:u.auth_epoch,accountVersion:u.account_version};
 let fail=true;const pages:Array<string|undefined>=[],gets:string[]=[];
 const fake={users:{
  getProfile:async()=>({data:{historyId:'200',emailAddress:account}}),
  messages:{
   list:async(args:any)=>{
    pages.push(args.pageToken);assert.equal(args.includeSpamTrash,true);
    return {data:args.pageToken?{messages:[{id:'old-2'}]}:{messages:[{id:'old-1'},{id:'missing-old'}],nextPageToken:'page-two'}};
   },
   get:async(args:any)=>{
    assert.equal(args.format,'metadata');gets.push(args.id);
    if(args.id==='missing-old')throw Object.assign(Error('Provider-confirmed missing metadata'),{code:404});
    if(fail&&args.id==='old-2')throw Error('Injected reader outage');
    return {data:{id:args.id,threadId:args.id,internalDate:String(Date.now()),payload:{headers:[
     {name:'From',value:'unknown@example.test'},
     {name:'Message-ID',value:'<'+args.id+'@example.test>'},
     {name:'Subject',value:'Recovered metadata'},
    ]}}};
   },
  },
  history:{list:async(args:any)=>{
   assert.equal(args.startHistoryId,'200');
   return {data:{history:[{id:'210',messagesAdded:[{message:{id:'arrived-during-scan'}}]}],historyId:'210'}};
  }},
 }};
 const deps={getClient:async()=>({ok:true as const,gmail:fake as any,account}),now:()=>new Date()};
 await assert.rejects(()=>recoverGmailMetadata({...actor,id:h.userId('manager')},{accountId:account,expectedVersion:0},deps));assert.equal(pages.length,0);
 const first=await recoverGmailMetadata(actor,{accountId:account,expectedVersion:0},deps);assert.equal(first.hasMore,true);assert.equal(first.readinessGranted,false);
 assert.equal((await one('SELECT phase7_history_complete FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).phase7_history_complete,false);
 await assert.rejects(()=>recoverGmailMetadata(actor,{accountId:account,expectedVersion:first.version},deps));
 assert.equal((await one('SELECT page_token FROM crm_gmail_metadata_recovery WHERE account_email=$1',[account])).page_token,'page-two');
 fail=false;const second=await recoverGmailMetadata(actor,{accountId:account,expectedVersion:first.version},deps);assert.equal(second.state,'catchup');
 assert.equal((await one('SELECT history_cursor FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).history_cursor,'200');
 assert.deepEqual(pages,[undefined,'page-two','page-two']);
 assert.equal(Number((await one("SELECT count(*) n FROM crm_communication_reviews WHERE source='gmail' AND account_id=$1 AND record_key='metadata-missing:missing-old'",[account])).n),1);
 assert.equal((await one("SELECT excluded FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1",[account])).excluded,1);
 await pollMailboxOnce(deps);const state=await one('SELECT history_cursor,phase7_history_complete,last_error FROM gmail_mailbox_reader_state WHERE account_email=$1',[account]);
 assert.equal(state.history_cursor,'210');assert.equal(state.phase7_history_complete,true);assert.equal(state.last_error,null);
 assert.equal(Number((await one('SELECT count(*) n FROM website_inbound_evidence WHERE account_email=$1',[account])).n),3);
 assert.equal((await one("SELECT last_error FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1",[account])).last_error,null);
 console.log('PASS AC03 / LB-UX-48,52: native metadata scan retains pagination on outage, resumes, captures historical receipts, catches concurrent arrival from pre-scan history anchor; readiness held until incremental catch-up; foreign principal denied.');
 // Actual native HTTP source filtering and retained domain work, no sender matching.
 const {recordCommunicationEvent}=await import('../../server/services/communication-events');
 const {upsertInboxItem}=await import('../../server/storage/inbox');
 const {randomUUID}=await import('node:crypto');
 const scott='scott@libertybancard.com';
 const person=await one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,record_class) VALUES('Native','Context','native@example.test','','Exact Company','production') RETURNING id");
 const event={contactId:person.id,channel:'email',direction:'inbound',provider:'gmail',externalMessageId:'native-linked',subject:'Same subject',metadata:{providerAccountId:scott,nativeAccountId:scott,nativeMessageId:'native-linked',nativeThreadId:'native-thread'}};
 await q("INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,reason,evidence_hash) VALUES($1,'native-linked','native-thread','reply','unapplied','TEST','qa')",[scott]);
 const canonical=await recordCommunicationEvent(event as any);assert.equal(await recordCommunicationEvent(event as any),canonical);
 const audit=await one("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','contact',$1,$2) RETURNING id",[person.id,JSON.stringify({communicationEventId:canonical})]);
 const key='audit:local::email:'+audit.id;
 const retained=await upsertInboxItem({sourceItemId:key,contactId:person.id,sourceItemType:'email',sourceBody:'Retained native work'});
 // Canonical ingestion may already have retained this source. Re-observation
 // correctly preserves human work fields; assign through the fenced command.
 const assigned=await h.request('admin','PATCH','/api/inbox/items/'+encodeURIComponent(key)+'/ownership',{
  expectedVersion:retained.version,expectedActorId:h.userId('admin'),expectedAccountVersion:1,
  commandId:randomUUID(),ownerId:h.userId('admin'),department:'sales',
 });
 assert.equal(assigned.status,200,JSON.stringify(assigned.body));
 await q('UPDATE users SET email=$1 WHERE id=$2',[scott,h.userId('admin')]);
 nativeMailbox={ok:true,account:scott,gmail:{users:{getProfile:async()=>({data:{emailAddress:scott}}),messages:{
  list:async()=>({data:{messages:[{id:'native-linked'},{id:'unlinked-same-subject'}],nextPageToken:'native-more'}}),
  get:async(args:any)=>({data:{id:args.id,threadId:'native-thread',labelIds:['INBOX','UNREAD'],internalDate:String(Date.now()),payload:{headers:[{name:'From',value:'A different address <different@example.test>'},{name:'Subject',value:'Same subject'}]}}}),
 }}}};
 const list=await h.request('admin','GET','/api/inbox/scott-gmail?owner=me&department=sales&company=Exact&state=needs_reply');
 assert.equal(list.status,200,JSON.stringify(list.body));assert.equal(list.body.items.length,1);assert.equal(list.body.items[0].id,'native-linked');assert.equal(list.body.nextPage,'native-more');
 assert.equal(list.body.items[0].context.contactId,person.id);assert.equal(list.body.items[0].context.workSourceKey,key);
 const lastInbound=list.body.items[0].context.lastReplyAt;
 for(const status of ['failed','skipped']){
  const persisted=await recordCommunicationEvent({...event,direction:'outbound',status,externalMessageId:'native-'+status,metadata:{...event.metadata,nativeMessageId:'native-'+status}} as any);
  assert.ok(persisted,'The supported '+status+' event must actually persist before testing its reply effect');
  const retained=await h.request('admin','GET','/api/inbox/scott-gmail?owner=me&state=needs_reply');
  assert.equal(retained.status,200,JSON.stringify(retained.body));assert.equal(retained.body.items.length,1,status+' must not clear Needs reply');
  assert.equal(retained.body.items[0].context.lastReplyDirection,'inbound',status+' must not become last reply');
  assert.equal(retained.body.items[0].context.lastReplyAt,lastInbound);
 }
 console.log('PASS QA LB-UX-12 regression: persisted same-thread failed and skipped outbound events preserve the inbound last reply and Needs reply under actual native HTTP filtering.');

 assert.equal((await h.request('manager','GET','/api/inbox/scott-gmail?owner=all')).status,403);
 const reviewVersion=(await h.request('admin','GET','/api/inbox/items/'+encodeURIComponent(key)+'/ownership')).body.version;
 const tasks=await Promise.all([1,2].map(()=>h.request('admin','POST','/api/inbox/items/'+encodeURIComponent(key)+'/escalate',{expectedVersion:reviewVersion,expectedActorId:h.userId('admin'),expectedAccountVersion:actor.accountVersion,commandId:'c5ef593a-092d-46c2-8b9b-85f6f7c77e32',reason:'Native exact identity review'})));
 assert.ok(tasks.every(r=>r.status===200),JSON.stringify(tasks));assert.equal(tasks[0].body.taskId,tasks[1].body.taskId);
 const all=await h.request('admin','GET','/api/inbox/scott-gmail');assert.equal(all.body.items.length,2);
 await recordCommunicationEvent({...event,direction:'outbound',status:'sent',externalMessageId:'native-accepted',metadata:{...event.metadata,nativeMessageId:'native-accepted'}} as any);
 const answered=await h.request('admin','GET','/api/inbox/scott-gmail?state=needs_reply');assert.equal(answered.status,200);assert.equal(answered.body.items.length,0,'accepted reply is a positive control');
 const context=await h.request('admin','GET','/api/inbox/scott-gmail');assert.equal(context.body.items.find((i:any)=>i.id==='native-linked').context.lastReplyDirection,'outbound');
 console.log('PASS QA LB-UX-12 positive control: sent same-thread outbound becomes the last observed reply and clears Needs reply.');

 console.log('PASS AC01 / LB-UX-12: actual Gmail list returns one exact linked native work result, preserves distinct same-subject unlinked message and pagination; two observations retain one canonical event; concurrent HTTP escalation creates one domain task; foreign role denied.');
 await (await import('./sales-native-recovery-probe')).probeNativeRecovery(h,person.id);
 await (await import('./future-adoption-probe')).probeFutureAdoption(h,actor);
 // This configuration exists only in the runner-owned Unix-socket fixture DB.
 // No inherited secrets, application flags or external provider are changed.
 const lane=await import('../../server/services/website-email-lane-store');
 const warm=await import('../../server/services/website-email-runtime');
 const {openLocalMailProvider}=await import('./fixtures/local-mail-provider');
 const {readSequenceFacts}=await import('../../server/services/communications/sequence-facts');
 const warmAccount='accounts@libertybancard.com';
 await storage.setSystemSetting('gmail_oauth_email',warmAccount);
 await q("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor,last_success_at,phase7_history_complete) VALUES($1,'active','500',now(),true)",[warmAccount]);
 const seq=await one("INSERT INTO follow_up_sequences(name,status,trigger_type,total_steps) VALUES('Local provider requested response','paused','manual',2) RETURNING id");
 await q("INSERT INTO sequence_steps(sequence_id,step_order,action_type,delay_days,delay_hours,subject,body) VALUES($1,1,'email',0,0,'Requested response','<p>Thank you for your request.</p>'),($1,2,'email',3,0,'Follow up','<p>Any questions?</p>')",[seq.id]);
 const rev=await lane.createWarmRevisionFromSequence({sequenceId:seq.id,program:'requested_followup',actorId:actor.id});assert.equal(rev.ok,true,JSON.stringify(rev));
 const warmRevision=(rev as any).revisionId;
 assert.equal((await lane.approveWarmRevision({revisionId:warmRevision,actorId:actor.id})).ok,true);
 const config=await lane.appendLaneConfigRevision({actorId:actor.id,expectedRevision:0,proposed:{status:'open',sourceProgramMap:{'website_form|estimate_form':{requested_followup:warmRevision}},senderAccount:warmAccount,eligibilityStartsAt:new Date(Date.now()-60000),dailyLimit:20},gmail:{account:warmAccount,aliases:[]},now:new Date(Date.now()-60000)});
 assert.equal(config.ok,true,JSON.stringify(config));
 const admit=async(name:string)=>{
  const c=await one("INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES($1,'Fixture',$2,'','production') RETURNING id,email",[name,randomUUID()+'@example.test']);
  const req=await one("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id,submitted_email) VALUES($1,$2,$5,'website_form','estimate_form','sales_request','test:communications','system','cro05a-v4',$5,$3,$4) RETURNING id",[randomUUID(),randomUUID(),c.id,c.email,'a'.repeat(64)]);
  const a=await lane.admitWebsiteWarmEffect({effectId:randomUUID(),effectKey:'warm_requested_followup',requestId:req.id,effectCreatedAt:new Date()});assert.equal(a.state,'admitted',JSON.stringify(a));
  return {...c,admission:(await one('SELECT id FROM website_lifecycle_admissions WHERE contact_id=$1',[c.id])).id};
 };
 const blocked=await admit('Suppressed'),uncertain=await admit('LostResponse');
 const local=await openLocalMailProvider(warmAccount);
 // Demonstrate that the local provider cannot pass a paused control. The fake
 // fixture is then configured with the send prerequisite, without a release.
 await q("INSERT INTO outbound_pause_control(state,epoch,actor,reason) SELECT 'paused',1,'fixture','private local provider fixture' WHERE NOT EXISTS(SELECT 1 FROM outbound_pause_control)");
 const denied=await local.send({to:uncertain.email,subject:'No pending receipt',contactId:uncertain.id,rfcMessageId:'<not-claimed@example.test>'});assert.equal(denied.outcome,'unsent');assert.equal(local.read().accepted.length,0);
 await q("UPDATE outbound_pause_control SET state='unpaused',epoch=epoch+1,reason='private local provider fixture only'");
 (await import('../../server/services/outbound-pause-authority')).invalidatePauseStateCache();
 await q('UPDATE contacts SET do_not_contact=true WHERE id=$1',[blocked.id]);
 const beforeReads=await one("SELECT (SELECT count(*) FROM website_email_send_receipts) receipts,(SELECT count(*) FROM provider_observations) observations,(SELECT count(*) FROM outbound_send_counters) counters");
 const facts=(await readSequenceFacts(h.pool,[seq.id])).get(seq.id);
 assert.equal(facts.unknown,0,JSON.stringify(facts));assert.equal(facts.eligibleNow,1,JSON.stringify(facts));assert.equal(facts.heldNow,1,JSON.stringify(facts));
 const afterReads=await one("SELECT (SELECT count(*) FROM website_email_send_receipts) receipts,(SELECT count(*) FROM provider_observations) observations,(SELECT count(*) FROM outbound_send_counters) counters");assert.deepEqual(afterReads,beforeReads);
 console.log('PASS LB-UX-16: real frozen warm-lane read policy observes one eligible and one newly suppressed member; zero receipt, provider-observation or counter writes.');
 const run=await warm.processWebsiteWarmEnrollments({deps:{sendGmail:(async (p: Parameters<typeof local.send>[0])=>local.send(p,true)) as any}});
 assert.equal(run.uncertain,1,JSON.stringify(run));assert.equal(local.read().accepted.length,1);assert.equal(local.read().accepted[0].to,uncertain.email);
 assert.equal(Number((await one('SELECT count(*) n FROM website_email_send_receipts WHERE contact_id=$1',[blocked.id])).n),0);
 const receipt=await one('SELECT * FROM website_email_send_receipts WHERE contact_id=$1',[uncertain.id]);assert.equal(receipt.outcome,'uncertain');
 const {spawnCertificationTsx,waitForCertificationChild}=await import('../certification-child-process');
 await waitForCertificationChild(spawnCertificationTsx('scripts/qa/warm-restart-probe.ts'));
 const reopened=await openLocalMailProvider(warmAccount,local.directory);assert.equal(reopened.read().accepted.length,1);assert.equal(reopened.read().attempts,1);
 const {applyMailboxMessage}=await import('../../server/services/gmail-mailbox-reader');
 const evidence=reopened.metadata(receipt.rfc_message_id);
 assert.equal(await applyMailboxMessage(warmAccount,evidence),'applied');assert.equal(await applyMailboxMessage(warmAccount,evidence),'duplicate');
 assert.equal((await one('SELECT outcome FROM website_email_send_receipts WHERE id=$1',[receipt.id])).outcome,'accepted');
 assert.equal((await one('SELECT current_step FROM sequence_enrollments WHERE website_admission_id=$1',[uncertain.admission])).current_step,1);
 assert.equal(reopened.read().attempts,1);
 console.log('PASS AC07/08 warm owner: durable local provider enforces pause and pending receipt, rechecks suppression, persists acceptance before response loss; separate process makes zero retries; reopened Sent ledger settles once and advances once. Cold campaign positive dispatch remains governed by CR06 and is not bypassed.');
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS zero external network attempts');
}finally{await h.close();}
