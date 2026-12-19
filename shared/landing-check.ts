// Temporary operational counters. Never persist query strings or identifiers.
export const expires = Date.parse("2026-12-23T05:00:00Z");
export const stages = ["boot","allowed","restricted","policyFallback","unsafeUrl","missingPixel","sdkLoaded","sdkError","queued","resource","pageHidden"] as const;
export type Stage = typeof stages[number];
export function landingGroup(path: string, search: string) {
  if (Date.now() >= expires || path !== "/payment-processing") return;
  const p = new URLSearchParams(search);
  if (p.get("utm_medium") === "paid_social" && /^(ig|fb|an|msg|facebook|instagram|meta)$/.test(p.get("utm_source") || ""))
    return p.get("fbclid") ? "paidClick" : "paidTag";
  if (p.get("fbclid")) return "clickOnly";
}
