#!/usr/bin/env npx tsx
/** Industry assignment against a disposable Postgres. Websites and OpenAI are stubs. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "./certification-provider-deny";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";

process.env.VG_PROVIDER_DENY_MODE = "1";
process.env.MERCHANT_DATA_ENCRYPTION_KEY ??= randomBytes(32).toString("hex");
await assertDisposableTestInfrastructure({ operation: "industry-assignment" });
applyCertificationProviderDenyBoundary();
const { pool } = await import("../server/db");
const { setManualIndustry, reserveIndustrySpend, readIndustrySettings, INDUSTRY_SETTINGS_KEY, INDUSTRY_STATE_KEY } = await import("../server/services/industry/industry-store");
const { seal } = await import("../server/services/cro03/candidate-evidence-service");
const { processIndustryAssignmentTick } = await import("../server/services/industry/industry-assignment");
const { assertProviderActivation } = await import("../server/services/provider-manifest");
const { estimateIndustryWork } = await import("../server/services/industry/industry-estimate");

const q = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as any[];
const reset = async () => {
  await q(`TRUNCATE business_industries, business_industry_history, industry_ai_requests RESTART IDENTITY`);
  await q(`DELETE FROM system_settings WHERE key = ANY($1)`, [[INDUSTRY_SETTINGS_KEY, INDUSTRY_STATE_KEY]]);
  await asReplica((c) => c.query(`DELETE FROM sfp_paid_candidate_evidence WHERE business_id IN (SELECT id FROM businesses WHERE last_source_type='industry-test')`));
  await q(`DELETE FROM canonical_source_links WHERE business_id IN (SELECT id FROM businesses WHERE last_source_type='industry-test')`);
  await q(`DELETE FROM sdr_merchants WHERE business_id IN (SELECT id FROM businesses WHERE last_source_type='industry-test')`);
  await q(`UPDATE contacts SET archived_at=now(), business_id=NULL WHERE last_name='IndustryTest' AND archived_at IS NULL`);
  await q(`UPDATE businesses SET record_class='test' WHERE last_source_type='industry-test'`);
  await q(`UPDATE provider_controls SET enabled=false, circuit_state='closed' WHERE provider='openai'`);
  delete process.env.CRO03_PROVIDER_TRANSPORT_ENABLED;
};
const business = async (name: string, extra: Record<string, unknown> = {}) => {
  const row: Record<string, unknown> = { canonical_name: name, normalized_name: name.toLowerCase(), record_class: "canonical", last_source_type: "industry-test", state: "OR", ...extra };
  const keys = Object.keys(row);
  return Number((await q(`INSERT INTO businesses(${keys.join(",")}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(row)))[0].id);
};
let seq = 0;
const contact = async (businessId: number, industry: string | null, extra: { verified?: boolean; vertical?: string; manual?: boolean } = {}) => {
  const id = Number((await q(`INSERT INTO contacts(first_name,last_name,email,phone,industry,vertical,manual_vertical_override,business_id,record_class) VALUES('Sample','IndustryTest',$5,'',$1,$2,$3,$4,'production') RETURNING id`,
    [industry, extra.vertical ?? null, extra.manual ?? false, businessId, `sample-${Date.now()}-${++seq}@industry.test`]))[0].id);
  if (extra.verified !== false) await linkVerified(id, businessId);
  return id;
};
/** Builds rows whose real writers need a full import or outreach run behind them. */
const asReplica = async (write: (c: any) => Promise<unknown>) => {
  const c = await pool.connect();
  try { await c.query("BEGIN"); await c.query("SET LOCAL session_replication_role=replica"); await write(c); await c.query("COMMIT"); }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
};
const linkVerified = (contactId: number, businessId: number) => asReplica((c) =>
    c.query(`INSERT INTO contact_business_link_decisions(id,contact_id,business_id,decision,decision_key,revision,created_at) VALUES(gen_random_uuid(),$1,$2,'verified',$3,1,now())`, [contactId, businessId, `industry-test:${contactId}:${++seq}:${Date.now()}`]));
/** A matched listing's category, sealed the way the listing lookups store it. */
const listing = async (businessId: number, category: string) => {
  const e = seal("listing_category", category);
  await asReplica((c) => c.query(`INSERT INTO sfp_paid_candidate_evidence(business_id,provider,subject_type,field,envelope_ciphertext,envelope_nonce,envelope_tag,normalized_value_hash,masked_value,candidate_metadata)
    VALUES($1,'serper','business','listing_category',$2,$3,$4,$5,$6,'{"acceptedIdentityMatch":true}')`, [businessId, e.ciphertext, e.nonce, e.tag, e.normalizedValueHash, e.maskedValue]));
};
const settings = (value: Record<string, unknown>) => q(`INSERT INTO system_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [INDUSTRY_SETTINGS_KEY, JSON.stringify(value)]);
const label = async (id: number) => (await q(`SELECT * FROM business_industries WHERE business_id=$1`, [id]))[0];
const FREE = { freeEnabled: true };
const PAID = { freeEnabled: true, aiHeldEnabled: true, aiWebsiteEnabled: true, totalLimitUsd: 1, dailyLimitUsd: 1 };
const openPaid = async () => { process.env.CRO03_PROVIDER_TRANSPORT_ENABLED = "true"; await q(`UPDATE provider_controls SET enabled=true WHERE provider='openai'`); };
/** Answers from a table keyed by business name; records every request. */
const ai = (table: Record<string, any>, over: { status?: number } = {}) => {
  const seen: any[][] = [];
  const fetchImpl = (async (_url: any, init: any) => {
    const body = JSON.parse(String(init.body)); const list = JSON.parse(body.messages[1].content).businesses; seen.push(list);
    if (over.status) return new Response(JSON.stringify({ error: { message: "no" } }), { status: over.status, headers: { "content-type": "application/json" } });
    const results = list.map((b: any) => ({ id: b.id, specialty: "None", ...(table[b.name] ?? { industry: "Unknown", confidence: 0, quote: "" }) }));
    return new Response(JSON.stringify({ id: "chatcmpl-test", model: body.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ results }) } }],
      usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as any;
  return { fetchImpl, seen, names: () => seen.flat().map((b) => b.name) };
};
const page = (extra: Record<string, unknown> = {}) => ({ sourceUrl: "", pageType: "", jsonLdTypes: [], titleTokens: [], metaTokens: [], serviceTokens: [], categoryTokens: [], titleText: "", headings: [], serviceDescriptions: [], capturedAt: "", contentHash: "h1", ...extra });
const aiDeps = (stub: ReturnType<typeof ai>, readWebsite: any = async () => ({ error: "http_404" })) => ({
  fetchImpl: stub.fetchImpl, readWebsite, assertActivation: () => {}, env: { ...process.env, AI_INTEGRATIONS_OPENAI_API_KEY: "test-key", AI_INTEGRATIONS_OPENAI_BASE_URL: "https://openai.test/v1" } as any });
/** Lets the next tick start a new sweep straight away. */
const again = () => q(`DELETE FROM system_settings WHERE key=$1`, [INDUSTRY_STATE_KEY]);

const tests: Array<[string, () => Promise<void>]> = [];
const test = (name: string, run: () => Promise<void>) => tests.push([name, run]);

test("closed by default: missing, malformed or half-open settings do nothing paid", async () => {
  const id = await business("Copperline Roofing Co");
  assert.equal((await processIndustryAssignmentTick()).state, "closed");
  assert.equal(await label(id), undefined);
  await settings({ freeEnabled: "yes", aiHeldEnabled: 1 });
  assert.equal((await processIndustryAssignmentTick()).state, "closed");
  await settings({ aiHeldEnabled: true, totalLimitUsd: "lots", dailyLimitUsd: -4, model: "gpt-unknown" });
  const s = await readIndustrySettings();
  assert.deepEqual([s.totalLimitUsd, s.dailyLimitUsd, s.model], [0, 0, null]);
});
test("free sweep labels every state and industry, keeps source and history, and leaves targeting fields alone", async () => {
  const law = await business("Quiet Harbor", { state: "ME" }); await contact(law, "Law Practice");
  const farm = await business("Long Acre", { state: "IA" }); await contact(farm, "Farming");
  const roof = await business("Copperline Roofing Co", { state: "WA" });
  const google = await business("Blue Moon", { state: "TX", vertical: "Restaurant" });
  await listing(google, "Auto repair shop");
  const nameOnly = await business("Blue Moon Enterprises");
  const before = await q(`SELECT id,vertical,sub_vertical,industry_primary,industry_secondary,effective_vertical_id,updated_at FROM businesses WHERE last_source_type='industry-test' ORDER BY id`);
  await settings(FREE);
  const r = await processIndustryAssignmentTick();
  assert.equal(r.state, "ran"); assert.equal(r.sweepComplete, true);
  assert.deepEqual([(await label(law)).industry, (await label(law)).source, Number((await label(law)).confidence)], ["Legal", "imported_label", 0.9]);
  assert.deepEqual([(await label(farm)).industry, (await label(farm)).specialty], ["Other", "Agriculture"]);
  assert.equal((await label(roof)).industry, "Construction");
  assert.deepEqual([(await label(google)).industry, (await label(google)).source], ["Auto", "google_category"]);
  assert.deepEqual([(await label(nameOnly)).status, (await label(nameOnly)).ai_priority], ["no_evidence", null]);
  assert.equal((await q(`SELECT count(*)::int n FROM business_industry_history`))[0].n, 5);
  assert.deepEqual(await q(`SELECT id,vertical,sub_vertical,industry_primary,industry_secondary,effective_vertical_id,updated_at FROM businesses WHERE last_source_type='industry-test' ORDER BY id`), before);
  await again(); await processIndustryAssignmentTick();
  assert.equal((await q(`SELECT count(*)::int n FROM business_industry_history`))[0].n, 5, "unchanged evidence rewrote history");
});
test("disagreeing evidence is held with a reason and never sent to AI", async () => {
  const id = await business("Quiet Harbor", { website_domain: "quietharbor.test" }); await contact(id, "Retail"); await contact(id, "Law Practice");
  await settings(PAID); await openPaid(); const stub = ai({});
  await processIndustryAssignmentTick(aiDeps(stub));
  assert.equal((await label(id)).status, "held"); assert.match((await label(id)).reason_codes[0], /^INDUSTRY_CONFLICT:/);
  assert.equal(stub.seen.length, 0);
});
test("reads a sealed Google category and an accepted outreach classification without changing either", async () => {
  const sealed = await business("Quiet Harbor"); const accepted = await business("Silver Fern"); const unsettled = await business("Red Kite");
  await listing(sealed, "Auto repair shop");
  await asReplica(async (c) => {
    for (const [id, outcome, vertical, tier] of [[accepted, "target", "Beauty/Spa", "resolved_high"], [unsettled, "review_required", null, null]] as const) {
      await c.query(`INSERT INTO sfp_classification_evidence(business_id,evidence_hash,classifier_version,taxonomy_version,policy_version,outcome,idempotency_key,resolved_vertical_id,admission_tier) VALUES($1,'h',4,2,1,$2,$3,$4,$5)`, [id, outcome, `industry-test:${id}`, vertical, tier]);
    }
  });
  await settings(FREE); await processIndustryAssignmentTick();
  assert.deepEqual([(await label(sealed)).industry, (await label(sealed)).source], ["Auto", "google_category"]);
  assert.deepEqual([(await label(accepted)).industry, (await label(accepted)).source], ["Salon/Spa", "accepted_classification"]);
  assert.equal((await label(unsettled)).industry, null);
  const key = process.env.MERCHANT_DATA_ENCRYPTION_KEY; delete process.env.MERCHANT_DATA_ENCRYPTION_KEY;
  try { await again(); await processIndustryAssignmentTick(); assert.equal((await label(sealed)).industry, "Auto", "an unreadable category must not wipe the label"); }
  finally { process.env.MERCHANT_DATA_ENCRYPTION_KEY = key; }
});
const importedCompany = (businessId: number, host: string, raw: unknown) => q(`INSERT INTO canonical_source_links(business_id,source_system,source_type,stable_key,raw_evidence) VALUES($1,'crm','imported_company_website',$2,$3)`, [businessId, host, JSON.stringify(raw)]);
test("reads the labels an import left on the business's source link; mixed ones are held, guesses and junk do not decide", async () => {
  const verification = "import_derived_not_independently_verified";
  const law = await business("Quiet Harbor"); await importedCompany(law, "quietharbor.test", { industryLabels: [{ label: "Law Practice", contacts: 12 }], verticalLabels: [{ label: "Restaurant", contacts: 12 }], verification });
  const mixed = await business("Silver Fern"); await importedCompany(mixed, "silverfern.test", { industryLabels: [{ label: "Retail", contacts: 9 }, { label: "Farming", contacts: 1 }], verification });
  const guess = await business("Red Kite"); await importedCompany(guess, "redkite.test", { industryLabels: [], verticalLabels: [{ label: "Restaurant", contacts: 3 }], verification });
  const junk = await business("Long Acre"); await importedCompany(junk, "longacre.test", { industryLabels: "Retail", verticalLabels: [null, 4, { label: 7 }] });
  await settings(FREE); await processIndustryAssignmentTick();
  const row = await label(law);
  assert.deepEqual([row.industry, row.source, Number(row.confidence)], ["Legal", "imported_company_label", 0.88]);
  assert.match(row.evidence.find((e: any) => e.source === "imported_company_label").ref, /^canonical_source_links:/);
  assert.equal((await label(mixed)).status, "held"); assert.equal((await label(guess)).status, "unresolved"); assert.equal((await label(junk)).status, "no_evidence");
});
test("an unverified contact link is a hint only", async () => {
  const id = await business("Quiet Harbor"); await contact(id, "Law Practice", { verified: false });
  await settings(FREE); await processIndustryAssignmentTick();
  assert.deepEqual([(await label(id)).status, (await label(id)).ai_priority], ["unresolved", 3]);
});
test("a person's choice wins, is audited, survives new evidence and can be cleared", async () => {
  const id = await business("Copperline Roofing Co");
  await settings(FREE); await processIndustryAssignmentTick();
  await setManualIndustry({ businessId: id, industry: "Legal", actorId: "user-test" });
  await listing(id, "Auto repair shop");
  await again(); await processIndustryAssignmentTick();
  assert.deepEqual([(await label(id)).industry, (await label(id)).source, (await label(id)).decided_by], ["Legal", "manual", "user-test"]);
  assert.equal((await q(`SELECT count(*)::int n FROM audit_logs WHERE action='business_industry_set' AND entity_id=$1`, [id]))[0].n, 1);
  await assert.rejects(setManualIndustry({ businessId: id, industry: "Spaceships", actorId: "user-test" }), /INDUSTRY_NOT_ALLOWED/);
  await assert.rejects(setManualIndustry({ businessId: id, industry: "Other", actorId: "user-test" }), /INDUSTRY_SPECIALTY_REQUIRED/);
  await setManualIndustry({ businessId: id, industry: null, actorId: "user-test" });
  assert.equal((await label(id)).status, "held", "back to automatic: name and category disagree");
});
test("a person's choice on a verified contact counts", async () => {
  const id = await business("Quiet Harbor"); await contact(id, "Retail", { vertical: "Healthcare", manual: true });
  await settings(FREE); await processIndustryAssignmentTick();
  assert.deepEqual([(await label(id)).industry, (await label(id)).source], ["Healthcare", "manual_contact"]);
});
test("AI runs only when every switch is open", async () => {
  await business("Law Brothers Curbs", { website_domain: "curbs.test" });
  const stub = ai({}); let deps = aiDeps(stub);
  await settings(PAID);
  assert.match((await processIndustryAssignmentTick(deps)).aiBlocked!, /TRANSPORT_CLOSED/);
  process.env.CRO03_PROVIDER_TRANSPORT_ENABLED = "true"; deps = aiDeps(stub); await again();
  assert.match((await processIndustryAssignmentTick(deps)).aiBlocked!, /PROVIDER_CLOSED/);
  await openPaid(); await again();
  await settings({ ...PAID, totalLimitUsd: 0 });
  assert.match((await processIndustryAssignmentTick(deps)).aiBlocked!, /NO_SPENDING_LIMIT/);
  await settings(PAID); await again();
  const activate = (caller: string) => assertProviderActivation({ sourceId: "openai_classification", caller, explicitPaidApproval: true });
  assert.doesNotThrow(() => activate("server/services/industry/industry-assignment.ts"), "the shared provider list approves the industry run");
  assert.match((await processIndustryAssignmentTick({ ...deps, assertActivation: () => activate("server/services/industry/someone-else.ts") })).aiBlocked!, /NOT_APPROVED/, "a caller the shared provider list does not name is refused");
  assert.equal(stub.seen.length, 0);
});
test("AI order and exclusions: website or category first, then labels, then contact only; name-only, customers and do-not-contact never", async () => {
  await business("Name Alone Enterprises");
  const c = await business("Contact Only"); await contact(c, null);
  const l = await business("Label Broad"); await contact(l, "Consumer Services");
  await business("Site Known", { website_domain: "siteknown.test" });
  const customer = await business("Existing Customer", { website_domain: "customer.test" });
  await q(`INSERT INTO sdr_merchants(business_id,business_name,existing_customer_flag) VALUES($1,'Existing Customer',true)`, [customer]);
  const dnc = await business("Do Not Contact", { website_domain: "dnc.test" });
  await q(`INSERT INTO sdr_merchants(business_id,business_name,do_not_contact_flag) VALUES($1,'Do Not Contact',true)`, [dnc]);
  await business("Suppressed One", { website_domain: "sup.test", status: "suppressed" });
  await business("Test Company", { website_domain: "testco.test" });
  await settings({ ...PAID, aiWebsiteEnabled: false }); await openPaid(); const stub = ai({});
  await processIndustryAssignmentTick(aiDeps(stub));
  assert.deepEqual(stub.names(), ["Site Known", "Label Broad", "Contact Only"]);
});
test("a held-information answer is stored with cost, and unchanged evidence is never asked again", async () => {
  const id = await business("Law Brothers Curbs", { website_domain: "curbs-and-paving.test" });
  const unsure = await business("Quiet Harbor", { website_domain: "quietharbor.test" });
  await settings({ ...PAID, aiWebsiteEnabled: false }); await openPaid();
  const stub = ai({ "Law Brothers Curbs": { industry: "Construction", confidence: 0.92, quote: "curbs and paving" } });
  await processIndustryAssignmentTick(aiDeps(stub));
  const row = await label(id);
  assert.deepEqual([row.status, row.industry, row.source, Number(row.confidence), row.ai_answer.model], ["assigned", "Construction", "ai_held_info", 0.92, "gpt-6-luna"]);
  assert.equal((await label(unsure)).status, "unresolved"); assert.ok((await label(unsure)).reason_codes.includes("INDUSTRY_AI_UNKNOWN"));
  const spend = (await q(`SELECT * FROM industry_ai_requests`));
  assert.deepEqual([spend.length, spend[0].state, Number(spend[0].settled_micros), spend[0].prompt_tokens], [1, "settled", 175, 1000]);
  await again(); await processIndustryAssignmentTick(aiDeps(stub)); assert.equal(stub.seen.length, 1, "asked twice about the same evidence");
  assert.equal((await label(id)).industry, "Construction", "the sweep kept the answer");
  await contact(unsure, "Consumer Services"); await again(); await processIndustryAssignmentTick(aiDeps(stub));
  assert.equal(stub.seen.length, 2); assert.deepEqual(stub.seen[1].map((b) => b.name), ["Quiet Harbor"], "new evidence is asked once");
});
test("website step: free site type first, then the page text, once", async () => {
  const typed = await business("Quiet Harbor", { website_domain: "typed.test" });
  const text = await business("Silver Fern", { website_domain: "text.test" });
  const down = await business("Long Acre", { website_domain: "down.test" });
  const social = await business("Red Kite", { website_domain: "facebook.com" });
  const reads: string[] = [];
  const read = async (url: string) => { reads.push(url);
    return url.includes("typed") ? page({ jsonLdTypes: ["Dentist"] }) : url.includes("text") ? page({ titleText: "Silver Fern", serviceDescriptions: ["We install and repair stone patios and retaining walls across the valley."] }) : { error: "http_503" }; };
  const stub = ai({ }); const base = stub.fetchImpl;
  stub.fetchImpl = (async (u: any, init: any) => { const list = JSON.parse(JSON.parse(init.body).messages[1].content).businesses;
    if (!list[0].website_text) return base(u, init);
    stub.seen.push(list); return new Response(JSON.stringify({ id: "c", model: "gpt-6-luna", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ results: list.map((b: any) => ({ id: b.id, industry: "Construction", specialty: "None", confidence: 0.9, quote: "stone patios" })) }) } }], usage: { prompt_tokens: 800, completion_tokens: 40, total_tokens: 840 } }), { status: 200, headers: { "content-type": "application/json" } }); }) as any;
  await settings(PAID); await openPaid();
  await processIndustryAssignmentTick(aiDeps(stub, read));
  assert.deepEqual([(await label(typed)).industry, (await label(typed)).source], ["Healthcare", "website_type"]);
  assert.deepEqual([(await label(text)).industry, (await label(text)).source], ["Construction", "ai_website_text"]);
  assert.equal((await label(down)).site_state, "retry"); assert.equal((await label(social)).ai_priority, null, "a social page is not a website");
  assert.ok(!reads.some((u) => u.includes("facebook"))); assert.equal(stub.seen.length, 2);
  assert.ok(stub.seen[1].every((b: any) => b.name === "Silver Fern"));
  await again(); await processIndustryAssignmentTick(aiDeps(stub, read)); assert.equal(reads.length, 3); assert.equal(stub.seen.length, 2);
  assert.equal((await label(typed)).industry, "Healthcare");
  await q(`UPDATE businesses SET website_domain='other.test' WHERE id=$1`, [text]); await again();
  await settings(FREE); await processIndustryAssignmentTick(aiDeps(stub, read));
  assert.equal((await label(text)).status, "unresolved", "an answer read from the old website is dropped when the website changes");
});
test("a page that has not changed is not asked about again after the 90-day re-read", async () => {
  const id = await business("Silver Fern", { website_domain: "text.test" });
  const stub = ai({}); let reads = 0;
  const read = async () => { reads++; return page({ titleText: "Silver Fern", serviceDescriptions: ["Welcome to our lovely little corner of the internet, friends."] }); };
  await settings(PAID); await openPaid(); await processIndustryAssignmentTick(aiDeps(stub, read));
  assert.deepEqual([reads, stub.seen.length, (await label(id)).site_state], [1, 2, "done"]);
  await q(`UPDATE business_industries SET site_checked_at=now()-interval '91 days' WHERE business_id=$1`, [id]);
  await again(); await processIndustryAssignmentTick(aiDeps(stub, read));
  assert.deepEqual([reads, stub.seen.length], [2, 2]);
});
test("the spending limit is hard, also when requests race", async () => {
  await settings({ ...PAID, totalLimitUsd: 0.001, dailyLimitUsd: 1 });
  const s = await readIndustrySettings();
  const got = await Promise.all(Array.from({ length: 8 }, () => reserveIndustrySpend(s, { step: "held", model: "gpt-6-luna", businessCount: 1, micros: 300 })));
  assert.equal(got.filter(Boolean).length, 3);
  assert.equal(await reserveIndustrySpend({ ...s, totalLimitUsd: 1, dailyLimitUsd: 0.001 }, { step: "held", model: "gpt-6-luna", businessCount: 1, micros: 300 }), null);
});
test("an unclear failure stays counted as spent, a refusal is released, and AI pauses", async () => {
  const id = await business("Law Brothers Curbs", { website_domain: "curbs.test" });
  await settings({ ...PAID, aiWebsiteEnabled: false }); await openPaid();
  let stub = ai({}, { status: 500 }); let r = await processIndustryAssignmentTick(aiDeps(stub));
  assert.equal(stub.seen.length, 1); assert.match(r.aiBlocked!, /HTTP_500/);
  let led = (await q(`SELECT * FROM industry_ai_requests ORDER BY created_at DESC LIMIT 1`))[0];
  assert.deepEqual([led.state, led.settled_micros], ["unclear", null]);
  assert.match((await processIndustryAssignmentTick(aiDeps(stub))).aiBlocked!, /PAUSED/); assert.equal(stub.seen.length, 1);
  await again(); stub = ai({}, { status: 429 }); await processIndustryAssignmentTick(aiDeps(stub));
  led = (await q(`SELECT * FROM industry_ai_requests ORDER BY created_at DESC LIMIT 1`))[0];
  assert.deepEqual([led.state, Number(led.settled_micros)], ["released", 0]);
  assert.equal((await label(id)).held_attempts, 1);
  await again(); stub = ai({}, { status: 500 }); await processIndustryAssignmentTick(aiDeps(stub));
  await again(); await processIndustryAssignmentTick(aiDeps(stub)); assert.equal(stub.seen.length, 1, "gives up after two unclear attempts");
});
test("only one run at a time", async () => {
  await business("Copperline Roofing Co"); await settings(FREE);
  const states = (await Promise.all([processIndustryAssignmentTick(), processIndustryAssignmentTick(), processIndustryAssignmentTick()])).map((r) => r.state).sort();
  assert.equal(states.filter((s) => s === "ran").length >= 1, true); assert.ok(states.every((s) => ["ran", "busy", "idle"].includes(s)));
  assert.equal((await q(`SELECT count(*)::int n FROM business_industry_history`))[0].n, 1);
});
test("the estimate is read-only and counts each step", async () => {
  await business("Copperline Roofing Co"); await business("Name Alone Enterprises");
  await business("Site Known", { website_domain: "siteknown.test" });
  const c = await business("Contact Only"); await contact(c, null);
  const e = await estimateIndustryWork();
  assert.deepEqual([e.businesses, e.free.assigned, e.nameOnlySkipped, e.aiHeldInfo.businesses, e.aiWebsiteText.maximumBusinesses], [4, 1, 1, 2, 1]);
  assert.ok(e.aiHeldInfo.expectedUsd > 0 && e.aiHeldInfo.expectedUsd <= e.aiHeldInfo.worstCaseUsd);
  assert.equal((await q(`SELECT count(*)::int n FROM business_industries`))[0].n, 0);
});

// Other suites may leave businesses in a shared disposable database: set them aside, and put them back at the end.
const others = (await q(`UPDATE businesses SET record_class='unknown' WHERE record_class='canonical' RETURNING id`)).map((r) => r.id);
let failed = 0;
for (const [name, run] of tests) {
  try { await reset(); await run(); console.log(`PASS ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}\n  ${(e as Error).stack?.split("\n").slice(0, 6).join("\n  ")}`); }
}
await reset();
await q(`UPDATE businesses SET record_class='canonical' WHERE id=ANY($1)`, [others]);
assert.equal(getBlockedCertificationNetworkAttemptCount(), 0, "something tried to reach the network");
console.log(`${tests.length - failed}/${tests.length} passed`);
await pool.end();
process.exit(failed ? 1 : 0);
