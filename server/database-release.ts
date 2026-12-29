import { checkPlan, digest, frozenCount, publishPlan, type Step, type JournalFile } from "./publish-plan";
export {digest} from "./publish-plan";
import { readFileSync, readdirSync } from "node:fs";
import type { Pool, PoolClient } from "pg";
import sql from "./database-catalog.json";
import contract from "./database-release.json";
import adoption from "./database-adoption.json";
import census from "../scripts/db-reconcile/census.json";

type Row = Record<string,unknown>;
export function journal() {
  const { entries } = JSON.parse(readFileSync("migrations/meta/_journal.json","utf8"));
  return entries.map(({idx,tag,when,version,breakpoints}: any) => {
    if (!/^[a-zA-Z0-9_-]+$/.test(tag) || !Number.isSafeInteger(when)) throw Error("Invalid migration identity");
    return {idx,tag,when,version,breakpoints,hash:digest(readFileSync("migrations/"+tag+".sql"))};
  });
}
export function verifyBuild() {
  if (adoption.review.trim()) {
    const evidence:Record<string,string>=adoption.evidence;
    for (const item of census.records) {
      const bytes=readFileSync('scripts/db-reconcile/evidence/'+item.tag+'.json');
      const proof=JSON.parse(bytes.toString('utf8'));
      if(digest(bytes)!==evidence[item.pair] || proof.pair!==item.pair || proof.tag!==item.tag ||
         proof.catalog!==adoption.catalog || proof.ledger!==adoption.ledger || proof.review!==adoption.review ||
         proof.result!=='verified' || !proof.observedAt || !proof.postconditions?.length ||
         (item.data_review && !proof.dataChecks?.length)) throw Error('Incomplete database adoption evidence');
    }
  }
  const files=journal();
  const expected = new Set(files.map((file:JournalFile)=>file.tag+".sql"));
  if (readdirSync("migrations").some(name=>name.endsWith(".sql") && !expected.has(name)))
    throw Error("Unreviewed migration outside journal");
  const pairs=new Set(files.map((f:any)=>f.when+"/"+f.hash));
  if(new Set(census.records.map(r=>r.pair)).size!==165 || census.records.some(r=>!pairs.has(r.pair))) throw Error("Invalid historical census");
  if (!adoption.review.trim() || adoption.source !== contract.source || digest(JSON.stringify(files.slice(0,frozenCount))) !== contract.source) throw Error("Database release contract stale: journal or SQL changed");
  checkPlan(publishPlan,files);
}
export async function readStructure(c:Pick<PoolClient,"query">) {
  const groups:Record<string,string[]> = {};
  await c.query("SET LOCAL search_path = pg_catalog, public");
  for (const [kind,query] of Object.entries(sql)) {
    const rows:Row[] = (await c.query(query)).rows;
    groups[kind] = rows.flatMap(row => {
      if (kind==="journal") return [row.n+"/"+row.h];
      if(kind==="idx" && row.t==="businesses" && /^UNIQUE (?:public\.)?businesses USING btree \(website_domain\)/.test(String(row.d)))
        throw Error("Database release blocked: obsolete shared domain constraint");
      if(kind==="idx" && row.t==="sfp_outreach_eligibility" && /^UNIQUE (?:public\.)?sfp_outreach_eligibility USING btree \(cohort_run_id, business_id, policy_version\)(?: INCLUDE .*)?$/.test(String(row.d)))
        throw Error("Database release blocked: obsolete recipient constraint");
      if (kind==="idx" || kind==="cons") {
        if (row.t==="executive_goals" && row.n==="executive_goals_key_unique") return [];
        // The current unique index enforces this rule without a separate constraint.
        if (kind==="cons" && row.t==="promotional_enrollment_jobs" && row.n==="promotional_enrollment_jobs_source_event_id_unique") return [];
        delete row.n;
      }
      return [digest(JSON.stringify(row))];
    }).sort();
  }
  return groups;
}
export async function readCatalog(c:PoolClient, reader=false) {
  const groups = await readStructure(c);
  const checks = await c.query(reader ? 'SELECT * FROM liberty_release.effects' : `SELECT
    (SELECT count(DISTINCT source) FROM public.crm_inbox_backfill_progress
      WHERE source IN ('canonical','audit','site') AND last_id >= 0)=3 AS inbox,
    (SELECT count(DISTINCT source_type) FROM public.conversion_evidence_checkpoints
      WHERE source_type IN ('inbound_request','statement_request','statement_upload','proposal_send',
        'merchant_application','deal_transition','phase7_feedback','qualified_reply'))=8 AS conversion,
    EXISTS(SELECT FROM public.crm_movement_baseline_progress WHERE last_id<=high_water) AS movement,
    EXISTS(SELECT FROM public.crm_movement_coverage WHERE started_at IS NOT NULL) AS movement_coverage,
    EXISTS(SELECT FROM public.crm_attribution_coverage WHERE started_at IS NOT NULL) AS attribution,
    EXISTS(SELECT FROM public.system_settings WHERE key='ghl_export_policy'
      AND value->>'currentIntakeSince' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      AND isfinite((value->>'currentIntakeSince')::timestamptz)) AS export_policy,
    (WITH cohort AS MATERIALIZED (
      SELECT id,contact_id,dispatch_count,state FROM public.contact_provider_projections
      WHERE provider='ghl' AND state IN ('pending','retry')
        AND created_at <= timestamp '2026-12-27 15:40:19.009151'
    ) SELECT count(*)=153071 AND sum(dispatch_count)=39
      AND md5(string_agg(concat_ws('/',id,contact_id,dispatch_count,state),',' ORDER BY id))='2634f4f0f1567867dccc57171461591e'
      AND (SELECT count(*)=43 AND count(*) FILTER (WHERE o.state='reserved')=0
        AND md5(string_agg(concat_ws('/',o.id,o.projection_id,o.contact_id,o.state),',' ORDER BY o.id))='dcf161c3c98ad2e94085284d9b19df7a'
        FROM public.ghl_projection_operations o JOIN cohort p ON p.id=o.projection_id)
    FROM cohort) AS protected_queue,
    (NOT EXISTS(SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state IN ('pending','retry','processing'))
      OR (EXISTS(SELECT FROM public.system_settings WHERE key='ghlSyncControl'
          AND value @> '{"enabled":false}'::jsonb
          AND NOT coalesce((value->>'transitioning')::boolean,false))
        AND EXISTS(SELECT FROM public.system_settings WHERE key='ghl_export_policy'
          AND value @> '{"existingPopulation":{"enabled":false}}'::jsonb)
        AND NOT EXISTS(SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state='processing')
        )) AS export_hold,
    NOT EXISTS(SELECT FROM public.contacts WHERE email_status='valid' AND email_validation_updated_at IS NULL) AS validation`);
  groups.effects=Object.entries(checks.rows[0]).filter(([,v])=>v===true).map(([key])=>key).sort();
  return groups;
}
// A separately reviewed deployment may attest equivalence without fabricating Drizzle rows.
// Bind evidence to exact source, full target catalog and the multiset of retained ledger rows.
type Groups = Record<string,string[]>;
export function catalogHash({journal, effects, ...catalog}:Groups) {
  return digest(JSON.stringify(catalog));
}
export const productionBase = {ledger: adoption.ledger, catalog: adoption.catalog};
function validAdoption() {
  const proofs:Record<string,string>=adoption.evidence;
  return adoption.review.trim() && adoption.source===contract.source && adoption.ledger===census.ledger &&
    census.records.length===165 && Object.keys(proofs).length===165 &&
    census.records.every(r=>/^[0-9a-f]{64}$/.test(proofs[r.pair]??""));
}

// Remove a contiguous prefix only. Leftovers include holes, changed pairs, duplicates
// and missing legacy rows. All of those invalidate the adopted multiset.
export function releaseStage(groups:Groups, steps:Step[], base=productionBase) {
  const rows = [...groups.journal];
  let stage = 0;
  for (const step of steps) {
    const found = rows.indexOf(step.when+"/"+step.hash);
    if (found < 0) break;
    rows.splice(found,1);
    stage++;
  }
  if (!validAdoption() || digest(JSON.stringify(rows)) !== base.ledger)
    throw Error("Database release blocked: unexpected production history");
  if (catalogHash(groups) !== (stage ? steps[stage-1].after : base.catalog))
    throw Error("Database release blocked: unexpected production schema");
  if (!["protected_queue",...contract.required.effects].every(effect=>groups.effects.includes(effect)))
    throw Error("Database release blocked: required data or HighLevel protections changed");
  return stage;
}
// Legacy catalog hashes intentionally normalize index names. New indexes also
// need a stable name so later migrations can address the reviewed object.
export async function checkIndexNames(c:PoolClient, applied:Step[]) {
  const wanted = applied.flatMap(step=>step.operations).filter(op=>op.kind==="index");
  if (!wanted.length) return;
  const {rows} = await c.query(`SELECT i.relname AS name,t.relname AS target,
      ARRAY(SELECT a.attname::text FROM unnest(x.indkey) WITH ORDINALITY AS k(num,pos)
        JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.num ORDER BY k.pos) AS columns
    FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid JOIN pg_class t ON t.oid=x.indrelid
    WHERE i.relnamespace='public'::regnamespace AND i.relname=ANY($1::text[])
      AND x.indisvalid AND x.indisready AND x.indislive AND NOT x.indisunique
      AND x.indpred IS NULL AND x.indexprs IS NULL`, [wanted.map(op=>op.name)]);
  if (wanted.some(op=>!rows.some(r=>r.name===op.name && r.target===op.table &&
      JSON.stringify(r.columns)===JSON.stringify(op.columns))))
    throw Error("Database release blocked: reviewed index missing or changed");
}
export function verifyProduction(groups:Groups, allowPending=false) {
  const applied = releaseStage(groups,publishPlan);
  if (!allowPending && applied !== publishPlan.length) throw Error("Database release blocked: migrations pending");
  return publishPlan.length-applied;
}
// The canonical reference is for offline historical tooling only.
export function compare(groups:Groups) {
  if (digest(JSON.stringify(groups.journal))===adoption.ledger || publishPlan.length) return void verifyProduction(groups);
  const errors:string[]=[];
  for(const [kind,required] of Object.entries(contract.required) as [string,string[]][]) {
    const seen=new Set(groups[kind]);
    const count=required.filter(x=>!seen.has(x)).length;
    if(count) errors.push(kind+" missing or changed="+count);
  }
  const ledger=digest(JSON.stringify(groups.journal));
  if(ledger!==contract.ledger) errors.push("unreconciled migration history");
  if(errors.length) throw Error("Database release blocked: "+errors.join(", "));
}
export async function verifyTarget(pool:Pool, reader=false, mode:"reference"|"preflight"|"final"="reference") {
  const c=await pool.connect();
  let broken=false;
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await c.query("SET LOCAL statement_timeout='12s'; SET LOCAL lock_timeout='2s'");
    if(reader) {
      const r=await c.query(`SELECT current_user='liberty_release_reader'
        AND NOT has_table_privilege(current_user,'public.contacts','SELECT,INSERT,UPDATE,DELETE')
        AND NOT has_table_privilege(current_user,'public.system_settings','SELECT,INSERT,UPDATE,DELETE')
        AND NOT has_schema_privilege(current_user,'public','CREATE') AS limited`);
      if(r.rows[0]?.limited!==true) throw Error('Invalid reader authority');
    }
    const groups = await readCatalog(c,reader);
    if (mode === "reference") { compare(groups); return 0; }
    const pending = verifyProduction(groups,mode==="preflight");
    await checkIndexNames(c,publishPlan.slice(0,publishPlan.length-pending));
    return pending;
  } finally {
    try { await c.query("ROLLBACK"); } catch { broken=true; }
    c.release(broken);
    if(broken) throw Error("Database verification transaction failed");
  }
}
export async function guardRelease(pool:Pool, alert:(message:string)=>void) {
  const check=async()=>{
    try { await verifyTarget(pool,false,"final"); }
    catch(e) {
      const detail=e instanceof Error && e.message.startsWith("Database release blocked:") ? e.message : "Database release verification unavailable";
      alert(detail); throw Error(detail);
    }
  };
  await check();
  const monitor=async()=>{
    try { await check(); } catch { /* already reported; preserve serving process */ }
    finally { setTimeout(monitor, 15*60_000).unref(); }
  };
  setTimeout(monitor, 15*60_000).unref();
}
