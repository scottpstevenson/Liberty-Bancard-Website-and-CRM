/** System status verdict, sending checks, inbox limits and the campaign row's next step. No server, database or provider calls. */
import assert from "node:assert/strict";
import { isOptionalService, systemStatus, type SystemFacts } from "../shared/system-status";
import { INBOX_DAILY_MAX, INBOX_DAILY_MIN, inboxDailyLimitProblem, inboxDomainProblem } from "../shared/sender-identity-state";
import { connectionItems, preflightItems } from "../client/src/components/sending/outreach-checks";
import { campaignNextStep, type LaneState } from "../client/src/lib/email-lane-states";

const now = Date.parse("2026-12-26T12:00:00Z"), at = "2026-12-26T09:00:00Z";
const good: SystemFacts = {
  changesPaused: false, ghl: { status: "ok", lastSync: at, failures: 0, replyChecks: true, stopped: false }, outreach: { state: "unpaused", byDefault: false },
  inboxes: { ready: 2, total: 2, lastSentAt: at }, crmEmail: { configured: true, passwordMissing: false }, texts: { approved: true, connected: true }, processors: [],
  emailChecking: { enabled: true, stopped: false, lastSuccessAt: at }, ai: { configured: true, lastSuccessAt: at }, businessSearch: { configured: true, lastSuccessAt: at },
  workflows: { missing: 0, total: 3 }, summaryEmails: { hasRecipient: true }, jobs: { connected: true, selected: 4, running: 4, quiet: 0, failed: 0, lastSeenAt: at },
  automations: { allowed: 10, stopped: 0, failing: 0, lastRunAt: at }, heldWork: { active: 0 }, weeklyCheck: { ranAt: at, problems: 0, hasResults: true },
};
const see = (change: Partial<SystemFacts> = {}, notUsed: string[] = ["linkedin"], isAdmin = true) => systemStatus({ ...good, ...change }, { now, notUsed, isAdmin });
const row = (status: ReturnType<typeof see>, id: string) => status.rows.find(r => r.id === id)!;
assert.equal(see().verdict, "working");
assert.equal(see({}, []).verdict, "attention", "a service that is not set up counts until someone marks it not used");
assert.equal(see({ outreach: { state: "paused", byDefault: false } }).verdict, "working", "paused on purpose is not a problem");
assert.match(see({ outreach: { state: "paused", byDefault: false } }).summary, /paused on purpose/);
assert.equal(row(see({ outreach: { state: "paused", byDefault: true } }), "outreach").state, "attention", "a pause nobody chose is a problem");
for (const key of ["ghl", "outreach", "inboxes", "texts", "processors", "emailChecking", "workflows", "jobs", "automations", "heldWork", "weeklyCheck"] as const) {
  const status = see({ [key]: null });
  assert.equal(status.verdict, "attention", `${key} that could not be read is never shown as working`);
  assert.ok(status.rows.some(r => r.state === "unknown"), key);
}
assert.equal(row(see({ ghl: { ...good.ghl!, status: "expired" } }, ["ghl"]), "ghl").state, "attention", "GoHighLevel cannot be marked not used");
assert.equal(row(see({ ghl: { ...good.ghl!, status: "unconfigured" } }, ["ghl"]), "ghl").state, "not_set_up");
assert.equal(row(see({ ai: { configured: true, lastSuccessAt: null } }, ["ai"]), "ai").state, "working", "the mark stops counting once the service is set up");
assert.deepEqual(["ghl", "inboxes", "jobs", "outreach", "processor-../x", "ai", "processor-payarc"].map(isOptionalService), [false, false, false, false, false, true, true]);
const manager = row(see({ jobs: { ...good.jobs!, running: 0 } }, ["linkedin"], false), "jobs");
assert.equal(manager.fix, undefined, "a manager gets no link to a page only administrators can open"); assert.match(manager.text!, /Ask an administrator/);

const texts = (approved: boolean, connected: boolean) => row(see({ texts: { approved, connected } }), "texts").state;
assert.deepEqual([texts(true, true), texts(true, false), texts(false, true), texts(false, false)], ["working", "attention", "attention", "not_set_up"], "texts work once carriers approve and the CRM has the registration");
const noKey = row(see({ ghl: { ...good.ghl!, replyChecks: false } }), "ghl");
assert.equal(noKey.state, "attention"); assert.match(noKey.text!, /refuses them/); assert.doesNotMatch(noKey.text!, /forgery/);

assert.deepEqual([INBOX_DAILY_MIN, INBOX_DAILY_MAX], [20, 35]);
for (const ok of [20, 35, "25"]) assert.equal(inboxDailyLimitProblem(ok), null);
for (const bad of [19, 36, 0, -1, 25.5, "", " ", "abc", NaN, null]) assert.ok(inboxDailyLimitProblem(bad), `${String(bad)} is refused, not moved into range`);
const domains = ["libertybancard.com"];
assert.equal(inboxDomainProblem("sales@LibertyBancard.com", domains), null);
for (const bad of ["sales", "a@evil.com", "a@libertybancard.com.evil.com", "a@libertybancard.com@evil.com", "a@"]) assert.ok(inboxDomainProblem(bad, domains), bad);

assert.deepEqual(preflightItems([{ id: "global_pause", label: "", status: "fail", detail: "" }, { id: "daily_cap", label: "", status: "warn", detail: "" }, { id: "new_check", label: "New check", status: "blocked", detail: "why" }]).map(i => i.id), ["new_check"], "an unknown check is still shown");
assert.ok(preflightItems((["fail", "warn", "blocked"] as const).map(status => ({ id: status, label: status, status, detail: "" }))).every(i => i.tone !== "ok"));
const unread = { data: undefined, isLoading: false };
assert.ok(connectionItems(unread, unread, unread).every(i => i.tone === "unknown"), "a check that was not read never passes");

const lane = (key: LaneState["key"], tone: LaneState["tone"]): LaneState => ({ key, tone, label: key, summary: "Off", basis: "" });
const next = (c: Partial<Parameters<typeof campaignNextStep>[0]>, lanes: LaneState[] = []) => campaignNextStep({ status: "draft", totalSteps: 2, hasAudience: true, ...c }, lanes);
assert.equal(next({ status: "completed" }), "Finished."); assert.match(next({ totalSteps: 0 })!, /write the first message/); assert.match(next({ hasAudience: false })!, /choose who/);
assert.equal(next({}, [lane("eligibility", "blocked")]), null, "outside the current package is said once, above the list");
assert.match(next({}, [lane("pause", "blocked")])!, /^Not sending/); assert.match(next({}, [lane("worker", "unknown")])!, /Not cleared for sending/);
assert.doesNotMatch(next({}, [])!, /ready to send/i);
console.log("PASS system status, sending checks and campaign next step");
