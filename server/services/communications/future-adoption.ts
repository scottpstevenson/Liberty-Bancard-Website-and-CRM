import {createHash} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db';
import {type WorkActor} from '../work-item-command';
import {CommunicationError} from './recovery-store';
import {readFutureRevisions} from './revision-review';
import {readExactAudienceReview} from './exact-audience-review';
import {computeLivePackageContentHash,lockLivePackageContentRows} from '../cro03/sfp-campaign-packages';
import {auditChange} from '../audit-change';
const rows=(r:any):any[]=>r.rows??[];
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
const base={revisionId:z.string().uuid(),expectedVersion:z.number().int().nonnegative(),expectedContentHash:z.string().length(64)};
export const adoptionInput=z.object({...base,commandId:z.string().uuid(),operation:z.enum(['adopt','rollback']),confirm:z.enum(['ADOPT EXACT AUDIENCE HELD','ROLL BACK UNRELEASED ADOPTION'])}).strict();
async function principal(tx:Tx,actor:WorkActor){
 const u=rows(await tx.execute(sql`SELECT * FROM users WHERE id=${actor.id} FOR SHARE`))[0];
 if(!u||u.role!=='admin'||u.account_state!=='active'||u.auth_epoch!==actor.authEpoch||u.account_version!==actor.accountVersion)throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
 return u;
}
async function context(tx:Tx,actor:WorkActor,input:z.infer<z.ZodObject<typeof base>>){
 await principal(tx,actor);
 const r=rows(await tx.execute(sql`SELECT r.*,p.package_key,p.content_hash FROM crm_campaign_future_revisions r JOIN sfp_campaign_package_versions p ON p.id=r.package_version_id WHERE r.id=${input.revisionId}::uuid FOR SHARE OF r,p`))[0];
 if(!r||r.content_hash!==input.expectedContentHash)throw new CommunicationError(409,'FUTURE_REVISION_CHANGED');
 const adoption=rows(await tx.execute(sql`SELECT * FROM crm_campaign_future_adoptions WHERE revision_id=${r.id}::uuid FOR UPDATE`))[0];
 await lockLivePackageContentRows(tx,r.campaign_id,r.sequence_id);
 if(await computeLivePackageContentHash(tx,r.campaign_id,r.sequence_id)!==input.expectedContentHash)throw new CommunicationError(409,'PACKAGE_LIVE_DRIFT');
 return {revision:r,adoption};
}
/** Durable exact-audience selection. No current package pointer, existing
 * enrollment, release control, pause state or provider is modified. */
export async function commandFutureAdoption(actor:WorkActor,raw:unknown,existingTx?:Tx){
 const input=adoptionInput.parse(raw),hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 if(input.confirm!==(input.operation==='adopt'?'ADOPT EXACT AUDIENCE HELD':'ROLL BACK UNRELEASED ADOPTION'))throw new CommunicationError(400,'ADOPTION_CONFIRMATION_REQUIRED');
 const execute=async(tx:Tx)=>{
  await principal(tx,actor);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'future-adoption:'+input.revisionId},0))`);
  const prior=rows(await tx.execute(sql`SELECT * FROM crm_campaign_revision_commands WHERE actor_id=${actor.id} AND command_id=${input.commandId}::uuid`))[0];
  if(prior){if(prior.payload_hash!==hash)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');return {...prior.result,replayed:true};}
  const {revision:r,adoption}=await context(tx,actor,input);
  if((adoption?.version??0)!==input.expectedVersion)throw new CommunicationError(409,'ADOPTION_VERSION_CONFLICT');
  let saved:any;
  if(input.operation==='adopt'){
   if(adoption)throw new CommunicationError(409,'ADOPTION_ALREADY_RECORDED_CREATE_NEW_REVISION');
   const current=(await readFutureRevisions(actor,r.package_key,tx)).find(v=>v.id===r.id);
   if(!current?.reviewCurrent)throw new CommunicationError(409,'CURRENT_EXACT_AUDIENCE_REVIEW_REQUIRED');
   const review=rows(await tx.execute(sql`SELECT * FROM crm_campaign_revision_reviews WHERE revision_id=${r.id}::uuid FOR SHARE`))[0];
   const preview=rows(await tx.execute(sql`SELECT * FROM campaign_previews WHERE id=${review.preview_id} AND consumed_at IS NULL AND expires_at>(now() AT TIME ZONE 'UTC') FOR SHARE`))[0];
   if(!preview)throw new CommunicationError(409,'CURRENT_EXACT_AUDIENCE_REVIEW_REQUIRED');
   const exact=await readExactAudienceReview(tx,preview);
   if(!exact.size||exact.hash!==review.audience_hash)throw new CommunicationError(409,'EXACT_AUDIENCE_EMPTY_OR_CHANGED');
   saved=rows(await tx.execute(sql`INSERT INTO crm_campaign_future_adoptions(revision_id,actor_id,command_id,content_hash,audience_hash,audience_bindings,expires_at,state)
    VALUES(${r.id}::uuid,${actor.id},${input.commandId}::uuid,${r.content_hash},${exact.hash},${JSON.stringify(exact.bindings)}::jsonb,(SELECT expires_at AT TIME ZONE 'UTC' FROM campaign_previews WHERE id=${preview.id}),'adopted_held') RETURNING state,version`))[0];
  }else{
   if(adoption?.state!=='adopted_held')throw new CommunicationError(409,'ADOPTION_NOT_HELD');
   const history=rows(await tx.execute(sql`SELECT 1 FROM sequence_enrollments e WHERE e.sequence_id=${r.sequence_id} AND (coalesce(e.current_step,0)>0 OR e.metadata ? 'canonicalRelease' OR EXISTS(SELECT 1 FROM outbound_send_log l WHERE l.sequence_enrollment_id=e.id)) LIMIT 1`));
   if(history.length)throw new CommunicationError(409,'RELEASE_OR_DISPATCH_HISTORY_REQUIRES_RELEASE_AUTHORITY_REVIEW');
   saved=rows(await tx.execute(sql`UPDATE crm_campaign_future_adoptions SET state='rolled_back',version=version+1,rolled_back_at=now() WHERE revision_id=${r.id}::uuid RETURNING state,version`))[0];
  }
  const result={revisionId:r.id,...saved,providerEffects:0,releaseEligible:false,replayed:false};
  await tx.execute(sql`INSERT INTO crm_campaign_revision_commands(actor_id,command_id,payload_hash,result) VALUES(${actor.id},${input.commandId}::uuid,${hash},${JSON.stringify(result)}::jsonb)`);
  await auditChange({userId:actor.id,action:'future_revision_'+input.operation,entityType:'campaign',entityId:r.campaign_id,details:result},tx);
  return result;
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
const prepareInput=z.object({...base,offset:z.number().int().min(0).max(5000).default(0),limit:z.number().int().positive().max(25).default(25)}).strict();
/** Uses the existing preparation owner. Its paid/provider and release gates
 * are neither overridden nor replaced. Per-contact refusals are retained. */
export async function prepareFutureAudience(actor:WorkActor,raw:unknown){
 const input=prepareInput.parse(raw);
 const c=await db.transaction(async tx=>{
  const c=await context(tx,actor,input);
  if(c.adoption?.version!==input.expectedVersion||c.adoption.state!=='adopted_held'||new Date(c.adoption.expires_at)<=new Date())throw new CommunicationError(409,'ADOPTION_NOT_CURRENT');
  return c;
 });
 const bindings=c.adoption.audience_bindings as Array<{contactId:number}>;
 const selected=bindings.slice(input.offset,input.offset+input.limit),results=[];
 const {prepareCanonicalRecipient}=await import('../canonical-recipient-preparation');
 for(const recipient of selected){
  const result=await prepareCanonicalRecipient({contactId:recipient.contactId,sequenceId:c.revision.sequence_id,source:'guided_future_revision',actor:{actorId:actor.id,role:'admin',email:null},beforeWrite:async(tx:any)=>{
   await principal(tx,actor);
   const valid=rows(await tx.execute(sql`SELECT 1 FROM crm_campaign_future_adoptions WHERE revision_id=${input.revisionId}::uuid AND state='adopted_held' AND version=${input.expectedVersion} AND expires_at>now() FOR SHARE`));
   if(!valid.length)throw new CommunicationError(409,'ADOPTION_NOT_CURRENT');
  }});
  results.push({contactId:recipient.contactId,...result});
 }
 return {revisionId:input.revisionId,results,nextOffset:input.offset+selected.length<bindings.length?input.offset+selected.length:null,providerEffects:0,releaseEligible:false};
}
const releaseInput=z.object({...base,expiresInHours:z.number().int().positive().max(72),snapshotHash:z.string().length(64).optional(),commandId:z.string().uuid().optional(),confirm:z.literal('RELEASE EXACT AUDIENCE').optional()}).strict();
/** Exact membership mapping and current restrictive audience state precede the
 * existing release service. No replacement candidates or transport overrides. */
export async function futureAudienceRelease(actor:WorkActor,raw:unknown,execute=false){
 const input=releaseInput.parse(raw);
 const release=await import('../sfp-canonical-release');
 if(execute&&input.commandId&&input.snapshotHash){
  const control=await release.readCanonicalReleaseControl();
  const receipt=control.releases.find(r=>r.commandKeyHash===createHash('sha256').update(input.commandId!).digest('hex'));
  if(receipt){
   await db.transaction(async tx=>{
    const c=await context(tx,actor,input);
    if(receipt.snapshotHash!==input.snapshotHash||c.adoption?.version!==input.expectedVersion)throw new CommunicationError(409,'RELEASE_RECEIPT_SCOPE_CHANGED');
    const memberships=rows(await tx.execute(sql`SELECT id FROM sequence_enrollments WHERE sequence_id=${c.revision.sequence_id} AND id IN (${sql.join(receipt.enrollmentIds.map(id=>sql`${id}`),sql`,`)})`));
    if(memberships.length!==receipt.enrollmentIds.length)throw new CommunicationError(409,'RELEASE_RECEIPT_SCOPE_CHANGED');
   });
   return {replayed:true,release:receipt,control};
  }
 }
 const ids=await db.transaction(async tx=>{
  const {revision:r,adoption}=await context(tx,actor,input);
  if(adoption?.version!==input.expectedVersion||adoption.state!=='adopted_held'||new Date(adoption.expires_at)<=new Date())throw new CommunicationError(409,'ADOPTION_NOT_CURRENT');
  const review=rows(await tx.execute(sql`SELECT * FROM crm_campaign_revision_reviews WHERE revision_id=${r.id}::uuid FOR SHARE`))[0];
  const preview=rows(await tx.execute(sql`SELECT * FROM campaign_previews WHERE id=${review.preview_id} FOR SHARE`))[0];
  const current=await readExactAudienceReview(tx,preview);
  if(current.hash!==adoption.audience_hash)throw new CommunicationError(409,'ADOPTED_AUDIENCE_CHANGED');
  const found=rows(await tx.execute(sql`SELECT e.id,e.contact_id FROM sequence_enrollments e JOIN cr04_enrollment_intents i ON i.enrollment_id=e.id AND i.contact_id=e.contact_id AND i.sequence_id=e.sequence_id
   WHERE e.sequence_id=${r.sequence_id} AND i.preparation_state='ready_held' AND e.metadata->>'canonicalPreparationId'=i.id::text AND i.preparation_snapshot->>'packageVersionId'=${r.package_version_id}::text AND e.status='paused' AND NOT(e.metadata ? 'canonicalRelease') ORDER BY e.contact_id`));
  const wanted=current.bindings.map(b=>b.contactId).sort((a,b)=>a-b);
  if(!wanted.length||JSON.stringify(found.map(r=>r.contact_id))!==JSON.stringify(wanted))throw new CommunicationError(409,'EXACT_AUDIENCE_NOT_READY');
  return found.map(r=>r.id) as number[];
 });
 if(!execute)return release.previewCanonicalRelease(ids.length,undefined,{includeReview:true,enrollmentIds:ids,expiresInHours:input.expiresInHours});
 if(!input.commandId||!input.snapshotHash||input.confirm!=='RELEASE EXACT AUDIENCE')throw new CommunicationError(400,'EXACT_RELEASE_PREVIEW_REQUIRED');
 return release.executeCanonicalRelease({requestedLimit:ids.length,enrollmentIds:ids,expiresInHours:input.expiresInHours,snapshotHash:input.snapshotHash,commandKey:input.commandId,actorId:actor.id,validateLocalAdmission:async client=>{
  const {rows:[u]}=await client.query('SELECT role,account_state,auth_epoch,account_version FROM users WHERE id=$1 FOR SHARE',[actor.id]);
  if(!u||u.role!=='admin'||u.account_state!=='active'||u.auth_epoch!==actor.authEpoch||u.account_version!==actor.accountVersion)throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
  const {rows:[a]}=await client.query("SELECT 1 FROM crm_campaign_future_adoptions WHERE revision_id=$1 AND version=$2 AND state='adopted_held' AND expires_at>now() FOR SHARE",[input.revisionId,input.expectedVersion]);
  if(!a)throw new CommunicationError(409,'ADOPTION_NOT_CURRENT');
 }});
}
