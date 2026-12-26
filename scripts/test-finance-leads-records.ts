/** One industry list, next steps for lead scores, report addresses and payout currency. Pure functions: no server, no database. */
import assert from "node:assert/strict";
import { INDUSTRIES, contactIndustry, industryName, industrySpellings } from "../shared/industries";
import { CANONICAL_COARSE_VERTICALS } from "../server/services/sdr/vertical-constants";
import { VERTICALS } from "../shared/schema";
import { LEAD_STEP_OPTIONS, NOT_REVIEWED, leadNextStep } from "../client/src/lib/lead-next-step";
import { reportHref } from "../client/src/components/crm/ReportsHeader";
import { projectPayoutLedger } from "../server/services/payout-ledger-projection";

// One industry list, the same as the labels lead work gives a business.
assert.deepEqual([...INDUSTRIES].sort(), [...CANONICAL_COARSE_VERTICALS].sort());
assert.deepEqual([...VERTICALS], [...INDUSTRIES]);
assert.equal(new Set(INDUSTRIES).size, INDUSTRIES.length);
for (const industry of INDUSTRIES) {
  assert.equal(industryName(industry), industry);
  for (const spelling of industrySpellings(industry)) assert.equal(industryName(spelling), industry, `${spelling} is found under ${industry} only`);
}
assert.equal(industryName("Medical/Dental/Medspa"), "Healthcare");
assert.equal(industryName("Something else"), "Something else", "an unknown value stays as written");
assert.ok(!industrySpellings("Construction").some(name => industrySpellings("Cleaning Services").includes(name)), "Cleaning and Construction are separate");
assert.equal(contactIndustry(null, "Automotive"), "Auto");
assert.equal(contactIndustry(null, " "), null);

// Scores never reach the screen, and a score nobody set says so.
assert.deepEqual(LEAD_STEP_OPTIONS.map(o => [o.value, o.label]), [["hot", "Contact first"], ["warm", "Contact next"], ["cold", "Contact later"]]);
for (const value of [null, undefined, "", "constructor", "other"]) assert.equal(leadNextStep(value), NOT_REVIEWED);

// Moving between reports keeps the chosen filters; reports with their own page have their own address.
assert.equal(reportHref("leaderboard", "/dashboard/reporting", "tab=overview"), "/dashboard/leaderboard");
assert.equal(new URLSearchParams(reportHref("operations").split("?")[1]).get("tab"), "operations");
const funnel = new URLSearchParams(reportHref("conversion-funnel").split("?")[1]);
assert.deepEqual([funnel.get("tab"), funnel.get("growthView")], ["growth", "conversion-funnel"]);
assert.equal(new URLSearchParams(reportHref("win-loss", "/dashboard/reporting", "tab=movement&movementOwner=7").split("?")[1]).get("movementOwner"), "7");
assert.ok(!reportHref("win-loss", "/dashboard/contacts", "movementOwner=7").includes("movementOwner"), "filters of another page are not carried over");

// A payout total is in US dollars only when every payout in it is.
const payout = (id: number, periodMonth: string, currency: string | null) => ({ id, periodMonth, agentShare: "10.00", grossResidual: "20.00", currency });
const ledger = projectPayoutLedger([payout(1, "2026-11", "USD"), payout(2, "2026-11", "USD"), payout(3, "2026-10", "USD"), payout(4, "2026-10", null)], { month: null, status: null }, "2026-12-01T00:00:00Z");
assert.deepEqual(ledger.groups.map(g => [g.period, g.currency]), [["2026-11", "USD"], ["2026-10", null]]);
assert.equal(ledger.read.currency, "unknown");

console.log("Industry list, lead next steps, report addresses and payout currency hold.");
process.exit(0);
