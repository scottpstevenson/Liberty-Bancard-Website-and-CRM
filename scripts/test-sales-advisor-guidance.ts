import assert from "node:assert/strict";
import { calculateEffectiveRate, getSalesAdvisorGuidance, normalizeAdvisorIndustry } from "../shared/sales-advisor-guidance";

const prompts = [
  ["Give me a short call opener and one discovery question.", /current setup/, "/dashboard/training?tab=docs"],
  ["The merchant says they’re locked into a contract. What should I say?", /termination fee/, "/upload-statement#statement-review-form"],
  ["What should I verify if the merchant wants to keep their current POS?", /outside processor/, "/integrations"],
  ["What should I ask about fleet cards before promising support?", /specific fleet-card program|exact fleet-card program/, "/integrations"],
  ["Give me a short line to ask for a statement and include the secure upload link.", /secure form/, "/upload-statement#statement-review-form"],
  ["A merchant sent their statement. What CRM stage and review task should I use?", /Statement Received.+Preserve any later stage/s, "/dashboard/pipeline"],
  ["What offer path should I recommend for a restaurant doing $30K monthly volume?", /tips, split checks/, "/industries/restaurant-payment-processing"],
] as const;

for (const [prompt, expected, href] of prompts) {
  const result = getSalesAdvisorGuidance(prompt);
  assert.ok(result, prompt);
  assert.match(result.answer, expected, prompt);
  assert.match(result.answer, /What to say.+What to ask next.+Next step/s);
  assert.ok(result.references.some(reference => reference.href === href), prompt);
}

assert.equal(normalizeAdvisorIndustry("Café"), "restaurant");
assert.equal(normalizeAdvisorIndustry("Medical/Dental/Medspa"), "med_spa");
assert.match(getSalesAdvisorGuidance("Give me a call opener", "restaurant")?.answer ?? "", /POS/);
assert.equal(getSalesAdvisorGuidance("Make it shorter and include the statement upload link.", "restaurant"), undefined);
assert.match(getSalesAdvisorGuidance("A merchant processed $30,000 and paid $930 in processing fees. What effective rate is that?")?.answer ?? "", /3\.10%/);
assert.match(getSalesAdvisorGuidance("Volume:$30K; fees:$930.", undefined, "How do I calculate the effective rate?")?.answer ?? "", /3\.10%/);
assert.match(getSalesAdvisorGuidance("What is the effective rate? Processing volume: $0; fees: $930.")?.answer ?? "", /positive card-volume/);
assert.match(getSalesAdvisorGuidance("What is the effective rate? Volume: $20,000; volume: $30,000; fees: $930.")?.answer ?? "", /one positive/);
assert.equal(calculateEffectiveRate(100n, 300n), "33.33%");
assert.equal(calculateEffectiveRate(12_345n, 1_000_000n), "1.23%");
assert.equal(calculateEffectiveRate(0n, 1_000n), "0.00%");
assert.equal(calculateEffectiveRate(-1n, 100n), undefined);
assert.equal(calculateEffectiveRate(1n, 0n), undefined);
console.log("Sales call guidance, industry context, sources, revision routing and effective-rate checks passed.");
