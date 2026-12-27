import pg from "pg";
import assert from "node:assert/strict";
import { CRM_NATIVE_ENTRY as entry } from "../server/native-objects/crm";
import catalog from "../server/native-objects/crm.generated.json";
import { preparePublishedCrm } from "../server/services/crm-publication";
import { reconcileNativeObjects } from "../server/native-objects/reconciler";
const url = new URL(process.env.TEST_DATABASE_URL!);
assert.equal(process.env.NODE_ENV,"test");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.search,"");
assert.equal(process.env.DATABASE_URL,url.href);
assert.match(url.pathname,/^\/test_crm_[a-f\d]+_test$/);
assert.equal(url.pathname.slice(1),process.env.CRM_DISPOSABLE_GUARD_DATABASE);
const client=new pg.Client({connectionString:url.href});
const run=async()=> (await reconcileNativeObjects({entries:[entry],attempts:1}))[0].status;
await client.connect();
try {
  assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name,url.pathname.slice(1));
  assert.equal((await client.query("SELECT count(*)::int AS n FROM contacts")).rows[0].n,0);
  assert.equal(await run(),"already_current");
  // Reproduce a pre-fix Publish where the wrapper and all guards exist,
  // but its renamed dependency was omitted. Preserve the existing wrapper.
  const wrapper = async () => (await client.query(
    "SELECT 'public.crm_project_local_receipt(uuid)'::regprocedure::oid AS oid"
  )).rows[0].oid;
  const original = await wrapper();
  await client.query("DROP FUNCTION public.crm_project_canonical_receipt(uuid)");
  assert.equal(await run(),"installed");
  assert.equal(await wrapper(),original);
  assert.equal(await run(),"already_current");
  await client.query("BEGIN");
  for(const t of catalog.triggers) await client.query(`DROP TRIGGER ${t.name} ON public.${t.relation}`);
  for(const f of catalog.functions) {
    const sig=(await client.query("SELECT oid::regprocedure::text AS name FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=$1",[f.name])).rows[0].name;
    await client.query("DROP FUNCTION "+sig);
  }
  // Simulate a schema-only publication with empty reference tables.
  await client.query("TRUNCATE crm_movement_baseline_progress,crm_movement_coverage,crm_attribution_coverage,crm_inbox_backfill_progress");
  const deal = (await client.query("INSERT INTO deals(stage) VALUES('New Lead') RETURNING id")).rows[0].id;
  await client.query("COMMIT");
  await client.query("ALTER TABLE contacts RENAME COLUMN edit_version TO absent_fixture");
  assert.equal(await run(),"prerequisites_missing");
  await client.query("ALTER TABLE contacts RENAME COLUMN absent_fixture TO edit_version");
  await client.query("BEGIN; LOCK TABLE contacts IN ACCESS EXCLUSIVE MODE");
  assert.equal(await run(),"failed");
  await client.query("ROLLBACK");
  const results=await Promise.all([run(),run()]);
  assert.equal(results.filter(s=>s==="installed").length,1);
  assert(results.every(s=>["installed","already_current","skipped_locked"].includes(s)));
  assert.equal(await run(),"already_current");
  // Between trigger installation and the initial reporting boundary, the
  // old replica may still accept edits. The baseline must include them.
  await client.query("UPDATE deals SET stage='Review In Progress' WHERE id=$1",[deal]);
  await preparePublishedCrm(client);
  assert.equal((await client.query("SELECT after_state->>'stage' AS stage FROM crm_deal_movements WHERE deal_id=$1 AND event_kind='baseline'",[deal])).rows[0]?.stage,"Review In Progress");
  const counts = async()=> (await client.query(`SELECT m.started_at::text, p.complete,
    (SELECT count(*)::int FROM crm_attribution_coverage) AS attribution,
    (SELECT count(*)::int FROM crm_inbox_backfill_progress) AS sources
    FROM crm_movement_baseline_progress p CROSS JOIN crm_movement_coverage m`)).rows;
  const first = await counts();
  assert.equal(first.length,1);
  assert.equal(first[0].complete,true);
  assert.equal(first[0].sources,3);
  assert.equal(first[0].attribution,1);
  await client.query("DELETE FROM crm_inbox_backfill_progress WHERE source='site'");
  await preparePublishedCrm(client);
  assert.deepEqual(await counts(),first);
  await client.query("ALTER TABLE contacts DISABLE TRIGGER crm_contact_edit_version");
  assert.equal(await run(),"drift_refused");
  await client.query("ALTER TABLE contacts ENABLE TRIGGER crm_contact_edit_version");
  assert.equal(await run(),"already_current");
  await client.query("DELETE FROM crm_movement_coverage");
  await assert.rejects(preparePublishedCrm(client),/Missing CRM movement coverage/);
  console.log("PASS CRM Publish guards, absent prerequisites, contention, replicas, replay and drift");
} finally { await client.end(); }
