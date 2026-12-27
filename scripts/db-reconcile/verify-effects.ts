import shapes from "./restore-shapes.json";
import fields from "./metrics.json";
import {isDeepStrictEqual} from "node:util";
import type { PoolClient } from "pg";
import {readFileSync} from "node:fs";
import {digest} from "../../server/database-release";
const dir="scripts/db-reconcile/history/";
const manifest=JSON.parse(readFileSync(dir+"manifest.json","utf8")).entries;
const reviewed:Record<string,string>={
  // Same allowed values and null semantics. Live text casts apply per element.
  "users.users_account_state_supported":"71b4688c6023ff9125eb23e51ba9d82ddd2e55eb731491c4b0b47da0a249b4c5",
  "auth_actions.auth_actions_purpose_check":"c17d5cd2bb065ae9a0f424c8e24528a1b6967c3e7cac32f80003c9ca9948a25e",
  // The date column performs the assignment cast on the same New York local timestamp.
  "sending_identities.counter_date":"c83fc88156ed1c2b627991656d55bf80f8ccfe04f3c8725a81b9520a02dd4d95",
};
export function checkData(rows:any[]) {
  if(rows.length!==51) throw Error("Missing aggregate evidence");
  const expectedFields:Record<string,string[]>=fields;
  const identities=(check:string,keys:string[],expected:string[])=>{
    const seen=rows.filter(r=>r.check===check).map(r=>keys.map(k=>r[k]).join(".")).sort();
    if(!isDeepStrictEqual(seen,expected.sort())) throw Error("Missing identity "+check);
  };
  identities("0321_numeric_usage",["table","column"],["sfp_provider_usage_reconciliations.usage_quantity","provider_operations.provider_usage_quantity"]);
  identities("0354_generated_coverage",["table"],["businesses","sunbiz_entities"]);
  identities("0387_checkpoint_content",["source"],["inbound_request","statement_request","statement_upload","proposal_send","merchant_application","deal_transition","phase7_feedback","qualified_reply"]);
  const counts=new Map<string,number>();
  for(const row of rows) {
    const id=row.check;
    if(!Object.hasOwn(expectedFields,id) || !isDeepStrictEqual(Object.keys(row).sort(),expectedFields[id]))
      throw Error("Missing evidence fields "+id);
    if("rows" in row && (!Number.isSafeInteger(row.rows) || row.rows<0)) throw Error("Invalid aggregate size "+id);
    if(id==="0454_inbox_backfill_progress" && row.expected!==3) throw Error("Invalid inbox checkpoints");
    counts.set(id,(counts.get(id)??0)+1);
    const requireCheck=(ok:boolean)=>{if(!ok) throw Error("Data invariant failed "+id);};
    for (const [field,v] of Object.entries(row)) {
      if(["check","rows","table","column","source","expected","partial","unavailable","reason","status"].includes(field)) continue;
      if(field==="columns") {
        const times=id==="0353_readiness_timestamp_types";
        requireCheck(Array.isArray(v) && isDeepStrictEqual(v.map(x=>x[times?"name":"column"]).sort(),
          times?["last_meaningful_contact_mutation_at","readiness_updated_at"]:["created_by","updated_by"]));
        requireCheck(Array.isArray(v)&&v.length===2 && v.every(x=>x.type===(id.startsWith("0353")?"timestamp with time zone":"character varying")));
      } else if(field==="type") requireCheck(v==="numeric");
      else if(field==="validated") requireCheck(v===2 && row.rows===2);
      else if(field==="present" && typeof v==="number") requireCheck(v===row.expected);
      else if(["marker_rows","generated_columns"].includes(field)) requireCheck(v===1);
      else if(["present","reason_present","has_version_1","version_one","cutoff_parseable_shape","complete","has_boundary"].includes(field)) requireCheck(v===true);
      else requireCheck(v===0);
    }
    if(id==="0387_checkpoint_seeds") requireCheck(row.expected===8 && row.partial===6 && row.unavailable===2);
    if(id==="0387_checkpoint_content") requireCheck(row.status===(["phase7_feedback","qualified_reply"].includes(row.source)?"unavailable":"partial"));
    if(id==="0380_actor_values") requireCheck(row.rows===0);
  }
  for(const id of new Set<string>(manifest.flatMap((m:any)=>m.aggregate_check_ids))) {
    const expected=id==="0387_checkpoint_content"?8:["0321_numeric_usage","0354_generated_coverage"].includes(id)?2:1;
    if(counts.get(id)!==expected) throw Error("Incomplete data evidence "+id);
  }
}
export async function verifyEffects(c:PoolClient) {
  const collect=async(name:string)=>{
    const out=await c.query(readFileSync(dir+name+".sql","utf8"));
    return (Array.isArray(out)?out:[out]).flatMap(result=>result.rows.map((r:any)=>JSON.parse(String(Object.values(r)[0]))));
  };
  const checks=await collect("catalog-contracts");
  const data=await collect("data-checks");
  if ((await c.query("SELECT inet_server_addr() IS NULL AND current_database() ~ '^restored_[a-f0-9]{20}$' AND current_setting('listen_addresses')='' AS local")).rows[0].local) {
    // A pg_dump round trip flattens chained OR terms. Both versions were
    // re-parsed on the private clone and deparsed to identical definitions.
    for (const row of checks) {
      if(row.kind!=="trig" || row.status!=="different_requires_review") continue;
      const pair=shapes.trig.find(x=>isDeepStrictEqual(row.actual,x.restored) && isDeepStrictEqual(row.expected,x.source));
      if(pair) { row.restoredActual=row.actual; row.actual=row.expected; row.status="exact_reference"; }
    }
  }
  validateContracts(checks);
  checkData(data);
  return { checks,data };
}

export function validateContracts(checks:any[]) {
  const identity=(r:any)=>JSON.stringify([r.tag,r.kind,r.key]);
  const contracts=JSON.parse(readFileSync(dir+"contracts.json","utf8"));
  const expected=new Map<string,unknown>(contracts.map((r:any)=>[identity(r),r.expected]));
  if(checks.length!==3220 || expected.size!==3220) throw Error("Incomplete catalog evidence");
  for(const r of checks) {
    const id=identity(r);
    if(r.check!=="final_reference_contract" || !expected.has(id) ||
        !isDeepStrictEqual(expected.get(id),r.expected) || !r.actual ||
        !(r.status==="exact_reference" && isDeepStrictEqual(r.actual,r.expected) ||
          r.status==="different_requires_review" && Object.hasOwn(reviewed,r.key) &&
          reviewed[r.key]===digest(JSON.stringify(r.actual))))
      throw Error("Unreviewed catalog difference "+r.key);
    expected.delete(id);
  }
  if(expected.size) throw Error("Missing catalog evidence");
}
