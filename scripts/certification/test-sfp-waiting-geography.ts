#!/usr/bin/env tsx
/**
 * Run ONLY on a disposable migrated DB. Proves the sectioned lookups for businesses on a location hold pick exactly
 * the businesses the original whole-history queries picked, resume where they stopped, start from the partial index,
 * and that one failing step does not stop new businesses from being classified. No network, no provider spend.
 */
import assert from "node:assert/strict";
import { sql, type SQL } from "drizzle-orm";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

await assertDisposableTestInfrastructure({ operation: "SFP waiting geography certification", requireRedis: false });
process.env.CRO03_PROVIDER_TRANSPORT_ENABLED = "false";
const { db, pool } = await import("../../server/db");
const { findWaitingBusinesses, followupSelectionSql, recoverySelectionSql, saveWaitingCursor, waitingCursorKey } =
  await import("../../server/services/cro03/sfp-waiting-geography");
const { GEOGRAPHY_RECOVERY_RETRY_DAYS, GEOGRAPHY_RECOVERY_VERSION } = await import("../../server/services/cro03/sfp-geography-recovery");
const { startSfpFreeClassificationContinuation, processSfpFreeClassificationTick } =
  await import("../../server/services/cro03/sfp-free-classification-continuation");

const programId = String((await pool.query(`
  INSERT INTO sfp_programs (name,county_fips,vertical_ids,max_cohort_size,policy_version,taxonomy_version,is_active,created_by)
  VALUES ('waiting-geography',ARRAY['12086'],ARRAY['Construction/Trades/Home Services'],25,61,2,true,'disposable-cert') RETURNING id`)).rows[0].id);
const program = { id: programId, policy_version: 61 };
const addRun = async (policy: number, daysAgo: number) => String((await pool.query(`
  INSERT INTO sfp_classification_runs(program_id,idempotency_key,actor_id,state,max_businesses,policy_version,classifier_version,config_hash,created_at)
  VALUES ($1,$2,'cert','completed',25,$3,1,'x',NOW()-make_interval(days=>$4)) RETURNING id`,
  [programId, `waiting-${policy}-${daysAgo}`, policy, daysAgo])).rows[0].id);
const newer = await addRun(61, 10), older = await addRun(61, 30), otherPolicy = await addRun(60, 5);

// Every combination that decides selection: newest/older state, route, stamp age, state, contact, change, record class.
const ids: number[] = [];
for (let n = 0; n < 240; n++) {
  const id = Number((await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,status,record_class,state,created_at,updated_at)
    VALUES ($1,$1,'active',$2,$3,NOW()-INTERVAL '90 days',NOW()-make_interval(days=>$4)) RETURNING id`,
    [`Waiting ${n}`, n % 17 === 0 ? "unknown" : "canonical", [null, "FL", "OH", "Florida"][n % 4], n % 7 === 0 ? 0 : 80])).rows[0].id);
  ids.push(id);
  const stampDays = [null, 2, 9, null, 20][n % 5];
  const hold = (route: string, stamp: number | null) => JSON.stringify({ route, ...(n % 3 ? { geographyAliasPolicy: "florida_state_alias_v1" } : {}),
    ...(stamp === null ? {} : { geographyRecoveryVersion: GEOGRAPHY_RECOVERY_VERSION, geographyRecoveryAt: new Date(Date.now() - stamp * 86400000).toISOString() }) });
  const item = (run: string, state: string, code: string, days: number) => pool.query(
    `INSERT INTO sfp_classification_items(run_id,business_id,state,outcome_code,created_at) VALUES ($1,$2,$3,$4,NOW()-make_interval(days=>$5))`,
    [run, id, state, code, days]);
  if (n % 11 !== 0) await item(newer, n % 6 === 0 ? "completed" : "skipped",
    n % 6 === 0 ? "review_required" : n % 13 === 0 ? "excluded:dbpr" : hold(n % 8 === 0 ? "outside_territory" : "geography_review", null), 10);
  await item(older, n % 2 ? "skipped" : "completed", hold("geography_review", stampDays), 30);
  if (n % 11 === 0) await item(otherPolicy, "skipped", hold("geography_review", null), 5);
  if (n % 9 === 0) await pool.query(`INSERT INTO business_locations(business_id,city,state,created_at,updated_at)
    VALUES ($1,'Miami',$2,NOW()-INTERVAL '60 days',NOW()-make_interval(days=>$3))`, [id, n % 2 ? "Florida" : "FL", n % 4 ? 60 : 1]);
  if (n % 10 === 0) await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,company_name,record_class,business_id)
    VALUES('Test','Person',$1,'',$2,'production',$3)`, [`waiting-${n}@example.test`, `Waiting ${n}`, id]);
}

// The queries this replaced, without their LIMIT, kept here as the definition of "the right businesses".
const originalRecovery = (await pool.query(`
  WITH scoped AS (SELECT i.id,i.business_id,i.state,i.created_at,CASE WHEN left(i.outcome_code,1)='{' THEN i.outcome_code::jsonb ELSE '{}'::jsonb END AS j
      FROM sfp_classification_items i JOIN sfp_classification_runs r ON r.id=i.run_id WHERE r.program_id=$1 AND r.policy_version=61),
    latest AS (SELECT DISTINCT ON (business_id) id,business_id,state,j FROM scoped ORDER BY business_id,created_at DESC,id DESC),
    checkpoint AS (SELECT business_id,max((j->>'geographyRecoveryAt')::timestamptz) AS attempted_at FROM scoped
      WHERE j->>'geographyRecoveryVersion'=$2 GROUP BY business_id)
  SELECT l.id::text AS item_id,l.business_id FROM latest l JOIN businesses b ON b.id=l.business_id LEFT JOIN checkpoint c ON c.business_id=l.business_id
   WHERE l.state='skipped' AND l.j @> '{"route":"geography_review"}'::jsonb AND b.record_class='canonical'
     AND (c.attempted_at IS NULL OR c.attempted_at < NOW()-make_interval(days=>$3))
   ORDER BY (c.attempted_at IS NULL) DESC,EXISTS(SELECT 1 FROM contacts k WHERE k.business_id=l.business_id AND k.record_class='production') DESC,
     (upper(btrim(COALESCE(b.state,''))) IN ('','FL','FLORIDA')) DESC,c.attempted_at NULLS FIRST,l.business_id`,
  [programId, GEOGRAPHY_RECOVERY_VERSION, GEOGRAPHY_RECOVERY_RETRY_DAYS])).rows.map((r) => ({ businessId: Number(r.business_id), itemId: r.item_id }));
const originalFollowup = (await pool.query(`
  SELECT DISTINCT ON (i.business_id) i.business_id FROM sfp_classification_items i JOIN sfp_classification_runs r ON r.id=i.run_id
    JOIN businesses b ON b.id=i.business_id
    CROSS JOIN LATERAL (SELECT CASE WHEN left(i.outcome_code,1)='{' THEN i.outcome_code::jsonb ELSE '{}'::jsonb END AS j) o
   WHERE r.program_id=$1 AND r.policy_version=61 AND i.state='skipped'
     AND (o.j @> '{"route":"geography_review"}'::jsonb OR o.j @> '{"route":"outside_territory"}'::jsonb)
     AND (b.updated_at > i.created_at
       OR EXISTS (SELECT 1 FROM business_locations l WHERE l.business_id=i.business_id AND COALESCE(l.updated_at,l.created_at) > i.created_at)
       OR (o.j->>'geographyAliasPolicy' IS DISTINCT FROM 'florida_state_alias_v1' AND (upper(btrim(b.state))='FLORIDA'
         OR EXISTS (SELECT 1 FROM business_locations l WHERE l.business_id=i.business_id AND upper(btrim(l.state))='FLORIDA'))))
   ORDER BY i.business_id,i.created_at DESC`, [programId])).rows.map((r) => Number(r.business_id));
assert.ok(originalRecovery.length > 30 && originalRecovery.length < 200, `fixture exercises recovery both ways (${originalRecovery.length})`);
assert.ok(originalFollowup.length > 30 && originalFollowup.length < 200, `fixture exercises follow-ups both ways (${originalFollowup.length})`);

const select = {
  recovery: (from: number, to: number, limit: number): SQL => recoverySelectionSql(program, from, to, limit,
    { version: GEOGRAPHY_RECOVERY_VERSION, retryDays: GEOGRAPHY_RECOVERY_RETRY_DAYS }),
  followup: (from: number, to: number, limit: number): SQL => followupSelectionSql(program, from, to, limit),
};
const byId = (a: number, b: number) => a - b;

// One section covering everything gives the original order, item included.
const whole = await findWaitingBusinesses({ lookup: "recovery", program, limit: 1000, select: select.recovery });
assert.deepEqual(whole.work, originalRecovery, "same businesses, same items, same order");
assert.equal(whole.next, 0, "reaching the end starts over");

// Small sections and a small limit: runs resume where the last one stopped and one pass finds every business once.
for (const [lookup, expected] of [["recovery", originalRecovery.map((r) => r.businessId)], ["followup", originalFollowup]] as const) {
  const seen: number[] = [];
  let runs = 0;
  for (;;) {
    const run = await findWaitingBusinesses({ lookup, program, limit: lookup === "recovery" ? 10 : 3, sectionSize: 10, maxSections: 2, select: select[lookup] });
    assert.ok(run.examined <= 20, "a run examines at most its sections");
    assert.ok(run.work.length <= (lookup === "recovery" ? 10 : 3), "a run respects its limit");
    // Recovery deliberately leaves a section's lower-ranked businesses for the next pass, so a pass is repeated below.
    seen.push(...run.work.map((w) => w.businessId));
    await saveWaitingCursor(lookup, program, run.next);
    runs++;
    if (run.next === 0) break;
    assert.ok(runs < 500, "the pass ends");
  }
  assert.ok(runs > 5, `${lookup} was split across runs (${runs})`);
  assert.equal(new Set(seen).size, seen.length, `${lookup}: no business twice in a pass`);
  if (lookup === "followup") assert.deepEqual([...seen].sort(byId), expected, "followup: one pass finds every business");
  else assert.ok(seen.every((id) => expected.includes(id)) && seen.length > 0, "recovery: only eligible businesses");
}
// Nothing left behind: businesses recovery passes over come up on later passes once earlier ones are stamped.
const recovered = new Set<number>();
for (let i = 0; i < 200 && recovered.size < originalRecovery.length; i++) {
  const run = await findWaitingBusinesses({ lookup: "recovery", program, limit: 4, sectionSize: 30, maxSections: 1, select: select.recovery });
  for (const w of run.work) {
    assert.ok(!recovered.has(w.businessId), "a stamped business is not picked again");
    recovered.add(w.businessId);
    await pool.query(`UPDATE sfp_classification_items SET outcome_code=(outcome_code::jsonb||jsonb_build_object('geographyRecoveryVersion',$2::text,'geographyRecoveryAt',NOW()::text))::text WHERE id=$1`,
      [w.itemId, GEOGRAPHY_RECOVERY_VERSION]);
  }
  await saveWaitingCursor("recovery", program, run.next);
}
assert.deepEqual([...recovered].sort(byId), originalRecovery.map((r) => r.businessId).sort(byId), "recovery: later passes reach every business");

// The indexes the lookups rely on exist after migrating.
assert.equal((await pool.query(`SELECT count(*)::int n FROM pg_indexes WHERE indexname IN
  ('sfp_classification_items_waiting_idx','business_locations_business_idx','idx_contacts_business_id')`)).rows[0].n, 3);

// One failing step is logged and does not stop a new business from being classified, and its place is kept.
await saveWaitingCursor("followup", program, 0);
const fresh = Number((await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,status,record_class,city,state,postal_code)
  VALUES ('Reliable Roofing Fresh','Reliable Roofing Fresh','active','canonical','Miami','FL','33130') RETURNING id`)).rows[0].id);
await pool.query(`UPDATE sfp_programs SET name='south-florida-v1' WHERE id=$1`, [programId]);
await startSfpFreeClassificationContinuation(programId);
await pool.query(`UPDATE sfp_free_classification_continuations SET high_water_business_id=$2,stop_business_id=$3 WHERE program_id=$1`,
  [programId, fresh - 1, fresh]);
await pool.query(`CREATE FUNCTION cert_fail_followup() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.key LIKE 'sfp_waiting_geography_cursor:followup:%' THEN RAISE EXCEPTION 'cert forced failure'; END IF; RETURN NEW; END $$`);
await pool.query(`CREATE TRIGGER cert_fail_followup BEFORE INSERT OR UPDATE ON system_settings FOR EACH ROW EXECUTE FUNCTION cert_fail_followup()`);
const logged: string[] = [];
const consoleError = console.error;
console.error = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
const websiteRead = async () => ({ error: "not_found" });
let tick;
try {
  tick = await processSfpFreeClassificationTick(undefined, { bridgeDeps: { extractWebsiteEvidence: websiteRead } as any,
    geographyRecoveryDeps: { extractWebsiteEvidence: websiteRead } as any });
} finally { console.error = consoleError; }
assert.equal(tick.claimed, true, "the run carried on after the failure");
assert.equal((await pool.query(`SELECT count(*)::int n FROM sfp_classification_evidence WHERE business_id=$1`, [fresh])).rows[0].n, 1, "the new business was classified");
assert.ok(logged.some((line) => line.includes("geography follow-up failed")), "the failure was logged");
const cursor = (await db.execute(sql`SELECT value->>'businessId' AS b FROM system_settings WHERE key=${waitingCursorKey("followup", program)}`) as any).rows[0];
assert.equal(cursor.b, "0", "the failed step keeps its place");
assert.equal((await pool.query(`SELECT count(*)::int n FROM provider_operations`)).rows[0].n, 0, "no provider spend");
console.log("PASS: sectioned location-hold lookups match the original selection, resume, and fail on their own");
await pool.end();
