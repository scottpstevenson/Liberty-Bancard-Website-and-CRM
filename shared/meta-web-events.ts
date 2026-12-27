// Explicit, exact paths only. Never infer public eligibility from a URL prefix.
export const originalMetaPaths = new Set([
  "/payment-processing",
  "/free-smart-terminal",
  "/restaurant-payment-review",
  "/offers/auto-repair",
  "/offers/restaurants",
]);
export const metaWebPaths = new Set([
  ...originalMetaPaths,
  "/about-contact",
  "/get-started",
  "/estimate",
  "/free-analysis",
]);
export const metaConsentVersion = "2026-12-26.1";
