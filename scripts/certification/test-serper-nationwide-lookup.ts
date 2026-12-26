#!/usr/bin/env tsx
/**
 * Nationwide Serper lookup on a disposable migrated database. Serper is a local stub behind the real gateway, every
 * record is made up, and any other network request fails the run.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

process.env.SERPER_API_KEY = "stub-key-not-real";
process.env.MERCHANT_DATA_ENCRYPTION_KEY ||= "disposable-test-only";
await assertDisposableTestInfrastructure({ operation: "serper-nationwide-lookup" });

const { pool } = await import("../../server/db");
const { SerperGateway } = await import("../../server/services/serper-gateway");
const nationwide = await import("../../server/services/serper-nationwide-lookup");
const { planNationwideRequests } = await import("../../server/services/serper-nationwide-matcher");
const memory = await import("../../server/services/cro03/sfp-serper-lookup-memory");
const { loadRetainedListingCategories } = await import("../../server/services/cro03/sfp-retained-listing-category");
const { sql } = await import("drizzle-orm");
const { db } = await import("../../server/db");

let checks = 0;
const check = (ok: unknown, label: string, detail?: unknown) => {
  if (!ok) console.error(`  ✗ ${label}`, detail ?? "");
  assert.ok(ok, label); checks++; console.log(`  ✓ ${label}`);
};
const tag = randomUUID().slice(0, 8);
const one = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0];

// ── Stubbed provider ────────────────────────────────────────────────────────
type Reply = { status: number; body: unknown };
const sent: Array<{ endpoint: string; q: string; location?: string }> = [];
let respond: (q: string) => Reply = () => ({ status: 200, body: { places: [], credits: 1 } });
let duringRequest: (() => Promise<void>) | null = null;
globalThis.fetch = (async (input: any) => { throw new Error(`UNEXPECTED_NETWORK:${String(input)}`); }) as any;
const gateway = new SerperGateway({
  fetchOverride: async (url, init) => {
    const body = JSON.parse(String(init.body));
    sent.push({ endpoint: new URL(url).pathname, q: body.q, location: body.location });
    if (duringRequest) { const f = duringRequest; duringRequest = null; await f(); }
    const r = respond(body.q);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  },
});
const listing = (over: Record<string, unknown> = {}) => ({
  title: "Cedar Dental", address: "101 Health Ave, Tulsa, OK 74103", phoneNumber: "(918) 555-0123",
  website: `https://www.cedar-${tag}.test/`, category: "Dentist", cid: "111", rating: 4.5, ratingCount: 37, ...over,
});
const found = (...places: unknown[]): Reply => ({ status: 200, body: { places, credits: 1 } });
const NOTHING = found();

// ── Fixtures ────────────────────────────────────────────────────────────────
interface Biz { name: string; street?: string | null; city?: string | null; state?: string | null; zip?: string | null; phone?: string | null; website?: string | null; status?: string; vertical?: string | null; cls?: string }
const business = async (b: Biz) => Number((await one(
  `INSERT INTO businesses(canonical_name,normalized_name,street_address,city,state,postal_code,main_phone,website_domain,status,vertical,record_class)
   VALUES($1,lower($1),$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
  [b.name, b.street ?? null, b.city ?? null, b.state ?? null, b.zip ?? null, b.phone ?? null, b.website ?? null, b.status ?? "new", b.vertical ?? null, b.cls ?? "canonical"])).id);
const contact = (businessId: number, columns: Record<string, unknown>) => {
  const all: Record<string, unknown> = { first_name: "Pat", last_name: "Example", email: `${randomUUID().slice(0, 8)}@people.test`, phone: "", company_name: "Example", business_id: businessId, ...columns };
  const keys = Object.keys(all);
  return pool.query(`INSERT INTO contacts(${keys.join(",")}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(all));
};
const setGate = (value: unknown) => pool.query(
  `INSERT INTO system_settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`,
  [nationwide.NATIONWIDE_LOOKUP_SETTING_KEY, JSON.stringify(value)]);
const OPEN = { enabled: true, perRunRequests: 50, dailyRequests: 500 };
const run = (options: any = {}) => nationwide.runNationwideSerperLookup(options, { gateway });
const row = (id: number) => one(`SELECT * FROM businesses WHERE id=$1`, [id]);
const remembered = (id: number) => one(`SELECT * FROM sfp_serper_lookup_memory WHERE business_id=$1 AND purpose='nationwide_business_lookup'`, [id]);
const selectable = async () => (await nationwide.selectNationwideLookupTargets(1000)).map(t => t.businessId);
/** Put every business so far out of the way so each section controls exactly what a run sees. */
const retire = () => pool.query(`UPDATE businesses SET status='archived' WHERE record_class='canonical'`);
const resetLedger = () => pool.query(`DELETE FROM sfp_serper_credit_ledger WHERE allowance_key=$1`, [nationwide.NATIONWIDE_ALLOWANCE_KEY]);

await pool.query(`UPDATE serper_control SET enabled=TRUE,state='closed',window_ends_at=NOW()+INTERVAL '1 day' WHERE id=1`);

console.log("Closed by default");
{
  await business({ name: "Cedar Dental", street: "101 Health Avenue", city: "Tulsa", state: "OK", zip: "74103" });
  const closed = await run();
  check(!closed.ran && closed.reason === "setting_closed" && sent.length === 0, "with no setting nothing is searched", closed);
  for (const bad of [{ enabled: true }, { enabled: true, perRunRequests: 10 }, { enabled: true, dailyRequests: 10 }, { enabled: "true", perRunRequests: 10, dailyRequests: 10 },
    { enabled: true, perRunRequests: 0, dailyRequests: 10 }, { enabled: true, perRunRequests: 1.5, dailyRequests: 10 }, { enabled: true, perRunRequests: 1, dailyRequests: 10 },
    { enabled: true, perRunRequests: 10, dailyRequests: 10, dailyCredits: "5" }, { enabled: true, perRunRequests: 10, dailyRequests: 10, maxCreditsPerRequest: 0 }, null, "on", []]) {
    check(!nationwide.parseNationwideLookupGate(bad).enabled, `closed: ${JSON.stringify(bad)}`);
  }
  check(nationwide.parseNationwideLookupGate(OPEN).enabled, "both limits and an explicit true open it");
  await setGate({ enabled: true, perRunRequests: 10 });
  check(!(await run()).ran && sent.length === 0, "a setting without a daily limit still searches nothing");
  await setGate(OPEN);
}

console.log("Who is eligible");
await retire();
const street = await business({ name: "Alder Bakery", street: "12 Mill Road", city: "Boise", state: "Idaho", zip: "83702" });
const phoneOnly = await business({ name: "Birch Florist", phone: "(208) 555-0140" });
const area = await business({ name: "Cypress Cafe", city: "Reno", state: "NV" });
const labelled = await business({ name: "Dogwood Clinic", street: "4 Elm St", city: "Miami", state: "FL", zip: "33130", vertical: "Healthcare" });
const zipOnly = await business({ name: "Elder Tailor", zip: "10001" });
const nameOnly = await business({ name: "Fir Hardware" });
const nameState = await business({ name: "Ginkgo Books", state: "TX" });
const nameCity = await business({ name: "Hazel Gifts", city: "Springfield" });
const poBox = await business({ name: "Ivy Antiques", street: "PO Box 9", city: "Salem", state: "OR" });
const foreign = await business({ name: "Juniper Tea", street: "9 King St", city: "Toronto", state: "ON" });
const hasSite = await business({ name: "Koa Surf", street: "1 Bay St", city: "Hilo", state: "HI", website: `koa-${tag}.test` });
const closedBiz = await business({ name: "Larch Diner", street: "1 Bay St", city: "Hilo", state: "HI", status: "Closed" });
const demo = await business({ name: "Demo Test Shop", street: "1 Bay St", city: "Hilo", state: "HI" });
const nonCanonical = await business({ name: "Maple Print", street: "1 Bay St", city: "Hilo", state: "HI", cls: "unknown" });
const customer = await business({ name: "Nutmeg Deli", street: "1 Bay St", city: "Hilo", state: "HI" });
await contact(customer, { existing_merchant_customer: true });
const merchantCustomer = await business({ name: "Oak Optical", street: "1 Bay St", city: "Hilo", state: "HI" });
await pool.query(`INSERT INTO sdr_merchants(business_name,business_id,existing_customer_flag) VALUES('Oak Optical',$1,TRUE)`, [merchantCustomer]);
const dnc = await business({ name: "Pine Plumbing", street: "1 Bay St", city: "Hilo", state: "HI" });
await contact(dnc, { do_not_contact: true });
const testContact = await business({ name: "Quince Quilts", street: "1 Bay St", city: "Hilo", state: "HI" });
await contact(testContact, { record_class: "test" });
const person = await business({ name: "Robin Sample", phone: "2085550177" });
await contact(person, { first_name: "Robin", last_name: "Sample" });
const quarantined = await business({ name: "Spruce Shoes", street: "1 Bay St", city: "Hilo", state: "HI" });
{
  const required = (await pool.query(`SELECT column_name,data_type FROM information_schema.columns WHERE table_name='sfp_identity_quarantines' AND is_nullable='NO' AND column_default IS NULL AND column_name<>'business_id'`)).rows;
  const columns = required.map(r => r.column_name);
  const value = (t: string) => t === "integer" ? 0 : t === "jsonb" ? "{}" : t === "uuid" ? randomUUID() : t.startsWith("timestamp") ? new Date() : "made-up";
  // The cohort that would have raised the quarantine is irrelevant here, so its foreign keys are not checked.
  const client = await pool.connect();
  await client.query(`SET session_replication_role=replica`);
  await client.query(`INSERT INTO sfp_identity_quarantines(business_id${columns.map(c => `,${c}`).join("")}) VALUES($1${columns.map((_, i) => `,$${i + 2}`).join("")})`, [quarantined, ...required.map(r => value(r.data_type))]);
  await client.query(`SET session_replication_role=DEFAULT`);
  client.release();
}
{
  const ids = await selectable();
  check([street, phoneOnly, area, labelled, zipOnly].every(id => ids.includes(id)), "any state, with or without an industry, is eligible when it has a street, phone, ZIP or city and state", ids);
  check(![nameOnly, nameState, nameCity].some(id => ids.includes(id)), "a name alone, a name with only a state and a name with only a city are never selected");
  check(![hasSite, closedBiz, demo, nonCanonical].some(id => ids.includes(id)), "businesses with a website, closed, test and non-canonical records are excluded");
  check(![customer, merchantCustomer, dnc, testContact, quarantined].some(id => ids.includes(id)), "existing customers, do-not-contact, test and quarantined records are excluded");
  check(!ids.includes(foreign), "a business outside the US states is excluded");
  check(!ids.includes(person), "a business that is only a contact's personal name is never searched");
  check(ids.includes(poBox), "a PO box falls back to its city and state");
  const position = (id: number) => ids.indexOf(id);
  check(Math.max(position(street), position(phoneOnly), position(labelled)) < Math.min(position(area), position(zipOnly), position(poBox)), "street address or phone goes first", ids);
  // Google already told us this business has no website, so a business Google has never described is worth more.
  await pool.query(`UPDATE businesses SET google_place_id='place-fixture' WHERE id=$1`, [street]);
  const ranked = await selectable();
  check(ranked.includes(street) && ranked.indexOf(street) === ranked.length - 1, "a business that came from Google is looked up last", ranked);
  await pool.query(`UPDATE businesses SET google_place_id=NULL WHERE id=$1`, [street]);
  const targets = await nationwide.selectNationwideLookupTargets(1000);
  check(targets.every(t => planNationwideRequests(t).length > 0), "every selected business has a request to send");
  const plannable = (await pool.query(`SELECT id,canonical_name,street_address,city,state,postal_code,main_phone FROM businesses WHERE id=ANY($1)`, [[nameOnly, nameState, nameCity]])).rows;
  check(plannable.every(b => planNationwideRequests({ businessName: b.canonical_name, streetAddress: b.street_address, city: b.city, state: b.state, postalCode: b.postal_code, phone: b.main_phone }).length === 0),
    "the database rule and the request planner agree on who is not searchable");
  await contact(area, { do_not_auto_contact: true });
  check(!(await selectable()).includes(area), "do-not-auto-contact is honoured");
}

console.log("Per-state count");
{
  const before = sent.length;
  const report = await nationwide.countNationwideLookupByState();
  check(sent.length === before, "counting never calls Serper");
  const state = (code: string | null) => report.states.find(s => s.state === code);
  check(state("ID")?.eligible === 1 && state("ID")?.addressOrPhone === 1, "Idaho spelled out is counted as ID", report.states);
  check(state("OR")?.eligible === 1 && state("OR")?.cityOrZipOnly === 1, "a city-and-state business is counted in its own group");
  check(state(null)?.eligible === 2, "businesses with no state are shown as missing, not as Florida", report.states);
  check(state("FL")?.eligible === 1, "Florida counts only Florida");
  check(state("NV")?.eligible === 0 && state("NV")?.excluded.do_not_contact === 1, "excluded businesses are counted with their reason");
  check(report.totals.eligible === (await selectable()).length, "the count and the selection agree exactly", report.totals);
  check(report.totals.excluded.name_only >= 3 && report.totals.excluded.person_name === 1 && report.totals.excluded.outside_us_states === 1, "name-only, personal-name and foreign records are reported", report.totals.excluded);
  const s = report.totals;
  check(s.minSearches === s.eligible && s.maxSearches >= s.minSearches && s.expectedSearches === s.maxSearches, "expected searches are the planning maximum until real results exist", s);
  check(report.setting.enabled === true && report.daysAtDailyLimit === Math.ceil(s.expectedSearches / 500), "the count shows how long the daily limit would take");
}

console.log("An accepted listing");
await retire(); await resetLedger();
{
  const id = await business({ name: "Cedar Dental LLC", street: "101 Health Avenue", city: "Tulsa", state: "OK", zip: "74103" });
  respond = () => found(listing({ title: "Omega Hardware", address: "3 Oak St, Tulsa, OK 74103", phoneNumber: "(918) 555-0999", website: "https://omega.test", cid: "9" }), listing());
  const before = sent.length;
  const r = await run();
  check(r.ran && r.lookups === 1 && r.requests === 1 && r.accepted === 1 && r.websitesSaved === 1, "one request, one accepted website", r);
  check(sent[before].endpoint === "/places" && sent[before].location === "Oklahoma, United States" && !/florida/i.test(JSON.stringify(sent[before])), "the request uses the business's own state");
  const b = await row(id);
  check(b.website_domain === `cedar-${tag}.test`, "the matching listing's website is stored, not the first result's", b.website_domain);
  check(b.main_phone === "9185550123" && b.street_address === "101 Health Avenue", "a missing phone is filled and the existing street is kept");
  check(b.vertical === null && b.industry_primary === null && b.effective_vertical_id === null, "no industry is written");
  const evidence = (await pool.query(`SELECT field,provider,confidence,candidate_metadata m FROM sfp_paid_candidate_evidence WHERE business_id=$1 ORDER BY field`, [id])).rows;
  check(evidence.map(e => e.field).join() === "address,listing_category,phone,website_domain", "website, phone, address and category are saved as evidence", evidence);
  check(evidence.every(e => e.provider === "serper" && e.m.acceptedIdentityMatch === true && e.m.source === "serper_nationwide_lookup" && e.m.endpoint === "/places" && e.m.ruleVersion === 101 && e.m.retrievedAt && e.m.corroboration.includes("street")),
    "each piece of evidence says where it came from and why it was accepted", evidence[0].m);
  check(evidence[0].m.reviewCount === 37 && evidence[0].m.rating === 4.5, "rating and review count are kept with the evidence");
  const categories = await loadRetainedListingCategories(id);
  check(categories.categories.length === 1 && categories.categories[0].text === "Dentist", "the existing industry-assignment reader sees the Google category");
  const read = (await nationwide.loadNationwideListingEvidence([id])).get(id);
  check(read?.websiteDomain === `cedar-${tag}.test` && read.phone === "9185550123" && read.category === "Dentist" && read.address?.zip === "74103" && read.address.state === "ok", "the shared reader returns the listing for contact matching", read);
  const provenance = (await pool.query(`SELECT field,stage_key FROM businesses_enrichment_provenance WHERE business_id=$1 ORDER BY field`, [id])).rows;
  check(provenance.map(p => p.field).join() === "main_phone,website_domain" && provenance.every(p => p.stage_key === "serper_nationwide_lookup"), "every filled field has provenance", provenance);
  const audit = await one(`SELECT details FROM audit_logs WHERE action='serper_nationwide_listing_accepted' AND entity_id=$1`, [id]);
  check(audit && !JSON.stringify(audit.details).includes("9185550123") && audit.details.filledFields.includes("website_domain"), "the audit entry names the fields without repeating the phone", audit?.details);
  check(!(await selectable()).includes(id) && !(await remembered(id))?.claim_token, "a business with a website is finished and holds no claim");
}

console.log("Phone second, and only when needed");
await retire(); await resetLedger();
{
  const id = await business({ name: "Cedar Dental", city: "Tulsa", state: "OK", phone: "918-555-0123" });
  respond = q => /555/.test(q) ? found(listing({ website: `https://second-${tag}.test` })) : NOTHING;
  const before = sent.length;
  const r = await run();
  check(sent.length - before === 2 && r.requests === 2 && r.accepted === 1, "the phone is tried after the name and location found nothing", r);
  const b = await row(id);
  check(b.website_domain === `second-${tag}.test` && b.main_phone === "918-555-0123", "an existing phone is never overwritten");
  check(b.street_address === "101 Health Ave" && b.postal_code === "74103" && b.city === "Tulsa" && b.state === "OK", "a missing street and ZIP are filled when the listing agrees with the business", b);
  const bare = await business({ name: "Cedar Dental", phone: "9185550123" });
  respond = () => found(listing({ website: `https://third-${tag}.test` }));
  await run();
  const filled = await row(bare);
  check(filled.city === "Tulsa" && filled.state === "OK" && filled.postal_code === "74103" && filled.street_address === "101 Health Ave", "a phone-only business gains its real state from the listing");
}

console.log("Conflicting address and shared website");
await retire(); await resetLedger();
{
  const conflict = await business({ name: "Cedar Dental", city: "Broken Arrow", state: "OK", phone: "9185550123" });
  respond = () => found(listing({ website: `https://moved-${tag}.test` }));
  await run();
  const b = await row(conflict);
  check(b.website_domain === `moved-${tag}.test` && b.street_address === null && b.postal_code === null && b.city === "Broken Arrow", "a listing in another city never fills half an address", b);
  const branch = await business({ name: "Cedar Dental", street: "7 Lake Rd", city: "Enid", state: "OK", zip: "73701" });
  respond = () => found(listing({ website: `https://moved-${tag}.test`, address: "7 Lake Rd, Enid, OK 73701", phoneNumber: "(580) 555-0111", cid: "222" }));
  const r = await run();
  const second = await row(branch);
  check(r.errors === 0 && r.websitesHeldElsewhere === 1 && second.website_domain === null && second.main_phone === "5805550111", "a website another business already holds is kept as evidence, not forced onto a second one", r);
  check((await nationwide.loadNationwideListingEvidence([branch])).get(branch)?.websiteDomain === `moved-${tag}.test`, "the shared website stays readable as evidence");
  const m = await remembered(branch);
  check(m.outcome_class === "accepted_no_website" && /held_by_other_business/.test(m.reason_summary), "that outcome is remembered", m);
  const before = sent.length;
  await run();
  check(sent.length === before && !(await selectable()).includes(branch), "the phone we just filled in does not reopen the lookup");
}

console.log("Cool-off");
await retire(); await resetLedger();
{
  const id = await business({ name: "Willow Repair", street: "5 Pond Ln", city: "Dover", state: "DE", zip: "19901", phone: "3025550150" });
  respond = () => NOTHING;
  await run();
  const m = await remembered(id);
  const days = (m.expires_at.getTime() - m.observed_at.getTime()) / 86_400_000;
  check(m.outcome_class === "no_match" && days >= 90 && days <= 366, `a miss is remembered for a long but finite time (${days} days)`);
  const before = sent.length;
  await run(); await run();
  check(sent.length === before, "an unchanged business is not bought again");
  for (const [column, value] of [["canonical_name", "Willow Repair Center"], ["street_address", "6 Pond Ln"], ["main_phone", "3025550151"], ["postal_code", "19904"]]) {
    const old = (await row(id))[column];
    await pool.query(`UPDATE businesses SET ${column}=$2 WHERE id=$1`, [id, value]);
    check((await selectable()).includes(id), `changing ${column} reopens it`);
    await pool.query(`UPDATE businesses SET ${column}=$2 WHERE id=$1`, [id, old]);
    check(!(await selectable()).includes(id), `restoring ${column} closes it again`);
  }
  await pool.query(`UPDATE businesses SET vertical='Auto', updated_at=NOW() WHERE id=$1`, [id]);
  check(!(await selectable()).includes(id), "an unrelated change does not reopen it");
  await pool.query(`UPDATE sfp_serper_lookup_memory SET expires_at=NOW()-INTERVAL '1 minute' WHERE business_id=$1`, [id]);
  check((await selectable()).includes(id), "it comes back when the time is up");
  check(Object.values(memory.NATIONWIDE_LOOKUP_PROFILE.ttlHours).every(h => Number.isFinite(h) && h > 0), "no outcome is permanent");
  const fresh = await business({ name: "Yew Yarns", street: "8 Pond Ln", city: "Dover", state: "DE", zip: "19901" });
  const ids = await selectable();
  check(ids.indexOf(fresh) < ids.indexOf(id), "never-tried businesses go ahead of retries", ids);
}

console.log("The two lookups share what they learn");
await retire(); await resetLedger();
{
  const id = await business({ name: "Linden Labs", street: "2 Hill St", city: "Miami", state: "FL", zip: "33130" });
  const sfpExcluded = async (b: number) => (await db.execute(sql`SELECT ${memory.serperLookupExclusionSql("b")} AS x FROM businesses b WHERE b.id=${b}`)).rows[0].x;
  check((await sfpExcluded(id)) === false, "a new business is open to both lookups");
  respond = () => NOTHING;
  await run();
  check((await sfpExcluded(id)) === true, "the South Florida lookup does not buy what the nationwide one just asked");
  const other = await business({ name: "Mulberry Mats", street: "3 Hill St", city: "Miami", state: "FL", zip: "33130" });
  const token = randomUUID();
  await memory.claimSerperLookup(other, token);
  check(!(await selectable()).includes(other), "a business the South Florida lookup is working on is left alone");
  check(!(await memory.claimSerperLookup(other, randomUUID(), undefined, memory.NATIONWIDE_LOOKUP_PROFILE)), "and cannot be claimed by the nationwide one");
  await memory.recordSerperLookupOutcome({ businessId: other, claimToken: token, outcome: { kind: "no_result", requestsUsed: 1 } as any, discoveredDomain: false });
  check(!(await selectable()).includes(other), "a recent South Florida answer is honoured nationwide");
}

console.log("Limits and provider trouble");
await retire(); await resetLedger();
{
  const ids: number[] = [];
  for (let i = 0; i < 6; i++) ids.push(await business({ name: `Hickory Homes ${"abcdef"[i]}`, street: `${i + 1} Lake Rd`, city: "Provo", state: "UT", zip: "84601" }));
  respond = () => NOTHING;
  await setGate({ enabled: true, perRunRequests: 2, dailyRequests: 5 });
  let before = sent.length;
  let r = await run();
  check(sent.length - before === 2 && r.stoppedBy === "per_run_requests", "the per-run limit stops the run", r);
  await run();
  before = sent.length;
  r = await run();
  check(sent.length - before === 1 && r.stoppedBy === "daily_requests", "the per-day limit stops across runs", r);
  before = sent.length;
  r = await run();
  check(sent.length === before && r.requests === 0 && r.stoppedBy === "daily_requests", "and nothing more is sent that day");
  const usage = await nationwide.readNationwideLookupUsage();
  check(usage.requests === 5 && usage.credits === 5, "usage is reported from the ledger", usage);

  await resetLedger(); await retire();
  const pair = await business({ name: "Ironwood Iron", city: "Provo", state: "UT", phone: "8015550142" });
  await setGate({ enabled: true, perRunRequests: 3, dailyRequests: 500 });
  await business({ name: "Ironwood Iron Two", city: "Provo", state: "UT", phone: "8015550143" });
  before = sent.length;
  r = await run();
  check(sent.length - before === 2 && r.lookups === 1 && r.stoppedBy === "per_run_requests", "a two-request lookup is not started when only one request is left", r);
  check((await remembered(pair)).requests_used === 2, "the number of requests is remembered");

  await resetLedger(); await retire(); await setGate(OPEN);
  const blockedBiz = await business({ name: "Jacaranda Jams", street: "1 Pier Rd", city: "Provo", state: "UT", zip: "84601" });
  await pool.query(`UPDATE serper_control SET enabled=FALSE WHERE id=1`);
  before = sent.length;
  r = await run();
  check(sent.length === before && r.stoppedBy === "gateway_blocked:disabled" && r.requests === 0, "the gateway's off switch stops everything", r);
  check((await selectable()).includes(blockedBiz) && (await nationwide.readNationwideLookupUsage()).requests === 0, "a blocked request is not counted and not remembered");
  await pool.query(`UPDATE serper_control SET enabled=TRUE WHERE id=1`);

  for (let i = 0; i < 5; i++) await business({ name: `Kapok Kites ${"abcde"[i]}`, street: `${i + 1} Pier Rd`, city: "Provo", state: "UT", zip: "84601" });
  respond = () => ({ status: 500, body: { message: "upstream" } });
  before = sent.length;
  r = await run();
  check(sent.length - before === 3 && r.stoppedBy === "consecutive_provider_failures", "three provider failures in a row stop the run", r);
  const m = await remembered(blockedBiz);
  check(m.outcome_class === "provider_failure" && m.expires_at.getTime() - m.observed_at.getTime() <= 3_600_000, "a provider failure is retried soon, never treated as a miss");
  await pool.query(`UPDATE serper_control SET consecutive_failures=0,state='closed' WHERE id=1`);
  await retire(); await resetLedger();
  const odd = await business({ name: "Laurel Lamps", street: "1 Quay Rd", city: "Provo", state: "UT", zip: "84601" });
  respond = () => ({ status: 400, body: { message: "bad query" } });
  await run();
  check((await remembered(odd)).outcome_class === "rejected", "a request Serper refuses as invalid is not retried every hour");
  await retire(); await resetLedger();
  const pricey = await business({ name: "Myrtle Motors", street: "1 Quay Rd", city: "Provo", state: "UT", zip: "84601" });
  await business({ name: "Myrtle Motors East", street: "2 Quay Rd", city: "Provo", state: "UT", zip: "84601" });
  respond = () => ({ status: 200, body: { places: [], credits: 4 } });
  before = sent.length;
  r = await run();
  check(sent.length - before === 1 && r.stoppedBy === "bound_exceeded", "a request that costs more than the stated maximum closes the lookup after one", r);
  await pool.query(`DELETE FROM serper_lookup_attempts WHERE reported_credits>1`);
  void pricey;
}

console.log("Changes while a lookup is running");
await retire(); await resetLedger();
{
  const id = await business({ name: "Cedar Dental", street: "101 Health Avenue", city: "Tulsa", state: "OK", zip: "74103" });
  respond = () => found(listing({ website: `https://late-${tag}.test` }));
  duringRequest = async () => { await pool.query(`UPDATE businesses SET canonical_name='Renamed Grocery',normalized_name='renamed grocery' WHERE id=$1`, [id]); };
  const r = await run();
  const b = await row(id);
  check(b.website_domain === null && r.inputsChanged === 1, "an answer for the old name is not applied to the renamed business", r);
  check((await selectable()).includes(id), "the renamed business is still open");
  await retire();
  const flagged = await business({ name: "Nandina Nails", street: "9 Fern St", city: "Tulsa", state: "OK", zip: "74103" });
  const later = await business({ name: "Olive Outfitters", street: "10 Fern St", city: "Tulsa", state: "OK", zip: "74103" });
  respond = () => NOTHING;
  duringRequest = async () => { await contact(later, { do_not_contact: true }); };
  const before = sent.length;
  await run();
  check(sent.length - before === 1 && !!(await remembered(flagged)) && !(await remembered(later))?.outcome_class, "a business marked do-not-contact during the run is skipped before its request");
}

console.log("An answer that cannot be saved");
await retire(); await resetLedger();
{
  await pool.query(`CREATE FUNCTION test_refuse_save() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused by test'; END $$`);
  await pool.query(`CREATE TRIGGER test_refuse_save BEFORE INSERT ON audit_logs FOR EACH ROW WHEN (NEW.action='serper_nationwide_listing_accepted') EXECUTE FUNCTION test_refuse_save()`);
  const id = await business({ name: "Cedar Dental", street: "101 Health Avenue", city: "Tulsa", state: "OK", zip: "74103" });
  respond = () => found(listing({ website: `https://unsaved-${tag}.test` }));
  let r = await run();
  check(r.errors === 1 && r.accepted === 0 && (await row(id)).website_domain === null, "nothing is half-saved", r);
  let m = await remembered(id);
  check(m.outcome_class === "provider_failure" && m.expires_at.getTime() - m.observed_at.getTime() <= 3_600_000, "the first time it is tried again soon");
  await pool.query(`UPDATE sfp_serper_lookup_memory SET expires_at=now()-interval '1 minute' WHERE business_id=$1`, [id]);
  r = await run(); m = await remembered(id);
  check(r.errors === 1 && m.expires_at.getTime() - m.observed_at.getTime() >= 80 * 86_400_000, "the second time in a row it waits the long wait instead of being bought hourly", m);
  await pool.query(`DROP TRIGGER test_refuse_save ON audit_logs`);
}

check(sent.every(s => s.endpoint === "/places"), "no general web search was ever sent");
const stuck = await one(`SELECT count(*)::int n FROM sfp_serper_lookup_memory WHERE purpose='nationwide_business_lookup' AND claim_token IS NOT NULL`);
check(stuck.n === 0, "no claim is left behind");
console.log(`\n${checks} checks passed; ${sent.length} stubbed requests, 0 real`);
await pool.end();
process.exit(0);
