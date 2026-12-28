/**
 * New-request review on real registered routes: a website form creates the lead, a manager approves or rejects it, and the
 * approved deal is then listed by GET /api/deals. Covers repair of deals left hidden, permissions, idempotency, versions,
 * company linking and the refusals (test-class deal, foreign deal, trashed or changed request).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staffAlertProblem } from "../shared/staff-alert";
import { uploadedFileCategory } from "../shared/uploaded-file-type";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/intake-center")).registerIntakeCenterRoutes(app);
  (await import("../server/routes/public")).registerPublicRoutes(app);
  (await import("../server/routes/deals")).registerDealsRoutes(app);
  (await import("../server/routes/lead-ops")).registerLeadOpsRoutes(app);
}, undefined, { backgroundProfile: "off" });
const classification = await import("../server/services/commercial-classification-authority");
const authority = await import("../server/services/inbound-request-authority");

let checks = 0;
const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const q = async (text: string, params: unknown[] = []) => (await h.pool.query(text, params)).rows;
const LANE = "/api/crm/new-requests";
let sequence = 0;

async function submit(businessName: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  sequence++;
  const response = await h.request("anonymous", "POST", "/api/public/get-started", {
    mode: "equipment_inquiry", businessName, name: "Dana Whitlock", email: `lead-${sequence}-${randomUUID().slice(0, 8)}@merchant.example`,
    phone: `30555502${String(sequence).padStart(2, "0")}`, businessType: "Restaurant", volumeBand: "25000_99999", currentlyLeasing: "no", ...extra,
  }, true, { "Idempotency-Key": randomUUID(), ...headers });
  assert.ok(response.status >= 200 && response.status < 300, `submission accepted: ${JSON.stringify(response.body)}`);
  const [row] = await q("SELECT id::text, contact_id, deal_id FROM inbound_requests WHERE id=$1", [response.body.requestReceipt]);
  assert.ok(row.contact_id && row.deal_id, "the form creates a contact and a deal");
  return { id: row.id as string, contactId: Number(row.contact_id), dealId: Number(row.deal_id) };
}
const lane = async (role = "manager", query = "") => (await h.request(role, "GET", `${LANE}?limit=100${query}`)).body;
const find = async (id: string, role = "manager", query = "") => (await lane(role, query)).data.find((row: any) => row.requestId === id);
const approve = (role: string, id: string, body: Record<string, unknown> = {}) =>
  h.request(role, "POST", `${LANE}/${id}/approve`, { ownerEmail: h.email("agent"), idempotencyKey: randomUUID(), ...body });
const reject = (role: string, id: string, reason: string, body: Record<string, unknown> = {}) =>
  h.request(role, "POST", `${LANE}/${id}/reject`, { reason, idempotencyKey: randomUUID(), ...body });
const state = async (r: { id: string; contactId: number; dealId: number }) => (await q(`SELECT c.record_class AS contact, d.record_class AS deal,
  c.assigned_to, d.owner, r.assigned_to AS request_owner, r.lifecycle_state, r.assignment_status, r.terminal_reason FROM inbound_requests r
  JOIN contacts c ON c.id=$2 JOIN deals d ON d.id=$3 WHERE r.id=$1`, [r.id, r.contactId, r.dealId]))[0];
const visible = async (role: string, dealId: number) => {
  const body = (await h.request(role, "GET", "/api/deals?limit=200")).body;
  return (body.data ?? body.deals ?? body).some((deal: any) => deal.id === dealId);
};

try {
  // ── Approve, end to end ───────────────────────────────────────────────────
  const first = await submit("Tidewater Grill", { utmSource: "facebook" });
  eq(await visible("admin", first.dealId), false, "a new website lead is not in the Pipeline yet");
  const row = await find(first.id);
  eq([row.businessName, row.contactName, row.statedVolume, row.source, row.owner, row.likelySpam, row.possibleTest, row.dealOnly],
    ["Tidewater Grill", "Dana Whitlock", "$25,000–$99,999", "Terminal inquiry form · Facebook", null, false, false, false], "the lane shows what the visitor sent");
  eq([row.contactClass, row.dealClass], ["unknown", "unknown"], "both records are still unapproved");

  eq((await approve("anonymous", first.id)).status, 401, "signed-out approval is refused");
  for (const role of ["agent", "merchant", "partner"]) eq((await approve(role, first.id)).status, 403, `${role} cannot approve`);
  for (const role of ["agent", "merchant", "partner"]) eq((await reject(role, first.id, "spam")).status, 403, `${role} cannot reject`);
  for (const role of ["merchant", "partner"]) eq((await h.request(role, "GET", LANE)).status, 403, `${role} cannot list`);
  eq((await h.request("agent", "POST", `${LANE}/preview`, { ids: [first.id] })).status, 403, "an agent cannot preview");
  const agentLane = await lane("agent");
  eq([agentLane.data, agentLane.total, agentLane.canReview], [[], 0, false], "an agent sees no unapproved contact");
  eq((await approve("manager", first.id, { ownerEmail: "nobody@example.test" })).status, 409, "an unknown owner is refused");
  eq((await approve("manager", first.id, { ownerEmail: h.email("merchant") })).status, 409, "a merchant cannot own a lead");
  eq((await approve("manager", first.id, { recordClass: "production" })).status, 400, "unexpected fields are refused");
  eq((await approve("manager", first.id, { expectedVersion: 99 })).status, 409, "a decision on a changed request is refused");
  eq((await state(first)).contact, "unknown", "refused decisions change nothing");
  eq((await q("SELECT count(*)::int n FROM commercial_classification_events WHERE event_namespace='inbound-request-review'"))[0].n, 0, "and record nothing");

  const preview = (await h.request("manager", "POST", `${LANE}/preview`, { ids: [first.id] })).body.items[0];
  eq([preview.blocked, preview.changes], [null, ["Dana Whitlock becomes an approved contact", "The deal appears in the Pipeline",
    "The chosen owner is set on the contact, deal and follow-up task"]], "the preview names every change");

  const key = randomUUID();
  const approved = await approve("manager", first.id, { idempotencyKey: key, expectedVersion: row.version });
  eq(approved.status, 200, `a manager approves: ${JSON.stringify(approved.body)}`);
  const owner = h.email("agent");
  eq(await state(first), { contact: "production", deal: "production", assigned_to: owner, owner, request_owner: owner, lifecycle_state: "accepted",
    assignment_status: "assigned", terminal_reason: null }, "contact, deal and request are approved with one owner");
  eq([await visible("admin", first.dealId), await visible("agent", first.dealId), await visible("other", first.dealId)], [true, true, false],
    "the deal is in the Pipeline for management and its owner only");
  eq(await find(first.id), undefined, "an approved request leaves the lane");
  const events = await q(`SELECT subject_type, prior_class, new_class, actor_id FROM commercial_classification_events
    WHERE event_namespace='inbound-request-review' ORDER BY id`);
  eq(events, ["contact", "deal"].map((subject_type) => ({ subject_type, prior_class: "unknown", new_class: "production", actor_id: h.userId("manager") })),
    "each approval is recorded with its reviewer");
  const audit = await q("SELECT action FROM audit_logs WHERE user_id=$1 AND (after_state->>'ref'=upper(left($2,8)) OR (entity_type='contact' AND entity_id=$3) OR (entity_type='deal' AND entity_id=$4))",
    [h.userId("manager"), first.id, first.contactId, first.dealId]);
  for (const action of ["contact_assigned", "deal_owner_assigned", "new_request_approved"]) eq(audit.map((entry) => entry.action).includes(action), true, `${action} is audited: ${JSON.stringify(audit)}`);
  const tasks = await q("SELECT t.id, t.contact_id, t.deal_id, t.assigned_to, t.canonical_assignee, t.source, t.producer, t.status FROM inbound_request_work_links l JOIN tasks t ON t.id=l.task_id WHERE l.request_id=$1", [first.id]);
  eq(tasks.length, 1, "the original follow-up task is reused, not duplicated");
  eq([tasks[0].contact_id, tasks[0].deal_id, tasks[0].assigned_to, tasks[0].canonical_assignee, tasks[0].source, tasks[0].producer],
    [first.contactId, first.dealId, owner, owner, "inbound_request", "inbound_request"], "and handed to the owner with its records");

  // ── Idempotency and later automatic evaluation ────────────────────────────
  const replay = await approve("manager", first.id, { idempotencyKey: key, expectedVersion: row.version });
  eq([replay.status, replay.body], [200, approved.body], "the same approval returns the first result");
  eq((await approve("manager", first.id, { idempotencyKey: key, ownerEmail: h.email("other") })).status, 409, "a reused key with a different owner is refused");
  eq((await approve("admin", first.id)).status, 409, "a second approval says it was already approved");
  eq((await reject("admin", first.id, "spam")).status, 409, "an approved lead cannot be rejected here");
  eq((await q("SELECT count(*)::int n FROM commercial_classification_events WHERE event_namespace='inbound-request-review'"))[0].n, 2, "replays write no extra event");
  await authority.orchestrateInboundRequest({ requestId: first.id, contactId: first.contactId, dealId: first.dealId });
  eq([(await state(first)).request_owner, (await state(first)).lifecycle_state], [owner, "accepted"], "a later replay of the form keeps the reviewer's owner");

  // A management owner is allowed, and two people deciding at once settle on one decision.
  const race = await submit("Blue Heron Salon");
  const outcomes = await Promise.all([approve("manager", race.id, { ownerEmail: h.email("manager") }), approve("admin", race.id, { ownerEmail: h.email("manager") })]);
  eq(outcomes.map((r) => r.status).sort(), [200, 409], "only one of two simultaneous approvals wins");
  eq((await state(race)).owner, h.email("manager"), "a manager can own a lead");
  await authority.orchestrateInboundRequest({ requestId: race.id, contactId: race.contactId, dealId: race.dealId });
  eq((await state(race)).assignment_status, "assigned", "and stays the owner on replay");

  // ── Repair: contact already approved, deal left hidden ────────────────────
  const hidden = await submit("Harbor Pet Clinic");
  await h.pool.query("UPDATE contacts SET record_class='production', assigned_to=$2 WHERE id=$1", [hidden.contactId, h.email("agent")]);
  const repair = await find(hidden.id);
  eq([repair.dealOnly, repair.contactClass, repair.dealClass, repair.owner], [true, "production", "unknown", h.email("agent")], "a hidden deal of an approved contact is listed");
  eq((await lane("agent")).data.map((r: any) => r.requestId), [hidden.id], "its owner sees it");
  eq((await lane("other")).data, [], "another agent does not");
  eq((await approve("manager", hidden.id)).status, 200, "the hidden deal can be repaired");
  eq([(await state(hidden)).deal, await visible("agent", hidden.dealId)], ["production", true], "and then shows in the Pipeline");

  // ── The general contact review also approves the contact's own deal ───────
  const general = await submit("Citrus Grove Market"), foreign = await submit("Mango Street Tacos");
  const older = (await q("INSERT INTO deals(contact_id,pipeline,stage) VALUES($1,'sales','New Lead') RETURNING id, record_class", [general.contactId]))[0];
  const wrong = (await q("UPDATE deals SET contact_id=$1 WHERE id=$2 RETURNING id", [general.contactId, foreign.dealId]))[0];
  const [sourceEvent] = await q("SELECT id FROM contact_source_events WHERE contact_id=$1 LIMIT 1", [general.contactId]);
  const command: any = await classification.createPreviewCommand({ idempotencyKey: randomUUID(), subjectType: "contact", subjectId: general.contactId, targetClass: "production",
    evidenceFields: { review_source: "suite" }, evidenceRefs: [{ kind: "contact_source_event", id: sourceEvent.id }], requestedBy: h.userId("manager") });
  await classification.approveCommand({ commandId: command.commandId ?? command.id, approvedBy: h.userId("admin"), versionLock: command.versionLock ?? 0 });
  const executed = await classification.executeApprovedCommand(command.commandId ?? command.id, h.userId("other"));
  eq(executed.executed, true, `the existing three-person review still runs: ${executed.reason ?? ""}`);
  eq([(await state(general)).contact, (await state(general)).deal], ["production", "production"], "and carries the contact's own request deal");
  eq((await q("SELECT id, record_class FROM deals WHERE id=ANY($1) ORDER BY id", [[older.id, wrong.id]])).map((d) => d.record_class), ["unknown", "unknown"],
    "a deal without a request, or of another person's request, is never touched");
  await assert.rejects(classification.applyClassification({ subjectType: "contact", subjectId: foreign.contactId, targetClass: "production", eventNamespace: "suite",
    eventKey: randomUUID(), evidenceFields: { review_source: "suite" }, actorId: h.userId("manager") }), /distinct authorized approver/); checks++;

  // ── Refusals: explicit test records are never promoted ────────────────────
  const testDeal = await submit("Anchor Fitness");
  await h.pool.query("UPDATE deals SET record_class='test' WHERE id=$1", [testDeal.dealId]);
  eq((await approve("admin", testDeal.id)).status, 409, "a request whose deal is marked test cannot be approved");
  eq([(await state(testDeal)).contact, (await state(testDeal)).deal], ["unknown", "test"], "neither record changes");
  eq((await h.request("admin", "POST", `${LANE}/preview`, { ids: [testDeal.id] })).body.items[0].blocked?.startsWith("This request is marked as a test"), true, "the preview explains it");
  const testContact = await submit("Palmetto Tire");
  await h.pool.query("UPDATE contacts SET record_class='test' WHERE id=$1", [testContact.contactId]);
  eq([await find(testContact.id), (await approve("admin", testContact.id)).status, (await state(testContact)).deal], [undefined, 409, "unknown"], "a test contact is not listed or approved");
  await assert.rejects(h.db.transaction((tx: any) => classification.classifyReviewedRequestRecord({ requestId: foreign.id, subjectType: "contact", subjectId: testDeal.contactId,
    actorId: h.userId("admin"), commandId: randomUUID(), transaction: tx })), /REVIEWED_REQUEST_RECORD_NOT_LINKED/); checks++;
  await assert.rejects(h.db.transaction((tx: any) => classification.classifyReviewedRequestRecord({ requestId: testDeal.id, subjectType: "deal", subjectId: testDeal.dealId,
    actorId: h.userId("admin"), commandId: randomUUID(), transaction: tx })), /REVIEWED_REQUEST_CLASS_ALREADY_DECIDED/); checks++;

  // ── Reject keeps everything, and a mistake can be undone ──────────────────
  const spam = await submit("xKqjWvbTzPlm");
  const flagged = await find(spam.id);
  eq([flagged.likelySpam, flagged.spamReasons], [true, ["Business name looks random"]], "a random name is flagged but still accepted");
  eq((await lane()).data.at(-1).requestId, spam.id, "probable spam never leads the list");
  eq((await reject("manager", spam.id, "nonsense")).status, 400, "an unknown reason is refused");
  const rejectKey = randomUUID();
  const rejected = await reject("manager", spam.id, "spam", { idempotencyKey: rejectKey });
  eq([rejected.status, (await reject("manager", spam.id, "spam", { idempotencyKey: rejectKey })).body], [200, rejected.body], "rejecting is idempotent");
  const followUp = await import("../server/services/website-email-lane-store");
  eq((await followUp.loadRequestFacts((await import("../server/db")).db, spam.id))?.cancelled, true, "a rejected request is recorded as closed for follow-up");
  eq((await followUp.listPendingWarmEffects(100, 0)).some((effect: any) => effect.requestId === spam.id), false, "and never waits for website follow-up");
  eq((await followUp.admitWebsiteWarmEffect({ effectId: randomUUID(), effectKey: "warm_requested_followup", requestId: spam.id } as any)).state, "held", "nor starts it");
  const after = await state(spam);
  eq([after.contact, after.deal, after.lifecycle_state, after.terminal_reason], ["unknown", "unknown", "cancelled", "REVIEW_REJECTED_SPAM"], "nothing is deleted or reclassified");
  eq((await q("SELECT t.status, t.authority_state FROM inbound_request_work_links l JOIN tasks t ON t.id=l.task_id WHERE l.request_id=$1", [spam.id]))[0],
    { status: "cancelled", authority_state: "cancelled" }, "its follow-up task is closed");
  eq([await find(spam.id), (await find(spam.id, "manager", "&view=rejected")).rejectedReason], [undefined, "spam"], "it moves to the rejected list");
  eq((await approve("manager", spam.id)).status, 200, "a rejected lead can be approved after all");
  eq([(await state(spam)).deal, (await state(spam)).lifecycle_state,
    (await q("SELECT t.status FROM inbound_request_work_links l JOIN tasks t ON t.id=l.task_id WHERE l.request_id=$1", [spam.id]))[0].status], ["production", "accepted", "pending"], "with its follow-up task open again");

  const staff = await submit("Juniper Bistro");
  eq((await reject("admin", staff.id, "test")).status, 200, "a staff test can be marked as one");
  eq([(await state(staff)).contact, (await state(staff)).deal], ["test", "test"], "its records become test records");
  eq((await approve("admin", staff.id)).status, 409, "and cannot then be approved");

  // ── Company suggestion, linking and creation in the same step ─────────────
  const company = (await q("INSERT INTO companies(legal_name,record_class) VALUES('Seaside Deli LLC','production') RETURNING id"))[0];
  const match = await submit("Seaside Deli");
  eq((await h.request("manager", "POST", `${LANE}/preview`, { ids: [match.id] })).body.items[0].companies,
    [{ id: company.id, name: "Seaside Deli LLC", match: "name", approved: true }], "an existing company with the same name is suggested");
  eq((await approve("manager", match.id, { company: { mode: "existing", companyId: company.id } })).status, 200, "and linked on approval");
  eq([(await q("SELECT company_id FROM deals WHERE id=$1", [match.dealId]))[0].company_id,
    (await q("SELECT count(*)::int n FROM contact_companies WHERE contact_id=$1 AND company_id=$2", [match.contactId, company.id]))[0].n], [company.id, 1], "to both the contact and the deal");
  const fresh = await submit("Lantern Cafe");
  const createdBody = (await approve("manager", fresh.id, { company: { mode: "create", legalName: "Lantern Cafe LLC" } })).body;
  eq((await q("SELECT legal_name, record_class, created_by_user_id FROM companies WHERE id=$1", [createdBody.companyId]))[0],
    { legal_name: "Lantern Cafe LLC", record_class: "production", created_by_user_id: h.userId("manager") }, "a new company can be created and approved");
  eq(await visible("agent", fresh.dealId), true, "and the deal is listed");
  const testCompany = (await q("INSERT INTO companies(legal_name,record_class) VALUES('Fixture Co','test') RETURNING id"))[0];
  const refused = await submit("Corner Bakery");
  eq((await approve("manager", refused.id, { company: { mode: "existing", companyId: testCompany.id } })).status, 409, "a test company cannot be linked");
  eq([(await state(refused)).contact, (await q("SELECT count(*)::int n FROM contact_companies WHERE contact_id=$1", [refused.contactId]))[0].n], ["unknown", 0], "and the whole approval is rolled back");
  // A statement upload links an unapproved company to the deal; approving the request must not leave the deal hidden behind it.
  const chained = (await q("INSERT INTO companies(legal_name) VALUES('Corner Bakery') RETURNING id"))[0];
  await h.pool.query("UPDATE deals SET company_id=$2 WHERE id=$1", [refused.dealId, chained.id]);
  eq((await approve("manager", refused.id)).status, 200, "a deal with an unapproved company is approved together with it");
  eq([(await state(refused)).deal, (await q("SELECT record_class FROM companies WHERE id=$1", [chained.id]))[0].record_class], ["production", "production"], "company and deal");

  // ── Form signals only ever flag ───────────────────────────────────────────
  const fast = await submit("Quick Lube Express", {}, { "X-Liberty-Form": "t=1;h=1" });
  await new Promise((resolve) => setTimeout(resolve, 300));
  eq((await find(fast.id)).spamReasons, ["Filled a field people cannot see", "Form was completed in under 3 seconds"], "script signals are shown to the reviewer");
  const odd = await submit("Shoreline Dental", {}, { "X-Liberty-Form": "<script>" });
  eq((await find(odd.id)).likelySpam, false, "a malformed signal is ignored");

  // ── Submissions list: identity columns, possible staff tests, late staff alerts ──
  const submissions = async (query = "recordView=operational") => (await h.request("manager", "GET", `/api/lead-ops/inbound-requests?limit=200&${query}`)).body;
  const maybeTest = await submit("Harbor Test Kitchen");
  const later = await submit("Magnolia Florist");
  const everyday = await submissions();
  const shown = everyday.find((r: any) => r.requestReceipt === later.id);
  eq([shown.contactName, shown.businessName, /^\+?1?30555502/.test(shown.phone.replace(/\D/g, "")), shown.email.endsWith("@merchant.example"), shown.statedVolume, shown.source, shown.possibleTest],
    ["Dana Whitlock", "Magnolia Florist", true, true, "$25,000–$99,999", "Terminal inquiry form", false], "each submission carries the submitted identity");
  eq([everyday.at(-1).requestReceipt, everyday.at(-1).possibleTest, everyday.at(-1).staffTest], [maybeTest.id, true, false], "a request that reads like a staff test never leads the list");
  eq((await submissions("recordView=possible_tests")).map((r: any) => r.requestReceipt), [maybeTest.id], "and is listed for a decision");
  const testKey = randomUUID();
  const mark = (role: string, id: string, idempotencyKey = randomUUID()) => h.request(role, "POST", `${LANE}/${id}/staff-test`, { idempotencyKey });
  eq([(await mark("agent", maybeTest.id)).status, (await mark("anonymous", maybeTest.id)).status], [403, 401], "only a manager or administrator can confirm a test");
  eq((await mark("manager", maybeTest.id, testKey)).body, { requestId: maybeTest.id, closed: true }, "confirming a waiting lead as a test closes it");
  eq((await mark("manager", maybeTest.id, testKey)).body, { requestId: maybeTest.id, closed: true }, "once");
  eq([(await state(maybeTest)).contact, (await state(maybeTest)).terminal_reason], ["test", "REVIEW_REJECTED_TEST"], "through the same decision as the lane");
  eq([(await submissions("recordView=possible_tests")).length, (await submissions("recordView=staff_tests")).some((r: any) => r.requestReceipt === maybeTest.id)], [0, true], "and moves it to Staff tests");
  const realKitchen = await submit("Bayside Test Kitchen");
  eq((await approve("manager", realKitchen.id)).status, 200, "a real business with the word in its name can be approved");
  eq((await submissions("recordView=possible_tests")).length, 0, "and is not suggested as a test again");
  const support = (await h.request("anonymous", "POST", "/api/public/support", { name: "Pat Reyes", email: "pat@merchant.example", subject: "Terminal offline", message: "The terminal shows an error since this morning.", businessName: "QA Marina" }, true, { "Idempotency-Key": randomUUID() })).body;
  if (support?.requestReceipt) {
    eq((await mark("manager", support.requestReceipt)).body, { requestId: support.requestReceipt, closed: false }, "any other request only leaves the everyday lists");
    eq((await q("SELECT lifecycle_state<>'cancelled' AS kept FROM inbound_requests WHERE id=$1", [support.requestReceipt]))[0].kept, true, "and keeps its state");
  }
  await h.pool.query(`INSERT INTO team_intake_alerts(event_key,event_kind,source_kind,source_id,payload,created_at)
    VALUES($1,'website_submission','inbound',$2,'{}',now()-interval '10 minutes')`, [`inbound:${later.id}`, later.id]);
  eq((await submissions()).find((r: any) => r.requestReceipt === later.id).teamAlert.problem, "waiting", "a staff alert that has not gone out in time is flagged");
  const triage = (await h.request("manager", "GET", "/api/intake-center/triage/forms?view=delivery")).body;
  eq(triage.some((r: any) => r.id === later.id), true, "and listed under delivery issues");
  const t0 = new Date("2026-12-01T12:00:00Z"), at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);
  eq([staffAlertProblem({ state: "sent", createdAt: t0, dispatchedAt: at(20) }), staffAlertProblem({ state: "sent", createdAt: t0, dispatchedAt: at(300) }),
    staffAlertProblem({ state: "uncertain", createdAt: t0, dispatchedAt: at(5) }), staffAlertProblem({ state: "pending", createdAt: t0, dispatchedAt: null }, at(30).getTime())],
    [null, "late", "not_confirmed", null], "on time, late, unconfirmed and still within target");

  // ── Uploaded files are filed by what they say they are ────────────────────
  eq(["Voided check.pdf", "BankStatement_Oct.pdf", "drivers-license.jpg", "Square-statement-2026-10.pdf", "merchant_statement.pdf", "merchant application.pdf", "IMG_2041.jpg", "statement.pdf", null]
    .map(uploadedFileCategory), ["Voided Check", "Bank Statement", "Photo ID", "Processing Statement", "Processing Statement", "Application", "Needs type", "Needs type", "Needs type"],
    "a file name decides the type only when it settles it");

  // ── Older Meta leads: the volume they gave, and an owner ──────────────────
  const metaLead = async (name: string, volume: string | null) => {
    const lead = await submit(name, {
      mode: "general_inquiry", businessType: undefined, volumeBand: undefined, currentlyLeasing: undefined, intent: "processing",
      utmSource: "meta", landingPage: "meta:instant-form/29673961418924563",
      note: ["Meta Instant Form • PROCESSING", "Business: Retail store", "Payments: In person", "Request: Compare processing costs",
        ...(volume ? [`Monthly card volume: ${volume}`] : []), "Meta lead 200001 / form 29673961418924563"].join("\n"),
    });
    await q("UPDATE inbound_requests SET caller_scope='provider:liberty-meta' WHERE id=$1", [lead.id]);
    return lead;
  };
  const unownedMeta = await metaLead("Harbor Tile", "$10,000 to under $25,000"), noVolume = await metaLead("Bayside Vet", null), invented = await metaLead("Palm Cycles", "$9 trillion");
  const taken = await metaLead("Gulf Print", "Under $10,000"), dealTaken = await metaLead("Cedar Cafe", "Under $10,000"), closed = await metaLead("Marsh Audio", "Under $10,000");
  const website = await submit("Plain Website Lead");
  await q("UPDATE contacts SET assigned_to=$2 WHERE id=$1", [taken.contactId, h.email("agent")]);
  await q("UPDATE deals SET owner=$2 WHERE id=$1", [dealTaken.dealId, h.email("agent")]);
  await q("UPDATE deals SET closed_at=now() WHERE id=$1", [closed.dealId]);
  eq([(await find(unownedMeta.id)).statedVolume, (await find(noVolume.id)).statedVolume, (await find(invented.id)).statedVolume],
    ["$10,000 to under $25,000", null, null], "a Meta lead shows the volume it gave, and only an answer the form offers");
  const { assignUnownedMetaLeadsOnce } = await import("../server/services/meta-lead-reconciliation");
  const owners = async (lead: { id: string; contactId: number; dealId: number }) => { const now = await state(lead); return [now.assigned_to, now.owner]; };
  eq(await assignUnownedMetaLeadsOnce(), { waiting: "owner_unavailable" }, "without Scott's active account nothing is assigned or recorded");
  const scott = "scott@libertybancard.com";
  await q("INSERT INTO users(id,email,role,account_state) VALUES('meta-owner',$1,'admin','active')", [scott]);
  eq(await assignUnownedMetaLeadsOnce(), { assigned: 3 }, "the three unowned Meta leads get an owner");
  eq([await owners(unownedMeta), await owners(noVolume), await owners(invented)], [[scott, scott], [scott, scott], [scott, scott]], "on the contact and the deal");
  eq([await owners(taken), await owners(dealTaken), await owners(closed), await owners(website)],
    [[h.email("agent"), null], [null, h.email("agent")], [null, null], [null, null]], "somebody else's lead, a closed deal and other website leads are left alone");
  eq([(await state(unownedMeta)).contact, (await state(unownedMeta)).deal, (await find(unownedMeta.id)).owner], ["unknown", "unknown", scott], "nothing is approved; the lead still waits for review");
  await q("UPDATE contacts SET record_class='production' WHERE id=$1", [noVolume.contactId]);
  const listed = async (id: string) => { const found = (await h.request("manager", "GET", `/api/intake-center/submissions?type=forms&view=new&q=${id.replaceAll("-", "")}`)).body.rows[0];
    return [found.about, found.stated_volume, found.owner, found.deal_waiting]; };
  eq(await listed(unownedMeta.id), ["Website inquiry form · Meta ads", "$10,000 to under $25,000", scott, false], "Submissions shows the same volume and owner");
  eq(await listed(noVolume.id), ["Website inquiry form · Meta ads", null, scott, true], "and says when only the deal still waits");
  eq(await listed(website.id), ["Terminal inquiry form", "$25,000–$99,999", null, false], "a website lead nobody owns stays unassigned");
  await q("UPDATE contacts SET record_class='unknown' WHERE id=$1", [noVolume.contactId]);
  eq((await q("SELECT count(*)::int n FROM audit_logs WHERE action='meta_lead_owner_assigned'"))[0].n, 3, "each change is recorded");
  await q("UPDATE contacts SET assigned_to=NULL WHERE id=$1", [unownedMeta.contactId]);
  eq([await assignUnownedMetaLeadsOnce(), (await state(unownedMeta)).assigned_to], [{ done: true }, null], "it runs once, so an owner cleared later stays cleared");

  // Everything keeps accepted Meta leads above older overdue requests.
  const olderRequest = await submit("Submission Order Bakery");
  await q("UPDATE inbound_requests SET sla_due_at=now()-interval '1 day' WHERE id=$1", [olderRequest.id]);
  const newer = await metaLead("Submission Order Market", "Under $10,000");
  eq((await approve("manager", newer.id, { ownerEmail: h.email("manager") })).status, 200, "accept a recent Meta submission");
  const ordered = async (suffix: string) => (await h.request("manager", "GET",
    "/api/intake-center/submissions?q=Submission%20Order" + suffix)).body.rows.map((r: any) => r.id);
  eq(await ordered(""), [newer.id, olderRequest.id], "default is newest first across accepted and pending submissions");
  eq(await ordered("&view=new"), [olderRequest.id], "explicit review queue excludes accepted leads");
  eq(await ordered("&view=overdue"), [olderRequest.id], "older request is overdue");

  // ── Original request card ─────────────────────────────────────────────────
  const original = (role: string, query: string) => h.request(role, "GET", `/api/crm/original-request?${query}`);
  for (const query of [`contactId=${match.contactId}`, `dealId=${match.dealId}`, `companyId=${company.id}`]) {
    const body = (await original("agent", query)).body;
    eq([body.data.length, body.data[0]?.requestId, body.canOpen], [1, match.id, false], `the owner reads the original request by ${query.split("=")[0]}`);
    eq((await original("other", query)).body.data, [], "another agent reads nothing");
  }
  const card = (await original("manager", `contactId=${match.contactId}`)).body;
  eq([card.canOpen, card.data[0].source, card.data[0].answers.some((a: any) => a.value === "Seaside Deli")], [true, "Terminal inquiry form", true], "with the submitted answers");
  eq((await original("manager", "contactId=1&dealId=2")).status, 400, "one record at a time");
  eq((await original("merchant", `contactId=${match.contactId}`)).status, 403, "merchants are refused");
  eq(h.externalCalls(), 0, "nothing was sent to a provider");
  console.log(`New request review: ${checks} checks passed`);
} finally { await h.close(); }
