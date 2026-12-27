import { sql } from "drizzle-orm";
import { db } from "../db";
import { crmProtection } from "./crm-protection";
import { recordRows, type RecordsTx } from "./records-command";
import { auditChange } from "./audit-change";
import { classifyVerifiedMetaRecord } from "./commercial-classification-authority";
import { completeReviewedApproval } from "./inbound-request-authority";
import { REVIEW_FALLBACK_OWNER_EMAIL } from "./inbound-review-policy";
import { metaContactClear, verifiedMetaSource } from "./meta-crm-feedback";
import { highLevelReportingHold, fetchMetaHistory, libertyLocation, phoneKey, type Identity } from "./meta-lead-history";
import { automaticReviewScreen, lockRequest } from "./new-request-review";
import { resolveWorkAssignee } from "./work-item-command";

// The original ten bind the request, claim, contact, deal, provider ID, email and
// phone. Five lack a frozen phone answer. Never extend that exception by date.
const original = new Set([
  "0f2d93a3a757941fef41d5a78310507b7b114dffb1968101a6a563a898e8d712",
  "24b0a8b6dda451392f63156ed7a5baf1f0d360a4526c80897d1053a86c773486",
  "48924d64ef55f3c266ea222af6c327ac7899fa235b3e604c792e74b36334d254",
  "67e6a51aaba31ec520bfc1481377d21d4dc25e65269971a6251ab676b8b0362c",
  "7194eac11e09bf8de76ffa01c8c409cad72ac6729391b0322922b45a247adff4",
  "87bcfa17a48594b7abbe805f84879822d863079d22643321284ba2a080c1d856",
  "983902ece8837845875aebeedc77db30aa708f10074e91250e1d3c4b57272a8f",
  "b5c3ca194f5a9bb7eba014e20b1c524564174d54b0cd46275b9417c91889de86",
  "ec14f3d07a69f70300d21eef697e6a2edb97091d915a1fbc756fed5bfda952ee",
  "ff642251f7505619da62fafff0a60df1ecc07da88f4d4266c83476a6a0d3f086",
]);
const actorId = "system:verified-meta-intake";
const active = () => process.env.NODE_ENV==="production" && process.env.META_VERIFIED_INTAKE_ENABLED==="true" &&
  process.env.META_LEAD_HISTORY_ENABLED==="true" && process.env.VG_PROVIDER_DENY_MODE!=="1" &&
  process.env.GHL_LOCATION_ID===libertyLocation && crmProtection().state==="verified" && !crmProtection().jobsHeld;

const pending = sql`r.caller_scope='provider:liberty-meta' AND r.source_category='website_form'
  AND r.source_type='general_inquiry' AND r.source_class='sales_request'
  AND r.lifecycle_state='review_required' AND r.assignment_status='review_required'
  AND r.terminal_reason IS NULL AND d.pipeline='sales' AND d.closed_at IS NULL AND d.stage='New Lead'
  AND d.record_class='unknown' AND c.record_class IN ('production','unknown')
  AND c.archived_at IS NULL AND d.archived_at IS NULL
  AND ${sql.raw(metaContactClear)}
  AND lower(trim(c.email))=lower(trim(r.submitted_email))
  AND lower(trim(c.email)) NOT LIKE '%@libertybancard.com'
  AND NOT EXISTS (SELECT FROM audit_logs a WHERE a.entity_type='meta_crm_hold' AND a.entity_key=r.id::text)
  AND NOT EXISTS (SELECT FROM staff_test_records s WHERE (s.source_kind='contacts' AND s.source_id=c.id::text)
    OR (s.source_kind='forms' AND s.source_id=r.id::text))
  AND NOT EXISTS (SELECT FROM crm_intake_accountability a WHERE a.source_kind='forms'
    AND a.source_id=r.id::text AND a.trashed_at IS NOT NULL)`;
const sources = sql`FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
  JOIN deals d ON d.id=r.deal_id AND d.inbound_request_id=r.id AND d.contact_id=c.id`;

async function candidate(tx:RecordsTx, id:string, locked=false) {
  const found=recordRows(await tx.execute(sql`SELECT r.id,r.idempotency_key,r.source_received_at,
    r.attribution_refs refs,c.id cid,d.id did,c.record_class,c.ghl_contact_id,
    lower(trim(c.email)) email,c.phone,r.assigned_to request_owner,c.assigned_to contact_owner,
    d.owner deal_owner,t.assigned_to task_owner,t.canonical_assignee,t.id task_id,
    (r.created_at >= timestamptz '2026-12-27 21:05:41+00' AND r.source_received_at >= timestamptz '2026-12-27 21:05:41+00') fresh,
    encode(sha256(convert_to(jsonb_build_array(r.id,r.idempotency_key,r.contact_id,r.deal_id,c.ghl_contact_id,lower(trim(c.email)),right(regexp_replace(c.phone,'[^0-9]','','g'),10))::text,'UTF8')),'hex') fingerprint
    ${sources}
    JOIN inbound_request_work_links w ON w.request_id=r.id AND w.work_type='task'
    JOIN tasks t ON t.id=w.task_id
    WHERE r.id=${id}::uuid AND ${pending}
    AND t.source='inbound_request' AND t.deleted_at IS NULL AND t.terminal_reason IS NULL
    AND (t.contact_id IS NULL OR t.contact_id=c.id) AND (t.deal_id IS NULL OR t.deal_id=d.id)
    AND t.producer='inbound_request' AND t.command_key='inbound:'||r.id::text||':task'
    AND ((t.status IN ('pending','in_progress') AND t.authority_state='open' AND t.completed_at IS NULL)
       OR (t.status='completed' AND t.authority_state='completed')) AND crm_work_is_active('task',t.id)
    AND (d.company_id IS NULL OR EXISTS(SELECT FROM companies co WHERE co.id=d.company_id
      AND co.record_class='production'))
    AND NOT EXISTS(SELECT FROM inbound_request_work_links x WHERE x.task_id=t.id AND x.request_id<>r.id)
    AND EXISTS(SELECT FROM contact_source_events x WHERE x.contact_id=c.id AND x.event_key='form:general_inquiry:'||r.id::text)
    AND NOT EXISTS(SELECT FROM inbound_requests x WHERE x.contact_id=c.id AND x.id<>r.id)
    AND NOT EXISTS(SELECT FROM deals x WHERE (x.contact_id=c.id OR x.inbound_request_id=r.id) AND x.id<>d.id)
    AND NOT EXISTS(SELECT FROM crm_collaborations g WHERE (g.deal_id=d.id OR g.company_id=d.company_id) AND g.revoked_at IS NULL)
    AND EXISTS(SELECT FROM inbound_assignment_decisions a WHERE a.request_id=r.id AND a.decision_ordinal=0
      AND a.reason_code='CONTACT_CLASS_REVIEW_REQUIRED' AND a.actor_type='system')
    AND NOT EXISTS(SELECT FROM inbound_assignment_decisions a WHERE a.request_id=r.id AND a.decision_ordinal<>0)
    AND EXISTS(SELECT FROM inbound_request_effects e WHERE e.request_id=r.id AND e.effect_key='assignment'
      AND NOT e.external_side_effect AND e.state='held' AND e.terminal_reason='CONTACT_CLASS_REVIEW_REQUIRED')
    AND NOT EXISTS(SELECT FROM inbound_request_effects e WHERE e.request_id=r.id AND e.effect_key<>'assignment'
      AND NOT e.external_side_effect AND e.state<>'sent')
    ${locked ? sql`FOR UPDATE OF t` : sql``}`));
  if(found.length!==1) return;
  const row=found[0];
  if(!verifiedMetaSource(row) || row.refs?.schema!=="wc-inquiry-v1" || row.refs.mode!=="general_inquiry" ||
     row.refs.attribution?.utmSource!=="meta" || row.refs.attribution.utmMedium!=="paid_social") return;
  const phone=phoneKey(row.phone);
  const pinned=original.has(row.fingerprint);
  if(!/^\d{10}$/.test(phone) || !row.email || (!pinned && !row.fresh) ||
    (Object.hasOwn(row.refs,"submittedPhone") ? phoneKey(row.refs.submittedPhone)!==phone
      : !pinned || !row.ghl_contact_id || row.refs.phoneProvided!==true)) return;
  if(!await automaticReviewScreen(tx,id)) return;
  const owners=[row.contact_owner,row.deal_owner,row.request_owner,row.task_owner,row.canonical_assignee]
    .map(x=>x?.trim().toLowerCase()).filter(Boolean);
  if(new Set(owners).size>1) return;
  const since=new Date(row.source_received_at);
  if(!Number.isFinite(since.getTime())) return;
  const identity:Identity={email:row.email,phone,ghlId:row.ghl_contact_id,since};
  return {identity,fingerprint:row.fingerprint, cid:row.cid,did:row.did,task:row.task_id,
    owner:owners[0]??REVIEW_FALLBACK_OWNER_EMAIL,prior:row.record_class};
}

// Both GETs must resolve to the same person. Nothing in this policy links or
// updates a provider contact. History also checks opt-outs and message identity.
async function corroborate(identity:Identity) {
  const history=await fetchMetaHistory(identity);
  if(history.reportingHold || history.unresolvedRecipients || history.unresolvedStatuses) return;
  const {readMetaLeadResource}=await import("./ghl");
  const reply=await readMetaLeadResource("/contacts/search/duplicate?"+new URLSearchParams({
    locationId:libertyLocation,number:"+1"+identity.phone
  }));
  const people=Array.isArray(reply?.contacts)?reply.contacts:[reply?.contact];
  const person=people[0];
  if(people.length!==1 || person?.id!==history.remoteId || person.locationId!==libertyLocation ||
    highLevelReportingHold(person) || person.email?.trim().toLowerCase()!==identity.email || phoneKey(person.phone)!==identity.phone) return;
  return history.remoteId;
}

async function decide(id:string) {
  const before=await db.transaction(tx=>candidate(tx,id));
  if(!before) return "review";
  const remote=await corroborate(before.identity);
  if(!remote || !active()) return "review";
  return db.transaction(async tx=>{
    await tx.execute(sql`SET LOCAL lock_timeout='1500ms'`);
    const {request,contact,deals}=await lockRequest(tx,id,0);
    const current=await candidate(tx,id,true);
    if(!current || JSON.stringify(before)!==JSON.stringify(current) || deals.length!==1 ||
      contact.marked_test || deals[0].id!==current.did || current.cid!==contact.id) return "review";
    const [guard]=recordRows(await tx.execute(sql`SELECT 1 FROM system_settings WHERE key='ghlSyncControl'
      AND value @> '{"enabled":false}'::jsonb AND NOT coalesce((value->>'transitioning')::boolean,false) FOR SHARE`));
    if(!guard || !active()) return "review";
    const [duplicate]=recordRows(await tx.execute(sql`SELECT 1 FROM contacts WHERE id<>${current.cid}
      AND (ghl_contact_id=${remote} OR lower(trim(email))=${current.identity.email}
        OR right(regexp_replace(phone,'[^0-9]','','g'),10)=${current.identity.phone}) LIMIT 1`));
    if(duplicate) return "review";
    const owner=(await resolveWorkAssignee(current.owner,tx)).email!;
    if(current.prior==="unknown") await classifyVerifiedMetaRecord(tx,id,"contact",current.cid);
    await classifyVerifiedMetaRecord(tx,id,"deal",current.did);
    if(!contact.assigned_to?.trim()) await tx.execute(sql`UPDATE contacts SET assigned_to=${owner},updated_at=now() WHERE id=${current.cid}`);
    if(!deals[0].owner?.trim()) await tx.execute(sql`UPDATE deals SET owner=${owner},updated_at=now() WHERE id=${current.did}`);
    const result=await completeReviewedApproval(tx,{request,contactId:current.cid,dealId:current.did,ownerEmail:owner,actorId});
    if(result.taskId!==current.task || !["accepted","completed"].includes(result.lifecycleState)) throw Error("META_APPROVAL_INCOMPLETE");
    await auditChange({actorType:"system",actorId,action:"meta_request_auto_approved",entityType:"inbound_request",entityKey:id,
      before:{contactClass:current.prior,dealClass:"unknown"},after:{contactId:current.cid,dealId:current.did,taskId:current.task,
        lifecycleState:result.lifecycleState,policy:"verified-meta-v1"}},tx);
    return "approved";
  });
}

let busy=false, cursor:string|null=null;
let last: {at:string;scanned:number;approved:number;review:number;errors:number}|undefined;
export const metaApprovalStatus=()=>({enabled:active(),last});
export async function tickVerifiedMetaApproval() {
  if(busy || !active()) return;
  busy=true;
  const stats={at:new Date().toISOString(),scanned:0,approved:0,review:0,errors:0};
  try {
    const rows=recordRows(await db.execute(sql`SELECT r.id ${sources} WHERE ${pending}
      AND (${cursor}::uuid IS NULL OR r.id>${cursor}::uuid) ORDER BY r.id LIMIT 12`));
    for(const {id} of rows) {
      if(!active()) break;
      cursor=id;
      stats.scanned++;
      try { if(await decide(id)==="approved") stats.approved++; else stats.review++; }
      catch { stats.errors++; }
    }
    if(rows.length<12) cursor=null;
  } catch { stats.errors++; }
  finally {
    last=stats;
    if(stats.errors) console.warn("[Meta approval] Requests left in review",stats.errors);
    busy=false;
  }
}
