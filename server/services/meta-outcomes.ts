import { validReceipt } from "./meta-form-permission";
import type { PoolClient } from "pg";
import type { Milestone } from "../../shared/meta-feedback";
import { libertyLocation } from "./meta-lead-history";
import { SPOKE_RESULTS } from "../../shared/call-outcomes";

export const automated = () => process.env.META_CRM_AUTOMATION_ENABLED === "true" &&
  process.env.META_CRM_REVIEW_ENABLED === "true";
export type Change = "revoke" | "qualify" | "disqualify" | "working" | "unqualify";

// The inbound request row serializes decisions against the final delivery check.
// Use a reserved, append-only audit stream. Never infer consent from acceptance.
export async function recordDecision(db: PoolClient, id: string, actor: string, action: Change) {
  const result = await db.query(`INSERT INTO audit_logs
    (entity_type,entity_id,entity_key,action,user_id,actor_type,actor_id,details,created_at)
    SELECT 'meta_crm_authorization',r.deal_id,r.id::text,$3,u.id,'user',u.id,
      jsonb_build_object('contact',r.contact_id,'claim',r.idempotency_key),clock_timestamp() AT TIME ZONE 'UTC'
    FROM inbound_requests r JOIN users u ON u.id=$2 AND u.role='admin' AND u.account_state='active'
    WHERE r.id=$1 AND r.caller_scope='provider:liberty-meta' FOR SHARE OF u`,[id,actor,action]);
  return result.rowCount === 1;
}

export async function decisions(db: PoolClient, id: string) {
  const {rows} = await db.query(`WITH latest AS (
      SELECT DISTINCT ON (action IN ('grant','revoke','decline')) * FROM audit_logs
      WHERE entity_type='meta_crm_authorization' AND entity_key=$1::uuid::text
      ORDER BY action IN ('grant','revoke','decline'), id DESC
    )
    SELECT a.id,a.action,a.created_at AT TIME ZONE 'UTC' AS at,
      r.attribution_refs->>'note' AS note,r.source_received_at AS received,a.details->'receipt' AS receipt,
      (a.actor_type='system' AND a.actor_id='system:meta-form-permission' AND a.user_id IS NULL
       AND a.entity_id=r.deal_id AND a.details-'receipt'=jsonb_build_object('contact',r.contact_id,'claim',r.idempotency_key)
       AND r.lifecycle_state IN ('accepted','completed')) AS bound,
      (a.actor_type='user' AND a.actor_id=u.id AND a.entity_id=r.deal_id
      AND a.details=jsonb_build_object('contact',r.contact_id,'claim',r.idempotency_key)) AS valid
    FROM latest a JOIN inbound_requests r ON r.id=$1
    LEFT JOIN users u ON a.user_id=u.id AND u.role='admin' AND u.account_state='active'`,[id]);
  return {grant:rows.find(x=>x.action==="grant" && x.bound && validReceipt(x.receipt,x.note,x.received)),
          permitted:rows.some(x=>x.action==="grant"),
          stopped:rows.some(x=>x.action==="revoke" || x.action==="decline"),
          disqualified:rows.some(x=>x.action==="disqualify"),
          qualification:rows.find(x=>x.action==="qualify" && x.valid)};
}

const spoke = ["Connected", ...SPOKE_RESULTS.map(x=>x.value), "Connected - Send Review Summary"];

// Retain the exact authorization and evidence IDs on the queue. Recheck them on
// every attempt, including after a revoke followed by an unrelated new grant.
export async function evidence(db: PoolClient, id: string, stage: Milestone, received: Date) {
  if (!automated()) return;
  const {grant,qualification,disqualified} = await decisions(db,id);
  if (disqualified || !grant || +grant.at < +received) return;
  let proof;
  if (stage === "QualifiedLead" && qualification && qualification.id > grant.id) {
    proof = {at:qualification.at,key:"qualified-"+qualification.id};
  }
  if (stage === "Contacted") {
    const {rows} = await db.query(`WITH target AS (
        SELECT contact_id,deal_id,id, idempotency_key FROM inbound_requests WHERE id=$1
      ), signals AS (
        SELECT l.created_at AT TIME ZONE 'UTC' AS at,'call-'||l.id AS key
        FROM target r JOIN call_logs l ON l.contact_id=r.contact_id
        JOIN users u ON u.id=l.metadata->>'loggedBy' AND u.role IN ('admin','manager','agent') AND u.account_state='active'
        WHERE l.direction IN ('inbound','outbound') AND l.outcome=ANY($2::text[]) AND l.metadata->>'source'='staff_call_log'
        AND (l.deal_id=r.deal_id OR (l.deal_id IS NULL
          AND NOT EXISTS (SELECT FROM deals d WHERE d.contact_id=r.contact_id AND d.id<>r.deal_id)
          AND NOT EXISTS (SELECT FROM inbound_requests x WHERE x.contact_id=r.contact_id AND x.id<>r.id)))
        UNION ALL
        SELECT a.created_at AT TIME ZONE 'UTC','reply-'||a.id
        FROM target r JOIN audit_logs a ON a.entity_key=r.id::text AND a.entity_id=r.deal_id
        JOIN contacts c ON c.id=r.contact_id AND c.ghl_contact_id=a.details->>'remote'
        JOIN communication_events ce ON ce.contact_id=r.contact_id AND ce.id::text=a.details->>'outbound'
          AND ce.provider='ghl' AND ce.direction='outbound' AND ce.status IN ('sent','delivered','opened','clicked')
        WHERE ce.metadata->>'locationId'=$5 AND ce.metadata->>'source'='meta_lead_history'
          AND ce.receipt_key IS NOT NULL AND ce.sent_by='human' AND ce.channel=a.details->>'channel'
          AND ce.ghl_message_id=a.details->>'message' AND ce.created_at>$3::timestamptz AT TIME ZONE 'UTC'
          AND ce.created_at<a.created_at AND NOT EXISTS (SELECT FROM deals d WHERE d.contact_id=r.contact_id AND d.id<>r.deal_id)
          AND a.entity_type='meta_crm_exchange' AND a.action='verified_reply' AND a.actor_type='system'
          AND a.details->>'grant'=$4 AND a.details->>'claim'=r.idempotency_key::text
          AND NOT EXISTS (SELECT FROM inbound_requests x WHERE x.contact_id=r.contact_id AND x.id<>r.id)
      ) SELECT * FROM signals WHERE at>$3 AND at<=now() AND at>now()-interval '7 days' ORDER BY at,key LIMIT 1`,
      [id,spoke,grant.at,String(grant.id),libertyLocation]);
    proof = rows[0];
  }
  if (!proof || +proof.at<=+grant.at || +proof.at>Date.now() || Date.now()-proof.at>=7*86400000) return;
  return {at:proof.at as Date, reference:"auto:"+grant.id+":"+proof.key};
}
