import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "imported company links certification", requireRedis: false });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
const { db, pool } = await import("../../server/db");
const { sql } = await import("drizzle-orm");
const policy = await import("../../server/services/contact-import-company-policy");
const links = await import("../../server/services/contact-import-company-links");
const auto = await import("../../server/services/contact-import-company-automation");
let checks = 0;
const ok = (value: unknown, message: string) => { assert(value, message); checks++; };
const eq = (a: unknown, b: unknown, message: string) => { assert.deepEqual(a, b, message); checks++; };
// Letters only, so names and hosts built from it behave like real ones.
const nonce = [...randomUUID().replaceAll("-", "").slice(0, 10)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
const adminId = `ic-admin-${nonce}`, agentId = `ic-agent-${nonce}`;

// ── Pure rules ──────────────────────────────────────────────────────────────
eq(policy.usStateCode(" texas "), "TX", "Full state names are understood nationwide");
eq(policy.usStateCode("N.Y."), "NY", "Dotted codes are understood");
eq(policy.usStateCode("Ontario"), null, "A non-US region is not a state");
eq(policy.parseCompanyAddress("12 Main St, Austin, Texas, United States, 78701"),
  { street: "12 Main St", city: "Austin", state: "TX", postalCode: "78701" }, "Long address form");
eq(policy.parseCompanyAddress("9 Broad St, Suite 4, New York, New York 10004"),
  { street: "9 Broad St, Suite 4", city: "New York", state: "NY", postalCode: "10004" }, "City and state with the same name");
eq(policy.parseCompanyAddress("1 King St, Toronto, Ontario, Canada"), null, "Foreign addresses are not read as US ones");
eq(policy.parseCompanyAddress("Texas"), null, "A state alone is not an address");
eq(policy.companyWebsiteHost("https://www.Acme-Paint.test/contact?x=1"), "acme-paint.test", "Website host");
for (const shared of ["facebook.com/acme", "https://m.facebook.com/acme", "wixsite.com", "gmail.com", "not a site", ""])
  eq(policy.companyWebsiteHost(shared), null, `Not a company website: ${shared}`);
eq(policy.companyWebsiteHost("acme.wixsite.com"), "acme.wixsite.com", "A customer's own builder site counts");
eq(policy.contactCompanyDomain({ website: "shop.acme.test", email: "a@acme.test" }), { domain: "acme.test", emailAgrees: true }, "Shop subdomain joins its company");
ok(!policy.contactCompanyDomain({ website: "acme.test", email: "a@other.test" }).domain, "Email and website that disagree are not grouped");
for (const name of ["Acme Paint, LLC", "The Coffee Co.", "Société Générale Inc", "A&B Corp", "Coca Cola Company", "ACME_CO llc", "Peña Limited"]) {
  const native = (await pool.query("SELECT crm_identity_name($1) n", [name])).rows[0].n;
  eq(policy.companyIdentity(name), native, `Name identity matches the database for ${name}`);
}

// ── Database fixtures ───────────────────────────────────────────────────────
const site = (label: string) => `${label}${nonce}.test`;
const nameOf = (label: string) => `${label[0].toUpperCase()}${label.slice(1)}${nonce} Services`;
let person = 0;
async function contact(label: string, o: Record<string, any> = {}) {
  const v = { company: nameOf(label), website: `https://www.${site(label)}/`, email: `p${person++}@${site(label)}`, phone: "", address: null, city: "Reno",
    state: "Nevada", industry: "construction", vertical: "Construction", source: "100k-lead-file", record: "production", business: null, dnc: false, ...o };
  return Number((await pool.query(`INSERT INTO contacts(first_name,last_name,phone,email,company_name,website,address,city,state,industry,vertical,lead_source,record_class,business_id,do_not_contact)
    VALUES('Made','Up',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
  [v.phone, v.email, v.company, v.website, v.address, v.city, v.state, v.industry, v.vertical, v.source, v.record, v.business, v.dnc])).rows[0].id);
}
async function business(label: string, o: Record<string, any> = {}) {
  const v = { name: `${nameOf(label)} LLC`, domain: site(label), city: "Austin", state: "TX", street: null, record: "canonical", ...o };
  return Number((await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,website_domain,city,state,street_address,record_class,last_source_type)
    VALUES($1,lower($1),$2,$3,$4,$5,$6,'sunbiz') RETURNING id`, [v.name, v.domain, v.city, v.state, v.street, v.record])).rows[0].id);
}
const businessOf = async (id: number) => { const b = (await pool.query("SELECT business_id b FROM contacts WHERE id=$1", [id])).rows[0].b; return b == null ? null : Number(b); };
const row = async (id: number) => (await pool.query("SELECT * FROM businesses WHERE id=$1", [id])).rows[0];
const groupOf = async (label: string) => {
  const start = Number((await pool.query("SELECT min(id)-1 a FROM contacts WHERE website LIKE $1", [`%${site(label)}%`])).rows[0].a);
  return (await links.readImportedCompanyWindow(start, 500)).groups.find((g) => g.group.domain === site(label))!.group;
};
const run = async (label: string) => links.applyImportedCompany(await groupOf(label), adminId);
const address = "12 Main St, Austin, Texas, United States, 78701";

try {
  await pool.query("INSERT INTO users(id,email,role) VALUES($1,$2,'admin'),($3,$4,'agent')", [adminId, `${nonce}@admin.test`, agentId, `${nonce}@agent.test`]);

  // Creates one business for several colleagues and carries the imported facts over.
  const a1 = await contact("alpha", { address, phone: "(512) 555-0142" });
  const a2 = await contact("alpha", { address, phone: "15125550142", company: `${nameOf("alpha")}, Inc.`, industry: "building materials", dnc: true });
  const a3 = await contact("alpha", { address, phone: "775-555-0101" });
  const aTest = await contact("alpha", { record: "test" });
  await assert.rejects(async () => links.applyImportedCompany(await groupOf("alpha"), agentId), /ADMIN_REQUIRED/); checks++;
  const made = await run("alpha");
  eq([made.status, made.linked, made.refused], ["created", 3, {}], "One business, three contacts");
  const alpha = await row(made.businessId!);
  eq([alpha.website_domain, alpha.street_address, alpha.city, alpha.state, alpha.postal_code, alpha.record_class],
    [site("alpha"), "12 Main St", "Austin", "TX", "78701", "canonical"], "Website and company address carried over, not the person's city");
  eq(alpha.main_phone, "5125550142", "Only the number colleagues share becomes the business phone");
  eq([alpha.vertical, alpha.effective_vertical_id], [null, null], "No industry is accepted here");
  eq(await businessOf(aTest), null, "Test records are left alone");
  eq((await pool.query("SELECT do_not_contact d FROM contacts WHERE id=$1", [a2])).rows[0].d, true, "Do-not-contact is unchanged by linking");
  const source = (await pool.query("SELECT raw_evidence e FROM canonical_source_links WHERE business_id=$1", [made.businessId])).rows;
  eq(source.length, 1, "One source link");
  eq(source[0].e.industryLabels, [{ label: "construction", contacts: 2 }, { label: "building materials", contacts: 1 }], "Imported industry labels kept as evidence");
  ok(source[0].e.verification.includes("not_independently_verified"), "Evidence is labelled as import-derived");
  const decision = (await pool.query("SELECT decision,reviewed_by FROM contact_business_link_decisions WHERE contact_id=$1 AND superseded_at IS NULL", [a1])).rows[0];
  eq([decision.decision, decision.reviewed_by], ["verified", adminId], "Audited decision names the administrator");

  // A colleague imported later joins the same business; repeating creates nothing.
  const a4 = await contact("alpha");
  const again = await run("alpha");
  eq([again.status, again.businessId, again.linked], ["matched", made.businessId, 1], "Later colleague joins the same business");
  eq(await businessOf(a4), made.businessId, "Later colleague linked");

  // Existing businesses.
  const bravo = await business("bravo"), b1 = await contact("bravo", { address });
  eq([(await run("bravo")).status, await businessOf(b1)], ["matched", bravo], "Existing business on the website is reused");
  const charlie = await business("charlie", { domain: null }), c1 = await contact("charlie", { address });
  const byName = await run("charlie");
  eq([byName.status, byName.businessId, (await row(charlie)).website_domain], ["matched", charlie, site("charlie")], "A business with only a name and city gains its website");
  eq(await businessOf(c1), charlie, "Contact joins it");
  const delta = await business("delta", { domain: null }), d0 = await contact("delta", { business: delta }), d1 = await contact("delta");
  eq([(await run("delta")).businessId, await businessOf(d1), await businessOf(d0)], [delta, delta, delta], "A linked colleague's business is reused");

  // Held cases: nothing is linked and nothing is created.
  const held = async (label: string, reason: string, message: string) => {
    const total = (await pool.query("SELECT count(*)::int n FROM businesses")).rows[0].n;
    const outcome = await run(label);
    eq([outcome.status, outcome.reason, outcome.linked], ["held", reason, 0], message);
    eq((await pool.query("SELECT count(*)::int n FROM businesses")).rows[0].n, total, `${message}: no business created`);
  };
  await contact("echo"); await contact("echo", { company: `Unrelated ${nonce} Holdings` });
  await held("echo", "several_company_names_on_website", "Two companies on one website");
  await business("foxtrot"); await business("foxtrot", { name: `Second ${nonce}` }); await contact("foxtrot");
  await held("foxtrot", "several_businesses_on_website", "Two businesses on one website");
  await business("golf", { name: `Different ${nonce} Name` }); await contact("golf");
  await held("golf", "business_has_a_different_name", "Website owned by a differently named business");
  await business("hotel", { state: "FL", city: "Miami" }); await contact("hotel", { address });
  await held("hotel", "business_is_in_a_different_place", "Same brand in another state");
  await business("india", { domain: null, city: "Dallas" }); await business("india", { domain: null }); await contact("india", { address });
  await held("india", "similar_business_in_same_city", "Name is not unique in the state");
  await business("juliet", { domain: null, street: "99 Elm Ave" }); await contact("juliet", { address });
  await held("juliet", "same_name_different_street", "Same name at another street number");
  const other = await business("kiloother"), kilo = await business("kilo");
  await contact("kilo", { business: other }); await contact("kilo");
  await held("kilo", "colleagues_linked_to_another_business", "Colleague already belongs elsewhere"); void kilo;
  await contact("lima", { company: `Zed ${nonce.slice(0, 4)} Group`, email: `someone${nonce}@gmail.com` });
  await held("lima", "website_not_supported_by_email_or_name", "Personal mailbox and an unrelated name");
  await contact("mike", { company: site("mike"), source: "26k-brands" });
  await held("mike", "company_name_is_a_website", "A website is not a company name");
  for (let i = 0; i < 6; i++) await contact("november", { address: `${i + 1} Main St, Austin, Texas, United States` });
  await held("november", "chain_or_national_company", "Many offices");
  const oscar = await contact("oscar", { email: `oscar${nonce}@gmail.com` });
  eq([(await run("oscar")).status, (await businessOf(oscar)) != null], ["created", true], "Personal mailbox is fine when the name matches the website");

  // Facts that change between reading and writing are refused.
  const papa = await contact("papa"); const stale = await groupOf("papa");
  await pool.query("UPDATE contacts SET company_name='Renamed Now Ltd' WHERE id=$1", [papa]);
  eq((await links.applyImportedCompany(stale, adminId)).reason, "facts_changed_since_read", "Changed facts are refused");
  // A person's earlier decision is never overridden.
  const quebec = await contact("quebec");
  await pool.query(`INSERT INTO contact_business_link_decisions(contact_id,business_id,decision,decision_key,actor_id,revision,reviewed_by,reviewed_at)
    VALUES($1,NULL,'rejected',$2,$3,1,$3,now())`, [quebec, randomUUID(), adminId]);
  const waiting = await links.readImportedCompanyWindow(quebec - 1, 1);
  eq([waiting.groups.length, waiting.ungrouped], [0, { existing_link_decision: 1 }], "A contact a person already ruled on is left alone");
  // Two workers on one company still make one business.
  await contact("romeo"); await contact("romeo"); const same = await groupOf("romeo");
  await Promise.all([links.applyImportedCompany(same, adminId), links.applyImportedCompany(same, adminId)]);
  eq((await pool.query("SELECT count(*)::int n FROM businesses WHERE website_domain=$1", [site("romeo")])).rows[0].n, 1, "Concurrent runs create one business");

  // Preview reports counts only and writes nothing.
  await contact("sierra", { address }); await contact("tango"); await contact("nosite", { website: "facebook.com/x" });
  const audit = async () => (await pool.query("SELECT (SELECT count(*) FROM audit_logs)+(SELECT count(*) FROM businesses)+(SELECT count(*) FROM contact_source_events) n")).rows[0].n;
  const at = await audit(), preview = await links.previewImportedCompanies({ afterContactId: a1 - 1, limit: 5000 });
  eq(await audit(), at, "Preview writes nothing");
  ok(preview.outcomes.create.companies >= 2 && preview.heldBy.several_company_names_on_website.companies === 1 && preview.nextCursor === null, "Preview totals");
  ok(preview.contactsWithoutCompanyWebsite.website_is_shared_or_invalid >= 1, "Preview counts contacts without a company website");
  ok(!JSON.stringify(preview).includes(nonce), "Preview exposes no names, websites or emails");

  // Worker: off by default, admin only, daily limit, resumes, stops when turned off.
  eq((await auto.processImportedCompanyAutomationTick()).ran, false, "Off until enabled");
  await assert.rejects(() => auto.setImportedCompanyAutomation({ enabled: true }, agentId), /ADMIN_REQUIRED/); checks++;
  for (const label of ["uniform", "victor", "whiskey"]) await contact(label);
  await auto.setImportedCompanyAutomation({ enabled: true, maxCompaniesPerDay: 2 }, adminId);
  const first: any = await auto.processImportedCompanyAutomationTick();
  eq(first.created + first.matched, 2, "Stops at the daily limit");
  eq((await auto.processImportedCompanyAutomationTick()).ran, false, "Stays stopped for the day");
  await auto.setImportedCompanyAutomation({ enabled: true, maxCompaniesPerDay: 1000 }, adminId);
  let ticks = 0;
  for (; ticks < 200; ticks++) { const t: any = await auto.processImportedCompanyAutomationTick({ maxCompanies: 1 }); if (!t.ran || t.passes > 0) break; }
  const state = (await auto.getImportedCompanyAutomationStatus())!;
  ok(ticks > 1 && state.passes === 1 && state.cursor === 0 && state.leaseToken === null && state.lastError === null, `Small steps finish the pass: ${JSON.stringify(state)}`);
  for (const label of ["sierra", "tango", "uniform", "victor", "whiskey"])
    eq((await pool.query("SELECT count(*)::int n FROM contacts c JOIN businesses b ON b.id=c.business_id AND b.website_domain=$1", [site(label)])).rows[0].n, 1, `${label} was not skipped`);
  eq((await auto.processImportedCompanyAutomationTick()).ran, false, "A finished pass waits before starting again");
  await auto.setImportedCompanyAutomation({ enabled: false }, adminId);
  await pool.query("UPDATE system_settings SET value=value||'{\"lastPassCompletedAt\":null}' WHERE key=$1", [auto.IMPORT_COMPANY_AUTOMATION_KEY]);
  eq((await auto.processImportedCompanyAutomationTick()).ran, false, "Turning it off stops it");

  const side = (await pool.query(`SELECT (SELECT count(*) FROM sequence_enrollments e JOIN contacts c ON c.id=e.contact_id WHERE c.website LIKE $1)::int enrolled`, [`%${nonce}%`])).rows[0];
  eq(side.enrolled, 0, "Nobody is enrolled in outreach");
  eq(getBlockedCertificationNetworkAttemptCount(), 0, "No provider was contacted");
  void a3; void db; void sql;
  console.log(`Imported company links: ${checks} checks passed`);
} finally { await pool.end(); }
