/**
 * Database lookups that take a list, run with none, one and several values. Drizzle turns a plain JS array in a sql`` template
 * into ($1, $2), which PostgreSQL cannot read as an array; sql.param() sends the array itself.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { routeApp } from "./fixtures/route-app";

const h = await routeApp(async (app) => {
  (await import("../server/routes/pilot-preview")).registerPilotPreviewRoutes(app);
  (await import("../server/services/field-sales-rollback")).registerFieldSalesRollbackRoutes(app);
});
const q = async (text: string, params: unknown[] = []) => (await h.pool.query(text, params)).rows;
const failures: string[] = [];
const check = async (label: string, run: () => Promise<void>) => {
  try { await run(); console.log(`PASS ${label}`); } catch (error: any) { failures.push(label); console.error(`FAIL ${label}: ${error?.cause?.message ?? error?.message}`); }
};

try {
  const reps = [h.userId("agent"), h.userId("other")];
  for (const role of ["agent", "other"] as const) await q("INSERT INTO agents(user_id, first_name, last_name, email, status) VALUES($1, 'Pat', 'Rep', $2, 'active')", [h.userId(role), h.email(role)]);
  const places: number[] = [], people: number[] = [];
  for (const name of ["Harbor Cafe", "Palm Grocer"]) {
    const [place] = await q("INSERT INTO businesses(canonical_name, normalized_name, record_class, street_address) VALUES($1, lower($1), 'canonical', '1 Main St') RETURNING id", [name]);
    const [person] = await q("INSERT INTO contacts(phone, first_name, last_name, email, business_id, assigned_to, vertical, email_status) VALUES('3055550199', 'Dana', 'Whitlock', $1, $2, $3, $4, 'valid') RETURNING id",
      [`${randomUUID()}@merchant.invalid`, place.id, h.email("agent"), name]);
    places.push(place.id); people.push(person.id);
  }

  for (const count of [1, 2]) for (const role of ["admin", "manager"] as const) await check(`pilot preview as ${role} with ${count} of each`, async () => {
    const body = { repUserIds: reps.slice(0, count), contactIds: people.slice(0, count), locationIds: places.slice(0, count) };
    const response = await h.request(role, "POST", "/api/pilot-preview/sales-rep-ops", body);
    assert.equal(response.status, 200, response.text);
    assert.deepEqual(response.body.verdictSummary.buckets, { accepted: count * 3 });
    const [row] = await q("SELECT rep_user_ids, candidate_contact_ids, candidate_location_ids FROM sales_rep_pilot_previews WHERE preview_fingerprint=$1", [response.body.previewFingerprint]);
    assert.deepEqual(row, { rep_user_ids: [...body.repUserIds].sort(), candidate_contact_ids: body.contactIds, candidate_location_ids: body.locationIds });
  });
  await check("pilot preview with reps only", async () => {
    const response = await h.request("admin", "POST", "/api/pilot-preview/sales-rep-ops", { repUserIds: reps, contactIds: [], locationIds: [] });
    assert.equal(response.status, 200, response.text);
    assert.equal((await q("SELECT 1 FROM sales_rep_pilot_previews WHERE preview_fingerprint=$1", [response.body.previewFingerprint])).length, 1);
  });
  await check("a manager still cannot preview another rep's contact", async () => {
    const body = { repUserIds: [reps[1]], contactIds: people, locationIds: [] };
    assert.equal((await h.request("manager", "POST", "/api/pilot-preview/sales-rep-ops", body)).status, 403);
  });

  for (const count of [1, 2]) await check(`route release and cancel for ${count} rep(s) leave other reps alone`, async () => {
    await q("DELETE FROM field_route_stops"); await q("DELETE FROM field_routes");
    for (const rep of [...reps, h.userId("manager")]) {
      const [route] = await q("INSERT INTO field_routes(rep_user_id, route_date, policy_version) VALUES($1, '2026-12-25', 'test') RETURNING id", [rep]);
      await q("INSERT INTO field_route_stops(route_id, business_id, contact_id, planned_order, record_fingerprint, status) VALUES($1, $2, $3, 1, 'test', 'claimed')", [route.id, places[0], people[0]]);
    }
    const body = { pilotRepUserIds: reps.slice(0, count) };
    assert.equal((await h.request("admin", "POST", "/api/admin/field-sales/release-claims", body)).body.releasedCount, count);
    assert.equal((await h.request("admin", "POST", "/api/admin/field-sales/cancel-routes", body)).body.cancelledCount, count);
    assert.equal((await q("SELECT 1 FROM field_routes WHERE status='open'")).length, 3 - count);
  });

  const { storage } = await import("../server/storage");
  for (const verticals of [[], ["Harbor Cafe"], ["Harbor Cafe", "Palm Grocer"]]) await check(`campaign readiness counts for ${verticals.length} vertical(s)`, async () => {
    const counts = await storage.getReadinessCategoryBreakdown({ verticals, readinessThreshold: 50, readinessModelVersion: 1 });
    assert.equal(counts.nullScore, verticals.length || people.length);
  });

  const { readCandidateEvidence } = await import("../server/services/cro03/candidate-evidence-service");
  for (const dispositions of [undefined, [], ["staged"]]) await check(`paid lookup evidence for ${dispositions ? dispositions.length : "the default"} status(es)`, async () => {
    assert.deepEqual(await readCandidateEvidence(randomUUID(), { dispositions }), []);
  });

  const pilot = await import("../server/services/mi09-pilot-authority");
  await check("pricing records linked to a policy", async () => {
    assert.deepEqual(await pilot.linkPricingArtifactsToPolicy([randomUUID(), randomUUID()], randomUUID()), { updated: 0 });
    assert.deepEqual(await pilot.linkPricingArtifactsToPolicy([randomUUID()], randomUUID()), { updated: 0 });
  });
  await check("paid pilot pricing check", async () => {
    Object.assign(process.env, { SERPER_API_KEY: "placeholder", APOLLO_API_KEY: "placeholder" });
    await assert.rejects(pilot.createPilotDefinition({ level: 2, countyScope: [], verticalScope: [], sourceAdapterFilter: [], maxCohortSize: 1, enrichmentRecipeVersion: "test",
      paidProvidersAllowed: { serper: true, apollo: true }, stopConditionThresholds: {} } as any), /provider_pricing_artifact_missing:serper,apollo/);
  });
  assert.deepEqual(failures, [], "every list lookup works");
} finally { await h.close(); }
