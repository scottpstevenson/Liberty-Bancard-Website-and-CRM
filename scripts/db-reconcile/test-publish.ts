// Run only against a fresh, disposable clone of the canonical release test database.
import assert from "node:assert/strict";
import pg, {type PoolClient} from "pg";
import {catalogHash, journal, readCatalog, releaseStage, verifyBuild, verifyProduction} from "../../server/database-release";
import {checkPlan, digest, render, statements, type Step} from "../../server/publish-plan";
import {migrateTransaction, pinTarget, writerOptions} from "../../server/publish-migrations";

const url = new URL(process.env.TEST_DATABASE_URL!);
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.protocol,"postgresql:");
assert.match(url.pathname,/^\/liberty_publish_[a-z0-9_]+_test$/);
assert.equal(url.search+url.hash,"");
verifyBuild();
const files = journal().slice(0,478);
const pool = new pg.Pool({connectionString:url.href,max:3});
const c = await pool.connect();
async function identify(client:PoolClient) {
  const {rows:[r]}=await client.query("SELECT current_database() db, inet_server_addr()::text ip");
  assert.equal(r.db,url.pathname.slice(1));
  assert.equal(r.ip,"127.0.0.1/32");
}
// Substitute only the test cohort for the private production cohort. All other
// catalog, journal, postcondition and queue preservation queries run unchanged.
async function inspect(client:PoolClient) {
  const groups = await readCatalog(client);
  assert(!groups.effects.includes("protected_queue"));
  const {rows:[r]}=await client.query(`SELECT count(*)=1 AND bool_and(
    projection_key='publish-test' AND state='pending' AND dispatch_count=0 AND contact_id=-77421
    ) AS ok FROM public.contact_provider_projections WHERE provider='ghl'`);
  if (r.ok) groups.effects.push("protected_queue");
  return groups;
}
async function snapshot() {
  await c.query("BEGIN READ ONLY");
  try { return await inspect(c); } finally { await c.query("ROLLBACK"); }
}
try {
  await identify(c);
  assert.throws(()=>writerOptions("postgres://bad:bad@localhost/neondb?host=wrong"));
  assert.throws(()=>writerOptions("postgres://neondb_owner:bad@localhost/neondb"));
  await assert.rejects(pinTarget(c));
  assert.equal((await c.query("SELECT count(*) FROM public.contact_provider_projections")).rows[0].count,"0");
  await c.query(`INSERT INTO public.contacts(id,first_name,last_name,phone) VALUES(-77421,'Publish','Synthetic','5551122');
    INSERT INTO public.contact_provider_projections(contact_id,projection_key,provider,state)
      VALUES(-77421,'publish-test','ghl','pending');
    INSERT INTO public.system_settings(key,value) VALUES ('ghlSyncControl','{"enabled":false,"permissionsEnabled":true}')
      ON CONFLICT(key) DO UPDATE SET value=excluded.value;
    UPDATE public.system_settings SET value=value || '{"existingPopulation":{"enabled":false}}' WHERE key='ghl_export_policy'`);
  const initial = await snapshot();
  assert.throws(()=>verifyProduction(initial,true),/history/);
  const base = {ledger:digest(JSON.stringify(initial.journal)),catalog:catalogHash(initial)};
  const plan:Step[]=[];
  const batch: Step["operations"][]=[
    [{kind:"table",table:"publish_probe",columns:[{name:"id",type:"integer"},{name:"stamp",type:"timestamptz"}]},
     {kind:"timestamp",table:"publish_probe",column:"stamp",name:"publish_probe_stamp"}],
    [{kind:"column",table:"publish_probe",column:{name:"label",type:"text"}},
     {kind:"index",table:"publish_probe",name:"publish_label_idx",columns:["label"]}],
  ];
  await c.query("BEGIN");
  try {
    for(const [i,operations] of batch.entries()) {
      for(const sql of statements(operations)) await c.query(sql);
      const after=catalogHash(await inspect(c));
      plan.push({operations,when:1800400330093+i,idx:478+i,tag:"048"+(4+i)+"_probe",review:"synthetic fixture",
        hash:digest(render(operations)),after});
    }
  } finally { await c.query("ROLLBACK"); }
  const all=[...files,...plan.map(s=>({...s,version:"7",breakpoints:true}))];
  assert.deepEqual(checkPlan(plan,all),plan);
  assert.throws(()=>checkPlan(plan,files));
  assert.throws(()=>checkPlan(plan,[...all.slice(0,-1),{...all.at(-1)!,hash:"b".repeat(64)}]));
  for(const invalid of [{review:""},{idx:480},{when:files.at(-1)!.when},{hash:"f".repeat(64)},
    {operations:[{kind:"drop",table:"contacts"}]}, {operations:[{...batch[0][0],table:'bad"; COMMIT'}]},
    {operations:[{...batch[0][0],table:"contact_provider_projections"}]}]) {
    assert.throws(()=>checkPlan([{...plan[0],...invalid}],all.slice(0,-1)));
  }
  const keys=plan.map(s=>s.when+"/"+s.hash);
  for(const rows of [[keys[1]],[keys[0],keys[0]],["extra"]])
    assert.throws(()=>releaseStage({...initial,journal:[...initial.journal,...rows].sort()},plan,base),/history/);
  assert.throws(()=>releaseStage({...initial,effects:[]},plan,base),/protections/);
  const run=(steps:Step[],client=c,reader=inspect)=>migrateTransaction(client,steps,identify,base,reader);
  await assert.rejects(migrateTransaction(c,plan,pinTarget,base,inspect));
  await assert.rejects(run([plan[0],{...plan[1],after:"f".repeat(64)}]),/schema/);
  assert.deepEqual(await snapshot(),initial);
  const invalidDDL:Step["operations"]=[{kind:"index",name:"broken_idx",table:"publish_probe",columns:["missing"]}];
  await assert.rejects(run([plan[0],{...plan[1],operations:invalidDDL,hash:digest(render(invalidDDL))}]),/does not exist/);
  assert.deepEqual(await snapshot(),initial);
  // A concurrent control change cannot slip past the guard, even on newer rows.
  let reads=0;
  await assert.rejects(run(plan,c,async client=>{
    if (++reads===3) await client.query("UPDATE public.system_settings SET value=value||'{\"permissionsEnabled\":false}'::jsonb WHERE key='ghlSyncControl'");
    return inspect(client);
  }),/postcondition/);
  assert.deepEqual(await snapshot(),initial);
  assert.equal((await c.query("SELECT value->>'permissionsEnabled' flag FROM system_settings WHERE key='ghlSyncControl'")).rows[0].flag,"true");
  const other=await pool.connect();
  try {
    await other.query("BEGIN; LOCK public.system_settings IN ROW EXCLUSIVE MODE");
    await assert.rejects(run(plan),/could not obtain lock/);
    await other.query("ROLLBACK");
    assert.deepEqual(await snapshot(),initial);
    assert.equal(await run(plan.slice(0,1)),1);
    assert.equal(releaseStage(await snapshot(),plan,base),1);
    assert.deepEqual((await Promise.all([run(plan),run(plan,other)])).sort(),[0,1]);
  } finally {await other.query("ROLLBACK");other.release();}
  const done=await snapshot();
  assert.equal(releaseStage(done,plan,base),2);
  assert.deepEqual(done.journal,[...initial.journal,...keys].sort());
  assert.throws(()=>releaseStage(done,plan.slice(0,1),base),/history/);
  assert.equal(await run(plan),0);
  await c.query("INSERT INTO public.publish_probe(id) VALUES(1)");
  assert.equal((await c.query("UPDATE public.publish_probe SET label='works' WHERE id=1 RETURNING stamp IS NOT NULL ok")).rows[0].ok,true);
  await c.query("ALTER INDEX public.publish_label_idx RENAME TO wrong_idx");
  await assert.rejects(run(plan),/index missing/);
  await c.query("ALTER INDEX public.wrong_idx RENAME TO publish_label_idx");
  await c.query("ALTER TABLE public.publish_probe DISABLE TRIGGER publish_probe_stamp");
  await assert.rejects(run(plan),/schema/);
  await c.query("ALTER TABLE public.publish_probe ENABLE TRIGGER publish_probe_stamp");
  await c.query("UPDATE public.contact_provider_projections SET dispatch_count=1 WHERE projection_key='publish-test'");
  await assert.rejects(run(plan),/protections/);
  console.log("PASS reviewed SQL, identity, drift, locks, rollback, retry, competing publishers, protected queue, trigger and exact ledger");
} finally { c.release(true); await pool.end(); }
