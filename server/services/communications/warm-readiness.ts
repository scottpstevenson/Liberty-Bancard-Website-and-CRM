import {sql} from 'drizzle-orm';
import {db} from '../../db';
import type {ReadinessMember,ReadinessDecision} from './sequence-readiness';
import {evaluateWarmDecision,loadAdmission,loadWarmRevision} from '../website-email-lane-store';
import {PROGRAM_PURPOSE,warmStopWhereSql,type WarmProgram} from '../website-email-contracts';
import {readWarmCapacityUsed} from '../website-email-capacity';
import {loadContactPolicySnapshot,withContactPolicySnapshot} from '../contact-policy-read-snapshot';
import {evaluateContactability} from '../contactability';
import {getPauseState} from '../outbound-pause-authority';
import {WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN} from '../contactability';
const rows=(r:any):any[]=>r.rows??[];
/** Frozen warm-lane claim/readiness owners, without claims, reservations,
 * policy observations, provider probes or settlement. */
export async function readWarmMembershipReadiness(member:ReadinessMember,now:Date):Promise<ReadinessDecision>{
 const held=(reason:string):ReadinessDecision=>({state:'held',reason});
 const admission=await loadAdmission(db,member.websiteAdmissionId!);
 if(!admission||admission.enrollmentId!==member.id||admission.contactId!==member.contactId||admission.state!=='active')return held('website_admission_unavailable');
 const ctx=await evaluateWarmDecision(db,{boundary:'claim',program:admission.program,requestId:admission.requestId,contactId:admission.contactId,admission,heldSince:null,now});
 if(!ctx.decision.allowed)return held(ctx.decision.reason);
 const pause=await getPauseState();
 if(pause.source!=='database')return {state:'unknown',reason:'outbound_pause_unavailable'};
 if(pause.state!=='unpaused')return held('outbound_'+pause.state);
 const revision=await loadWarmRevision(db,admission.warmRevisionId);
 const steps=(revision?.snapshot as any)?.steps;
 if(!Array.isArray(steps)||!steps[member.currentStep])return held('no_remaining_step');
 const receipts=rows(await db.execute(sql`SELECT outcome FROM website_email_send_receipts WHERE admission_id=${admission.id} AND (outcome IN ('uncertain','pending') OR step_order=${member.currentStep} AND outcome='accepted')`));
 if(receipts.length)return held(receipts.some(r=>r.outcome==='uncertain')?'uncertain_delivery':receipts.some(r=>r.outcome==='pending')?'pending_delivery':'step_already_accepted');
 if(!/^[a-f0-9-]{36}$/i.test(admission.requestId))return {state:'unknown',reason:'stop_predicate_unavailable'};
 const stop=rows(await db.execute(sql.raw(`SELECT inbound.id FROM communication_events inbound WHERE ${warmStopWhereSql({contact:String(Number(admission.contactId)),entry:String(Number(admission.entryEventId)),request:"'"+admission.requestId+"'"})} LIMIT 1`)));
 if(stop.length)return held('reply_stop');
 const snapshot=await loadContactPolicySnapshot([{contactId:admission.contactId,businessId:null}]);
 const policy=await withContactPolicySnapshot(snapshot,()=>evaluateContactability({contactId:admission.contactId,channel:'email',campaignType:admission.program==='requested_followup'?WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN:`website_warm:${admission.program}`,mode:'dryRun',currentTime:now,commercialPurpose:PROGRAM_PURPOSE[admission.program as WarmProgram].transport,inboundRequestId:admission.requestId,intendedRecipientContactId:admission.contactId,websiteWarmAdmissionId:admission.id}));
 if(!policy.allowed)return held('CONTACTABILITY_BLOCKED:'+policy.reason);
 if(!ctx.config||await readWarmCapacityUsed(db,ctx.config.senderAccount??'',now)>=ctx.config.dailyLimit)return held('WARM_DAILY_LIMIT');
 return {state:'eligible',reason:'warm_due_policy_ready_claim_revalidation_required'};
}
