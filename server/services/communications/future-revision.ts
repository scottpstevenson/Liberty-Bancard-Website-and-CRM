import {campaignSetup} from './revision-review';
import { createHash } from 'node:crypto';
import { and,eq,sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { campaigns,campaignSteps,followUpSequences,sequenceSteps,users } from '@shared/schema';
import { workPrincipalFields,type WorkActor } from '../work-item-command';
import { auditChange } from '../audit-change';
import { computeLivePackageContentHash,lockLivePackageContentRows } from '../cro03/sfp-campaign-packages';
import { validatePackageTouches } from '../cro03/sfp-package-content-publish';
import { resolveSalesBooking } from '../message-cta-contract';
import { CommunicationError } from './recovery-store';
export const futureRevisionInput=z.object({
  commandId:z.string().uuid(),packageKey:z.string().min(1).max(100),expectedVersionId:z.string().uuid(),
  expectedContentHash:z.string().min(1).max(128),name:z.string().trim().min(1).max(120),
  setup:campaignSetup,
  touches:z.array(z.object({subject:z.string().max(500),body:z.string().max(30000),delayDays:z.number().int().min(0).max(365)}).strict()).min(3).max(5),
}).strict();
const rows=(result:any):any[]=>result?.rows??[];
/** Creates independently approvable paired content. Does not promote a package
 * to current, modify home rows, enroll, activate, schedule or dispatch. */
type FutureTx=Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function createFutureCampaignRevision(actor:WorkActor,raw:unknown,existingTx?:FutureTx){
  const input=futureRevisionInput.parse(raw);
  const checked=validatePackageTouches(input.touches,{bookingAvailable:resolveSalesBooking(process.env).available});
  if(!checked.ok)throw new CommunicationError(422,'FUTURE_REVISION_CONTENT_INVALID');
  const digest=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const execute=async(tx:FutureTx)=>{
    const [principal]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for('share');
    if(!principal || principal.role!=='admin' || principal.accountState!=='active' || principal.authEpoch!==actor.authEpoch ||
      principal.accountVersion!==actor.accountVersion)throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`future-revision:${actor.id}:${input.commandId}`},0))`);
    const prior=rows(await tx.execute(sql`SELECT * FROM crm_campaign_future_revisions WHERE actor_id=${actor.id} AND command_id=${input.commandId}::uuid`))[0];
    if(prior){
      if(prior.payload_hash!==digest)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');
      return {revisionId:String(prior.id),packageVersionId:String(prior.package_version_id),campaignId:Number(prior.campaign_id),sequenceId:Number(prior.sequence_id),replayed:true,providerEffects:0};
    }
    const pkg=rows(await tx.execute(sql`SELECT * FROM sfp_campaign_package_versions WHERE id=${input.expectedVersionId}::uuid AND package_key=${input.packageKey} FOR SHARE`))[0];
    if(!pkg || pkg.content_hash!==input.expectedContentHash)throw new CommunicationError(409,'PACKAGE_STALE');
    // Same lock order as existing package publishers. A draft's snapshot cannot
    // be copied from concurrently edited runtime content.
    await lockLivePackageContentRows(tx,Number(pkg.campaign_id),Number(pkg.sequence_id));
    if(await computeLivePackageContentHash(tx,Number(pkg.campaign_id),Number(pkg.sequence_id))!==input.expectedContentHash)
      throw new CommunicationError(409,'PACKAGE_LIVE_DRIFT');
    const [oldCampaign]=await tx.select().from(campaigns).where(eq(campaigns.id,Number(pkg.campaign_id)));
    const [oldSequence]=await tx.select().from(followUpSequences).where(eq(followUpSequences.id,Number(pkg.sequence_id)));
    if(!oldCampaign || !oldSequence)throw new CommunicationError(404,'PACKAGE_UNAVAILABLE');
    const [campaign]=await tx.insert(campaigns).values({name:input.name,description:oldCampaign.description,
      targetListId:oldCampaign.targetListId,targetVerticals:oldCampaign.targetVerticals,targetScores:oldCampaign.targetScores,
      filterCriteria:oldCampaign.filterCriteria,aiPersonalization:false,totalSteps:checked.steps.length,status:'draft',
      dailySendLimit:oldCampaign.dailySendLimit,readinessThreshold:oldCampaign.readinessThreshold,createdBy:actor.id,
      contentRevision:1,approvedRevision:null}).returning();
    const [sequence]=await tx.insert(followUpSequences).values({name:input.name,description:oldSequence.description,
      triggerType:'manual',triggerConfig:null,totalSteps:checked.steps.length,status:'paused',createdBy:actor.id,
      sequenceFamily:oldSequence.sequenceFamily,eligibleConsentTiers:oldSequence.eligibleConsentTiers,
      channelsAllowed:['email'],offerRoutes:oldSequence.offerRoutes,lifecycleStagesAllowed:oldSequence.lifecycleStagesAllowed}).returning();
    for(const touch of checked.steps){
      await tx.insert(campaignSteps).values({campaignId:campaign.id,stepOrder:touch.stepOrder,
        stepType:touch.touch==='intro'?'initial_outreach':touch.touch==='close_loop'?'breakup':'follow_up',
        delayDays:touch.delayDays,subject:touch.subject,bodyTemplate:touch.body,useAiPersonalization:false,channel:'email'});
      await tx.insert(sequenceSteps).values({sequenceId:sequence.id,stepOrder:touch.stepOrder,actionType:'email',
        delayDays:touch.delayDays,delayHours:0,subject:touch.subject,body:touch.body,
        config:{format:'plain_text',touch:touch.touch,source:{operatorPublished:true,parentVersionId:input.expectedVersionId}}});
    }
    const contentHash=await computeLivePackageContentHash(tx,campaign.id,sequence.id);
    const version=rows(await tx.execute(sql`INSERT INTO sfp_campaign_package_versions
      (package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id,notes)
      VALUES(${input.packageKey},${pkg.vertical},${campaign.id},${campaign.name},${sequence.id},${sequence.name},${pkg.sequence_family},
        ${contentHash},'draft',${actor.id},${JSON.stringify({parentVersionId:pkg.id,futureRecipientsOnly:true,approvalRequired:true})}) RETURNING id`))[0];
    const saved=rows(await tx.execute(sql`INSERT INTO crm_campaign_future_revisions
      (actor_id,command_id,payload_hash,parent_version_id,package_version_id,campaign_id,sequence_id,setup)
      VALUES(${actor.id},${input.commandId}::uuid,${digest},${pkg.id}::uuid,${version.id}::uuid,${campaign.id},${sequence.id},${JSON.stringify(input.setup)}::jsonb) RETURNING id`))[0];
    await auditChange({userId:actor.id,action:'campaign_future_revision_created',entityType:'campaign',entityId:campaign.id,
      before:{packageVersionId:pkg.id,campaignId:pkg.campaign_id,sequenceId:pkg.sequence_id},
      after:{packageVersionId:version.id,campaignId:campaign.id,sequenceId:sequence.id},
      details:{commandId:input.commandId,futureRecipientsOnly:true,providerEffects:0,approvalRequired:true}},tx);
    return {revisionId:String(saved.id),packageVersionId:String(version.id),campaignId:campaign.id,sequenceId:sequence.id,replayed:false,providerEffects:0};
  };
  return existingTx?execute(existingTx):db.transaction(execute);
}
