/**
 * GoHighLevel call follow-up certification (disposable PostgreSQL; injected page reader; no provider call, no send).
 *
 * Incoming calls to the website number (786-375-9726, the GoHighLevel line) become exactly one follow-up task each,
 * assigned to the staff owner, through the same durable ingest the Google Voice capture uses. A poll, a repeated poll and a
 * poll triggered by a verified provider event all resolve to the same provider message id and therefore the same task.
 * Message shapes below are the real provider export shape (fictional numbers and ids); the status is only reported working
 * after a real call was recorded and the provider was read recently.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "GHL call follow-up certification" });
applyCertificationProviderDenyBoundary({ fatal: true });

const LOCATION = "loc-fixture-0001";
process.env.GHL_LOCATION_ID = LOCATION;
process.env.GHL_PRIVATE_INTEGRATION_TOKEN = "fixture-token-not-used";

const { pool } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const calls = await import("../../server/services/ghl-call-followups");
const voice = await import("../../server/services/google-voice-calls");
const callTask = await import("../../shared/voice-call-task");
const sync = await import("../../server/services/ghl-sync");

let checks = 0;
const check = (v: unknown, message: string) => { assert(v, message); checks++; console.log(`✓ [GCF-${String(checks).padStart(2, "0")}] ${message}`); };
const rows = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;
const taskCount = async () => (await rows(`SELECT count(*)::int n FROM tasks WHERE source='ghl_call'`))[0].n as number;
const id = randomUUID().slice(0, 8);
const SCOTT = "scott@libertybancard.com";
const now = new Date();
const iso = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();

const msg = (over: Record<string, unknown> = {}) => ({
  id: `msg-${randomUUID()}`, direction: "inbound", status: "completed", type: 1, messageType: "TYPE_CALL", locationId: LOCATION,
  contactId: `ghl-contact-${randomUUID().slice(0, 6)}`, conversationId: `conv-${id}`, dateAdded: iso(30), dateUpdated: iso(30),
  from: "+13055550142", to: "+17863759726", meta: { call: { duration: 25, status: "completed" } }, ...over,
});

// ── Normalizer: real shapes, strict identity ────────────────────────────────────────────────────────────────────────
const answered = calls.normalizeGhlCallMessage(msg({ id: `a-${id}` }), LOCATION)!;
check(answered.provider === "ghl" && answered.state === "answered" && answered.callerNumber === "3055550142" && answered.calledNumber === "7863759726" && answered.durationSeconds === 25 && answered.occurredAt.toISOString() === iso(30), "A completed inbound call maps to an answered call with caller, called number, length and the provider's own call time");
const noAnswer = calls.normalizeGhlCallMessage(msg({ status: "no-answer", meta: { call: { duration: 0, status: "no-answer" } } }), LOCATION)!;
check(noAnswer.state === "missed" && noAnswer.durationSeconds === 0, "A no-answer call maps to a missed call");
check(calls.normalizeGhlCallMessage(msg({ messageType: "TYPE_VOICEMAIL", status: "voicemail", meta: {} }), LOCATION)?.state === "voicemail", "A voicemail message maps to a voicemail");
check(calls.normalizeGhlCallMessage(msg({ direction: "outbound" }), LOCATION) === null, "An outbound call is never a follow-up");
check(calls.normalizeGhlCallMessage(msg({ locationId: "some-other-location" }), LOCATION) === null, "A call belonging to a different location is ignored");
check(calls.normalizeGhlCallMessage(msg({ messageType: "TYPE_SMS" }), LOCATION) === null, "A text message is not a call");
check(calls.normalizeGhlCallMessage(msg({ id: "" }), LOCATION) === null && calls.normalizeGhlCallMessage(msg({ dateAdded: "not-a-date" }), LOCATION) === null, "A message with no provider id or no valid time is refused rather than given an invented identity or time");
check(calls.normalizeGhlCallMessage(msg({ status: "something-new", meta: {} }), LOCATION)?.state === "unknown", "A status this code does not know is kept as an unknown call, not guessed");

// ── Callback due time (New York business time) ──────────────────────────────────────────────────────────────────────
const dueIso = (t: string) => callTask.callFollowUpDueAt(new Date(t)).toISOString();
check(dueIso("2026-12-01T20:00:00Z") === "2026-12-01T22:00:00.000Z", "A weekday call during business hours is due back at 5:00 PM the same day");
check(dueIso("2026-12-01T20:59:00Z") === "2026-12-01T22:00:00.000Z" && dueIso("2026-12-01T21:00:00Z") === "2026-12-02T14:00:00.000Z", "A call at 3:59 PM is still due the same day; a call at 4:00 PM is due 9:00 AM the next weekday");
check(dueIso("2026-12-02T03:29:00Z") === "2026-12-02T14:00:00.000Z", "An evening call is due at 9:00 AM the next morning");
check(dueIso("2026-12-07T12:00:00Z") === "2026-12-07T14:00:00.000Z", "A call before opening is due at 9:00 AM that morning");
check(dueIso("2026-12-04T22:00:00Z") === "2026-12-07T14:00:00.000Z" && dueIso("2026-12-05T17:00:00Z") === "2026-12-07T14:00:00.000Z", "A Friday-evening or weekend call is due Monday at 9:00 AM");
check(dueIso("2027-03-12T22:00:00Z") === "2027-03-15T13:00:00.000Z", "The 9:00 AM time holds across the daylight-saving change");
assert.throws(() => callTask.callFollowUpDueAt(new Date("nope")), /INVALID_CALL_TIME/);
checks++;

// ── Status before anything is read ──────────────────────────────────────────────────────────────────────────────────
let status = await calls.getGhlCallCaptureStatus();
check(status.state === "not_checked" && status.working === false && status.number === "786-375-9726", "Before the first read the status says GoHighLevel has not been checked and does not claim success");
check(/954-266-8214/.test(status.separateNumberNote) && /No live GoHighLevel call event/.test(status.realtimeNote), "The status keeps Google Voice separate and says no live provider event has been seen");

// ── Owner must be a valid assignee ──────────────────────────────────────────────────────────────────────────────────
await pool.query(`INSERT INTO users(id,email,role,account_state) VALUES($1,$2,'admin','deactivated') ON CONFLICT (email) DO UPDATE SET role='admin', account_state='deactivated'`, [randomUUID(), SCOTT]);
const stuckMessages = [msg({ id: `stuck-${id}` })];
const stuck = await calls.pollGhlCalls({ readPage: async () => ({ messages: stuckMessages, nextCursor: null }), now: () => now });
check(stuck.ownerUnavailable === 1 && stuck.created === 0 && (await taskCount()) === 0 && (await rows(`SELECT count(*)::int n FROM voice_call_events`))[0].n === 0, "With the staff owner unavailable nothing is recorded as handled, so the call is retried later");
check(((await storage.getSystemSetting(calls.GHL_CALL_STATUS_KEY)) as any)?.watermarkAt === undefined, "An incomplete pass does not advance the read window");
await pool.query(`UPDATE users SET account_state='active' WHERE lower(email)=$1`, [SCOTT]);

// ── One call, three triggers, one task ──────────────────────────────────────────────────────────────────────────────
const linked = `ghl-linked-${id}`;
await pool.query(`INSERT INTO contacts(first_name,last_name,phone,ghl_contact_id,record_class) VALUES('Fixture','Caller','3055550142',$1,'production')`, [linked]);
const callA = msg({ id: `call-a-${id}`, contactId: linked, dateAdded: iso(30) });
const pages: unknown[][] = [[callA, msg({ direction: "outbound" }), msg({ locationId: "other-location" })]];
let reads = 0;
const readPage = async (p: { start: Date; end: Date; cursor?: string | null }) => { reads++; assert(p.end.getTime() >= p.start.getTime()); return { messages: pages[0], nextCursor: null }; };
const p1 = await calls.pollGhlCalls({ readPage, now: () => now, trigger: "tick" });
check(p1.state === "ok" && p1.listed === 3 && p1.created === 1 && p1.ignored === 2, "A poll creates one task for the real inbound call and ignores the outbound call and the other location's call");
const task = (await rows(`SELECT t.*, t.due_date AT TIME ZONE 'UTC' AS due_at FROM tasks t JOIN voice_call_events e ON e.task_id=t.id WHERE e.provider_message_id=$1`, [`call-a-${id}`]))[0];
check(task.assigned_to === SCOTT && task.source === "ghl_call" && task.producer === "ghl_call" && new Date(task.due_at).getTime() === callTask.callFollowUpDueAt(new Date(iso(30))).getTime() && task.contact_id !== null, "The task is assigned to the staff owner, due, and linked to the local contact carrying that GoHighLevel id");
check(/Call time:/.test(task.description) && /Source: GHL line 786-375-9726/.test(task.description) && /State: Answered call/.test(task.description) && /Length: 25 seconds/.test(task.description) && /555-0142/.test(task.title) && !/Google Voice/.test(task.description), "The task shows call time, the GHL line (not Google Voice), caller, state and length");
const evt = (await rows(`SELECT * FROM voice_call_events WHERE provider_message_id=$1`, [`call-a-${id}`]))[0];
check(evt.provider === "ghl" && evt.called_number === "7863759726" && evt.provider_status === "completed" && evt.duration_seconds === 25 && evt.task_id === task.id, "The call is recorded under provider ghl with the called number, provider status, length and task");

const p2 = await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 120_000), trigger: "tick" });
check(p2.created === 0 && p2.duplicates === 1 && (await taskCount()) === 1, "Polling again creates no second task");
const p3 = await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 125_000), trigger: "webhook" });
check(p3.created === 0 && (await taskCount()) === 1, "A read triggered by a verified provider event for the same call creates no second task");
const race = await Promise.all(Array.from({ length: 4 }, () => calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 130_000), trigger: "webhook" })));
check(race.every((r) => r.created === 0) && (await taskCount()) === 1, "Simultaneous reads from a poll and several events still leave exactly one task");

// ── Caller not in the CRM, missed call, voicemail merge ─────────────────────────────────────────────────────────────
const stranger = msg({ id: `call-b-${id}`, contactId: "ghl-contact-not-local", from: "+13055550177", status: "no-answer", meta: { call: { duration: 0, status: "no-answer" } }, dateAdded: iso(20) });
pages[0] = [stranger];
const p4 = await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 140_000) });
const strangerTask = (await rows(`SELECT t.*, t.due_date AT TIME ZONE 'UTC' AS due_at FROM tasks t JOIN voice_call_events e ON e.task_id=t.id WHERE e.provider_message_id=$1`, [`call-b-${id}`]))[0];
check(p4.created === 1 && strangerTask.contact_id === null && /555-0177/.test(strangerTask.title) && /missed/.test(strangerTask.title), "A caller with no local contact still gets a follow-up task, identified by the number");
const vmMsg = msg({ id: `call-c-${id}`, contactId: "ghl-contact-not-local", from: "+13055550177", messageType: "TYPE_VOICEMAIL", status: "voicemail", meta: {}, dateAdded: iso(18) });
pages[0] = [vmMsg];
const p5 = await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 150_000) });
const upgraded = (await rows(`SELECT title FROM tasks WHERE id=$1`, [strangerTask.id]))[0];
check(p5.merged === 1 && p5.created === 0 && /voicemail/.test(upgraded.title) && (await taskCount()) === 2, "A voicemail minutes after a missed call from the same number updates the same task instead of opening another");
const second = msg({ id: `call-d-${id}`, from: "+13055550177", dateAdded: iso(1), contactId: "ghl-contact-not-local", meta: { call: { duration: 8, status: "completed" } } });
pages[0] = [second];
await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 160_000) });
check((await taskCount()) === 3, "A later call from the same number is a new follow-up");
check((await rows(`SELECT count(*)::int n FROM tasks WHERE source='google_voice'`))[0].n === 0, "No GoHighLevel call is attributed to the Google Voice line");

// ── Window, pagination and provider failure ─────────────────────────────────────────────────────────────────────────
const seen: Array<{ start: number; cursor: string | null }> = [];
const paged = async (p: { start: Date; end: Date; cursor?: string | null }) => {
  seen.push({ start: p.start.getTime(), cursor: p.cursor ?? null });
  return p.cursor ? { messages: [msg({ id: `page2-${id}`, from: "+13055550188", dateAdded: iso(5) })], nextCursor: null } : { messages: [msg({ id: `page1-${id}`, from: "+13055550187", dateAdded: iso(6) })], nextCursor: "cursor-2" };
};
const p6 = await calls.pollGhlCalls({ readPage: paged, now: () => new Date(now.getTime() + 170_000) });
check(p6.created === 2 && seen.length === 2 && seen[1].cursor === "cursor-2", "A second provider page is read when the first reports more");
const watermark = Date.parse(((await storage.getSystemSetting(calls.GHL_CALL_STATUS_KEY)) as any).watermarkAt);
check(seen[0].start >= now.getTime() - 7 * 24 * 3_600_000 && seen[0].start <= watermark, "The read window starts from the last completed pass (with overlap), never from full history");
const failing = await calls.pollGhlCalls({ readPage: async () => { throw new Error("GHL_CALL_EXPORT_HTTP_401"); }, now: () => new Date(now.getTime() + 180_000) });
check(failing.state === "error" && failing.code === "GHL_CALL_EXPORT_HTTP_401" && failing.created === 0, "A provider failure is reported with its code and creates nothing");
const afterFail = Date.parse(((await storage.getSystemSetting(calls.GHL_CALL_STATUS_KEY)) as any).watermarkAt);
check(afterFail === watermark, "A failed read does not advance the window, so the missed period is read next time");

// ── Status honesty ──────────────────────────────────────────────────────────────────────────────────────────────────
status = await calls.getGhlCallCaptureStatus(new Date(now.getTime() + 181_000));
check(status.state === "poll_failing" && status.working === false && /GHL_CALL_EXPORT_HTTP_401/.test(status.summary), "After a failed read the status names the failure and stops claiming it works");
await calls.pollGhlCalls({ readPage, now: () => new Date(now.getTime() + 190_000), trigger: "webhook" });
status = await calls.getGhlCallCaptureStatus(new Date(now.getTime() + 191_000));
check(status.state === "verified" && status.working === true && status.callsRecorded >= 5 && status.realtimeWebhookSeen === true, "After a good read with recorded calls the line is reported working, and a live provider event is reported as seen");
status = await calls.getGhlCallCaptureStatus(new Date(now.getTime() + 40 * 60_000));
check(status.state === "poll_failing" && status.working === false, "If the provider has not been read recently the status stops claiming it works");
await pool.query(`DELETE FROM voice_call_events WHERE provider='ghl'`);
await pool.query(`UPDATE system_settings SET value = value || '{"lastPollState":"ok"}'::jsonb WHERE key=$1`, [calls.GHL_CALL_STATUS_KEY]).catch(() => undefined);
await storage.setSystemSetting(calls.GHL_CALL_STATUS_KEY, { lastPollAt: new Date().toISOString(), lastPollState: "ok" });
status = await calls.getGhlCallCaptureStatus();
check(status.state === "connected_unverified" && status.working === false, "A readable provider with no recorded call is never claimed as verified");

// ── GoHighLevel's own workflow task is never duplicated, in either direction ───────────────────────────────────────
const push = await sync.syncTaskToGhl(task.id);
check(push.success === false && /^EXPORT_NOT_ELIGIBLE/.test(push.error ?? "") && sync.classifyGhlSyncError(push.error) === "skip", "A call follow-up task is never pushed to GoHighLevel, so the native workflow's task is the only one there, and the refusal is a quiet skip");
await pool.query(`UPDATE tasks SET source='staff_test' WHERE id=$1`, [task.id]);
const pushRetagged = await sync.syncTaskToGhl(task.id);
check(pushRetagged.success === false && /^EXPORT_NOT_ELIGIBLE/.test(pushRetagged.error ?? ""), "The refusal still holds after a staff-test relabel, because it follows the task's producer");
await pool.query(`UPDATE tasks SET source='ghl_call' WHERE id=$1`, [task.id]);
const priorMode = process.env.GHL_CRM_SYNC_MODE;
process.env.GHL_CRM_SYNC_MODE = "enabled";
try {
  const before = (await rows(`SELECT count(*)::int n FROM tasks`))[0].n as number;
  const other = await sync.syncTaskFromGhl({ id: `native-other-${id}`, title: "Send proposal", completed: false, dueDate: new Date(now.getTime() + 3_600_000).toISOString() }, linked);
  check(other.success === true && typeof other.taskId === "number" && (await rows(`SELECT count(*)::int n FROM tasks`))[0].n === before + 1, "Control: with inbound task sync on, an ordinary GoHighLevel task is mirrored into the CRM");
  const nativeCall = await sync.syncTaskFromGhl({ id: `native-call-${id}`, title: "  Review incoming Liberty call ", completed: false, dueDate: new Date(now.getTime() + 3_600_000).toISOString() }, linked);
  check(nativeCall.success === true && nativeCall.taskId === undefined && (await rows(`SELECT count(*)::int n FROM tasks WHERE ghl_task_id=$1`, [`native-call-${id}`]))[0].n === 0 && (await rows(`SELECT count(*)::int n FROM tasks`))[0].n === before + 1, "The workflow's native incoming-call task is not mirrored, so a call has one CRM task and one GoHighLevel task");
} finally {
  if (priorMode === undefined) delete process.env.GHL_CRM_SYNC_MODE; else process.env.GHL_CRM_SYNC_MODE = priorMode;
}

// ── Nothing sent, nothing paused or resumed ─────────────────────────────────────────────────────────────────────────
check((await rows(`SELECT count(*)::int n FROM tasks WHERE source='ghl_call' AND assigned_to <> $1`, [SCOTT]))[0].n === 0, "Every call task belongs to the staff owner");
check(typeof voice.GHL_PUBLIC_NUMBER_DISPLAY === "string" && voice.GHL_PUBLIC_NUMBER_DISPLAY === "786-375-9726", "The GHL number shown to staff is the number published on the website");

console.log(`GHL_CALL_FOLLOWUPS_PASS (${checks} checks)`);
await pool.end();
process.exit(0);
