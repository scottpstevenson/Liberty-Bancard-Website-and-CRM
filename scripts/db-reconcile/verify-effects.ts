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
  const counts=new Map<string,number>();
  for(const row of rows) {
    const id=row.check;
    counts.set(id,(counts.get(id)??0)+1);
    const requireCheck=(ok:boolean)=>{if(!ok) throw Error("Data invariant failed "+id);};
    for (const [field,v] of Object.entries(row)) {
      if(["check","rows","table","column","source","expected","partial","unavailable","reason","status"].includes(field)) continue;
      if(field==="columns") {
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
  const unique=new Set(checks.map(r=>JSON.stringify([r.tag,r.kind,r.key])));
  if(checks.length!==3220 || unique.size!==3220) throw Error("Incomplete catalog evidence");
  for(const r of checks) {
    if(r.status!=="exact_reference" && (!r.actual || reviewed[r.key]!==digest(JSON.stringify(r.actual)))) throw Error("Unreviewed catalog difference "+r.key);
  }
  checkData(data);
  return { checks,data };
}
