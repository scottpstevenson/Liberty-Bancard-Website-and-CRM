import pg from 'pg';
import {digest,journal,readCatalog} from '../../server/database-release';
import {writeFileSync} from 'node:fs';
const url=new URL(process.env.TEST_DATABASE_URL!);
if(url.hostname!=='127.0.0.1'||!/^\/liberty_\w+_test$/.test(url.pathname)||url.search) throw Error("Loopback test database required");
const pool=new pg.Pool({connectionString:url.href});
const c=await pool.connect();
try {
  await c.query('BEGIN READ ONLY');
  const {journal:actual,...required}=await readCatalog(c);
  if(required.effects.length!==8) throw Error("Reference missing required data effects");
  const files=journal();
  if(files.length!==478) throw Error("The adopted baseline is frozen. Append to the publish plan instead.");
  const expected=files.map((f:any)=>f.when+'/'+f.hash).sort();
  // The runner deduplicates identical 0020/0023 SQL and logs guarded 0054 separately.
  // Pin both exceptional pairs. No missing file can be silently baselined.
  const duplicate='1780800000000/96092dcaac4af54742146dbba5ee9f4de778706893f9553401afeb0ad0e9612f';
  const guarded='1784700000000/ee2713fa04b589e8b9bc2ae76abda8e49bb886dfb46da1733e287c0c379f859b';
  if(!expected.includes(duplicate)||!expected.includes(duplicate.replace('178080','178040'))) throw Error('Review historical duplicate');
  expected[expected.indexOf(duplicate)]=guarded;
  expected.sort();
  if(JSON.stringify(actual)!==JSON.stringify(expected)) throw Error("Reference ledger differs from source: "+expected.filter((x:string)=>!actual.includes(x)).join(','));
  writeFileSync('server/database-release.json',JSON.stringify({source:digest(JSON.stringify(files)),ledger:digest(JSON.stringify(expected)),required},null,1)+'\n');
} finally { await c.query('ROLLBACK'); c.release(); await pool.end(); }
