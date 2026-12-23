import assert from "node:assert/strict";
import pg from "pg";
import { readFileSync } from "node:fs";
import { saveDirectory,directorySummary,directoryFilters,directoryPage } from "../../server/services/crm-directory";

const host = process.argv[2];
assert.match(host,/^\/tmp\/ldir\.[a-zA-Z0-9]+$/);
const pool = new pg.Pool({host,port:55452,database:"postgres",user:process.env.USER});
try {
  await pool.query(readFileSync(new URL("./crm-directory.sql",import.meta.url),"utf8"));
  assert(await saveDirectory(pool));
  const read=async()=> (await pool.query(directorySummary)).rows[0];
  const first=await read();
  assert.deepEqual([first.contacts,first.businesses,first.locations,first.people,first.priority,first.uncertain],["6","4","3","4","1","2"]);
  assert.equal(first.shared_emails,"1");
  for (const view of Object.keys(directoryFilters) as (keyof typeof directoryFilters)[]) {
    const page = directoryPage(view);
    const result = (await pool.query(page,[0])).rows[0];
    assert.equal(result.contacts,"6");
    assert.equal((await pool.query(page,[25])).rows[0].items.length,0);
    if(view==="duplicates" || view==="shared") assert.equal(result.items.length,2);
  }
  const rows=(await pool.query("select * from crm_directory_v1 where kind='contact' order by source_id")).rows;
  assert.equal(rows[0].company_id,1);
  assert.equal(rows[0].score,100);
  assert.equal(rows[1].company_id,2);
  assert.equal(rows[2].representative_id,2);
  assert.equal(rows[1].reason,"suppressed or bounced");
  assert.equal(rows[3].decision,"ambiguous");
  assert.equal(rows[4].decision,"excluded");
  assert.equal(rows[5].decision,"conflict");
  const lock=await pool.connect();
  await lock.query("begin; select pg_advisory_xact_lock(261222,912)");
  assert.equal(await saveDirectory(pool),false);
  await lock.query("rollback");
  lock.release();
  await saveDirectory(pool);
  assert.deepEqual({...await read(),saved:null},{...first,saved:null});
  await pool.query("insert into consent_subjects values(1,'amy@mock.test'); insert into consent_subject_global_suppressions values(1,true)");
  await pool.query("alter table contacts rename to contacts_unavailable");
  await assert.rejects(saveDirectory(pool));
  assert.equal((await read()).priority,"1");
  await pool.query("alter table contacts_unavailable rename to contacts");
  await saveDirectory(pool);
  assert.equal((await read()).priority,"0");
  assert.equal((await pool.query("select count(*) from contacts where business_id is null")).rows[0].count,"4");
  console.log("Directory coverage, matching, holds, consent, locks, repeat refresh and rollback passed");
} finally {await pool.end();}
