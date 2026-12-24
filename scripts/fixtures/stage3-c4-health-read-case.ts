import assert from "node:assert/strict";
import type {stage3BHttpFixture} from "./stage3-b-http";
import type {privateStage3Browser} from "./private-stage3-browser";

export async function runC4HealthReadCase(
  h:Awaited<ReturnType<typeof stage3BHttpFixture>>,
  b:Awaited<ReturnType<typeof privateStage3Browser>>,
) {
  const {contacts,merchantHealthScores,churnScoreWeights}=await import("../../shared/schema");
  const [contact]=await h.db.insert(contacts).values({firstName:h.prefix,lastName:"Stored Churn Observation",
    email:`${h.prefix}-health-observed@example.test`,phone:"",recordClass:"production",assignedTo:h.email("admin")}).returning();
  const [observation]=await h.db.insert(merchantHealthScores).values({contactId:contact.id,
    churnScore:80,riskTier:"High",computedAt:new Date("2026-10-01T00:00:00Z")}).returning();
  await h.db.delete(churnScoreWeights); // owned private config case only
  await b.navigate("/dashboard/merchant-risk?tab=health&healthView=churn-risk");
  await b.waitFor(/Stored Churn Observation/);await b.waitFor(/No custom score weights are saved/);
  const count=()=>b.evaluate('document.querySelector("[data-testid=text-churn-risk-count]").innerText');
  // The count and the list are separate reads and can finish in either order.
  const settles=async(expected:string)=>{for(let i=0;i<80&&await count()!==expected;i++)await new Promise(done=>setTimeout(done,100));assert.equal(await count(),expected);};
  await settles("1");
  assert.match(await b.evaluate('document.querySelector("[data-testid=churn-record-provenance]").innerText'),/Scores saved (Sep 30|Oct 1), 2026/);
  assert.equal(Number((await h.pool.query("SELECT count(*) FROM churn_score_weights")).rows[0].count),0);
  b.failRead("/api/churn-scores/summary",{exact:true});await b.call("Page.reload");
  await b.waitFor(/The risk totals could not be loaded/);assert.equal(await count(),"—");
  await b.waitFor(/Stored Churn Observation/);
  await b.click('[data-testid="card-churn-tier-low"]');
  await b.waitFor(/No saved scores match/);
  assert.equal((await b.text()).includes("No churn scores computed yet"),false);
  assert.equal(await count(),"—");
  await b.click('[data-testid="card-churn-tier-low"]');await b.waitFor(/Stored Churn Observation/);
  b.failRead(null);b.failRead("/api/churn-scores",{exact:true});await b.call("Page.reload");
  await b.waitFor(/Saved risk scores could not be loaded/);await settles("1");
  b.failRead(null);b.failRead("/api/churn-score-weights",{exact:true});await b.call("Page.reload");
  await b.waitFor(/The score weights could not be loaded/);await b.waitFor(/Stored Churn Observation/);
  await b.screenshot("health-independent-score-config-fault");b.failRead(null);
  for(const path of ["/api/churn-scores/summary","/api/churn-scores","/api/churn-score-weights"]){
    assert.ok(b.readFaults.some(f=>f.path===path&&f.status===503),`Actual fault interception: ${path}`);
  }
  assert.equal(h.externalCalls(),0);
  return {phase:"Health actual scoped model records, observed provenance and independent faults",
    contactId:contact.id,scoreId:observation.id,configGetWrites:0,
    faults:["summary503","scoreCollection503","weightConfig503"],
    outcome:"Unavailable source never becomes zero; unrelated authorized facts remain",
    qualification:"Admin compiled UI/source read handlers; not eligible-merchant denominator, alerts/NPS/threshold/roster/config-write/computation/native or full role/state matrix."};
}
