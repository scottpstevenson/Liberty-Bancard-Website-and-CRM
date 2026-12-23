/** Integrated adopted cold package: real owners; only the final SMTP provider is fake. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {eq} from 'drizzle-orm';
import nodemailer from 'nodemailer';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {assertDisposableTestInfrastructure} from '../test-infrastructure-guard';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
await assertDisposableTestInfrastructure({operation:'Adopted cold real-worker fake-provider probe',requireRedis:true});
applyCertificationProviderDenyBoundary({fatal:true});
// Inert, process-private provider configuration. No inherited/live credentials.
Object.assign(process.env,{APP_URL:'https://liberty.example.test',SFP_COLD_SMTP_HOST:'core.thecentralunity.com',SFP_COLD_IMAP_HOST:'core.thecentralunity.com',SFP_COLD_SMTP_PORT:'465',SFP_COLD_SMTP_FROM:'sales@meetlibertybancard.com',SFP_COLD_SMTP_USER:'sales@meetlibertybancard.com',SFP_COLD_SMTP_PASS:'disposable-local-provider-no-auth'});
let local:any,lose=false;
nodemailer.createTransport=((options:any)=>{
 assert.equal(options.host,'core.thecentralunity.com');assert.equal(options.auth.user,'sales@meetlibertybancard.com');
 assert.equal(options.disableFileAccess,true);assert.equal(options.disableUrlAccess,true);
 return {sendMail:async(envelope:any)=>{assert.ok(local,'No provider fallback');return local.acceptSmtp(envelope,lose);},verify:async()=>{throw Error('LOCAL_PROVIDER_NO_NETWORK_VERIFY');}};
}) as any;
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/communications-workspace')).registerCommunicationsWorkspace(app);(await import('../../server/routes/sent-email')).registerSentEmailRoutes(app);},undefined,{backgroundProfile:'off'});
const q=async(s:string,p:unknown[]=[]) => (await h.pool.query(s,p)).rows as any[];
const one=async(s:string,p:unknown[]=[]) =>(await q(s,p))[0];
const observations:any={scenario:process.env.CRM_COLD_CASE??'positive',provider:'durable local SMTP only',steps:[]};
try{
 const schema=await import('../../shared/schema');
 const {storage}=await import('../../server/storage');
 const {computeLivePackageContentHash}=await import('../../server/services/cro03/sfp-campaign-packages');
 const {computeTargetingHash}=await import('../../server/services/campaign-engine');
 const {hashEmailToken}=await import('../../server/services/provider-readiness-decision');
 const user=await one('SELECT id,auth_epoch,account_version FROM users WHERE id=$1',[h.userId('admin')]);
 const actor={id:user.id,authEpoch:user.auth_epoch,accountVersion:user.account_version};
 const program=randomUUID(),place='local-'+randomUUID(),email=randomUUID()+'@recipient.fixture.test';
 await q("INSERT INTO sfp_programs(id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by) VALUES($1,'Local adopted program',ARRAY['12086'],ARRAY['Automotive'],2,true,$2)",[program,actor.id]);
 const b=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class,google_place_id,vertical,city,state,postal_code) VALUES($1,$1,'canonical',$2,'Automotive','Miami','FL','33130') RETURNING id",['Local '+place,place]);
 await q("INSERT INTO canonical_source_links(business_id,source_system,source_type,stable_key) VALUES($1,'google_maps','place',$2)",[b.id,place]);
 const c=await(await import('../../server/services/contact-writer')).writeContact({mode:'local_only',mutation:{firstName:'Adopted',lastName:'Recipient',email,phone:'+15555550123',companyName:'Local '+place+' LLC',vertical:'Automotive',city:'Miami',state:'FL',assignedTo:h.email('admin'),primaryOfferPath:'statement_review'},provenance:{sourceCategory:'csv_import',sourceType:'outscraper',eventKey:'cold-fixture:'+place,sourceExternalId:place,actorType:'system',actorId:actor.id,metadata:{place_id:place}},actor:{actorType:'system',actorId:actor.id,userId:actor.id}});
 observations.sourceContact={id:c.id,sourceCategory:c.sourceCategory,recordClass:c.recordClass};
 await q("INSERT INTO contact_source_events(contact_id,event_key,source_category,source_type,source_external_id,actor_type,actor_id,metadata) VALUES($1,$2,'import','google_maps_outscraper',$2,'system',$3,$4)",[c.id,place,actor.id,JSON.stringify({place_id:place})]);
 const links=await import('../../server/services/contact-business-system-links');
 const candidate=(await links.previewContactBusinessSystemLinks({afterContactId:c.id-1,limit:1})).rows[0];assert.ok(candidate?.eligible,JSON.stringify(candidate));
 assert.equal((await links.applyContactBusinessSystemLink({contactId:c.id,businessId:b.id,sourceLinkId:candidate.sourceLinkId!,sourceEntityId:candidate.sourceEntityId,snapshotHash:candidate.snapshotHash})).status,'applied');
 // Satisfy the actual independent commercial classification workflow in the
 // private fixture, rather than assigning record_class or ignoring its gate.
 for(const role of ['approver','executor'])await q("INSERT INTO users(id,email,password_hash,role,auth_provider,email_verified) VALUES($1,$2,$3,'admin','local',now())",[h.userId(role),h.email(role),h.passwordHash]);
 const classifier=await import('../../server/services/commercial-classification-authority');
 const link=await one("SELECT id FROM contact_business_link_decisions WHERE contact_id=$1 AND business_id=$2 AND decision='verified' AND superseded_at IS NULL",[c.id,b.id]);assert.ok(link);
 const classification=await classifier.createPreviewCommand({idempotencyKey:randomUUID(),subjectType:'contact',subjectId:c.id,targetClass:'production',requestedBy:actor.id,evidenceFields:{review_source:'private acceptance fixture',evidence_reference:'source-event-'+c._sourceEventId,classification_reason:'Reviewed native source and independent business link'},evidenceRefs:[{kind:'contact_source_event',id:c._sourceEventId},{kind:'business_link_decision',id:link.id}]});
 assert.equal((await classifier.approveCommand({commandId:classification.commandId,approvedBy:actor.id,versionLock:0})).approved,false,'requester cannot approve own classification');
 assert.equal((await classifier.approveCommand({commandId:classification.commandId,approvedBy:h.userId('approver'),versionLock:0})).approved,true);
 assert.equal((await classifier.executeApprovedCommand(classification.commandId,h.userId('approver'))).executed,false,'approver cannot execute own classification');
 const classified=await classifier.executeApprovedCommand(classification.commandId,h.userId('executor'));assert.equal(classified.executed,true,JSON.stringify(classified));observations.classification=classified;
 assert.equal(await classifier.getCurrentClass('contact',c.id),'production');
 const operation=randomUUID(),token=hashEmailToken(email)!;
 await q("INSERT INTO provider_operations(id,provider,operation_type,purpose,idempotency_key,actor_type,target_fingerprint,state) VALUES($1,'zerobounce','email_validation','certification',$3,'system',$2,'completed')",[operation,'business:'+b.id,'local-'+operation]);
 await q("INSERT INTO provider_observations(provider,operation_id,subject_type,subject_id,email_token_hash,subject_generation,outcome,retryable,observed_at,expires_at) VALUES('zerobounce',$1,'contact',$2,$3,1,'valid',false,now()-interval '1 hour',now()+interval '29 days')",[operation,c.id,token]);
 await q("UPDATE contacts SET email_status='valid',email_token_hash=$2,email_validation_updated_at=now() WHERE id=$1",[c.id,token]);
 const [campaign]=await h.db.insert(schema.campaigns).values({name:'Original immutable package',status:'draft',totalSteps:3,createdBy:actor.id}).returning();
 const [sequence]=await h.db.insert(schema.followUpSequences).values({name:'Original immutable package',status:'paused',triggerType:'manual',triggerConfig:null,sequenceFamily:'sfp-v2-cold-automotive',totalSteps:3}).returning();
 const touches=[{subject:'A question about payments',body:'Hello {{firstName}}, would a short conversation about payment processing help?',delayDays:0},{subject:'Following up',body:'Hello {{firstName}}, may I share more information?',delayDays:3},{subject:'Closing the loop',body:'Hello {{firstName}}, please reply if useful.',delayDays:5}];
 for(const [i,t] of touches.entries()){
  await h.db.insert(schema.campaignSteps).values({campaignId:campaign.id,stepOrder:i+1,stepType:i?'follow_up':'initial_outreach',subject:t.subject,bodyTemplate:t.body,delayDays:t.delayDays,channel:'email'});
  await h.db.insert(schema.sequenceSteps).values({sequenceId:sequence.id,stepOrder:i+1,actionType:'email',subject:t.subject,body:t.body,delayDays:t.delayDays,config:{format:'plain_text'}});
 }
 const hash=await computeLivePackageContentHash(h.db,campaign.id,sequence.id),version=randomUUID();
 await q("INSERT INTO sfp_campaign_package_versions(id,package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id) VALUES($1,'sfp.automotive.v2','Automotive',$2,'Original',$3,'Original','sfp-v2-cold-automotive',$4,'current',$5)",[version,campaign.id,sequence.id,hash,actor.id]);
 const saved=await h.request('admin','POST','/api/communications/future-revisions',{commandId:randomUUID(),packageKey:'sfp.automotive.v2',expectedVersionId:version,expectedContentHash:hash,name:'Adopted native positive',setup:{goal:'Review a useful response',offer:'Reviewed payment comparison',senderPolicy:'sfp_cold',channel:'email',timezonePolicy:'dispatch_policy',stopRules:{reply:true,optOut:true,bounce:true}},touches});
 assert.equal(saved.status,200,JSON.stringify(saved.body));const future=saved.body;
 const [next]=await h.db.select().from(schema.campaigns).where(eq(schema.campaigns.id,future.campaignId));
 const steps=await h.db.select().from(schema.campaignSteps).where(eq(schema.campaignSteps.campaignId,future.campaignId));
 // Derive record completeness with the native scorer; don't seed a qualified decision.
 await h.db.update(schema.contacts).set({assignedTo:h.email('admin'),vertical:'Automotive',primaryOfferPath:'statement_review',city:'Miami',state:'FL',phone:'+15555550123'}).where(eq(schema.contacts.id,c.id));
 const readiness=await import('../../server/services/contact-readiness');
 const updated=await storage.getContact(c.id);assert.ok(updated);
 const score=readiness.computeDataReadinessScore(updated!);assert.ok(score.score>=60,JSON.stringify(score));
 await h.db.update(schema.contacts).set({dataReadinessScore:score.score,readinessModelVersion:readiness.READINESS_MODEL_VERSION,readinessUpdatedAt:new Date()}).where(eq(schema.contacts.id,c.id));
 const companion=process.env.CRM_COLD_SUPPRESSION_COMPANION==='1'?await(await import('./cold-suppression-companion')).coldSuppressionCompanion(h,actor):null;
 if(companion)assert.equal(observations.scenario,'suppression');
 const audienceSize=companion?2:1;
 const engine=await import('../../server/services/campaign-engine');
 const previewId=await engine.startCampaignPreviewAsync(future.campaignId,actor.id);
 const preview=await one('SELECT * FROM campaign_previews WHERE id=$1',[previewId]);
 observations.nativePreview=preview;assert.equal(preview.status,'done');assert.equal(preview.eligible_count,audienceSize,JSON.stringify(preview));
 const members=await q('SELECT * FROM campaign_preview_members WHERE preview_id=$1',[previewId]);assert.equal(members.length,audienceSize);assert.ok(members.some(m=>m.contact_id===c.id));
 const previewDecision=await one('SELECT decision,input_snapshot FROM cr04_channel_decisions WHERE id=$1',[members[0].cr04_decision_id]);assert.equal(previewDecision.decision,'qualified');assert.equal(previewDecision.input_snapshot.qualificationBoundary,'preview');
 const notQueued=await engine.queueFrozenCampaignPreviewMembers(future.campaignId,previewId,actor.id);assert.equal(notQueued.queued,0);assert.equal(notQueued.queueRunId,null);assert.equal((await one('SELECT consumed_at FROM campaign_previews WHERE id=$1',[previewId])).consumed_at,null);

 const qualification=await (await import('../../server/services/cr04-cohort-ready-authority')).evaluateCr04ChannelQualification(c.id,{channel:'email',campaignId:future.campaignId,contentVersion:computeTargetingHash(next,steps),senderVersion:'sender-policy-v1',replyRouteVersion:'campaign-reply-v1'});
 assert.equal(qualification.qualified,false,'draft preview must not become an execution qualification');assert.ok(qualification.reasonCodes.includes('DEPENDENCY_UNAVAILABLE'));
 observations.executionQualification=qualification;
 const contentHash=(await one('SELECT content_hash FROM sfp_campaign_package_versions WHERE id=$1',[future.packageVersionId])).content_hash;
 const base={revisionId:future.revisionId,expectedContentHash:contentHash,expectedVersion:1};
 const review=await h.request('admin','POST','/api/communications/future-revisions/review',{revisionId:future.revisionId,expectedContentHash:contentHash,expectedCampaignRevision:1,previewId,commandId:randomUUID(),confirm:'APPROVE CONTENT ONLY'});assert.equal(review.status,200,JSON.stringify(review.body));
 const adopted=await h.request('admin','POST','/api/communications/future-revisions/adoption',{...base,expectedVersion:0,operation:'adopt',commandId:randomUUID(),confirm:'ADOPT EXACT AUDIENCE HELD'});assert.equal(adopted.status,200,JSON.stringify(adopted.body));
 const prepared=await h.request('admin','POST','/api/communications/future-revisions/prepare',{...base,offset:0,limit:audienceSize});assert.equal(prepared.status,200,JSON.stringify(prepared.body));observations.prepared=prepared.body;
 const membership=prepared.body.results[0];assert.equal(membership.preparationState,'ready_held',JSON.stringify(membership));assert.ok(membership.enrollmentId);
 const account='sales@meetlibertybancard.com';
 await q("INSERT INTO sending_identities(label,domain,email_address,is_active,warmup_status,daily_limit,sent_today) VALUES('Local provider','meetlibertybancard.com',$1,true,'warm',20,0)",[account]);
 const imap=await import('../../server/services/sfp-sales-imap-reader');
 const fake:any={connect:async()=>{},close:()=>{},list:async()=>[],mailbox:{uidValidity:1n,uidNext:1},getMailboxLock:async(_p:any,o:any)=>{assert.equal(o.readOnly,true);return {release:()=>{}};},search:async()=>[]};
 assert.equal((await imap.pollSalesImapOnce({config:imap.salesImapConfig,client:()=>fake})).status,'polled');
 await storage.setSystemSetting('compliance_mailing_address','123 Synthetic Avenue, Example, FL 33130');
 await storage.setSystemSetting('emailChannelPaused',false);await storage.setSystemSetting('coldEmailChannelPaused',false);
 const control=await import('../../server/services/outbound-control-service');await control.initializePauseControl();
 await control.applyPauseMutation({outboundGlobalPaused:false,reason:'Private synthetic adopted provider fixture',actor:actor.id,idempotencyKey:randomUUID()});
 const coordinator=(await import('../../server/services/outbound-queue-coordinator')).outboundQueueCoordinator;
 await coordinator.approveRelease(['sequences'],actor.id);
 const forged=await h.request('admin','POST','/api/communications/future-revisions/release-preview',{...base,expiresInHours:1,rfcMessageId:'<untrusted@payload.test>'});assert.equal(forged.status,400,'untrusted payload cannot supply receipt identity');
 const releasePreview=await h.request('admin','POST','/api/communications/future-revisions/release-preview',{...base,expiresInHours:1});assert.equal(releasePreview.status,200,JSON.stringify(releasePreview.body));assert.equal(releasePreview.body.size,audienceSize);
 const released=await h.request('admin','POST','/api/communications/future-revisions/release-exact',{...base,expiresInHours:1,snapshotHash:releasePreview.body.snapshotHash,commandId:randomUUID(),confirm:'RELEASE EXACT AUDIENCE'});assert.equal(released.status,200,JSON.stringify(released.body));
 observations.release=released.body.release;
 local=await (await import('../../server/services/communications/local-mail-provider')).openLocalMailProvider(account);
 const worker=await import('../../server/services/sequence-worker');
 const scenario=observations.scenario;lose=scenario==='uncertain';
 if(scenario==='suppression')await q('UPDATE contacts SET do_not_contact=true WHERE id=$1',[c.id]);
 if(scenario==='expiry'){const expiry=new Date(new Date(observations.release.admissionClosesAt).getTime()+1000);observations.expiryAsOf=expiry.toISOString();observations.expiry=await(await import('../../server/services/sfp-canonical-release')).reconcileCanonicalReleases(expiry);}
 observations.worker=await worker.processSequenceEnrollments({canonicalReleaseOnly:true});
 observations.membership=await one('SELECT status,current_step,next_action_at,metadata FROM sequence_enrollments WHERE id=$1',[membership.enrollmentId]);
 observations.attempts=await q('SELECT id,idempotency_key,status,failure_reason,provider_message_id,sent_at FROM outbound_send_log WHERE sequence_enrollment_id=$1',[membership.enrollmentId]);
 observations.audit=await q("SELECT action,details FROM audit_logs WHERE entity_id=$1 ORDER BY id DESC LIMIT 12",[c.id]);
 observations.provider=local.read();observations.providerDirectory=local.directory;
 const report=async()=>{
  const params=new URLSearchParams({sequenceId:String(future.sequenceId),totals:'true',from:new Date(Date.now()-86400000).toISOString(),until:new Date(Date.now()+86400000).toISOString()});
  const result=await h.request('admin','GET','/api/inbox/sent-email?'+params);assert.equal(result.status,200,JSON.stringify(result.body));return result.body;
 };
 if(scenario==='expiry'||scenario==='suppression'){
  assert.equal(local.read().accepted.length,companion?1:0);assert.equal(observations.attempts.length,0,JSON.stringify(observations));
  if(companion){
   assert.equal(local.read().accepted[0].to,companion.email);
   const peer=prepared.body.results.find((r:any)=>r.contactId===companion.id);assert.ok(peer?.enrollmentId);
   observations.companion=await one('SELECT contact_id,current_step,status FROM sequence_enrollments WHERE id=$1',[peer.enrollmentId]);assert.equal(observations.companion.current_step,1);
   assert.ok(observations.audit.some((a:any)=>a.action==='sequence_enrollment_blocked_contactability'&&a.details?.reason==='Contact is marked Do Not Contact'));
   observations.pairedSuppression={blockedContact:c.id,eligibleContact:companion.id,blockedAttempts:0,acceptedPeer:1,reasonRecorded:true};
  }
  if(scenario==='expiry'){assert.equal(observations.expiry.unsentReturnedToHeld,1);assert.equal(observations.membership.status,'paused');assert.equal(observations.membership.metadata.outboundAuthorized,false);assert.equal(observations.membership.metadata.canonicalRelease,undefined);}
  assert.equal((await report()).population.accepted,companion?1:0);observations.verdict=companion?'PASS_PAIRED_SUPPRESSION_WITH_ELIGIBLE_PEER':'PASS_NO_PROVIDER_AFTER_'+scenario.toUpperCase();
  console.log(companion?'PASS paired suppression: blocked recipient has zero attempts and a recorded DNC reason; the second qualified released recipient is accepted once.':'PASS adopted cold '+scenario+': real released recipient is refused before any fake provider attempt');
 }else{
  assert.equal(local.read().accepted.length,1,JSON.stringify(observations));
  const accepted=local.read().accepted[0],rfc=(await import('../../server/services/website-email-contracts')).deriveRfcMessageId(observations.attempts[0].idempotency_key);
  assert.equal(accepted.messageId,rfc,'provider Message-ID is the owned server derivation');
  if(scenario==='uncertain'){
   assert.equal(observations.attempts[0].status,'dispatching');assert.equal(observations.membership.status,'paused');assert.equal(observations.membership.current_step,0);assert.equal(observations.membership.metadata.canonicalRelease.hold,'UNCERTAIN_DELIVERY');
   const before=await report();assert.equal(before.population.uncertain,1);assert.equal(before.population.accepted,0);assert.equal(before.items[0].status,'dispatching');
   const {spawnCertificationTsx,waitForCertificationChild}=await import('../certification-child-process');await waitForCertificationChild(spawnCertificationTsx('scripts/qa/cold-restart-probe.ts'));
   local=await (await import('../../server/services/communications/local-mail-provider')).openLocalMailProvider(account,local.directory);assert.equal(local.read().attempts,1);
  }else{
   assert.equal(observations.attempts[0].status,'sent');assert.equal(observations.membership.current_step,1);
   await worker.processSequenceEnrollments({canonicalReleaseOnly:true});assert.equal(local.read().attempts,1);
  }
  // Actual native Sent metadata reader, not an operator-provided status flag.
  fake.list=async()=>[{path:'Sent',name:'Sent',specialUse:'\\Sent',flags:new Set()}];
  fake.getMailboxLock=async(path:string,o:any)=>{assert.equal(o.readOnly,true);fake.mailbox={uidValidity:path==='Sent'?888n:1n,uidNext:path==='Sent'?2:1};return {release:()=>{}};};
  fake.search=async(query:any)=>query.body?[]:[1];
  fake.fetchAll=async()=>[{uid:1,seq:1,flags:new Set(['\\Seen']),internalDate:new Date(accepted.acceptedAt),envelope:{from:[{address:account}],subject:accepted.subject,messageId:rfc},headers:Buffer.from('From: '+account+'\r\nMessage-ID: '+rfc+'\r\nSubject: '+accepted.subject+'\r\n'),bodyStructure:{type:'text/plain'}}];
  assert.equal((await imap.pollSalesImapOnce({config:imap.salesImapConfig,client:()=>fake})).status,'polled');
  const nativeId=imap.salesInboxMessageId('Sent','888',1);
  const evidence=await one("SELECT id FROM crm_communication_receipts WHERE source='sales' AND account_id=$1 AND provider_event_id=$2",[account,'imap:'+nativeId]);assert.ok(evidence);
  const reconciler=await import('../../server/services/communications/canonical-sent-evidence');
  const reconciled=await reconciler.reconcileCanonicalSentEvidence(evidence.id);assert.equal(reconciled.state,'accepted');
  assert.equal((await reconciler.reconcileCanonicalSentEvidence(evidence.id)).eventId,(reconciled as any).eventId);
  assert.equal(Number((await one("SELECT count(*) n FROM communication_events WHERE contact_id=$1 AND direction='outbound'",[c.id])).n),1);
  if(scenario==='uncertain'){
   assert.equal((await one('SELECT status FROM sequence_enrollments WHERE id=$1',[membership.enrollmentId])).status,'paused','observed acceptance does not lift a journey hold');
   const resolve=await(await import('../../server/services/sfp-canonical-release')).resolveCanonicalHold(membership.enrollmentId,'delivered');assert.equal(resolve.resolved,true);
   await worker.processSequenceEnrollments({canonicalReleaseOnly:true});
   assert.equal((await one('SELECT current_step FROM sequence_enrollments WHERE id=$1',[membership.enrollmentId])).current_step,1);
  }
  const acceptedReport=await report();observations.acceptedReport=acceptedReport;
  assert.equal(acceptedReport.population.accepted,1);assert.equal(acceptedReport.population.uncertain,0);assert.equal(acceptedReport.population.delivered,0);assert.equal(acceptedReport.items[0].status,'sent');
  assert.equal(acceptedReport.items[0].lineage.packageVersionId,future.packageVersionId);assert.equal(acceptedReport.items[0].lineage.revisionEvidence,contentHash);
  const receivedAt=new Date(),replyId='<reply-'+randomUUID()+'@recipient.fixture.test>';
  const reply={providerMessageId:'reply-native',salesMessageId:'999:1',threadId:null,receivedAt,recipientHeaders:[],headers:{from:c.email,subject:'Re: '+accepted.subject,messageId:replyId,inReplyTo:rfc,references:rfc,autoSubmitted:null,precedence:null,xAutoreply:null,xFailedRecipients:null,contentType:'text/plain',labelIds:[]}};
  const replyOwner=await import('../../server/services/sfp-sales-reply');assert.equal(await replyOwner.recordSfpMailforgeReply(account,reply,receivedAt),'applied');assert.equal(await replyOwner.recordSfpMailforgeReply(account,reply,receivedAt),'duplicate');
  const [enrollment]=await h.db.select().from(schema.sequenceEnrollments).where(eq(schema.sequenceEnrollments.id,membership.enrollmentId));const frozenSequence=await storage.getFollowUpSequence(future.sequenceId);
  assert.equal(await worker.applyReplyDecision(enrollment,frozenSequence,1),'stopped');
  assert.equal((await one('SELECT status FROM sequence_enrollments WHERE id=$1',[membership.enrollmentId])).status,'completed');
  const replied=await report();observations.repliedReport=replied;assert.equal(replied.population.accepted,1);assert.equal(replied.population.replied_recipients,1);assert.equal(replied.population.delivered,0);
  await worker.processSequenceEnrollments({canonicalReleaseOnly:true});assert.equal(local.read().attempts,1);assert.equal(local.read().accepted.length,1);
  assert.equal(Number((await one("SELECT count(*) n FROM communication_events WHERE contact_id=$1 AND direction='outbound'",[c.id])).n),1);
  assert.equal(Number((await one("SELECT count(*) n FROM communication_events WHERE contact_id=$1 AND direction='inbound'",[c.id])).n),1);
  observations.verdict='PASS_'+scenario.toUpperCase()+'_ACCEPTED_RECONCILED_REPLY_NO_DUPLICATE';
  console.log('PASS adopted cold '+scenario+': native audience/prepare/release -> real worker/SMTP -> durable provider; Sent evidence and reply are idempotent, exact status/lineage reconcile, delivery stays unobserved and provider acceptance stays one');
 }
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);assert.equal(h.externalCalls(),0);
}finally{
 writeFileSync((process.env.CRM_COLD_RESULT_DIR??'artifacts/communications/followup/adopted-cold')+'/runtime.json',JSON.stringify(observations,null,2)+'\n');
 await h.close();
}
