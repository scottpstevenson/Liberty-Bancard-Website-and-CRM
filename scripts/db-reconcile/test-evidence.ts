import {validateContracts} from "./verify-effects";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const fixture=JSON.parse(readFileSync("scripts/db-reconcile/history/contracts.json","utf8"))
  .map((r:any)=>({...r,check:"final_reference_contract",actual:r.expected,status:"exact_reference"}));
validateContracts(fixture);
for (const change of [
  {status:"absent",actual:null},{status:"different_requires_review",actual:{unexpected:true}},
  {actual:{}},{actual:{},expected:{}},fixture[1],{key:"unknown"},{tag:"unknown"}
]) assert.throws(()=>validateContracts([{...fixture[0],...change},...fixture.slice(1)]));
console.log("PASS exact contract set, missing rows, altered data, false equivalence, duplicate identities and unknown keys");
import {checkData} from "./verify-effects";
import fields from "./metrics.json";
const sparse=Object.keys(fields).flatMap(check=>Array.from({length:check==="0387_checkpoint_content"?8:["0321_numeric_usage","0354_generated_coverage"].includes(check)?2:1},()=>({check})));
assert.equal(sparse.length,51);
assert.throws(()=>checkData(sparse));
console.log("PASS sparse aggregate proof rejected");
