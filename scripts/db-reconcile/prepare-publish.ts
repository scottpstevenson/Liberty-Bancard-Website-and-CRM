// Generate review material by rehearsing on the pinned development schema.
// No commit mode and no automatic edits to the journal or reviewed plan.
import pg from "pg";
import {readFileSync} from "node:fs";
import {catalogHash, journal, productionBase, readStructure, verifyBuild} from "../../server/database-release";
import {checkPlan, digest, publishPlan, render, statements, type Step} from "../../server/publish-plan";

verifyBuild();
const draft = JSON.parse(readFileSync(process.argv[2],"utf8"));
const files = journal();
const {tag,when,operations,review} = draft;
const sql = render(operations);
const entry = {idx:files.length, version:"7", breakpoints:true, tag, when};
const step:Step = {idx:files.length, tag, when, operations, review, hash:digest(sql), after:"0".repeat(64)};
checkPlan([...publishPlan,step],[...files,{...entry,hash:step.hash}]);
if (process.env.REPLIT_DEPLOYMENT==="1" || process.env.REPL_ID!=="92fd513c-d028-45ae-b664-31ad54630ef0"
    || !process.env.DATABASE_URL) throw Error("Run in the Liberty development workspace only");
const c = new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
await c.connect();
try {
  await c.query("BEGIN; SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='15s'; SET LOCAL search_path=pg_catalog,public");
  const {rows:[row]} = await c.query(`SELECT current_database()='heliumdb'
     AND (SELECT oid FROM pg_database WHERE datname=current_database())=16384
     AND encode(sha256(convert_to((SELECT system_identifier::text FROM pg_control_system()),'UTF8')),'hex')
       ='92189c35f98cca5f2dca765d6e9d3dc1d0304a9ebcc85339a309dd9dd04fe74c'
     AND NOT EXISTS(SELECT FROM pg_event_trigger) AS ok`);
  if (row.ok!==true) throw Error("Development target mismatch");
  if (catalogHash(await readStructure(c)) !== (publishPlan.at(-1)?.after ?? productionBase.catalog))
    throw Error("Expected development schema at the previous reviewed stage");
  for (const statement of statements(operations)) await c.query(statement);
  step.after = catalogHash(await readStructure(c));
} finally {
  try {await c.query("ROLLBACK");} finally {await c.end();}
}
console.log(JSON.stringify({entry,step,sql},null,2));
