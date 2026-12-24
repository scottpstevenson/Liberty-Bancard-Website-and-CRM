/** Plain checks for the words and states the Inbox shows, warm-up mail, and the database protection gate. No database or network. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { decodeQueuePage, readSource } from "../client/src/lib/communication-queue";
import { syncDelay, SYNC_LATE_MINUTES } from "../client/src/components/communications/CommunicationSyncHealth";
import { businessDayStart, emptyReceiptWords } from "../client/src/components/communications/SentPopulationReport";
import { addReadinessPage } from "../client/src/components/communications/SequenceReadiness";
import { holdReasonList, holdReasonWords } from "../shared/sequence-hold-words";
import { isOptOutMessage } from "../server/services/communications/opt-out-text";
import { isWarmupSubject, salesKind, warmupUids } from "../server/services/sales-mail-kind";

// A source whose older messages are still loading is never shown as fully read.
const loading = readSource({ source: "ghl_sms", status: "incomplete", history: { state: "loading", percent: 40 } });
assert.equal(loading.state, "loading"); assert.equal(loading.percent, 40); assert.equal(loading.lastSyncAt, null);
assert.equal(readSource({ source: "ghl_sms", status: "ok", lastSyncAt: "2026-12-24T01:00:00.000Z" }).state, "ok");
assert.equal(readSource({ source: "ghl_sms", status: "failed" }).state, "unavailable");
const page = decodeQueuePage("crm", { items: [], nextCursor: null, complete: false, sourceStatus: [{ source: "ghl_sms", status: "incomplete", history: { state: "not_started", percent: 0 } }] });
assert.equal(page.complete, false); assert.equal(page.sources[0].state, "loading"); assert.deepEqual(page.failures, [], "Loading history is not reported as a failure");
console.log("PASS a source that is still loading history is Incomplete, with its progress, and never OK");

const now = Date.parse("2026-12-24T12:00:00Z"), ago = (m: number) => new Date(now - m * 60_000).toISOString();
const account = { source: "gmail", direction: "read", state: "active", lastReadAt: ago(5), lastWriteAt: null, pending: 0, oldestPendingAt: null } as any;
assert.equal(syncDelay(account, now).late, false);
const late = syncDelay({ ...account, lastReadAt: ago(SYNC_LATE_MINUTES + 120), pending: 3, oldestPendingAt: ago(180) }, now);
assert.equal(late.late, true); assert.match(late.lines.join(" "), /have not been read for 3 h/); assert.match(late.lines.join(" "), /3 messages still to be copied/);
assert.match(syncDelay({ ...account, lastReadAt: null }, now).lines[0], /never been read/);
console.log("PASS sync health names what is late and by how much");

assert.match(emptyReceiptWords.delivered, /does not report delivery/); assert.doesNotMatch(Object.values(emptyReceiptWords).join(" "), /receipt/i);
assert.equal(businessDayStart("2026-12-24"), "2026-12-24T05:00:00.000Z"); assert.equal(businessDayStart("2026-07-04"), "2026-07-04T04:00:00.000Z");
assert.equal(businessDayStart("2026-03-08", 1), "2026-03-09T04:00:00.000Z", "A day that changes the clock still ends at local midnight");
console.log("PASS an empty Delivered list says that delivery is not reported; report days follow the business time zone");

assert.equal(holdReasonWords("sequence_paused"), "The sequence is paused");
assert.equal(holdReasonWords("some_new_code"), "Some new code"); assert.doesNotMatch(holdReasonWords("coordinator:sender_hold"), /_/);
assert.deepEqual(holdReasonList({ outbound_paused: 2, outbound_other: 3, membership_paused: 1 }), [{ label: "All outreach is paused", count: 5 }, { label: "The member is paused", count: 1 }]);
const one = { total: 150, checked: 100, eligible: 0, held: 100, waiting: 0, unknown: 0, holdReasons: { sequence_paused: 100 }, nextAfter: 9, asOf: "a" };
const sum = addReadinessPage(addReadinessPage(null, one), { ...one, checked: 50, held: 50, holdReasons: { sequence_paused: 50 }, nextAfter: null });
assert.equal(sum.checked, 150); assert.equal(sum.held, 150); assert.equal(sum.holdReasons.sequence_paused, 150);
console.log("PASS hold reasons use plain words and pages add up to every member");

assert.equal(isWarmupSubject("Re: lunch yvonne-WHEEL"), true); assert.equal(isWarmupSubject("Warm welcome to the team"), false);
assert.equal(isWarmupSubject(null), false);
assert.equal(salesKind("reply", true, true), "warmup"); assert.equal(salesKind("bounce", true, false), "bounce"); assert.equal(salesKind("reply", false, false), "other");
let query: any;
assert.deepEqual([...await warmupUids({ search: async (q: any) => { query = q; return [4]; } } as any, [3, 4])], [4]); assert.deepEqual(query, { uid: "3,4", body: "Yvonne-wheel" });
await assert.rejects(() => warmupUids({ search: async () => false } as any, [1]), "An unanswered check is an error, never a guess");
assert.equal(isOptOutMessage("Please STOP texting me"), true); assert.equal(isOptOutMessage("What time works?"), false);
console.log("PASS warm-up mail is identified only by the confirmed Warmforge code");

// Protection gate: the strict check still decides. A mismatch closes changes and jobs, never the whole site.
const { admitPublishedCrm, crmChangesBlocked, crmProtection, crmProtectionFence, recheckCrmProtection } = await import("../server/services/crm-protection");
const fence = (method: string, path: string) => {
  let next = false; const res: any = Object.assign(new EventEmitter(), { code: 0, body: null, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: any) { this.body = b; } });
  crmProtectionFence({ method, path } as any, res, () => { next = true; }); return { next, code: res.code, body: res.body };
};
assert.equal(fence("POST", "/api/contacts").next, true, "Open before a failed check");
const quiet = console.error; const alerts: string[] = []; console.error = (...a: any[]) => { alerts.push(a.join(" ")); };
try {
  await admitPublishedCrm({ query: async () => { throw new Error("connection lost"); } } as any);
  assert.equal(crmChangesBlocked(), true, "An unfinished check closes changes"); assert.equal(crmProtection().jobsHeld, true); assert.match(alerts[0], /ALERT state=changes_blocked/);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(fence(method, "/api/contacts/1").code, 503, method);
  for (const path of ["/api/webhooks/ghl", "/api/public/lead", "/api/auth/register", "/api/users/1/role", "/api/auth/login/../../contacts"]) assert.equal(fence("POST", path).code, 503, path);
  assert.equal(fence("GET", "/api/contacts").next, true); assert.equal(fence("POST", "/api/auth/login").next, true); assert.equal(fence("POST", "/api/auth/logout/").next, true);
  assert.equal(fence("POST", "/api/contacts").body.code, "CRM_CHANGES_PAUSED"); assert.doesNotMatch(fence("POST", "/api/contacts").body.message, /crm_|function|trigger/);
  await recheckCrmProtection(async () => ({ query: async () => { throw new Error("still down"); }, release() {} }) as any);
  assert.equal(crmChangesBlocked(), true, "A failed recheck never reopens changes");
  await admitPublishedCrm({ query: async () => { throw new Error("still down"); } } as any);
  assert.equal(crmProtection().jobsHeld, true);
} finally { console.error = quiet; }
console.log("PASS a failed protection check closes changes and jobs, keeps reading and sign-in open, and raises an alert");
