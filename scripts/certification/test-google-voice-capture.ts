/**
 * Google Voice call capture certification (disposable PostgreSQL; fake Gmail client; no provider call, no send).
 *
 * Incoming calls to the public Google Voice number become CRM follow-up tasks assigned to the staff owner, with call time,
 * source, caller (when shown) and state. Repeated delivery and repeated polling never create a second task. The capture is
 * only reported as working after a real notification was recorded and the mailbox was read recently.
 * Fixtures use the reserved ".invalid" domain and fictional 555 numbers; the only real mailbox is the staff owner's user row.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Google Voice capture certification" });
applyCertificationProviderDenyBoundary({ fatal: true });

const { pool } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const voice = await import("../../server/services/google-voice-calls");

let checks = 0;
const check = (v: unknown, message: string) => { assert(v, message); checks++; console.log(`✓ [GVC-${String(checks).padStart(2, "0")}] ${message}`); };
const rows = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;
const id = randomUUID().slice(0, 8);
const SCOTT = "scott@libertybancard.com";
const FROM = "Google Voice <voice-noreply@google.com>";
const t0 = Date.now() - 60 * 60_000;

// ── Parser ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const parse = (subject: string, over: Record<string, unknown> = {}) =>
  voice.parseVoiceNotification({ from: FROM, subject, snippet: "", providerMessageId: `p-${randomUUID()}`, internalDateMs: t0, ...over } as any);
const missed = parse("Missed call from (305) 555-0142 at 3:12 PM");
check(missed?.state === "missed" && missed.callerNumber === "3055550142" && missed.occurredAt.getTime() === t0, "A missed-call notification yields state, caller number and call time");
const vm = parse("New voicemail from Jane Fixture (305) 555-0143");
check(vm?.state === "voicemail" && vm.callerNumber === "3055550143" && vm.callerName === "Jane Fixture", "A voicemail notification yields the caller number and name when shown");
const hidden = parse("Missed call from Unknown caller");
check(hidden?.state === "missed" && hidden.callerNumber === null && hidden.callerName === null, "A call from a hidden number is still captured, with no caller shown");
check(parse("Answered call from (305) 555-0144")?.state === "answered", "An answered state is parsed when a source reports it");
check(parse("New text message from (305) 555-0145") === null, "A text-message notification is not a call");
check(parse("Missed call from (305) 555-0142", { from: "Someone <attacker@example.invalid>" }) === null, "A notification from any other sender is ignored");
check(parse("Missed call from (305) 555-0142", { snippet: "Google Voice number: (786) 555-0100" }) === null, "A notification for a different Google Voice number is ignored");
check(parse("Missed call from (305) 555-0142", { internalDateMs: null }) === null, "A notification with no receipt time is refused rather than given an invented time");

// ── Status before any connection ────────────────────────────────────────────────────────────────────────────────────
let status = await voice.getGoogleVoiceCaptureStatus();
check(status.state === "not_connected" && status.working === false && status.setupSteps.length >= 2, "With no connected mailbox the status is not working and names the steps still required");
check(/786-375-9726/.test(status.separateNumberNote) && /not captured/.test(status.answeredCallNote), "The status says the GoHighLevel number is separate and that answered calls are not captured");
const noConn = await voice.pollGoogleVoiceNotifications({ getClient: async () => ({ ok: false, code: "GMAIL_NOT_CONNECTED" }) });
check(noConn.state === "not_connected" && noConn.created === 0, "A poll with no mailbox connection creates nothing and says why");
check((await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 0, "No task was invented");

// ── Owner must be a valid reviewer ──────────────────────────────────────────────────────────────────────────────────
await pool.query(`INSERT INTO users(id,email,role,account_state) VALUES($1,$2,'admin','deactivated') ON CONFLICT (email) DO UPDATE SET role='admin', account_state='deactivated'`, [randomUUID(), SCOTT]);
const noOwner = await voice.ingestVoiceCall({ ...missed!, providerMessageId: `no-owner-${id}` });
check(noOwner.outcome === "owner_unavailable" && (await rows(`SELECT count(*)::int n FROM voice_call_events`))[0].n === 0, "With the staff owner unavailable nothing is recorded as handled");
await pool.query(`UPDATE users SET account_state='active' WHERE lower(email)=$1`, [SCOTT]);

// ── Ingest, dedupe, merge ───────────────────────────────────────────────────────────────────────────────────────────
const first = await voice.ingestVoiceCall({ ...missed!, providerMessageId: `m1-${id}` });
check(first.outcome === "created", "A missed call creates a follow-up task");
const task = (await rows(`SELECT t.* FROM tasks t JOIN voice_call_events e ON e.task_id=t.id WHERE e.provider_message_id=$1`, [`m1-${id}`]))[0];
check(task.assigned_to === SCOTT && task.source === "google_voice" && task.due_date !== null, "The task is assigned to the staff owner with a due date");
check(/555-0142/.test(task.title) && /missed/.test(task.title) && /Call time:/.test(task.description) && /Source: Google Voice 954-266-8214/.test(task.description) && /State: Missed call/.test(task.description), "The task shows caller, call time, source and missed state");
const evt = (await rows(`SELECT * FROM voice_call_events WHERE provider_message_id=$1`, [`m1-${id}`]))[0];
check(evt.called_number === "9542668214" && evt.caller_number === "3055550142" && evt.call_state === "missed" && evt.task_id === task.id, "The call is recorded with the called number, caller, state and task");

const dupMsg = await voice.ingestVoiceCall({ ...missed!, providerMessageId: `m1-${id}` });
check(dupMsg.outcome === "duplicate_message" && (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 1, "Delivering the same notification again creates no second task");

const race = await Promise.all(Array.from({ length: 5 }, () => voice.ingestVoiceCall({ ...vm!, providerMessageId: `race-${id}`, callerNumber: "3055550150", callerName: null })));
check(race.filter((r) => r.outcome === "created").length === 1 && (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 2, "Five simultaneous deliveries of one call create exactly one task");

const follow = await voice.ingestVoiceCall({ ...vm!, providerMessageId: `m2-${id}`, callerNumber: "3055550142", callerName: "Jane Fixture", occurredAt: new Date(t0 + 3 * 60_000) });
check(follow.outcome === "merged" && (follow as any).upgraded === true, "A voicemail right after a missed-call notice from the same caller merges into the same call");
const merged = (await rows(`SELECT title, authority_state FROM tasks WHERE id=$1`, [task.id]))[0];
check(/voicemail/.test(merged.title) && merged.authority_state === "open" && (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 2, "The one task is updated to voicemail; no second task is opened");
check((await rows(`SELECT call_state FROM voice_call_events WHERE provider_message_id=$1`, [`m1-${id}`]))[0].call_state === "voicemail", "The recorded call state is upgraded to voicemail");

const later = await voice.ingestVoiceCall({ ...missed!, providerMessageId: `m3-${id}`, occurredAt: new Date(t0 + 45 * 60_000) });
check(later.outcome === "created" && (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 3, "A separate call from the same caller later is a new follow-up");

// ── Mailbox poll with a fake Gmail client ───────────────────────────────────────────────────────────────────────────
type Msg = { id: string; internalDate: string; snippet?: string; headers: Record<string, string> };
const mailbox: Msg[] = [
  { id: `g1-${id}`, internalDate: String(Date.now() - 20 * 60_000), headers: { From: FROM, Subject: "Missed call from (305) 555-0171 at 4:01 PM", "Authentication-Results": "mx.google.com; dkim=pass header.i=@google.com" } },
  { id: `g2-${id}`, internalDate: String(Date.now() - 19 * 60_000), headers: { From: FROM, Subject: "Missed call from (305) 555-0172", "Authentication-Results": "mx.google.com; dkim=fail header.i=@evil.invalid" } },
  { id: `g3-${id}`, internalDate: String(Date.now() - 18 * 60_000), headers: { From: FROM, Subject: "New text message from (305) 555-0173", "Authentication-Results": "mx.google.com; dkim=pass" } },
];
let listCalls = 0;
const fakeGmail = {
  users: { messages: {
    list: async () => { listCalls++; return { data: { messages: mailbox.map((m) => ({ id: m.id })) } }; },
    get: async (args: any) => {
      const m = mailbox.find((x) => x.id === args.id)!;
      return { data: { id: m.id, internalDate: m.internalDate, snippet: m.snippet ?? "", payload: { headers: Object.entries(m.headers).map(([name, value]) => ({ name, value })) } } };
    },
  } },
};
const getClient = async () => ({ ok: true as const, gmail: fakeGmail, account: `voice-mailbox-${id}@fixture.invalid` });
const tasksBeforePoll = (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n;
const poll1 = await voice.pollGoogleVoiceNotifications({ getClient });
check(poll1.state === "ok" && poll1.listed === 3 && poll1.created === 1 && poll1.unauthenticated === 1 && poll1.ignored === 1, "A poll creates one task for the genuine call, refuses the failed-authentication notice and ignores the text message");
const poll2 = await voice.pollGoogleVoiceNotifications({ getClient });
check(poll2.created === 0 && poll2.merged === 0 && (await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === tasksBeforePoll + 1, "Polling the same mailbox again creates no second task");
check(listCalls === 2, "The poll only lists and reads messages (no send or modify call exists on the client)");

// ── Status honesty ──────────────────────────────────────────────────────────────────────────────────────────────────
await storage.setSystemSetting("gmail_oauth_email", `voice-mailbox-${id}@fixture.invalid`);
status = await voice.getGoogleVoiceCaptureStatus();
check(status.state === "verified" && status.working === true && status.callsRecorded >= 4 && status.mailbox !== null && !status.mailbox.includes(id), "With a connected mailbox, recorded calls and a fresh poll the capture is reported working, with the mailbox masked");
status = await voice.getGoogleVoiceCaptureStatus(new Date(Date.now() + 20 * 60_000));
check(status.state === "poll_failing" && status.working === false && status.setupSteps.length > 0, "If the mailbox has not been read recently the status stops claiming it works");
await pool.query(`DELETE FROM voice_call_events`);
await pool.query(`DELETE FROM system_settings WHERE key=$1`, [voice.GOOGLE_VOICE_STATUS_KEY]);
status = await voice.getGoogleVoiceCaptureStatus();
check(status.state === "connected_unverified" && status.working === false, "A connected mailbox with no recorded call is not claimed as verified");

console.log(`GOOGLE_VOICE_CAPTURE_PASS (${checks} checks)`);
await pool.end();
process.exit(0);
