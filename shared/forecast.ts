import { businessMonth, shiftMonth } from "./business-periods";

/** Chance of closing used by the forecast, by stage. A sales stage without its own figure counts at 10%. */
export const FORECAST_STAGE_CHANCE: Record<string, number> = {
  "New Lead": 0.1, "Statement Received": 0.25, "Review In Progress": 0.4,
  "Call Booked": 0.5, "Proposal Sent": 0.6, "Negotiation / Follow-Up": 0.75, "Verbal Commit": 0.9,
};
const CLOSED_OR_PARKED = new Set(["Closed Won", "Closed Lost", "Nurture / Not Now"]);
const chance = (stage: string) => FORECAST_STAGE_CHANCE[stage] ?? 0.1;

export type ForecastDeal = { id: number; stage: string; name: string | null; profit: number | null; volume: number | null; /** Business day, YYYY-MM-DD */ followUp: string | null };
/** A total and how many deals it could not include, so an unknown amount is never read as zero. */
export type KnownTotal = { amount: number | null; missing: number };
const total = (values: Array<number | null>): KnownTotal => {
  const known = values.filter((v): v is number => v !== null);
  return { amount: known.length ? known.reduce((a, b) => a + b, 0) : null, missing: values.length - known.length };
};
const weighted = (d: ForecastDeal) => d.profit === null ? null : d.profit * chance(d.stage);

export function buildForecast(all: ForecastDeal[], now: Date) {
  const open = all.filter(d => !CLOSED_OR_PARKED.has(d.stage));
  const month = businessMonth(now);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i));
  const stages = [...new Set(open.map(d => d.stage))].sort((a, b) => chance(b) - chance(a) || a.localeCompare(b));
  return {
    asOf: now.toISOString(),
    openDeals: open.length,
    monthlyProfit: total(open.map(d => d.profit)),
    weightedProfit: total(open.map(weighted)),
    /** Earlier follow-up dates are overdue; they are reported apart, not folded into this month. */
    overdueFollowUps: open.filter(d => d.followUp && d.followUp.slice(0, 7) < month).length,
    noFollowUp: open.filter(d => !d.followUp).length,
    months: months.map(m => { const rows = open.filter(d => d.followUp?.startsWith(m)); return { month: m, deals: rows.length, weighted: total(rows.map(weighted)) }; }),
    stages: stages.map(stage => {
      const rows = open.filter(d => d.stage === stage);
      return { stage, deals: rows.length, chance: chance(stage), volume: total(rows.map(d => d.volume)), profit: total(rows.map(d => d.profit)), weighted: total(rows.map(weighted)) };
    }),
    topDeals: open.filter(d => d.profit !== null).sort((a, b) => b.profit! - a.profit! || a.id - b.id).slice(0, 10),
  };
}
export type Forecast = ReturnType<typeof buildForecast>;
