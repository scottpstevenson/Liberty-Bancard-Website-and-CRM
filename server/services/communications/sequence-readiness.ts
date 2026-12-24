import {classifyCr06SequencePurpose,decideCr06PromotionalLifecycle} from '../cr06-promotional-lifecycle-decision';
export interface ReadinessMember {id:number;sequenceId:number;status:string;currentStep:number;nextActionAt:string|null;contactId:number|null;createdAt:string|null;websiteAdmissionId:number|null;metadata:Record<string,any>;}
export interface ReadinessSequence {id:number;status:string;retiredAt:unknown;triggerType:string;triggerConfig:unknown;sequenceFamily:string|null;eligibleConsentTiers?:string[]|null;lifecycleStagesAllowed?:string[]|null;}
export interface ReadinessDecision {state:'eligible'|'held'|'waiting'|'unknown';reason:string;}
export type ReadinessProbe=(member:ReadinessMember,sequence:ReadinessSequence,now:Date)=>Promise<ReadinessDecision>;
/** Everything that can be decided from the member and sequence rows alone. null means the member is due and the current
 * policy has to be read for that one contact. */
export function decideFromRow(member:Pick<ReadinessMember,'status'|'nextActionAt'|'contactId'|'websiteAdmissionId'>&{released:boolean},sequence:ReadinessSequence,now:Date):ReadinessDecision|null{
 if(sequence.retiredAt)return {state:'held',reason:'sequence_retired'};
 if(member.status!=='active')return {state:'held',reason:`membership_${member.status}`};
 const website=member.websiteAdmissionId!==null,released=member.released;
 if(sequence.status!=='active'&&!released&&!website)return {state:'held',reason:'sequence_paused'};
 const lifecycle=decideCr06PromotionalLifecycle({boundary:'sequence_claim',purpose:classifyCr06SequencePurpose(sequence)});
 if(!released&&!website&&!lifecycle.allowed)return {state:'held',reason:lifecycle.reasonCode};
 if(!member.nextActionAt)return {state:'held',reason:'not_scheduled'};
 if(!Number.isFinite(Date.parse(member.nextActionAt)))return {state:'unknown',reason:'invalid_next_action'};
 if(Date.parse(member.nextActionAt)>now.getTime())return {state:'waiting',reason:'scheduled_later'};
 if(!member.contactId)return {state:'held',reason:'contact_unavailable'};
 return null;
}
/** Read-side eligibility is not a dispatch claim or a capacity reservation. */
export async function observeMembership(member:ReadinessMember,sequence:ReadinessSequence,now:Date,probe:ReadinessProbe):Promise<ReadinessDecision>{
 const decided=decideFromRow({...member,released:!!member.metadata.canonicalRelease},sequence,now);
 if(decided)return decided;
 try{return await probe(member,sequence,now);}catch{return {state:'unknown',reason:'readiness_read_unavailable'};}
}
/** Only established read owners are called. No workers, claims, enrollment,
 * audit-producing enforcement calls, provider probes or send functions. */
export const readMembershipPolicy:ReadinessProbe=async(member,sequence,now)=>{
 if(member.websiteAdmissionId!==null){const {readWarmMembershipReadiness}=await import('./warm-readiness');return readWarmMembershipReadiness(member,now);}
 let canonical=false;
 if(member.metadata.canonicalRelease){
  const {evaluateCanonicalAuthority}=await import('../sfp-canonical-release');
  const result=await evaluateCanonicalAuthority(member,sequence,{now,verifyFacts:true,readOnlyFacts:true});
  if(!result.admitted)return {state:result.reason==='AUTHORITY_UNREADABLE'?'unknown':'held',reason:result.reason??'release_not_admitted'};
  canonical=true;
 }
 const {getPauseState}=await import('../outbound-pause-authority');
 const pause=await getPauseState();
 if(pause.source!=='database')return {state:'unknown',reason:'outbound_pause_unavailable'};
 if(pause.state!=='unpaused')return {state:'held',reason:`outbound_${pause.state}`};
 const {outboundQueueCoordinator}=await import('../outbound-queue-coordinator');
 const holds=await outboundQueueCoordinator.getActiveHoldsForKey('sequences');
 if(holds.length)return {state:'held',reason:`coordinator:${holds.map(h=>h.reasonCode).sort().join(',')}`};
 const {storage}=await import('../../storage');
 const contact=await storage.getContact(member.contactId!);
 if(!contact||contact.archivedAt||contact.recordClass!=='production')return {state:'held',reason:'contact_unavailable'};
 const {evaluateEnrollmentEligibility}=await import('../sequence-eligibility');
 const enrollment=evaluateEnrollmentEligibility(contact,sequence as never);
 if(!enrollment.allowed)return {state:'held',reason:enrollment.reason??'enrollment_policy_denied'};
 const {decideReplySinceEnrollment}=await import('../communication-events');
 if(!member.createdAt)return {state:'unknown',reason:'enrollment_time_unavailable'};
 const reply=await decideReplySinceEnrollment(member.contactId!,new Date(member.createdAt));
 if(reply==='UNAVAILABLE')return {state:'unknown',reason:'reply_read_unavailable'};
 if(reply==='REPLIED')return {state:'held',reason:'reply_stop'};
 const steps=await storage.getSequenceSteps(sequence.id);
 const step=steps.find(s=>s.stepOrder===member.currentStep+1)??steps[member.currentStep];
 if(!step)return {state:'held',reason:'no_remaining_step'};
 const channel=step.actionType==='task'?'manual_call':step.actionType==='email'?'email':null;
 if(!channel)return {state:'unknown',reason:'channel_readiness_not_observed'};
 const {evaluateContactability}=await import('../contactability');
 const {loadContactPolicySnapshot,withContactPolicySnapshot}=await import('../contact-policy-read-snapshot');
 const snapshot=await loadContactPolicySnapshot([{contactId:contact.id,businessId:contact.businessId}]);
 const policy=await withContactPolicySnapshot(snapshot,()=>evaluateContactability({contactId:contact.id,channel,campaignType:'sequence_step',mode:'dryRun',currentTime:now}));
 if(!policy.allowed)return {state:'held',reason:policy.reason};
 if(step.actionType==='task')return {state:'eligible',reason:'local_task_policy_ready'};
 const {isColdOutreachSequence}=await import('../email-signatures');
 if(!isColdOutreachSequence(sequence))return {state:'unknown',reason:'gmail_transport_readiness_not_observed'};
 const {isSfpColdSmtpConfigured,isSmtpConfigured}=await import('../smtp-email');
 const sfp=sequence.sequenceFamily?.startsWith('sfp-v2-cold-')===true;
 if(!(sfp?isSfpColdSmtpConfigured():isSmtpConfigured()))return {state:'held',reason:'smtp_not_configured'};
 const {featureFlags}=await import('../feature-flags');
 if(!canonical&&!featureFlags.LEGACY_OUTREACH_ENABLED)return {state:'held',reason:'outreach_disabled'};
 const emailPause=await storage.getSystemSetting('emailChannelPaused'),coldPause=await storage.getSystemSetting('coldEmailChannelPaused');
 if((emailPause!==false&&emailPause!=='false')||(coldPause!==false&&coldPause!=='false'))return {state:'held',reason:'email_channel_paused'};
 if(sfp){
  const {readSenderCapacity}=await import('../sfp-sender-capacity');
  const capacity=await readSenderCapacity(now);
  if(!capacity.sender?.usable||capacity.remainingIncludingFollowUps===0)return {state:'held',reason:`sender_capacity:${capacity.limitedBy}`};
 }else return {state:'unknown',reason:'legacy_sender_capacity_not_observed'};
 return {state:'eligible',reason:'due_policy_ready_claim_revalidation_required'};
};
