/**
 * Free website email check: labels, memory, finite retries, nationwide selection and the read-only count.
 * Runs on a disposable database with stubbed pages. No website, provider or message is ever contacted. All data is made up.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "Free website email check certification", requireRedis: false });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
const { pool } = await import("../../server/db");
const svc = await import("../../server/services/free-discovery/website-email-check");
const evidence = await import("../../server/services/free-discovery/evidence-service");
const { unseal } = await import("../../server/services/cro03/candidate-evidence-service");
type Outcome = Awaited<ReturnType<typeof import("../../server/services/sdr/safe-fetch").safeFetchDetailed>>;

const nonce = randomUUID().replaceAll("-", "").slice(0, 10);
let checks = 0;
const check = (value: unknown, message: string) => { assert(value, message); checks++; };
const q = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;
let seq = 0;

async function business(label: string, o: { state?: string; domain?: string | null; status?: string; recordClass?: string; dnv?: boolean; mainEmail?: string; country?: string; vertical?: string } = {}) {
  const domain = o.domain === undefined ? `${label}${nonce}.test` : o.domain;
  const name = `Wec ${label} ${nonce} LLC`;
  const [b] = await q(`INSERT INTO businesses (canonical_name,normalized_name,website_domain,city,state,country,record_class,status,do_not_visit,main_email,vertical)
    VALUES($1,$2,$3,'Springfield',$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [name, `${name.toLowerCase()}${seq++}`, domain, o.state ?? "OH", o.country ?? "US", o.recordClass ?? "canonical", o.status ?? "new", o.dnv ?? false, o.mainEmail ?? null, o.vertical ?? null]);
  return { businessId: Number(b.id), domain: domain ?? "" };
}
type Page = string | { status: number; html?: string } | { failure: string };
function web(pages: Record<string, Page>) {
  const urls: string[] = [];
  return { urls, deps: {
    sleep: async () => {},
    fetchPage: async (url: string): Promise<Outcome> => {
      urls.push(url);
      const p = pages[url.replace(/\/$/, "")] ?? { status: 404 };
      if (typeof p === "object" && "failure" in p) return { result: null, failure: p.failure as any };
      const status = typeof p === "string" ? 200 : p.status, body = typeof p === "string" ? p : p.html ?? "";
      return { result: { ok: status >= 200 && status < 300, status, url, body, text: async () => body } };
    },
  } };
}
const row = async (businessId: number) => (await q(`SELECT * FROM website_email_checks WHERE business_id=$1 ORDER BY created_at DESC LIMIT 1`, [businessId]))[0];
const staged = async (businessId: number) => (await q(`SELECT * FROM free_discovery_candidates WHERE business_id=$1 ORDER BY confidence DESC, id`, [businessId]))
  .map(r => ({ ...r, email: unseal("email", { ciphertext: r.envelope_ciphertext, nonce: r.envelope_nonce, tag: r.envelope_tag, keyVersion: 1 }) }));
const due = async (b: { businessId: number }) => (await svc.selectWebsitesDueForCheck({ limit: 500 })).some(x => x.businessId === b.businessId);
const run = (b: { businessId: number }, deps: any) => svc.checkBusinessWebsiteForEmails(b.businessId, deps);

try {
  // Closed by default; malformed values stay closed.
  check(!svc.parseWebsiteEmailCheckGate(undefined).enabled && !svc.parseWebsiteEmailCheckGate({ enabled: true }).enabled
    && !svc.parseWebsiteEmailCheckGate({ enabled: true, perRun: 0 }).enabled && !svc.parseWebsiteEmailCheckGate({ enabled: "true", perRun: 5 }).enabled
    && svc.parseWebsiteEmailCheckGate({ enabled: true, perRun: 5 }).perRun === 5
    && svc.parseWebsiteEmailCheckGate({ enabled: true, perRun: 1e9 }).perRun === svc.MAX_PER_RUN, "Setting fails closed and is capped");
  const quiet = web({});
  const closed = await svc.runWebsiteEmailCheckTick({}, quiet.deps);
  check(!closed.ran && closed.reason === "closed" && quiet.urls.length === 0, "With no setting the tick reads no website");

  // Labels, source pages, any state and any industry.
  const a = await business("a", { state: "MT", vertical: "taxidermy" });
  check(await due(a), "A Montana business in an unmapped industry is due");
  const home = `https://${a.domain}`, contact = `${home}/contact`;
  const wa = web({ [home]: `<script type="application/ld+json">{"@type":"Organization","email":"office@${a.domain}"}</script><p>Welcome</p>`,
    [contact]: `<a href="mailto:info@${a.domain}">Email</a> jane.doe@${a.domain} fixture.acme.not.real.0002@gmail.com hello@agency${nonce}.test you@example.com
      <footer>Website designed by Pixel <a href="mailto:fixture.pixel.not.real.0004@gmail.com">x</a></footer>` });
  const ra = await run(a, wa.deps);
  check(ra.checked && ra.outcome === "emails_found" && ra.emailsStaged === 4 && ra.siteRead, `Four addresses staged: ${JSON.stringify(ra)}`);
  const sa = await staged(a.businessId);
  const by = (e: string) => sa.find(s => s.email === e);
  check(by(`info@${a.domain}`)?.email_kind === "business_inbox" && by(`info@${a.domain}`)?.source_url === contact && by(`info@${a.domain}`)?.evidence_kind === "mailto", "Business inbox labelled with its page");
  check(by(`office@${a.domain}`)?.email_kind === "business_inbox" && by(`office@${a.domain}`)?.evidence_kind === "jsonld" && by(`office@${a.domain}`)?.source === "jsonld", "Structured data labelled");
  check(by(`jane.doe@${a.domain}`)?.email_kind === "named_person", "Named person labelled");
  check(by("fixture.acme.not.real.0002@gmail.com")?.email_kind === "provider_mailbox", "Gmail address labelled");
  check(sa.every(s => s.disposition === "staged" && s.subject_type === "business" && s.attribution_scope === "role" && s.domain === a.domain
    && s.person_name_evidence === null), "Ordinary staged evidence; no person is invented");
  check((await q(`SELECT count(*)::int n FROM contacts WHERE business_id=$1`, [a.businessId]))[0].n === 0
    && (await q(`SELECT main_email FROM businesses WHERE id=$1`, [a.businessId]))[0].main_email === null, "No contact or main email is written");
  const cr = await row(a.businessId);
  check(cr.status === "completed" && cr.attempts === 1 && cr.emails_found === 4 && !JSON.stringify(cr).includes("@"), "The memory row holds no address");
  check(wa.urls.length === 2, "Reading stops once a contact page has answered");

  // Memory: time alone never reopens a completed check.
  check(!(await due(a)), "A completed site is not due");
  await pool.query(`UPDATE website_email_checks SET completed_at=now()-interval '400 days', last_attempt_at=now()-interval '400 days' WHERE business_id=$1`, [a.businessId]);
  await pool.query(`DELETE FROM free_discovery_candidates WHERE business_id=$1`, [a.businessId]);
  const again = web({});
  const ra2 = await run(a, again.deps);
  check(!(await due(a)) && !ra2.checked && ra2.reason === "already_checked" && again.urls.length === 0, "More than a year later the same site is still not read again");
  check((await evidence.getDomainCache(a.domain)).fresh, "Contact-level discovery also reuses the completed check");
  await pool.query(`UPDATE email_discovery_domain_cache SET last_crawled_at=now()-interval '400 days', crawl_count=1 WHERE domain=$1`, [a.domain]);
  check((await evidence.getDomainCache(a.domain)).fresh, "…however old it is");
  // Reasons that do reopen: a changed website, a newer rule version.
  await pool.query(`UPDATE businesses SET website_domain=$2 WHERE id=$1`, [a.businessId, `moved${nonce}.test`]);
  check(await due(a), "A changed website is due");
  await pool.query(`UPDATE businesses SET website_domain=$2 WHERE id=$1`, [a.businessId, `WWW.${a.domain.toUpperCase()}`]);
  check(!(await due(a)), "The same website written differently is not a change");
  await pool.query(`UPDATE website_email_checks SET rule_version=rule_version-1 WHERE business_id=$1`, [a.businessId]);
  check(await due(a), "A newer rule version is due");

  // Nothing found is remembered too.
  const b = await business("b", { state: "AK" });
  const wb = web({ [`https://${b.domain}`]: "<p>Call us</p>" });
  const rb = await run(b, wb.deps);
  check(rb.outcome === "no_email" && (await row(b.businessId)).status === "completed" && !(await due(b)) && wb.urls.length <= svc.MAX_WEBSITE_PAGES, "No email: finished, bounded pages");
  check((await evidence.getDomainCache(b.domain)).fresh && (await evidence.getDomainCache(b.domain)).emails.length === 0, "The empty result is shared with contact discovery");

  // Temporary failures: spaced, finite, then exhausted.
  const c = await business("c", { state: "ME" });
  const down = () => web({ [`https://${c.domain}`]: { failure: "timeout" } });
  const w1 = down();
  const r1 = await run(c, w1.deps);
  const c1 = await row(c.businessId);
  check(r1.outcome === "temporary_failure" && !r1.siteRead && c1.status === "retry" && new Date(c1.next_retry_at) > new Date(Date.now() + 20 * 3600e3) && w1.urls.length === 1,
    "A site that does not answer is tried once and waits about a day");
  check(!(await due(c)) && !(await run(c, down().deps)).checked, "Not due before the wait is over");
  check(!(await evidence.getDomainCache(c.domain)).fresh, "An unreachable site is never recorded as empty");
  await pool.query(`UPDATE website_email_checks SET next_retry_at=now()-interval '1 minute' WHERE business_id=$1`, [c.businessId]);
  check(await due(c), "Due after the wait");
  await run(c, web({ [`https://${c.domain}`]: { status: 503 } }).deps);
  const c2 = await row(c.businessId);
  check(c2.status === "retry" && c2.attempts === 2 && new Date(c2.next_retry_at) > new Date(Date.now() + 48 * 3600e3), "The second wait is longer");
  await pool.query(`UPDATE website_email_checks SET next_retry_at=now()-interval '1 minute' WHERE business_id=$1`, [c.businessId]);
  await run(c, down().deps);
  const c3 = await row(c.businessId);
  check(c3.status === "exhausted" && c3.attempts === svc.MAX_ATTEMPTS && !(await due(c)), "The third failure is the last");
  await pool.query(`UPDATE website_email_checks SET updated_at=now()-interval '400 days', last_attempt_at=now()-interval '400 days' WHERE business_id=$1`, [c.businessId]);
  check(!(await due(c)), "An exhausted site does not come back with time");
  const c0 = await business("cc");
  const partial = web({ [`https://${c0.domain}`]: "<p>Hi</p>", [`https://${c0.domain}/contact`]: { failure: "timeout" } });
  check((await run(c0, partial.deps)).outcome === "temporary_failure" && (await row(c0.businessId)).status === "retry", "An unreadable contact page is retried, not recorded as no email");
  // Recovery after a retry.
  await pool.query(`UPDATE website_email_checks SET next_retry_at=now() WHERE business_id=$1`, [c0.businessId]);
  check((await run(c0, web({ [`https://${c0.domain}`]: `sales@${c0.domain}` }).deps)).outcome === "emails_found" && (await row(c0.businessId)).status === "completed", "A retry can succeed");

  // Permanent refusals are final at once and stop reading.
  for (const [label, page] of [["d1", { failure: "redirect_blocked" }], ["d2", { failure: "blocked_address" }], ["d3", { status: 403 }]] as Array<[string, Page]>) {
    const d = await business(label);
    const wd = web({ [`https://${d.domain}`]: page });
    check((await run(d, wd.deps)).outcome === "site_unavailable" && wd.urls.length === 1 && (await row(d.businessId)).status === "completed", `${label}: refusal is final`);
  }

  // One business at a time; crashed claims recover without losing count.
  const e = await business("e");
  let slowCalls = 0;
  const slow = { sleep: async () => {}, fetchPage: async (url: string) => { slowCalls++; await new Promise(r => setTimeout(r, 100));
    return { result: { ok: true, status: 200, url, body: `info@${e.domain}`, text: async () => "" } } as Outcome; } };
  const both = await Promise.all([run(e, slow), run(e, slow)]);
  check(both.filter(x => x.checked).length === 1 && both.some(x => x.reason === "running_elsewhere" || x.reason === "already_checked") && (await staged(e.businessId)).length === 1 && slowCalls === 2,
    `Two workers read a site once: ${JSON.stringify(both)} ${slowCalls}`);
  const f = await business("f");
  await q(`INSERT INTO website_email_checks (business_id,domain,rule_version,status,attempts,claim_token,claim_expires_at) VALUES($1,$2,$3,'claimed',1,gen_random_uuid(),now()-interval '1 minute')`,
    [f.businessId, f.domain, svc.WEBSITE_EMAIL_CHECK_RULE_VERSION]);
  const f2 = await business("ff");
  await q(`INSERT INTO website_email_checks (business_id,domain,rule_version,status,attempts,claim_token,claim_expires_at) VALUES($1,$2,$3,'claimed',$4,gen_random_uuid(),now()-interval '1 minute')`,
    [f2.businessId, f2.domain, svc.WEBSITE_EMAIL_CHECK_RULE_VERSION, svc.MAX_ATTEMPTS]);
  await svc.releaseExpiredWebsiteChecks();
  check((await row(f.businessId)).status === "retry" && (await row(f2.businessId)).status === "exhausted", "A crashed check is retried later, or closed after the last attempt");

  // Evidence already held for the same site is not staged twice.
  await pool.query(`UPDATE website_email_checks SET rule_version=rule_version-1 WHERE business_id=$1`, [e.businessId]);
  await pool.query(`UPDATE free_discovery_candidates SET disposition='suppressed' WHERE business_id=$1`, [e.businessId]);
  const re = await run(e, web({ [`https://${e.domain}`]: `info@${e.domain}` }).deps);
  check(re.outcome === "emails_found" && re.emailsFound === 1 && re.emailsStaged === 0 && (await staged(e.businessId)).length === 1, "A suppressed address found again is not staged again");

  // Exclusions.
  const excluded: Array<[string, Awaited<ReturnType<typeof business>>]> = [
    ["do_not_visit", await business("x1", { dnv: true })],
    ["customer_or_closed", await business("x2", { status: "customer" })],
    ["customer_or_closed", await business("x3", { status: "closed" })],
    ["outside_us", await business("x4", { country: "CA" })],
    ["website_not_usable", await business("x5", { domain: "facebook.com" })],
    ["website_not_usable", await business("x6", { domain: "city.miami.gov" })],
    ["website_not_usable", await business("x7", { domain: `not a site ${nonce}` })],
    ["not_canonical", await business("x8", { recordClass: "test" })],
    ["no_website", await business("x9", { domain: null })],
  ];
  const quarantined = await business("x10");
  const client = await pool.connect();
  try {
    // The quarantine's originating run is irrelevant here; skip building one.
    await client.query("BEGIN; SET LOCAL session_replication_role=replica");
    await client.query(`INSERT INTO sfp_identity_quarantines (business_id,reason_code,suspect_domain,source_cohort_run_id) VALUES($1,'cert',$2,gen_random_uuid())`,
      [quarantined.businessId, quarantined.domain]);
    await client.query("COMMIT");
  } finally { client.release(); }
  excluded.push(["identity_quarantine", quarantined]);
  const dbpr = await business("x11");
  await q(`INSERT INTO canonical_source_links (business_id,source_system,source_type,stable_key) VALUES($1,'dbpr','cert',$2)`, [dbpr.businessId, `${nonce}-1`]);
  excluded.push(["state_registry_lineage", dbpr]);
  const shared1 = await business("x12", { domain: `shared${nonce}.test` });
  await business("x13", { domain: `www.shared${nonce}.test` });
  excluded.push(["shared_website", shared1]);
  const contactOf = (businessId: number, extra: Record<string, unknown>) => {
    const f = { first_name: "Pat", last_name: "Sample", phone: "", email: `pat${seq++}@people${nonce}.test`, business_id: businessId, ...extra };
    const k = Object.keys(f);
    return q(`INSERT INTO contacts (${k.join(",")}) VALUES(${k.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(f));
  };
  const customer = await business("x14");
  await contactOf(customer.businessId, { existing_merchant_customer: true });
  excluded.push(["customer_or_closed", customer]);
  const has = await business("x15");
  await contactOf(has.businessId, {});
  excluded.push(["has_email", has]);
  for (const [reason, b2] of excluded) {
    const w = web({});
    const r = await run(b2, w.deps);
    check(!(await due(b2)) && !r.checked && r.reason === reason && w.urls.length === 0, `Excluded as ${reason}, got ${r.reason}`);
  }
  const optedOut = await business("y1");
  await contactOf(optedOut.businessId, { do_not_contact: true });
  check(await due(optedOut), "A business whose only contact may not be emailed is still searched; the address itself stays suppressed downstream");
  const mainOnly = await business("y2", { mainEmail: `old@else${nonce}.test` });
  check(await due(mainOnly), "An unconfirmed address on file does not stop the free check");

  // Contact pages a past paid lookup already found are read for free.
  const g = await business("g");
  await q(`INSERT INTO serper_contact_page_lookups (business_id,operation_key,domain,input_fingerprint,rule_version,status,claim_token,claim_expires_at,outcome_class,completed_at,expires_at,result_urls)
    VALUES($1,$2,$3,'x',1,'completed',gen_random_uuid(),now(),'no_role_email',now(),now(),$4::jsonb)`, [g.businessId, `wec-${nonce}`, g.domain, JSON.stringify([
      { url: `https://${g.domain}/find-us/contact-form`, host: g.domain, position: 1, domainMatch: true },
      { url: `https://listing${nonce}.test/g`, host: `listing${nonce}.test`, position: 2, domainMatch: false }])]);
  const wg = web({ [`https://${g.domain}`]: "<p>Hi</p>", [`https://${g.domain}/find-us/contact-form`]: `jo@${g.domain}` });
  const rg = await run(g, wg.deps);
  check(rg.outcome === "emails_found" && wg.urls[1].endsWith("/find-us/contact-form") && !wg.urls.some(u => u.includes("listing")), "Retained own-site pages are read first; other sites never");

  // The existing audited linker accepts every label, invents nobody, and leaves the address unvalidated.
  const h = await business("h", { state: "NM" });
  await run(h, web({ [`https://${h.domain}`]: `office@${h.domain} jo.park@${h.domain} hshop${nonce}@gmail.com` }).deps);
  const ids = (await staged(h.businessId)).map(r => r.id);
  const { runStagedEmailMaterialization } = await import("../../server/services/free-discovery/staged-email-materialization");
  const linked = await runStagedEmailMaterialization({ limit: 10, actorId: "cert", candidateIds: ids });
  const people = await q(`SELECT first_name,last_name,email,email_status FROM contacts WHERE business_id=$1 ORDER BY email`, [h.businessId]);
  check(ids.length === 3 && linked.created === 3 && people.length === 3 && people.every(c => c.last_name === "Contact" && !/^(jo|park)$/i.test(c.first_name)),
    `Three labels become three linked contacts without an invented name: ${JSON.stringify(linked)}`);
  check(people.every(c => !["valid", "provider_valid", "sendable"].includes(String(c.email_status))), "None of them is marked valid");
  check((await q(`SELECT count(*)::int n FROM sequence_enrollments e JOIN contacts c ON c.id=e.contact_id WHERE c.business_id=$1`, [h.businessId]))[0].n === 0, "Nobody is enrolled");

  // Tick: respects its limit and the setting; count is read-only.
  await q(`INSERT INTO system_settings (key,value) VALUES($1,'{"enabled":true,"perRun":2}'::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [svc.WEBSITE_EMAIL_CHECK_SETTING_KEY]);
  const before = await q(`SELECT (SELECT count(*) FROM website_email_checks)::int c,(SELECT count(*) FROM free_discovery_candidates)::int f,(SELECT max(updated_at) FROM website_email_checks) u`);
  const o1 = await svc.readWebsiteEmailCheckOverview();
  check(JSON.stringify(await q(`SELECT (SELECT count(*) FROM website_email_checks)::int c,(SELECT count(*) FROM free_discovery_candidates)::int f,(SELECT max(updated_at) FROM website_email_checks) u`)) === JSON.stringify(before), "The count changes nothing");
  check(o1.gate.enabled && o1.dueNow > 0 && o1.expectedWork.sites === o1.dueNow && o1.expectedWork.runsAtCurrentLimit === Math.ceil(o1.dueNow / 2)
    && o1.expectedWork.maxPages === o1.dueNow * svc.MAX_WEBSITE_PAGES && o1.expectedWork.paidRequests === 0, `Expected work: ${JSON.stringify(o1.expectedWork)}`);
  check(o1.byState.find(s => s.state === "OH")!.due > 0 && o1.byState.reduce((n, s) => n + s.due, 0) === o1.dueNow, "Due sites add up by state");
  check(o1.notEligible.shared_website === 2 && o1.notEligible.website_not_usable >= 3 && o1.notEligible.has_email >= 1 && o1.finished.exhausted === 2 && o1.finished.siteUnavailable === 3, `Reasons: ${JSON.stringify(o1)}`);
  // A lane already working on one business still reads its site once, because it may publish a better inbox.
  const wh = web({ [`https://${has.domain}`]: `<a href="mailto:info@${has.domain}">Email</a>` });
  const rh = await svc.checkBusinessWebsiteForEmails(has.businessId, wh.deps, { evenWithEmail: true });
  check(rh.checked && rh.emailsStaged === 1 && (await staged(has.businessId))[0]?.email === `info@${has.domain}`, `A single-business read keeps the site's inbox: ${JSON.stringify(rh)}`);
  const readsBefore = wh.urls.length;
  const rh2 = await svc.checkBusinessWebsiteForEmails(has.businessId, wh.deps, { evenWithEmail: true });
  check(!rh2.checked && rh2.reason === "already_checked" && wh.urls.length === readsBefore, "It is still read only once");
  const barred = await svc.checkBusinessWebsiteForEmails(customer.businessId, wh.deps, { evenWithEmail: true });
  check(!barred.checked && barred.reason === "customer_or_closed" && wh.urls.length === readsBefore, "Every other exclusion still applies");
  check(o1.businessesWithWebsite === o1.dueNow + o1.retryWaiting + o1.running + Object.values(o1.finished).reduce((x, y) => x + y, 0) + Object.values(o1.notEligible).reduce((x, y) => x + y, 0), "Every business with a website is counted once");
  check(o1.emailsByKind.business_inbox >= 1 && o1.emailsByKind.named_person >= 1, "Found addresses are counted by label");
  const wt = web({});
  const tick = await svc.runWebsiteEmailCheckTick({}, wt.deps);
  check(tick.ran && tick.examined === 2 && (await svc.readWebsiteEmailCheckOverview()).dueNow === o1.dueNow - 2, `The tick checks its limit and no more: ${JSON.stringify(tick)}`);
  check((await svc.runWebsiteEmailCheckTick({ limit: 1 }, wt.deps)).examined === 1, "A smaller limit wins");
  // Admin routes: administrators only, a reason is required, bad limits are refused, and changes are audited.
  const { registerAdminRoutes } = await import("../../server/routes/admin");
  const routes = new Map<string, any[]>();
  registerAdminRoutes(new Proxy({}, { get: (_t, method: string) => (...args: any[]) => { if (typeof args[0] === "string") routes.set(`${method.toUpperCase()} ${args[0]}`, args.slice(1)); } }) as any);
  const call = async (key: string, body: unknown = {}) => {
    const res: any = { statusCode: 200, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
    await routes.get(key)!.at(-1)({ body, user: null, query: {}, params: {} }, res);
    return res;
  };
  const GET = "GET /api/admin/free-website-email-check", PUT = "PUT /api/admin/free-website-email-check";
  check([GET, PUT].every(k => routes.get(k)!.some(h => JSON.stringify(h._requiredRoles) === '["admin"]')), "Both routes are for administrators");
  check((await call(GET)).body.dueNow >= 0 && !JSON.stringify((await call(GET)).body).includes("@"), "The count is served and shows no address");
  for (const body of [{ enabled: true, perRun: 5 }, { enabled: true, perRun: 0, reason: "x" }, { enabled: true, perRun: 5000, reason: "x" }, { perRun: 5, reason: "x" }]) {
    check((await call(PUT, body)).statusCode === 400, `Refused: ${JSON.stringify(body)}`);
  }
  const opened = await call(PUT, { enabled: true, perRun: 7, reason: "cert" });
  check(opened.statusCode === 200 && opened.body.gate.perRun === 7 && (await svc.readWebsiteEmailCheckGate()).perRun === 7, "Opening works");
  await call(PUT, { enabled: false, reason: "cert" });
  check(!(await svc.readWebsiteEmailCheckGate()).enabled
    && (await q(`SELECT count(*)::int n FROM audit_logs WHERE action='free_website_email_check_gate_updated'`))[0].n === 2, "Closing works and both changes are audited");
  const stagePut = "PUT /api/admin/serper/contact-page-stage";
  check((await call(stagePut, { enabled: true, perRunRequests: 1, reason: "c" })).body.gate.nationwide === false
    && (await call(stagePut, { enabled: true, perRunRequests: 1, nationwide: true, reason: "c" })).body.gate.nationwide === true
    && (await call(stagePut, { enabled: true, perRunRequests: 1, nationwide: "yes", reason: "c" })).statusCode === 400, "Nationwide paid lookups need an explicit true");

  check(getBlockedCertificationNetworkAttemptCount() === 0, "No network attempt");
  console.log(`Free website email check: ${checks} checks passed`);
} finally { await pool.end(); }
