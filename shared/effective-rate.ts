/** The one sum on /estimate: total fees divided by settled card sales. Shared by the page and its server document. */
export const ESTIMATE_COPY = {
  h1: "See your effective card processing rate.",
  intro: "Enter one month of card sales and the total fees you paid. Your rate appears as you type, before you send us anything.",
  formula: "Total fees ÷ settled card sales = effective rate",
  example: "Example: $450 in fees on $18,000 of card sales is a 2.5% effective rate. This is an illustration, not a quote.",
  assumptions: "Use the same month for both numbers, and count every fee on the statement: percentage, per-transaction, monthly and equipment charges.",
  terms: "This is your own arithmetic, not a Liberty quote or a promise of savings. Your actual pricing and funding terms depend on approval, card mix, volume and the written agreement.",
  submit: "Request a rate review",
} as const;

export type EffectiveRate = { kind: "empty" } | { kind: "check" } | { kind: "rate"; percent: string; sales: string; fees: string };

const dollars = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function effectiveRate(salesInput: string, feesInput: string): EffectiveRate {
  if (!salesInput.trim() || !feesInput.trim()) return { kind: "empty" };
  const sales = Number(salesInput), fees = Number(feesInput);
  // Fees above a quarter of sales almost always mean the two numbers were swapped or cover different months.
  if (!Number.isFinite(sales) || !Number.isFinite(fees) || sales <= 0 || fees < 0 || fees > sales / 4) return { kind: "check" };
  return { kind: "rate", percent: `${((fees / sales) * 100).toFixed(2)}%`, sales: dollars(sales), fees: dollars(fees) };
}
