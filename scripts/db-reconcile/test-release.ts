import assert from 'node:assert/strict';
import pg from 'pg';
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
