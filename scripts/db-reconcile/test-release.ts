import assert from 'node:assert/strict';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {verifyBuild, verifyTarget, readCatalog, compare, guardRelease} from '../../server/database-release';
const url = new URL(process.env.TEST_DATABASE_URL!);
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.search,'');
assert.equal(url.pathname,'/liberty_release_guard_test');
const pool=new pg.Pool({connectionString:url.href});
try {
  verifyBuild();
  await verifyTarget(pool);
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    try {
      await c.query(readFileSync('scripts/db-reconcile/reader.sql','utf8'));
      await c.query('SET LOCAL ROLE liberty_release_reader');
      const limited=await readCatalog(c,true);
      compare(limited);
      for(const table of ['contacts','system_settings','contact_provider_projections','drizzle.__drizzle_migrations']) {
        const privileges=await c.query("SELECT has_table_privilege(current_user,$1,'SELECT,DELETE,INSERT,UPDATE,TRUNCATE') AS broad",[table]);
        assert.equal(privileges.rows[0].broad,false);
      }
      await assert.rejects(c.query('SELECT * FROM public.contacts LIMIT 1'), /permission denied/);
    } finally { await c.query('ROLLBACK'); }
    await c.query('BEGIN');
    try {
      await c.query("INSERT INTO contacts(id,first_name,last_name,phone) VALUES(-7421,'Synthetic','Hold','5551111')");
      await c.query("INSERT INTO contact_provider_projections(contact_id,projection_key,provider,state) VALUES(-7421,'synthetic-hold','ghl','pending')");
      const check=async()=> (await readCatalog(c)).effects.includes('export_hold');
      assert.equal(await check(),false);
      await c.query(`INSERT INTO system_settings(key,value) VALUES ('ghlSyncControl','{"enabled":false,"permissionsEnabled":true}') ON CONFLICT(key) DO UPDATE SET value=excluded.value`);
      await c.query(`UPDATE system_settings SET value=value || '{"existingPopulation":{"enabled":false}}'::jsonb WHERE key='ghl_export_policy'`);
      assert.equal(await check(),true); // consent may resume while contact exports remain off
      assert.equal((await readCatalog(c)).effects.includes('protected_queue'),false);
      await c.query(`UPDATE system_settings SET value='{"enabled":false,"permissionsEnabled":false}' WHERE key='ghlSyncControl'`);
      assert.equal(await check(),true);
      await assert.rejects(c.query(readFileSync('scripts/db-reconcile/hold.sql','utf8')),/backlog changed/);
    } finally { await c.query('ROLLBACK'); }
    await c.query('BEGIN');
    try {
      await c.query("ALTER TABLE sfp_outreach_eligibility ADD CONSTRAINT sfp_outreach_eligibility_cohort_run_id_business_id_policy_v_key UNIQUE(cohort_run_id,business_id,policy_version)");
      await assert.rejects(readCatalog(c),/obsolete recipient constraint/);
      for(let i=0;i<2;i++) await c.query(readFileSync("scripts/db-reconcile/recipient-rule.sql","utf8"));
      compare(await readCatalog(c));
      await c.query("DROP INDEX sfp_outreach_run_business_unresolved_policy_uidx");
      await assert.rejects(c.query(readFileSync("scripts/db-reconcile/recipient-rule.sql","utf8")),/Recipient protections missing/);
    } finally { await c.query('ROLLBACK'); }
    await c.query('BEGIN');
    try {
      await c.query("CREATE UNIQUE INDEX businesses_website_domain_unique_idx ON businesses(website_domain) WHERE website_domain IS NOT NULL");
      await assert.rejects(readCatalog(c),/obsolete shared domain constraint/);
    } finally { await c.query('ROLLBACK'); }
    for(const [change,reason] of [
      ['ALTER TABLE public.contact_source_events DISABLE TRIGGER cro02_source_event_immutable',/trig missing/],
      ['ALTER TABLE public.meta_website_delivery ALTER COLUMN attempts SET DEFAULT 7',/columns missing/],
      ["DELETE FROM public.crm_inbox_backfill_progress WHERE source='site'",/effects missing/],
      ["DELETE FROM public.conversion_evidence_checkpoints WHERE source_type='qualified_reply'",/effects missing/],
      [`UPDATE public.system_settings SET value=jsonb_set(value,'{currentIntakeSince}','"not-a-date"') WHERE key='ghl_export_policy'`,/effects missing/],
      ["DELETE FROM public.system_settings WHERE key='ghl_export_policy'",/effects missing/],
      ['DROP INDEX public.meta_crm_due',/idx missing/],
      ['UPDATE drizzle.__drizzle_migrations SET hash=repeat(\'a\',64) WHERE id=(select min(id) from drizzle.__drizzle_migrations)',/migration history/],
      ['DROP TABLE public.meta_crm_feedback',/tables missing/],
    ] as const){
      await c.query('BEGIN');
      try {await c.query(change);const groups=await readCatalog(c);assert.throws(()=>compare(groups),reason);}
      finally {await c.query('ROLLBACK');}
    }
  } finally {c.release();}
  const alerts:string[]=[];
  await assert.rejects(guardRelease({connect:async()=>{throw Error('private') }} as any,s=>alerts.push(s)),/unavailable/);
  assert.deepEqual(alerts,['Database release verification unavailable']);
  await verifyTarget(pool);
  console.log("PASS clean release, disabled trigger, column drift, missing index, altered history, missing table, redacted alert, rollback");
} finally {await pool.end();}
