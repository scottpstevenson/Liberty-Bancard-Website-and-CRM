/**
 * Who can read what in the merchant portal, the rep's My merchants list and the Submissions list, on real registered
 * routes with real sessions. All records are synthetic. Also covers the waiting count on Boarding and which setup steps
 * a merchant is asked to do.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { boardingWaitDays } from "../shared/boarding-wait";
import { merchantProgress } from "../shared/merchant-progress";
import { isAccountStopped, isSetupOver, merchantRequest } from "../client/src/components/merchant-portal/merchant-steps";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/my-merchants")).registerMyMerchantsRoutes(app);
  (await import("../server/routes/merchants")).registerMerchantsRoutes(app);
  (await import("../server/routes/documents")).registerDocumentsRoutes(app);
  (await import("../server/routes/deals")).registerDealsRoutes(app);
  (await import("../server/routes/operations-service")).registerOperationsService(app);
  (await import("../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../server/routes/boarding")).registerBoardingRoutes(app);
  (await import("../server/routes/intake-center")).registerIntakeCenterRoutes(app);
}, undefined, { backgroundProfile: "off" });

let checks = 0;
const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const ok = (value: unknown, label: string) => { assert.ok(value, label); checks++; };
const q = async (text: string, params: unknown[] = []) => (await h.pool.query(text, params)).rows;
const tag = randomUUID().slice(0, 8);
const get = (role: string, path: string) => h.request(role, "GET", path);

/** One merchant with a contact, an onboarding deal, a portal login, a request, a document and private application data. */
async function merchant(name: string, owner: string, userId: string, stage: string, extra: { contactOwner?: string } = {}) {
  const [contact] = await q(`INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class)
    VALUES('Test','Owner',$1,'3055550100',$2,$3,'production') RETURNING id`, [`${randomUUID()}@merchant.example`, `${name} ${tag}`, extra.contactOwner ?? owner]);
  const [deal] = await q(`INSERT INTO deals(contact_id,pipeline,stage,owner,mid,record_class) VALUES($1,'onboarding',$2,$3,$4,'production') RETURNING id`,
    [contact.id, stage, owner, `PRIVATEMID${contact.id}`]);
  const [application] = await q(`INSERT INTO merchant_applications(deal_id,contact_id,legal_business_name,status,bank_name,bank_account_number,owner_ssn,submitted_at)
    VALUES($1,$2,$3,'approved','PRIVATEBANK','PRIVATEACCOUNT','PRIVATESSN',now()) RETURNING id`, [deal.id, contact.id, `${name} ${tag}`]);
  const [profile] = await q(`INSERT INTO merchant_profiles(user_id,contact_id,deal_id,application_id,account_status) VALUES($1,$2,$3,$4,'pending') RETURNING id`, [userId, contact.id, deal.id, application.id]);
  const [ticket] = await q("INSERT INTO tickets(contact_id,subject,description,status,producer,issue_key,command_key) VALUES($1,$2,'Synthetic request','New Ticket','merchant_portal',$3,$3) RETURNING id",
    [contact.id, `${name} request`, `portal:${profile.id}:${contact.id}:${randomUUID()}`]);
  await q("INSERT INTO onboarding_steps(deal_id,step_name,step_order,status) VALUES($1,$2,1,'pending')", [deal.id, "Voided Check"]);
  await q("INSERT INTO onboarding_checklist_items(deal_id,item_key,status) VALUES($1,'voided_check','requested'),($1,'government_id','approved')", [deal.id]);
  await q("INSERT INTO documents(contact_id,deal_id,type,category,file_name,status) VALUES($1,$2,'kyc','KYC',$3,'pending')", [contact.id, deal.id, `PRIVATEFILE-${name}.pdf`]);
  return { contactId: Number(contact.id), dealId: Number(deal.id), profileId: Number(profile.id), ticketId: Number(ticket.id), name: `${name} ${tag}` };
}

try {
  // ── A rep's merchants ─────────────────────────────────────────────────────
  const stranger = `${h.prefix}-second-merchant`;
  for (const id of [stranger, `${stranger}-2`]) await q("INSERT INTO users(id,email,password_hash,role,auth_provider,email_verified) VALUES($1,$2,$3,'merchant','local',now())", [id, `${id}@example.test`, h.passwordHash]);
  const mine = await merchant("Harbor Cafe", ` ${h.email("agent").toUpperCase()} `, h.userId("merchant"), "Terminal Ordered");
  const theirs = await merchant("Second Street Deli", h.email("other"), stranger, "Application Submitted");
  const sharedDeal = await merchant("Borrowed Contact", h.email("agent"), `${stranger}-2`, "Contract Sent", { contactOwner: h.email("other") });

  const list = async (role: string) => (await get(role, "/api/my-merchants")).body as any;
  const rowsOf = (body: any) => (Array.isArray(body) ? body : body.merchants) as any[];
  const agent = rowsOf(await list("agent"));
  eq(agent.map((row) => row.merchantName).sort(), [sharedDeal.name, mine.name].sort(), "a rep sees the merchants they own, whatever the capitals or spaces");
  eq(rowsOf(await list("other")).map((row) => row.merchantName), [theirs.name], "the other rep sees only theirs");
  eq(rowsOf(await list("manager")), [], "a manager's own list holds only their own merchants");
  for (const role of ["merchant", "partner"]) eq((await get(role, "/api/my-merchants")).status, 403, `${role} has no rep list`);
  eq((await get("anonymous", "/api/my-merchants")).status, 401, "signed out is refused");

  const cafe = agent.find((row) => row.dealId === mine.dealId);
  eq([cafe.progress.current, cafe.progress.outcome], ["boarding", "in_progress"], "the row shows the shared step");
  ok(cafe.missing.includes("Voided check") && !cafe.missing.includes("Photo ID"), "missing lists only what has not arrived");
  eq(Object.keys(cafe).sort(), ["contactId", "dealId", "merchantName", "missing", "progress", "stage", "stageEnteredAt"], "a row holds status and nothing else");
  eq(/PRIVATE/.test(JSON.stringify(agent)), false, "no merchant ID, bank, identity or file detail reaches a rep's list");
  eq(agent.find((row) => row.dealId === sharedDeal.dealId).contactId, null, "a contact owned by someone else is not linked");
  for (const method of ["POST", "PATCH", "DELETE"]) ok((await h.request("agent", method, "/api/my-merchants", {}).catch(() => ({ status: 404 }))).status >= 400, `${method} does not exist: the list is read-only`);
  await q("UPDATE deals SET archived_at=now() WHERE id=$1", [sharedDeal.dealId]);
  eq(rowsOf(await list("agent")).length, 1, "an archived merchant leaves the list");

  // ── A merchant's own portal ───────────────────────────────────────────────
  const own = [`/api/onboarding-steps/deal/${mine.dealId}`, `/api/deals/${mine.dealId}/onboarding-checklist`, `/api/merchant-portal/onboarding-tasks?dealId=${mine.dealId}`,
    `/api/merchant-documents/contact/${mine.contactId}`, `/api/merchant-portal/tickets/${mine.ticketId}/replies`];
  const foreign = own.map((path) => path.replace(`/deal/${mine.dealId}`, `/deal/${theirs.dealId}`).replace(`/deals/${mine.dealId}`, `/deals/${theirs.dealId}`)
    .replace(`dealId=${mine.dealId}`, `dealId=${theirs.dealId}`).replace(`/contact/${mine.contactId}`, `/contact/${theirs.contactId}`).replace(`/tickets/${mine.ticketId}`, `/tickets/${theirs.ticketId}`));
  for (const path of own) eq((await get("merchant", path)).status, 200, `a merchant reads their own ${path.split("?")[0].replace(/\d+/g, "n")}`);
  for (const [i, path] of foreign.entries()) {
    assert.notEqual(path, own[i]);
    const answer = await get("merchant", path);
    ok([403, 404].includes(answer.status), `another merchant's ${path.split("?")[0].replace(/\d+/g, "n")} is refused (${answer.status})`);
    eq(JSON.stringify(answer.body).includes("Second Street"), false, "and the refusal says nothing about them");
  }
  const home = await get("merchant", "/api/merchant-portal/service-home");
  eq([home.status, home.body.progress.current], [200, "boarding"], "Home shows the merchant's own step");
  eq(/Terminal Ordered|PRIVATE/.test(JSON.stringify(home.body)), false, "internal stage names and private details stay on the server");
  for (const role of ["agent", "partner"]) eq((await get(role, "/api/merchant-portal/service-home")).status, 403, `${role} has no merchant Home`);
  const requests = (await get("merchant", "/api/merchant-portal/tickets")).body.data;
  eq(requests.map((row: any) => row.id), [mine.ticketId], "only the merchant's own requests are listed");

  // ── Submissions ───────────────────────────────────────────────────────────
  const PATH = "/api/intake-center/submissions";
  for (const role of ["agent", "merchant", "partner"]) eq((await get(role, PATH)).status, 403, `${role} cannot read submissions`);
  eq((await get("anonymous", PATH)).status, 401, "signed out cannot read submissions");
  const [application] = await q("INSERT INTO merchant_applications(legal_business_name,owner_email,status,submitted_at,owner_ssn) VALUES($1,'new@merchant.example','submitted',now(),'PRIVATESSN') RETURNING id", [`Waiting Bakery ${tag}`]);
  const [partner] = await q("INSERT INTO partners(company_name,contact_name,email,partner_type,status) VALUES($1,'Referring Person',$2,'referral','active') RETURNING id", [`Partner ${tag}`, `${tag}@partner.example`]);
  const [referral] = await q("INSERT INTO referrals(partner_id,referred_name,referred_email,referred_company) VALUES($1,'Referred Person','referred@merchant.example',$2) RETURNING id", [partner.id, `Referred ${tag}`]);
  const [merchantReferral] = await q("INSERT INTO merchant_referrals(referrer_profile_id,referred_email,referred_company,referral_code) VALUES($1,'friend@merchant.example',$2,$3) RETURNING id", [mine.profileId, `Friend ${tag}`, tag]);
  const privacy = randomUUID();
  await q(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash)
    VALUES($1,$2,$3,$3,'website_form','privacy_request','privacy_request','fixture','anonymous','1',$3)`, [privacy, randomUUID(), randomUUID().replaceAll("-", "").repeat(2)]);
  const has = (body: any, kind: string, id: unknown) => body.rows.some((row: any) => row.kind === kind && row.id === String(id));
  const all = await get("manager", PATH);
  eq(all.status, 200, `a manager reads submissions ${JSON.stringify(all.body).slice(0, 200)}`);
  ok(has(all.body, "merchants", application.id) && has(all.body, "referrals", referral.id) && has(all.body, "merchant_referrals", merchantReferral.id), "every kind is in one list");
  eq(all.body.rows.some((row: any) => row.name === mine.name), false, "a decided application is not new");
  eq(/PRIVATE|owner_ssn/.test(JSON.stringify(all.body)), false, "no identity details in the list");
  const merchants = (await get("manager", `${PATH}?type=merchants`)).body;
  ok(merchants.rows.length > 0 && merchants.rows.every((row: any) => row.kind === "merchants"), "Type keeps only that type");
  eq(merchants.counts.all, all.body.counts.all, "the other types keep their counts");
  const referrals = (await get("manager", `${PATH}?type=referrals`)).body;
  ok(has(referrals, "referrals", referral.id) && has(referrals, "merchant_referrals", merchantReferral.id), "both kinds of referral are one type");
  eq((await get("manager", `${PATH}?q=${encodeURIComponent(`waiting bakery ${tag}`)}`)).body.rows.map((row: any) => row.id), [String(application.id)], "search finds one by name");
  ok(has((await get("manager", `${PATH}?owner=unassigned&type=merchants`)).body, "merchants", application.id), "Unassigned shows what nobody owns");
  eq((await get("manager", `${PATH}?owner=${encodeURIComponent(h.email("agent"))}`)).body.rows, [], "a person with nothing waiting has an empty list");
  for (const view of ["overdue", "attention", "due_today", "response_overdue", "delivery", "recent", "tests"]) eq((await get("admin", `${PATH}?view=${view}`)).status, 200, `the ${view} view works`);
  ok(has((await get("admin", `${PATH}?view=recent&q=${encodeURIComponent(mine.name)}`)).body, "merchants", (await q("SELECT application_id id FROM merchant_profiles WHERE id=$1", [mine.profileId]))[0].id), "Everything includes decided ones");
  eq((await get("manager", `${PATH}?view=secret`)).status, 400, "an unknown view is refused");
  eq([has((await get("admin", `${PATH}?view=recent&type=forms`)).body, "forms", privacy), has((await get("manager", `${PATH}?view=recent&type=forms`)).body, "forms", privacy)], [true, false], "privacy requests are listed for administrators only");
  await q("UPDATE merchant_applications SET status='approved' WHERE id=$1", [application.id]);
  eq(has((await get("manager", `${PATH}?type=merchants`)).body, "merchants", application.id), false, "a decision takes it off the new list");

  // ── Waiting count and merchant steps ──────────────────────────────────────
  const now = Date.parse("2026-12-20T12:00:00Z"), boardingSubmittedAt = "2026-12-01T12:00:00Z";
  eq(boardingWaitDays({ boardingStatus: "submitted", boardingSubmittedAt }, now), 19, "the count runs while the processor decides");
  eq(boardingWaitDays({ boardingStatus: "approved", boardingSubmittedAt, boardingApprovedAt: "2026-12-06T12:00:00Z" }, now), 5, "it stops at approval");
  eq(boardingWaitDays({ boardingStatus: "declined", boardingSubmittedAt, boardingLog: [{ status: "submitted", timestamp: boardingSubmittedAt }, { status: "declined", timestamp: "2026-12-04T12:00:00Z" }, { status: "declined", timestamp: "2026-12-10T12:00:00Z" }] }, now), 3, "it stops at the first decline");
  eq(boardingWaitDays({ boardingStatus: "declined", boardingSubmittedAt }, now), null, "a decision with no date shows no number");
  eq(boardingWaitDays({ boardingStatus: "submitted" }, now), null, "nothing sent, nothing to count");
  eq(["Voided Check", "Statement Received", "Documents Collected", "Contract Sent"].map((name) => !!merchantRequest(name)), [true, true, true, true], "the merchant's own steps are shown");
  eq(["Underwriting Review", "Terminal Ordered", "Go-Live Scheduled", "Welcome & Kickoff", ""].map((name) => merchantRequest(name)), [null, null, null, null, null], "our steps are not asked of the merchant");
  eq(["active", "pending", "suspended", "Closed", "terminated", null].map((status) => isAccountStopped(status)), [false, false, true, true, true, false], "a suspended or closed account is never shown as live");
  eq(["submitted", "approved", "declined", "withdrawn"].map((applicationStatus) => isSetupOver(merchantProgress({ applicationStatus }))), [false, false, true, true], "a declined or withdrawn merchant is not asked for documents");
  eq(h.externalCalls(), 0, "no outside service was called");
  console.log(`PASS portal and field access: ${checks} checks`);
} finally { await h.close(); }
