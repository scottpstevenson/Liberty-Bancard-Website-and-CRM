/** Disposable Unix-socket PostgreSQL only. No inherited DATABASE_URL or
 * provider adapter is used. Stop and remove only the cluster created here. */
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
const dir=mkdtempSync(join(tmpdir(),'crm-comms-'));
let pool:pg.Pool|undefined,started=false,checks=0;
const check=(description:string,fn:()=>void)=>{fn();checks++;console.log(`PASS ${description}`);};
const event:MessageObservation={source:'gmail',accountId:'synthetic@example.invalid',providerEventId:'history-1',providerMessageId:'message-1',nativeThreadId:'thread-1',occurredAt:'2026-12-22T12:00:00Z',direction:'inbound',kind:'message',participants:['test@example.invalid'],rfcMessageId:'<one@example.invalid>'};
const health:SourceHealth={source:'gmail',accountId:event.accountId,direction:'read',permissions:['gmail.readonly'],state:'active',cursorPresent:true,cursorExpiresAt:null,lastReadAt:event.occurredAt,lastWriteAt:null,lastError:null,pending:0,failed:0,deadLetters:0,excluded:0,repairs:0,version:1};
let providerCalls=0;
globalThis.fetch=async()=>{providerCalls++;throw new Error('PROVIDERS_FORBIDDEN_IN_THIS_TEST');};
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
  assert.equal(workflowRuntime({...w,credentials:'unobserved'},Date.now(),1000).runtime,'Unknown');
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
 execFileSync('initdb',['-D',join(dir,'db'),'-A','trust','--no-locale','-E','UTF8'],{stdio:'ignore'});
 execFileSync('pg_ctl',['-D',join(dir,'db'),'-l',join(dir,'postgres.log'),'-o',`-k ${dir} -h '' -F`,'-w','start'],{stdio:'ignore'});started=true;
 pool=new pg.Pool({host:dir,user:process.env.USER,database:'postgres',max:4});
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
 for(const table of [schema.campaigns,schema.campaignSteps,schema.followUpSequences,schema.sequenceSteps,schema.auditLogs]){
  const config=getTableConfig(table);
  const columns=config.columns.map(c=>{
   let definition=`"${c.name}" ${c.getSQLType()}${c.primary?' PRIMARY KEY':''}${c.notNull?' NOT NULL':''}`;
   if(c.default!==undefined){
    const value=c.default instanceof SQL?dialect.sqlToQuery(c.default).sql:typeof c.default==='string'?`'${c.default.replaceAll("'","''")}'`:JSON.stringify(c.default);
    definition+=` DEFAULT ${value}`;
   }
   return definition;
  });
  await pool.query(`CREATE TABLE "${config.name}" (${columns.join(',')})`);
 }
 await pool.query(`CREATE TABLE sfp_campaign_package_versions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),package_key text,vertical text,campaign_id integer,campaign_name text,
  sequence_id integer,sequence_name text,sequence_family text,content_hash text,lifecycle_state text,actor_id text,notes text,created_at timestamptz DEFAULT now());
  CREATE TABLE sequence_enrollments(id serial PRIMARY KEY,sequence_id integer,current_step integer,status text,next_action_at timestamp);
  INSERT INTO campaigns(name,status,total_steps,created_by) VALUES('Synthetic original','active',3,'admin');
  INSERT INTO follow_up_sequences(name,status,total_steps,sequence_family) VALUES('Synthetic original','active',3,'synthetic');
  INSERT INTO sequence_enrollments(sequence_id,current_step,status) VALUES(1,2,'active');
  INSERT INTO campaign_steps(campaign_id,step_order,step_type,subject,body_template) VALUES(1,1,'initial_outreach','Original','Original message');
  INSERT INTO sequence_steps(sequence_id,step_order,action_type,subject,body) VALUES(1,1,'email','Original','Original message');
  UPDATE users SET account_version=1 WHERE id='admin';`);
 await pool.query(readFileSync(new URL('../migrations/0421_campaign_future_revisions.sql',import.meta.url),'utf8'));
 process.env.DATABASE_URL=`postgresql:///postgres?host=${encodeURIComponent(dir)}&user=${encodeURIComponent(process.env.USER??'matt')}`;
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
  await pool.query(`CREATE TABLE outbound_send_log(id serial PRIMARY KEY,sequence_id integer,channel text,sent_at timestamptz);
    INSERT INTO outbound_send_log(sequence_id,channel,sent_at) VALUES(1,'email_smtp','2026-12-22'),(1,'email_gmail','2026-12-22'),(1,'email_ghl',NULL),(1,'sms','2026-12-22');`);
  const {readSequenceFacts}=await import('../server/services/communications/sequence-facts');
  const facts=await readSequenceFacts(pool,[1]);
  assert.equal(facts.get(1).historicalEnrollments,1);assert.equal(facts.get(1).acceptedAttempts,2);assert.equal(facts.get(1).eligibleNow,null);
  checks++;console.log('PASS sequence accepted-attempt census covers real email transports without inferring eligibility');
  await pool.query(`CREATE TABLE workflows(id serial PRIMARY KEY,enabled boolean,retired_at timestamp);
    CREATE TABLE workflow_runs(id serial PRIMARY KEY,workflow_id integer,created_at timestamp,completed_at timestamp,status text,log jsonb);
    INSERT INTO workflows(enabled) VALUES(true),(true),(true);
    INSERT INTO workflow_runs(workflow_id,created_at,completed_at,status,log) VALUES
      (1,'2026-12-22 12:00:00','2026-12-22 12:01:00','completed','[]'),
      (2,'2026-12-22 12:00:00',NULL,'failed','[{"status":"failed","step":1}]'),
      (3,'2026-12-22 12:00:00','2026-12-22 12:02:00','completed','[{"status":"failed","step":1},{"status":"completed","step":1}]');`);
  const {readWorkflowObservations}=await import('../server/services/communications/workflow-observation');
  const observations=await readWorkflowObservations();
  assert.equal(observations.get(1)?.runtime,'Unknown');assert.equal(observations.get(2)?.runtime,'Failed');
  assert.equal(observations.get(1)?.lastSuccessAt,'2026-12-22T12:01:00.000Z');
  assert.equal(observations.get(3)?.runtime,'Unknown');assert.equal(observations.get(3)?.lastSuccessAt,'2026-12-22T12:02:00.000Z');
  checks++;console.log('PASS SQL workflow history keeps enabled/unknown and failed runtime states distinct');
  await pool.query(`ALTER TABLE communication_events ADD COLUMN provider text,ADD COLUMN external_message_id text,ADD COLUMN ghl_message_id text,
    ADD COLUMN metadata jsonb,ADD COLUMN created_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),ADD COLUMN updated_at timestamp,
    ADD COLUMN deal_id integer,ADD COLUMN subject text,ADD COLUMN body text,ADD COLUMN sent_by text,ADD COLUMN intent_classification text,
    ADD COLUMN intent_confidence numeric,ADD COLUMN automation_stopped boolean,ADD COLUMN automation_stop_reason text,ADD COLUMN receipt_key text UNIQUE;
    CREATE TABLE website_inbound_evidence(id serial PRIMARY KEY,account_email text,provider_message_id text,thread_id text,rfc_message_id text,kind text,state text,received_at timestamptz,created_at timestamptz DEFAULT now());
    CREATE TABLE ghl_provider_event_receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_key text,event_type text,location_id text,remote_event_id text,event_at timestamptz,received_at timestamp DEFAULT (now() AT TIME ZONE 'UTC'));`);
  await pool.query(readFileSync(new URL('../migrations/0423_native_communication_recovery.sql',import.meta.url),'utf8'));
  const {recordInboundEventInTx}=await import('../server/services/communication-events');
  const {sql}=await import('drizzle-orm');
  let nativeEventId=0;
  await runtime.db.transaction(async tx=>{
    const evidence=await tx.execute(sql`INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,received_at)
      VALUES('native@example.invalid','native-message','native-thread','reply','applied','2026-12-22T12:00:00Z') RETURNING id`);
    nativeEventId=await recordInboundEventInTx(tx as never,{contactId:1,channel:'email',provider:'gmail',externalMessageId:'native-message',
      metadata:{providerAccountId:'fingerprint-not-mailbox',websiteLifecycle:{evidenceId:Number(evidence.rows[0].id)}},occurredAt:new Date('2026-12-22T12:00:00Z')});
  });
  const native=(await pool.query(`SELECT r.id,o.state,l.canonical_event_id FROM crm_communication_receipts r JOIN crm_communication_outbox o ON o.receipt_id=r.id
    JOIN crm_communication_identity_links l ON l.observation_id=r.id WHERE r.account_id='native@example.invalid'`)).rows;
  assert.equal(native.length,2);assert(native.every(row=>row.state==='applied'&&row.canonical_event_id===nativeEventId));
  await assert.rejects(()=>runtime.db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES('rolled-back','InboundMessage','test-location','ghl-native')`);
    throw new Error('synthetic crash before native receipt commit');
  }));
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_receipts WHERE provider_event_id='rolled-back'`)).rows[0].n,0);
  await pool.query(`INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES('durable-ghl','InboundMessage','test-location','ghl-native')`);
  for(let i=0;i<10;i++){const result=await store.projectOne();if(result.status==='idle')break;}
  assert.equal((await pool.query(`SELECT count(*)::int n FROM crm_communication_reviews WHERE source='ghl' AND reason='CANONICAL_MESSAGE_LINK_REQUIRED'`)).rows[0].n,1);
  checks++;console.log('PASS native Gmail/canonical writer transaction links durable recovery; GHL rollback and real local projector retain repair work');
  await import('./test-task1721-inbox-pagination');checks++;
 }finally{await runtime.pool.end();}
 assert.equal(providerCalls,0);checks++;console.log('PASS zero outbound provider calls');
 console.log(`${checks} focused communication checks passed`);
}finally{
 await pool?.end();
 if(started)execFileSync('pg_ctl',['-D',join(dir,'db'),'-m','fast','-w','stop'],{stdio:'ignore'});
 rmSync(dir,{recursive:true,force:true});
}
