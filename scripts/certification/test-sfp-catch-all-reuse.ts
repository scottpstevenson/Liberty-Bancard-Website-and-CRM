/** The South Florida validation path: a catch-all answer is labelled, held for review, and not bought twice. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "catch-all reuse", requireRedis: false });
Object.assign(process.env, { VG_PROVIDER_DENY_MODE: "1", FREE_DISCOVERY_VALIDATION_PROMOTION_ENABLED: "true" });
applyCertificationProviderDenyBoundary({ fatal: true });
// The deny boundary clears provider settings; the stub still has to pass the real reservation steps.
Object.assign(process.env, { CRO03_PROVIDER_TRANSPORT_ENABLED: "true", ZEROBOUNCE_API_KEY: "disposable-fake-key" });
const { db } = await import("../../server/db");
const { labelZeroBounceResult } = await import("../../shared/email-check-labels");
const { ensureProgram, setProgramActivation } = await import("../../server/services/cro03/south-florida-prospecting");
const { previewSfpValidation, executeSfpValidation } = await import("../../server/services/cro03/sfp-validation");
const { recordEmailCheckResult } = await import("../../server/services/email-check-results");
const { seal } = await import("../../server/services/cro03/candidate-evidence-service");
const { authorizePaidBudget, MI09_PAID_BUDGET_TYPED_CONFIRMATION } = await import("../../server/services/mi09-pilot-authority");
const { prepareSelectedTargets } = await import("../fixtures/prepare-selected-validation-recipients");
const rows = (r: any): any[] => r?.rows ?? r ?? [];
const run = `catchall-${randomUUID().slice(0, 8)}`, actor = `cert:${run}`;
await (await import("../helpers/sfp-runtime-test-identity")).selectSfpRuntimeTestRelease(actor);
(await import("node:child_process")).execSync("npx tsx scripts/seed-mi09-pricing.ts --apply --confirm-env=test", { stdio: "pipe", env: process.env });
const program = await ensureProgram({ createdBy: actor });
await setProgramActivation({ active: true, actorId: actor });
await authorizePaidBudget({ authorizedBy: actor, typedConfirmation: MI09_PAID_BUDGET_TYPED_CONFIRMATION });
await db.execute(sql`UPDATE provider_controls SET enabled=TRUE,circuit_state='closed',local_budget_units=1000000 WHERE provider=${"zerobounce"}`);

async function business(name: string) {
  const key = `${run}-${name}`, email = `info@${key}.test`;
  const id = Number(rows(await db.execute(sql`INSERT INTO businesses (canonical_name,normalized_name,vertical,state,record_class)
    VALUES (${key},${key},'Med Spa','FL','canonical') RETURNING id`))[0].id);
  await db.execute(sql`INSERT INTO business_locations (business_id,county_fips) VALUES (${id},'12086')`);
  const generationId = rows(await db.execute(sql`INSERT INTO free_discovery_generations (run_key,actor_id,purpose,reason,state)
    VALUES (${key},${actor},'email_discovery','certification','running') RETURNING id`))[0].id;
  const sealed = seal("email", email);
  await db.execute(sql`INSERT INTO free_discovery_candidates (generation_id,business_id,field,subject_type,domain,source,attribution_scope,disposition,
      confidence,envelope_ciphertext,envelope_nonce,envelope_tag,envelope_key_version,normalized_value_hash,masked_value)
    VALUES (${generationId}::uuid,${id},'email','business',${`${key}.test`},'cert-seed','role','staged',90,
      ${sealed.ciphertext},${sealed.nonce},${sealed.tag},1,${sealed.normalizedValueHash},${sealed.maskedValue})`);
  return { id, email };
}
let calls = 0;
async function validate(name: string, businessId: number) {
  const id = randomUUID(), hash = createHash("sha256").update(id).digest("hex");
  await db.execute(sql`INSERT INTO sfp_cohort_runs (id,program_id,idempotency_key,status,cohort_size,cohort_hash,release_sha,actor_id,cohort_state,request_hash,config_hash)
    VALUES (${id}::uuid,${program.id}::uuid,${`${run}-${name}`},'freezing',1,${hash},${"0".repeat(40)},${actor},'freezing',${hash},${hash})`);
  await db.execute(sql`INSERT INTO sfp_cohort_members (cohort_run_id,business_id,roi_score,geography_class,geography_source,county_fips,vertical)
    VALUES (${id}::uuid,${businessId},50,'verified','fips','12086','Med Spa')`);
  await db.execute(sql`INSERT INTO sfp_cohort_decisions (cohort_run_id,business_id,disposition,geography_class,geography_source,vertical,roi_score,selected)
    VALUES (${id}::uuid,${businessId},'selected','verified','fips','Med Spa',50,TRUE)`);
  await db.execute(sql`UPDATE sfp_cohort_runs SET status='frozen',cohort_state='frozen',frozen_at=NOW() WHERE id=${id}::uuid`);
  await prepareSelectedTargets(id, actor);
  const preview = await previewSfpValidation(id);
  assert.ok(preview.gateOpen, String(preview.gateBlockedReason));
  await executeSfpValidation(id, { idempotencyKey: `${run}-validate-${name}`, snapshotHash: preview.snapshotHash, actorId: actor, maxValidations: 25,
    mxCheck: async () => "ok",
    zbTransport: (async () => { calls++; return { status: "unverified", providerStatus: "catch-all", subStatus: null, label: labelZeroBounceResult("catch-all"), outcome: "completed" }; }) as any });
  return rows(await db.execute(sql`SELECT status,zb_outcome,validation_operation_id,reused_from_operation_id FROM sfp_outreach_eligibility
    WHERE cohort_run_id=${id}::uuid AND business_id=${businessId}`))[0];
}
const first = await validate("first", (await business("first")).id);
assert.deepEqual([first.status, first.zb_outcome, calls], ["catch_all_review", "catch-all", 1], "a catch-all is held for review, not recorded as unknown");
assert.deepEqual(rows(await db.execute(sql`SELECT label,provider_status FROM email_check_results`)), [{ label: "catch_all", provider_status: "catch-all" }]);

// The same address was already answered through another path.
const known = await business("known");
const operationId = rows(await db.execute(sql`INSERT INTO provider_operations (provider,operation_type,purpose,idempotency_key,actor_type,target_fingerprint,state,billing_state)
  VALUES ('zerobounce','email_validation','marketing_outreach',${run},'system',${run},'completed','committed') RETURNING id`))[0].id;
await recordEmailCheckResult({ operationId, emailTokenHash: createHash("sha256").update(known.email).digest("hex"), label: "catch_all" });
const second = await validate("second", known.id);
assert.deepEqual([second.status, second.zb_outcome, calls], ["catch_all_review", "catch-all", 1], "a known catch-all is not bought again");
assert.equal(second.reused_from_operation_id, operationId);
console.log("South Florida catch-all: labelled, held for review, bought once");
process.exit(0);
