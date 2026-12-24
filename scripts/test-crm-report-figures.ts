/** Figures shown on reports: business time, unknown amounts, small samples and likely duplicates. No server, no database. */
import assert from "node:assert/strict";
import { businessMonth, businessWeekStartDay, monthStart, shiftDay, shiftMonth } from "../shared/business-periods";
import { buildForecast, type ForecastDeal } from "../shared/forecast";
import { comparableMonthWindows } from "../shared/metric-contract";
import { reportPopulationCsv } from "../shared/department-report";
import { winRateDisplay } from "../shared/win-rate";
import { centsAmount, monthLabel, recordedAmount, recordedFigure } from "../client/src/lib/recorded-amount";
import { plainError } from "../client/src/lib/report-error";

process.env.DATABASE_URL ??= "postgres://unused:unused@127.0.0.1:1/unused"; // never connected: only pure functions are called
const { businessNameKey, likelyDuplicateOnboardings } = await import("../server/services/portfolio-eligibility");

// Business time: 02:00 UTC on December 1 is still November in New York, in either clock season.
assert.equal(businessMonth(new Date("2026-12-01T02:00:00Z")), "2026-11");
assert.equal(shiftMonth("2026-01", -1), "2025-12");
assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
assert.equal(monthStart("2026-12").toISOString(), "2026-12-01T05:00:00.000Z");
assert.equal(monthStart("2026-07").toISOString(), "2026-07-01T04:00:00.000Z");
assert.equal(businessWeekStartDay(new Date("2026-12-28T03:00:00Z")), "2026-12-21", "Sunday evening belongs to the week before");
const windows = comparableMonthWindows(new Date("2026-03-31T12:00:00Z"));
assert.equal(windows.currentFrom, "2026-03-01T05:00:00.000Z");
assert.equal(windows.previousUntil, "2026-03-01T05:00:00.000Z", "a long month never reaches past the shorter one before it");
assert.equal(Date.parse(windows.currentUntil) - Date.parse(windows.currentFrom), Date.parse(windows.previousUntil) - Date.parse(windows.previousFrom));

// Small samples never become a percentage.
assert.equal(winRateDisplay(0, 0).value, "—");
assert.equal(winRateDisplay(1, 1).value, "1 of 1 closed");
assert.equal(winRateDisplay(1, 1).percent, null);
assert.equal(winRateDisplay(4, 8).value, "50%");

// Unknown amounts stay unknown, and no currency is invented.
assert.equal(recordedAmount(null), "Not recorded");
assert.equal(recordedAmount("n/a"), "Not recorded");
assert.equal(recordedAmount("1234.5"), "1,234.50");
assert.ok(!recordedFigure("1234.5").includes("$"));
assert.equal(centsAmount("125", "USD"), "$1.25");
assert.equal(centsAmount("125", null), "1.25 (currency not recorded)");
assert.equal(centsAmount(null, "USD"), "Not recorded");
assert.equal(monthLabel("2026-11"), "November 2026");

const deal = (id: number, over: Partial<ForecastDeal>): ForecastDeal => ({ id, stage: "Proposal Sent", name: null, profit: 100, volume: null, followUp: "2026-12-30", ...over });
const forecast = buildForecast([deal(1, {}), deal(2, { profit: null }), deal(3, { stage: "Closed Won" }), deal(4, { followUp: "2026-11-02" }), deal(5, { followUp: null })], new Date("2026-12-24T15:00:00Z"));
assert.equal(forecast.openDeals, 4);
assert.deepEqual(forecast.monthlyProfit, { amount: 300, missing: 1 });
assert.equal(forecast.overdueFollowUps, 1);
assert.equal(forecast.noFollowUp, 1);
assert.deepEqual(forecast.months[0], { month: "2026-12", deals: 2, weighted: { amount: 60, missing: 1 } });
assert.equal(buildForecast([deal(1, { profit: null })], new Date("2026-12-24T15:00:00Z")).monthlyProfit.amount, null, "nothing known is not zero");

// Server faults, codes and markup never reach the screen; a written reason does.
assert.equal(plainError(new Error("500: relation \"deals\" does not exist"), "Try again."), "Try again.");
assert.equal(plainError(new Error("SOME_CODE"), "Try again."), "Try again.");
assert.equal(plainError(new Error('400: {"message":"Choose a month first."}')), "Choose a month first.");

// Exports name the period in Eastern time and neutralise spreadsheet formulas.
const csv = reportPopulationCsv({ closingIds: [7, 8], definition: { from: "2026-12-01T05:00:00.000Z", to: "2026-12-24T05:00:00.000Z" } as any, asOf: "2026-12-24T15:00:00.000Z" }, { 7: { name: "=1+1", stage: "New Lead", owner: null } });
assert.match(csv, /Eastern time/);
assert.ok(!/(^|,)"?=1\+1/m.test(csv), csv);
assert.match(csv, /8,.*Not recorded/);

assert.equal(businessNameKey("Bay Cafe, LLC"), businessNameKey("BAY  CAFE"));
const onboarding = (id: number, over: object) => ({ id, name: null, stage: null, companyId: null, contactId: null, business: null, createdAt: null, ...over });
const duplicates = likelyDuplicateOnboardings([onboarding(1, { companyId: 9, business: "Bay Cafe" }), onboarding(2, { companyId: 9 }), onboarding(3, { business: "Bay Cafe Inc." }), onboarding(4, { business: "Other" }), onboarding(5, {}), onboarding(6, {})]);
assert.equal(duplicates.length, 1, "records without a business are never called duplicates");
assert.deepEqual(duplicates[0].deals.map(d => d.id), [1, 2, 3]);
console.log("PASS report figures: business time, small samples, unknown amounts, forecast, exports, plain errors and likely duplicates");
process.exit(0);
