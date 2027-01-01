/**
 * Lead follow-up runner. Off by default.
 *
 * There is no schedule table. Every pass works out what is due from records that already exist: the request, its first
 * email, replies, bookings, applications and one receipt per message. A receipt is written before the provider is
 * called, so a restart or a second server can never send the same step twice, and an uncertain send is never repeated.
 *
 * The global outreach pause stays exactly as it is. These messages answer a request the person made, so each one asks for
 * its own narrow lease (verifyLeadFollowupEmail), which works everything out again from stored records.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { safeSubmittedIntakeContext } from "@shared/intake-safe-summary";
import {
  ALL_LEAD_STEPS, LEAD_FOLLOWUP_OWNER_KIND, LEAD_FOLLOWUP_SETTINGS_KEY, LEAD_FOLLOWUP_SOURCES, alertMessage, alertsDue,
  firstEmail, isLeadFollowupSource, leadAnswers, nextStep, parseLeadFollowupSettings, stepMessage, coversLead, tipsCover, tipsFit,
  type LeadChannel, type LeadDecision, type LeadFacts, type LeadFollowupInput, type LeadFollowupSettings, type LeadMessage,
  type LeadMessageInput, type LeadStepKey,
} from "@shared/lead-followup";
import { db, pool } from "../db";
import { storage } from "../storage";
import { crmChangesBlocked } from "./crm-protection";
import { runFollowupEffect, type EffectSendResult } from "./followup-effects";
import { inboundStaffTestEvidence, outsideRequestTrash } from "./inbound-request-summary";
import { REVIEW_FALLBACK_OWNER_EMAIL, reviewerState } from "./inbound-review-policy";
import { resolveDefaultOwnerEmail } from "./inbound-default-owner";
import { reserveMarketingTouch, settleMarketingTouch } from "./marketing-touch-limit";
import { readMetaTextPermissions } from "./meta-text-permission";
import { extractAddresses, type MailboxClassification } from "./website-email-contracts";

export const LEAD_FOLLOWUP_ALERT_KIND = "lead_followup_alert";
export const LEAD_FIRST_EMAIL_VERSION = "lead-email-v1";
const HEARTBEAT_KEY = "lead_followup_heartbeat";
const MAX_ATTEMPTS = 5;
const RETRY_MS = 15 * 60_000;
const SERIES_DAYS = 21;
/** Longer than the last education email, so an answer to any message is still noticed. */
const ALERT_DAYS = 75;
const ALERT_MAX_AGE_MS = 3 * 864e5;
const APP_URL = "https://libertybancard.com";
/** Stages before anyone has spoken to the lead. Any other stage means a person has taken it further. */
const UNTOUCHED_STAGES = ["New Lead", "Enriched", "Contacted", "Statement Received", "Review In Progress"];

// ── Settings ─────────────────────────────────────────────────────────────────

/** Missing, damaged or unreadable settings are "off". */
export async function getLeadFollowupSettings(): Promise<LeadFollowupSettings> {
  try { return parseLeadFollowupSettings(await storage.getSystemSetting(LEAD_FOLLOWUP_SETTINGS_KEY)); }
  catch { return parseLeadFollowupSettings(null); }
}

export async function saveLeadFollowupSettings(input: LeadFollowupInput, actor: string): Promise<LeadFollowupSettings> {
  if (input.backupUserId && (await reviewerState(input.backupUserId)) !== "ok") throw new Error("INVALID_BACKUP_PERSON");
  const before = await getLeadFollowupSettings();
  // Turning it on starts from now. People who wrote in earlier never get a surprise message.
  // The same goes for ending or changing a test: people who wrote in during it are not picked up afterwards.
  const sameScope = before.testOnly === input.testOnly && (!input.testOnly || (before.testEmail === input.testEmail && before.testPhone === input.testPhone));
  const enabledAt = input.enabled ? (before.enabled && sameScope ? before.enabledAt : new Date().toISOString()) : null;
  const tipsEnabledAt = input.enabled && input.tipsEnabled ? (before.tipsEnabled && enabledAt === before.enabledAt ? before.tipsEnabledAt : new Date().toISOString()) : null;
  await storage.setSystemSetting(LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt, tipsEnabledAt });
  await storage.createAuditLog({
    action: "lead_followup_settings_saved", entityType: "system_setting", entityId: 0,
    details: { actor, enabled: input.enabled, testOnly: input.testOnly, textsEnabled: input.textsEnabled, tipsEnabled: input.tipsEnabled, responseMinutes: input.responseMinutes, backupSet: !!input.backupUserId },
  } as never);
  return getLeadFollowupSettings();
}

// ── Facts ────────────────────────────────────────────────────────────────────

export interface LeadRecord {
  requestId: string; contactId: number; submittedEmail: string | null; sourceType: string; phone: string | null; ghlContactId: string | null;
  timeZone: string | null; lastName: string | null; assignedTo: string | null;
  facts: LeadFacts; message: LeadMessageInput;
  /** Where this lead sits in the list. The time is kept exactly as stored. */
  position: { at: string; id: string };
  /** Effect keys refused recently; they wait before another try. */
  coolingUntil: number;
  waitingSince: Date | null; waitingKind: "reply" | "call_request"; waitingChannel: string | null;
}

const sourceList = sql.join(LEAD_FOLLOWUP_SOURCES.map((s) => sql`${s}`), sql`, `);
const stageList = sql.join(UNTOUCHED_STAGES.map((s) => sql`${s}`), sql`, `);
const fromMeta = sql`(coalesce(r.caller_scope,'')='provider:liberty-meta' OR coalesce(r.attribution_refs->'attribution'->>'landingPage','') LIKE 'meta:instant-form/%')`;
const PAGE_SIZE = 500;
const rowsOf = (r: unknown) => (r as { rows: any[] }).rows;
const date = (v: unknown) => (v ? new Date(v as string) : null);
export const stepEffectKey = (requestId: string, step: string, channel: string) => `lead_followup:${requestId}:${step}:${channel}`;

/** Every lead in scope, oldest first, one page at a time, so a long list never hides the newest leads. */
export async function* leadPages(settings: LeadFollowupSettings, opts: { days?: number; now: Date }): AsyncGenerator<LeadRecord[]> {
  for (let after: LeadRecord["position"] | undefined; ;) {
    const page = await readLeads(settings, { ...opts, after });
    if (page.length) yield page;
    if (page.length < PAGE_SIZE) return;
    after = page[page.length - 1].position;
  }
}

/** Everything the rules need for one page of the leads in scope. `ignoreKey` leaves out the receipt of the message being checked. */
export async function readLeads(settings: LeadFollowupSettings, opts: { requestId?: string; days?: number; now: Date; ignoreKey?: string; after?: LeadRecord["position"] }): Promise<LeadRecord[]> {
  const { now } = opts;
  const rows = rowsOf(await db.execute(sql`
    SELECT r.id::text AS request_id, r.contact_id, r.source_type, r.submitted_email, r.source_received_at, r.source_received_at::text AS position_at, r.attribution_refs,
      r.protected_object_ref IS NOT NULL AS statement_received, r.assigned_to,
      c.first_name, c.last_name, c.company_name, c.phone, c.ghl_contact_id, c.state, c.city, c.timezone, lower(btrim(c.email)) AS contact_email,
      (c.archived_at IS NOT NULL OR coalesce(c.do_not_contact,false) OR coalesce(c.do_not_auto_contact,false)
        OR c.record_class NOT IN ('production','unknown') OR r.lifecycle_state IN ('cancelled','failed')
        OR ${inboundStaffTestEvidence(sql`r.id`, sql`r.contact_id`, sql`r.attribution_refs`)}
        OR NOT ${outsideRequestTrash(sql`r.id`)}
        OR EXISTS (SELECT 1 FROM consent_subjects s JOIN consent_subject_global_suppressions g ON g.subject_id=s.id AND g.is_suppressed
          WHERE s.subject_type='contact' AND s.subject_record_id=c.id)) AS blocked,
      (coalesce(c.email_status,'') IN ('opted_out','unsubscribed','bounced','invalid','unsafe','blocked','do_not_mail','spam_trap','abuse')
        OR coalesce(c.opted_out_email,false) OR coalesce(c.unsubscribe_status,'')='unsubscribed' OR coalesce(c.bounce_status,'')='hard'
        OR coalesce(c.complaint_status,'')='reported'
        OR EXISTS (SELECT 1 FROM consent_subjects s JOIN consent_subject_channel_states cs ON cs.subject_id=s.id AND cs.channel='email'
          AND cs.permission_state IN ('withdrawn','suppressed') WHERE s.subject_type='contact' AND s.subject_record_id=c.id)) AS email_blocked,
      (coalesce(c.sms_status,'')='opted_out' OR coalesce(c.sms_consent_status,'')='opted_out' OR c.phone_type IN ('invalid','business_landline')) AS text_blocked,
      ack.state AS first_state, ack.settled_at AS first_at,
      (SELECT max(at) FROM (SELECT e.created_at AT TIME ZONE 'UTC' AS at FROM communication_events e WHERE e.contact_id=c.id AND e.direction='inbound'
          AND e.channel<>'form' AND coalesce(e.provider,'')<>'internal' AND e.created_at AT TIME ZONE 'UTC'>r.source_received_at
        UNION ALL SELECT f.created_at FROM followup_effect_receipts f WHERE f.owner_kind=${LEAD_FOLLOWUP_OWNER_KIND} AND f.owner_id=r.id::text AND f.channel='reply') x) AS last_reply,
      EXISTS (SELECT 1 FROM ghl_appointment_state a WHERE a.ghl_contact_id=c.ghl_contact_id AND a.status<>'canceled'
          AND (a.created_at AT TIME ZONE 'UTC'>r.source_received_at OR a.start_time>r.source_received_at))
        OR EXISTS (SELECT 1 FROM inbound_requests b WHERE b.contact_id=c.id AND b.source_type='appointment_booked' AND b.source_received_at>r.source_received_at) AS booked,
      EXISTS (SELECT 1 FROM merchant_applications m WHERE (m.contact_id=c.id OR m.deal_id=r.deal_id
          OR (r.submitted_email IS NOT NULL AND lower(btrim(m.owner_email))=r.submitted_email)) AND m.created_at AT TIME ZONE 'UTC'>r.source_received_at) AS applied,
      EXISTS (SELECT 1 FROM inbound_requests n WHERE n.contact_id=c.id AND n.id<>r.id AND n.source_class='sales_request'
          AND (n.source_category||'|'||n.source_type) IN (${sourceList}) AND (n.source_received_at,n.id)>(r.source_received_at,r.id)) AS newer_request,
      EXISTS (SELECT 1 FROM deals d WHERE (d.id=r.deal_id OR d.inbound_request_id=r.id) AND d.stage NOT IN (${stageList})) AS deal_moved_on,
      (EXISTS (SELECT 1 FROM website_lifecycle_admissions w WHERE w.contact_id=c.id AND w.state='active')
        OR EXISTS (SELECT 1 FROM sequence_enrollments q WHERE q.contact_id=c.id AND q.status='active')) AS other_lane,
      -- A Facebook or Instagram form has its own box, so only that box on this request counts: no tick, no text.
      (NOT ${fromMeta} AND EXISTS (SELECT 1 FROM consent_audit_logs p WHERE p.contact_id=c.id AND p.consented AND p.consent_type='express_written'
          AND right(regexp_replace(coalesce(p.consented_phone,''),'\\D','','g'),10)=right(regexp_replace(coalesce(c.phone,''),'\\D','','g'),10)
          AND length(regexp_replace(coalesce(c.phone,''),'\\D','','g'))>=10))
        -- The "text me" checkbox on a Facebook or Instagram form, ticked on this very request.
        OR EXISTS (SELECT 1 FROM consent_audit_logs p WHERE p.contact_id=c.id AND p.consented AND p.channel='sms' AND p.source='meta_instant_form'
          AND p.event_key='meta_text:'||r.id::text AND length(regexp_replace(coalesce(c.phone,''),'\\D','','g'))>=10
          AND right(regexp_replace(coalesce(p.consented_phone,''),'\\D','','g'),10)=right(regexp_replace(c.phone,'\\D','','g'),10))
        -- The free analysis form has its own "calls and texts" box. It covers the number typed on that same form.
        OR EXISTS (SELECT 1 FROM consent_audit_logs p WHERE p.contact_id=c.id AND p.consented AND p.channel='sms' AND p.source='free_analysis_quiz'
          AND p.event_key='free_analysis:'||r.id::text||':sms' AND length(regexp_replace(coalesce(c.phone,''),'\\D','','g'))>=10
          AND right(regexp_replace(coalesce(r.attribution_refs->>'phone',''),'\\D','','g'),10)=right(regexp_replace(c.phone,'\\D','','g'),10)) AS text_permission,
      (SELECT max(at) FROM (SELECT e.created_at AT TIME ZONE 'UTC' AS at FROM communication_events e WHERE e.contact_id=c.id AND e.direction='outbound'
          AND e.sent_by<>'automation' AND e.status IN ('sent','delivered','opened','clicked') AND e.created_at AT TIME ZONE 'UTC'>r.source_received_at
        UNION ALL SELECT f.created_at FROM followup_effect_receipts f WHERE f.owner_kind=${LEAD_FOLLOWUP_OWNER_KIND} AND f.owner_id=r.id::text AND f.channel IN ('staff_reply','answered')
      ) y) AS last_answer,
      (SELECT max(t.completed_at AT TIME ZONE 'UTC') FROM tasks t WHERE t.contact_id=c.id AND t.completed_at AT TIME ZONE 'UTC'>r.source_received_at) AS last_task_done,
      (SELECT coalesce(json_agg(json_build_object('at',e.created_at AT TIME ZONE 'UTC','channel',e.channel) ORDER BY e.created_at),'[]') FROM communication_events e
        WHERE e.contact_id=c.id AND e.direction='inbound' AND e.channel<>'form' AND coalesce(e.provider,'')<>'internal'
          AND e.created_at AT TIME ZONE 'UTC'>r.source_received_at) AS inbound_events,
      (SELECT coalesce(json_agg(json_build_object('at',e.created_at AT TIME ZONE 'UTC','step',e.metadata->>'leadFollowupStep')),'[]') FROM communication_events e
        WHERE e.contact_id=c.id AND e.direction='outbound' AND e.sent_by='automation' AND e.channel IN ('email','sms') AND e.status NOT IN ('failed','skipped')
          AND e.created_at AT TIME ZONE 'UTC'>${now.toISOString()}::timestamptz-interval '7 days') AS automated,
      (SELECT coalesce(json_agg(json_build_object('key',f.effect_key,'channel',f.channel,'state',f.state,'detail',f.detail,'attempts',f.attempt_count,
          'at',f.created_at,'settled',f.settled_at)),'[]') FROM followup_effect_receipts f
        WHERE f.owner_kind=${LEAD_FOLLOWUP_OWNER_KIND} AND f.owner_id=r.id::text) AS receipts
    FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
    LEFT JOIN LATERAL (SELECT a.state,a.settled_at FROM inbound_acknowledgements a WHERE a.request_id=r.id ORDER BY a.created_at DESC LIMIT 1) ack ON true
    WHERE r.source_class='sales_request' AND (r.source_category||'|'||r.source_type) IN (${sourceList})
      AND r.source_received_at>=${settings.enabledAt ?? now.toISOString()}::timestamptz
      AND ${settings.testOnly ? sql`lower(btrim(r.submitted_email))=${settings.testEmail} AND right(regexp_replace(coalesce(c.phone,''),'\\D','','g'),10)=${(settings.testPhone ?? "").replace(/\D/g, "").slice(-10)}` : sql`true`}
      AND ${opts.requestId ? sql`r.id=${opts.requestId}::uuid` : sql`r.source_received_at>${now.toISOString()}::timestamptz-make_interval(days=>${opts.days ?? SERIES_DAYS})`}
      AND ${opts.after ? sql`(r.source_received_at,r.id)>(${opts.after.at}::timestamptz,${opts.after.id}::uuid)` : sql`true`}
    ORDER BY r.source_received_at,r.id LIMIT ${PAGE_SIZE}`));
  if (!rows.length) return [];
  const { getTimezoneFromState } = await import("./sdr/voice-orchestrator");
  const replyCheckReady = await repliesAreRead(now);
  const leads = rows.map((row): LeadRecord => {
    const receipts = (row.receipts as any[]).filter((x) => x.key !== opts.ignoreKey);
    const done: LeadFacts["done"] = {};
    let coolingUntil = 0;
    const touches: Date[] = [];
    for (const step of ALL_LEAD_STEPS) for (const x of receipts.filter((y) => y.key.startsWith(`lead_followup:${row.request_id}:${step.key}:`))) {
      const gaveUp = x.state === "refused" && (Number(x.attempts) >= MAX_ATTEMPTS || String(x.detail ?? "").startsWith("skipped:"));
      if (x.state !== "refused" || gaveUp) done[step.key] = true;
      else coolingUntil = Math.max(coolingUntil, +new Date(x.settled ?? x.at) + RETRY_MS * Number(x.attempts));
      if (x.state !== "refused" && step.key !== "text1") touches.push(new Date(x.at));
    }
    // Our own steps are counted from receipts, so a missing timeline entry can never loosen the limit.
    for (const e of row.automated as any[]) if (!e.step) touches.push(new Date(e.at));
    const text1 = receipts.find((x) => x.key.startsWith(`lead_followup:${row.request_id}:text1:`) && x.state !== "refused");
    const lastTouch = [...touches, ...(text1 ? [new Date(text1.at)] : []), ...(row.first_state === "accepted" && row.first_at ? [new Date(row.first_at)] : [])];
    const context = safeSubmittedIntakeContext(row.attribution_refs);
    const received = new Date(row.source_received_at);
    const lastReply = date(row.last_reply), lastAnswer = date(row.last_answer);
    const answers = [lastAnswer, date(row.last_task_done)].filter((d): d is Date => !!d).map(Number);
    const answeredAt = answers.length ? Math.max(...answers) : 0;
    const needs = [
      ...(row.source_type === "callback_form" ? [{ at: received, kind: "call_request" as const, channel: null as string | null }] : []),
      ...(row.inbound_events as any[]).map((e) => ({ at: new Date(e.at), kind: "reply" as const, channel: String(e.channel) as string | null })),
      ...receipts.filter((x) => x.channel === "reply").map((x) => ({ at: new Date(x.at), kind: "reply" as const, channel: "email" as string | null })),
    ].filter((n) => +n.at > answeredAt).sort((a, b) => +a.at - +b.at);
    const need = row.booked ? undefined : needs[0];
    return {
      requestId: row.request_id, position: { at: row.position_at, id: row.request_id }, contactId: Number(row.contact_id), submittedEmail: row.submitted_email?.trim().toLowerCase() || null,
      sourceType: row.source_type, phone: row.phone, ghlContactId: row.ghl_contact_id?.trim() || null, lastName: row.last_name, assignedTo: row.assigned_to,
      // An unknown zone stays unknown, so texts wait until it is daytime on both coasts.
      timeZone: row.timezone || (row.state ? getTimezoneFromState(row.state, row.city) : null),
      coolingUntil,
      waitingSince: need?.at ?? null, waitingKind: need?.kind ?? "reply", waitingChannel: need?.channel ?? null,
      facts: {
        receivedAt: received, firstEmailAccepted: row.first_state === "accepted",
        replied: !!lastReply, booked: row.booked, applied: row.applied, newerRequest: row.newer_request, staffReplied: !!lastAnswer,
        stoppedByStaff: receipts.some((x) => x.channel === "stop"), dealMovedOn: row.deal_moved_on, blocked: row.blocked, otherLaneActive: row.other_lane,
        canText: row.text_permission && !row.text_blocked,
        canEmail: !!row.submitted_email && row.submitted_email.trim().toLowerCase() === row.contact_email && !row.email_blocked,
        canTip: false, replyCheckReady, done,
        lastTouchAt: lastTouch.length ? new Date(Math.max(...lastTouch.map(Number))) : null,
        touchesLast7Days: touches.filter((t) => now.getTime() - t.getTime() < 7 * 864e5).length,
      },
      message: {
        sourceType: row.source_type, intent: context.intent ?? null, firstName: row.first_name, businessName: row.company_name ?? context.businessName ?? null,
        statementReceived: row.source_type === "statement_upload" && row.statement_received, senderFirstName: settings.senderFirstName,
        answers: leadAnswers(context, row.attribution_refs),
      },
    };
  });
  // Asked again for every message, so an unsubscribe, a statement or an application ends the tips at once.
  const { educationHold } = await import("./education-sequence");
  for (const lead of leads) {
    if (!tipsCover(settings, lead.facts.receivedAt) || now.getTime() - lead.facts.receivedAt.getTime() < 13 * 864e5 || !tipsFit(lead.message)) continue;
    lead.facts.canTip = lead.message.tipsFollow = await educationHold(lead.contactId).then((hold) => hold === null, () => false);
  }
  return leads;
}

/** Email follow-ups need proof that answers to the reply address are being read. Otherwise a reply would not stop them. */
async function repliesAreRead(now: Date): Promise<boolean> {
  try {
    const { READER_FRESH_MS } = await import("./website-email-lane-store");
    const { resolvePolicy } = await import("./sender-policy");
    const { readGmailSenderEvidence } = await import("./gmail-oauth");
    const { account, aliases } = await readGmailSenderEvidence();
    const replyTo = resolvePolicy("support").replyTo.toLowerCase();
    if (!account || (account !== replyTo && !aliases.includes(replyTo))) return false;
    const r = (await pool.query(`SELECT state,last_success_at,last_error,phase7_history_complete FROM gmail_mailbox_reader_state WHERE account_email=$1`, [account])).rows[0];
    return !!r && r.state === "active" && !r.last_error && r.phase7_history_complete && !!r.last_success_at
      && now.getTime() - new Date(r.last_success_at).getTime() <= READER_FRESH_MS;
  } catch { return false; }
}

// ── First email (sent by the receipt owner) ──────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A plain letter: no banner, no button. Only our own links are clickable. */
export function letterHtml(body: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#17243b;max-width:600px">${body.split(/\n\s*\n/)
    .map((p) => `<p>${esc(p).replace(/https:\/\/libertybancard\.com\/[a-z/-]*[a-z]/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>")}</p>`).join("")}</div>`;
}

/** The personal first email for a new lead, or null when the ordinary receipt should be used. */
export async function personalFirstEmail(i: {
  sourceCategory: string; sourceType: string; sourceClass: string; sourceReceivedAt: Date; firstName: string | null; businessName: string | null;
  attributionRefs: unknown; statementReceived: boolean; email: string; phone: string | null;
}): Promise<{ subject: string; html: string; text: string; version: string } | null> {
  const settings = await getLeadFollowupSettings();
  if (!settings.enabled || !settings.enabledAt || i.sourceClass !== "sales_request" || !isLeadFollowupSource(i.sourceCategory, i.sourceType)
    || i.sourceReceivedAt.getTime() < Date.parse(settings.enabledAt) || !coversLead(settings, i)) return null;
  const context = safeSubmittedIntakeContext(i.attributionRefs);
  const m = firstEmail({ sourceType: i.sourceType, intent: context.intent ?? null, firstName: i.firstName,
    businessName: i.businessName ?? context.businessName ?? null, statementReceived: i.statementReceived, senderFirstName: settings.senderFirstName, answers: leadAnswers(context, i.attributionRefs) });
  return { subject: m.subject, html: letterHtml(m.body), text: m.body, version: LEAD_FIRST_EMAIL_VERSION };
}

// ── Email lease ──────────────────────────────────────────────────────────────

export interface LeadFollowupEnvelope {
  to: string; subject: string; html: string; text?: string; category?: string; contactId?: number; commercialPurpose?: string;
  inboundRequestId?: string; intendedRecipientContactId?: number;
}
export const leadMessageHash = (m: { to: string; subject?: string; html?: string; text?: string }) =>
  createHash("sha256").update(JSON.stringify([m.to.trim().toLowerCase(), m.subject ?? "", m.html ?? "", m.text ?? ""])).digest("hex");

/**
 * Called by the pause authority and again just before sending. The caller's word counts for nothing: the exact message
 * must have an open receipt, and the rules must still say that this step is the next one to send right now.
 */
export async function verifyLeadFollowupEmail(message: LeadFollowupEnvelope, claim: { effectKey: string }, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const deny = (error: string) => ({ ok: false as const, error: `LEAD_FOLLOWUP_${error}` });
  if (!["production", "test"].includes(process.env.NODE_ENV ?? "")) return deny("NON_PRODUCTION");
  if (process.env.EMAIL_OVERRIDE_TO?.trim()) return deny("DELIVERY_OVERRIDE_ACTIVE");
  const row = (await pool.query(`SELECT owner_kind, owner_id, channel, state, request_fingerprint FROM followup_effect_receipts WHERE effect_key=$1`, [claim.effectKey])).rows[0];
  if (!row || row.state !== "started" || row.request_fingerprint !== leadMessageHash(message)) return deny("NOT_CLAIMED");
  const settings = await getLeadFollowupSettings();
  if (!settings.enabled) return deny("OFF");
  if (row.owner_kind === LEAD_FOLLOWUP_ALERT_KIND) {
    if (message.category !== "internal_ops" || message.contactId || message.inboundRequestId || message.commercialPurpose) return deny("PURPOSE_MISMATCH");
    // Staff alerts go only to an active staff account.
    const staff = await pool.query(`SELECT 1 FROM users WHERE lower(email)=$1 AND account_state='active' AND role IN ('admin','manager','agent')`, [message.to.toLowerCase()]);
    return staff.rows[0] ? { ok: true } : deny("RECIPIENT_NOT_STAFF");
  }
  if (row.owner_kind !== LEAD_FOLLOWUP_OWNER_KIND || row.channel !== "email") return deny("NOT_CLAIMED");
  if (message.category !== "support" || message.commercialPurpose !== "transactional_response" || !message.contactId
    || message.intendedRecipientContactId !== message.contactId || message.inboundRequestId !== row.owner_id) return deny("PURPOSE_MISMATCH");
  const [lead] = await readLeads(settings, { requestId: row.owner_id, now, ignoreKey: claim.effectKey });
  if (!lead || lead.contactId !== message.contactId || lead.submittedEmail !== message.to.trim().toLowerCase()) return deny("RECIPIENT_CHANGED");
  return stillNext(lead, claim.effectKey, now, settings) ? { ok: true } : deny("NO_LONGER_DUE");
}

function stillNext(lead: LeadRecord, effectKey: string, now: Date, settings: LeadFollowupSettings): boolean {
  const d = nextStep(lead.facts, now, settings, lead.timeZone);
  return d.kind === "send" && stepEffectKey(lead.requestId, d.step, d.channel) === effectKey;
}

// ── Pass ─────────────────────────────────────────────────────────────────────

type EmailSend = (p: LeadFollowupEnvelope & { leadFollowup: { effectKey: string }; senderName?: string; unsubscribeUrl?: string }) =>
  Promise<{ success: boolean; messageId?: string; error?: string; outcome?: string }>;
export interface LeadFollowupDeps {
  now: () => Date;
  sendEmail: EmailSend;
  sendText: typeof import("./lead-followup-sms").sendLeadText;
  readMeta: typeof fetch;
}
const defaults: LeadFollowupDeps = {
  now: () => new Date(),
  sendEmail: async (p) => (await import("./smtp-email")).sendSmtpEmail(p as never),
  sendText: async (...a) => (await import("./lead-followup-sms")).sendLeadText(...a),
  readMeta: (...a) => fetch(...a),
};

/** A definite "not sent" may be tried again with fresh wording; anything else keeps its original fingerprint. */
const rebind = (effectKey: string, fingerprint: string) =>
  pool.query(`UPDATE followup_effect_receipts SET request_fingerprint=$2 WHERE effect_key=$1 AND state='refused'`, [effectKey, fingerprint]);

async function deliver(effectKey: string, ownerKind: string, ownerId: string, envelope: LeadFollowupEnvelope, extra: { senderName?: string; unsubscribeUrl?: string }, deps: LeadFollowupDeps) {
  const requestFingerprint = leadMessageHash(envelope);
  await rebind(effectKey, requestFingerprint);
  let messageId: string | undefined;
  const outcome = await runFollowupEffect({ effectKey, ownerKind, ownerId, channel: "email", requestFingerprint }, async (): Promise<EffectSendResult> => {
    let r: Awaited<ReturnType<EmailSend>>;
    try { r = await deps.sendEmail({ ...envelope, ...extra, leadFollowup: { effectKey } }); }
    catch { return { success: false, error: "GHL_AMBIGUOUS_DISPATCH: email send threw" }; }
    if (r.success) { messageId = r.messageId; return { success: true, detail: r.messageId }; }
    return { success: false, error: r.outcome === "uncertain" ? "GHL_AMBIGUOUS_DISPATCH: email outcome unknown" : (r.error ?? "email_refused") };
  });
  return { ...outcome, messageId };
}

/**
 * Every follow-up after the first answer shares one limit with campaigns and sequences: one a day, three in seven days.
 * Over the limit it waits for a later pass. An uncertain send keeps its place, so it still counts.
 */
async function sendStep(lead: LeadRecord, d: Extract<LeadDecision, { kind: "send" }>, settings: LeadFollowupSettings, deps: LeadFollowupDeps) {
  if (d.step === "text1") return (await dispatchStep(lead, d, settings, deps)).state;
  const key = stepEffectKey(lead.requestId, d.step, d.channel);
  const touch = await reserveMarketingTouch({ contactId: lead.contactId, channel: d.channel, key, now: deps.now(),
    to: (d.channel === "email" ? lead.submittedEmail : lead.phone) ?? "", subject: stepMessage(d.step, d.channel, lead.message).subject });
  if (!touch.allowed) return "deferred";
  try {
    const { state, messageId } = await dispatchStep(lead, d, settings, deps);
    if (state === "accepted") await settleMarketingTouch(key, "sent", { providerMessageId: messageId });
    else if (state === "refused") await settleMarketingTouch(key, "not_sent");
    return state;
  } catch (error) {
    // Failing before the message was handed over leaves no open receipt, so the place in the limit is given back.
    const open = await pool.query(`SELECT 1 FROM followup_effect_receipts WHERE effect_key=$1 AND state<>'refused'`, [key]);
    if (!open.rowCount) await settleMarketingTouch(key, "not_sent");
    throw error;
  }
}

async function dispatchStep(lead: LeadRecord, d: Extract<LeadDecision, { kind: "send" }>, settings: LeadFollowupSettings, deps: LeadFollowupDeps) {
  const m = stepMessage(d.step, d.channel, lead.message);
  const effectKey = stepEffectKey(lead.requestId, d.step, d.channel);
  let state: string, messageId: string | undefined;
  if (d.channel === "email") {
    const { renderEmailPartsForPurpose } = await import("./can-spam-footer");
    // Every follow-up carries the postal address and an unsubscribe link. Without them it is not sent.
    const parts = await renderEmailPartsForPurpose({ html: letterHtml(m.body), text: m.body, purpose: "marketing_outreach", contactId: lead.contactId });
    const text = parts.text.replace(/^\[\/?CAN-SPAM-FOOTER\]\r?\n?/gm, "").trimEnd();
    const out = await deliver(effectKey, LEAD_FOLLOWUP_OWNER_KIND, lead.requestId, {
      to: lead.submittedEmail!, subject: m.subject!, html: parts.html, text, category: "support", contactId: lead.contactId,
      commercialPurpose: "transactional_response", inboundRequestId: lead.requestId, intendedRecipientContactId: lead.contactId,
    }, { senderName: `${settings.senderFirstName} at Liberty Bancard`, unsubscribeUrl: parts.complianceConfig?.unsubscribeUrl ?? undefined }, deps);
    state = out.replay ? "replay" : out.state; messageId = out.messageId;
  } else {
    const requestFingerprint = leadMessageHash({ to: lead.phone ?? "", text: m.body });
    await rebind(effectKey, requestFingerprint);
    const out = await runFollowupEffect({ effectKey, ownerKind: LEAD_FOLLOWUP_OWNER_KIND, ownerId: lead.requestId, channel: "sms", requestFingerprint },
      () => deps.sendText({ lead, body: m.body, stillDue: async () => {
        const [fresh] = await readLeads(await getLeadFollowupSettings(), { requestId: lead.requestId, now: deps.now(), ignoreKey: effectKey });
        const current = await getLeadFollowupSettings();
        return !!fresh && fresh.contactId === lead.contactId && fresh.phone === lead.phone && current.enabled && stillNext(fresh, effectKey, deps.now(), current);
      } }));
    state = out.replay ? "replay" : out.state; messageId = out.state === "accepted" ? out.detail : undefined;
  }
  if (state === "accepted") await noteSent(lead.contactId, d.step, d.channel, m, messageId, lead.requestId);
  return { state, messageId };
}

/** Puts the message on the contact's timeline. */
export async function noteSent(contactId: number, step: LeadStepKey | "email1", channel: LeadChannel, m: LeadMessage, messageId: string | undefined, requestId: string) {
  const { recordOutboundSend } = await import("./communication-events");
  await recordOutboundSend({ contactId, channel, provider: channel === "sms" ? "ghl" : "smtp", subject: m.subject ?? null, body: m.body,
    ...(channel === "sms" ? { ghlMessageId: messageId } : { externalMessageId: messageId }), metadata: { leadFollowupStep: step, inboundRequestId: requestId } });
}

async function skipStep(lead: LeadRecord, d: Extract<LeadDecision, { kind: "skip" }>) {
  await pool.query(`INSERT INTO followup_effect_receipts (effect_key, owner_kind, owner_id, channel, state, detail, settled_at)
    VALUES ($1,$2,$3,'none','refused',$4,now()) ON CONFLICT (effect_key) DO NOTHING`,
    [stepEffectKey(lead.requestId, d.step, "none"), LEAD_FOLLOWUP_OWNER_KIND, lead.requestId, `skipped:${d.reason}`]);
}

async function activeStaffEmail(where: { id?: string | null; email?: string | null }): Promise<string | null> {
  if (!where.id && !where.email) return null;
  return (await pool.query(`SELECT email FROM users WHERE account_state='active' AND role IN ('admin','manager','agent')
    AND (id=$1 OR lower(email)=lower($2)) LIMIT 1`, [where.id ?? null, where.email ?? null])).rows[0]?.email ?? null;
}

async function raiseAlerts(lead: LeadRecord, now: Date, settings: LeadFollowupSettings, deps: LeadFollowupDeps): Promise<number> {
  const since = lead.waitingSince;
  if (!since || lead.facts.blocked || lead.facts.newerRequest || lead.facts.stoppedByStaff && lead.waitingKind === "call_request" || now.getTime() - since.getTime() > ALERT_MAX_AGE_MS) return 0;
  let sent = 0;
  for (const to of alertsDue({ needAt: since, answered: false, now, settings })) {
    // A new form, call or text already emails the owner through the existing staff alerts.
    if (to === "owner" && (lead.waitingKind === "call_request" || lead.waitingChannel === "sms" || lead.waitingChannel === "call" || lead.waitingChannel === "voicemail")) continue;
    const ownerEmail = await activeStaffEmail({ email: lead.assignedTo }) ?? await resolveDefaultOwnerEmail() ?? REVIEW_FALLBACK_OWNER_EMAIL;
    // With no usable backup, the second message is a reminder to the owner.
    const backupEmail = await activeStaffEmail({ id: settings.backupUserId });
    const email = to === "backup" && backupEmail ? backupEmail : ownerEmail;
    const effectKey = `lead_followup_alert:${lead.requestId}:${since.getTime()}:${to}`;
    const prior = (await pool.query(`SELECT state, attempt_count, settled_at FROM followup_effect_receipts WHERE effect_key=$1`, [effectKey])).rows[0];
    if (prior && (prior.state !== "refused" || prior.attempt_count >= MAX_ATTEMPTS || now.getTime() - +new Date(prior.settled_at) < 60_000 * prior.attempt_count)) continue;
    const m = alertMessage({ to, kind: lead.waitingKind, name: [lead.message.firstName, lead.lastName].filter(Boolean).join(" "), businessName: lead.message.businessName,
      minutes: settings.responseMinutes, hasBackup: !!backupEmail && backupEmail.toLowerCase() !== ownerEmail.toLowerCase(), link: `${APP_URL}/dashboard/contacts/${lead.contactId}` });
    const out = await deliver(effectKey, LEAD_FOLLOWUP_ALERT_KIND, lead.requestId, { to: email, subject: m.subject, html: letterHtml(m.body), text: m.body, category: "internal_ops" }, {}, deps);
    if (out.state === "accepted" && !out.replay) sent++;
  }
  return sent;
}

export async function runLeadFollowupPass(overrides: Partial<LeadFollowupDeps> = {}): Promise<{ state: "off" | "held" | "ran"; sent: number; skipped: number; alerts: number; errors: number; unreadTextAnswers: number }> {
  const deps = { ...defaults, ...overrides };
  const tally = { sent: 0, skipped: 0, alerts: 0, errors: 0, unreadTextAnswers: 0 };
  if (crmChangesBlocked()) return { state: "held", ...tally };
  const settings = await getLeadFollowupSettings();
  if (!settings.enabled) return { state: "off", ...tally };
  // A crash mid-send leaves "started". Nobody can say whether it went out, so it is settled as unknown and never repeated.
  await pool.query(`UPDATE followup_effect_receipts SET state='unknown', detail='attempt_interrupted', settled_at=now()
    WHERE owner_kind IN ($1,$2) AND state='started' AND created_at<now()-interval '10 minutes'`, [LEAD_FOLLOWUP_OWNER_KIND, LEAD_FOLLOWUP_ALERT_KIND]);
  const now = deps.now();
  // Saved before the leads are read, so a fresh yes counts in this pass.
  let waitingOnMeta = new Set<string>();
  if (settings.textsEnabled) {
    try {
      const meta = await readMetaTextPermissions(now, deps.readMeta);
      waitingOnMeta = meta.waiting; tally.unreadTextAnswers = meta.overdue;
    } catch { tally.errors++; }
  }
  for await (const page of leadPages(settings, { now, days: ALERT_DAYS })) for (const lead of page) {
    try { tally.alerts += await raiseAlerts(lead, now, settings, deps); } catch { tally.errors++; }
    try {
      if (lead.coolingUntil > now.getTime()) continue;
      const d = nextStep(lead.facts, now, settings, lead.timeZone);
      if (d.kind !== "stop" && d.step === "text1" && !lead.facts.canText && waitingOnMeta.has(lead.requestId)) continue;
      if (d.kind === "skip") { await skipStep(lead, d); tally.skipped++; }
      if (d.kind === "send" && (await sendStep(lead, d, settings, deps)) === "accepted") tally.sent++;
    } catch { tally.errors++; }
  }
  return { state: "ran", ...tally };
}

// ── Mailbox evidence ─────────────────────────────────────────────────────────

/**
 * What the connected mailbox saw. An answer from the lead ends the series, a message a colleague sent them counts as
 * answered, and a bounce ends the series. Addresses only; no message text is kept here. Replays change nothing.
 */
export async function noteLeadMail(i: { messageId: string; rfcId: string | null; at: Date | null; to: string[]; classification: MailboxClassification }): Promise<void> {
  const { classification: c } = i;
  if (!i.at || c.kind === "auto_reply") return;
  const settings = await getLeadFollowupSettings();
  if (!settings.enabled) return;
  const [channel, seen] = c.fromSentFolder ? ["staff_reply", i.to] : c.kind === "bounce" ? ["stop", c.failedRecipients] : ["reply", c.fromAddress ? [c.fromAddress] : []];
  const addresses = settings.testOnly ? seen.filter((a) => a.trim().toLowerCase() === settings.testEmail) : seen;
  if (!addresses.length) return;
  await pool.query(`INSERT INTO followup_effect_receipts (effect_key, owner_kind, owner_id, channel, state, detail, created_at, settled_at)
    SELECT 'lead_followup:'||r.id||':mail:'||$1, $2, r.id::text, $3, 'accepted', $4, $5, now() FROM inbound_requests r
    WHERE r.submitted_email=ANY($6::text[]) AND r.source_class='sales_request' AND (r.source_category||'|'||r.source_type)=ANY($7::text[])
      AND r.source_received_at<$5 AND r.source_received_at>$5::timestamptz-make_interval(days=>${ALERT_DAYS})
      -- Some mail servers keep a copy of what this program sent. That copy is not a colleague answering.
      AND ($3<>'staff_reply' OR (
        NOT EXISTS (SELECT 1 FROM inbound_acknowledgements a WHERE a.request_id=r.id
          AND (a.transport_message_id=$8 OR abs(extract(epoch FROM a.attempted_at-$5))<120))
        AND NOT EXISTS (SELECT 1 FROM followup_effect_receipts f WHERE f.owner_kind=$2 AND f.owner_id=r.id::text AND f.channel='email'
          AND (f.detail=$8 OR abs(extract(epoch FROM f.created_at-$5))<120))
        AND NOT EXISTS (SELECT 1 FROM communication_events e WHERE e.contact_id=r.contact_id AND e.sent_by='automation' AND e.external_message_id=$8)))
    ON CONFLICT (effect_key) DO NOTHING`,
    [createHash("sha256").update(i.messageId).digest("hex").slice(0, 32), LEAD_FOLLOWUP_OWNER_KIND, channel, c.kind === "bounce" ? "bounced" : "mailbox", i.at,
      addresses.map((a) => a.toLowerCase()), [...LEAD_FOLLOWUP_SOURCES], i.rfcId]);
}
export const mailRecipients = (headers: Array<{ name?: string | null; value?: string | null }> | undefined) =>
  (headers ?? []).filter((h) => (h.name ?? "").toLowerCase() === "to").flatMap((h) => extractAddresses(h.value ?? null));

// ── Staff controls and status ────────────────────────────────────────────────

export async function markLead(requestId: string, mark: "stop" | "answered", actor: string): Promise<boolean> {
  const r = await pool.query(`INSERT INTO followup_effect_receipts (effect_key, owner_kind, owner_id, channel, state, detail, settled_at)
    SELECT 'lead_followup:'||r.id||':'||$2||':'||floor(extract(epoch from clock_timestamp())*1000)::bigint, $3, r.id::text, $2, 'accepted', $4, now()
    FROM inbound_requests r WHERE r.id=$1::uuid AND r.source_class='sales_request' RETURNING effect_key`, [requestId, mark, LEAD_FOLLOWUP_OWNER_KIND, `staff:${actor}`.slice(0, 200)]);
  if (r.rowCount) await storage.createAuditLog({ action: mark === "stop" ? "lead_followup_stopped" : "lead_followup_marked_answered", entityType: "inbound_request", entityId: 0, details: { actor, requestId } } as never);
  return !!r.rowCount;
}

export async function readLeadFollowupStatus(now = new Date()) {
  const settings = await getLeadFollowupSettings();
  const { describeLeadTexting } = await import("./lead-followup-sms");
  const { getAckCapability } = await import("./inbound-acknowledgement");
  const ack = await getAckCapability();
  const backupEmail = await activeStaffEmail({ id: settings.backupUserId });
  const leads: LeadRecord[] = [];
  if (settings.enabled) for await (const page of leadPages(settings, { now })) leads.push(...page);
  return {
    settings, backupEmail,
    ready: {
      firstEmail: ack.enabled && ack.sourceClasses.includes("sales_request"),
      repliesRead: await repliesAreRead(now),
      texting: await describeLeadTexting(),
      postalAddress: !!String((await storage.getSystemSetting("compliance_mailing_address")) ?? "").trim(),
      backup: !!backupEmail,
    },
    lastRun: (await storage.getSystemSetting(HEARTBEAT_KEY)) ?? null,
    // Staff tests, closed requests and do-not-contact leads stay out of the list.
    leads: leads.filter((l) => !l.facts.blocked).map((l) => ({ requestId: l.requestId, contactId: l.contactId, name: [l.message.firstName, l.lastName].filter(Boolean).join(" ") || "No name", businessName: l.message.businessName,
      receivedAt: l.facts.receivedAt.toISOString(), waitingSince: l.waitingSince?.toISOString() ?? null, sent: Object.keys(l.facts.done).length,
      next: nextStep(l.facts, now, settings, l.timeZone) })).reverse(),
  };
}

// ── Worker ───────────────────────────────────────────────────────────────────

let started = false, running = false;
export function startLeadFollowupWorker(): void {
  if (started || process.env.NODE_ENV !== "production") return;
  started = true;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await runLeadFollowupPass();
      if (result.state === "ran") await storage.setSystemSetting(HEARTBEAT_KEY, { at: new Date().toISOString(), ...result });
    } catch (err) {
      process.stderr.write(`[LeadFollowup] pass failed (${err instanceof Error ? err.name : "error"})\n`);
    } finally { running = false; }
  };
  setInterval(() => void tick(), 60_000).unref();
  setTimeout(() => void tick(), 15_000).unref();
}
