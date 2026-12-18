import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

// Fake transports need a current Maps quote independent of the dated vendor
// observation in the migration. Leave limits and enrichment pricing alone.
export async function seedTestMapsQuote() {
  await assertDisposableTestInfrastructure({ operation: "Synthetic Maps price fixture" });
  const { updateOutscraperMonthlyBudget } = await import("../../server/services/outscraper-monthly-budget");
  await updateOutscraperMonthlyBudget("fixture", {
    mapsQuote: {
      unitPriceMicros: 3000,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      evidence: "Synthetic Maps price for isolated fake-provider tests only",
    },
  });
}
