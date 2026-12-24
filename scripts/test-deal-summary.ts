import assert from "node:assert/strict";
import {
  compactMoney, dealNextStep, dealOwnerSummary, dealSummary, dealVolume, dealVolumeTotals, dealWarning, dealIdleDays, matchesDealFilters,
  monthlyVolumeAmount, parseMonthlyVolume, relativeDue, showsHandoffReview, showsManagerReview, wonDealGaps, wonGapMessage,
} from "../shared/deal-summary";
import { savedView } from "../shared/liberty-saved-view";

const now = new Date("2026-12-24T15:00:00Z"); // 10:00 AM in New York

// Owner: a name, never a bare address, and never an invented one.
assert.deepEqual(dealOwnerSummary({ owner: "avery.stone@example.test", ownerName: "Avery Stone" }), { state: "assigned", name: "Avery Stone", email: "avery.stone@example.test" });
assert.equal(dealOwnerSummary({ owner: "jordan.blake@example.test" }).name, "Jordan Blake");
assert.deepEqual(dealOwnerSummary({ owner: " " }), { state: "none", name: "Not assigned", email: null });

// Next step: calendar days in business time.
const step = (nextFollowUp: string | null, nextAction: string | null = null, stage = "Call Booked") => dealNextStep({ stage, nextAction, nextFollowUp }, now);
assert.deepEqual([step("2026-12-24T20:00:00Z").state, step("2026-12-24T20:00:00Z").due], ["today", "Due today"]);
assert.deepEqual([step("2026-12-24T14:00:00Z").state, step("2026-12-24T14:00:00Z").due], ["overdue", "Overdue today"]);
assert.equal(step("2026-12-25T04:30:00Z").due, "Due today", "11:30 PM in New York is still today although UTC has moved on");
assert.equal(step("2026-12-25T15:00:00Z").due, "Due tomorrow");
assert.equal(step("2026-12-28T15:00:00Z").due, "Due in 4 days");
assert.equal(step("2026-12-23T15:00:00Z").due, "Overdue 1 day");
assert.equal(step("2026-12-20T15:00:00Z", "Call the owner").step, "Call the owner");
assert.deepEqual([step(null).state, step(null).step, step(null).due], ["none", "No next step", null]);
assert.deepEqual([step(null, "Send terms").state, step(null, "Send terms").step], ["undated", "Send terms"]);
assert.equal(step("not a date").state, "unreadable");
assert.equal(step("2026-12-20T15:00:00Z", "Call", "Closed Won").state, "closed");
assert.equal(relativeDue(null, now), null);

// Volume input: accepts how people type money; rejects everything else; blank clears.
for (const [typed, stored] of [["42,000", "42000"], ["$42,000.50", "42000.5"], ["42k", "42000"], ["1.5M", "1500000"], [42000, "42000"], ["", null], ["  ", null], [null, null]] as const) {
  assert.deepEqual(parseMonthlyVolume(typed), { ok: true, value: stored }, String(typed));
}
for (const bad of ["-5", "abc", "4,20", "1e9", "42000 or so", "0", "2000000000", {}, true, "42.123"]) assert.equal(parseMonthlyVolume(bad).ok, false, String(bad));
assert.equal(monthlyVolumeAmount("N/A"), null);

// A rep's number wins and is labelled as such; otherwise the visitor's own answer; otherwise nothing is claimed.
assert.deepEqual(dealVolume({ totalVolume: "42000", statedVolumeBand: "under_5000" }), { kind: "monthly", label: "Monthly volume", text: "$42,000", amount: 42000 });
assert.deepEqual(dealVolume({ totalVolume: null, statedVolumeBand: "25000_99999" }), { kind: "stated", label: "Stated volume", text: "$25,000–$99,999", amount: null });
assert.equal(dealVolume({ totalVolume: "", statedVolumeBand: "invented_code" }).text, "Not recorded");
assert.equal(dealVolume({ totalVolume: "0" }).text, "Not recorded", "zero is not a measured volume");

// Totals name what they could not count.
assert.deepEqual(dealVolumeTotals([{ totalVolume: "10000" }, { totalVolume: null }, { totalVolume: "5000" }, { totalVolume: "" }, { totalVolume: "1" }]),
  { deals: 5, withVolume: 3, withoutVolume: 2, total: 15001, label: "5 deals, 2 without volume" });
assert.deepEqual([dealVolumeTotals([{}, {}]).total, compactMoney(dealVolumeTotals([{}]).total)], [null, "—"]);
assert.equal(dealVolumeTotals([{ totalVolume: "5" }]).label, "1 deal");

// Won deals missing an owner or company, and the single warning.
assert.deepEqual(wonDealGaps({ pipeline: "sales", stage: "Closed Won", owner: null, companyId: null }), ["owner", "company"]);
assert.deepEqual(wonDealGaps({ pipeline: "sales", stage: "Closed Won", owner: "a@b.test", companyId: 4 }), []);
assert.deepEqual(wonDealGaps({ pipeline: "onboarding", stage: "Closed Won", owner: null, companyId: null }), []);
assert.match(wonGapMessage({ owner: "a@b.test", companyId: null })!, /cannot start until this deal has a linked company\. Add it here/);
assert.match(wonGapMessage({ owner: null, companyId: null })!, /an owner and a linked company\. Add them here/);
assert.equal(wonGapMessage({ owner: "a@b.test", companyId: 1 }), null);
assert.equal(dealWarning({ stage: "New Lead", owner: null }), "No owner");
assert.equal(dealWarning({ stage: "Closed Lost", owner: null }), null);
const idleAt = new Date("2026-12-24T12:00:00Z");
assert.equal(dealIdleDays({ stage: "Proposal Sent", updatedAt: "2026-12-10T12:00:00Z" }, idleAt), 14);
assert.equal(dealIdleDays({ stage: "Proposal Sent", updatedAt: "2026-12-11T12:00:00Z" }, idleAt), null);
assert.equal(dealIdleDays({ stage: "Closed Won", updatedAt: "2026-01-01T12:00:00Z" }, idleAt), null);
assert.equal(dealSummary({ stage: "Closed Won", owner: "a@b.test", companyId: null }, now).warning, "Won without a linked company");

// The handoff checklist and manager review stay out of early deals.
assert.deepEqual(["New Lead", "Call Booked", "Verbal Commit", "Closed Won"].map((stage) => showsHandoffReview({ stage })), [false, false, false, true]);
assert.deepEqual(["New Lead", "Proposal Sent", "Verbal Commit", "Promise to Submit", "Closed Lost"].map((stage) => showsManagerReview({ stage })), [false, false, true, true, false]);

// Match all / match any.
const isSales = (d: { pipeline?: string | null }) => d.pipeline === "sales", noOwner = (d: { owner?: string | null }) => !d.owner;
assert.equal(matchesDealFilters({ pipeline: "sales", owner: "x" }, [isSales, noOwner], "all"), false);
assert.equal(matchesDealFilters({ pipeline: "sales", owner: "x" }, [isSales, noOwner], "any"), true);
assert.equal(matchesDealFilters({}, [], "any"), true);

// Saved views: older views still open, the new keys are accepted, anything else is still refused.
const view = (filters: unknown) => savedView.safeParse({ entityType: "deal", filters }).success;
assert.equal(view({ showArchived: "false", verticalFilter: "all", offerPathFilter: "all", repEmailFilter: "all", showUnassignedOnly: false, hideEmptyStages: false, viewMode: "list" }), true);
assert.equal(view({ match: "any", noFollowUpOnly: true, missingRecordOnly: false, volumeFilter: "missing" }), true);
assert.equal(view({ match: "none" }), false);
assert.equal(view({ sql: "1=1" }), false);

console.log("deal summary: owner, next step, volume, gaps, stage gating and filter matching passed");
