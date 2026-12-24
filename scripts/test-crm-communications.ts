/** Disposable Unix-socket PostgreSQL only. No inherited DATABASE_URL or
 * provider adapter is used. Stop and remove only the cluster created here. */
import {launchLocalPostgres16,buildLocalRehearsalEnvironment} from './local-rehearsal-core';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {CommunicationRecoveryStore} from '../server/services/communications/recovery-store';
import {nativeMessageKey,nativeThreadKey,identityCandidates,mayReadMessage,healthState,messagePopulation,workflowRuntime,upkeepDecision,type MessageObservation,type SourceHealth} from '../server/services/communications/contracts';
import {decodeQueuePage,mergeQueuePages,queueReadState} from '../client/src/lib/communication-queue';
const isolatedEnv={...buildLocalRehearsalEnvironment(),BACKGROUND_JOB_PROFILE:'off',APP_URL:'http://127.0.0.1:1',SESSION_SECRET:'synthetic-local-crm-check'};
for(const key of Object.keys(process.env))if(!(key in isolatedEnv))delete process.env[key];Object.assign(process.env,isolatedEnv);
const dir=mkdtempSync(join(tmpdir(),'crm-comms-'));
let pool:pg.Pool|undefined,cluster:Awaited<ReturnType<typeof launchLocalPostgres16>>|undefined,checks=0;
const check=(description:string,fn:()=>void)=>{fn();checks++;console.log(`PASS ${description}`);};
const event:MessageObservation={source:'gmail',accountId:'synthetic@example.invalid',providerEventId:'history-1',providerMessageId:'message-1',nativeThreadId:'thread-1',occurredAt:'2026-12-22T12:00:00Z',direction:'inbound',kind:'message',participants:['test@example.invalid'],rfcMessageId:'<one@example.invalid>'};
const health:SourceHealth={source:'gmail',accountId:event.accountId,direction:'read',permissions:['gmail.readonly'],state:'active',cursorPresent:true,cursorExpiresAt:null,lastReadAt:event.occurredAt,lastWriteAt:null,lastError:null,pending:0,failed:0,deadLetters:0,excluded:0,repairs:0,version:1};
let providerCalls=0;
const nativeFetch=globalThis.fetch;let allowedOrigin:string|null=null;
globalThis.fetch=(async(input:any,init:any)=>{if(allowedOrigin&&String(input).startsWith(allowedOrigin+'/'))return nativeFetch(input,init);providerCalls++;throw new Error('PROVIDERS_FORBIDDEN_IN_THIS_TEST');}) as typeof fetch;
try{
 check('Native keys preserve provider, mailbox and thread identity',()=>{
  assert.notEqual(nativeMessageKey(event),nativeMessageKey({...event,accountId:'other@example.invalid'}));
  assert.notEqual(nativeThreadKey(event),nativeThreadKey({...event,accountId:'other@example.invalid'}));
  assert.deepEqual(identityCandidates(event,[{...event,providerMessageId:'different',rfcMessageId:'<two@example.invalid>'}]),[]);
  assert.equal(identityCandidates(event,[{...event,source:'sales',providerMessageId:'123:1'}]).length,1);
  assert.deepEqual(identityCandidates({...event,kind:'internal_note'},[{...event,source:'sales'}]),[]);
 });
 check('Visibility requires record AND mailbox AND current grant on every surface',()=>{
  const context={role:'agent' as const,recordAllowed:true,mailboxAllowed:true,grantCurrent:true,audience:'Restricted' as const,note:false};
  assert.equal(mayReadMessage(context),true);
  for(const field of ['recordAllowed','mailboxAllowed','grantCurrent'])assert.equal(mayReadMessage({...context,[field]:false}),false);
  for(const role of ['merchant','partner'] as const){
   assert.equal(mayReadMessage({...context,role}),false);
   assert.equal(mayReadMessage({...context,role,audience:'Customer-visible',externalRecipientAllowed:true}),true);
   assert.equal(mayReadMessage({...context,role,audience:'Customer-visible',externalRecipientAllowed:true,note:true}),false);
  }
 });
 check('Workflow enabled is independent from credential and heartbeat evidence',()=>{
  const w={enabled:true,retired:false,lastRunAt:null,lastSuccessAt:null,lastOutcome:null,credentials:'expired' as const,heartbeatAt:null};
  assert.deepEqual([workflowRuntime(w,Date.now(),1000).configured,workflowRuntime(w,Date.now(),1000).runtime],['Published','Failed']);
  assert.equal(workflowRuntime({...w,credentials:'unobserved'},Date.now(),1000).runtime,'Never recorded');
  assert.equal(workflowRuntime({...w,credentials:'unobserved',heartbeatAt:new Date().toISOString()},Date.now(),60_000).runtime,'Unknown');
  assert.equal(healthState(health,Date.parse(event.occurredAt)+2000,1000),'Stale');
  assert.equal(healthState({...health,lastError:'EXPIRED'},Date.parse(event.occurredAt),1000),'Failed');
 });
 check('Two attempts, one recipient, late bounce/reply keep a single exact population',()=>{
  const f={intentId:'intent',attemptId:'one',recipientId:'r',sentAt:event.occurredAt,campaignId:1,sequenceId:2,revisionId:'v1',stepId:3,variant:'A',providerMessageId:'p1',source:'sales',observations:['accepted' as const]};
  const population=messagePopulation([f,{...f,observations:['bounced','replied']},{...f,attemptId:'two',providerMessageId:'p2'}],'2026-12-22T00:00:00Z','2026-12-23T00:00:00Z');
  assert.equal(population.attempts,2);assert.equal(population.rows.length,2);assert.equal(population.recipients,1);
  assert.equal(population.accepted,2);assert.equal(population.delivered,0);assert.equal(population.bounced,1);assert.equal(population.replied,1);
 });
 check('Upkeep refuses stale versions, protected fields, foreign owners and loops',()=>{
  const change={field:'lastTouchAt',sourceVersion:2,currentVersion:1,ambiguous:false,sourceOwner:'ingestion',fieldOwner:'ingestion',paused:false,commandId:'one'};
  assert.equal(upkeepDecision(change),'allowed');assert.equal(upkeepDecision({...change,field:'optOut'}),'review');
  assert.equal(upkeepDecision({...change,field:'stage'}),'review');assert.equal(upkeepDecision({...change,sourceVersion:1}),'stale');
  assert.equal(upkeepDecision({...change,originCommandId:'one'}),'feedback_loop');assert.equal(upkeepDecision({...change,paused:true}),'paused');
  assert.equal(upkeepDecision({...change,ambiguous:true}),'review');
 });
 check('Failed/denied/partial reads never render successful-empty, including stale cache',()=>{
  const input={loading:false,failed:false,denied:false,count:0,filtered:false,complete:true,hasMore:false};
  assert.equal(queueReadState(input),'empty');assert.equal(queueReadState({...input,failed:true}),'unavailable');
  assert.equal(queueReadState({...input,denied:true,count:5}),'denied');assert.equal(queueReadState({...input,failed:true,count:5}),'stale');
  assert.equal(queueReadState({...input,complete:false}),'degraded');assert.equal(queueReadState({...input,hasMore:true}),'pending');
  assert.equal(queueReadState({...input,filtered:true}),'no-match');
  const gmail=decodeQueuePage('gmail',{items:[{id:'same',from:'a@example.invalid',subject:'Same',receivedAt:event.occurredAt,unread:true}],nextPage:null});
  const sales=decodeQueuePage('sales',{items:[{id:'same',from:'a@example.invalid',subject:'Same',receivedAt:event.occurredAt,unread:true}],nextPage:null});
  assert.equal(mergeQueuePages([gmail,gmail,sales]).length,2);
  assert.throws(()=>decodeQueuePage('gmail',{items:[],nextPage:123}));
 });
 const {parseWorklistQuery,matchesWorklist,projectionSource}=await import('../shared/inbox-worklist');
 const {decodeConversationFilter,conversationFilterParams}=await import('../client/src/lib/conversation-source-filter');
 check('LB-UX-12 source/work filter contract preserves source IDs and exact assigned/unassigned/team/company scope',()=>{
  const a={id:'audit:local::email:1',channel:'email',contactId:1,companyName:'Synthetic Company',work:{ownerId:'rep-a',department:'sales'}};
  const b={...a,id:'ghl:test::message:1',work:{ownerId:'rep-b',department:'support'}};
  assert.equal(projectionSource(a),'email_audit');assert.equal(projectionSource(b),'ghl_email');
  assert.equal(matchesWorklist(a,parseWorklistQuery({source:'email_audit',owner:'me'}),'rep-a'),true);
  assert.equal(matchesWorklist(b,parseWorklistQuery({source:'email_audit'}),'rep-a'),false);
  assert.equal(matchesWorklist(b,parseWorklistQuery({owner:'me'}),'rep-a'),false);
  assert.equal(matchesWorklist({...a,work:undefined},parseWorklistQuery({owner:'unassigned'}),'rep-a'),false);
  assert.equal(matchesWorklist({...a,work:{...a.work,ownerId:null}},parseWorklistQuery({owner:'unassigned'}),'rep-a'),true);
  assert.equal(matchesWorklist(a,parseWorklistQuery({owner:'team',department:'sales',company:'synthetic'}),'rep-a'),true);
  assert.equal(matchesWorklist(b,parseWorklistQuery({owner:'team',department:'sales'}),'rep-a'),false);
  assert.equal(matchesWorklist(a,parseWorklistQuery({companyId:'7'}),'rep-a',new Set([1])),true);
  assert.equal(matchesWorklist(a,parseWorklistQuery({companyId:'8'}),'rep-a',new Set()),false);
  assert.throws(()=>parseWorklistQuery({source:['email_audit','ghl_sms']}));
  const selected=decodeConversationFilter(JSON.stringify({source:'ghl_sms',owner:'team',department:'sales',filter:'needs_reply',company:'Synthetic'}))!;
  assert.equal(conversationFilterParams(selected).get('source'),'ghl_sms');assert.equal(conversationFilterParams(selected).get('filter'),'needs_reply');
  assert.equal(decodeConversationFilter('{bad'),undefined);assert.equal(decodeConversationFilter('{"owner":"team"}'),undefined);
 });
 cluster=await launchLocalPostgres16();
 pool=new pg.Pool({host:cluster.socket.realpath,port:cluster.port,user:process.env.USER,database:'postgres',max:4});
 await pool.query(`CREATE TABLE users(id text PRIMARY KEY,email text,agent_id text,role text,auth_epoch integer,account_version integer,account_state text);
  CREATE TABLE communication_events(id serial PRIMARY KEY,contact_id integer,direction text,channel text,status text);
  CREATE TABLE contacts(id serial PRIMARY KEY,last_contacted_at timestamp,last_contact_channel text,updated_at timestamp DEFAULT now(),archived_at timestamp,record_class text DEFAULT 'production',email_opt_out boolean DEFAULT true);
  CREATE TABLE synthetic_effects(receipt_id uuid PRIMARY KEY,amount integer);`);
 await pool.query(readFileSync(new URL('../migrations/0420_communications_recovery.sql',import.meta.url),'utf8'));
 await pool.query(readFileSync(new URL('../migrations/0420_communications_recovery.sql',import.meta.url),'utf8'));
 await pool.query(`INSERT INTO users(id,email,role,auth_epoch,account_version,account_state) VALUES('admin','synthetic@example.invalid','admin',1,1,'active'),('rep-a',NULL,'agent',1,1,'active'),('rep-b',NULL,'agent',1,1,'active'),('other-admin','unrelated@example.invalid','admin',1,1,'active');
  INSERT INTO crm_communication_accounts(source,account_id,direction,permissions,state) VALUES('gmail','synthetic@example.invalid','read','["gmail.readonly"]','active');`);
 const store=new CommunicationRecoveryStore(pool),actor={id:'admin',authEpoch:1,accountVersion:1};
 await assert.rejects(()=>store.ingest(event,{verified:false}));
 const receipt=await store.ingest(event,{verified:true});
 const duplicate=await store.ingest({...event},{verified:true});
 assert.equal(duplicate.receiptId,receipt.receiptId);
 await assert.rejects(()=>store.ingest({...event,nativeThreadId:'changed'},{verified:true}));
 assert.equal((await pool.query('SELECT count(*)::int n FROM crm_communication_receipts')).rows[0].n,1);
 checks++;console.log('PASS verified receipt commits once and divergent replay conflicts');
 await assert.rejects(()=>store.checkpoint('gmail',event.accountId,1,'cursor-2',new Date(Date.now()+1000)));
 assert.equal((await store.projectOne(async tx=>{await tx.query('INSERT INTO synthetic_effects VALUES($1,1)',[receipt.receiptId]);throw new Error('crash');})).status,'failed');
 assert.equal((await pool.query('SELECT count(*)::int n FROM synthetic_effects')).rows[0].n,0);
 await pool.query(`UPDATE crm_communication_outbox SET next_attempt_at=now()-interval '1 second'`);
 const restarted=new CommunicationRecoveryStore(pool);
 assert.equal((await restarted.projectOne(async tx=>{await tx.query('INSERT INTO synthetic_effects VALUES($1,1)',[receipt.receiptId]);})).status,'applied');
 assert.equal((await restarted.projectOne(async()=>{throw new Error('duplicate effect');})).status,'idle');
 await store.checkpoint('gmail',event.accountId,1,'cursor-2',new Date(Date.now()+1000));
 await assert.rejects(()=>store.checkpoint('gmail',event.accountId,1,'old-cursor',new Date()));
 checks++;console.log('PASS effect rollback, restart, exact local replay and checkpoint CAS');
 await assert.rejects(()=>store.health({...actor,id:'rep-b'}));
 assert.equal((await store.health({...actor,id:'other-admin'})).length,0);
 await assert.rejects(()=>store.reviews({...actor,id:'other-admin'},'gmail',event.accountId));
 const command={commandId:randomUUID(),source:'gmail',accountId:event.accountId,expectedVersion:2,operation:'pause',reason:'Synthetic recovery test'};
 assert.equal((await store.command(actor,command)).version,3);
 assert.equal((await store.command(actor,command)).replayed,true);
 await assert.rejects(()=>store.command(actor,{...command,reason:'Changed intent'}));
 await pool.query(`UPDATE users SET account_version=2 WHERE id='admin'`);
 await assert.rejects(()=>store.command(actor,command));
 assert.equal((await pool.query('SELECT count(*)::int n FROM crm_communication_audit')).rows[0].n,1);
 checks++;console.log('PASS local command receipts, payload conflict and revocation before replay');



 await pool.query(`INSERT INTO crm_communication_accounts(source,account_id,direction,permissions,state) VALUES('sales','sales@example.invalid','read','[]','active')`);
 const uncertain=await store.ingest({...event,source:'sales',accountId:'sales@example.invalid',providerEventId:'uncertain-1',providerMessageId:'123:1',direction:'outbound',kind:'delivery',intentId:'held-intent',delivery:'uncertain'},{verified:true});
 const salesObservation=await store.ingest({...event,source:'sales',accountId:'sales@example.invalid',providerEventId:'observation-2',providerMessageId:'123:2'},{verified:true});
 assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_reviews WHERE kind='uncertain_send'`)).rows[0].n,1);
 assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_reviews WHERE kind='identity'`)).rows[0].n,1);
 // Out-of-order timestamps retain separate receipts and enter local effects;
 // repeated failures dead-letter one receipt rather than dropping evidence.
 for(let i=0;i<5;i++){
  await pool.query(`UPDATE crm_communication_outbox SET next_attempt_at=now()-interval '1 second' WHERE receipt_id=$1`,[uncertain.receiptId]);
  await store.projectOne(async()=>{throw new Error('synthetic projection failure');},new Date(Date.now()+1000));
 }
 // Pick the target explicitly; if another eligible receipt was selected, finish
 // its projection and drive the uncertain receipt to the retained dead letter.
 await pool.query(`UPDATE crm_communication_outbox SET state='applied' WHERE receipt_id=$1`,[salesObservation.receiptId]);
 for(let i=0;i<5;i++){
  await pool.query(`UPDATE crm_communication_outbox SET next_attempt_at=now()-interval '1 second' WHERE receipt_id=$1`,[uncertain.receiptId]);
  await store.projectOne(async()=>{throw new Error('synthetic projection failure');},new Date(Date.now()+1000));
 }
 assert.equal((await pool.query(`SELECT state FROM crm_communication_outbox WHERE receipt_id=$1`,[uncertain.receiptId])).rows[0].state,'dead_letter');
 await pool.query(`UPDATE users SET account_version=1 WHERE id='admin'`);
 await store.command(actor,{commandId:randomUUID(),source:'sales',accountId:'sales@example.invalid',expectedVersion:1,operation:'retry_projection',targetId:uncertain.receiptId,reason:'Synthetic local replay'});
 assert.equal((await pool.query(`SELECT state FROM crm_communication_outbox WHERE receipt_id=$1`,[uncertain.receiptId])).rows[0].state,'pending');
 checks++;console.log('PASS identity ambiguity and uncertain-send review; bounded failures retain dead letter and local-only replay');
 // Only source-linked deterministic upkeep runs. The protected opt-out remains
 // set throughout preview, apply, replay, pause and rollback.
 await pool.query(readFileSync(new URL('../migrations/0422_communication_upkeep.sql',import.meta.url),'utf8'));
 await pool.query(`UPDATE crm_communication_accounts SET state='active' WHERE source='gmail';
  INSERT INTO crm_communication_upkeep_policy(source,account_id,field,enabled) VALUES('gmail','synthetic@example.invalid','last_contacted_at',true);
  INSERT INTO contacts DEFAULT VALUES;
  INSERT INTO communication_events(contact_id,direction,channel,status) VALUES(1,'inbound','email','received');`);
 await pool.query(`INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id) VALUES($1,1,'synthetic-fixture',$2)`,[receipt.receiptId,randomUUID()]);
 const {applyCommunicationUpkeep,undoCommunicationUpkeep}=await import('../server/services/communications/upkeep');
 const upkeep={commandId:randomUUID(),receiptId:receipt.receiptId,expectedSourceVersion:3,dryRun:true};
 assert.equal((await applyCommunicationUpkeep(pool,upkeep)).status,'preview');
 assert.equal((await pool.query('SELECT last_contacted_at FROM contacts')).rows[0].last_contacted_at,null);
 assert.equal((await applyCommunicationUpkeep(pool,{...upkeep,dryRun:false})).status,'applied');
 assert.equal((await pool.query(`SELECT to_char(last_contacted_at,'YYYY-MM-DD HH24:MI:SS') at FROM contacts`)).rows[0].at,'2026-12-22 12:00:00');
 assert.equal((await applyCommunicationUpkeep(pool,{...upkeep,dryRun:false})).replayed,true);
 assert.equal((await pool.query('SELECT email_opt_out FROM contacts')).rows[0].email_opt_out,true);
 await undoCommunicationUpkeep(pool,upkeep.commandId);
 assert.equal((await pool.query('SELECT last_contacted_at FROM contacts')).rows[0].last_contacted_at,null);
 const again={...upkeep,commandId:randomUUID(),dryRun:false};
 await applyCommunicationUpkeep(pool,again);
 await pool.query(`UPDATE contacts SET last_contacted_at='2026-12-23',updated_at=clock_timestamp() WHERE id=1`);
 await assert.rejects(()=>undoCommunicationUpkeep(pool!,again.commandId));
 assert.equal((await applyCommunicationUpkeep(pool,{...again,commandId:randomUUID()})).status,'no_change');
 await pool.query(`UPDATE crm_communication_accounts SET state='paused' WHERE source='gmail'`);
 assert.equal((await applyCommunicationUpkeep(pool,{...again,commandId:randomUUID()})).status,'paused');
 checks++;console.log('PASS upkeep dry-run/apply/replay/pause/undo; newer local touch and opt-out preserved');
 // Build only the actual columns used by the paired revision service, from the
 // current Drizzle definitions. These are disposable fixtures, not a claim
 // that the coordinator's complete migration chain was rehearsed.
 const schema=await import('../shared/schema');
 const {getTableConfig,PgDialect}=await import('drizzle-orm/pg-core');
 const {SQL}=await import('drizzle-orm');
 const dialect=new PgDialect();
 for(const table of [schema.campaigns,schema.campaignSteps,schema.followUpSequences,schema.sequenceSteps,schema.auditLogs,schema.campaignPreviews,schema.campaignPreviewMembers,schema.consentSubjects,schema.consentSubjectChannelStates,schema.consentSubjectGlobalSuppressions,schema.tasks,schema.taskAuthorityEvents]){
  const config=getTableConfig(table);
  const columns=config.columns.map(c=>{
   let definition=`"${c.name}" ${c.getSQLType()}${c.primary?' PRIMARY KEY':''}${c.notNull?' NOT NULL':''}`;
   if(c.default!==undefined){
    const value=c.default instanceof SQL?dialect.sqlToQuery(c.default).sql:typeof c.default==='string'?`'${c.default.replaceAll("'","''")}'`:typeof c.default==='object'?(c.getSQLType().endsWith('[]')?"'{}'":"'"+JSON.stringify(c.default).replaceAll("'","''")+"'::jsonb"):JSON.stringify(c.default);
    definition+=` DEFAULT ${value}`;
   }
   return definition;
  });
  await pool.query(`CREATE TABLE "${config.name}" (${columns.join(',')})`);
 }
 await pool.query(`CREATE TABLE sfp_campaign_package_versions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),package_key text,vertical text,campaign_id integer,campaign_name text,
  sequence_id integer,sequence_name text,sequence_family text,content_hash text,lifecycle_state text,actor_id text,notes text,created_at timestamptz DEFAULT now());
  CREATE TABLE sequence_enrollments(id serial PRIMARY KEY,sequence_id integer,current_step integer,status text,next_action_at timestamp,contact_id integer DEFAULT 1,created_at timestamp DEFAULT (now() AT TIME ZONE 'UTC'),website_admission_id integer,metadata jsonb);
  INSERT INTO campaigns(name,status,total_steps,created_by) VALUES('Synthetic original','active',3,'admin');
  INSERT INTO follow_up_sequences(name,status,total_steps,sequence_family) VALUES('Synthetic original','active',3,'synthetic');
  INSERT INTO sequence_enrollments(sequence_id,current_step,status) VALUES(1,2,'active');
  INSERT INTO campaign_steps(campaign_id,step_order,step_type,subject,body_template) VALUES(1,1,'initial_outreach','Original','Original message');
  INSERT INTO sequence_steps(sequence_id,step_order,action_type,subject,body) VALUES(1,1,'email','Original','Original message');
  UPDATE users SET account_version=1 WHERE id='admin';`);
 await pool.query(readFileSync(new URL('../migrations/0421_campaign_future_revisions.sql',import.meta.url),'utf8'));
 await pool.query(readFileSync(new URL('../migrations/0424_future_revision_review.sql',import.meta.url),'utf8'));
 await pool.query(readFileSync(new URL('../migrations/0427_reviewed_exact_audience.sql',import.meta.url),'utf8'));
 process.env.DATABASE_URL=`postgresql:///postgres?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}&user=${encodeURIComponent(process.env.USER??'matt')}`;
 await pool.query(readFileSync(new URL('../migrations/0429_exact_future_adoption.sql',import.meta.url),'utf8'));
 const runtime=await import('../server/db');
 try{
  const {computeLivePackageContentHash}=await import('../server/services/cro03/sfp-campaign-packages');
  const {createFutureCampaignRevision}=await import('../server/services/communications/future-revision');
  const contentHash=await computeLivePackageContentHash(runtime.db,1,1);
  const versionId=randomUUID();
  await pool.query(`INSERT INTO sfp_campaign_package_versions(id,package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id)
    VALUES($1,'sfp.restaurant.v1','Restaurant',1,'Synthetic original',1,'Synthetic original','synthetic',$2,'current','admin')`,[versionId,contentHash]);
  const before=(await pool.query(`SELECT json_build_object('campaigns',(SELECT json_agg(c) FROM campaigns c),'steps',(SELECT json_agg(c) FROM campaign_steps c),'sequence',(SELECT json_agg(s) FROM follow_up_sequences s),'sequence_steps',(SELECT json_agg(s) FROM sequence_steps s),'memberships',(SELECT json_agg(e) FROM sequence_enrollments e)) snapshot`)).rows[0].snapshot;
  const input={commandId:randomUUID(),packageKey:'sfp.restaurant.v1',expectedVersionId:versionId,expectedContentHash:contentHash,name:'Synthetic future v2',
   setup:{goal:'Start a useful conversation',offer:'A reviewed statement comparison',senderPolicy:'sfp_cold',channel:'email',timezonePolicy:'dispatch_policy',stopRules:{reply:true,optOut:true,bounce:true}},
   touches:[{subject:'A simple question',body:'Hello {{firstName}}, would a brief conversation be useful?',delayDays:0},
    {subject:'Following up',body:'Hello {{firstName}}, may I share a little more information?',delayDays:3},
    {subject:'Closing the loop',body:'Hello {{firstName}}, thank you for considering this. Please reply if helpful.',delayDays:5}]};
  const future=await createFutureCampaignRevision(actor,input);
  assert.equal(future.providerEffects,0);assert.notEqual(future.campaignId,1);assert.notEqual(future.sequenceId,1);
  assert.equal((await createFutureCampaignRevision(actor,input)).replayed,true);
  await assert.rejects(()=>createFutureCampaignRevision(actor,{...input,name:'Changed retry'}));
  await assert.rejects(()=>createFutureCampaignRevision({...actor,id:'rep-b'},{...input,commandId:randomUUID()}));
  assert.equal((await pool.query('SELECT status FROM campaigns WHERE id=$1',[future.campaignId])).rows[0].status,'draft');
  assert.equal((await pool.query('SELECT status FROM follow_up_sequences WHERE id=$1',[future.sequenceId])).rows[0].status,'paused');
  const after=(await pool.query(`SELECT json_build_object('campaigns',(SELECT json_agg(c) FROM campaigns c WHERE id=1),'steps',(SELECT json_agg(c) FROM campaign_steps c WHERE campaign_id=1),'sequence',(SELECT json_agg(s) FROM follow_up_sequences s WHERE id=1),'sequence_steps',(SELECT json_agg(s) FROM sequence_steps s WHERE sequence_id=1),'memberships',(SELECT json_agg(e) FROM sequence_enrollments e)) snapshot`)).rows[0].snapshot;
  assert.deepEqual(after,before);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_campaign_future_revisions`)).rows[0].n,1);
  checks++;console.log('PASS future v2 creates draft/paused paired content; v1 steps and active enrollment unchanged; retries fenced');
  const {reviewFutureRevision,readFutureRevisions}=await import('../server/services/communications/revision-review');
  const {computeTargetingHash}=await import('../server/services/campaign-engine');
  const {eq:equal}=await import('drizzle-orm');
  const [futureCampaign]=await runtime.db.select().from(schema.campaigns).where(equal(schema.campaigns.id,future.campaignId));
  const futureSteps=await runtime.db.select().from(schema.campaignSteps).where(equal(schema.campaignSteps.campaignId,future.campaignId));
  const futurePackage=(await pool.query('SELECT content_hash FROM sfp_campaign_package_versions WHERE id=$1',[future.packageVersionId])).rows[0];
  const previewId=(await pool.query(`INSERT INTO campaign_previews(campaign_id,status,targeting_hash,eligible_count,expires_at)
    VALUES($1,'done',$2,0,(now() AT TIME ZONE 'UTC')+interval '1 hour') RETURNING id`,[future.campaignId,computeTargetingHash(futureCampaign,futureSteps)])).rows[0].id;
  const approval={commandId:randomUUID(),revisionId:future.revisionId,expectedContentHash:futurePackage.content_hash,expectedCampaignRevision:1,previewId,confirm:'APPROVE CONTENT ONLY'};
  await assert.rejects(()=>reviewFutureRevision(actor,{...approval,previewId:999999}));
  const {commandSequence}=await import('../server/services/sequence-command');
  const sequenceFields={commandId:randomUUID(),expectedVersion:1,expectedActorId:actor.id,expectedAccountVersion:1};
  await assert.rejects(()=>commandSequence(actor,future.sequenceId,'toggle',sequenceFields));
  await assert.rejects(()=>commandSequence(actor,future.sequenceId,'edit',{...sequenceFields,commandId:randomUUID()},{name:'Forbidden mutable future'}));
  const reviewed=await reviewFutureRevision(actor,approval);
  assert.equal(reviewed.releaseEligible,false);assert.equal((await reviewFutureRevision(actor,approval)).replayed,true);
  assert.equal((await pool.query('SELECT approved_revision,status FROM campaigns WHERE id=$1',[future.campaignId])).rows[0].approved_revision,null);
  assert.equal((await readFutureRevisions(actor,'sfp.restaurant.v1'))[0].reviewCurrent,true);
  await pool.query(`UPDATE campaign_steps SET subject='Unreviewed drift' WHERE campaign_id=$1 AND step_order=1`,[future.campaignId]);
  await assert.rejects(()=>reviewFutureRevision(actor,{...approval,commandId:randomUUID()}));
  assert.equal((await readFutureRevisions(actor,'sfp.restaurant.v1'))[0].reviewCurrent,false);
  checks++;console.log('PASS future content approval binds stored setup/version/real audience preview; drift blocks approval; launch remains unapproved');

  await pool.query(`CREATE TABLE outbound_send_log(id serial PRIMARY KEY,sequence_id integer,channel text,sent_at timestamptz);
    INSERT INTO outbound_send_log(sequence_id,channel,sent_at) VALUES(1,'email_smtp','2026-12-22'),(1,'email_gmail','2026-12-22'),(1,'email_ghl',NULL),(1,'sms','2026-12-22');`);
  const {readSequenceFacts}=await import('../server/services/communications/sequence-facts');
  const facts=await readSequenceFacts(pool,[1]);
  assert.equal(facts.get(1).historicalEnrollments,1);assert.equal(facts.get(1).acceptedAttempts,2);assert.equal(facts.get(1).eligibleNow,0);assert.equal(facts.get(1).heldNow,1);
  checks++;console.log('PASS sequence accepted-attempt census covers real email transports without inferring eligibility');
  await pool.query(`CREATE TABLE workflows(id serial PRIMARY KEY,enabled boolean,retired_at timestamp,actions jsonb,trigger_config jsonb);
    CREATE TABLE system_settings(key text PRIMARY KEY,value jsonb);
    CREATE TABLE workflow_runs(id serial PRIMARY KEY,workflow_id integer,created_at timestamp,completed_at timestamp,status text,log jsonb);
    INSERT INTO workflows(enabled) VALUES(true),(true),(true);
    INSERT INTO workflow_runs(workflow_id,created_at,completed_at,status,log) VALUES
      (1,'2026-12-22 12:00:00','2026-12-22 12:01:00','completed','[]'),
      (2,'2026-12-22 12:00:00',NULL,'failed','[{"status":"failed","step":1}]'),
      (3,'2026-12-22 12:00:00','2026-12-22 12:02:00','completed','[{"status":"failed","step":1},{"status":"completed","step":1}]');`);
  const {readWorkflowObservations}=await import('../server/services/communications/workflow-observation');
  const observations=await readWorkflowObservations();
  assert.equal(observations.get(1)?.runtime,'Never recorded');assert.equal(observations.get(2)?.runtime,'Failed');
  assert.equal(observations.get(1)?.lastSuccessAt,'2026-12-22T12:01:00.000Z');
  assert.equal(observations.get(3)?.runtime,'Never recorded');assert.equal(observations.get(3)?.lastSuccessAt,'2026-12-22T12:02:00.000Z');
  checks++;console.log('PASS SQL workflow history keeps never recorded and failed runtime states distinct');
  await pool.query(`ALTER TABLE communication_events ADD COLUMN provider text,ADD COLUMN external_message_id text,ADD COLUMN ghl_message_id text,
    ADD COLUMN metadata jsonb,ADD COLUMN created_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),ADD COLUMN updated_at timestamp,
    ADD COLUMN deal_id integer,ADD COLUMN subject text,ADD COLUMN body text,ADD COLUMN sent_by text,ADD COLUMN intent_classification text,
    ADD COLUMN intent_confidence numeric,ADD COLUMN automation_stopped boolean,ADD COLUMN automation_stop_reason text,ADD COLUMN receipt_key text UNIQUE;
    CREATE TABLE website_inbound_evidence(id serial PRIMARY KEY,account_email text,provider_message_id text,thread_id text,rfc_message_id text,kind text,state text,received_at timestamptz,created_at timestamptz DEFAULT now());
    CREATE TABLE ghl_provider_event_receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_key text,event_type text,location_id text,remote_event_id text,event_at timestamptz,received_at timestamp DEFAULT (now() AT TIME ZONE 'UTC'));`);
  const legacyId=(await pool.query(`INSERT INTO communication_events(contact_id,direction,channel,status,provider,external_message_id,metadata)
    VALUES(1,'inbound','email','received','gmail','historical-message','{"nativeAccountId":"legacy@example.invalid"}') RETURNING id`)).rows[0].id;
  await pool.query(readFileSync(new URL('../migrations/0423_native_communication_recovery.sql',import.meta.url),'utf8'));
  await pool.query(readFileSync(new URL('../migrations/0425_native_projection_completion.sql',import.meta.url),'utf8'));
  await pool.query(`UPDATE communication_events SET receipt_key=receipt_key WHERE id=$1`,[legacyId]);
  await pool.query(`UPDATE communication_events SET metadata=metadata||'{"laterObservation":true}'::jsonb WHERE id=$1`,[legacyId]);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_receipts WHERE provider_event_id=$1`,[`canonical:${legacyId}`])).rows[0].n,1);
  await pool.query(`INSERT INTO crm_communication_accounts(source,account_id,owner_user_id,direction,state) VALUES('gmail','native@example.invalid','admin','read','active')`);
  const {recordInboundEventInTx}=await import('../server/services/communication-events');
  const {sql}=await import('drizzle-orm');
  let nativeEventId=0;
  await runtime.db.transaction(async tx=>{
    const evidence=await tx.execute(sql`INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,received_at)
      VALUES('native@example.invalid','native-message','native-thread','reply','applied','2026-12-22T12:00:00Z') RETURNING id`);
    nativeEventId=await recordInboundEventInTx(tx as never,{contactId:1,channel:'email',provider:'gmail',externalMessageId:'native-message',
      metadata:{providerAccountId:'fingerprint-not-mailbox',websiteLifecycle:{evidenceId:Number(evidence.rows[0].id)}},occurredAt:new Date('2026-12-22T12:00:00Z')});
  });
  await pool.query(`INSERT INTO crm_communication_upkeep_policy(source,account_id,field,enabled) VALUES('gmail','native@example.invalid','last_contacted_at',true)`);
  await store.processLocal(actor,{commandId:randomUUID(),source:'gmail',accountId:'native@example.invalid',expectedVersion:1,limit:10});
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_reviews WHERE account_id='native@example.invalid' AND kind='field_conflict'`)).rows[0].n,1);
  const native=(await pool.query(`SELECT r.id,o.state,l.canonical_event_id FROM crm_communication_receipts r JOIN crm_communication_outbox o ON o.receipt_id=r.id
    JOIN crm_communication_identity_links l ON l.observation_id=r.id WHERE r.account_id='native@example.invalid'`)).rows;
  assert.equal(native.length,2);assert(native.every(row=>row.state==='applied'&&row.canonical_event_id===nativeEventId));
  await assert.rejects(()=>runtime.db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES('rolled-back','InboundMessage','test-location','ghl-native')`);
    throw new Error('synthetic crash before native receipt commit');
  }));
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_receipts WHERE provider_event_id='rolled-back'`)).rows[0].n,0);
  await pool.query(`INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES('durable-ghl','InboundMessage','test-location','ghl-native')`);
  const projectCommand={commandId:randomUUID(),source:'ghl',accountId:'test-location',expectedVersion:1,limit:10};
  assert.equal((await store.processLocal(actor,projectCommand)).receipts.length,1);
  assert.equal((await store.processLocal(actor,projectCommand)).replayed,true);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_reviews WHERE source='ghl' AND reason='CANONICAL_MESSAGE_LINK_REQUIRED'`)).rows[0].n,1);
  checks++;console.log('PASS native Gmail/canonical writer transaction links durable recovery; GHL rollback and real local projector retain repair work');
  await pool.query(`CREATE TABLE live_chats(id serial PRIMARY KEY,contact_id integer);
    CREATE TABLE live_chat_messages(id serial PRIMARY KEY,chat_id integer,sender_type text,sender_name text,content text,created_at timestamp DEFAULT (now() AT TIME ZONE 'UTC'));
    CREATE TABLE inbound_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),caller_scope text,source_category text,source_received_at timestamptz DEFAULT now(),contact_id integer);
    INSERT INTO live_chats(contact_id) VALUES(1);`);
  await pool.query(readFileSync(new URL('../migrations/0426_first_party_recovery.sql',import.meta.url),'utf8'));
  const {storage}=await import('../server/storage');
  await storage.createLiveChatMessage({chatId:1,senderType:'visitor',senderName:'Synthetic visitor',content:'Local fixture chat'});
  await pool.query(`INSERT INTO inbound_requests(caller_scope,source_category,contact_id) VALUES('public:fixture','website_form',1),('internal:fixture','website_form',1)`);
  await store.processLocal(actor,{commandId:randomUUID(),source:'site_chat',accountId:'first_party:site_chat',expectedVersion:1,limit:10});
  await store.processLocal(actor,{commandId:randomUUID(),source:'form',accountId:'first_party:website_forms',expectedVersion:1,limit:10});
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_native_links`)).rows[0].n,2);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_receipts WHERE source='form' AND account_id='first_party:website_forms' AND kind='form_activity'`)).rows[0].n,1);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_receipts WHERE payload::text LIKE '%Local fixture chat%'`)).rows[0].n,0);
  checks++;console.log('PASS real site-chat storage and public form writes retain native links without copying bodies or treating internal intake as customer messages');
  const {mirrorNativeReadCheckpoint}=await import('../server/services/communications/native-checkpoint');
  await pool.query(`UPDATE crm_communication_accounts SET state='paused' WHERE source='gmail' AND account_id='native@example.invalid'`);
  await runtime.db.transaction(tx=>mirrorNativeReadCheckpoint(tx,'gmail','native@example.invalid',{cursor:'history-verified',lastSuccessAt:'2026-12-23T12:00:00Z',lastError:null}));
  const checkpoint=(await pool.query(`SELECT cursor,state FROM crm_communication_accounts WHERE source='gmail' AND account_id='native@example.invalid'`)).rows[0];
  assert.deepEqual(checkpoint,{cursor:'history-verified',state:'paused'});
  await assert.rejects(()=>runtime.db.transaction(async tx=>{await mirrorNativeReadCheckpoint(tx,'gmail','native@example.invalid',{cursor:'must-roll-back',lastSuccessAt:null,lastError:'TEST_ERROR'});throw new Error('native checkpoint rollback');}));
  assert.equal((await pool.query(`SELECT cursor FROM crm_communication_accounts WHERE source='gmail' AND account_id='native@example.invalid'`)).rows[0].cursor,'history-verified');
  checks++;console.log('PASS native checkpoint mirror rolls back with source transaction and preserves local pause');

  // The real task owner reads the current contact contract; add its remaining
  // columns to this focused fixture, retaining the existing protected values.
  const contactColumns=(await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name='contacts'`)).rows.map(r=>r.column_name);
  for(const column of getTableConfig(schema.contacts).columns){if(!contactColumns.includes(column.name))await pool.query(`ALTER TABLE contacts ADD COLUMN "${column.name}" ${column.getSQLType()}`);}
  await pool.query(`CREATE UNIQUE INDEX comm_fixture_task_event ON task_authority_events(task_id,event_key);
    CREATE UNIQUE INDEX comm_fixture_task_command ON tasks(command_key) WHERE command_key IS NOT NULL;
    UPDATE crm_communication_accounts SET state='active' WHERE source='gmail' AND account_id='synthetic@example.invalid';`);
  await applyCommunicationUpkeep(pool,{...again,commandId:randomUUID()});
  const conflict=(await pool.query(`SELECT id,version FROM crm_communication_reviews WHERE source='gmail' AND account_id='synthetic@example.invalid' AND kind='field_conflict' AND state='open'`)).rows[0];
  assert(conflict);
  const {commandCommunicationReview}=await import('../server/services/communications/review-commands');
  const command={commandId:randomUUID(),source:'gmail',accountId:'synthetic@example.invalid',expectedVersion:3,reviewId:conflict.id,expectedReviewVersion:conflict.version,operation:'reapply_source',reason:'Synthetic reviewed conflict'};
  await assert.rejects(()=>commandCommunicationReview(pool!,actor,command));
  const prepared=await commandCommunicationReview(pool,actor,{...command,commandId:randomUUID(),operation:'prepare_task'});
  const preparedAgain=await commandCommunicationReview(pool,actor,{...command,commandId:randomUUID(),expectedReviewVersion:prepared.version,operation:'prepare_task'});
  assert.equal(prepared.taskId,preparedAgain.taskId);assert.equal((await pool.query(`SELECT count(*)::int n FROM tasks WHERE producer='communication_review'`)).rows[0].n,1);
  await assert.rejects(()=>commandCommunicationReview(pool!,{...actor,id:'other-admin'},{...command,commandId:randomUUID(),expectedReviewVersion:preparedAgain.version,operation:'keep_local'}));
  const kept=await commandCommunicationReview(pool,actor,{...command,commandId:randomUUID(),expectedReviewVersion:preparedAgain.version,operation:'keep_local'});
  assert.equal(kept.resolution.operation,'keep_local');assert.equal((await pool.query('SELECT email_opt_out FROM contacts WHERE id=1')).rows[0].email_opt_out,true);
  checks++;console.log('PASS real task authority creates one review task; current field conflict resolves once; older source and foreign mailbox remain denied');


  await pool.query(`ALTER TABLE outbound_send_log ADD COLUMN contact_id integer,ADD COLUMN to_address text,ADD COLUMN from_address text,
    ADD COLUMN subject text,ADD COLUMN status text,ADD COLUMN failed_at timestamptz,ADD COLUMN created_at timestamptz DEFAULT now(),
    ADD COLUMN delivered_at timestamptz,ADD COLUMN idempotency_key text,ADD COLUMN step_order integer,ADD COLUMN smtp_receipt jsonb,ADD COLUMN sequence_enrollment_id integer,ADD COLUMN provider_message_id text;
    ALTER TABLE sequence_enrollments ADD COLUMN IF NOT EXISTS metadata jsonb;
    CREATE TABLE cro07_receipt_exposures(id serial PRIMARY KEY,outbound_log_id integer);
    CREATE TABLE cro07_verified_outcomes(id serial PRIMARY KEY,exposure_id integer,occurred_at timestamptz,kind text,receipt_kind text);
    CREATE TABLE outbound_messages(id serial PRIMARY KEY,contact_id integer,to_email text,personalized_subject text,subject text,status text,
      sent_at timestamp,created_at timestamp,opened_at timestamp,bounced_at timestamp,replied_at timestamp,channel text,campaign_id integer,step_id integer,ghl_message_id text,metadata jsonb);
    CREATE TABLE sfp_seed_sent_emails(id serial PRIMARY KEY,recipient text,sender text,subject text,sent_at timestamptz,step integer,smtp_receipt jsonb,occurrence_id uuid);
    CREATE TABLE email_engagement_signals(source text,message_id integer,signal text,observed_at timestamptz,UNIQUE(source,message_id,signal));
    UPDATE outbound_send_log SET contact_id=1,to_address='recipient@example.invalid',from_address='sender@example.invalid',subject='Synthetic',status='sent',idempotency_key='fixture:'||id;
    UPDATE outbound_send_log SET status='bounced',failed_at='2026-12-23' WHERE id=1;
    UPDATE follow_up_sequences SET created_by='manager-one' WHERE id=1;
    INSERT INTO sfp_seed_sent_emails(recipient,sender,subject,sent_at,step,occurrence_id) VALUES('seed@example.invalid','sender@example.invalid','Seed','2026-12-22',1,'11111111-1111-4111-8111-111111111111');
    INSERT INTO system_settings(key,value) VALUES('sfp_seed_test_receipt:one','{"occurrenceId":"11111111-1111-4111-8111-111111111111","openedAt":"2026-12-22T01:00:00Z"}'),
      ('sfp_seed_test_receipt:two','{"occurrenceId":"11111111-1111-4111-8111-111111111111","replyReceivedAt":"2026-12-23T01:00:00Z"}');`);
  const {sentEmailPopulation,sentEmailSummary,sentEmailPageWithTotals}=await import('../server/services/communications/sent-population');
  const population=sentEmailPopulation({role:'admin'});
  const dated=sql`WHERE receipt.sort_time>='2026-12-22'::timestamptz AND receipt.sort_time<'2026-12-23'::timestamptz`;
  const list=await runtime.db.execute(sql`SELECT * FROM (${population}) receipt ${dated}`);
  const summary=await runtime.db.execute(sql`SELECT ${sentEmailSummary} FROM (${population}) receipt ${dated}`);
  const exactPage=await runtime.db.execute(sentEmailPageWithTotals(population,dated,sql``,41));
  assert.equal((exactPage.rows[0].population as any).attempts,(exactPage.rows[0].items as any[]).length);
  assert.equal(summary.rows[0].attempts,list.rows.length);assert.equal(summary.rows[0].attempts,3);
  assert.equal(summary.rows[0].recipients,2);assert.equal(summary.rows[0].accepted,3);assert.equal(summary.rows[0].bounced,1);
  assert.equal(list.rows.filter(row=>row.source==='seed').length,1);
  assert.equal((list.rows.find(row=>row.source==='sequence')?.lineage as any)?.sequenceId,1);
  const manager=sentEmailPopulation({role:'manager'});
  const visible=await runtime.db.execute(sql`SELECT ${sentEmailSummary} FROM (${manager}) receipt ${dated} AND receipt.owner='manager-one'`);
  assert.equal(visible.rows[0].attempts,2);
  const deniedReport=await runtime.db.execute(sql`SELECT ${sentEmailSummary} FROM (${manager}) receipt ${dated} AND receipt.owner='other-manager'`);
  assert.equal(deniedReport.rows[0].attempts,0);
  checks++;console.log('PASS adopted sent list/totals/export population reconciles date scope, attempts, late bounce, seed replay and manager ownership');
  await pool.query(`INSERT INTO communication_events(contact_id,direction,channel,status,automation_stop_reason,metadata,created_at)
   VALUES(1,'inbound','email','received','sfp_sales_reply','{"sfp":{"sendId":"2","salesMessageId":"123:1"}}','2026-12-23 01:00:00')`);
  const {default:express}=await import('express'),{registerSentEmailRoutes}=await import('../server/routes/sent-email');
  const app=express();app.use((req,res,next)=>{const role=String(req.headers['x-test-role']??'admin');req.user={id:role==='manager'?'manager-one':'admin',role,email:role+'@example.invalid'} as any;(req as any).isAuthenticated=()=>true;next()});registerSentEmailRoutes(app);
  const listener=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>listener.once('listening',resolve));allowedOrigin=`http://127.0.0.1:${(listener.address() as any).port}`;
  try{
   const params=new URLSearchParams({from:'2026-12-22T00:00:00Z',until:'2026-12-23T00:00:00Z',sequenceId:'1',totals:'true'});
   const response=async(mode:string,role='admin')=>fetch(allowedOrigin+'/api/inbox/sent-email?'+new URLSearchParams({...Object.fromEntries(params),mode}),{headers:{'X-Test-Role':role}});
   const card=await(await response('summary')).json(),source=await(await response('list')).json(),work=await(await response('work')).json();
   const direct=(await pool.query(`SELECT count(*)::int attempts,count(DISTINCT lower(to_address))::int recipients,count(*) FILTER(WHERE status='bounced')::int bounced FROM outbound_send_log WHERE id IN (1,2)`)).rows[0];
   assert.equal(direct.attempts,2);assert.equal(direct.recipients,1);assert.equal(direct.bounced,1);
   for(const report of [card,source,work]){assert.equal(report.population.attempts,direct.attempts);assert.equal(report.population.recipients,direct.recipients);assert.equal(report.population.bounced,direct.bounced);assert.equal(report.population.replied_attempts,1);assert.equal(report.population.replied_recipients,1);assert.equal(report.contract.timezone,'UTC');assert.equal(report.contract.filters.sequenceId,'1');assert.equal(report.contract.sampleSize,2)}
   assert.deepEqual(source.items.map((r:any)=>`sequence:${r.id}`).sort(),['sequence:1','sequence:2']);
   assert.deepEqual(work.work.map((r:any)=>r.attemptKey).sort(),['sequence:1','sequence:2']);
   assert.equal(work.work.find((w:any)=>w.attemptKey==='sequence:2').state,'reply_observed');assert.equal(work.work.find((w:any)=>w.attemptKey==='sequence:2').replyWorkRef,'/dashboard/comms-hub?view=sales&salesMessage=123%3A1');
   const exported=await response('export');assert.equal(exported.status,200);assert.ok(exported.headers.get('content-type')?.includes('text/csv'));
   const csv=await exported.text(),csvRows=csv.split('\r\n').map(line=>[...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map(m=>m[1].replaceAll('""','"')));
   assert.deepEqual(csvRows.filter(r=>r[0]==='attempt').map(r=>r[1]).sort(),['sequence:1','sequence:2']);
   for(const name of ['attempts','recipients','bounced','replied_attempts','replied_recipients'])assert.equal(Number(csvRows.find(r=>r[0]==='population'&&r[1]===name)?.[2]),card.population[name]);
   assert.equal((await response('work','agent')).status,403);assert.equal((await(await response('work','manager')).json()).population.attempts,2);
   assert.ok(card.contract.drilldown.includes('sequenceId=1'));assert.ok(card.contract.drilldown.includes('mode=work'));
   checks++;console.log('PASS AC09 actual HTTP source/card/receipt-work/full CSV export: two attempts, one recipient, late bounce/reply, same exact scoped IDs and staff denial');
  }finally{allowedOrigin=null;await new Promise<void>((resolve,reject)=>listener.close(e=>e?reject(e):resolve()));}



  const readinessTx=await pool.connect();
  try{
   await readinessTx.query('BEGIN');
   const ids=(await readinessTx.query(`INSERT INTO follow_up_sequences(name,status,trigger_config) VALUES
    ('QA transactional','active','{"communicationPurpose":"transactional"}'),('QA paused','paused','{"communicationPurpose":"transactional"}'),('QA promotional','active','{}') RETURNING id`)).rows.map(row=>row.id);
   const seeded=(await readinessTx.query(`INSERT INTO sequence_enrollments(sequence_id,status,next_action_at,current_step,metadata) VALUES
     ($1,'active','2026-12-22 11:00:00',1,'{"_holdDeferredStep":0,"_holdDeferredReason":"obsolete_hold"}'),
     ($1,'paused','2026-12-22 11:00:00',0,'{}'),($1,'active','2026-12-24 11:00:00',0,'{}'),
     ($1,'active','2026-12-22 11:00:00',0,'{}'),($1,'active','2026-12-22 11:00:00',0,'{}'),
     ($2,'active','2026-12-22 11:00:00',0,'{}'),($3,'active','2026-12-22 11:00:00',0,'{}'),
     ($1,'completed',NULL,3,'{}') RETURNING id`,ids)).rows.map(row=>row.id);
   const now=new Date('2026-12-23T12:00:00Z');
   const probe=async(member:any)=>member.id===seeded[3]?{state:'unknown' as const,reason:'synthetic_timeout'}:
     member.id===seeded[4]?{state:'held' as const,reason:'synthetic_opt_out'}:{state:'eligible' as const,reason:'synthetic_read_only_policy_ready'};
   const observed=await readSequenceFacts({query:readinessTx.query.bind(readinessTx)} as never,ids,{now,probe});
   assert.equal(observed.get(ids[0]).eligibleNow,null);assert.equal(observed.get(ids[0]).eligibleObserved,1);
   assert.equal(observed.get(ids[0]).historicalEnrollments,6);assert.equal(observed.get(ids[0]).heldNow,2);
   assert.equal(observed.get(ids[0]).lastObservedHolds.obsolete_hold,undefined);
   assert.equal(observed.get(ids[1]).eligibleNow,0);assert.equal(observed.get(ids[1]).holdReasons.sequence_paused,1);
   assert.equal(observed.get(ids[2]).eligibleNow,0);assert.equal(observed.get(ids[2]).holdReasons.CR06_PROMOTIONAL_EXECUTION_DISABLED,1);
   const complete=await readSequenceFacts({query:readinessTx.query.bind(readinessTx)} as never,[ids[0]],{now,probe:async member=>member.id===seeded[4]?{state:'held',reason:'synthetic_opt_out'}:{state:'eligible',reason:'synthetic_ready'}});
   assert.equal(complete.get(ids[0]).eligibleNow,2);assert.equal(complete.get(ids[0]).eligibilityState,'observed');assert.equal(complete.get(ids[0]).eligibilityIsSendPermission,false);
   const limited=await readSequenceFacts({query:readinessTx.query.bind(readinessTx)} as never,[ids[0]],{now,probe,memberLimit:2});
   assert.equal(limited.get(ids[0]).eligibleNow,null);assert.equal(limited.get(ids[0]).eligibilityState,'partial');
  }finally{await readinessTx.query('ROLLBACK');readinessTx.release();}
  checks++;console.log('PASS LB-UX-16 live membership census: per-sequence holds, ready/delayed/unknown/paused, stale-marker exclusion and bounded read coverage; local rows rolled back');
  const beforeRehearsal=(await pool.query(`SELECT jsonb_build_object(
    'campaigns',(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM campaigns c),
    'sequences',(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM follow_up_sequences s),
    'enrollments',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM sequence_enrollments e),
    'reviews',(SELECT jsonb_agg(to_jsonb(r) ORDER BY revision_id) FROM crm_campaign_revision_reviews r),
    'outbound',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM outbound_send_log o),
    'settings',(SELECT jsonb_agg(to_jsonb(s) ORDER BY key) FROM system_settings s)) AS snapshot`)).rows[0].snapshot;
  await assert.rejects(()=>runtime.db.transaction(async tx=>{
    const rehearsal=await createFutureCampaignRevision(actor,{...input,commandId:randomUUID(),name:'QA exact audience rollback'},tx);
    const [campaign]=await tx.select().from(schema.campaigns).where(equal(schema.campaigns.id,rehearsal.campaignId));
    const steps=await tx.select().from(schema.campaignSteps).where(equal(schema.campaignSteps.campaignId,rehearsal.campaignId));
    const contactResult=await tx.execute(sql`INSERT INTO contacts(email,record_class,email_mutation_generation,email_status,do_not_contact,do_not_auto_contact,consent_tier,lifecycle_stage)
      VALUES('exact-audience@example.invalid','production',0,'valid',false,false,'cold_no_consent','prospect') RETURNING id`);
    const contactId=Number(contactResult.rows[0].id);
    const {hashEmailToken}=await import('../server/services/provider-readiness-decision');
    const [preview]=await tx.insert(schema.campaignPreviews).values({campaignId:campaign.id,status:'done',targetingHash:computeTargetingHash(campaign,steps),eligibleCount:2,expiresAt:new Date(Date.now()+3600000)}).returning();
    await tx.insert(schema.campaignPreviewMembers).values({previewId:preview.id,contactId,subjectGeneration:0,normalizedEmailTokenHash:hashEmailToken('exact-audience@example.invalid')!,eligibilityDecision:'eligible',cr04DecisionId:randomUUID()});
    const [subject]=await tx.insert(schema.consentSubjects).values({subjectType:'contact',subjectRecordId:contactId,canonicalKey:`contact:${contactId}`,status:'active'}).returning();
    await tx.insert(schema.consentSubjectChannelStates).values({subjectId:subject.id,channel:'email',purpose:'outreach',permissionState:'permitted'});
    const pkg=(await tx.execute(sql`SELECT content_hash FROM sfp_campaign_package_versions WHERE id=${rehearsal.packageVersionId}::uuid`)).rows[0];
    const review={commandId:randomUUID(),revisionId:rehearsal.revisionId,expectedContentHash:String(pkg.content_hash),expectedCampaignRevision:1,previewId:preview.id,confirm:'APPROVE CONTENT ONLY'};
    await assert.rejects(()=>reviewFutureRevision(actor,review,tx),/EXACT_AUDIENCE_INCOMPLETE/);
    await tx.update(schema.campaignPreviews).set({eligibleCount:1}).where(equal(schema.campaignPreviews.id,preview.id));
    const reviewed=await reviewFutureRevision(actor,review,tx);
    assert.equal(reviewed.audienceSize,1);assert.equal(reviewed.releaseEligible,false);
    const {commandFutureAdoption}=await import('../server/services/communications/future-adoption');
    const adopt={revisionId:rehearsal.revisionId,expectedContentHash:String(pkg.content_hash),expectedVersion:0,commandId:randomUUID(),operation:'adopt',confirm:'ADOPT EXACT AUDIENCE HELD'};
    const adopted=await commandFutureAdoption(actor,adopt,tx);
    assert.equal(adopted.state,'adopted_held');assert.equal(adopted.releaseEligible,false);
    assert.equal((await commandFutureAdoption(actor,adopt,tx)).replayed,true);
    await assert.rejects(()=>commandFutureAdoption(actor,{...adopt,commandId:randomUUID(),expectedVersion:8},tx),/ADOPTION_VERSION_CONFLICT/);
    const eligible=()=>tx.execute(sql`SELECT crm_future_package_admitted(${rehearsal.packageVersionId}::uuid,${contactId},0,${hashEmailToken('exact-audience@example.invalid')!}) AS allowed`);
    assert.equal((await eligible()).rows[0].allowed,true);
    const rollback={...adopt,expectedVersion:1,commandId:randomUUID(),operation:'rollback',confirm:'ROLL BACK UNRELEASED ADOPTION'};
    await tx.execute(sql`SAVEPOINT qa_adoption_history`);
    await tx.execute(sql`UPDATE crm_campaign_future_adoptions SET expires_at=now()-interval '1 minute' WHERE revision_id=${rehearsal.revisionId}::uuid`);
    assert.equal((await eligible()).rows[0].allowed,false,'expired adoption cannot admit a new journey');

    await tx.execute(sql`INSERT INTO sequence_enrollments(sequence_id,status,current_step,contact_id,metadata) VALUES(${rehearsal.sequenceId},'active',0,${contactId},${JSON.stringify({canonicalRelease:{releaseId:'retained-fixture',binding:{packageVersionId:rehearsal.packageVersionId,emailHash:hashEmailToken('exact-audience@example.invalid')!,emailGeneration:0}}})}::jsonb)`);
    assert.equal((await eligible()).rows[0].allowed,true,'retained exact release pin survives preview expiry; live release is still independently required');
    await assert.rejects(()=>commandFutureAdoption(actor,rollback,tx),/RELEASE_OR_DISPATCH_HISTORY/);
    await tx.execute(sql`ROLLBACK TO SAVEPOINT qa_adoption_history`);
    assert.equal((await commandFutureAdoption(actor,rollback,tx)).state,'rolled_back');
    assert.equal((await eligible()).rows[0].allowed,false);

    assert.equal((await readFutureRevisions(actor,'sfp.restaurant.v1',tx)).find(r=>r.id===rehearsal.revisionId).reviewCurrent,true);
    await tx.execute(sql`SAVEPOINT qa_suppression`);
    await tx.update(schema.consentSubjectChannelStates).set({permissionState:'withdrawn'}).where(equal(schema.consentSubjectChannelStates.subjectId,subject.id));
    assert.equal((await readFutureRevisions(actor,'sfp.restaurant.v1',tx)).find(r=>r.id===rehearsal.revisionId).reviewCurrent,false);
    await assert.rejects(()=>reviewFutureRevision(actor,review,tx),/AUDIENCE_RECIPIENT_RESTRICTED/);
    await tx.execute(sql`ROLLBACK TO SAVEPOINT qa_suppression`);
    await tx.execute(sql`SAVEPOINT qa_member_mutation`);
    await assert.rejects(()=>tx.execute(sql`UPDATE campaign_preview_members SET subject_generation=1 WHERE preview_id=${preview.id}`));
    await tx.execute(sql`ROLLBACK TO SAVEPOINT qa_member_mutation`);
    const [stillDraft]=await tx.select().from(schema.campaigns).where(equal(schema.campaigns.id,campaign.id));
    assert.equal(stillDraft.approvedRevision,null);assert.equal(stillDraft.status,'draft');
    throw new Error('QA_REHEARSAL_ROLLBACK');
  }),/QA_REHEARSAL_ROLLBACK/);
  const afterRehearsal=(await pool.query(`SELECT jsonb_build_object(
    'campaigns',(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM campaigns c),
    'sequences',(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM follow_up_sequences s),
    'enrollments',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM sequence_enrollments e),
    'reviews',(SELECT jsonb_agg(to_jsonb(r) ORDER BY revision_id) FROM crm_campaign_revision_reviews r),
    'outbound',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM outbound_send_log o),
    'settings',(SELECT jsonb_agg(to_jsonb(s) ORDER BY key) FROM system_settings s)) AS snapshot`)).rows[0].snapshot;
  assert.deepEqual(afterRehearsal,beforeRehearsal);
  checks++;console.log('PASS LB-UX-26/51 exact-recipient future approval, late suppression, immutable members and complete local rollback; release remains off');
  await import('./test-task1721-inbox-pagination');checks++;
 }finally{await runtime.pool.end();}
 assert.equal(providerCalls,0);checks++;console.log('PASS zero outbound provider calls');
 console.log(`${checks} focused communication checks passed`);
}finally{
 await pool?.end();
 await cluster?.stop();
 rmSync(dir,{recursive:true,force:true});
}
