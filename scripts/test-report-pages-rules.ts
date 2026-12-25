import assert from "node:assert/strict";
import React from "react";
Object.assign(globalThis, { React });
import { seoIssue } from "../client/src/lib/seo-issue";
import { guideHeading } from "../client/src/pages/dashboard/Training";
import { mondayOf, shiftWeeks } from "../client/src/pages/dashboard/GrowthPlaybook";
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

// The scorecard keeps each number in its own week, and a week nobody filled in is empty, not zero.
assert.equal(mondayOf(new Date(2026, 11, 25, 23)), "2026-12-21");
assert.equal(mondayOf(new Date(2026, 11, 27, 1)), "2026-12-21", "Sunday belongs to the week that began on Monday");
assert.deepEqual(shiftWeeks([1, 2, 3, 4], "2026-12-21", "2026-12-21"), [1, 2, 3, 4]);
assert.deepEqual(shiftWeeks([1, 2, 3, 4], "2026-12-14", "2026-12-21"), [2, 3, 4, null]);
assert.deepEqual(shiftWeeks([1, 2, 3, 4], "2026-12-07", "2026-12-21"), [3, 4, null, null], "two weeks away moves two places");
assert.deepEqual(shiftWeeks([1, 2, 3, 4], "2026-01-05", "2026-12-21"), [null, null, null, null]);

// A post without a date says so rather than showing an invalid one.
assert.doesNotMatch(String(postWhen({ status: "scheduled", scheduledAt: null })), /Invalid|1970|null/);
console.log("PASS report pages: staff ids, statement columns, SEO wording, guide headings, scorecard weeks and post dates.");
process.exit(0);
