/** The last good result is served at once, refreshed once in the background, and never blanked by a failure or a slow neighbour. */
import assert from "node:assert/strict";
import { liveSection, oldestAsOf } from "../server/services/live-section";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { routeApp } from "./fixtures/route-app";

applyCertificationProviderDenyBoundary({ fatal: true });
let checks = 0;
const eq = (actual: unknown, expected: unknown, what: string) => { assert.deepEqual(actual, expected, what); checks++; };
const ok = (value: unknown, what: string) => { assert.ok(value, what); checks++; };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const quiet = console.error;
console.error = () => {};

{
  let loads = 0, release: (value: number) => void = () => {};
  const section = liveSection({ key: "slow", freshMs: 1_000, timeoutMs: 5_000, load: () => { loads++; return new Promise<number>((resolve) => { release = resolve; }); } });
  const first = await Promise.all([section.read(20), section.read(20), section.read(20)]);
  eq(first.map((read) => [read.value, read.asOf, read.status]), Array(3).fill([null, null, "preparing"]), "A first read that is still running says so and gives no number");
  eq(loads, 1, "Three requests at once start one read");
  release(7); await pause(5);
  const read = await section.read(0);
  eq([read.value, read.status], [7, "current"], "The finished read is served without waiting");
  ok(Math.abs(Date.now() - Date.parse(read.asOf!)) < 2_000, "It carries the time it was read");
  section.invalidate();
  const stale = await section.read(1_000);
  eq([stale.value, stale.status, stale.asOf, loads], [7, "refreshing", read.asOf, 2], "A refresh does not hold the page: the last good value and its own time are served meanwhile");
  release(8); await pause(5);
  eq((await section.read(0)).value, 8, "The next request gets the refreshed value");
}
{
  let fail = false, loads = 0;
  const section = liveSection({ key: "failing", freshMs: 0, timeoutMs: 1_000, retryMs: 60, load: async () => { loads++; if (fail) throw new Error("relation \"x\" does not exist"); return loads; } });
  const good = await section.read(100);
  fail = true; await section.read(0); await pause(5);
  const kept = await section.read(0);
  eq([kept.value, kept.asOf, kept.status], [good.value, good.asOf, "stale"], "A failed refresh keeps the last good value and its original time");
  const attempts = loads; await section.read(0); await section.read(0);
  eq(loads, attempts, "A failing read is not repeated on every request");
  await pause(70); fail = false; await section.read(0); await pause(5);
  ok((await section.read(0)).value! > good.value!, "It recovers after the pause");
}
{
  const never = liveSection({ key: "never", freshMs: 0, timeoutMs: 20, load: () => new Promise<number>(() => {}) });
  eq((await never.read(500)).status, "unavailable", "A read past its own limit is reported as unavailable, not as zero");
  eq(oldestAsOf([{ value: 1, asOf: "2026-02-01T00:00:00.000Z", status: "current" }, { value: 1, asOf: "2026-01-01T00:00:00.000Z", status: "stale" }, { value: null, asOf: null, status: "preparing" }]), "2026-01-01T00:00:00.000Z", "A page's age is that of its oldest part");
}

// The real route: one table is locked, so its read cannot finish. Every other group still answers inside the browser's limit.
const h = await routeApp(async (app) => (await import("../server/routes/imports")).registerImportsRoutes(app));
const blocker = await h.pool.connect();
try {
  await blocker.query("BEGIN");
  await blocker.query("LOCK TABLE communication_events IN ACCESS EXCLUSIVE MODE");
  const started = Date.now();
  const during = await h.request("admin", "GET", "/api/outreach/status");
  eq(during.status, 200, during.text);
  ok(Date.now() - started < 7_000, "A blocked group answers inside the 8 second browser limit");
  eq([during.body.sections.messages.status, during.body.commEventsUnavailable], ["preparing", true], "The blocked group says it is not ready");
  eq(["registry", "contacts", "prospects", "deals", "campaigns", "activity"].filter((key) => during.body.sections[key].status !== "current"), [], "Every other group is current");
  ok(typeof during.body.contacts.total === "number" && typeof during.body.deals === "object" && during.body.asOf, "Their numbers and time are sent");
  const again = Date.now();
  await h.request("admin", "GET", "/api/outreach/status");
  ok(Date.now() - again < 4_500, "A repeat visit is not slower");
  await blocker.query("ROLLBACK"); await pause(300);
  const after = await h.request("admin", "GET", "/api/outreach/status");
  eq([after.body.sections.messages.status, after.body.commEventsUnavailable], ["current", false], "The group appears once its read finishes");
  eq(await Promise.all((["agent", "merchant", "partner", null] as const).map(async (role) => (await h.request(role, "GET", "/api/outreach/status")).status)), [200, 403, 403, 401], "The same roles as before can read it");
  console.log(`PASS ${checks} live section and campaign status checks`);
} finally {
  console.error = quiet;
  await blocker.query("ROLLBACK").catch(() => {});
  blocker.release();
  await h.close();
}
process.exit(0);
