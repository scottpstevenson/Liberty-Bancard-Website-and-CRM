import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {digest,verifyBuild} from "../../server/database-release";
import source from "../../server/database-release.json";
import census from "./census.json";
import {checkData,validateContracts} from "./verify-effects";
import assert from "node:assert/strict";
const manifest=JSON.parse(readFileSync("scripts/db-reconcile/history/manifest.json","utf8")).entries;
const special:Record<string,string>={
 "0321":"Numeric types verified. Pre-conversion precision is unknown.",
 "0324":"Both recipient protections verified and conflicting unfiltered business uniqueness absent.",
 "0353":"Both readiness columns have time zones. Original UTC interpretation cannot be established.",
 "0354":"Current generated coverage and retired columns checked. Prior values unavailable.",
 "0355":"Domain lookup retained without obsolete uniqueness.",
 "0360":"No valid email has an undated validation. Changed only the inspected unevidenced cohort.",
 "0375":"Unattempted legacy projections without evidence held. No dispatch performed.",
 "0380":"Actor types and current rows checked. No actor erasure replayed. Prior actors unknown.",
 "0381":"Current labels checked. Original sent versions cannot be reconstructed.",
 "0431":"Current baseline and boundary checked. Historical completeness not attested.",
 "0441":"Current coverage boundary checked. Historical attribution completeness not attested.",
 "0449":"Current assignments inspected. No inferred reassignment or claim about historical intent."
};
verifyBuild();
const proof=JSON.parse(readFileSync(process.argv[2],"utf8"));
const review=process.argv[3];
assert.match(review||"",/^independent-review-[a-f0-9]{8,40}$/);
const {journal,effects,...catalog}=proof.groups;
const {data,checks}=proof.evidence;
assert.equal(proof.ledger,census.ledger);
assert.equal(digest(JSON.stringify(journal)),census.ledger);
assert.equal(digest(JSON.stringify(catalog)),proof.catalog);
validateContracts(checks);
assert.equal(data.length,51);
checkData(data);
assert.match(proof.backup,/^[0-9a-f]{64}$/);
assert.ok(proof.observedAt && effects.includes("protected_queue") && source.required.effects.every(x=>effects.includes(x)));
const records:Record<string,string>={};
const directory="scripts/db-reconcile/evidence/";
mkdirSync(directory,{recursive:true});
for(const entry of census.records) {
 const item=manifest.find((x:any)=>x.tag===entry.tag);
 assert.equal(entry.pair,item.when+"/"+item.sha256);
 const selected=checks.filter((r:any)=>r.tag===entry.tag);
 assert.equal(selected.length,item.final_reference_contract_count);
 const counters=data.filter((r:any)=>item.aggregate_check_ids.includes(r.check));
 const postconditions=selected.map((r:any)=>[r.kind,r.key,r.status==="exact_reference"?"exact":"reviewed equivalent",digest(JSON.stringify(r.actual))]);
 if(!selected.length) {assert.equal(entry.tag.slice(0,4),"0360");assert.equal(counters[0].candidates,0);postconditions.push(["data","undated valid contacts",0]);}
 const dataChecks=counters.length?counters:item.data_effects.map((e:any)=>{
    assert.equal(e.kind,"anonymous_block_review");
    return {statement:e.statement,sqlSha256:digest(e.sql),method:"Checked final schema and native definitions, including applicable retirements"};
 });
 const bytes=JSON.stringify({
    tag:entry.tag,pair:entry.pair,review,catalog:proof.catalog,ledger:proof.ledger,
    scope:"Restored current state after rollback-only repair rehearsal. No assertion of historical execution.",
    result:"verified",observedAt:proof.observedAt,backup:proof.backup,
    note:special[entry.tag.slice(0,4)],postconditions,dataChecks
 },null,1)+"\n";
 writeFileSync(directory+entry.tag+".json",bytes);
 records[entry.pair]=digest(bytes);
}
assert.equal(Object.keys(records).length,165);
writeFileSync("server/database-adoption.json",JSON.stringify({review,source:source.source,catalog:proof.catalog,ledger:census.ledger,evidence:records},null,2)+"\n");
