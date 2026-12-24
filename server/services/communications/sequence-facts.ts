import {decideFromRow,observeMembership,readMembershipPolicy,type ReadinessDecision,type ReadinessProbe,type ReadinessMember,type ReadinessSequence} from './sequence-readiness';
import type {Pool} from 'pg';
const CANDIDATE=`('active','paused','held','blocked')`;
/** One page of per-contact policy reads. The list and every later page keep this bound. */
export const READINESS_PAGE=64;
const PROBES_AT_ONCE=4;
type Tally={eligible:number;held:number;waiting:number;unknown:number;holdReasons:Record<string,number>};
const tally=():Tally=>({eligible:0,held:0,waiting:0,unknown:0,holdReasons:{}});
function add(into:Tally,decision:ReadinessDecision,count=1){
 into[decision.state]+=count;
 if(decision.state==='held'||decision.state==='unknown')into.holdReasons[decision.reason]=(into.holdReasons[decision.reason]??0)+count;
}
// JSON truthiness of the release marker, matching the per-member read below.
const RELEASED=`(coalesce(e.metadata->'canonicalRelease','null'::jsonb) NOT IN ('null'::jsonb,'false'::jsonb,'0'::jsonb,'""'::jsonb))`;
const SCHEDULE=`CASE WHEN e.next_action_at IS NULL THEN 'none' WHEN NOT isfinite(e.next_action_at) THEN 'invalid' WHEN e.next_action_at>($2::timestamptz AT TIME ZONE 'UTC') THEN 'later' ELSE 'due' END`;
/** Counts EVERY candidate member in one statement and settles all those the rows alone decide. Only members that are due now
 * need a per-contact policy read; they are paged. */
async function census(pool:Pick<Pool,'query'>,sequences:Map<number,ReadinessSequence>,now:Date){
 const {rows}=await pool.query(`SELECT e.sequence_id,e.status,(e.website_admission_id IS NOT NULL) AS website,${RELEASED} AS released,${SCHEDULE} AS schedule,(e.contact_id IS NOT NULL) AS has_contact,count(*)::int AS members
  FROM sequence_enrollments e WHERE e.sequence_id=ANY($1::int[]) AND e.status IN ${CANDIDATE} GROUP BY 1,2,3,4,5,6`,[[...sequences.keys()],now.toISOString()]);
 const at={none:null,invalid:'invalid',later:new Date(now.getTime()+1000).toISOString(),due:now.toISOString()} as Record<string,string|null>;
 const out=new Map([...sequences.keys()].map(id=>[id,{total:0,due:0,plainDue:false,counts:tally()}]));
 for(const row of rows){
  const id=Number(row.sequence_id),entry=out.get(id)!;entry.total+=row.members;
  const decision=decideFromRow({status:row.status,nextActionAt:at[row.schedule],contactId:row.has_contact?1:null,websiteAdmissionId:row.website?1:null,released:row.released},sequences.get(id)!,now);
  if(decision)add(entry.counts,decision,row.members);
  else{entry.due+=row.members;if(!row.website&&!row.released)entry.plainDue=true;}
 }
 return out;
}
/** The next due members, in id order, at most `limit` in total and `each` per sequence. */
async function duePage(pool:Pick<Pool,'query'>,due:Array<{id:number;plain:boolean}>,now:Date,limit:number,each:number,after=0){
 if(!due.length)return [];
 const {rows}=await pool.query(`SELECT e.id,e.sequence_id,e.status,e.current_step,e.next_action_at AT TIME ZONE 'UTC' AS next_action_at,
   e.contact_id,e.created_at AT TIME ZONE 'UTC' AS created_at,e.website_admission_id,e.metadata
   FROM unnest($1::int[],$3::bool[]) AS requested(sequence_id,plain)
   CROSS JOIN LATERAL(SELECT e.* FROM sequence_enrollments e WHERE e.sequence_id=requested.sequence_id AND e.status='active' AND e.contact_id IS NOT NULL
     AND ${SCHEDULE}='due' AND (requested.plain OR e.website_admission_id IS NOT NULL OR ${RELEASED}) AND e.id>$6 ORDER BY e.id LIMIT $4) e
   ORDER BY e.id LIMIT $5`,[due.map(d=>d.id),now.toISOString(),due.map(d=>d.plain),each,limit,after]);
 return rows;
}
async function probeMembers(rows:any[],sequences:Map<number,ReadinessSequence>,now:Date,probe:ReadinessProbe){
 const decisions=new Map<number,ReadinessDecision>();let next=0;
 await Promise.all(Array.from({length:Math.min(PROBES_AT_ONCE,rows.length)},async()=>{
  while(next<rows.length){const raw=rows[next++],sequence=sequences.get(Number(raw.sequence_id));
   if(sequence)decisions.set(Number(raw.id),await observeMembership(readMember(raw),sequence,now,probe));}
 }));
 return decisions;
}
const asSequence=(row:any):ReadinessSequence=>({id:row.id,status:row.configured_state,retiredAt:row.retired_at,triggerType:row.trigger_type,triggerConfig:row.trigger_config,
 sequenceFamily:row.sequence_family,eligibleConsentTiers:row.eligible_consent_tiers,lifecycleStagesAllowed:row.lifecycle_stages_allowed});
/** Separate censuses avoid multiplying attempts by memberships or steps.
 * Active enrollment is history/configuration, never current send permission. */
export async function readSequenceFacts(pool:Pick<Pool,'query'>,ids:number[],options:{now?:Date;probe?:ReadinessProbe;memberLimit?:number}={}){
 if(!ids.length)return new Map<number,any>();
 const result=await pool.query(`SELECT s.id,s.status AS configured_state,s.retired_at,s.trigger_type,s.trigger_config,s.sequence_family,s.eligible_consent_tiers,s.lifecycle_stages_allowed,
  COALESCE(h.total,0)::int AS historical_enrollments,COALESCE(h.held,0)::int AS held_enrollments,h.next_action_at AT TIME ZONE 'UTC' AS next_action_at,
  COALESCE(m.accepted,0)::int AS accepted_attempts,m.last_sent_at,v.id::text AS package_revision
  FROM follow_up_sequences s
  LEFT JOIN LATERAL(SELECT count(*)::int total,count(*) FILTER(WHERE status IN ('paused','held','blocked'))::int held,
    min(next_action_at) FILTER(WHERE status='active') AS next_action_at FROM sequence_enrollments e WHERE e.sequence_id=s.id) h ON true
  LEFT JOIN LATERAL(SELECT count(*)::int accepted,max(sent_at) last_sent_at FROM outbound_send_log l
    WHERE l.sequence_id=s.id AND l.channel IN ('email','email_smtp','email_gmail','email_ghl') AND l.sent_at IS NOT NULL) m ON true
  LEFT JOIN LATERAL(SELECT id FROM sfp_campaign_package_versions v WHERE v.sequence_id=s.id
    ORDER BY CASE WHEN lifecycle_state='current' THEN 0 ELSE 1 END,created_at DESC,id DESC LIMIT 1) v ON true
  WHERE s.id=ANY($1::int[])`,[ids]);
 const now=options.now??new Date(),probe=options.probe??readMembershipPolicy;
 const sequences=new Map(result.rows.map(row=>[Number(row.id),asSequence(row)]));
 const counted=await census(pool,sequences,now);
 // Every member is counted above. Only due members need a policy read, and a list read never runs an unbounded series of
 // them: the rest of a long due list stays unknown here and is read page by page (readSequenceReadinessPage).
 const limit=Math.max(1,Math.min(READINESS_PAGE,options.memberLimit??READINESS_PAGE));
 const due=[...counted].filter(([,c])=>c.due>0).map(([id,c])=>({id,plain:c.plainDue}));
 const rows=await duePage(pool,due,now,limit,Math.max(1,Math.ceil(limit/Math.max(1,due.length))));
 const decisions=await probeMembers(rows,sequences,now,probe);
 const lastHolds=new Map<number,Record<string,number>>();
 for(const row of (await pool.query(`SELECT e.sequence_id,e.metadata->>'_holdDeferredReason' AS reason,count(*)::int AS members FROM sequence_enrollments e
   WHERE e.sequence_id=ANY($1::int[]) AND e.status IN ${CANDIDATE} AND jsonb_typeof(e.metadata->'_holdDeferredReason')='string'
    AND e.metadata->'_holdDeferredStep'=to_jsonb(coalesce(e.current_step,0)) GROUP BY 1,2`,[ids])).rows)
  lastHolds.set(Number(row.sequence_id),{...lastHolds.get(Number(row.sequence_id)),[row.reason]:row.members});
 const facts=new Map<number,any>();
 for(const row of result.rows){
  const id=Number(row.id),entry=counted.get(id)!,counts=entry.counts;let probed=0;
  for(const raw of rows)if(Number(raw.sequence_id)===id){probed++;add(counts,decisions.get(Number(raw.id))!);}
  const observed=entry.total-entry.due+probed,complete=observed>=entry.total;
  facts.set(id,{historicalEnrollments:row.historical_enrollments,
  heldEnrollments:row.held_enrollments,nextActionAt:row.next_action_at?new Date(row.next_action_at).toISOString():null,
  lastSentAt:row.last_sent_at?new Date(row.last_sent_at).toISOString():null,acceptedAttempts:row.accepted_attempts,
  packageRevision:row.package_revision??null,eligibleNow:complete&&!counts.unknown?counts.eligible:null,eligibleObserved:counts.eligible,
  eligibilityState:!complete?'partial':counts.unknown?'unavailable':'observed',asOf:now.toISOString(),eligibilityBasis:'due_read_only_preflight',
  eligibilityIsSendPermission:false,dispatchRevalidationRequired:true,heldNow:counts.held,waiting:counts.waiting,unknown:counts.unknown,holdReasons:counts.holdReasons,lastObservedHolds:lastHolds.get(id)??{},
  readinessPopulation:{total:entry.total,observed,complete}});
 }
 return facts;
}
/** One page of the full check for one sequence. The first page also carries every member the rows alone decide, so adding the
 * pages together covers all members once. Reads only: no claim, enrolment, schedule change or send. */
export async function readSequenceReadinessPage(pool:Pick<Pool,'query'>,sequenceId:number,after:number|null,options:{now?:Date;probe?:ReadinessProbe}={}){
 const now=options.now??new Date();
 const {rows:[row]}=await pool.query(`SELECT id,status AS configured_state,retired_at,trigger_type,trigger_config,sequence_family,eligible_consent_tiers,lifecycle_stages_allowed FROM follow_up_sequences WHERE id=$1`,[sequenceId]);
 if(!row)return null;
 const sequences=new Map([[sequenceId,asSequence(row)]]),entry=(await census(pool,sequences,now)).get(sequenceId)!;
 const rows=entry.due?await duePage(pool,[{id:sequenceId,plain:entry.plainDue}],now,READINESS_PAGE+1,READINESS_PAGE+1,after??0):[];
 const page=rows.slice(0,READINESS_PAGE),decisions=await probeMembers(page,sequences,now,options.probe??readMembershipPolicy);
 const counts=after===null?entry.counts:tally();
 for(const raw of page)add(counts,decisions.get(Number(raw.id))!);
 return {sequenceId,total:entry.total,checked:page.length+(after===null?entry.total-entry.due:0),...counts,
  nextAfter:rows.length>READINESS_PAGE?Number(page.at(-1)!.id):null,asOf:now.toISOString(),eligibilityIsSendPermission:false,providerEffects:0};
}

function readMember(raw:any):ReadinessMember {
 return {id:raw.id,sequenceId:raw.sequence_id,status:raw.status,currentStep:raw.current_step??0,
  nextActionAt:raw.next_action_at?new Date(raw.next_action_at).toISOString():null,contactId:raw.contact_id,
  createdAt:raw.created_at?new Date(raw.created_at).toISOString():null,websiteAdmissionId:raw.website_admission_id??null,metadata:raw.metadata??{}};
}
