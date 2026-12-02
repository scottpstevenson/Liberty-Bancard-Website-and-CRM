/**
 * Incoming calls to the GoHighLevel number (786-375-9726, the number published on the website) -> CRM follow-up tasks.
 *
 * The provider exposes every call as a conversation message. This module reads those messages (read-only, one bounded
 * GET per page, nothing is ever written to GoHighLevel) and turns each distinct inbound call into ONE follow-up task assigned
 * to Scott through the same durable, de-duplicated ingest the Google Voice capture uses (voice_call_events, provider "ghl").
 *
 * One creator, two triggers: the two-minute recovery tick, and a verified provider event (an InboundMessage webhook for a
 * call) which only asks for an immediate read. The task is never built from a webhook body, so the provider message id is
 * the single identity of a call and a webhook plus a poll can never open two tasks for it.
 *
 * Google Voice (954-266-8214) is a separate direct line handled by google-voice-calls.ts; nothing here reads it.
 */
import { pool } from "../db";
import { storage } from "../storage";
import { auditChange } from "./audit-change";
import { GHL_PUBLIC_NUMBER_DISPLAY, ingestVoiceCall, type VoiceCallEvent, type VoiceCallState, type VoiceIngestOutcome } from "./google-voice-calls";

export const GHL_CALL_STATUS_KEY = "ghl_call_capture_status";
const EXPORT_PATH = "/conversations/messages/export";
const API_BASE = "https://services.leadconnectorhq.com";
const API_VERSION = "2021-04-15";
const FIRST_LOOKBACK_MS = 72 * 3_600_000;
const MAX_LOOKBACK_MS = 7 * 24 * 3_600_000;
const OVERLAP_MS = 15 * 60_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const POLL_FRESH_MS = 15 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

const last10 = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
};

const CALL_TYPES = new Set(["TYPE_CALL", "CALL"]);
const VOICEMAIL_TYPES = new Set(["TYPE_VOICEMAIL", "TYPE_VOICE_MAIL", "VOICEMAIL"]);
const MISSED_STATUSES = new Set(["no-answer", "no_answer", "busy", "failed", "canceled", "cancelled"]);

/** A call event plus the provider contact id, carried only to resolve the local contact. */
export type GhlCallEvent = VoiceCallEvent & { ghlContactId?: string };

/** Maps one provider conversation message to a call event, or null when it is not an inbound call to this location. */
export function normalizeGhlCallMessage(raw: unknown, locationId: string): GhlCallEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, any>;
  const type = String(m.messageType ?? "").toUpperCase();
  const isVoicemail = VOICEMAIL_TYPES.has(type);
  if (!CALL_TYPES.has(type) && !isVoicemail) return null;
  if (String(m.direction ?? "").toLowerCase() !== "inbound") return null;
  if (typeof m.locationId === "string" && m.locationId && m.locationId !== locationId) return null;
  const id = typeof m.id === "string" ? m.id.trim() : "";
  if (!id || id.length > 200) return null;
  const at = typeof m.dateAdded === "string" ? new Date(m.dateAdded) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const callMeta = (m.meta && typeof m.meta === "object" ? m.meta.call : null) ?? {};
  const status = String(m.status ?? callMeta.status ?? "").trim().toLowerCase();
  const state: VoiceCallState = isVoicemail || status === "voicemail" ? "voicemail"
    : status === "completed" ? "answered"
    : MISSED_STATUSES.has(status) ? "missed" : "unknown";
  const rawDuration = callMeta.duration;
  const durationSeconds = Number.isSafeInteger(rawDuration) && rawDuration >= 0 && rawDuration <= 86_400 ? Number(rawDuration) : null;
  return {
    provider: "ghl", providerMessageId: id, occurredAt: at, state,
    callerNumber: last10(m.from), callerName: null, calledNumber: last10(m.to) ?? undefined,
    durationSeconds, providerStatus: status ? status.slice(0, 40) : null,
    ...(typeof m.contactId === "string" && m.contactId ? { ghlContactId: m.contactId } : {}),
  };
}

async function withLocalContact(ev: GhlCallEvent): Promise<VoiceCallEvent> {
  const { ghlContactId, ...rest } = ev;
  if (!ghlContactId) return rest;
  const { rows } = await pool.query(`SELECT id, first_name, last_name, archived_at FROM contacts WHERE ghl_contact_id=$1 LIMIT 2`, [ghlContactId]);
  // Linked only when exactly one live local contact carries this provider id; otherwise the caller is shown by number.
  if (rows.length !== 1 || rows[0].archived_at) return rest;
  const name = [rows[0].first_name, rows[0].last_name].filter(Boolean).join(" ").trim();
  return { ...rest, contactId: Number(rows[0].id), callerName: name ? name.slice(0, 120) : null };
}

export interface GhlCallPollTally {
  state: "ok" | "not_configured" | "error";
  code?: string;
  listed: number; created: number; merged: number; duplicates: number; ignored: number; ownerUnavailable: number;
  truncated: boolean;
}

const emptyTally = (state: GhlCallPollTally["state"], code?: string): GhlCallPollTally =>
  ({ state, code, listed: 0, created: 0, merged: 0, duplicates: 0, ignored: 0, ownerUnavailable: 0, truncated: false });

export function providerConfig(): { token: string; locationId: string } | null {
  const token = (process.env.GHL_PRIVATE_INTEGRATION_TOKEN || process.env.GHL_API_KEY || "").trim();
  const locationId = (process.env.GHL_LOCATION_ID || "").trim();
  return token && locationId ? { token, locationId } : null;
}

/** The only provider request this module makes: a GET of the location's call messages in a date range. */
export async function exportCallMessages(cfg: { token: string; locationId: string }, params: { start: Date; end: Date; cursor?: string | null }): Promise<{ messages: unknown[]; nextCursor: string | null }> {
  const query = new URLSearchParams({
    locationId: cfg.locationId, channel: "Call", limit: String(PAGE_SIZE), sortBy: "createdAt", sortOrder: "desc",
    startDate: params.start.toISOString(), endDate: params.end.toISOString(),
  });
  if (params.cursor) query.set("cursor", params.cursor);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}${EXPORT_PATH}?${query.toString()}`, {
      method: "GET", signal: controller.signal,
      headers: { Authorization: `Bearer ${cfg.token}`, Version: API_VERSION, Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`GHL_CALL_EXPORT_HTTP_${response.status}`);
    const body: any = await response.json();
    if (!Array.isArray(body?.messages)) throw new Error("GHL_CALL_EXPORT_RESPONSE_UNSUPPORTED");
    return { messages: body.messages, nextCursor: typeof body.nextCursor === "string" && body.nextCursor ? body.nextCursor : null };
  } finally { clearTimeout(timer); }
}

export type GhlCallPageReader = (params: { start: Date; end: Date; cursor?: string | null }) => Promise<{ messages: unknown[]; nextCursor: string | null }>;

/** One bounded, read-only pass over recent inbound calls. Starts nothing, sends nothing, writes only tasks and receipts. */
export async function pollGhlCalls(deps: { readPage?: GhlCallPageReader; now?: () => Date; locationId?: string; trigger?: "tick" | "webhook" | "admin" } = {}): Promise<GhlCallPollTally> {
  const now = (deps.now ?? (() => new Date()))();
  const cfg = providerConfig();
  const locationId = deps.locationId ?? cfg?.locationId;
  if (!deps.readPage && !cfg) {
    const t = emptyTally("not_configured", "GHL_NOT_CONFIGURED");
    await recordPoll(t, now, deps.trigger ?? "tick", false);
    return t;
  }
  const readPage: GhlCallPageReader = deps.readPage ?? ((p) => exportCallMessages(cfg!, p));
  const prior = ((await storage.getSystemSetting(GHL_CALL_STATUS_KEY)) ?? {}) as Record<string, any>;
  const watermark = typeof prior.watermarkAt === "string" ? Date.parse(prior.watermarkAt) : NaN;
  const start = new Date(Number.isFinite(watermark)
    ? Math.max(watermark - OVERLAP_MS, now.getTime() - MAX_LOOKBACK_MS)
    : now.getTime() - FIRST_LOOKBACK_MS);
  const tally = emptyTally("ok");
  try {
    let cursor: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await readPage({ start, end: now, cursor });
      for (const raw of result.messages) {
        tally.listed++;
        const ev = normalizeGhlCallMessage(raw, locationId!);
        if (!ev) { tally.ignored++; continue; }
        const outcome: VoiceIngestOutcome = await ingestVoiceCall(await withLocalContact(ev));
        if (outcome.outcome === "created") tally.created++;
        else if (outcome.outcome === "merged") tally.merged++;
        else if (outcome.outcome === "duplicate_message") tally.duplicates++;
        else tally.ownerUnavailable++;
      }
      cursor = result.nextCursor;
      if (!cursor) break;
      if (page === MAX_PAGES - 1) tally.truncated = true;
    }
  } catch (err) {
    const t: GhlCallPollTally = { ...tally, state: "error", code: err instanceof Error ? err.message.slice(0, 60) : "NonError" };
    await recordPoll(t, now, deps.trigger ?? "tick", false);
    return t;
  }
  // A pass that could not finish (no active owner, or more pages than one pass reads) leaves the window open for the next one.
  await recordPoll(tally, now, deps.trigger ?? "tick", tally.ownerUnavailable === 0 && !tally.truncated);
  return tally;
}

async function recordPoll(t: GhlCallPollTally, at: Date, trigger: string, advanceWatermark: boolean): Promise<void> {
  const prior = ((await storage.getSystemSetting(GHL_CALL_STATUS_KEY)) ?? {}) as Record<string, any>;
  await storage.setSystemSetting(GHL_CALL_STATUS_KEY, {
    ...prior,
    lastPollAt: at.toISOString(), lastPollState: t.state, lastPollCode: t.code ?? null, lastPollTrigger: trigger,
    ...(advanceWatermark ? { watermarkAt: at.toISOString() } : {}),
    ...(trigger === "webhook" ? { lastWebhookCallAt: at.toISOString() } : {}),
    lastPollTally: { listed: t.listed, created: t.created, merged: t.merged, duplicates: t.duplicates, ignored: t.ignored, ownerUnavailable: t.ownerUnavailable, truncated: t.truncated },
  });
}

export type GhlCallCaptureState = "not_configured" | "not_checked" | "poll_failing" | "connected_unverified" | "verified";

export interface GhlCallCaptureStatus {
  number: string;
  provider: "ghl";
  state: GhlCallCaptureState;
  working: boolean;
  summary: string;
  setupSteps: string[];
  captures: { missedCalls: true; voicemails: true; answeredCalls: true };
  realtimeNote: string;
  separateNumberNote: string;
  lastPollAt: string | null;
  lastCallAt: string | null;
  callsRecorded: number;
  realtimeWebhookSeen: boolean;
}

export async function getGhlCallCaptureStatus(now: Date = new Date()): Promise<GhlCallCaptureStatus> {
  const [stored, counts] = await Promise.all([
    storage.getSystemSetting(GHL_CALL_STATUS_KEY) as Promise<Record<string, any> | null>,
    pool.query(`SELECT count(*)::int AS n, max(occurred_at) AS last FROM voice_call_events WHERE provider='ghl'`),
  ]);
  const callsRecorded = Number(counts.rows[0]?.n ?? 0);
  const lastCallAt: string | null = counts.rows[0]?.last ? new Date(counts.rows[0].last).toISOString() : null;
  const lastPollAt: string | null = stored?.lastPollAt ?? null;
  const fresh = lastPollAt ? now.getTime() - new Date(lastPollAt).getTime() <= POLL_FRESH_MS : false;
  const configured = providerConfig() !== null;
  let state: GhlCallCaptureState;
  let summary: string;
  let setupSteps: string[] = [];
  if (!configured || stored?.lastPollState === "not_configured") {
    state = "not_configured";
    summary = `Calls to ${GHL_PUBLIC_NUMBER_DISPLAY} are not being captured: the GoHighLevel connection is not configured here.`;
    setupSteps = ["Set the GoHighLevel private integration token and location id for this app, then confirm the token can read conversations."];
  } else if (!lastPollAt) {
    state = "not_checked";
    summary = "GoHighLevel has not been checked for calls yet. The first check runs shortly after the app starts.";
  } else if (stored?.lastPollState === "error" || !fresh) {
    state = "poll_failing";
    summary = stored?.lastPollState === "error"
      ? `The last check of GoHighLevel calls failed (${stored.lastPollCode ?? "unknown error"}), so new calls may not be captured.`
      : "GoHighLevel has not been read successfully in the last 15 minutes, so new calls may not be captured.";
    setupSteps = ["Confirm the GoHighLevel token still has permission to read conversations and that the app's background checks are running."];
  } else if (callsRecorded === 0) {
    state = "connected_unverified";
    summary = "GoHighLevel is being read, but no incoming call has been recorded yet, so capture is not verified. Place a test call from a staff phone to confirm.";
  } else {
    state = "verified";
    summary = "Incoming calls (answered, missed and voicemail) are creating one follow-up task each.";
  }
  const webhookSeen = typeof stored?.lastWebhookCallAt === "string";
  return {
    number: GHL_PUBLIC_NUMBER_DISPLAY, provider: "ghl", state, working: state === "verified", summary, setupSteps,
    captures: { missedCalls: true, voicemails: true, answeredCalls: true },
    realtimeNote: webhookSeen
      ? "GoHighLevel call events are also reaching the app live; the two-minute check is the backstop."
      : "Calls are found by a check every two minutes. No live GoHighLevel call event has reached the app yet; a live event would only make the check immediate.",
    separateNumberNote: "Scott's Google Voice number 954-266-8214 is a separate direct line with its own status.",
    lastPollAt, lastCallAt, callsRecorded, realtimeWebhookSeen: webhookSeen,
  };
}

let lastTickAt = 0;
/** Called from the recovery heartbeat; reads at most every two minutes and never throws into the heartbeat. */
export async function tickGhlCallCapture(): Promise<GhlCallPollTally | { skipped: true }> {
  if (Date.now() - lastTickAt < 2 * 60_000) return { skipped: true };
  lastTickAt = Date.now();
  return pollGhlCalls({ trigger: "tick" });
}

/** A verified provider call event asks for an immediate read; the task itself always comes from the provider's message record. */
export async function requestGhlCallReadFromWebhook(): Promise<void> {
  try { await pollGhlCalls({ trigger: "webhook" }); }
  catch (err) { console.warn("[GHL calls] immediate read after a call event failed:", err instanceof Error ? err.name : "NonError"); }
}

export async function auditGhlCallPollRequest(actor: string, tally: GhlCallPollTally): Promise<void> {
  await auditChange({ actorType: "user", userId: actor, action: "ghl_call_poll_requested", entityType: "system", details: { state: tally.state, code: tally.code ?? null, listed: tally.listed, created: tally.created, merged: tally.merged } });
}
