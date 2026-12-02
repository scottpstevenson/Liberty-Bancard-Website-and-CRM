/**
 * Incoming Google Voice calls -> CRM follow-up tasks.
 *
 * Google Voice has no call webhook or public API. The only supported, account-owned signal is the notification email
 * Google sends for a missed call or a voicemail ("voice-noreply@google.com"). This module reads those notifications from
 * the already-connected Gmail mailbox (read-only), turns each distinct call into ONE follow-up task assigned to Scott, and
 * remembers every message so repeated delivery and repeated polling never create a second task.
 *
 * What it can and cannot see:
 *  - missed calls and voicemails: reported by Google Voice email, captured here.
 *  - answered calls: Google Voice sends no email for them, so they are NOT captured from this source. The ingest accepts an
 *    "answered" state so another reporting source can use it, but nothing here pretends the email source reports it.
 *  - the separate GoHighLevel number (786-375-9726) is a different system. Its calls arrive through ghl-call-followups.ts,
 *    which reuses the one-task-per-call ingest below under provider "ghl"; the two sources never share a call key.
 *
 * The capture is only ever reported "verified" after a real notification has been parsed and recorded. Until the Gmail
 * mailbox that receives Voice notifications is connected, the status names the exact step still required.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { storage } from "../storage";
import { auditChange } from "./audit-change";
import { commandWorkItems, WorkCommandError } from "./work-item-command";
import { REVIEW_FALLBACK_OWNER_EMAIL } from "./inbound-review-policy";
import { callFollowUpDueAt } from "../../shared/voice-call-task";
import { getGmailReaderClient, readGmailSenderEvidence } from "./gmail-oauth";

export const GOOGLE_VOICE_NUMBER_DIGITS = "9542668214";
export const GOOGLE_VOICE_NUMBER_DISPLAY = "954-266-8214";
export const GOOGLE_VOICE_SENDER = "voice-noreply@google.com";
export const GOOGLE_VOICE_STATUS_KEY = "google_voice_capture_status";
const POLL_QUERY = `from:${GOOGLE_VOICE_SENDER} newer_than:2d`;
const POLL_MAX_MESSAGES = 25;
const MERGE_WINDOW_MS = 10 * 60_000;

export type VoiceCallState = "missed" | "voicemail" | "answered" | "unknown";

export type VoiceProvider = "google_voice" | "ghl";

export interface VoiceCallEvent {
  /** Defaults to google_voice. The ingest, de-duplication and merge rules are identical for both providers. */
  provider?: VoiceProvider;
  /** Digits of the number that was called; defaults to the Google Voice line. */
  calledNumber?: string;
  contactId?: number | null;
  durationSeconds?: number | null;
  providerStatus?: string | null;
  providerMessageId: string;
  occurredAt: Date;
  state: VoiceCallState;
  callerNumber: string | null;
  callerName: string | null;
}

const digitsOf = (value: string) => value.replace(/\D/g, "");
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;

export function formatUsPhone(digits: string): string {
  const d = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : digits;
}

/**
 * Tolerant parser for a Google Voice notification (subject, first part of the body and the sending mailbox). Returns null
 * for anything that is not a call notification (text messages, account notices, other senders).
 */
export function parseVoiceNotification(input: { from: string; subject: string; snippet?: string | null; providerMessageId: string; internalDateMs: number | null }): VoiceCallEvent | null {
  if (!input.from.toLowerCase().includes(GOOGLE_VOICE_SENDER)) return null;
  const subject = input.subject.replace(/\s+/g, " ").trim();
  const state: VoiceCallState | null = /^missed call\b/i.test(subject) ? "missed"
    : /^(new )?voicemail\b/i.test(subject) ? "voicemail"
    : /^answered call\b/i.test(subject) ? "answered" : null;
  if (!state) return null;
  if (!input.internalDateMs || !Number.isFinite(input.internalDateMs)) return null;
  // A notification for a different Google Voice number in the same mailbox is not this line.
  const body = input.snippet ?? "";
  const named = /google voice number[:\s]+(\+?[\d()\s.-]{10,17})/i.exec(body);
  if (named && digitsOf(named[1]).slice(-10) !== GOOGLE_VOICE_NUMBER_DIGITS) return null;
  const fromPart = /\bfrom\s+(.+?)(?:\s+at\s+\d{1,2}:\d{2}\s*(?:AM|PM)?)?\s*$/i.exec(subject)?.[1]?.trim() ?? "";
  const phone = PHONE.exec(fromPart) ?? PHONE.exec(body);
  const callerDigits = phone ? digitsOf(phone[0]) : "";
  const callerNumber = callerDigits.length >= 10 ? callerDigits.slice(-10) : null;
  const nameOnly = fromPart.replace(PHONE, " ").replace(/[()\-–—:,]+/g, " ").replace(/\s+/g, " ").trim();
  const callerName = nameOnly && !/^unknown/i.test(nameOnly) ? nameOnly.slice(0, 120) : null;
  return { providerMessageId: input.providerMessageId, occurredAt: new Date(input.internalDateMs), state, callerNumber, callerName };
}

const STATE_LABEL: Record<VoiceCallState, string> = { missed: "Missed call", voicemail: "Voicemail left", answered: "Answered call", unknown: "Call (state not reported)" };
const STATE_RANK: Record<VoiceCallState, number> = { unknown: 0, answered: 1, missed: 2, voicemail: 3 };

const eastern = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(d) + " ET";

export const GHL_PUBLIC_NUMBER_DIGITS = "7863759726";
export const GHL_PUBLIC_NUMBER_DISPLAY = "786-375-9726";

function sourceLine(ev: VoiceCallEvent): string {
  if ((ev.provider ?? "google_voice") === "ghl") {
    const called = ev.calledNumber && ev.calledNumber !== GHL_PUBLIC_NUMBER_DIGITS ? formatUsPhone(ev.calledNumber) : GHL_PUBLIC_NUMBER_DISPLAY;
    return `Source: GHL line ${called} (the number on the website, reported by GoHighLevel)`;
  }
  return `Source: Google Voice ${GOOGLE_VOICE_NUMBER_DISPLAY} (mailbox notification)`;
}

function taskCopy(ev: VoiceCallEvent, callKey: string) {
  const who = ev.callerNumber ? formatUsPhone(ev.callerNumber) : ev.callerName ?? "unknown caller";
  const duration = typeof ev.durationSeconds === "number" && ev.durationSeconds >= 0 ? `Length: ${ev.durationSeconds} seconds` : null;
  return {
    title: `Return call — ${who} (${ev.state === "unknown" ? "call" : ev.state})`,
    description: [
      `Call time: ${eastern(ev.occurredAt)}`,
      sourceLine(ev),
      `Caller: ${ev.callerNumber ? formatUsPhone(ev.callerNumber) : "number not shown"}${ev.callerName ? ` — ${ev.callerName}` : ""}`,
      `State: ${STATE_LABEL[ev.state]}`,
      ...(duration ? [duration] : []),
      `Reference: voice:${callKey.slice(0, 12)}`,
    ].join("\n"),
  };
}

export type VoiceIngestOutcome =
  | { outcome: "created"; taskId: number; callKey: string }
  | { outcome: "duplicate_message" }
  | { outcome: "merged"; callKey: string; upgraded: boolean }
  | { outcome: "owner_unavailable" };

async function loadScott(): Promise<string | null> {
  const { rows } = await pool.query(`SELECT email FROM users WHERE lower(email)=$1 AND account_state='active' AND role IN ('admin','manager')`, [REVIEW_FALLBACK_OWNER_EMAIL]);
  return rows.length === 1 ? String(rows[0].email) : null;
}

/** Records one call notification. Idempotent on the provider message, and merges notifications for the same caller within ten minutes into one task. */
export async function ingestVoiceCall(ev: VoiceCallEvent): Promise<VoiceIngestOutcome> {
  const owner = await loadScott();
  if (!owner) return { outcome: "owner_unavailable" };
  const provider: VoiceProvider = ev.provider ?? "google_voice";
  const calledNumber = ev.calledNumber ?? (provider === "ghl" ? GHL_PUBLIC_NUMBER_DIGITS : GOOGLE_VOICE_NUMBER_DIGITS);
  const callerKey = ev.callerNumber ? `n:${ev.callerNumber}` : ev.callerName ? `m:${ev.callerName.toLowerCase()}` : `x:${ev.providerMessageId}`;
  let merged: { callKey: string; taskId: number | null; upgraded: boolean; state: VoiceCallState } | null = null;
  const result = await db.transaction(async (tx): Promise<VoiceIngestOutcome> => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`voice-call:${provider}:${callerKey}`}))`);
    const seen = (await tx.execute(sql`SELECT 1 FROM voice_call_events WHERE provider=${provider} AND provider_message_id=${ev.providerMessageId}`)) as any;
    if ((seen.rows ?? seen).length) return { outcome: "duplicate_message" };
    const near = (await tx.execute(sql`
      SELECT id, call_key, call_state, task_id, caller_name FROM voice_call_events
      WHERE provider=${provider} AND abs(extract(epoch FROM (occurred_at - ${ev.occurredAt.toISOString()}::timestamptz))) <= ${MERGE_WINDOW_MS / 1000}
        AND ((${ev.callerNumber}::text IS NOT NULL AND caller_number = ${ev.callerNumber})
          OR (${ev.callerNumber}::text IS NULL AND caller_number IS NULL AND caller_name IS NOT DISTINCT FROM ${ev.callerName}))
      ORDER BY occurred_at LIMIT 1 FOR UPDATE`)) as any;
    const prior = (near.rows ?? near)[0];
    if (prior) {
      const upgraded = STATE_RANK[ev.state] > STATE_RANK[prior.call_state as VoiceCallState];
      if (upgraded) await tx.execute(sql`UPDATE voice_call_events SET call_state=${ev.state} WHERE id=${prior.id}`);
      // The second notification for this call is remembered by its own message id only when the call key is free; a merged
      // message is simply re-read as a no-op on later polls, so nothing is created twice.
      merged = { callKey: prior.call_key, taskId: prior.task_id ?? null, upgraded, state: upgraded ? ev.state : prior.call_state };
      return { outcome: "merged", callKey: prior.call_key, upgraded };
    }
    // A GHL call is identified by the provider's own message id; a Google Voice call by caller and time (its messages are emails).
    const callKey = createHash("sha256").update(provider === "ghl" ? `ghl|${ev.providerMessageId}` : `google_voice|${GOOGLE_VOICE_NUMBER_DIGITS}|${callerKey}|${ev.occurredAt.getTime()}`).digest("hex");
    const copy = taskCopy(ev, callKey);
    const task = await storage.createAuthorityTask({
      title: copy.title, description: copy.description, assignedTo: owner,
      dueDate: callFollowUpDueAt(ev.occurredAt), status: "pending", priority: "high",
      source: provider === "ghl" ? "ghl_call" : "google_voice", automationKey: `voice:${callKey}`,
      ...(ev.contactId ? { contactId: ev.contactId } : {}),
    }, { producer: provider === "ghl" ? "ghl_call" : "google_voice", commandKey: `voice:${callKey}:task`, issueKey: `voice:${callKey}`, context: { callState: ev.state } }, tx);
    await tx.execute(sql`INSERT INTO voice_call_events(provider, provider_message_id, call_key, called_number, caller_number, caller_name, call_state, occurred_at, task_id, contact_id, provider_status, duration_seconds)
      VALUES (${provider}, ${ev.providerMessageId}, ${callKey}, ${calledNumber}, ${ev.callerNumber}, ${ev.callerName}, ${ev.state}, ${ev.occurredAt.toISOString()}, ${task.id}, ${ev.contactId ?? null}, ${ev.providerStatus ?? null}, ${ev.durationSeconds ?? null})`);
    return { outcome: "created", taskId: task.id, callKey };
  });
  const m = merged as { callKey: string; taskId: number | null; upgraded: boolean; state: VoiceCallState } | null;
  if (m?.upgraded && m.taskId) {
    // A voicemail that follows a missed-call notice updates the one task; it never opens a second.
    const { rows } = await pool.query(`SELECT authority_fence FROM tasks WHERE id=$1 AND deleted_at IS NULL AND authority_state IN ('open','in_progress')`, [m.taskId]);
    if (rows[0]) {
      const copy = taskCopy({ ...ev, state: m.state }, m.callKey);
      try {
        await commandWorkItems({ kind: "task", items: [{ id: m.taskId, expectedFence: Number(rows[0].authority_fence) }], commandId: `voice-state:${m.callKey}:${m.state}`, producer: provider === "ghl" ? "ghl_call" : "google_voice", recordClass: "all", updates: { title: copy.title, description: copy.description } });
      } catch (err) { if (!(err instanceof WorkCommandError)) throw err; }
    }
  }
  return result;
}

interface VoiceGmail {
  users: { messages: {
    list(args: Record<string, unknown>): Promise<{ data: { messages?: Array<{ id?: string | null }> } }>;
    get(args: Record<string, unknown>): Promise<{ data: { id?: string | null; internalDate?: string | null; snippet?: string | null; payload?: { headers?: Array<{ name?: string | null; value?: string | null }> } } }>;
  } };
}

export interface VoicePollTally {
  state: "ok" | "not_connected" | "error";
  code?: string;
  listed: number; created: number; merged: number; duplicates: number; ignored: number; unauthenticated: number; ownerUnavailable: number;
}

const emptyTally = (state: VoicePollTally["state"], code?: string): VoicePollTally =>
  ({ state, code, listed: 0, created: 0, merged: 0, duplicates: 0, ignored: 0, unauthenticated: 0, ownerUnavailable: 0 });

const header = (headers: Array<{ name?: string | null; value?: string | null }> | undefined, name: string) =>
  headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";

/** One bounded, read-only pass over recent Voice notification emails. Starts nothing, sends nothing, writes only tasks and receipts. */
export async function pollGoogleVoiceNotifications(deps: { getClient?: () => Promise<{ ok: true; gmail: unknown; account: string } | { ok: false; code: string }>; now?: () => Date } = {}): Promise<VoicePollTally> {
  const now = (deps.now ?? (() => new Date()))();
  const client = await (deps.getClient ?? (getGmailReaderClient as NonNullable<typeof deps.getClient>))();
  if (!client.ok) {
    const t = emptyTally("not_connected", client.code);
    await recordPoll(t, now, null);
    return t;
  }
  const tally = emptyTally("ok");
  try {
    const gmail = client.gmail as VoiceGmail;
    const listed = await gmail.users.messages.list({ userId: "me", q: POLL_QUERY, maxResults: POLL_MAX_MESSAGES });
    const ids = (listed.data.messages ?? []).map((m) => m.id).filter((id): id is string => !!id);
    tally.listed = ids.length;
    const known = ids.length ? new Set<string>((await pool.query(`SELECT provider_message_id FROM voice_call_events WHERE provider='google_voice' AND provider_message_id = ANY($1::text[])`, [ids])).rows.map((r) => r.provider_message_id)) : new Set<string>();
    for (const id of ids) {
      if (known.has(id)) { tally.duplicates++; continue; }
      const msg = await gmail.users.messages.get({ userId: "me", id, format: "metadata", metadataHeaders: ["From", "Subject", "Authentication-Results"] });
      const headers = msg.data.payload?.headers;
      const auth = header(headers, "Authentication-Results");
      // Only an explicit authentication failure is refused; Gmail adds this header on receipt, so absence is not a failure.
      if (auth && !/dkim=pass/i.test(auth)) { tally.unauthenticated++; continue; }
      const parsed = parseVoiceNotification({ from: header(headers, "From"), subject: header(headers, "Subject"), snippet: msg.data.snippet, providerMessageId: id, internalDateMs: msg.data.internalDate ? Number(msg.data.internalDate) : null });
      if (!parsed) { tally.ignored++; continue; }
      const outcome = await ingestVoiceCall(parsed);
      if (outcome.outcome === "created") tally.created++;
      else if (outcome.outcome === "merged") tally.merged++;
      else if (outcome.outcome === "duplicate_message") tally.duplicates++;
      else tally.ownerUnavailable++;
    }
  } catch (err) {
    const t: VoicePollTally = { ...tally, state: "error", code: err instanceof Error ? err.name : "NonError" };
    await recordPoll(t, now, client.account);
    return t;
  }
  await recordPoll(tally, now, client.account);
  return tally;
}

async function recordPoll(t: VoicePollTally, at: Date, account: string | null): Promise<void> {
  const prior = ((await storage.getSystemSetting(GOOGLE_VOICE_STATUS_KEY)) ?? {}) as Record<string, any>;
  await storage.setSystemSetting(GOOGLE_VOICE_STATUS_KEY, {
    ...prior,
    lastPollAt: at.toISOString(), lastPollState: t.state, lastPollCode: t.code ?? null,
    account: account ?? prior.account ?? null,
    ignoredUnauthenticated: Number(prior.ignoredUnauthenticated ?? 0) + t.unauthenticated,
    lastPollTally: { listed: t.listed, created: t.created, merged: t.merged, duplicates: t.duplicates, ignored: t.ignored, ownerUnavailable: t.ownerUnavailable },
  });
}

export type VoiceCaptureState = "not_connected" | "connected_unverified" | "verified" | "poll_failing";

export interface VoiceCaptureStatus {
  number: string;
  provider: "google_voice";
  state: VoiceCaptureState;
  working: boolean;
  summary: string;
  setupSteps: string[];
  captures: { missedCalls: true; voicemails: true; answeredCalls: false };
  answeredCallNote: string;
  separateNumberNote: string;
  mailbox: string | null;
  lastPollAt: string | null;
  lastCallAt: string | null;
  callsRecorded: number;
  ignoredUnauthenticated: number;
}

const POLL_FRESH_MS = 15 * 60_000;

const mask = (email: string | null) => (email ? email.replace(/^(.).*(@.*)$/, "$1***$2") : null);

export async function getGoogleVoiceCaptureStatus(now: Date = new Date()): Promise<VoiceCaptureStatus> {
  const [stored, evidence, counts] = await Promise.all([
    storage.getSystemSetting(GOOGLE_VOICE_STATUS_KEY) as Promise<Record<string, any> | null>,
    readGmailSenderEvidence().catch(() => ({ account: null as string | null, aliases: [] as string[] })),
    pool.query(`SELECT count(*)::int AS n, max(occurred_at) AS last FROM voice_call_events WHERE provider='google_voice'`),
  ]);
  const callsRecorded = Number(counts.rows[0]?.n ?? 0);
  const lastCallAt: string | null = counts.rows[0]?.last ? new Date(counts.rows[0].last).toISOString() : null;
  const lastPollAt: string | null = stored?.lastPollAt ?? null;
  const pollFresh = lastPollAt ? now.getTime() - new Date(lastPollAt).getTime() <= POLL_FRESH_MS : false;
  const connectStep = "Connect the Gmail mailbox that receives Google Voice notification emails (Dashboard → Integrations → Gmail → Connect), signing in as the Google account that owns the Voice number.";
  const notifyStep = `In Google Voice settings for ${GOOGLE_VOICE_NUMBER_DISPLAY}, turn on email notifications for missed calls and voicemail and send them to that mailbox.`;
  let state: VoiceCaptureState;
  let summary: string;
  let setupSteps: string[] = [];
  if (!evidence.account || stored?.lastPollState === "not_connected") {
    state = "not_connected";
    summary = `Calls to ${GOOGLE_VOICE_NUMBER_DISPLAY} are not being captured: no Gmail mailbox is connected to read Google Voice notifications.`;
    setupSteps = [connectStep, notifyStep, "Place a test call from a staff phone, let it ring out, and confirm a follow-up task appears."];
  } else if (callsRecorded === 0) {
    state = stored?.lastPollState === "error" ? "poll_failing" : "connected_unverified";
    summary = state === "poll_failing"
      ? "The connected mailbox could not be read on the last check."
      : "A mailbox is connected, but no Google Voice call notification has been received yet, so capture is not verified.";
    setupSteps = [notifyStep, "Place a test call from a staff phone, let it ring out, and confirm a follow-up task appears."];
  } else if (stored?.lastPollState === "error" || !pollFresh) {
    state = "poll_failing";
    summary = "Calls were captured before, but the mailbox has not been read successfully in the last 15 minutes.";
    setupSteps = ["Reconnect the Gmail mailbox if its connection was revoked, and confirm the app's background checks are running."];
  } else {
    state = "verified";
    summary = "Missed calls and voicemails to this number are creating follow-up tasks.";
  }
  return {
    number: GOOGLE_VOICE_NUMBER_DISPLAY, provider: "google_voice", state, working: state === "verified", summary, setupSteps,
    captures: { missedCalls: true, voicemails: true, answeredCalls: false },
    answeredCallNote: "Google Voice sends no email for calls that were answered, so answered calls are not captured from this source.",
    separateNumberNote: "The GoHighLevel number 786-375-9726 is a separate line; this capture does not read it.",
    mailbox: mask(evidence.account), lastPollAt, lastCallAt, callsRecorded, ignoredUnauthenticated: Number(stored?.ignoredUnauthenticated ?? 0),
  };
}

let lastTickAt = 0;
/** Called from the recovery heartbeat; polls at most every two minutes and never throws into the heartbeat. */
export async function tickGoogleVoiceCapture(): Promise<VoicePollTally | { skipped: true }> {
  if (Date.now() - lastTickAt < 2 * 60_000) return { skipped: true };
  lastTickAt = Date.now();
  return pollGoogleVoiceNotifications();
}

export async function auditVoicePollRequest(actor: string, tally: VoicePollTally): Promise<void> {
  await auditChange({ actorType: "user", userId: actor, action: "google_voice_poll_requested", entityType: "system", details: { state: tally.state, code: tally.code ?? null, listed: tally.listed, created: tally.created, merged: tally.merged } });
}
