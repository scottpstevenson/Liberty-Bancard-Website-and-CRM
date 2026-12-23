import type {Pool} from 'pg';
/** Separate censuses avoid multiplying attempts by memberships or steps.
 * Active enrollment is history/configuration, never current send permission. */
export async function readSequenceFacts(pool:Pick<Pool,'query'>,ids:number[]){
 if(!ids.length)return new Map<number,any>();
 const result=await pool.query(`SELECT s.id,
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
 return new Map(result.rows.map(row=>[Number(row.id),{historicalEnrollments:row.historical_enrollments,
  heldEnrollments:row.held_enrollments,nextActionAt:row.next_action_at?new Date(row.next_action_at).toISOString():null,
  lastSentAt:row.last_sent_at?new Date(row.last_sent_at).toISOString():null,acceptedAttempts:row.accepted_attempts,
  packageRevision:row.package_revision??null,eligibleNow:null,eligibilityState:'unavailable' as const}]));
}
