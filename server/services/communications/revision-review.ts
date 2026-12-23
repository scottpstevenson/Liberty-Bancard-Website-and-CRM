import {readReleaseObservations} from './campaign-guidance';
import {readExactAudienceReview} from './exact-audience-review';
import {createHash} from 'node:crypto';
import {eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db';
import {campaigns,campaignSteps,users} from '@shared/schema';
import {workPrincipalFields,type WorkActor} from '../work-item-command';
import {lockLivePackageContentRows,computeLivePackageContentHash} from '../cro03/sfp-campaign-packages';
import {computeTargetingHash} from '../campaign-engine';
import {auditChange} from '../audit-change';
import {CommunicationError} from './recovery-store';
export const campaignSetup=z.object({goal:z.string().trim().min(3).max(500),offer:z.string().trim().min(3).max(1000),
 senderPolicy:z.literal('sfp_cold'),channel:z.literal('email'),timezonePolicy:z.literal('dispatch_policy'),
 stopRules:z.object({reply:z.literal(true),optOut:z.literal(true),bounce:z.literal(true)}).strict()}).strict();
const reviewInput=z.object({commandId:z.string().uuid(),revisionId:z.string().uuid(),expectedContentHash:z.string().min(1).max(128),
 expectedCampaignRevision:z.number().int().positive(),previewId:z.number().int().positive(),confirm:z.literal('APPROVE CONTENT ONLY')}).strict();
type RevisionTx=Parameters<Parameters<typeof db.transaction>[0]>[0];
const rows=(r:any):any[]=>r.rows??[];
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function principal(tx:any,actor:WorkActor){
 const [user]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for('share');
 if(!user || user.role!=='admin' || user.accountState!=='active' || user.authEpoch!==actor.authEpoch || user.accountVersion!==actor.accountVersion)
  throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
}
/** Durable content approval of an immutable future pair, never launch approval.
 * It binds the exact content/setup, campaign version and unexpired audience
 * preview. Native package selection and all dispatch gates stay unchanged. */
export async function reviewFutureRevision(actor:WorkActor,raw:unknown,existingTx?:RevisionTx){
 const input=reviewInput.parse(raw),payloadHash=digest(input);
 const execute=async(tx:RevisionTx)=>{
  await principal(tx,actor);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'future-adoption:'+input.revisionId},0))`);
  const adoption=rows(await tx.execute(sql`SELECT 1 FROM crm_campaign_future_adoptions WHERE revision_id=${input.revisionId}::uuid FOR SHARE`));
  if(adoption.length){
   const review=rows(await tx.execute(sql`SELECT command_id FROM crm_campaign_revision_reviews WHERE revision_id=${input.revisionId}::uuid`))[0];
   if(review?.command_id!==input.commandId)throw new CommunicationError(409,'ADOPTED_REVIEW_IMMUTABLE_CREATE_NEW_REVISION');
  }
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`revision-review:${actor.id}:${input.commandId}`},0))`);
  const saved=rows(await tx.execute(sql`SELECT * FROM crm_campaign_future_revisions WHERE id=${input.revisionId}::uuid FOR SHARE`))[0];
  if(!saved)throw new CommunicationError(404,'REVISION_UNAVAILABLE');
  const pkg=rows(await tx.execute(sql`SELECT * FROM sfp_campaign_package_versions WHERE id=${saved.package_version_id}::uuid FOR SHARE`))[0];
  if(!pkg || pkg.lifecycle_state!=='draft')throw new CommunicationError(409,'FUTURE_REVISION_NOT_DRAFT');
  await lockLivePackageContentRows(tx,saved.campaign_id,saved.sequence_id);
  const hash=await computeLivePackageContentHash(tx,saved.campaign_id,saved.sequence_id);
  if(hash!==input.expectedContentHash || pkg.content_hash!==hash)throw new CommunicationError(409,'PACKAGE_LIVE_DRIFT');
  const setup=campaignSetup.parse(saved.setup),setupHash=digest(setup);
  const [campaign]=await tx.select().from(campaigns).where(eq(campaigns.id,saved.campaign_id));
  if(campaign.status!=='draft' || campaign.contentRevision!==input.expectedCampaignRevision)throw new CommunicationError(409,'CAMPAIGN_VERSION_CONFLICT');
  const sequence=rows(await tx.execute(sql`SELECT status,retired_at FROM follow_up_sequences WHERE id=${saved.sequence_id}`))[0];
  if(sequence?.status!=='paused' || sequence.retired_at)throw new CommunicationError(409,'FUTURE_SEQUENCE_NOT_PAUSED');
  const prior=rows(await tx.execute(sql`SELECT * FROM crm_campaign_revision_commands WHERE actor_id=${actor.id} AND command_id=${input.commandId}::uuid`))[0];
  if(prior&&prior.payload_hash!==payloadHash)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');
  const steps=await tx.select().from(campaignSteps).where(eq(campaignSteps.campaignId,campaign.id));
  const preview=rows(await tx.execute(sql`SELECT * FROM campaign_previews WHERE id=${input.previewId} AND campaign_id=${campaign.id}
    AND status='done' AND consumed_at IS NULL AND expires_at>(now() AT TIME ZONE 'UTC') FOR SHARE`))[0];
  if(!preview || preview.targeting_hash!==computeTargetingHash(campaign,steps))throw new CommunicationError(409,'CURRENT_AUDIENCE_PREVIEW_REQUIRED');
  const audience=await readExactAudienceReview(tx,preview);
  if(prior&&prior.result.audienceHash===audience.hash)return {...prior.result,replayed:true};
  if(prior)throw new CommunicationError(409,'APPROVED_AUDIENCE_CHANGED');
  await tx.execute(sql`INSERT INTO crm_campaign_revision_reviews(revision_id,content_hash,setup_hash,campaign_revision,preview_id,actor_id,command_id,audience_hash,audience_size,audience_bindings)
    VALUES(${saved.id}::uuid,${hash},${setupHash},${campaign.contentRevision},${input.previewId},${actor.id},${input.commandId}::uuid,${audience.hash},${audience.size},${JSON.stringify(audience.bindings)}::jsonb)
    ON CONFLICT(revision_id) DO UPDATE SET content_hash=excluded.content_hash,setup_hash=excluded.setup_hash,campaign_revision=excluded.campaign_revision,
      preview_id=excluded.preview_id,actor_id=excluded.actor_id,command_id=excluded.command_id,reviewed_at=now(),audience_hash=excluded.audience_hash,audience_size=excluded.audience_size,audience_bindings=excluded.audience_bindings`);
  const result={revisionId:saved.id,state:'content_approved_held',audienceHash:audience.hash,audienceSize:audience.size,contentHash:hash,setupHash,previewId:input.previewId,releaseEligible:false,providerEffects:0,replayed:false};
  await tx.execute(sql`INSERT INTO crm_campaign_revision_commands(actor_id,command_id,payload_hash,result) VALUES(${actor.id},${input.commandId}::uuid,${payloadHash},${JSON.stringify(result)}::jsonb)`);
  await auditChange({userId:actor.id,action:'future_revision_content_reviewed',entityType:'campaign',entityId:campaign.id,details:result},tx);
  return result;
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
export async function readFutureRevisions(actor:WorkActor,packageKey:string,existingTx?:RevisionTx){
 const execute=async(tx:RevisionTx)=>{
  await principal(tx,actor);
  const revisions=rows(await tx.execute(sql`SELECT r.id,r.campaign_id AS "campaignId",r.sequence_id AS "sequenceId",r.package_version_id AS "packageVersionId",
    d.state AS "adoptionState",d.version AS "adoptionVersion",d.expires_at AS "adoptionExpiresAt",r.setup,p.content_hash AS "contentHash",c.content_revision AS "campaignRevision",a.reviewed_at AS "reviewedAt",a.preview_id AS "previewId",
    a.audience_hash AS "audienceHash",a.audience_size AS "audienceSize",a.content_hash AS "reviewedHash",a.setup_hash AS "reviewedSetupHash",c.status AS "campaignState",s.status AS "sequenceState",s.retired_at AS "retiredAt"
    FROM crm_campaign_future_revisions r JOIN sfp_campaign_package_versions p ON p.id=r.package_version_id
    JOIN campaigns c ON c.id=r.campaign_id JOIN follow_up_sequences s ON s.id=r.sequence_id LEFT JOIN crm_campaign_revision_reviews a ON a.revision_id=r.id LEFT JOIN crm_campaign_future_adoptions d ON d.revision_id=r.id
    WHERE p.package_key=${packageKey} ORDER BY r.created_at DESC,r.id DESC LIMIT 25`));
  const releases=await readReleaseObservations(tx,revisions.map(revision=>revision.sequenceId));
  for(const revision of revisions){
   revision.releaseStatus=releases.get(revision.sequenceId);
   const actual=await computeLivePackageContentHash(tx,revision.campaignId,revision.sequenceId);
   revision.contentCurrent=actual===revision.contentHash;
   const setup=campaignSetup.safeParse(revision.setup);
   revision.reviewCurrent=revision.campaignState==='draft'&&revision.sequenceState==='paused'&&!revision.retiredAt&&revision.contentCurrent && setup.success && revision.reviewedHash===actual && revision.reviewedSetupHash===digest(setup.data);
   revision.audienceCurrent=false;
   if(revision.previewId){
    const preview=rows(await tx.execute(sql`SELECT * FROM campaign_previews WHERE id=${revision.previewId} AND campaign_id=${revision.campaignId}
      AND status='done' AND consumed_at IS NULL AND expires_at>(now() AT TIME ZONE 'UTC')`))[0];
    if(preview)try{const audience=await readExactAudienceReview(tx,preview);revision.audienceCurrent=audience.hash===revision.audienceHash&&audience.size===revision.audienceSize;}catch(error){
      if(!(error instanceof CommunicationError))throw error;revision.audienceProblem=error.code;
    }
   }
   revision.reviewCurrent=revision.reviewCurrent&&revision.audienceCurrent;
   delete revision.audienceHash;
   delete revision.reviewedHash;delete revision.reviewedSetupHash;revision.releaseEligible=false;
  }
  return revisions;
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
