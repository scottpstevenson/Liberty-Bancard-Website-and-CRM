#!/usr/bin/env tsx
/**
 * What the older Serper callers may no longer do: assume Florida, take the first search result as a website, search for
 * people, buy the same contact again every day, or look up registry entities without being switched on.
 * Disposable migrated database, made-up records, every network request answered locally.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

process.env.SERPER_API_KEY = "stub-key-not-real";
process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "stub-key-not-real";
process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "https://ai.test/v1";
process.env.MERCHANT_DATA_ENCRYPTION_KEY ||= "disposable-test-only";
await assertDisposableTestInfrastructure({ operation: "serper-spend-guards" });

let checks = 0;
const check = (ok: unknown, label: string, detail?: unknown) => {
  if (!ok) console.error(`  ✗ ${label}`, detail ?? "");
  assert.ok(ok, label); checks++; console.log(`  ✓ ${label}`);
};

const sent: string[] = [];
let answer: any = { organic: [], credits: 1 };
const otherHosts = new Set<string>();
const googled: string[] = [];
globalThis.fetch = (async (input: any, init: any) => {
  const url = new URL(String(input?.url ?? input));
  if (url.hostname.endsWith("serper.dev")) {
    sent.push(String(JSON.parse(String(init.body)).q));
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url.hostname === "ai.test") return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200, headers: { "content-type": "application/json" } });
  otherHosts.add(url.hostname);
  if (/(^|\.)google\./.test(url.hostname)) googled.push(url.searchParams.get("q") ?? "");
  throw new Error("offline");
}) as any;

const { pool } = await import("../../server/db");
const { searchBusiness, searchBusinessContacts, searchBusinessEmail } = await import("../../server/services/serper");
const { lookupBusinessIdentity } = await import("../../server/services/serper-business-identity");
const enrichment = await import("../../server/services/enrichment");
const sunbiz = await import("../../server/services/sunbiz-enrichment");
const one = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0];
await pool.query(`UPDATE serper_control SET enabled=true`);
const take = () => sent.splice(0);

console.log("No state is ever assumed");
await searchBusiness("Cedar Dental LLC");
await searchBusiness("Cedar Dental LLC", "Tulsa");
await searchBusiness("Cedar Dental LLC", "Tulsa", "OK");
await searchBusinessEmail("Cedar Dental LLC");
await searchBusinessEmail("Cedar Dental LLC", undefined, "Tulsa");
await searchBusinessContacts("Cedar Dental LLC");
await searchBusinessContacts("Cedar Dental LLC", "Tulsa");
const queries = take();
check(queries.length === 7 && !queries.some(q => /florida|\bFL\b/i.test(q)), "seven searches without a Florida record mention no Florida", queries);
check(queries[2] === "Cedar Dental Tulsa, OK", "a known city and state are used", queries[2]);
check(!queries.some(q => /undefined|null|\s{2}|,\s*$/.test(q)), "missing parts leave no debris in the query", queries);

console.log("A website has to be proven");
const organic = [{ title: "Someone Else", link: "https://www.first-result.test/", snippet: "", position: 1 }];
const panel = (over: any = {}) => ({ title: "Cedar Dental", website: "https://www.cedar.test/", address: "101 Health Ave, Tulsa, OK 74103", phone: "(918) 555-0123", ...over });
const website = async (kg: any, known: any = {}, state: string | undefined = "OK", city: string | undefined = "Tulsa") => {
  answer = { organic, ...(kg ? { knowledgeGraph: kg } : {}), credits: 1 };
  const [a, b] = [await searchBusiness("Cedar Dental LLC", city, state, known), await searchBusinessContacts("Cedar Dental LLC", city, known.streetAddress, state)];
  return { main: a.website, contacts: b.website, organic: a.organicUrls };
};
let w = await website(null);
check(w.main === null && w.contacts === null, "the first search result is not a website", w);
check(w.organic.length === 1, "result links are still returned for the processor check");
w = await website(panel());
check(w.main === "cedar.test" && w.contacts === "cedar.test", "a business panel with the same name, city and state is", w);
w = await website(panel({ address: undefined, phone: undefined, attributes: { Address: "101 Health Ave, Tulsa, OK 74103" } }));
check(w.main === "cedar.test", "the panel's address is also read from its attributes", w);
check((await website(panel({ title: "Harbor Law" }))).main === null, "a panel for another business is not");
check((await website(panel({ address: "101 Health Ave, Austin, TX 78701" }))).main === null, "a panel in another state is not");
check((await website(panel({ address: undefined }))).main === null, "a panel with nothing to compare is not");
check((await website(panel({ address: undefined }), { phone: "918-555-0123" }, undefined, undefined)).main === "cedar.test", "a matching phone is enough without a location");
take();

console.log("Review counts");
{
  const outcome = await lookupBusinessIdentity(
    { businessName: "Miami Dental Center LLC", zip: "33101", city: "Miami", state: "FL" },
    { caller: "test", gateway: { executeSearch: async () => ({ ok: true, blocked: false, status: 200, data: { places: [{ title: "Miami Dental Center", address: "123 Main St, Miami, FL 33101", website: "miamidentalcenter.test", phoneNumber: "(305) 555-1234", rating: 4.5, ratingCount: 120 }] } }) } as any });
  check(outcome.kind === "accepted_match" && outcome.accepted?.reviewCount === 120, "the provider's ratingCount is stored as the review count", outcome.accepted);
  const locations: unknown[] = [];
  await lookupBusinessIdentity({ businessName: "Cedar Dental LLC" }, { caller: "test", gateway: { executeSearch: async (_e: string, p: any) => { locations.push(p.location); return { ok: true, blocked: false, status: 200, data: { places: [], organic: [] } }; } } as any });
  check(locations.length > 0 && !locations.some(l => /florida/i.test(String(l))), "a business without a place is not searched in Florida", locations);
}

console.log("Contacts");
const tag = randomUUID().slice(0, 8);
const contact = async (over: Record<string, unknown>) => {
  const all: Record<string, unknown> = { first_name: "Pat", last_name: "Example", email: "", phone: "9185550123", company_name: `Cedar ${tag}`, city: "Tulsa", state: "OK", ...over };
  const keys = Object.keys(all);
  return Number((await one(`INSERT INTO contacts(${keys.join(",")}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(all))).id);
};
const due = async (id: number) => (await enrichment.getContactIdsNeedingEnrichment(1_000_000)).includes(id);
answer = { organic: [], credits: 1 };
const nobody = await contact({ company_name: "" }), selfNamed = await contact({ company_name: "Pat  Example" });
check(!(await due(nobody)) && !(await due(selfNamed)), "a contact without a company, or whose company is just their own name, is not picked");
await enrichment.enrichContactBatch([nobody, selfNamed]);
check(take().length === 0, "and is not searched even when asked for by id");
const noState = await contact({ company_name: `Birch ${tag}`, city: null, state: null });
await enrichment.enrichContactBatch([noState]);
const contactQueries = take();
check(contactQueries.length > 0 && !contactQueries.some(q => /florida|\bFL\b/i.test(q)), "a contact without a state is not searched in Florida", contactQueries);

const c = await contact({});
const age = (id: number, interval: string) => pool.query(`UPDATE enrichment_runs SET started_at=now()-$2::interval WHERE contact_id=$1`, [id, interval]);
check(await due(c), "a contact with a company is picked");
await enrichment.enrichContactBatch([c]);
check(!(await due(c)), "and left alone after a completed search");
await age(c, "3 days");
check(!(await due(c)), "still left alone three days later");
for (const [column, value, back] of [["company_name", `Cedar ${tag} Family`, `Cedar ${tag}`], ["phone", "9185550199", "9185550123"], ["city", "Broken Arrow", "Tulsa"], ["address", "101 Health Ave", null]] as const) {
  await pool.query(`UPDATE contacts SET ${column}=$2 WHERE id=$1`, [c, value]);
  check(await due(c), `a changed ${column} reopens it`);
  await pool.query(`UPDATE contacts SET ${column}=$2 WHERE id=$1`, [c, back]);
}
await pool.query(`UPDATE contacts SET phone='(918) 555-0123', title='Owner' WHERE id=$1`, [c]);
check(!(await due(c)), "a reformatted phone or an unrelated edit does not");
await age(c, "91 days");
check(await due(c), "the wait ends after ninety days");

const older = await contact({ company_name: `Maple ${tag}` });
await pool.query(`INSERT INTO enrichment_runs(contact_id,provider,job_type,status,started_at) VALUES($1,'serper','email_lookup','no_match',now()-interval '5 days')`, [older]);
check(!(await due(older)), "searches made before this change count as recent too");

const gains = await contact({ company_name: `Willow ${tag}`, phone: "" });
answer = { organic: [], knowledgeGraph: { title: `Willow ${tag}`, phone: "(918) 555-0177" }, credits: 1 };
await enrichment.enrichContactBatch([gains]);
check((await one(`SELECT phone FROM contacts WHERE id=$1`, [gains])).phone.replace(/\D/g, "").endsWith("9185550177"), "a found phone is saved");
check(!(await due(gains)), "and a phone the search itself filled in does not buy the search again");

answer = { organic: [], credits: 1 };
const dead = await contact({ company_name: `Aspen ${tag}`, website: `aspen-${tag}.test` });
const realCrawl = enrichment._crawlerDeps.crawlFirstPartyContactEmails;
enrichment._crawlerDeps.crawlFirstPartyContactEmails = async () => ({ candidates: [], fetchCompleted: false, pagesAttempted: 0 });
await enrichment.enrichContactBatch([dead]);
check(take().length > 0 && !(await due(dead)), "a contact whose website cannot be reached is not bought again on the next pass");
await pool.query(`UPDATE enrichment_runs SET started_at=now()-interval '8 days' WHERE contact_id IS NULL`);
check(await due(dead), "it is tried again a week later");
enrichment._crawlerDeps.crawlFirstPartyContactEmails = realCrawl;

console.log("Registry entities");
const entity = async () => Number((await one(
  `INSERT INTO sunbiz_entities(entity_name,filing_number,principal_address,principal_city,principal_state,officers,registered_agent_name)
   VALUES($1,$2,'10 Palm Way','Miami','FL','[{"title":"Manager","name":"Pat Example"}]'::jsonb,'Pat Example') RETURNING id`,
  [`Palm ${tag} LLC`, randomUUID().slice(0, 12)])).id);
const setting = (value: unknown) => pool.query(
  `INSERT INTO system_settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [sunbiz.REGISTRY_SERPER_SETTING_KEY, JSON.stringify(value)]);
take(); otherHosts.clear();
await sunbiz.deepEnrichEntity(await entity());
await sunbiz.enrichSunbizEntity(await entity());
check(take().length === 0, "are not looked up through Serper by default");
// The older free Facebook, LinkedIn and BBB steps find their page through a "site:" query and are unchanged.
check(!googled.some(q => !q.startsWith("site:")), "and the skipped steps do not scrape Google instead", googled);
for (const bad of [{ enabled: "true" }, { enabled: 1 }, true, []]) {
  await setting(bad);
  await sunbiz.deepEnrichEntity(await entity());
}
check(take().length === 0, "a malformed setting stays off");
await setting({ enabled: true });
await sunbiz.deepEnrichEntity(await entity());
const registry = take();
check(registry.length > 0 && registry.every(q => /\bFL\b/.test(q)), "the setting turns it on, with Florida named by the caller", registry);
check(registry.every(q => !/Pat Example/i.test(q)), "and never by a person's name", registry);

console.log(`\n${checks} checks passed`);
await pool.end();
process.exit(0);
