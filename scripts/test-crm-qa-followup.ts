/** Only the runner-owned socket PostgreSQL fixture; no live source, provider, Redis or send. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {safeSubmittedIntakeContext,submittedIntakeAnswers,publicIntakeAlertContext} from '../shared/intake-safe-summary';
import {getQueuesForCapabilityGroups,isQueueSelectedByBackgroundProfile} from '../server/services/background-profile';
const target=new URL(process.env.DATABASE_URL??'');assert.equal(target.pathname,'/test_crm_records');assert.match(target.searchParams.get('host')??'',/^\/tmp\/lb-records-[a-z0-9_]+\/socket$/);
globalThis.fetch=async()=>{throw Error('PROVIDER_EGRESS_DENIED');};
const {pool,db}=await import('../server/db');
const {CommunicationRecoveryStore}=await import('../server/services/communications/recovery-store');
const {runCommunicationUpkeepTick,upkeepCommandId}=await import('../server/services/communications/upkeep-worker');
const {undoCommunicationUpkeep}=await import('../server/services/communications/upkeep');
const {enqueueTeamIntakeAlert,renderTeamIntakeAlert,TEAM_INTAKE_RECIPIENT}=await import('../server/services/team-intake-alerts');
const {claimInboundRequest}=await import('../server/services/inbound-request-authority');
const {readHomeTaskPriorities,readHomeAttention}=await import('../server/services/home-priorities');
const {taskReadPredicate}=await import('../server/services/task-read-authority');
const {listRecentIntakeTriage}=await import('../server/services/intake-center');
const {sql}=await import('drizzle-orm');
let checks=0;const eq=(a:unknown,b:unknown,m:string)=>{assert.deepEqual(a,b,m);checks++;};const ok=(v:unknown,m:string)=>{assert.ok(v,m);checks++;};
const full={fullName:'Alex Example',company:'Full Business',email:'alex@example.test',mobile:'+13055550124',profession:'CPA',dba:'Example DBA',businessCity:'Miami',businessState:'FL',issueType:'Equipment support',vertical:'Retail',currentProcessor:'Legacy processor',monthlyVolume:'45000',avgTicket:'42',equipmentType:'Countertop terminal',priority:'Urgent',referralCode:'friend',preferredContactMethod:'Phone',message:'Please call. password: never-copy-this',taxId:'never-tax',accountNumber:'never-bank',documents:['never-document'],apiKey:'never-secret'};
try{
 await pool.query(`INSERT INTO users(id,email,role) VALUES('qa-admin','qa-admin@example.test','admin'),('qa-agent','qa-agent@example.test','agent'),('qa-other','qa-other@example.test','agent')`);
 const actors=Object.fromEntries((await pool.query(`SELECT id,auth_epoch,account_version FROM users`)).rows.map(r=>[r.id,{id:r.id,authEpoch:r.auth_epoch,accountVersion:r.account_version}]));
 const admin=actors['qa-admin'],agent=actors['qa-agent'];
 const contact=(await pool.query(`INSERT INTO contacts(first_name,last_name,phone,company_name,record_class,assigned_to,do_not_contact,opted_out_email) VALUES('Alex','Example','+13055550124','Full Business','production','qa-agent@example.test',true,true) RETURNING id`)).rows[0].id;
 await pool.query(`INSERT INTO crm_communication_accounts(source,account_id,state,direction,version) VALUES('gmail','upkeep@example.test','active','read',7)`);
 const store=new CommunicationRecoveryStore(pool);
 async function ingest(message:string,at:string,options:{linked?:boolean;direction?:'inbound'|'outbound';status?:string;contactId?:number}={}){
  const event={source:'gmail',accountId:'upkeep@example.test',providerEventId:'event-'+message,providerMessageId:message,nativeThreadId:'thread-'+message,kind:'message',direction:options.direction??'inbound',occurredAt:at,participants:['alex@example.test']};
  const receipt=await store.ingest(event,{verified:true});
  await store.projectOne(async(tx,observed,id)=>{if(options.linked===false)return;
   const canonical=(await tx.query(`INSERT INTO communication_events(contact_id,direction,channel,status) VALUES($1,$2,'email',$3) RETURNING id`,[options.contactId??contact,observed.direction,options.status??'received'])).rows[0].id;
   await tx.query(`INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id) VALUES($1,$2,'fixture-ingestion',$3)`,[id,canonical,randomUUID()]);},new Date(Date.now()+1000));
  return receipt.receiptId;
 }
 const first=await ingest('one','2026-12-22T12:00:00Z');
 eq((await runCommunicationUpkeepTick(pool)).examined,0,'No field policy means no automatic upkeep');
 await pool.query(`INSERT INTO crm_communication_upkeep_policy(source,account_id,field,enabled) VALUES('gmail','upkeep@example.test','last_contacted_at',true)`);
 eq((await runCommunicationUpkeepTick(pool)).applied,1,'Routine tick calls the deterministic upkeep command for committed source');
 eq((await pool.query(`SELECT last_contacted_at::text value FROM contacts WHERE id=$1`,[contact])).rows[0].value,'2026-12-22 12:00:00','Derived touch stored once');
 eq((await runCommunicationUpkeepTick(pool)).examined,0,'Routine replay does not update again');
 eq((await pool.query(`SELECT count(*)::int n FROM crm_communication_audit WHERE action='derived_last_touch'`)).rows[0].n,1,'One applied routine command has one audit mutation');
 await ingest('older','2026-12-21T12:00:00Z');eq((await runCommunicationUpkeepTick(pool)).examined,0,'Old receipts cannot regress newer touch or starve later rows');
 const next=await ingest('next','2026-12-23T12:00:00Z');
 await pool.query(`UPDATE crm_communication_upkeep_policy SET enabled=false`);eq((await runCommunicationUpkeepTick(pool)).examined,0,'Policy pause stops routine tick');
 await pool.query(`UPDATE crm_communication_upkeep_policy SET enabled=true;UPDATE crm_communication_accounts SET state='paused'`);eq((await runCommunicationUpkeepTick(pool)).examined,0,'Source account pause stops routine tick');
 await pool.query(`UPDATE crm_communication_accounts SET state='active'`);await Promise.all([runCommunicationUpkeepTick(pool),runCommunicationUpkeepTick(pool)]);
 eq((await pool.query(`SELECT count(*)::int n FROM crm_communication_upkeep_receipts WHERE receipt_id=$1`,[next])).rows[0].n,1,'Concurrent routine workers retain one command receipt');
 await ingest('ambiguous','2026-12-24T12:00:00Z',{linked:false});eq((await runCommunicationUpkeepTick(pool)).review,1,'Missing canonical identity enters review instead of name matching');
 eq((await runCommunicationUpkeepTick(pool)).examined,0,'Open review is held rather than looping every tick');
 await ingest('failed-send','2026-12-24T13:00:00Z',{direction:'outbound',status:'failed'});eq((await runCommunicationUpkeepTick(pool)).review,1,'Failed outbound attempt is not counted as contact');
 const flags=(await pool.query(`SELECT do_not_contact,opted_out_email FROM contacts WHERE id=$1`,[contact])).rows[0];eq(flags,{do_not_contact:true,opted_out_email:true},'Routine upkeep preserves opt-outs and suppression');
 await pool.query(`UPDATE contacts SET last_contacted_at='2026-12-25T12:00:00',updated_at=now() WHERE id=$1`,[contact]);
 await assert.rejects(()=>undoCommunicationUpkeep(pool,upkeepCommandId(next,7)),(e:any)=>e.status===409);checks++;
 const undoContact=(await pool.query(`INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES('Undo','Example','+13055550125','production') RETURNING id`)).rows[0].id;
 const reversible=await ingest('reversible','2026-12-23T14:00:00Z',{contactId:undoContact});await runCommunicationUpkeepTick(pool);await undoCommunicationUpkeep(pool,upkeepCommandId(reversible,7));
 eq((await pool.query(`SELECT last_contacted_at FROM contacts WHERE id=$1`,[undoContact])).rows[0].last_contacted_at,null,'Exact routine mutation supports safe undo');
 eq((await runCommunicationUpkeepTick(pool)).examined,0,'Undo is retained and is not automatically reapplied');
 eq(getQueuesForCapabilityGroups(['crm-local-upkeep']),['crm-local-upkeep'],'Upkeep capability selects only its local queue');
 const profile=process.env.BACKGROUND_JOB_PROFILE;process.env.BACKGROUND_JOB_PROFILE='selective:crm-local-upkeep';eq(isQueueSelectedByBackgroundProfile('crm-local-upkeep'),true,'Explicit upkeep profile selects runtime caller');eq(isQueueSelectedByBackgroundProfile('ghl-sync'),false,'Local upkeep selection does not imply a provider worker');process.env.BACKGROUND_JOB_PROFILE='off';eq(isQueueSelectedByBackgroundProfile('crm-local-upkeep'),false,'Off profile stays off');if(profile===undefined)delete process.env.BACKGROUND_JOB_PROFILE;else process.env.BACKGROUND_JOB_PROFILE=profile;
 console.log('PASS LB-UX-50 routine caller, idempotence, pause, review, rollback and suppression checks');
 const safe=safeSubmittedIntakeContext(full);for(const key of ['submittedName','businessName','phone','role','dba','location','topic','businessType','currentProvider','statedMonthlyVolume','averageTicket','equipment','urgency','referralSource','contactPreference','note'])ok(safe[key],'Safe submitted field covered: '+key);
 ok(!JSON.stringify(safe).includes('never-tax')&&!JSON.stringify(safe).includes('never-bank')&&!JSON.stringify(safe).includes('never-secret')&&!JSON.stringify(safe).includes('never-document')&&!JSON.stringify(safe).includes('never-copy-this'),'Protected fields and inline credentials excluded');
 eq(publicIntakeAlertContext('website_form','general_inquiry',full),null,'Existing inquiry freeze remains the owner');
 const types=['support_form','estimate_form','get_started_form','integration_request','callback_form','equipment_order','testimonial_submit','newsletter_signup','statement_upload'];
 const requests:string[]=[];
 for(const type of types){
  const claim=await claimInboundRequest({idempotencyKey:randomUUID(),sourceCategory:'website_form',sourceType:type,callerScope:'qa-followup',actorType:'public',payload:full});
  if(claim.outcome!=='claimed')throw Error('Fixture did not claim');const id=claim.request.id;requests.push(id);
  await pool.query(`UPDATE inbound_requests SET submitted_email=$2,assigned_to='qa-admin@example.test',sla_due_at='2026-12-24T12:00:00Z',contact_id=$3 WHERE id=$1`,[id,full.email,contact]);
  await db.transaction(tx=>enqueueTeamIntakeAlert(tx,'inbound',id));await db.transaction(tx=>enqueueTeamIntakeAlert(tx,'inbound',id));
  const records=(await pool.query(`SELECT * FROM team_intake_alerts WHERE source_id=$1`,[id])).rows;eq(records.length,1,type+' queues once');const mail=renderTeamIntakeAlert(records[0]);
  eq(mail.to,TEAM_INTAKE_RECIPIENT,type+' keeps Scott-only recipient');ok(mail.text?.includes('Full Business')&&mail.text.includes('+13055550124')&&mail.text.includes('45000')&&mail.text.includes('42')&&mail.text.includes('Phone')&&mail.text.includes('Urgent'),type+' preserves full safe submitted field coverage');
  ok(mail.text?.includes('Recorded response / SLA target: 2026-12-24T12:00:00.000Z'),type+' labels recorded deadline independently');ok(mail.text?.includes('reviewId='+id),type+' returns to exact source drawer');
 }
 const partner=(await pool.query(`INSERT INTO partners(company_name,contact_name,email,phone) VALUES('Referrer','Referrer Name','partner@example.test','+13055550126') RETURNING id`)).rows[0].id;
 for(const path of ['sales_agent','referral']){
  const appPartner=(await pool.query(`INSERT INTO partners(company_name,contact_name,email,phone) VALUES('Applicant company','Applicant Name',$1,'+13055550126') RETURNING id`,[path+'@example.test'])).rows[0].id;
  const id=randomUUID();await pool.query(`INSERT INTO partner_applications(id,inbound_request_id,partner_id,mailbox,path,profession,answers,consent_version,consent_text_sha256,consent_purpose,schema_version) VALUES($1,$2,$3,$4,$5,'CPA',$6,'fixture','fixture','application',1)`,[id,requests[path==='referral'?1:0],appPartner,path+'@example.test',path,JSON.stringify({contactPreference:'Phone',region:'Florida',experience:'Five years',referralNetwork:'Local merchants',expectedIntroductions:4,background:'Local adviser',prospectingApproach:'In person',leadSourceInterest:'Referrals'})]);
  await db.transaction(tx=>enqueueTeamIntakeAlert(tx,'application',id));const row=(await pool.query(`SELECT * FROM team_intake_alerts WHERE source_id=$1`,[id])).rows[0];const mail=renderTeamIntakeAlert(row);ok(mail.text?.includes('Local merchants')&&mail.text.includes('Five years')&&mail.text.includes('Phone')&&mail.text.includes('+13055550126'),path+' includes saved path-specific qualifications and phone');
 }
 const intro=randomUUID();await pool.query(`INSERT INTO partner_introductions(id,partner_id,idempotency_key,request_fingerprint,business_name,contact_name,contact_email,contact_phone,context,permission_version,permission_text_sha256) VALUES($1,$2,'intro-fixture','fixture','Introduced business','Introduced person','intro@example.test','+13055550127','Original introduction message','fixture','fixture')`,[intro,partner]);
 const referral=(await pool.query(`INSERT INTO referrals(partner_id,referred_name,referred_company,referred_email,referred_phone,notes) VALUES($1,'Referral person','Referral business','referral@example.test','+13055550128','Original referral message') RETURNING id`,[partner])).rows[0].id;
 const merchantReferral=(await pool.query(`INSERT INTO merchant_referrals(referred_name,referred_company,referred_email,referral_code,notes) VALUES('Merchant referral','Referred business','merchant-referral@example.test','friend','Original merchant referral message') RETURNING id`)).rows[0].id;
 const application=(await pool.query(`INSERT INTO merchant_applications(legal_business_name,owner_first_name,owner_last_name,owner_email,owner_phone,dba,business_city,business_state,vertical,current_processor,estimated_monthly_volume,estimated_avg_ticket,terminal_type,referral_source,submitted_at) VALUES('Application business','App','Owner','app@example.test','+13055550129','App DBA','Miami','FL','Retail','Legacy','45000','42','Countertop','Friend',now()) RETURNING id`)).rows[0].id;
 for(const [kind,id,expected] of [['introduction',intro,'Original introduction message'],['referral',String(referral),'Original referral message'],['merchant_referral',String(merchantReferral),'Original merchant referral message'],['merchant_application',String(application),'App DBA']] as const){await db.transaction(tx=>enqueueTeamIntakeAlert(tx,kind,id));const row=(await pool.query(`SELECT * FROM team_intake_alerts WHERE source_kind=$1 AND source_id=$2`,[kind,id])).rows[0];const mail=renderTeamIntakeAlert(row);ok(mail.text?.includes(expected),kind+' preserves its saved source data');ok(mail.text?.includes('reviewId='+id),kind+' links exact typed source');}
 console.log('PASS DOC-08 public route and producer field coverage; no mail sent');
 const makeTask=async(title:string,due:string|null,priority:string,assigned='qa-admin@example.test',source:string|null=null)=>(await pool.query(`INSERT INTO tasks(title,due_date,priority,assigned_to,source) VALUES($1,$2,$3,$4,$5) RETURNING id`,[title,due,priority,assigned,source])).rows[0].id;
 const low=await makeTask('Older overdue low','2026-12-21T10:00:00','low'),urgent=await makeTask('Overdue urgent','2026-12-22T10:00:00','urgent');
 const future=await makeTask('Future critical','2026-12-24T10:00:00','critical');await makeTask('Other owner overdue','2026-12-20T10:00:00','urgent','qa-other@example.test');await makeTask('Hidden staff test','2026-12-19T10:00:00','urgent','qa-admin@example.test','staff_test');
 const priorities=await readHomeTaskPriorities(admin,new Date('2026-12-23T12:00:00Z'));eq(priorities.totalOpen,3,'Priority total is exactly assigned open production work');eq(priorities.overdueCount,2,'Own overdue total has same source population as rows');eq((priorities.items as any[]).map(v=>v.id),[urgent,low,future],'Overdue first, then severity, then deadline');eq((priorities.items as any[])[0].dueDate,'2026-12-22T10:00:00.000Z','Priority deadlines serialize with explicit UTC');
 await pool.query(`INSERT INTO tickets(subject,description,category,contact_id,status,sla_deadline) VALUES('Past response SLA','Fixture','General',$1,'New Ticket',now()-interval '1 day'),('Resolved past SLA','Fixture','General',$1,'Resolved',now()-interval '1 day')`,[contact]);
 const attention=await readHomeAttention(agent);eq(attention.queues.find(q=>q.key==='replies')?.count,1,'Agent response-SLA queue excludes completed work');eq(attention.queues.some(q=>q.key==='intake'),false,'Private rep receives no management intake count');
 const hot=await makeTask('Urgent future intake','2099-12-24T10:00:00','urgent');await pool.query(`INSERT INTO intake_operations(source_kind,source_id,request_id,task_id,ready) VALUES('forms',$1::text,$1::uuid,$2,true)`,[requests[0],hot]);
 const triage=await listRecentIntakeTriage('forms',true,'attention');ok(triage.some(v=>v.id===requests[0]),'Urgent intake is attention work even before its deadline');
 const managerAttention=await readHomeAttention(admin);eq(managerAttention.queues.find(q=>q.key==='intake')?.count,triage[0]?.queue_total??0,'Home intake count is the exact destination cohort, not a browser sample');
 ok(managerAttention.queues.length<=3,'Attention plus own tasks and calendar stay within five queues');
 console.log(`PASS ${checks} focused CRM QA checks; no provider calls`);
}finally{await pool.end();}
