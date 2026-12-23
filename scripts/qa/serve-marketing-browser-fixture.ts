/** Integrated adopted cold package: real owners; only the final SMTP provider is fake. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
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
const directory=mkdtempSync(path.join(tmpdir(),'crm-marketing-browser-'));
let vite:{close:()=>Promise<void>}|undefined;
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/communications-workspace')).registerCommunicationsWorkspace(app);(await import('../../server/routes/sent-email')).registerSentEmailRoutes(app);
 (await import('../../server/routes/campaigns')).registerCampaignsRoutes(app);
 (await import('../../server/routes/templates-settings')).registerTemplatesSettingsRoutes(app);
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
 (await import('../../server/routes/analytics')).registerAnalyticsRoutes(app);},undefined,{backgroundProfile:'off'});
const q=async(s:string,p:unknown[]=[]) => (await h.pool.query(s,p)).rows as any[];
const one=async(s:string,p:unknown[]=[]) =>(await q(s,p))[0];
const observations:any={scenario:process.env.CRM_COLD_CASE??'positive',provider:'durable local SMTP only',steps:[]};
try{
 const schema=await import('../../shared/schema');
 const {storage}=await import('../../server/storage');
 const {computeLivePackageContentHash}=await import('../../server/services/cro03/sfp-campaign-packages');
 const {hashEmailToken}=await import('../../server/services/provider-readiness-decision');
 const user=await one('SELECT id,auth_epoch,account_version FROM users WHERE id=$1',[h.userId('admin')]);
 const actor={id:user.id,authEpoch:user.auth_epoch,accountVersion:user.account_version};
 const program=randomUUID();
 await q("INSERT INTO sfp_programs(id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by) VALUES($1,'Local adopted program',ARRAY['12086'],ARRAY['Automotive'],2,true,$2)",[program,actor.id]);
 const recipients=[];
 async function recipient(){const place='local-'+randomUUID(),email=randomUUID()+'@recipient.fixture.test';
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
 for(const role of ['approver','executor'])await q("INSERT INTO users(id,email,password_hash,role,auth_provider,email_verified) VALUES($1,$2,$3,'admin','local',now()) ON CONFLICT(id) DO NOTHING",[h.userId(role),h.email(role),h.passwordHash]);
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

 const readiness=await import('../../server/services/contact-readiness');const full=await storage.getContact(c.id);assert.ok(full);const score=readiness.computeDataReadinessScore(full);assert.ok(score.score>=60);await h.db.update(schema.contacts).set({dataReadinessScore:score.score,readinessModelVersion:readiness.READINESS_MODEL_VERSION,readinessUpdatedAt:new Date()}).where(eq(schema.contacts.id,c.id));
 return {contactId:c.id,email,sourceEvent:c._sourceEventId,businessId:b.id};
 }
 for(let i=0;i<2;i++)recipients.push(await recipient());
 const [campaign]=await h.db.insert(schema.campaigns).values({name:'AC17 original immutable package',status:'draft',totalSteps:3,createdBy:actor.id}).returning();
 const [sequence]=await h.db.insert(schema.followUpSequences).values({name:'AC17 original immutable package',status:'paused',triggerType:'manual',triggerConfig:null,sequenceFamily:'sfp-v2-cold-automotive',totalSteps:3}).returning();
 const touches=[{subject:'A question about payments',body:'Hello {{firstName}}, would a short conversation about payment processing help?',delayDays:0},{subject:'Following up',body:'Hello {{firstName}}, may I share more information?',delayDays:3},{subject:'Closing the loop',body:'Hello {{firstName}}, please reply if useful.',delayDays:5}];
 for(const [i,t] of touches.entries()){
  await h.db.insert(schema.campaignSteps).values({campaignId:campaign.id,stepOrder:i+1,stepType:i?'follow_up':'initial_outreach',subject:t.subject,bodyTemplate:t.body,delayDays:t.delayDays,channel:'email'});
  await h.db.insert(schema.sequenceSteps).values({sequenceId:sequence.id,stepOrder:i+1,actionType:'email',subject:t.subject,body:t.body,delayDays:t.delayDays,config:{format:'plain_text'}});
 }
 const hash=await computeLivePackageContentHash(h.db,campaign.id,sequence.id),version=randomUUID();
 await q("INSERT INTO sfp_campaign_package_versions(id,package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id) VALUES($1,'sfp.automotive.v2','Automotive',$2,'Original',$3,'Original','sfp-v2-cold-automotive',$4,'current',$5)",[version,campaign.id,sequence.id,hash,actor.id]);
 await q('UPDATE users SET tour_completed_at=now() WHERE id=$1',[actor.id]);
 const account='sales@meetlibertybancard.com';
 await q("INSERT INTO sending_identities(label,domain,email_address,is_active,warmup_status,daily_limit,sent_today) VALUES('Local provider','meetlibertybancard.com',$1,true,'warm',20,0)",[account]);
 const imap=await import('../../server/services/sfp-sales-imap-reader');
 const fake:any={connect:async()=>{},close:()=>{},list:async()=>[],mailbox:{uidValidity:1n,uidNext:1},getMailboxLock:async(_p:any,o:any)=>{assert.equal(o.readOnly,true);return {release:()=>{}};},search:async()=>[]};
 assert.equal((await imap.pollSalesImapOnce({config:imap.salesImapConfig,client:()=>fake})).status,'polled');
 await storage.setSystemSetting('compliance_mailing_address','123 Synthetic Avenue, Example, FL 33130');
 await storage.setSystemSetting('emailChannelPaused',false);await storage.setSystemSetting('coldEmailChannelPaused',false);
 const control=await import('../../server/services/outbound-control-service');await control.initializePauseControl();
 await control.applyPauseMutation({outboundGlobalPaused:false,reason:'Private synthetic adopted provider fixture',actor:actor.id,idempotencyKey:randomUUID()});
 await(await import('../../server/services/outbound-queue-coordinator')).outboundQueueCoordinator.approveRelease(['sequences'],actor.id);
 local=await(await import('../../server/services/communications/local-mail-provider')).openLocalMailProvider(account);
 const state=async()=>({recipients,provider:local.read(),future:await q('SELECT r.id,r.campaign_id,r.sequence_id,r.package_version_id,a.state AS adoption_state FROM crm_campaign_future_revisions r LEFT JOIN crm_campaign_future_adoptions a ON a.revision_id=r.id ORDER BY r.created_at'),enrollments:await q('SELECT id,contact_id,sequence_id,status,current_step,metadata FROM sequence_enrollments ORDER BY id'),attempts:await q('SELECT id,idempotency_key,status,to_address,provider_message_id FROM outbound_send_log ORDER BY id'),externalCalls:h.externalCalls(),blockedNetwork:getBlockedCertificationNetworkAttemptCount()});
 const {requireRole}=await import('../../server/replit_integrations/auth');
 // Fixture-only controls change synthetic inputs or manually tick the actual
 // worker. Product review/adoption/preparation/release routes remain untouched.
 h.app.post('/__fixture/suppress-second',requireRole('admin'),async(_req,res)=>{await q('UPDATE contacts SET do_not_contact=true WHERE id=$1',[recipients[1].contactId]);res.json({suppressed:recipients[1].contactId});});
 h.app.post('/__fixture/tick',requireRole('admin'),async(_req,res)=>{try{const worker=await import('../../server/services/sequence-worker');const result=await worker.processSequenceEnrollments({canonicalReleaseOnly:true});res.json({result,state:await state()});}catch(e){res.status(500).json({error:String(e)});}});
 h.app.get('/__fixture/state',requireRole('admin'),async(_req,res)=>res.json(await state()));
 h.app.get('/__fixture',(_req,res)=>res.type('html').send(`<!doctype html><html><body><h1>AC17 local-only fixture controls</h1><p>Synthetic private database. Only fake SMTP. No live credentials or network fallback. Product approval remains in the actual workspace.</p><a href="/dashboard?department=Marketing">Marketing Home</a><button id="suppress">Suppress second synthetic recipient</button><button id="tick">Tick guarded local worker</button><button id="inspect">Inspect durable state</button><pre id="result"></pre><script>for(const id of ['suppress','tick','inspect'])document.getElementById(id).onclick=async()=>{const token=(await(await fetch('/api/csrf-token')).json()).token;const r=await fetch('/__fixture/'+({suppress:'suppress-second',tick:'tick',inspect:'state'}[id]),id==='inspect'?{}:{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:'{}'});document.getElementById('result').textContent=JSON.stringify(await r.json(),null,2)}</script></body></html>`));
 const cache=path.join(directory,'source');mkdirSync(cache,{recursive:true});
 const {createServer}=await import('vite');const react=(await import('@vitejs/plugin-react')).default;const tailwind=(await import('@tailwindcss/vite')).default;
 vite=await createServer({optimizeDeps:{esbuildOptions:{sourcemap:false}},configFile:false,root:path.resolve('client'),envDir:cache,cacheDir:path.join(cache,'cache'),plugins:[tailwind(),react()],resolve:{dedupe:['@radix-ui/react-focus-scope'],alias:{'@':path.resolve('client/src'),'@shared':path.resolve('shared'),'@assets':path.resolve('attached_assets')}},server:{middlewareMode:true,hmr:false,ws:false},appType:'spa',define:{__RELEASE_SHA__:JSON.stringify('415b18c-ac17-local')}});
 h.app.use('/api',(_req,res)=>res.status(501).json({message:'This peripheral API is outside the bounded Marketing fixture.'}));h.app.use((vite as any).middlewares);
 const manifest={base:h.base,loginUrl:h.base+'/login',homeUrl:h.base+'/dashboard?department=Marketing',email:h.email('admin'),password:h.password,recipients,directory,source:'415b18c',providerEffects:'local fake only'};
 const output=process.env.CRM_MARKETING_RESULT_DIR!;mkdirSync(output,{recursive:true});writeFileSync(path.join(directory,'manifest.json'),JSON.stringify(manifest),{mode:0o600});writeFileSync(path.join(output,'fixture-location.txt'),directory+'\n');
 console.log('READY '+JSON.stringify({base:h.base,directory,recipients}));
 await new Promise<void>(resolve=>{const timer=setTimeout(resolve,40*60*1000);process.once('SIGTERM',()=>{clearTimeout(timer);resolve()});process.once('SIGINT',()=>{clearTimeout(timer);resolve()});});
 observations.final=await state();assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);writeFileSync(path.join(output,'final-state.json'),JSON.stringify(observations,null,2)+'\n');
}finally{await vite?.close();await h.close();rmSync(directory,{recursive:true,force:true});}
