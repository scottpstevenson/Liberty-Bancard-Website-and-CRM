import {observeMembership,readMembershipPolicy,type ReadinessProbe,type ReadinessMember} from './sequence-readiness';
import type {Pool} from 'pg';
/** Separate censuses avoid multiplying attempts by memberships or steps.
 * Active enrollment is history/configuration, never current send permission. */
export async function readSequenceFacts(pool:Pick<Pool,'query'>,ids:number[],options:{now?:Date;probe?:ReadinessProbe;memberLimit?:number}={}){
 if(!ids.length)return new Map<number,any>();
 const result=await pool.query(`SELECT s.id,s.status AS configured_state,s.retired_at,s.trigger_type,s.trigger_config,s.sequence_family,s.eligible_consent_tiers,s.lifecycle_stages_allowed,
  COALESCE(h.total,0)::int AS historical_enrollments,COALESCE(h.candidates,0)::int AS candidate_memberships,COALESCE(h.held,0)::int AS held_enrollments,h.next_action_at AT TIME ZONE 'UTC' AS next_action_at,
  COALESCE(m.accepted,0)::int AS accepted_attempts,m.last_sent_at,v.id::text AS package_revision
  FROM follow_up_sequences s
  LEFT JOIN LATERAL(SELECT count(*)::int total,count(*) FILTER(WHERE status IN ('active','paused','held','blocked'))::int candidates,count(*) FILTER(WHERE status IN ('paused','held','blocked'))::int held,
    min(next_action_at) FILTER(WHERE status='active') AS next_action_at FROM sequence_enrollments e WHERE e.sequence_id=s.id) h ON true
  LEFT JOIN LATERAL(SELECT count(*)::int accepted,max(sent_at) last_sent_at FROM outbound_send_log l
    WHERE l.sequence_id=s.id AND l.channel IN ('email','email_smtp','email_gmail','email_ghl') AND l.sent_at IS NOT NULL) m ON true
  LEFT JOIN LATERAL(SELECT id FROM sfp_campaign_package_versions v WHERE v.sequence_id=s.id
    ORDER BY CASE WHEN lifecycle_state='current' THEN 0 ELSE 1 END,created_at DESC,id DESC LIMIT 1) v ON true
  WHERE s.id=ANY($1::int[])`,[ids]);
 const now=options.now??new Date(),probe=options.probe??readMembershipPolicy;
 // A list read never executes an unbounded series of dispatch-policy reads.
 // Incomplete observations remain unknown; this does not reserve capacity.
 const limit=Math.max(1,Math.min(64,options.memberLimit??64));
 const members=await pool.query(`SELECT e.id,e.sequence_id,e.status,e.current_step,e.next_action_at AT TIME ZONE 'UTC' AS next_action_at,
   e.contact_id,e.created_at AT TIME ZONE 'UTC' AS created_at,e.website_admission_id,e.metadata
   FROM unnest($1::int[]) WITH ORDINALITY requested(sequence_id,ordinal)
   CROSS JOIN LATERAL(SELECT * FROM sequence_enrollments e WHERE e.sequence_id=requested.sequence_id
     AND e.status IN ('active','paused','held','blocked') ORDER BY e.id LIMIT $2) e
   ORDER BY e.id,requested.ordinal LIMIT $3`,[[...new Set(ids)],Math.max(1,Math.ceil(limit/new Set(ids).size)),limit]);
 const decisions=new Map<number,Awaited<ReturnType<typeof observeMembership>>>();
 const sequences=new Map(result.rows.map(row=>[Number(row.id),row]));
 let next=0;
 await Promise.all(Array.from({length:Math.min(4,members.rows.length)},async()=>{
  while(next<members.rows.length){
   const raw=members.rows[next++],row=sequences.get(Number(raw.sequence_id));
   if(!row)continue;
   const member=readMember(raw);
   decisions.set(Number(raw.id),await observeMembership(member,{id:row.id,status:row.configured_state,retiredAt:row.retired_at,triggerType:row.trigger_type,triggerConfig:row.trigger_config,sequenceFamily:row.sequence_family,eligibleConsentTiers:row.eligible_consent_tiers,lifecycleStagesAllowed:row.lifecycle_stages_allowed},now,probe));
  }
 }));
 const facts=new Map<number,any>();
 for(const row of result.rows){
  const observed=members.rows.filter(member=>member.sequence_id===row.id);
  const reasons:Record<string,number>={},lastObservedHolds:Record<string,number>={};
  let eligible=0,held=0,waiting=0,unknown=0;
  for(const raw of observed){
   const member=readMember(raw);
   const decision=decisions.get(Number(raw.id))!;
   if(decision.state==='eligible')eligible++;else if(decision.state==='held')held++;else if(decision.state==='waiting')waiting++;else unknown++;
   if(decision.state==='held'||decision.state==='unknown')reasons[decision.reason]=(reasons[decision.reason]??0)+1;
   if(member.metadata._holdDeferredStep===member.currentStep&&typeof member.metadata._holdDeferredReason==='string'){
    const reason=member.metadata._holdDeferredReason;lastObservedHolds[reason]=(lastObservedHolds[reason]??0)+1;
   }
  }
  const complete=observed.length===row.candidate_memberships;
  facts.set(Number(row.id),{historicalEnrollments:row.historical_enrollments,
  heldEnrollments:row.held_enrollments,nextActionAt:row.next_action_at?new Date(row.next_action_at).toISOString():null,
  lastSentAt:row.last_sent_at?new Date(row.last_sent_at).toISOString():null,acceptedAttempts:row.accepted_attempts,
  packageRevision:row.package_revision??null,eligibleNow:complete&&!unknown?eligible:null,eligibleObserved:eligible,
  eligibilityState:!complete?'partial':unknown?'unavailable':'observed',asOf:now.toISOString(),eligibilityBasis:'due_read_only_preflight',
  eligibilityIsSendPermission:false,dispatchRevalidationRequired:true,heldNow:held,waiting,unknown,holdReasons:reasons,lastObservedHolds,
  readinessPopulation:{total:row.candidate_memberships,observed:observed.length,complete}});
 }
 return facts;
}

function readMember(raw:any):ReadinessMember {
 return {id:raw.id,sequenceId:raw.sequence_id,status:raw.status,currentStep:raw.current_step??0,
  nextActionAt:raw.next_action_at?new Date(raw.next_action_at).toISOString():null,contactId:raw.contact_id,
  createdAt:raw.created_at?new Date(raw.created_at).toISOString():null,websiteAdmissionId:raw.website_admission_id??null,metadata:raw.metadata??{}};
}
