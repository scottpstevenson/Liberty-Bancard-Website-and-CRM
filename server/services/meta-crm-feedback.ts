import { getBackgroundProfile } from "./background-profile";
import { crmProtection } from "./crm-protection";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { isMilestone, type Milestone } from "../../shared/meta-feedback";
import { isStaffTestSubmission } from "../../shared/staff-test-label";
import { readMetaLeadNote } from "../../shared/meta-lead-note";

const hash = (value: string) => createHash("sha256").update(value).digest();
const eventId = (lead: string, stage: Milestone) =>
  hash("liberty:crm:" + lead + ":" + stage).toString("hex");

export function allowedStages() {
  if (process.env.META_CRM_REVIEW_ENABLED !== "true") return [];
  return (process.env.META_CRM_APPROVED_STAGES ?? "").split(",").filter(isMilestone)
    .filter(stage => stage === "Contacted" || stage === "QualifiedLead");
}

// Reuse the server credential only for the explicitly opted-in Liberty dataset.
function crmToken() {
  if (process.env.META_CRM_USE_DATASET_TOKEN !== "true") return process.env.META_CRM_ACCESS_TOKEN?.trim();
  if (process.env.META_CAPI_ENABLED !== "true" || process.env.VITE_FB_PIXEL_ID !== "1569730127713593") return;
  return process.env.META_CAPI_ACCESS_TOKEN?.trim();
}

function deliveryEnabled() {
  const protection = crmProtection();
  return process.env.NODE_ENV === "production" && process.env.VG_PROVIDER_DENY_MODE !== "1" &&
    protection.state === "verified" && !protection.jobsHeld &&
    process.env.META_CRM_SEND_ENABLED === "true" && !!crmToken() &&
    allowedStages().length > 0;
}

function scheduledDeliveryEnabled() {
  if (!deliveryEnabled()) return false;
  const profile = getBackgroundProfile();
  return profile === "full" || profile === "core" ||
    (profile === "selective" && process.env.INTAKE_MAINTENANCE_ENABLED === "true");
}

// The diagnostic cannot confer eligibility. Only the full identity check below can do that.
export async function feedbackBlock(db: Pool | PoolClient, id: string) {
  const {rows:[row]} = await db.query(`SELECT c.record_class AS contact, d.record_class AS deal
    FROM inbound_requests r LEFT JOIN contacts c ON c.id=r.contact_id LEFT JOIN deals d ON d.id=r.deal_id
    WHERE r.id=$1 AND r.caller_scope='provider:liberty-meta' AND r.source_category='website_form'
    AND r.source_type='general_inquiry' AND r.source_class='sales_request'`,[id]);
  if (!row) return undefined;
  if (process.env.META_CRM_REVIEW_ENABLED !== "true") return "review_disabled";
  if (row.contact === "unknown" || row.deal === "unknown") return "approval_required";
  return "ineligible";
}

// Lock the authoritative singleton through Graph acknowledgement. A concurrent pause
// cannot commit between the final check and the send. Missing state never permits a send.
async function outboundOpen(db: Pool | PoolClient, lock: boolean) {
  const {rows} = await db.query(lock
    ? "SELECT state FROM outbound_pause_control FOR SHARE"
    : "SELECT state FROM outbound_pause_control");
  return rows.length === 1 && rows[0].state === "unpaused";
}

// Local readiness only. Provider acknowledgement is tracked per event.
export async function metaFeedbackReadiness(pool: Pool) {
  return { stages: allowedStages(), ready: scheduledDeliveryEnabled() && await outboundOpen(pool, false) };
}

// Bind the immutable form answer to the authenticated provider's claim key.
async function identity(db: PoolClient, id: string) {
  const { rows: [row] } = await db.query(`
    SELECT r.attribution_refs refs,r.idempotency_key,r.source_received_at
    FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
    JOIN deals d ON d.id=r.deal_id AND d.contact_id=c.id AND d.inbound_request_id=r.id
    WHERE r.id=$1 AND r.caller_scope='provider:liberty-meta'
    AND r.source_category='website_form' AND r.source_type='general_inquiry'
    AND r.source_class='sales_request' AND r.lifecycle_state IN ('completed','accepted','review_required')
    AND r.terminal_reason IS DISTINCT FROM 'INBOUND_HANDOFF_RECOVERABLE'
    AND c.record_class='production' AND d.record_class='production'
    AND c.archived_at IS NULL AND d.archived_at IS NULL
    AND c.do_not_contact IS FALSE AND c.do_not_auto_contact IS FALSE
    AND c.opt_out_status='active' AND c.opt_out_date IS NULL
    AND lower(trim(c.email))=lower(trim(r.submitted_email))
    AND lower(trim(c.email)) NOT LIKE '%@libertybancard.com'
    AND NOT EXISTS (SELECT FROM staff_test_records s WHERE
      (s.source_kind='contacts' AND s.source_id=c.id::text) OR
      (s.source_kind='forms' AND s.source_id=r.id::text))
    AND NOT EXISTS (SELECT FROM crm_intake_accountability a WHERE a.source_kind='forms'
      AND a.source_id=r.id::text AND a.trashed_at IS NOT NULL)
    AND NOT EXISTS (SELECT FROM inbound_request_work_links w JOIN tasks t ON t.id=w.task_id
      WHERE w.request_id=r.id AND (t.source='staff_test' OR t.deleted_at IS NOT NULL))
    FOR SHARE OF r,c,d`, [id]);
  if (!row || !readMetaLeadNote(row.refs) ||
      isStaffTestSubmission({texts:[row.refs.businessName,row.refs.note,row.refs.submittedName,row.refs.name]})) return;
  const lead = /Meta lead (\d{6,24}) \/ form \d{6,24}$/.exec(row.refs.note)?.[1];
  if (!lead) return;
  const bytes = hash("liberty:meta:655096924355180:" + lead).subarray(0,16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  if (bytes.toString("hex") !== row.idempotency_key.replaceAll("-", "")) return;
  return {lead, received: row.source_received_at as Date};
}

async function transaction<T>(pool: Pool, run: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await run(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally { db.release(); }
}

type Decision = {actor:string; stage:Milestone; cancel:true} |
  {actor:string; stage:Milestone; occurred:Date; verified:true; cancel:false};

export function review(pool: Pool, id: string, decision?: Decision) {
  return transaction(pool, async db => {
    if (decision?.cancel) {
      const result = await db.query(`UPDATE meta_crm_feedback SET state='cancelled',
        cancelled_by=$3,cancelled_at=now() WHERE request_id=$1 AND stage=$2
        AND state IN ('pending','retry')`,[id,decision.stage,decision.actor]);
      if (!result.rowCount) return null;
    }
    const source = await identity(db,id);
    const stages = allowedStages();
    if (decision && !decision.cancel) {
      const {stage, occurred, actor} = decision;
      if (!source || !stages.includes(stage) || !decision.verified || !actor ||
          !Number.isFinite(+occurred) || occurred < source.received ||
          +occurred > Date.now() || Date.now()- (+occurred) >= 7*86400000) return null;
      const queued = await db.query(`INSERT INTO meta_crm_feedback(request_id,stage,event_id,occurred_at,reviewed_by)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[id,stage,eventId(source.lead,stage),occurred,actor]);
      if (!queued.rowCount) return null;
    }
    const {rows} = await db.query("SELECT stage,state,occurred_at FROM meta_crm_feedback WHERE request_id=$1 ORDER BY reviewed_at",[id]);
    const blocked = !source ? await feedbackBlock(db,id) : !stages.length ? "no_stages" : undefined;
    const deliveryPaused = !!(source || rows.length) && (!scheduledDeliveryEnabled() || !await outboundOpen(db,false));
    return {stages:source ? stages : [],rows,blocked,deliveryPaused};
  });
}

// One short transaction per attempt. A crash after acceptance reuses the same event ID.
export async function dispatchOne(pool: Pool, send = fetch) {
  const token = crmToken();
  if (!token || !scheduledDeliveryEnabled()) return false;
  return transaction(pool, async db => {
    await db.query("SET LOCAL lock_timeout = '1500ms'");
    const {rows:[lock]} = await db.query("SELECT pg_try_advisory_xact_lock(hashtextextended('liberty:meta-crm-dispatch',0)) AS acquired");
    if (!lock.acquired || !await outboundOpen(db,true)) return false;
    const {rows:[job]} = await db.query(`SELECT * FROM meta_crm_feedback WHERE
      state IN ('pending','retry') AND next_attempt<=now() ORDER BY next_attempt
      LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!job) return false;
    const source = await identity(db,job.request_id);
    let state = "blocked";
    if (source && isMilestone(job.stage) && allowedStages().includes(job.stage) &&
        eventId(source.lead,job.stage) === job.event_id && job.occurred_at >= source.received &&
        +job.occurred_at <= Date.now() && Date.now()-job.occurred_at < 7*86400000) {
      if (!scheduledDeliveryEnabled()) return false;
      const event = {event_name:job.stage,event_id:job.event_id,
        event_time:Math.floor(+job.occurred_at/1000),action_source:"system_generated",
        user_data:{lead_id:source.lead},custom_data:{event_source:"crm",lead_event_source:"Liberty CRM"}};
      state = job.attempts >= 5 ? "failed" : "retry";
      try {
        const response = await send("https://graph.facebook.com/v25.0/1569730127713593/events",{
          method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
          headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
          body:JSON.stringify({data:[event]})
        });
        if (response.ok && (await response.json()).events_received === 1) state="sent";
        else if (response.status>=400 && response.status<500 && ![408,429].includes(response.status)) state="failed";
      } catch { /* Never retain request, token or response bodies. */ }
    }
    await db.query(`UPDATE meta_crm_feedback SET state=$2,attempts=attempts+1,
      next_attempt=now()+interval '1 minute'*power(3,attempts),
      sent_at=CASE WHEN $2='sent' THEN now() END WHERE event_id=$1`,[job.event_id,state]);
    return true;
  });
}

// Reuse the one-minute intake recovery heartbeat. Keep work out of its critical
// path. A transaction lock also prevents concurrent Graph calls across replicas.
let draining = false;
export async function tickMetaFeedback(pool: Pool, send = fetch) {
  if (draining || !scheduledDeliveryEnabled()) return;
  draining = true;
  try {
    for (let i = 0; i < 10 && scheduledDeliveryEnabled(); i++) {
      if (!await dispatchOne(pool, send)) break;
    }
  } catch {
    console.warn("[Meta feedback] Dispatch unavailable");
  } finally {
    draining = false;
  }
}
