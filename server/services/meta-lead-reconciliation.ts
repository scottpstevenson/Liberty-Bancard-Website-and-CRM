import { createHash } from "node:crypto";
import { pool } from "../db";
import { sanitizeAuditPayload } from "./audit-sanitizer";
import { isStaffTestSubmission, COMPANY_MAILBOX_DOMAIN } from "../../shared/staff-test-label";
import { REVIEW_FALLBACK_OWNER_EMAIL as scott } from "./inbound-review-policy";
import { communicationContactLockKey } from "./communication-contact-lock";
import { retainMetaOutboundActivity } from "./communication-events";
import {
  fetchMetaHistory,
  libertyLocation,
  phoneKey,
  type History,
  type Identity,
} from "./meta-lead-history";
import { readMetaLeadNote } from "../../shared/meta-lead-note";
import { automated, decisions } from "./meta-outcomes";
import { storage } from "../storage";

// The caller scope is set by authenticated middleware. UTM parameters and free text alone are untrusted.
const eligible = `r.caller_scope='provider:liberty-meta' AND r.source_category='website_form'
 AND r.source_type='general_inquiry' AND r.source_class='sales_request'
 AND r.lifecycle_state IN ('review_required','completed','processing','accepted')
 AND r.terminal_reason IS DISTINCT FROM 'INBOUND_HANDOFF_RECOVERABLE'
 AND NOT EXISTS (SELECT FROM crm_intake_accountability removed WHERE removed.source_kind='forms'
   AND removed.source_id=r.id::text AND removed.trashed_at IS NOT NULL)
 AND r.contact_id IS NOT NULL AND r.deal_id IS NOT NULL`;
const evidence = `SELECT r.id,r.source_received_at,r.submitted_email,r.attribution_refs,
 c.id AS cid,c.email,c.phone,c.ghl_contact_id,c.monthly_volume,c.need_terminal,c.assigned_to,
 d.id AS did,d.owner,d.closed_at,c.last_contacted_at AT TIME ZONE 'UTC' AS last_contacted_at,
 EXISTS(SELECT FROM audit_logs a WHERE a.entity_type='contact' AND a.entity_id=c.id
  AND (a.after_state ?| array['needTerminal','need_terminal'] OR a.before_state ?| array['needTerminal','need_terminal'])
  AND a.action IN ('contact_updated','local_record_metadata_changed')
  AND (a.after_state->'needTerminal' IS DISTINCT FROM a.before_state->'needTerminal'
    OR a.after_state->'need_terminal' IS DISTINCT FROM a.before_state->'need_terminal')) AS terminal_edited,
 NOT EXISTS(SELECT FROM inbound_requests newer JOIN deals nd ON nd.id=newer.deal_id
    AND nd.contact_id=c.id AND nd.inbound_request_id=newer.id
    WHERE newer.contact_id=c.id AND (newer.source_received_at,newer.id)>(r.source_received_at,r.id)
    AND ${eligible.replace(/\br\./g, "newer.")} AND c.archived_at IS NULL AND nd.archived_at IS NULL
 AND c.record_class IN ('production','unknown') AND nd.record_class IN ('production','unknown')
 AND NOT EXISTS(SELECT FROM staff_test_records m WHERE
   (m.source_kind='forms' AND m.source_id=newer.id::text) OR (m.source_kind='contacts' AND m.source_id=c.id::text))
 AND NOT EXISTS(SELECT FROM inbound_request_work_links w JOIN tasks t ON t.id=w.task_id
   WHERE w.request_id=newer.id AND (t.source='staff_test' OR t.deleted_at IS NOT NULL))) AS newest
 FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
 JOIN deals d ON d.id=r.deal_id AND d.contact_id=c.id AND d.inbound_request_id=r.id
 WHERE r.id=$1 AND ${eligible} AND c.archived_at IS NULL AND d.archived_at IS NULL
 AND c.record_class IN ('production','unknown') AND d.record_class IN ('production','unknown')
 AND NOT EXISTS(SELECT FROM staff_test_records m WHERE
   (m.source_kind='forms' AND m.source_id=r.id::text) OR (m.source_kind='contacts' AND m.source_id=c.id::text))
 AND NOT EXISTS(SELECT FROM inbound_request_work_links w JOIN tasks t ON t.id=w.task_id
   WHERE w.request_id=r.id AND (t.source='staff_test' OR t.deleted_at IS NOT NULL))`;

function facts(row: any) {
  const refs = row?.attribution_refs;
  if (
    refs?.schema !== "wc-inquiry-v1" ||
    refs.mode !== "general_inquiry" ||
    isStaffTestSubmission({texts:[refs.businessName, refs.name, refs.submittedName, refs.note]}) ||
    row?.submitted_email?.toLowerCase().endsWith("@" + COMPANY_MAILBOX_DOMAIN)
  )
    return;
  const answers = readMetaLeadNote(refs);
  if (!answers) return;
  const email = row.email?.trim().toLowerCase(),
    phone = phoneKey(row.phone);
  if (
    !email ||
    row.submitted_email !== email ||
    !/^\d{10}$/.test(phone) ||
    (Object.hasOwn(refs, "submittedPhone")
      ? phone !== phoneKey(refs.submittedPhone)
      : refs.phoneProvided !== true || !/^\d{10}$/.test(phone))
  )
    return;
  return {
    email,
    phone,
    requiresProvider: !Object.hasOwn(refs, "submittedPhone"),
    ghlId: row.ghl_contact_id,
    since: row.source_received_at,
    volume: answers.volume,
    terminal: refs.intent === "equipment" && /terminal|\bpos\b/i.test(answers.request),
  };
}

export type HistoryReader = (identity: Identity) => Promise<History>;
export async function reconcileMetaLead(
  id: string,
  apply: boolean,
  reader?: HistoryReader,
  allowLink = false,
) {
  const snapshot = (await pool.query(evidence, [id])).rows[0];
  const source = facts(snapshot);
  if (!source) return { id, skip: "ineligible_or_identity_review" };
  let history: History | undefined, historyIssue: string | undefined;
  if (reader) {
    try {
      history = await reader(source);
    } catch {
      historyIssue = "history_unavailable_or_ambiguous";
    }
  }
  const tx = await pool.connect();
  try {
    await tx.query(
      apply ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    await tx.query("SET LOCAL lock_timeout='3s'");
    if (apply)
      await tx.query("SELECT pg_advisory_xact_lock($1::bigint)", [
        communicationContactLockKey(snapshot.cid).toString(),
      ]);
    const row = (
      await tx.query(evidence + (apply ? " FOR UPDATE OF r,c,d" : ""), [id])
    ).rows[0];
    if (
      !row ||
      row.cid !== snapshot.cid ||
      row.did !== snapshot.did ||
      JSON.stringify(facts(row)) !== JSON.stringify(source)
    )
      throw Error("lead_changed");
    if (history && (typeof history.remoteId !== "string" || !/^[\w-]{1,128}$/.test(history.remoteId) ||
        (source.ghlId && history.remoteId !== source.ghlId))) {
      history = undefined;
      historyIssue = "conflicting_link";
    }
    if (
      history &&
      (
        await tx.query(
          `SELECT id FROM contacts WHERE id<>$1 AND
      (ghl_contact_id=$2 OR lower(trim(email))=$3) LIMIT 1`,
          [row.cid, history.remoteId, source.email],
        )
      ).rowCount
    ) {
      history = undefined;
      historyIssue = "conflicting_link";
    }
    // Legacy phoneProvided alone is insufficient. The reader enforces the Liberty location,
    // exact email and normalized phone, and any stored provider link. Never rewrite the original.
    if (source.requiresProvider && !history) {
      await tx.query("ROLLBACK");
      return {
        id,
        skip: "legacy_identity_review",
        historyIssue: historyIssue ?? "provider_required",
      };
    }
    const free = (v: string | null) => !v?.trim();
    const ownable = [row.assigned_to, row.owner].every(
      (v) => free(v) || v.trim().toLowerCase() === scott,
    );
    const active =
      ownable &&
      !row.closed_at &&
      (
        await tx.query(
          "SELECT id FROM users WHERE lower(trim(email))=$1 AND account_state='active' AND role IN ('admin','manager')" +
            (apply ? " FOR SHARE" : ""),
          [scott],
        )
      ).rowCount === 1;
    const volume =
      row.newest && free(row.monthly_volume) ? source.volume : null;
    const terminal =
      row.newest &&
      source.terminal &&
      !row.need_terminal &&
      !row.terminal_edited;
    const contactOwner = active && free(row.assigned_to),
      dealOwner = active && free(row.owner);
    if (history?.unresolvedStatuses) historyIssue = "status_review";
    if (history?.unresolvedRecipients) historyIssue = "recipient_review";
    let messages = history?.messages ?? [];
    if (messages.length) {
      const ids = [
        ...new Set(messages.flatMap((m) => [m.id, ...m.aliases])),
      ].sort();
      if (apply)
        for (const key of ids)
          await tx.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
            ["meta-history:" + key],
          );
      const channels = new Map<string, string>();
      const owners = new Map<string, string>();
      const individuals = new Map<string, History["messages"][number]>();
      let mixed = false;
      for (const message of messages) {
        // Overlapping pages may repeat a message. Count an exact observation
        // once. Let a later poll settle conflicting observations.
        const prior = individuals.get(message.id);
        if (prior && (prior.status !== message.status || +prior.at !== +message.at ||
          prior.human !== message.human || prior.disposition !== message.disposition)) mixed = true;
        individuals.set(message.id, prior
          ? { ...prior, aliases: [...new Set([...prior.aliases, ...message.aliases])] }
          : message);
        for (const key of [message.id, ...message.aliases]) {
          if (channels.has(key) && channels.get(key) !== message.channel) mixed = true;
          if (owners.has(key) && owners.get(key) !== message.id) mixed = true;
          owners.set(key, message.id);
          channels.set(key, message.channel);
        }
      }
      const conflict = await tx.query(
        `WITH matches AS (
          SELECT ce.id, m.provider_id, ce.contact_id, ce.direction, ce.channel, m.kind,
            ce.metadata, ce.ghl_message_id, ce.external_message_id
          FROM communication_events ce
          JOIN unnest($1::text[],$4::text[],$5::text[]) AS m(key,kind,provider_id)
            ON ce.external_message_id=m.key OR ce.ghl_message_id=m.key OR ce.metadata->'metaAliases' ? m.key
          WHERE ce.provider='ghl'
        )
        SELECT FROM matches
        WHERE contact_id IS DISTINCT FROM $2 OR direction<>'outbound' OR channel<>kind
          OR coalesce(metadata->>'locationId',$3)<>$3
          OR coalesce(nullif(trim(ghl_message_id),''),trim(external_message_id)) IS DISTINCT FROM provider_id
        UNION ALL SELECT FROM matches GROUP BY provider_id HAVING count(DISTINCT id)>1
        UNION ALL SELECT FROM matches GROUP BY id HAVING count(DISTINCT provider_id)>1 LIMIT 1`,
        [ids, row.cid, libertyLocation, ids.map(key => channels.get(key)), ids.map(key => owners.get(key))],
      );
      if (mixed || conflict.rowCount) {
        messages = [];
        historyIssue = "message_identity_conflict";
      } else messages = [...individuals.values()];
    }
    const canLink = !!history && !row.ghl_contact_id?.trim() && historyIssue !== "message_identity_conflict";
    const link = canLink && allowLink;
    const confirmed = messages.filter((m) => m.status !== "pending");
    const resolvedIds = new Set(confirmed.flatMap((m) => [m.id, ...m.aliases]));
    const pending = [];
    for (const m of messages) {
      if (m.status !== "pending") continue;
      const keys = [m.id, ...m.aliases];
      if (keys.some((k) => resolvedIds.has(k))) continue;
      const retained = await tx.query(
        `SELECT FROM communication_events WHERE provider='ghl' AND contact_id=$1
        AND (external_message_id=ANY($2::text[]) OR ghl_message_id=ANY($2::text[]) OR metadata->'metaAliases' ?| $2::text[]) LIMIT 1`,
        [row.cid, keys],
      );
      if (!retained.rowCount) {
        pending.push(m);
        for (const k of keys) resolvedIds.add(k);
      }
    }
    // Pending is not an allowed communication_events status. Keep evidence on the open
    // review only until HighLevel supplies an individual disposition.
    const legacyPending =
      "HighLevel email attempt: thread marked sent, individual email pending. Delivery unconfirmed. Check HighLevel before following up.";
    const pendingNote =
      "HighLevel email pending. Delivery unconfirmed. Check HighLevel before following up.";
    const resolvedNote =
      "HighLevel email activity recorded. Check the contact timeline before reaching out. Check the current review status.";
    const outreachNote =
      "HighLevel outreach activity recorded. Check the timeline for delivery and call outcomes before following up.";
    // Keep opaque individual email keys on the task event. Provider pages can omit a
    // previously seen email. A different email, SMS or call cannot resolve it.
    const emailKey = (messageId: string) => createHash("sha256")
      .update(JSON.stringify([libertyLocation, history?.remoteId, messageId])).digest("hex");
    const review = pending.length || confirmed.length ? (await tx.query(
      `SELECT t.id,t.description,(
         SELECT e.payload->'pendingEmailKeys' FROM task_authority_events e
         WHERE e.task_id=t.id AND e.producer='inbound_request' AND e.event_type='outreach_observed'
           AND e.payload->>'requestId'=$1::text
         ORDER BY e.fence DESC LIMIT 1
       ) AS prior_keys
       FROM tasks t JOIN inbound_request_work_links w ON w.task_id=t.id
       WHERE w.request_id=$1::uuid AND t.command_key='inbound:'||w.request_id::text||':task'
         AND crm_work_is_active('task',t.id) AND t.deleted_at IS NULL AND t.completed_at IS NULL
         AND t.authority_state IN ('open','in_progress')
         AND coalesce(t.status,'pending') NOT IN ('completed','cancelled','canceled')
       ${apply ? "FOR UPDATE OF t" : ""}`, [id],
    )).rows[0] : undefined;
    const description: string = review?.description ?? "";
    const priorKeys: string[] = Array.isArray(review?.prior_keys) ? review.prior_keys : [];
    const remaining = new Set(priorKeys);
    for (const m of confirmed) if (m.channel === "email") remaining.delete(emailKey(m.id));
    for (const m of pending) remaining.add(emailKey(m.id));
    const pendingEmailKeys = [...remaining].sort();
    const hasEmail = confirmed.some(m => m.channel === "email");
    // Previous versions wrote warnings without IDs. Never imply those were resolved.
    const legacyWarning = description.includes(legacyPending);
    const marker = remaining.size ? pendingNote : hasEmail ? resolvedNote : outreachNote;
    const replace = remaining.size ? resolvedNote : hasEmail && priorKeys.length ? pendingNote : "";
    const nextDescription = legacyWarning || description.includes(marker) ? description
      : replace && description.includes(replace) ? description.replace(replace, marker)
      : [description, marker].filter(Boolean).join("\n");
    const wouldAnnotateReview = !!review && (description !== nextDescription ||
      JSON.stringify(priorKeys) !== JSON.stringify(pendingEmailKeys));
    let imported = 0,
      refreshed = 0,
      reviewUpdated = false;
    if (apply) {
      for (const message of messages) {
        const state = await retainMetaOutboundActivity(
          tx,
          row.cid,
          libertyLocation,
          message,
        );
        if (state === "inserted") imported++;
        if (state === "refreshed") refreshed++;
      }
      // Persist only a handle to a matched exchange, under the request lock.
      // Reconciliation must never create a grant or replay pre-grant messages.
      if (history?.reportingHold && (history.remoteId===row.ghl_contact_id || link)) {
        // A matched STOP or DND supersedes an earlier exchange, even on a
        // previously queued retry. Never edit the contact or export to GHL.
        await tx.query(`INSERT INTO audit_logs(action,actor_type,entity_type,entity_id,entity_key)
          SELECT 'provider_stop','system','meta_crm_hold',$2,$1
          WHERE NOT EXISTS (SELECT FROM audit_logs a WHERE a.entity_key=$1 AND a.entity_type='meta_crm_hold')`,[id,row.did]);
      }
      if (automated() && row.newest && history?.exchanges?.length && !historyIssue &&
          history.remoteId===row.ghl_contact_id && !pending.length) {
        const {grant}=await decisions(tx,id);
        const match=grant && history.exchanges.find(x=>x.sent>grant.at && x.replied>x.sent &&
          +x.replied<=Date.now() && Date.now()- +x.replied<7*86400000);
        if (match) await tx.query(`INSERT INTO audit_logs(action,actor_type,entity_type,entity_id,entity_key,details,created_at)
          SELECT 'verified_reply','system','meta_crm_exchange',$1,$2::text,
            jsonb_build_object('grant',$3::int,'remote',$4::text,'claim',r.idempotency_key,'outbound',ce.id,
              'pair',$5::text,'channel',$8::text,'message',$7::text),$6::timestamptz AT TIME ZONE 'UTC'
          FROM communication_events ce JOIN inbound_requests r ON r.id=$2::text::uuid AND ce.contact_id=r.contact_id
          WHERE ce.ghl_message_id=$7 AND ce.provider='ghl' AND ce.channel=$8 AND ce.direction='outbound'
          AND ce.metadata->>'locationId'=$9 AND ce.metadata->>'source'='meta_lead_history'
          AND ce.receipt_key IS NOT NULL AND ce.created_at=$10::timestamptz AT TIME ZONE 'UTC'
          AND NOT EXISTS (SELECT FROM deals d WHERE d.contact_id=r.contact_id AND d.id<>r.deal_id)
          AND NOT EXISTS (SELECT FROM inbound_requests x WHERE x.contact_id=r.contact_id AND x.id<>r.id)
          AND ce.status IN ('sent','delivered','opened','clicked') AND ce.sent_by='human'
          AND NOT EXISTS (SELECT FROM audit_logs a WHERE a.entity_type='meta_crm_exchange' AND a.entity_key=$2
            AND a.details->>'grant'=$3::int::text AND a.details->>'pair'=$5) LIMIT 1`,
          [row.did,id,grant.id,history.remoteId,createHash("sha256").update(JSON.stringify([match.outbound,match.inbound])).digest("hex"),
           match.replied,match.outbound,match.channel,libertyLocation,match.sent]);
      }
      // Recheck the retained status after deduplication. A stale response cannot undo a bounce.
      let touch: Date | null = null;
      for (const message of confirmed) {
        if (
          message.channel === "call" || // Completed calls can include voicemail.
          ["failed", "bounced"].includes(message.status) ||
          (row.last_contacted_at && message.at <= row.last_contacted_at) ||
          (touch && message.at <= touch)
        )
          continue;
        const retained = await tx.query(
          `SELECT status FROM communication_events WHERE provider='ghl' AND contact_id=$1
          AND (external_message_id=ANY($2::text[]) OR ghl_message_id=ANY($2::text[]) OR metadata->'metaAliases' ?| $2::text[])`,
          [row.cid, [message.id, ...message.aliases]],
        );
        if (
          retained.rowCount === 1 &&
          ["sent", "delivered", "opened", "clicked"].includes(
            retained.rows[0].status,
          )
        )
          touch = message.at;
      }
      if (link || volume || terminal || contactOwner || touch)
        await tx.query(
          `UPDATE contacts SET
        ghl_contact_id=coalesce($7::text,ghl_contact_id),
        monthly_volume=coalesce($2,monthly_volume),need_terminal=CASE WHEN $3 THEN true ELSE need_terminal END,
        assigned_to=CASE WHEN $4 THEN $5 ELSE assigned_to END,
        last_contacted_at=coalesce($6::timestamptz AT TIME ZONE 'UTC',last_contacted_at), updated_at=now() WHERE id=$1`,
          [row.cid, volume, terminal, contactOwner, scott, touch, link ? history?.remoteId : null],
        );
      if (dealOwner)
        await tx.query(
          "UPDATE deals SET owner=$2,updated_at=now() WHERE id=$1",
          [row.did, scott],
        );
      // Only annotate the exact management task. Do not expose message content, approve, reassign or complete it.
      if (wouldAnnotateReview) {
        const changed = await tx.query(
          `UPDATE tasks SET description=$2,authority_fence=authority_fence+1 WHERE id=$1
           RETURNING id,command_key,authority_fence,authority_state`,
          [review.id, nextDescription],
        );
        for (const task of changed.rows)
          await tx.query(
            `INSERT INTO task_authority_events
          (task_id,event_key,event_type,producer,command_key,fence,from_state,to_state,payload)
          VALUES ($1,$2,'outreach_observed','inbound_request',$3,$4,$5,$5,$6)`,
            [
              task.id,
              "meta-outreach:" + id + ":" + task.authority_fence,
              task.command_key,
              task.authority_fence,
              task.authority_state,
              { requestId: id, pendingCount: pendingEmailKeys.length, pendingEmailKeys },
            ],
          );
        reviewUpdated = !!changed.rowCount;
      }
      if (
        link ||
        volume ||
        terminal ||
        contactOwner ||
        dealOwner ||
        touch ||
        imported ||
        refreshed ||
        reviewUpdated
      )
        await tx.query(
          `INSERT INTO audit_logs(action,actor_type,entity_type,entity_id,entity_key,details)
          VALUES('meta_lead_reconciled','system','contact',$1,$2,$3)`,
          [
            row.cid,
            id,
            JSON.stringify(sanitizeAuditPayload({
              volume,
              terminal,
              contactOwner,
              dealOwner,
              link,
              dealId: row.did,
              touch,
              imported,
              refreshed,
              reviewUpdated,
            })),
          ],
        );
    }
    await tx.query("COMMIT");
    return {
      id,
      volume,
      terminal,
      contactOwner,
      dealOwner,
      ownerUnavailable: !active && free(row.assigned_to),
      highLevelLink: canLink ? (!apply ? "would_link" : link ? "linked" : "link_disabled")
        : row.ghl_contact_id?.trim() ? "existing" : "unmatched",
      matchedEmails: confirmed.filter(m => m.channel === "email").length,
      matchedSms: confirmed.filter(m => m.channel === "sms").length,
      matchedCalls: confirmed.filter(m => m.channel === "call").length,
      wouldAnnotateReview: apply ? reviewUpdated : wouldAnnotateReview,
      pendingAttempts: pending.map((m) => m.at),
      unresolvedStatuses: history?.unresolvedStatuses ?? 0,
      identitySource: source.requiresProvider
        ? "highlevel_verified"
        : "submitted_phone",
      imported,
      refreshed,
      reviewUpdated,
      historyIssue,
    };
  } catch (e) {
    await tx.query("ROLLBACK");
    throw e;
  } finally {
    tx.release();
  }
}

export async function metaBatch(
  cursor: string | null,
  limit: number,
  apply: boolean,
  reader?: HistoryReader,
  allowLink = false,
) {
  const { rows } = await pool.query(
    `SELECT r.id FROM inbound_requests r WHERE ${eligible}
    AND ($1::uuid IS NULL OR r.id>$1) ORDER BY r.id LIMIT $2`,
    [cursor, limit],
  );
  const results = [];
  for (const { id } of rows) {
    try {
      results.push(await reconcileMetaLead(id, apply, reader, allowLink));
    } catch {
      results.push({ id, error: "reconciliation_failed" });
    }
  }
  return {
    results,
    cursor: rows.length === limit ? rows[rows.length - 1].id : null,
  };
}

let running = false,
  after: string | null = null,
  next = 0;
export function tickMetaHistory() {
  if (
    running ||
    Date.now() < next ||
    process.env.META_LEAD_HISTORY_ENABLED !== "true"
  )
    return;
  running = true;
  return metaBatch(after, 8, true, fetchMetaHistory, process.env.META_LEAD_LINKING_ENABLED === "true")
    .then((batch) => {
      after = batch.cursor;
      if (
        batch.results.some(
          (r) => "error" in r || ("historyIssue" in r && r.historyIssue),
        )
      )
        console.warn("[Meta history] Some leads require reconciliation");
    })
    .catch(() => console.warn("[Meta history] Batch unavailable"))
    .finally(() => {
      next = Date.now() + (after ? 60_000 : 300_000);
      running = false;
    });
}

const OWNER_PASS_KEY = "meta_lead_owner_pass";
const unowned = (column: string) => `nullif(trim(${column}),'') IS NULL`;
const scottOrNobody = (column: string) => `coalesce(nullif(lower(trim(${column})),''),$1)=$1`;
/** Meta leads whose contact or open deal has no owner, and where nobody but Scott owns either of them or another open deal. */
const unownedMetaLeads = `SELECT r.id,c.id AS cid,d.id AS did,${unowned("c.assigned_to")} AS contact_free,${unowned("d.owner")} AS deal_free
 FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
 JOIN deals d ON d.id=r.deal_id AND d.contact_id=c.id AND d.inbound_request_id=r.id
 WHERE ${eligible} AND c.archived_at IS NULL AND d.archived_at IS NULL AND d.closed_at IS NULL
 AND c.record_class IN ('production','unknown') AND d.record_class IN ('production','unknown')
 AND (${unowned("c.assigned_to")} OR ${unowned("d.owner")})
 AND ${scottOrNobody("c.assigned_to")} AND ${scottOrNobody("d.owner")}
 AND NOT EXISTS(SELECT FROM deals other WHERE other.contact_id=c.id AND other.archived_at IS NULL AND other.closed_at IS NULL
   AND NOT ${scottOrNobody("other.owner")})
 AND NOT EXISTS(SELECT FROM staff_test_records m WHERE
   (m.source_kind='forms' AND m.source_id=r.id::text) OR (m.source_kind='contacts' AND m.source_id=c.id::text))
 AND NOT EXISTS(SELECT FROM inbound_request_work_links w JOIN tasks t ON t.id=w.task_id
   WHERE w.request_id=r.id AND (t.source='staff_test' OR t.deleted_at IS NOT NULL))`;

/**
 * Meta leads that arrived before intake started naming Scott as owner never got one. This gives them the same owner, once:
 * a finished pass is recorded, so an owner somebody clears later stays cleared. It only fills an empty owner. It approves
 * nothing, sends nothing and reads no provider. While Scott's account cannot own work nothing is recorded, and the next
 * tick tries again.
 */
export async function assignUnownedMetaLeadsOnce(): Promise<
  { done: true } | { waiting: "owner_unavailable" } | { assigned: number }
> {
  if (await storage.getSystemSetting(OWNER_PASS_KEY)) return { done: true };
  const tx = await pool.connect();
  let assigned = 0;
  try {
    await tx.query("BEGIN");
    await tx.query("SET LOCAL lock_timeout='3s'");
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [OWNER_PASS_KEY]);
    const owner = await tx.query(
      "SELECT id FROM users WHERE lower(trim(email))=$1 AND account_state='active' AND role IN ('admin','manager') FOR SHARE",
      [scott],
    );
    if (owner.rowCount !== 1) {
      await tx.query("ROLLBACK");
      return { waiting: "owner_unavailable" };
    }
    const contacts = await tx.query(`SELECT DISTINCT cid FROM (${unownedMetaLeads}) leads`, [scott]);
    const keys = contacts.rows.map((row) => communicationContactLockKey(row.cid)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const key of keys) await tx.query("SELECT pg_advisory_xact_lock($1::bigint)", [key.toString()]);
    // Read again under the row locks, so an owner chosen in the meantime is kept.
    const { rows } = await tx.query(`${unownedMetaLeads} ORDER BY c.id,d.id FOR UPDATE OF c,d`, [scott]);
    for (const row of rows) {
      if (row.contact_free) await tx.query("UPDATE contacts SET assigned_to=$2,updated_at=now() WHERE id=$1", [row.cid, scott]);
      if (row.deal_free) await tx.query("UPDATE deals SET owner=$2,updated_at=now() WHERE id=$1", [row.did, scott]);
      await tx.query(
        `INSERT INTO audit_logs(action,actor_type,entity_type,entity_id,entity_key,details)
          VALUES('meta_lead_owner_assigned','system','contact',$1,$2,$3)`,
        [row.cid, row.id, JSON.stringify(sanitizeAuditPayload({ contactOwner: row.contact_free, dealOwner: row.deal_free, dealId: row.did }))],
      );
      assigned++;
    }
    await tx.query("COMMIT");
  } catch (error) {
    await tx.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    tx.release();
  }
  await storage.setSystemSetting(OWNER_PASS_KEY, { at: new Date().toISOString(), assigned });
  return { assigned };
}
