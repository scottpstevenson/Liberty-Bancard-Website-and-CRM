/** Draft settings save through the existing versioned command only, and never change status, limits, approval or packages. */
import assert from "node:assert/strict";
import { draftSettingsPatch } from "../client/src/components/communications/CampaignDraftSettings";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { routeApp } from "./fixtures/route-app";

applyCertificationProviderDenyBoundary({ fatal: true });
let checks = 0;
const eq = (actual: unknown, expected: unknown, what: string) => { assert.deepEqual(actual, expected, what); checks++; };
const ok = (value: unknown, what: string) => { assert.ok(value, what); checks++; };

const before = { name: "Spring", description: "", industries: ["Restaurant"], scores: ["hot"], readiness: "", aiPersonalization: true };
eq(draftSettingsPatch(before, before), { patch: {} }, "Nothing changed, nothing to save");
eq(draftSettingsPatch(before, { ...before, name: " Summer ", readiness: "60" }), { patch: { name: "Summer", readinessThreshold: 60 } }, "Only changed settings are sent");
eq(draftSettingsPatch({ ...before, readiness: "60" }, before), { patch: { readinessThreshold: null } }, "Clearing the readiness score clears it");
for (const bad of [{ ...before, name: "  " }, { ...before, readiness: "101" }, { ...before, readiness: "high" }]) ok("problem" in draftSettingsPatch(before, bad), "An invalid setting explains itself instead of being sent");

const h = await routeApp(async (app) => (await import("../server/routes/campaigns")).registerCampaignsRoutes(app));
const one = async (text: string, values: unknown[] = []) => (await h.pool.query(text, values)).rows[0];
const row = (id: number) => one("SELECT name,status,daily_send_limit,readiness_threshold,content_revision,approved_revision FROM campaigns WHERE id=$1", [id]);
try {
  const draft = await one("INSERT INTO campaigns(name,status,daily_send_limit,created_by,content_revision,approved_revision) VALUES($1,'draft',25,$2,3,3) RETURNING id", [`${h.prefix} draft`, h.userId("manager")]);
  const saved = await h.request("manager", "PUT", `/api/campaigns/${draft.id}`, { name: `${h.prefix} renamed`, readinessThreshold: 55, expectedContentRevision: 3 });
  eq(saved.status, 200, saved.text);
  eq(await row(draft.id), { name: `${h.prefix} renamed`, status: "draft", daily_send_limit: 25, readiness_threshold: 55, content_revision: 4, approved_revision: null }, "The draft changes, its approval is cleared, and its status and daily limit do not move");
  const stale = await h.request("admin", "PUT", `/api/campaigns/${draft.id}`, { name: "Overwrite", expectedContentRevision: 3 });
  eq([stale.status, (await row(draft.id)).name], [409, `${h.prefix} renamed`], "A save against an older version is refused and writes nothing");
  ok(/changed this draft/.test(stale.body.message), "The refusal says why in plain words");
  eq((await h.request("manager", "PUT", `/api/campaigns/${draft.id}`, { status: "active" })).status, 400, "Status is not a setting");
  for (const role of ["agent", "merchant", "partner"] as const) eq((await h.request(role, "PUT", `/api/campaigns/${draft.id}`, { name: "No" })).status, 403, `${role} cannot edit a campaign`);
  const paused = await one("INSERT INTO campaigns(name,status,created_by) VALUES($1,'paused',$2) RETURNING id", [`${h.prefix} paused`, h.userId("manager")]);
  eq((await h.request("manager", "PUT", `/api/campaigns/${paused.id}`, { name: "No" })).status, 409, "Only drafts can be edited");

  // A first-generation package can be read for its type, but not edited in place.
  const { getPackageEditState, publishPackageContent } = await import("../server/services/cro03/sfp-package-content-publish");
  const sequence = await one("INSERT INTO follow_up_sequences(name,status,trigger_type) VALUES($1,'paused','manual') RETURNING id", [`${h.prefix} sequence`]);
  await one("UPDATE sfp_campaign_package_versions SET lifecycle_state='superseded' WHERE package_key='sfp.restaurant.v1' AND lifecycle_state='current' RETURNING id");
  const pack = await one(`INSERT INTO sfp_campaign_package_versions(package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id)
    VALUES('sfp.restaurant.v1','Restaurant',$1,'x',$2,'x','fixture','fixture','current','fixture') RETURNING id`, [draft.id, sequence.id]);
  const state = await getPackageEditState("sfp.restaurant.v1");
  ok(state && !state.editable && state.refusals.some((reason) => reason.includes("future revision")), "A first-generation package opens read-only and points to a future revision");
  eq(await getPackageEditState("sfp.unknown.v1"), null, "An unknown package is not found");
  const publish = await publishPackageContent({ packageKey: "sfp.restaurant.v1", touches: [] } as never).then(() => "published", (error) => error.code);
  eq(publish, "PACKAGE_UNKNOWN", "In-place publication still refuses it");
  const pinned = await h.request("admin", "PUT", `/api/campaigns/${draft.id}`, { name: "No" });
  eq([pinned.status, pinned.body.code], [409, "pinned_package_content"], "A campaign in a current package cannot be edited on its own");
  await h.pool.query("DELETE FROM sfp_campaign_package_versions WHERE id=$1", [pack.id]).catch(() => {});
  console.log(`PASS ${checks} campaign draft setting checks`);
} finally { await h.close(); }
process.exit(0);
