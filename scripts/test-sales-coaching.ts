import assert from "node:assert/strict";
import { getSalesAdvisorGuidance, getSalesScript, salesScriptGuidance, SALES_SCRIPT_TITLES, type SalesScriptId } from "../shared/sales-advisor-guidance";
import { parseRoleplayTurn, summarizeRoleplayScores } from "../shared/roleplay-scoring";

const exact = getSalesAdvisorGuidance("Show me The 5-Minute Comparison Call Script");
assert.equal(exact?.script?.id, "comparison");
assert.equal(exact?.references[0].href, "/dashboard/training?tab=scripts&script=comparison");
assert.equal(exact?.answer, salesScriptGuidance(getSalesScript("comparison")).answer);
assert.match(getSalesAdvisorGuidance("How does Liberty statement analysis work?")?.answer ?? "", /secure form/);
for (const id of Object.keys(SALES_SCRIPT_TITLES) as SalesScriptId[]) {
  const script = getSalesScript(id);
  assert.ok(script.ask);
  assert.ok(script.next);
  assert.ok(script.references.every(ref => ref.href.startsWith("/")));
}
const valid = parseRoleplayTurn('Okay, why would I switch?\nSCORE_JSON: {"toneScore":8,"clarityScore":9,"objectionAddressed":true,"feedback":"Use {specific evidence}."}');
assert.equal(valid.score?.clarityScore, 9);
const malformed = parseRoleplayTurn("I still need a reason to switch.\nSCORE_JSON: {bad}");
assert.equal(malformed.merchantReply, "I still need a reason to switch.");
assert.equal(malformed.score, null);
assert.equal(parseRoleplayTurn('Okay.\nSCORE_JSON: {"toneScore":0,"clarityScore":9,"objectionAddressed":false,"feedback":"bad"}').score, null);
const unscored = { toneScore: null, clarityScore: null, objectionAddressed: null };
assert.deepEqual(summarizeRoleplayScores([valid.score!, unscored]), {
  avgTone: 8, avgClarity: 9, overallScore: 9, objectionRate: 100, scoredTurns: 1, unscoredTurns: 1,
});
assert.equal(summarizeRoleplayScores([unscored]).overallScore, null);
assert.equal(summarizeRoleplayScores([]).objectionRate, null);
assert.equal(summarizeRoleplayScores([{ toneScore: 8, clarityScore: null, objectionAddressed: true }]).overallScore, null);
assert.equal(summarizeRoleplayScores(Array.from({ length: 20 }, (_, index) => ({
  toneScore: index < 9 ? 9 : 8, clarityScore: index < 9 ? 9 : 8, objectionAddressed: true,
}))).overallScore, 8);
console.log("Shared script lookup, stable sources, and scored/unscored roleplay checks passed.");
