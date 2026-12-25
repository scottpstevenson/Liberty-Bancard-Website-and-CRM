#!/usr/bin/env npx tsx
/**
 * test-outreach-honest-results.ts — what the outreach screens report after an action.
 *
 * Each case is a result that used to be wrong on screen: a file import that always said "0 skipped",
 * an inbox that could never be resumed, and a "move" box that offered more rows than the server accepts.
 * Pure functions and source reads. No server, database connection or provider.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { insertSendingIdentitySchema } from "../shared/schema";
import { readImportResult } from "../client/src/pages/dashboard/ProspectImport";

process.env.DATABASE_URL ??= "postgres://unused:unused@127.0.0.1:1/unused"; // never connected: only pure functions are called
const { withWarmupDate } = await import("../server/services/sdr/inbox-rotation");

let passed = 0;
const check = (name: string, run: () => void) => { run(); passed++; console.log(`PASS ${name}`); };

check("a file import counts repeats, possible matches and unusable rows", () => {
  assert.deepEqual(
    readImportResult({ list: { name: "Q1" }, imported: 4, skippedWithinFile: 1, skippedExisting: 2, possibleMatchReview: 3, invalid: 5 }),
    { listName: "Q1", replay: false, imported: 4, repeated: 3, toReview: 3, unusable: 5 },
  );
});
check("the same file sent twice is reported as already imported", () => {
  assert.equal(readImportResult({ list: { name: "Q1" }, imported: 4, replay: true }).replay, true);
});

const update = insertSendingIdentitySchema.partial();
check("resuming an inbox accepts the date the browser sends", () => {
  const sent = JSON.parse(JSON.stringify({ isActive: true, warmupStatus: "warming", warmupStartedAt: new Date("2026-12-01T12:00:00Z") }));
  assert.equal(update.safeParse(sent).success, false, "the saved shape refuses text, which is why it has to be read as a date");
  assert.equal(update.parse(withWarmupDate(sent)).warmupStartedAt?.toISOString(), "2026-12-01T12:00:00.000Z");
});
check("a date that is not a date is still refused", () => {
  assert.equal(update.safeParse(withWarmupDate({ warmupStartedAt: "soon" })).success, false);
});
check("a change with no date is passed through untouched", () => {
  const body = { isActive: false };
  assert.equal(withWarmupDate(body), body);
});
check("the inbox route reads the date before it validates", () => {
  assert.match(readFileSync("server/routes/sdr.ts", "utf8"), /updateSchema\.parse\(withWarmupDate\(req\.body\)\)/);
});

check("the screen offers to move no more emails than the server accepts at once", () => {
  const offered = readFileSync("client/src/pages/dashboard/LeadOps/ProgramHealthPanel.tsx", "utf8").match(/const PROMOTE_MAX = (\d+);/)?.[1];
  const route = readFileSync("server/routes/lead-ops.ts", "utf8").split('app.post("/api/lead-ops/candidates/routine-promotion"')[1] ?? "";
  assert.ok(offered, "the screen names its limit");
  assert.equal(offered, route.match(/limit > (\d+)/)?.[1]);
});

console.log(`${passed} checks passed`);
process.exit(0);
