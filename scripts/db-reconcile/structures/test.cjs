// Only the task-owned local clone is accepted. No environment-provided connection URL.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Client } = require('pg');
const repair = readFileSync(__dirname + '/repair.sql', 'utf8');
const db = new Client({ host:'127.0.0.1', port:55973, database:'liberty_structures_test', user:'matt' });
const tables = ['meta_website_delivery','meta_crm_feedback','merchant_profiles','mi09_cohort_validation_runs','master_leads','agent_payouts','contact_lead_scoring_jobs'];
const indexes = ['master_leads_status_source_idx','master_leads_promoted_at_idx','master_leads_fit_tier_idx','master_leads_vertical_idx','agent_payouts_agent_user_id_idx','agent_payouts_status_idx','contact_lead_scoring_jobs_status_idx'];
async function snapshot() {
  return (await db.query(`SELECT jsonb_build_object(
    'columns',(SELECT jsonb_agg(x ORDER BY t,n) FROM (
      SELECT c.relname t,a.attname n,format_type(a.atttypid,a.atttypmod) typ,a.attnotnull nn,
        pg_get_expr(d.adbin,d.adrelid) def
      FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
      LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE c.relnamespace='public'::regnamespace AND c.relname=ANY($1) AND a.attnum>0 AND NOT a.attisdropped) x),
    'constraints',(SELECT jsonb_agg(x ORDER BY t,n) FROM (
      SELECT c.relname t,s.conname n,pg_get_constraintdef(s.oid) d,s.convalidated ok
      FROM pg_constraint s JOIN pg_class c ON c.oid=s.conrelid
      WHERE c.relnamespace='public'::regnamespace AND c.relname=ANY($1)) x),
    'indexes',(SELECT jsonb_agg(x ORDER BY t,n) FROM (
      SELECT c.relname t,i.relname n,pg_get_indexdef(i.oid) d,s.indisvalid ok
      FROM pg_index s JOIN pg_class c ON c.oid=s.indrelid JOIN pg_class i ON i.oid=s.indexrelid
      WHERE c.relnamespace='public'::regnamespace AND c.relname=ANY($1)) x)) snapshot`,[tables])).rows[0].snapshot;
}
async function removeMissingObjects() {
  await db.query('DROP TABLE public.meta_crm_feedback,public.meta_website_delivery');
  await db.query('ALTER TABLE public.merchant_profiles DROP CONSTRAINT merchant_profiles_referral_code_unique');
  await db.query('ALTER TABLE public.mi09_cohort_validation_runs DROP CONSTRAINT mi09_cohort_validation_runs_status_check');
  for (const name of indexes) await db.query('DROP INDEX public.' + name);
}
async function rejects(sql, code) {
  await db.query('SAVEPOINT rejected_write');
  try { await db.query(sql); assert.fail('Expected rejection: '+code); }
  catch(e) { assert.equal(e.code,code,e.message); }
  finally { await db.query('ROLLBACK TO SAVEPOINT rejected_write'); }
}
async function test(name, run) {
  await db.query('BEGIN');
  try { await run(); console.log('PASS '+name); }
  finally { await db.query('ROLLBACK'); }
}
async function rejectedRepair(setup, message) {
  await removeMissingObjects();
  await db.query(setup);
  const before = await snapshot();
  await db.query('SAVEPOINT before_repair');
  try { await db.query(repair); assert.fail('Expected guarded failure'); }
  catch(e) { assert.match(e.message,message); }
  finally { await db.query('ROLLBACK TO SAVEPOINT before_repair'); }
  assert.deepEqual(await snapshot(),before,'Failed body must leave no partial DDL');
}
(async()=>{
  await db.connect();
  try {
    assert.equal((await db.query('SELECT current_database() n')).rows[0].n,'liberty_structures_test');
    const baseline = await snapshot();
    await test('reference catalog accepted without schema changes',async()=>{
      await db.query(repair); assert.deepEqual(await snapshot(),baseline);
    });
    await test('production-shaped missing structures restored exactly and rerun idempotent',async()=>{
      await removeMissingObjects(); await db.query(repair);
      assert.deepEqual(await snapshot(),baseline);
      await db.query(repair); assert.deepEqual(await snapshot(),baseline);
      await db.query(`INSERT INTO meta_website_delivery(event_name,event_id) VALUES ('Lead','11111111-1111-4111-8111-111111111111')`);
      await rejects(`INSERT INTO meta_website_delivery(event_name,event_id) VALUES ('Lead','11111111-1111-4111-8111-111111111111')`,'23505');
      await rejects(`INSERT INTO meta_website_delivery(event_name,event_id) VALUES ('Other',gen_random_uuid())`,'23514');
      await db.query(`INSERT INTO mi09_cohort_validation_runs(pilot_run_id,idempotency_key,actor_id,status)
        VALUES(gen_random_uuid(),'structure-test','structure-test','running')`);
      await rejects(`UPDATE mi09_cohort_validation_runs SET status='bogus' WHERE idempotency_key='structure-test'`,'23514');
      await db.query(`INSERT INTO users(id) VALUES('structure-one'),('structure-two');
        INSERT INTO merchant_profiles(user_id,referral_code) VALUES('structure-one','structure-unique');`);
      await rejects(`INSERT INTO merchant_profiles(user_id,referral_code) VALUES('structure-two','structure-unique')`,'23505');
      await db.query(`INSERT INTO merchant_profiles(user_id,referral_code) VALUES('structure-one',null),('structure-two',null)`);
      await rejects(`INSERT INTO meta_crm_feedback(request_id,stage,event_id,occurred_at,reviewed_by)
        VALUES(gen_random_uuid(),'Contacted','structure-test',now(),'structure-test')`,'23503');
      await rejects(`INSERT INTO meta_crm_feedback(request_id,stage,event_id,occurred_at,reviewed_by)
        VALUES(gen_random_uuid(),'Other','structure-test',now(),'structure-test')`,'23514');
      await rejects(`INSERT INTO meta_crm_feedback(request_id,stage,event_id,occurred_at,reviewed_by,state)
        VALUES(gen_random_uuid(),'Contacted','structure-test',now(),'structure-test','Other')`,'23514');
    });
    await test('missing Meta dependent constraints/indexes repaired on existing full tables',async()=>{
      for (const table of ['meta_website_delivery','meta_crm_feedback']) {
        const rows=(await db.query('SELECT conname FROM pg_constraint WHERE conrelid=$1::regclass',['public.'+table])).rows;
        for (const {conname} of rows) await db.query('ALTER TABLE public.'+table+' DROP CONSTRAINT '+conname);
      }
      await db.query('DROP INDEX meta_website_delivery_created,meta_crm_due');
      await db.query(repair); assert.deepEqual(await snapshot(),baseline);
    });
    await test('superseded executive single-key uniqueness stays absent',async()=>{
      await db.query('ALTER TABLE executive_goals DROP CONSTRAINT IF EXISTS executive_goals_key_unique');
      const before=(await db.query("SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='executive_goals' ORDER BY indexname")).rows;
      await db.query(repair);
      assert.deepEqual((await db.query("SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='executive_goals' ORDER BY indexname")).rows,before);
    });
    const cases = [
      ['duplicate referral codes',`INSERT INTO users(id) VALUES('structure-one'),('structure-two'); INSERT INTO merchant_profiles(user_id,referral_code) VALUES('structure-one','duplicate'),('structure-two','duplicate')`,/Duplicate nonnull/],
      ['invalid MI09 status',`INSERT INTO mi09_cohort_validation_runs(pilot_run_id,idempotency_key,actor_id,status) VALUES(gen_random_uuid(),'structure-test','structure-test','bogus')`,/Invalid MI09/],
      ['wrong same-name index',`CREATE INDEX agent_payouts_agent_user_id_idx ON agent_payouts(status)`,/Conflicting or unusable index/],
      ['wrong same-name constraint',`ALTER TABLE mi09_cohort_validation_runs ADD CONSTRAINT mi09_cohort_validation_runs_status_check CHECK(status<>'bogus')`,/Conflicting or unvalidated constraint/],
      ['unvalidated existing constraint',`ALTER TABLE mi09_cohort_validation_runs ADD CONSTRAINT mi09_cohort_validation_runs_status_check CHECK(status IN ('pending','running','completed','failed')) NOT VALID`,/Conflicting or unvalidated constraint/],
      ['partial existing Meta table',`CREATE TABLE meta_website_delivery(event_name text NOT NULL)`,/Meta column definition mismatch/],
      ['prerequisite type drift',`ALTER TABLE master_leads ALTER COLUMN fit_tier TYPE varchar(50)`,/Prerequisite column type mismatch/],
    ];
    for (const [name,setup,message] of cases) await test(name+' rejects atomically',()=>rejectedRepair(setup,message));
    await test('existing Meta default drift rejects atomically',async()=>{
      await db.query(`ALTER TABLE meta_website_delivery ALTER COLUMN attempts SET DEFAULT 7`);
      const before=await snapshot(); await db.query('SAVEPOINT before_repair');
      try { await db.query(repair); assert.fail('Expected default drift rejection'); }
      catch(e) { assert.match(e.message,/Meta column definition mismatch/); }
      finally { await db.query('ROLLBACK TO SAVEPOINT before_repair'); }
      assert.deepEqual(await snapshot(),before);
    });
    assert.deepEqual(await snapshot(),baseline,'All fixtures must be rolled back');
    console.log('PASS all fixture transactions rolled back; reference database never written');
  } finally { await db.end(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
