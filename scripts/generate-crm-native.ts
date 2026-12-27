// Generate from a freshly migrated, disposable PostgreSQL 16 database only.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import pg from "pg";
const url = new URL(process.env.TEST_DATABASE_URL!);
assert.equal(process.env.NODE_ENV,"test");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.search,"");
assert.match(url.pathname,/^\/test_[a-z0-9_]+_test$/);
const migrations = readdirSync("migrations").filter(f=>/^04\d\d_.*\.sql$/.test(f) && Number(f.slice(0,4))>=409 && Number(f.slice(0,4))<=466).sort();
const source = migrations.map(f=>readFileSync("migrations/"+f,"utf8")).join("\n");
const names = (pattern:RegExp) => [...new Set(Array.from(source.matchAll(pattern),m=>m[1]))];
const routines = names(/^\s*CREATE (?:OR REPLACE )?FUNCTION (\w+)\(/gmi);
// 0426 preserves 0423's original projector under a new name, then creates
// a wrapper under the old name. Publish needs both final definitions.
const renamed = names(/^\s*ALTER FUNCTION \w+\([^)]*\)\s+RENAME TO (\w+);/gmi);
assert.deepEqual(renamed, ["crm_project_canonical_receipt"]);
routines.push(...renamed);
const guards = names(/^\s*CREATE TRIGGER (\w+)\s/gmi);
const tables = names(/^\s*CREATE TABLE (?:IF NOT EXISTS )?(\w+)/gmi);
assert.equal(routines.length,36);
assert.equal(guards.length,59);
const db = new pg.Client({connectionString:url.href});
await db.connect();
try {
  await db.query("BEGIN READ ONLY");
  await db.query("SET LOCAL search_path = public, pg_catalog");
  const functions = (await db.query(`
    SELECT p.proname AS name, pg_get_functiondef(p.oid) AS ddl, p.prosrc AS body
    FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=ANY($1)
    AND NOT p.prosecdef AND p.proconfig IS NULL ORDER BY p.proname COLLATE "C"`,[routines])).rows;
  const triggers = (await db.query(`
    SELECT t.tgname AS name,c.relname AS relation,pg_get_triggerdef(t.oid) AS ddl
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace
    AND NOT t.tgisinternal AND t.tgenabled='O' AND t.tgname=ANY($1) ORDER BY t.tgname COLLATE "C"`,[guards])).rows;
  assert.deepEqual(functions.map(f=>f.name),routines.sort());
  assert.deepEqual(triggers.map(t=>t.name),guards.sort());
  for (const f of functions) {
    assert(source.includes(f.body),"unexpected body for "+f.name);
    delete f.body;
  }
  // Catalog output expands row comparisons into ORs. Reinstall the source
  // WHEN expression so verification sees the same PostgreSQL expression tree.
  const original = new Map(Array.from(source.matchAll(/^\s*(CREATE TRIGGER (\w+)\s+[^;]+;)/gmi),m=>[m[2],m[1]]));
  for (const t of triggers) {
    assert(original.has(t.name));
    if (t.ddl.includes(" WHEN ")) t.install = original.get(t.name);
  }
  const text = JSON.stringify({tables,functions,triggers},null,2)+"\n";
  const file = "server/native-objects/crm.generated.json";
  if (process.argv.includes("--check")) assert.equal(readFileSync(file,"utf8"),text);
  else writeFileSync(file,text);
  console.log("Verified",functions.length,"routines,",triggers.length,"triggers,",tables.length,"tables");
} finally {await db.end();}
