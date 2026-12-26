/**
 * Cold email sequences accept a business in any known US state; a business with no known state stays out until the free
 * lookup finds it. Runs on a disposable database with made-up records, a stubbed email checker and stubbed web pages.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "nationwide outreach certification" });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
const { pool } = await import("../../server/db");
const { prepareCanonicalRecipient } = await import("../../server/services/canonical-recipient-preparation");
const control = await import("../../server/services/provider-readiness-control");
const nationwide = await import("../../server/services/nationwide-email-checks");
const inventory = await import("../../server/services/sfp-launch-inventory");
const { labelZeroBounceResult } = await import("../../shared/email-check-labels");
const { previewContactBusinessSystemLinks, applyContactBusinessSystemLink } = await import("../../server/services/contact-business-system-links");

const prefix = `cert_nationwide_${randomUUID().replaceAll("-", "")}`;
const actor = { role: "admin" as const, actorId: `system:${prefix}`, email: null };
const HOLD = "CURRENT_GEOGRAPHY_UNRESOLVED_OR_EXCLUDED";
let checks = 0;
const check = (value: unknown, message: string) => { assert(value, message); checks++; };
const eq = (a: unknown, b: unknown, message: string) => { assert.deepEqual(a, b, message); checks++; };
const q = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;

interface Place { city?: string | null; state?: string | null; zip?: string | null; country?: string | null; street?: string | null; domain?: string | null;
  location?: { city?: string; state?: string; zip?: string } }
async function lead(place: Place) {
  const label = randomUUID().replaceAll("-", ""), placeId = `${prefix}_${label}`;
  const [business] = await q(`INSERT INTO businesses
    (canonical_name,normalized_name,record_class,google_place_id,vertical,city,state,postal_code,country,street_address,website_domain)
    VALUES($1,$2,'canonical',$3,'Automotive',$4,$5,$6,$7,$8,$9) RETURNING id,canonical_name`,
    [`${prefix} ${label}`, `${prefix}${label}`, placeId, place.city ?? null, place.state ?? null, place.zip ?? null,
      place.country === undefined ? "US" : place.country, place.street ?? null, place.domain ?? null]);
  if (place.location) await q(`INSERT INTO business_locations(business_id,city,state,postal_code,is_primary) VALUES($1,$2,$3,$4,TRUE)`,
    [business.id, place.location.city ?? null, place.location.state ?? null, place.location.zip ?? null]);
  await q(`INSERT INTO canonical_source_links(business_id,source_system,source_type,stable_key) VALUES($1,'google_maps','place',$2)`, [business.id, placeId]);
  const email = `${prefix.slice(0, 28)}.${label.slice(0, 24)}@gmail.com`;
  const [contact] = await q(`INSERT INTO contacts(first_name,last_name,email,phone,company_name,record_class)
    VALUES('Made','Up',$1,'',$2,'production') RETURNING id`, [email, `${business.canonical_name} LLC`]);
  await q(`INSERT INTO contact_source_events(contact_id,event_key,source_category,source_type,source_external_id,actor_type,actor_id,metadata)
    VALUES($1,$2,'import','google_maps_outscraper',$2,'system',$3,$4::jsonb)`,
    [contact.id, `${placeId}_event`, actor.actorId, JSON.stringify({ place_id: placeId })]);
  const candidate = (await previewContactBusinessSystemLinks({ afterContactId: Number(contact.id) - 1, limit: 1 })).rows[0];
  const linked = await applyContactBusinessSystemLink({ contactId: Number(contact.id), businessId: Number(business.id),
    sourceLinkId: candidate.sourceLinkId!, sourceEntityId: candidate.sourceEntityId, snapshotHash: candidate.snapshotHash });
  assert.equal(linked.status, "applied");
  return { contactId: Number(contact.id), businessId: Number(business.id), email };
}
type Lead = Awaited<ReturnType<typeof lead>>;

try {
  const programId = randomUUID();
  await q(`INSERT INTO sfp_programs(id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by)
    VALUES($1,$2,ARRAY['12086','12011','12099'],ARRAY['Automotive'],2,TRUE,$3)`, [programId, prefix, actor.actorId]);
  const sequenceId = Number((await q(`INSERT INTO follow_up_sequences(name,status,trigger_type,trigger_config)
    VALUES($1,'paused','contact_created',$2::jsonb) RETURNING id`,
    [prefix, JSON.stringify({ canonicalProgramId: programId, canonicalVerticals: ["Automotive"] })]))[0].id);
  const prepare = (l: Lead) => prepareCanonicalRecipient({ contactId: l.contactId, sequenceId, programId, actor, source: prefix });
  const ordinaryChecks = async (l: Lead) => Number((await q(
    `SELECT count(*)::int n FROM validation_intents WHERE contact_id=$1 AND purpose='marketing_outreach'`, [l.contactId]))[0].n);
  const prepared = async (l: Lead) => (await q(`SELECT id,preparation_state AS state,preparation_snapshot->'geography' AS geography,
    preparation_snapshot->>'outboundAuthorized' AS authorized,enrollment_id FROM cr04_enrollment_intents WHERE contact_id=$1`, [l.contactId]))[0];

  // Any known US state is accepted, with no county.
  const texas = await lead({ city: "Dallas", state: "TX", zip: "75201" });
  const ohio = await lead({ state: "Ohio" });
  const tampa = await lead({ city: "Tampa", state: "FL", zip: "33602" });
  const keys = await lead({ city: "Key West", state: "FL", zip: "33040" });
  const byLocation = await lead({ location: { city: "Boise", state: "ID", zip: "83702" } });
  const miami = await lead({ city: "Miami", state: "FL", zip: "33130" });
  for (const [name, l, state] of [["Texas", texas, "TX"], ["Ohio written out", ohio, "OH"], ["Tampa", tampa, "FL"], ["Key West", keys, "FL"],
    ["saved location in Idaho", byLocation, "ID"], ["Miami", miami, "FL"]] as const) {
    const result = await prepare(l);
    eq(result.preparationState, "pending_validation", `${name} is accepted`);
    const row = await prepared(l);
    eq([row.geography.stateCode, row.authorized], [state, "false"], `${name} records its state and still allows no send`);
    eq((await q("SELECT status,next_action_at FROM sequence_enrollments WHERE id=$1", [row.enrollment_id]))[0],
      { status: "paused", next_action_at: null }, `${name} waits, paused`);
  }
  eq((await prepared(miami)).geography.countyFips, "12086", "Miami keeps its county");

  // No known US state: still held.
  const blank = await lead({ city: "Springfield" });
  for (const [name, l] of [["blank state", blank], ["empty text", await lead({ state: "  " })], ["not a US state", await lead({ state: "Ontario" })],
    ["another country", await lead({ state: "CA", country: "Canada" })]] as const) {
    eq((await prepare(l)).reasonCode, HOLD, `${name} is held`);
    check(!await prepared(l), `${name} writes nothing`);
  }

  // Every other protection still applies outside South Florida.
  const optedOut = await lead({ state: "TX" });
  await q("UPDATE contacts SET opted_out_email=TRUE WHERE id=$1", [optedOut.contactId]);
  const bounced = await lead({ state: "TX" });
  await q("UPDATE contacts SET email_status='bounced',bounce_status='hard' WHERE id=$1", [bounced.contactId]);
  const customer = await lead({ state: "TX" });
  await q("UPDATE businesses SET status='customer' WHERE id=$1", [customer.businessId]);
  const directory = await lead({ state: "TX", domain: "yelp.com" });
  for (const [name, l] of [["opted out", optedOut], ["bounced", bounced], ["existing customer", customer], ["directory website", directory]] as const) {
    const result = await prepare(l);
    check(result.blocked && result.enrollmentId == null && result.reasonCode !== HOLD, `${name} in Texas is still refused: ${result.reasonCode}`);
  }

  // Ordinary paid checks stay in the program's own counties, at every place that could buy one.
  eq(await ordinaryChecks(miami), 1, "Miami still gets its ordinary email check request");
  for (const l of [texas, ohio, tampa, keys, byLocation]) eq(await ordinaryChecks(l), 0, "No ordinary email check outside the three counties");
  await q("UPDATE provider_controls SET enabled=TRUE,circuit_state='closed' WHERE provider='zerobounce'");
  let bought = 0;
  const stub = { readCredits: async () => 1_000, verifyEmail: async () => { bought++; return { provider: "zerobounce" as const, status: "valid" as const,
    providerStatus: "valid", subStatus: null, label: labelZeroBounceResult("valid", null), verifiedAt: new Date().toISOString(), outcome: "completed" as const }; } } as any;
  const forced = (await q(`INSERT INTO validation_intents(contact_id,normalized_email_token_hash,subject_generation,policy_version,purpose,state,enqueue_state)
    SELECT c.id,c.email_token_hash,c.email_mutation_generation,m.policy_version,'marketing_outreach','pending','deferred'
      FROM contacts c,(SELECT policy_version FROM validation_intents WHERE contact_id=$2) m WHERE c.id=$1 RETURNING id`, [texas.contactId, miami.contactId]))[0];
  check(await control.processValidationIntent(String(forced.id), stub) !== "completed" && bought === 0, "A leftover request outside the counties buys nothing");
  check(!await control.enqueueValidationIntent(String(forced.id)), "A leftover request outside the counties is not queued");
  const delegated = await control.delegateSelectedAddressValidation({ businessId: texas.businessId, email: texas.email, deps: stub });
  check(delegated.state === "deferred" && bought === 0, "The shared check path buys nothing outside the counties");
  await q("DELETE FROM validation_intents WHERE id=$1", [forced.id]);

  // The separate nationwide checker is off by default; once a person turns it on, its answer makes the recipient ready.
  eq((await nationwide.runNationwideEmailChecks({ startedBy: "test" }, stub)).outcome, "off", "The nationwide checker is off by default");
  eq(bought, 0, "Nothing was bought");
  await nationwide.saveNationwideCheckSettings({ enabled: true, perRunCredits: 100, perDayCredits: 1_000, includeSharedInboxes: false });
  await nationwide.runNationwideEmailChecks({ startedBy: "test" }, stub);
  check(bought > 0, "The nationwide checker ran on the stub");
  const readyTexas = await prepare(texas);
  eq(readyTexas.preparationState, "ready_held", "A checked Texas address is ready and held");
  eq((await q("SELECT email_status FROM contacts WHERE id=$1", [texas.contactId]))[0].email_status, "valid", "The answer is shown on the contact");
  await prepare(miami); await prepare(tampa);

  // The launch review agrees with preparation and names the place.
  const launch = await inventory.computeSfpLaunchInventory();
  const places = launch.byCountyAndVertical.map(c => c.county);
  check(["Texas", "Florida", "Miami-Dade"].every(p => places.includes(p)), `The launch review names each place: ${places.join(", ")}`);
  check(!launch.readyHeld.blocked.some(b => b.gate === "in_territory"), "No ready recipient fails the location check");
  const row = await prepared(texas);
  const held = await inventory.readHeldRecipientForReview(String(row.id), Number(row.enrollment_id));
  eq([held.reason, held.recipient?.county, held.recipient?.binding.county], [null, "Texas", "TX"], "A Texas recipient can be reviewed");
  check((await inventory.verifyRecipientBinding(String(row.id), held.recipient!.bindingHash)).ok, "The recheck before sending accepts it");
  const miamiRow = await prepared(miami);
  const miamiHeld = await inventory.readHeldRecipientForReview(String(miamiRow.id), Number(miamiRow.enrollment_id));
  eq([miamiHeld.recipient?.county, miamiHeld.recipient?.binding.county], ["Miami-Dade", "12086"], "South Florida approvals keep the same county value");
  // A state removed later stops the recipient at the recheck.
  await q("UPDATE businesses SET state=NULL,city=NULL,postal_code=NULL WHERE id=$1", [texas.businessId]);
  eq((await inventory.verifyRecipientBinding(String(row.id), held.recipient!.bindingHash)).reason, "location_unresolved", "Losing the state stops it");

  // ── Free lookup for blank states ──────────────────────────────────────────────────────────────────────────────
  const lookup = await import("../../server/services/business-state-lookup");
  const fetched: string[] = [];
  const web = (pages: Record<string, string | { status: number } | { failure: string }>) => ({
    sleep: async () => {},
    fetchPage: async (url: string): Promise<any> => {
      fetched.push(url);
      const p = pages[url.replace(/\/$/, "")] ?? { status: 404 };
      if (typeof p === "object" && "failure" in p) return { result: null, failure: p.failure };
      const status = typeof p === "string" ? 200 : p.status, body = typeof p === "string" ? p : "";
      return { result: { ok: status === 200, status, url, body, text: async () => body } };
    },
  });
  const stateOf = async (l: Lead) => (await q("SELECT state FROM businesses WHERE id=$1", [l.businessId]))[0].state;
  const site = (name: string) => `${name}${prefix.slice(-10)}.test`;
  const find = (l: Lead, pages: Parameters<typeof web>[0] = {}) => lookup.findBusinessState(l.businessId, web(pages));

  const zip = await lead({ zip: "60614" });
  eq((await find(zip)).outcome, "found", "A saved ZIP is enough");
  eq([await stateOf(zip), fetched.length], ["IL", 0], "The ZIP gives Illinois without reading a website");
  eq((await prepare(zip)).preparationState, "pending_validation", "Once found, the business is accepted");
  const [audit] = await q(`SELECT details,before_state,after_state,actor_type FROM audit_logs WHERE entity_type='business' AND entity_id=$1 AND action='business_state_lookup'`, [zip.businessId]);
  eq([audit.details.source, audit.after_state.state, audit.actor_type], ["saved_zip", "IL", "system"], "The change and its source are recorded");
  const street = await lead({ street: "12 Made Up Rd, Portland, Oregon, United States, 97204" });
  await find(street); eq(await stateOf(street), "OR", "A saved street address is used");
  const mixed = await lead({ zip: "60614", location: { city: "Dallas" , zip: "75201" } });
  eq((await find(mixed)).outcome, "several_states", "Saved facts that disagree are left alone");
  eq(await stateOf(mixed), null, "and nothing is written");

  const own = await lead({ domain: site("own") });
  eq((await find(own, { [`https://${site("own")}`]: "<p>Welcome</p>", [`https://${site("own")}/contact`]: "<p>10 Main St<br>Denver, CO&nbsp;80202</p>" })).outcome, "found", "The website's contact page is read");
  eq(await stateOf(own), "CO", "The website gives Colorado");
  const branches = await lead({ domain: site("branches") });
  eq((await find(branches, { [`https://${site("branches")}`]: "Reno, NV 89501 and Boise, ID 83702" })).outcome, "several_states", "A site listing several states is left alone");
  const silent = await lead({ domain: site("silent") });
  eq((await find(silent, { [`https://${site("silent")}`]: "Call (305) 555-0100" })).outcome, "not_found", "A phone number is never used");
  eq(await stateOf(silent), null, "Not found stays blank");
  const shared = await lead({ domain: site("chain") }); await lead({ domain: site("chain") });
  const before = fetched.length;
  eq((await find(shared, { [`https://${site("chain")}`]: "Denver, CO 80202" })).outcome, "not_found", "A website used by several businesses is not read");
  eq(fetched.length, before, "and not fetched");
  const down = await lead({ domain: site("down") });
  eq((await find(down, { [`https://${site("down")}`]: { failure: "timeout" } })).outcome, "temporary_failure", "A site that does not answer is tried again later");

  // The recurring pass: only blank-state businesses with a usable linked contact, never twice, never one already in a sequence.
  const unlinked = Number((await q(`INSERT INTO businesses(canonical_name,normalized_name,record_class,postal_code) VALUES($1,$1,'canonical','60614') RETURNING id`, [`${prefix} alone`]))[0].id);
  const fresh = await lead({ zip: "98101" });
  const suppressed = await lead({ zip: "98101" });
  await q("UPDATE contacts SET do_not_contact=TRUE WHERE id=$1", [suppressed.contactId]);
  const pass = await lookup.runBusinessStateLookup({}, web({}));
  check(pass.ran && pass.found >= 1, `The pass runs without a setting: ${JSON.stringify(pass)}`);
  eq(await stateOf(fresh), "WA", "The pass fills a new blank state");
  eq((await q("SELECT state FROM businesses WHERE id=$1", [unlinked]))[0].state, null, "A business with no linked contact is not looked up");
  eq(await stateOf(suppressed), null, "A business whose only contact is suppressed is not looked up");
  eq((await lookup.runBusinessStateLookup({}, web({}))).examined, 0, "Nothing is looked up twice in a row");
  // `down` is due again only after the wait. The log is append-only, so an older attempt is written for a second business.
  const olderDown = await lead({ domain: site("older") });
  const attempt = (days: number) => q(`INSERT INTO audit_logs(action,entity_type,entity_id,details,created_at)
    VALUES('business_state_lookup','business',$1,$2::jsonb,NOW()-make_interval(days=>$3))`,
    [olderDown.businessId, JSON.stringify({ outcome: "temporary_failure", ruleVersion: lookup.STATE_LOOKUP_RULE_VERSION }), days]);
  await attempt(9); await attempt(5);
  eq((await lookup.runBusinessStateLookup({}, web({ [`https://${site("older")}`]: { status: 503 } }))).outcomes, { temporary_failure: 1 }, "A failed site is retried after the wait");
  eq((await lookup.runBusinessStateLookup({}, web({}))).examined, 0, "Three failures are the end of it");
  await q(`INSERT INTO system_settings(key,value) VALUES($1,'{"enabled":false}'::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [lookup.STATE_LOOKUP_SETTING_KEY]);
  const late = await lead({ zip: "98101" });
  check(!(await lookup.runBusinessStateLookup({}, web({}))).ran && await stateOf(late) === null, "The setting turns it off");
  await q("UPDATE system_settings SET value='{\"enabled\":true}'::jsonb WHERE key=$1", [lookup.STATE_LOOKUP_SETTING_KEY]);
  const filled = await lead({ state: "TX", zip: "60614" });
  eq((await find(filled)).outcome, "not_needed", "A stated state is never replaced");
  eq(await stateOf(filled), "TX", "It stays Texas");
  const live = await lead({ city: "Miami", zip: "33130" });
  eq((await prepare(live)).preparationState, "pending_validation", "A Miami ZIP is accepted as before");
  eq((await find(live)).outcome, "not_needed", "A business already in a sequence is not changed underneath it");

  eq(Number((await q("SELECT count(*)::int n FROM communication_events"))[0].n), 0, "No message was created");
  check(getBlockedCertificationNetworkAttemptCount() === 0, "No network or provider was contacted");
  console.log(`PASS: ${checks} nationwide outreach checks`);
} finally { await pool.end(); }
