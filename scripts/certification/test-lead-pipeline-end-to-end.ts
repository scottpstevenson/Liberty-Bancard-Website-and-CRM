#!/usr/bin/env tsx
/**
 * The lead pipeline as one path, in the order the scheduler runs it: imported contacts are linked to their company,
 * businesses without a website are looked up, their own site is read for emails, industries are assigned, and the best
 * addresses are checked. First with every setting off, then on. Disposable database, made-up records, stubbed providers.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "lead pipeline end to end", requireRedis: false });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
process.env.SERPER_API_KEY = "stub-key-not-real"; // the boundary clears real keys; the gateway below only talks to the stub
const { pool } = await import("../../server/db");
const { SerperGateway } = await import("../../server/services/serper-gateway");
const imports = await import("../../server/services/contact-import-company-automation");
const { runNationwideSerperLookup } = await import("../../server/services/serper-nationwide-lookup");
const { runWebsiteEmailCheckTick } = await import("../../server/services/free-discovery/website-email-check");
const { runStagedEmailMaterialization } = await import("../../server/services/free-discovery/staged-email-materialization");
const { processIndustryAssignmentTick } = await import("../../server/services/industry/industry-assignment");
const emailChecks = await import("../../server/services/nationwide-email-checks");
const { labelZeroBounceResult } = await import("../../shared/email-check-labels");
const { nationwideReadiness } = await import("../../server/services/nationwide-readiness");

let checks = 0;
const eq = (a: unknown, b: unknown, message: string) => { assert.deepEqual(a, b, message); checks++; };
const ok = (v: unknown, message: string) => { assert.ok(v, message); checks++; };
const q = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as any[];
// Letters only, so names and hosts built from it behave like real ones.
const nonce = [...randomUUID().replaceAll("-", "").slice(0, 10)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join("");
const setting = (key: string, value: unknown) => q(`INSERT INTO system_settings(key,value) VALUES($1,$2::jsonb)
  ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [key, JSON.stringify(value)]);

// ── Stubs that count what would have left the building ──────────────────────
const outside = { serper: [] as string[], pages: [] as string[], emails: [] as string[] };
const dental = `juniper${nonce}.test`, dentalPhone = "(918) 555-0123";
const gateway = new SerperGateway({ fetchOverride: async (_url, init) => {
  const query = JSON.parse(String(init.body)).q as string;
  outside.serper.push(query);
  const places = query.toLowerCase().includes("juniper") ? [{ title: `Juniper ${nonce} Dental`, address: "101 Health Ave, Tulsa, OK 74103",
    phoneNumber: dentalPhone, website: `https://www.${dental}/`, category: "Dentist", cid: "111", rating: 4.5, ratingCount: 37 }] : [];
  return new Response(JSON.stringify({ places, credits: 1 }), { status: 200, headers: { "content-type": "application/json" } });
} });
const fetchPage = async (url: string): Promise<any> => {
  outside.pages.push(url);
  const home = new URL(url).pathname === "/" && new URL(url).hostname.replace(/^www\./, "") === dental;
  const body = home ? `<p>Write to jo.park@${dental}</p>` : "";
  return { result: { ok: home, status: home ? 200 : 404, url, body, text: async () => body } };
};
const verifyEmail = async (email: string): Promise<any> => {
  outside.emails.push(email);
  return { status: "valid", subStatus: null, providerStatus: "valid", label: labelZeroBounceResult("valid", null), outcome: "completed" };
};
const total = () => outside.serper.length + outside.pages.length + outside.emails.length;

/** One pass of every step, in scheduler order. */
async function pass() {
  const imported = await imports.processImportedCompanyAutomationTick();
  const serper = await runNationwideSerperLookup({ actorId: "system:test" }, { gateway });
  const websites = await runWebsiteEmailCheckTick({}, { fetchPage, sleep: async () => {} });
  const staged = await runStagedEmailMaterialization({ limit: 100, actorId: "system:staged-email-materialization" });
  const industry = await processIndustryAssignmentTick();
  const checked = await emailChecks.runNationwideEmailChecks({ startedBy: "test" }, { verifyEmail, readCredits: async () => 1_000 });
  return { imported, serper, websites, staged, industry, checked };
}

try {
  // Leftover rows of a shared test database are moved out of the way; a fresh one has none.
  await q(`UPDATE contacts SET archived_at=now() WHERE archived_at IS NULL`);
  await q(`UPDATE businesses SET record_class='test' WHERE record_class='canonical'`);
  const adminId = `lp-admin-${nonce}`, programId = randomUUID();
  await q(`INSERT INTO users(id,email,role) VALUES($1,$2,'admin')`, [adminId, `${nonce}@admin.test`]);
  await q(`INSERT INTO sfp_programs (id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by)
    VALUES($1,'made up',ARRAY['12086'],ARRAY['Healthcare'],2,TRUE,'test')`, [programId]);
  await q(`INSERT INTO follow_up_sequences (name,status,trigger_type,trigger_config) VALUES('made up','paused','contact_created',$1::jsonb)`,
    [JSON.stringify({ canonicalProgramId: programId, canonicalVerticals: ["Healthcare"] })]);
  await q(`UPDATE serper_control SET enabled=TRUE,state='closed',window_ends_at=NOW()+INTERVAL '1 day' WHERE id=1`);
  await q(`INSERT INTO provider_controls (provider,capability,enabled,circuit_state,version) VALUES('zerobounce','email_validation',TRUE,'closed',1)
    ON CONFLICT (provider) DO UPDATE SET enabled=TRUE,circuit_state='closed'`);

  // Two colleagues from an uploaded list whose company has no business yet.
  const builder = `ridgeline${nonce}.test`;
  for (const first of ["ann", "bob"]) await q(`INSERT INTO contacts(first_name,last_name,phone,email,company_name,website,address,city,state,industry,vertical,lead_source,record_class)
    VALUES('Made','Up','',$1,$2,$3,'12 Main St, Reno, Nevada, United States, 89501','Reno','Nevada','construction','Construction','100k-lead-file','production')`,
    [`${first}@${builder}`, `Ridgeline ${nonce} Services`, `https://www.${builder}/`]);
  // A business with an address and phone but no website, industry or contact, and one with only a name.
  const business = async (name: string, street: string | null, city: string | null, state: string | null, zip: string | null, phone: string | null) => Number((await q(
    `INSERT INTO businesses(canonical_name,normalized_name,street_address,city,state,postal_code,main_phone,status,record_class)
     VALUES($1,lower($1),$2,$3,$4,$5,$6,'new','canonical') RETURNING id`, [name, street, city, state, zip, phone]))[0].id);
  const dentist = await business(`Juniper ${nonce} Dental`, "101 Health Avenue", "Tulsa", "OK", "74103", dentalPhone);
  const nameOnly = await business(`Quiet Harbor ${nonce}`, null, null, null, null, null);
  await q(`INSERT INTO email_domain_checks(domain,status,mx_host_count) SELECT d,'ok',1 FROM unnest($1::text[]) d`, [[builder, dental]]);

  // Everything off: nothing leaves the building and nothing changes.
  const off = await pass();
  eq([off.imported.ran, off.serper.ran, off.websites.ran, off.industry.state, off.checked.outcome], [false, false, false, "closed", "off"], "every step is off until its own setting is on");
  eq(total(), 0, "no search, page read or email check happens while the settings are off");
  eq((await q(`SELECT (SELECT count(*)::int FROM contacts WHERE archived_at IS NULL AND business_id IS NOT NULL) linked,(SELECT count(*)::int FROM business_industries) labels,
    (SELECT count(*)::int FROM website_email_checks) sites,(SELECT count(*)::int FROM provider_operations) bought`))[0], { linked: 0, labels: 0, sites: 0, bought: 0 }, "and nothing is written");

  // On, with small limits.
  await imports.setImportedCompanyAutomation({ enabled: true }, adminId);
  await setting("serper_nationwide_lookup", { enabled: true, perRunRequests: 10, dailyRequests: 10 });
  await setting("free_website_email_check", { enabled: true, perRun: 10 });
  await setting("industry_assignment_v1", { freeEnabled: true });
  await emailChecks.saveNationwideCheckSettings({ enabled: true, perRunCredits: 10, perDayCredits: 10, includeSharedInboxes: false });
  const on = await pass();

  // Step 1: the uploaded colleagues share one new business.
  const colleagues = await q(`SELECT business_id FROM contacts WHERE email LIKE $1`, [`%@${builder}`]);
  ok(colleagues.length === 2 && colleagues[0].business_id && colleagues[0].business_id === colleagues[1].business_id, `both colleagues are linked to one business: ${JSON.stringify(on.imported)}`);
  // Step 2: the lookup finds the dentist's website; the name-only business is never searched.
  eq((await q(`SELECT website_domain FROM businesses WHERE id=$1`, [dentist]))[0].website_domain, dental, `the website found is saved: ${JSON.stringify(on.serper)}`);
  ok(outside.serper.length === 1 && !outside.serper.some(s => /quiet harbor/i.test(s)), "one search settles the dentist and the name-only business is not searched");
  // Step 3: the website found a moment ago is read in the same pass, and its address becomes a linked contact.
  const [found] = await q(`SELECT id,business_id,record_class,email_status FROM contacts WHERE email=$1`, [`jo.park@${dental}`]);
  ok(found && Number(found.business_id) === dentist, `the published address becomes a contact of that business: ${JSON.stringify([on.websites, on.staged])}`);
  // Step 4: industries come from the upload and from the listing's category, without any paid call.
  const label = async (id: number) => { const [r] = await q(`SELECT status,industry,source FROM business_industries WHERE business_id=$1`, [id]); return r ? [r.status, r.industry, r.source] : null; };
  eq((await label(dentist))?.slice(0, 2), ["assigned", "Healthcare"], "the listing's category gives the dentist an industry");
  eq((await label(Number(colleagues[0].business_id)))?.slice(0, 2), ["assigned", "Construction"], "the uploaded label gives the builder an industry");
  ok((await label(nameOnly))?.[0] !== "assigned", "a name alone gives no industry here");
  // Step 5: every linked address is checked once.
  eq([...outside.emails].sort(), [`ann@${builder}`, `bob@${builder}`, `jo.park@${dental}`].sort(), `each address is checked once: ${JSON.stringify(on.checked)}`);
  eq((await q(`SELECT vertical FROM businesses WHERE id=ANY($1::int[]) AND vertical IS NOT NULL`, [[dentist, Number(colleagues[0].business_id)]])).length, 0, "outreach's own industry column is untouched");

  // A second pass pays for nothing and reads nothing again.
  const before = total();
  await pass();
  eq(total(), before, "a second pass repeats no search, page read or email check");

  // The report tells the truth: nothing here is ready, because outreach does not read the saved labels.
  const report = await nationwideReadiness();
  const why = Object.fromEntries(report.reasons.map(r => [r.key, r.leads]));
  eq([report.totals.leads, report.totals.ready], [3, 0], "three leads, none called ready");
  eq(why, { label_not_in_outreach: 1, no_sequence: 2 }, "each lead has its own plain reason");
  eq((await q(`SELECT count(*)::int n FROM outbound_send_log`))[0].n, 0, "nothing was sent");
  eq((await q(`SELECT count(*)::int n FROM industry_ai_requests`))[0].n, 0, "no OpenAI request was made");
  eq(getBlockedCertificationNetworkAttemptCount(), 0, "no real network call was attempted");
  console.log(`Lead pipeline end to end: ${checks} checks passed`);
} finally { await pool.end(); }
