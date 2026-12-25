#!/usr/bin/env npx tsx
/** Industry AI request building, answer checks and pricing. OpenAI is a stub; nothing leaves the process. */
import assert from "node:assert/strict";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import {
  acceptAiAnswer, askIndustry, buildIndustryRequest, costMicros, INDUSTRY_AI_MODELS, scrubEvidenceText, worstCaseMicros, type AiBusiness,
} from "../server/services/industry/industry-ai";
import { combineWithAi, decideIndustry } from "../server/services/industry/industry-decision";

process.env.NODE_ENV = "test"; process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary();
const tests: Array<[string, () => void | Promise<void>]> = [];
const test = (name: string, run: () => void | Promise<void>) => tests.push([name, run]);
const biz = (businessId: number, name: string, extra: Partial<AiBusiness> = {}): AiBusiness => ({ businessId, name, domain: null, labels: [], website: null, ...extra });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const completion = (results: unknown, usage: any = { prompt_tokens: 900, completion_tokens: 60, total_tokens: 960 }, finish = "stop") =>
  reply({ id: "chatcmpl-test", model: "gpt-6-luna", choices: [{ index: 0, finish_reason: finish, message: { role: "assistant", content: JSON.stringify({ results }) } }], usage });
const env = { AI_INTEGRATIONS_OPENAI_API_KEY: "test-key", AI_INTEGRATIONS_OPENAI_BASE_URL: "https://openai.test/v1" } as any;
const good = { id: 1, industry: "Construction", specialty: "None", confidence: 0.93, quote: "Paving" };

test("only priced models are allowed", () => {
  assert.throws(() => buildIndustryRequest("gpt-unknown", "held", [biz(1, "A")]), /INDUSTRY_AI_MODEL_NOT_PRICED/);
  assert.ok(INDUSTRY_AI_MODELS["gpt-6-luna"]);
});
test("the request has no CRM ids, tools or web search, and asks for no reasoning", () => {
  const body: any = buildIndustryRequest("gpt-6-luna", "held", [biz(987654, "Quarry Lane Works", { domain: "quarrylane.test", labels: ["Contractor services"] })]);
  const text = JSON.stringify(body);
  assert.ok(!text.includes("987654")); assert.ok(!("tools" in body)); assert.ok(!text.includes("web_search"));
  assert.equal(body.reasoning_effort, "none"); assert.equal(body.response_format.json_schema.strict, true);
  assert.ok(text.includes("quarrylane.test"));
});
test("emails, phones and links are removed from evidence", () => {
  const clean = scrubEvidenceText("Call 305-555-0142 or (305) 555 0142, write pat@shop.test, see https://shop.test/x?y=1 for Roofing");
  assert.ok(!/555|@|https?:/.test(clean)); assert.ok(clean.includes("Roofing"));
});
test("the reserved amount is never below the real cost", () => {
  const body = buildIndustryRequest("gpt-6-luna", "website", [biz(1, "Å".repeat(200), { website: "é".repeat(5000) })]);
  const bytes = Buffer.byteLength(JSON.stringify(body));
  assert.ok(worstCaseMicros("gpt-6-luna", body) >= costMicros("gpt-6-luna", { promptTokens: bytes, cachedTokens: 0, completionTokens: body.max_completion_tokens }));
});
test("cost follows the price list", () => {
  assert.equal(costMicros("gpt-6-luna", { promptTokens: 1_000_000, cachedTokens: 0, completionTokens: 0 }), 125_000);
  assert.equal(costMicros("gpt-6-luna", { promptTokens: 0, cachedTokens: 0, completionTokens: 1_000_000 }), 500_000);
});
test("a good answer comes back matched to its business", async () => {
  let calls = 0;
  const r = await askIndustry("gpt-6-luna", "held", [biz(41, "Law Brothers Paving"), biz(42, "Quiet Harbor")], {
    env, fetchImpl: (async () => { calls++; return completion([good, { id: 2, industry: "Unknown", specialty: "None", confidence: 0.1, quote: "" }]); }) as any });
  assert.equal(calls, 1); assert.equal(r.outcome, "answered");
  assert.equal(r.answers.get(41)?.industry, "Construction"); assert.equal(r.answers.get(42)?.industry, null);
  assert.deepEqual(r.usage, { promptTokens: 900, cachedTokens: 0, completionTokens: 60 });
});
test("failed requests are sent once and sorted into free, unclear and paid", async () => {
  for (const [status, outcome] of [[429, "refused"], [401, "refused"], [400, "rejected"], [500, "unclear"]] as const) {
    let calls = 0;
    const r = await askIndustry("gpt-6-luna", "held", [biz(1, "A")], { env, fetchImpl: (async () => { calls++; return reply({ error: { message: "x" } }, status); }) as any });
    assert.equal(calls, 1, `${status} retried`); assert.equal(r.outcome, outcome, String(status));
  }
  const net = await askIndustry("gpt-6-luna", "held", [biz(1, "A")], { env, fetchImpl: (async () => { throw new Error("socket"); }) as any });
  assert.equal(net.outcome, "unclear");
  const cut = await askIndustry("gpt-6-luna", "held", [biz(1, "A")], { env, fetchImpl: (async () => completion([good], undefined, "length")) as any });
  assert.equal(cut.outcome, "unusable"); assert.ok(cut.usage);
  const none = await askIndustry("gpt-6-luna", "held", [biz(1, "A")], { env: {} as any });
  assert.equal(none.outcome, "refused");
});
test("an answer is only accepted when confident, allowed and quoted from the evidence", () => {
  const b = biz(1, "Law Brothers Paving");
  assert.equal(acceptAiAnswer(b, good).industry, "Construction");
  assert.equal(acceptAiAnswer(b, { ...good, confidence: 0.6 }).reason, "INDUSTRY_AI_LOW_CONFIDENCE");
  assert.equal(acceptAiAnswer(b, { ...good, quote: "Roofing" }).reason, "INDUSTRY_AI_QUOTE_NOT_FOUND");
  assert.equal(acceptAiAnswer(b, { ...good, quote: "a" }).reason, "INDUSTRY_AI_QUOTE_NOT_FOUND");
  assert.equal(acceptAiAnswer(b, { ...good, industry: "Paving" }).reason, "INDUSTRY_AI_INVALID");
  assert.equal(acceptAiAnswer(b, { ...good, industry: "Other" }).reason, "INDUSTRY_AI_OTHER_WITHOUT_SPECIALTY");
  assert.equal(acceptAiAnswer(b, undefined).reason, "INDUSTRY_AI_NO_ANSWER");
});
const answer = { step: "held" as const, industry: "Construction", specialty: null, confidence: 0.9, quote: "Paving", model: "gpt-6-luna", domain: null };
test("an AI answer fills a gap, and later free evidence that disagrees holds the business", () => {
  const gap = combineWithAi(decideIndustry([{ source: "derived_vertical", text: "Retail", ref: "b" }]), answer);
  assert.deepEqual([gap.status, gap.industry, gap.source, gap.confidence], ["assigned", "Construction", "ai_held_info", 0.9]);
  const clash = combineWithAi(decideIndustry([{ source: "google_category", text: "Dentist", ref: "g" }]), answer);
  assert.deepEqual([clash.status, clash.reasonCodes[0]], ["held", "INDUSTRY_CONFLICT:google_category=Healthcare|ai_held_info=Construction"]);
  const outside = combineWithAi(decideIndustry([{ source: "imported_label", text: "Health, Wellness & Fitness", ref: "c" }]), answer);
  assert.equal(outside.status, "held");
});
test("an AI answer never overrides a person", () => {
  assert.equal(combineWithAi(decideIndustry([{ source: "manual", text: "Legal", ref: "m" }]), answer).industry, "Legal");
});

let failed = 0;
for (const [name, run] of tests) {
  try { await run(); console.log(`PASS ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}\n  ${(e as Error).message}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
