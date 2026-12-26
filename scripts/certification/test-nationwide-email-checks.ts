/** Best-first nationwide checks on a disposable database, made-up records and a stubbed ZeroBounce. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "nationwide email checks" });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
const { db, pool } = await import("../../server/db");
const { labelZeroBounceResult, mailboxKind, mailboxKindSql } = await import("../../shared/email-check-labels");
const checks = await import("../../server/services/nationwide-email-checks");
const control = await import("../../server/services/provider-readiness-control");
const { nationwideReadiness } = await import("../../server/services/nationwide-readiness");
const { nationwideLeadsCte } = await import("../../server/services/nationwide-lead-facts");
const { sql } = await import("drizzle-orm");
const q = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;
const token = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

for (const [status, enabled] of [["zerobounce", false]] as const)
  await q(`INSERT INTO provider_controls (provider,capability,enabled,circuit_state,version) VALUES($1,'email_validation',$2,'closed',1)
    ON CONFLICT (provider) DO UPDATE SET enabled=$2,circuit_state='closed'`, [status, enabled]);
await q(`INSERT INTO email_domain_checks(domain,status,mx_host_count) SELECT d,'ok',1 FROM unnest($1::text[]) d`,
  [["shop.test", "other.test", "gmail.com", "many.test"]]);

await q(`INSERT INTO users(id,email,role) VALUES('test-reviewer','reviewer@crm.test','admin')`);
const programId = randomUUID();
await q(`INSERT INTO sfp_programs (id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by)
  VALUES($1,'made up',ARRAY['12086'],ARRAY['Automotive'],2,TRUE,'test')`, [programId]);
await q(`INSERT INTO follow_up_sequences (name,status,trigger_type,trigger_config) VALUES('made up','paused','contact_created',$1::jsonb)`,
  [JSON.stringify({ canonicalProgramId: programId, canonicalVerticals: ["Automotive"] })]);
let n = 0;
interface Lead { email: string; state?: string | null; vertical?: string | null; website?: string | null; linked?: boolean;
  contact?: Record<string, unknown>; business?: Record<string, unknown> }
async function lead(input: Lead): Promise<number> {
  n++;
  const business = { canonical_name: `Made Up ${n}`, normalized_name: `made up ${n}`, record_class: "canonical",
    vertical: input.vertical === undefined ? "Automotive" : input.vertical, city: "Town", state: input.state === undefined ? "TX" : input.state,
    website_domain: input.website ?? null, ...input.business };
  const insert = async (table: string, row: Record<string, unknown>) => Number((await q(
    `INSERT INTO ${table} (${Object.keys(row).join(",")}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
    Object.values(row)))[0].id);
  const businessId = await insert("businesses", business);
  const contactId = await insert("contacts", { first_name: "Made", last_name: "Up", email: input.email, phone: "", record_class: "production",
    business_id: input.linked === false ? null : businessId, ...input.contact });
  if (input.linked !== false) {
    // The database accepts a link only with a source event and an independent admin reviewer.
    const eventId = await insert("contact_source_events", { contact_id: contactId, event_key: `test:${contactId}`, source_category: "import",
      source_type: "made_up", actor_type: "system", actor_id: "test" });
    await q(`INSERT INTO contact_business_link_decisions
      (contact_id,business_id,decision,decision_key,actor_id,revision,evidence_source_event_id,reviewed_by,reviewed_at)
      VALUES($1,$2,'verified',$3,'test-reviewer',1,$4,'test-reviewer',now())`, [contactId, businessId, `test:${contactId}`, eventId]);
  }
  return contactId;
}
const bought: string[] = [];
let live = 0, mostLive = 0;
const stub = (answer: (email: string) => [string, string | null] | "down" = () => ["valid", null]) => ({
  readCredits: async () => 1_000,
  verifyEmail: async (email: string) => {
    bought.push(email); live++; mostLive = Math.max(mostLive, live);
    await new Promise(done => setTimeout(done, 5)); live--;
    const reply = answer(email);
    if (reply === "down") return { status: "unknown", reason: "http_5xx", outcome: "unavailable" };
    const [providerStatus, subStatus] = reply;
    const status = providerStatus === "valid" ? "valid" : providerStatus === "invalid" ? "invalid"
      : ["do_not_mail", "spamtrap", "abuse"].includes(providerStatus) ? "unsafe" : "unverified";
    return { status, subStatus, providerStatus, label: labelZeroBounceResult(providerStatus, subStatus), outcome: "completed" };
  },
});
const run = (deps = stub()) => { bought.length = 0; return checks.runNationwideEmailChecks({ startedBy: "test" }, deps); };
const open = (extra = {}) => checks.saveNationwideCheckSettings({ enabled: true, perRunCredits: 100, perDayCredits: 1_000, includeSharedInboxes: false, ...extra });
const clearDay = () => q(`UPDATE provider_operations SET created_at=created_at-interval '2 days'`);

try {
  // SQL and TypeScript agree on what kind of mailbox an address is.
  for (const [email, site] of [["info@shop.test", "shop.test"], ["pat@shop.test", "https://www.shop.test/x"], ["pat@gmail.com", null],
    ["pat@mail.shop.test", "shop.test"], ["pat@other.test", "shop.test"], ["noreply@shop.test", null], ["pat@other.test", null]] as const)
    assert.equal((await q(`SELECT ${mailboxKindSql("$1::text", "$2::text")} k`, [email, site]))[0].k, mailboxKind(email, site), email);

  const ids: Record<string, number> = {
    shared: await lead({ email: "info@shop.test", website: "shop.test" }),
    noIndustry: await lead({ email: "ann@shop.test", website: "shop.test", vertical: null }),
    named: await lead({ email: "bob@other.test", state: "Ohio" }),
    personal: await lead({ email: "cat@gmail.com", state: "CA" }),
    website: await lead({ email: "dan@shop.test", website: "shop.test", state: "NY" }),
    noState: await lead({ email: "eve@other.test", state: null }),
    unlinked: await lead({ email: "fay@other.test", linked: false }),
  };
  const expectedOrder = ["dan@shop.test", "cat@gmail.com", "bob@other.test", "ann@shop.test", "eve@other.test"];

  // Never checked, whatever the group.
  const held: Record<string, number> = {
    opted_out: await lead({ email: "no1@other.test", contact: { do_not_contact: true } }),
    bounced: await lead({ email: "no2@other.test", contact: { bounce_status: "hard" } }),
    existing_customer: await lead({ email: "no3@other.test", contact: { existing_merchant_customer: true } }),
    not_a_real_record: await lead({ email: "no4@other.test", contact: { record_class: "test" } }),
    business_closed: await lead({ email: "no5@other.test", business: { status: "closed" } }),
    outside_us: await lead({ email: "no6@other.test", business: { country: "Canada" } }),
    states_disagree: await lead({ email: "no7@other.test", contact: { state: "FL" } }),
    system_mailbox: await lead({ email: "noreply@shop.test" }),
    email_malformed: await lead({ email: "not-an-email" }),
    in_sales_pipeline: await lead({ email: "no8@other.test", contact: { tags: ["LB-ACTIVE-PIPELINE"] } }),
  };
  // An opt-out on an archived copy of the same address holds the live copy too.
  await lead({ email: "copy@other.test", contact: { archived_at: new Date(), opted_out_email: true } });
  held.copy = await lead({ email: "Copy@other.test" });
  await q(`WITH s AS (INSERT INTO consent_subjects(subject_type,subject_record_id,canonical_key,normalized_email,status)
    VALUES('contact',999999,'test:consent','consent@other.test','active') RETURNING id)
    INSERT INTO consent_subject_global_suppressions(subject_id,is_suppressed) SELECT id,TRUE FROM s`);
  held.consent = await lead({ email: "consent@other.test" });

  // Closed by default, and anything unreadable is closed.
  assert.equal((await run()).outcome, "off");
  for (const bad of [{ enabled: true }, { enabled: "yes", perRunCredits: 5, perDayCredits: 5 }, { enabled: true, perRunCredits: 1e9, perDayCredits: 1e9 },
    { enabled: true, perRunCredits: -1, perDayCredits: 5 }]) {
    await q(`INSERT INTO system_settings(key,value) VALUES('nationwide_email_checks',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=$1::jsonb`, [JSON.stringify(bad)]);
    assert.equal((await run()).outcome, "off", JSON.stringify(bad));
  }
  await assert.rejects(checks.saveNationwideCheckSettings({ enabled: true, perRunCredits: 1e9, perDayCredits: 5, includeSharedInboxes: false }));
  await open();
  assert.equal((await run()).outcome, "provider_off", "the ZeroBounce switch still rules");
  await q(`UPDATE provider_controls SET enabled=TRUE WHERE provider=$1`, ["zerobounce"]);
  assert.equal((await run({ ...stub(), readCredits: async () => null as any })).outcome, "balance_unavailable");
  assert.equal(bought.length, 0);

  // The estimate reads only.
  const count = async () => JSON.stringify(await q(`SELECT (SELECT count(*) FROM provider_operations) o,(SELECT count(*) FROM validation_intents) i,
    (SELECT count(*) FROM email_check_results) r,(SELECT count(*) FROM nationwide_email_check_runs) n`));
  const before = await count();
  const estimate = await checks.estimateNationwideEmailChecks();
  assert.equal(await count(), before);
  assert.deepEqual(estimate.groups.filter(g => g.emails).map(g => [g.group, g.emails, g.credits]),
    [[1, 1, 1], [2, 1, 1], [3, 1, 1], [4, 1, 1], [7, 1, 1], [8, 1, 1], [9, 1, 1]]);
  assert.equal(estimate.payableNow.emails, 5, "shared and unlinked addresses are priced but not payable");

  // A saved industry label moves a lead up, but never makes it ready: outreach does not read those labels.
  const label = async (contactId: number, industry: string | null, specialty: string | null = null, status = "assigned") => {
    const [{ business_id }] = await q(`SELECT business_id FROM contacts WHERE id=$1`, [contactId]);
    await q(`INSERT INTO business_industries(business_id,status,industry,specialty,source,confidence,evidence_hash,rules_version)
      VALUES($1,$2,$3,$4,'google_category',0.9,'test',1) ON CONFLICT (business_id) DO UPDATE SET status=$2,industry=$3,specialty=$4`,
      [business_id, status, industry, specialty]);
  };
  const place = async (contactId: number) => (await db.execute(
    sql`WITH ${nationwideLeadsCte({ ttlDays: 180, contactId })} SELECT grp,industry,has_sequence,industry_has_sequence FROM leads WHERE id=${contactId}`) as any).rows[0];
  const seen = async (contactId: number) => { const p = await place(contactId); return [p.grp, p.industry, p.has_sequence, p.industry_has_sequence]; };
  assert.deepEqual(await seen(ids.noIndustry), [4, null, false, false]);
  await label(ids.noIndustry, "Auto");
  assert.deepEqual(await seen(ids.noIndustry), [1, "Automotive", false, true], "the saved label uses the outreach name");
  await label(ids.noIndustry, "Legal");
  assert.deepEqual(await seen(ids.noIndustry), [1, "Legal", false, false]);
  await label(ids.noIndustry, "Other", "Agriculture");
  assert.deepEqual(await seen(ids.noIndustry), [1, "Agriculture", false, false]);
  await label(ids.noIndustry, null, null, "held");
  assert.deepEqual(await seen(ids.noIndustry), [4, null, false, false], "a held label is not a known industry");
  await label(ids.website, "Legal");
  assert.deepEqual(await seen(ids.website), [1, "Automotive", true, true], "the industry outreach uses comes first");

  // Per-run limit, best first.
  await open({ perRunCredits: 2 });
  const first = await run();
  assert.deepEqual([first.outcome, first.creditsUsed, first.stopReason], ["finished", 2, "run_limit"]);
  assert.deepEqual([...bought].sort(), expectedOrder.slice(0, 2).sort(), "the best two go first");
  assert.equal((await control.evaluateMarketingEmailEligibility(ids.website)).allowed, true, "a nationwide pass is the ordinary receipt");

  // Per-day limit counts every ZeroBounce call today, the existing program included.
  await open({ perDayCredits: 3 });
  const second = await run();
  assert.deepEqual([second.creditsUsed, second.stopReason], [1, "day_limit"]);
  assert.equal(bought[0], expectedOrder[2]);
  assert.equal((await run()).outcome, "day_limit");
  await clearDay();
  await open();
  const rest = await run(stub(email => email.startsWith("ann") ? ["catch-all", null] : ["unknown", "timeout_exceeded"]));
  assert.deepEqual([...bought].sort(), expectedOrder.slice(3).sort());
  assert.equal(rest.stopReason, "nothing_left");
  assert.equal((await run()).creditsUsed, 0, "passed, catch-all and unknown answers are not bought again");

  // Shared inboxes only when allowed, and they stay blocked.
  await open({ includeSharedInboxes: true });
  assert.equal((await run(stub(() => ["do_not_mail", "role_based"]))).creditsUsed, 1);
  assert.deepEqual(bought, ["info@shop.test"]);
  assert.equal((await control.evaluateMarketingEmailEligibility(ids.shared)).allowed, false);
  await open();

  // One address on two contacts is one check.
  await lead({ email: "twin@many.test" }); await lead({ email: "TWIN@many.test " });
  assert.equal((await run()).creditsUsed, 1);
  assert.equal(bought.length, 1);

  // Nothing but the nationwide runner can run a nationwide check.
  const extra = await lead({ email: "lane@many.test", contact: { email_mutation_generation: 1 } });
  const intent = (await q(`INSERT INTO validation_intents(contact_id,normalized_email_token_hash,subject_generation,policy_version,purpose)
    VALUES($1,$2,1,1,$3) RETURNING id`, [extra, token("lane@many.test"), control.NATIONWIDE_CHECK_PURPOSE]))[0].id;
  bought.length = 0;
  assert.equal(await control.processValidationIntent(intent, stub()), "not_found");
  assert.equal(await control.enqueueValidationIntent(intent), false);
  assert.equal(bought.length, 0);

  // A call that is never made gives its credit back.
  let taken = 0, returned = 0;
  assert.equal(await control.processNationwideCheckIntent(intent, {
    selectCurrent: async (_id, _token, tx) => !tx, takeCredit: async () => { taken++; return true; }, returnCredit: async () => { returned++; },
  }, stub()), "failed");
  assert.deepEqual([taken, returned, bought.length], [1, 1, 0]);

  // Two runs at once: one works, and the limit holds with parallel calls.
  for (let i = 0; i < 12; i++) await lead({ email: `p${i}@many.test` });
  await open({ perRunCredits: 7 });
  bought.length = 0;
  const pair = await Promise.all([1, 2].map(() => checks.runNationwideEmailChecks({ startedBy: "test" }, stub())));
  assert.deepEqual(pair.map(r => r.outcome).sort(), ["already_running", "finished"]);
  assert.equal(bought.length, 7);
  assert.ok(mostLive > 1 && mostLive <= checks.NATIONWIDE_CONCURRENCY);

  // The off switch stops a run part way.
  await open();
  const stopped = await run({ ...stub(), verifyEmail: async (email: string) => {
    await checks.saveNationwideCheckSettings({ enabled: false, perRunCredits: 100, perDayCredits: 1_000, includeSharedInboxes: false });
    return stub().verifyEmail(email);
  } });
  assert.equal(stopped.stopReason, "turned_off");
  assert.ok(stopped.creditsUsed <= checks.NATIONWIDE_CONCURRENCY);
  assert.equal((await q(`SELECT count(*)::int n FROM validation_intents WHERE purpose=$1 AND state IN ('pending','processing')`, [control.NATIONWIDE_CHECK_PURPOSE]))[0].n, 0, "a finished run leaves nothing waiting");

  // A provider outage stops the run instead of burning credits.
  for (let i = 0; i < 12; i++) await lead({ email: `down${i}@many.test` });
  await open();
  const down = await run(stub(() => "down"));
  assert.equal(down.stopReason, "provider_failing");
  assert.ok(bought.length <= 3 + checks.NATIONWIDE_CONCURRENCY);

  // A dead run does not block the next one.
  await q(`INSERT INTO nationwide_email_check_runs(credit_limit,started_by,updated_at) VALUES(5,'crashed',now()-interval '1 hour')`);
  assert.equal((await run()).outcome, "finished");
  assert.equal((await q(`SELECT stop_reason FROM nationwide_email_check_runs WHERE started_by='crashed'`))[0].stop_reason, "interrupted");

  for (const [reason, id] of Object.entries(held))
    assert.equal((await q(`SELECT count(*)::int n FROM provider_operations op JOIN contacts c ON op.target_fingerprint=encode(sha256(convert_to(lower(trim(c.email)),'UTF8')),'hex') WHERE c.id=$1`, [id]))[0].n, 0, `${reason} is never bought`);
  assert.equal((await q(`SELECT count(*)::int n FROM (SELECT target_fingerprint FROM provider_operations WHERE state='completed' GROUP BY 1 HAVING count(*)>1) d`))[0].n, 0, "no address was bought twice");

  // Inside a group, leads outreach can already use go first, then industries with a live sequence, then the rest.
  await clearDay();
  const legal = await lead({ email: "z1@many.test", vertical: null }), auto = await lead({ email: "z2@many.test", vertical: null });
  await lead({ email: "z3@many.test" });
  await label(legal, "Legal"); await label(auto, "Auto");
  for (const expected of ["z3@many.test", "z2@many.test", "z1@many.test"]) {
    await open({ perRunCredits: 1 });
    await run();
    // Leads left over from the outage above are in the same group and equal to z3, so they are used up first.
    while (bought[0]?.startsWith("down") || bought[0]?.startsWith("p")) await run();
    assert.deepEqual(bought, [expected]);
  }

  // Readiness covers every state, and every lead has one plain reason.
  const report = await nationwideReadiness();
  const [{ total }] = await q(`SELECT count(*)::int total FROM contacts WHERE archived_at IS NULL`);
  assert.equal(report.totals.leads, total);
  assert.equal(report.reasons.reduce((sum, r) => sum + r.leads, 0) + report.totals.ready, total, "ready plus reasons is every lead");
  assert.equal(report.cells.reduce((sum, c) => sum + c.leads, 0), total);
  assert.ok(["TX", "OH", "CA", "NY"].every(state => report.cells.some(c => c.state === state)));
  const why = new Map(report.reasons.map(r => [r.key, r]));
  for (const key of Object.keys(held).filter(k => !["copy", "consent"].includes(k))) assert.ok((why.get(key)?.leads ?? 0) >= 1, key);
  assert.equal(why.get("opted_out")!.leads, 3);
  assert.equal(why.get("duplicate_address")!.leads, 1);
  assert.equal(why.get("not_linked")!.leads, 1);
  assert.ok(why.has("shared_inbox") && why.has("catch_all") && why.has("unknown"));
  const cell = (state: string) => report.cells.find(c => c.state === state && c.industry === "Automotive")!;
  assert.deepEqual([cell("NY").ready, cell("CA").ready, cell("OH").ready], [1, 1, 1], "leads outside Florida can be ready");
  assert.equal(why.get("label_not_in_outreach")!.leads, 1, "a passed address with only a saved label is not called ready");
  assert.equal(why.get("no_sequence")!.leads, 1);
  assert.ok(report.reasons.every(r => /^[A-Z]/.test(r.label) && !r.label.includes("_")));
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("Nationwide email checks: order, limits, no repeat payment, exclusions, stop switch and readiness PASS");
} finally { await pool.end(); }
