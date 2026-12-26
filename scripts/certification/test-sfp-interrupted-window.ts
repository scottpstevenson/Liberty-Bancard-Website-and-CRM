#!/usr/bin/env tsx
/**
 * Run ONLY on a disposable migrated DB. A classification batch that stopped partway (a restart, a lost lease) must be
 * picked up again with the businesses that are left, not refused forever as a mismatched replay of the first attempt.
 * No network, no provider spend.
 */
import assert from "node:assert/strict";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

await assertDisposableTestInfrastructure({ operation: "SFP interrupted window certification", requireRedis: false });
process.env.CRO03_PROVIDER_TRANSPORT_ENABLED = "false";
const { pool } = await import("../../server/db");
const { startSfpFreeClassificationContinuation, getSfpFreeClassificationContinuation, processSfpFreeClassificationTick } =
  await import("../../server/services/cro03/sfp-free-classification-continuation");

const programId = String((await pool.query(`
  INSERT INTO sfp_programs (name,county_fips,vertical_ids,max_cohort_size,policy_version,taxonomy_version,is_active,created_by)
  VALUES ('interrupted-window',ARRAY['12086'],ARRAY['Construction/Trades/Home Services'],25,62,2,true,'disposable-cert') RETURNING id`)).rows[0].id);
const ids: number[] = [];
for (let n = 0; n < 6; n++) {
  ids.push(Number((await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,status,record_class,city,state,postal_code,website_domain)
    VALUES ($1,$1,'active','canonical','Miami','FL','33130',$2) RETURNING id`, [`Interrupted Window ${n}`, `interrupted-${n}.example.test`])).rows[0].id));
}
await startSfpFreeClassificationContinuation(programId);
await pool.query(`UPDATE sfp_free_classification_continuations SET high_water_business_id=$2 WHERE program_id=$1`, [programId, ids[0] - 1]);
const evidenceCount = async () => Number((await pool.query(
  `SELECT count(*) AS n FROM sfp_classification_evidence WHERE policy_version=62 AND business_id=ANY($1::int[])`, [ids])).rows[0].n);

// First attempt: another worker takes the run over partway, which is what a restart looks like to this one.
let reads = 0;
const interrupted = async () => {
  if (++reads === 4) await pool.query(`UPDATE sfp_classification_runs SET claim_token=gen_random_uuid() WHERE program_id=$1`, [programId]);
  return { error: "not_found" } as any;
};
await assert.rejects(processSfpFreeClassificationTick(programId, { bridgeDeps: { extractWebsiteEvidence: interrupted } as any }));
const before = await evidenceCount();
assert.ok(before > 0 && before < ids.length, `the first attempt stopped partway (${before} of ${ids.length})`);
await pool.query(`UPDATE sfp_classification_runs SET lease_expires_at=NOW()-INTERVAL '1 minute' WHERE program_id=$1`, [programId]);

// Next scheduled run: finishes the rest and moves on.
const notFound = { bridgeDeps: { extractWebsiteEvidence: async () => ({ error: "not_found" }) } as any };
const retry = await processSfpFreeClassificationTick(programId, notFound);
assert.equal(retry.claimed, true);
assert.equal(retry.scanned, ids.length - before, "only the businesses that were left are read again");
assert.equal(await evidenceCount(), ids.length, "every business in the batch has exactly one result");
const after = await getSfpFreeClassificationContinuation(programId);
assert.equal(Number(after.high_water_business_id), ids[ids.length - 1], "the pass moved past the interrupted batch");
assert.equal(after.last_error, null);
assert.equal((await processSfpFreeClassificationTick(programId, notFound)).state, "completed", "the pass can finish");

console.log("PASS: an interrupted classification batch is finished on the next run");
await pool.end();
process.exit(0);
