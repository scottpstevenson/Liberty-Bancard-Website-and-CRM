import assert from "node:assert/strict";
import React from "react";
Object.assign(globalThis, { React });
import { seoIssue } from "../client/src/lib/seo-issue";
import { guideHeading } from "../client/src/pages/dashboard/Training";
import { addWeeks, mondayOf, partnerCsv, readOldPlaybook } from "../client/src/lib/growth-playbook-browser";
import { playbookValueSchema } from "../shared/growth-playbook";
import { postWhen } from "../client/src/components/dashboard/ContentPieces";
import { integerStaffId } from "../server/services/integer-staff-id";
import { detectColumnMap } from "../server/services/statement-columns";

// Whole-number staff columns: a text staff id must not make the save fail, and must never become a wrong number.
for (const [id, expected] of [["staff-uuid-1", null], ["", null], [undefined, null], ["0", null], ["-4", null], ["3.5", null], ["99999999999", null], ["42", 42], [7, 7]] as const) {
  assert.equal(integerStaffId({ id }), expected, `staff id ${String(id)}`);
}
assert.equal(integerStaffId(undefined), null);

// Statement columns: "Net sales" is card volume, never the residual.
const map = detectColumnMap(["MID", "DBA", "Net Sales", "Residual", "Transactions"]);
assert.equal(map.volume, "Net Sales");
assert.equal(map.grossResidual, "Residual");
assert.equal(map.netResidual, "", "a missing net column stays missing");
assert.equal(detectColumnMap(["Merchant ID", "Gross Residual", "Net Residual"]).netResidual, "Net Residual");
assert.equal(detectColumnMap(["Merchant ID", "Gross Residual", "Net Residual"]).grossResidual, "Gross Residual");

// SEO findings are sentences with the measured number, and an unknown finding never leaks raw text.
assert.equal(seoIssue("title too short (12<30)"), "Title is too short: 12 characters, aim for 30 to 65.");
assert.match(seoIssue("HTTP 404"), /not found/);
assert.equal(seoIssue("some_internal_code"), "Needs a look. See Technical details.");

// Guide headings are written in capitals and read in sentence case; mixed-case text is left alone.
assert.equal(guideHeading("PCI COMPLIANCE BASICS"), "PCI compliance basics");
assert.equal(guideHeading("LINKEDIN OUTREACH"), "LinkedIn outreach");
assert.equal(guideHeading("How it works"), "How it works");

// The scorecard keeps each number under the Monday its week began on.
assert.equal(mondayOf(new Date(2026, 11, 25, 23)), "2026-12-21");
assert.equal(mondayOf(new Date(2026, 11, 27, 1)), "2026-12-21", "Sunday belongs to the week that began on Monday");
assert.equal(addWeeks("2026-12-21", 2), "2027-01-04", "weeks cross the year");
// A browser's old copy becomes shared items: damaged or unknown parts are left out, and rows of only zeros were never used.
const old: Record<string, string> = {
  gp_task_checks_v1: JSON.stringify({ "a-task": true, "b-task": false, unknown: true }),
  gp_scorecard_v1: JSON.stringify({ mondayKey: "2026-12-21", channels: [{ id: "seo", owner: " Sam ", weeklyTarget: 5, weeks: [1, 2, 3, 4] }, { id: "ads", owner: "", weeklyTarget: 0, weeks: [0, 0, 0, 0] }] }),
  gp_weekly_review_v1: "{broken",
  gp_partner_pipeline_v1: JSON.stringify([{ name: "=Partner", company: "Test" }, { name: " " }]),
};
const moved = readOldPlaybook(key => old[key] ?? null, { tasks: new Set(["a-task", "b-task"]), channels: new Set(["seo", "ads"]), review: new Set() });
assert.deepEqual(moved.items, [
  { key: "task:a-task", value: { done: true } },
  { key: "channel:seo", value: { owner: "Sam", weeklyTarget: 5, weeks: { "2026-11-30": 1, "2026-12-07": 2, "2026-12-14": 3, "2026-12-21": 4 } } },
]);
assert.deepEqual([moved.checks, moved.channels, moved.reviews, moved.partners.length], [1, 1, 0, 1]);
for (const item of moved.items) assert.ok(playbookValueSchema(item.key)?.safeParse(item.value).success, `${item.key} is accepted by the server rule`);
for (const bad of ["task:", "review:2026-13-01", "anything", "channel:UPPER"]) assert.equal(playbookValueSchema(bad), null, `${bad} is not a playbook key`);
assert.match(partnerCsv(moved.partners), /"'=Partner"/, "a name that starts like a formula downloads as text");

// A post without a date says so rather than showing an invalid one.
assert.doesNotMatch(String(postWhen({ status: "scheduled", scheduledAt: null })), /Invalid|1970|null/);
console.log("PASS report pages: staff ids, statement columns, SEO wording, guide headings, scorecard weeks and post dates.");
process.exit(0);
