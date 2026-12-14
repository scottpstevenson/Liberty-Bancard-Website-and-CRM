#!/usr/bin/env tsx
import {
  applyCertificationProviderDenyBoundary,
  getBlockedCertificationNetworkAttemptCount,
  installCertificationLocalAiConstructorEnvironment,
} from "./certification-provider-deny";

applyCertificationProviderDenyBoundary({ fatal: true });
installCertificationLocalAiConstructorEnvironment();
const providerAttemptWatchdog = setInterval(() => {
  if (getBlockedCertificationNetworkAttemptCount() > 0) {
    console.error("Certification server attempted a blocked external-provider request.");
    process.exit(70);
  }
}, 100);
providerAttemptWatchdog.unref();

// The certification profile leaves general startup seeds and workers off. Seed
// only the missing compatibility switches in its owned test database.
const { assertDisposableTestInfrastructure } = await import("./test-infrastructure-guard");
await assertDisposableTestInfrastructure({ operation: "Certification legacy pause defaults" });
const { seedMissingLegacyPauseSettings } = await import("../server/services/legacy-pause-defaults");
await seedMissingLegacyPauseSettings();

await import("../server/index");
