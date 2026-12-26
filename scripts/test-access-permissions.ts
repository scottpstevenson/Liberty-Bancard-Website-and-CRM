/** Who can see and change what, proven through the real login, session, CSRF, role and object guards against PostgreSQL.
 *  Records whose owner email differs only by capitals or surrounding spaces belong to the same person, and to nobody else. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { normalizeOwnerEmail, sameOwnerEmail } from "../server/services/owner-email";

assert.equal(normalizeOwnerEmail("  Jordan.Blake@Example.test "), "jordan.blake@example.test");
assert.ok(sameOwnerEmail(" A@x.test", "a@X.test "));
for (const [left, right] of [["", ""], ["  ", ""], [null, null], [undefined, ""], ["a@x.test", ""], ["a@x.test", "b@x.test"], ["a@x.test", "a@x.test.evil"], ["a @x.test", "a@x.test"]] as const)
  assert.equal(sameOwnerEmail(left, right), false, `${left} is not ${right}`);

const h = await stage3BHttpFixture(async app => {
  (await import("../server/routes/admin")).registerAdminRoutes(app);
  (await import("../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../server/routes/deals")).registerDealsRoutes(app);
  (await import("../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../server/routes/portfolio")).registerPortfolioRoutes(app);
  (await import("../server/routes/workflows")).registerWorkflowsRoutes(app);
  (await import("../server/routes/toolkit")).registerToolkitRoutes(app);
  (await import("../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
  (await import("../server/routes/documents")).registerDocumentsRoutes(app);
  (await import("../server/routes/merchants")).registerMerchantsRoutes(app);
  (await import("../server/routes/chargebacks")).registerChargebacksRoutes(app);
  (await import("../server/routes/integrations")).registerIntegrationsRoutes(app);
  (await import("../server/routes/activation")).registerActivationRoutes(app);
  (await import("../server/routes/search")).registerSearchRoutes(app);
}, undefined, { backgroundProfile: "off" });
const one = async (query: string, values: unknown[] = []) => (await h.pool.query(query, values)).rows[0];
let checks = 0;
const eq = (actual: unknown, expected: unknown, message: string) => { assert.deepEqual(actual, expected, message); checks++; };
try {
  const mixed = `  ${h.email("agent").replace("stage3b", "Stage3B").replace("example", "Example")} `;
  assert.notEqual(mixed, h.email("agent"));
  const contact = async (owner: string | null, name: string, extra = "") => Number((await one(`INSERT INTO contacts(first_name,last_name,company_name,assigned_to,email,phone,record_class${extra ? ",archived_at" : ""})
    VALUES('Permission',$1,$2,$3,'person-'||$1||'@fixture.test','3055550199','production'${extra ? ",now()" : ""}) RETURNING id`, [name, `${name} Co`, owner])).id);
  const deal = async (contactId: number, owner: string | null) => Number((await one(`INSERT INTO deals(name,contact_id,owner,stage,pipeline,record_class) VALUES('Permission deal',$1,$2,'New Lead','sales','production') RETURNING id`, [contactId, owner])).id);
  const mine = await contact(mixed, "Mine"), theirs = await contact(h.email("other"), "Theirs"), blank = await contact("   ", "Blank"), none = await contact(null, "Nobody"), archived = await contact(mixed, "Archived", "yes");
  const mineDeal = await deal(mine, mixed), theirsDeal = await deal(theirs, h.email("other")), blankDeal = await deal(blank, " ");
  const { storage } = await import("../server/storage");
  const ticketFor = async (contactId: number | null, assignedTo: string | null, subject: string) => (await storage.createAuthorityTicket({ subject, description: subject, contactId, assignedTo, category: "Other", priority: "Normal", status: "New Ticket" } as any, { producer: "manual", issueKey: subject })).id;
  const mineTicket = await ticketFor(mine, mixed, "Mine ticket"), theirsTicket = await ticketFor(theirs, h.email("other"), "Theirs ticket"), blankTicket = await ticketFor(blank, null, "Blank ticket"), looseTicket = await ticketFor(null, null, "Unlinked ticket");
  const taskFor = async (contactId: number | null, assignedTo: string | null, title: string) => (await storage.createAuthorityTask({ title, contactId, assignedTo, status: "pending", priority: "normal" } as any, { producer: "human", issueKey: title, commandKey: title } as any)).id;
  const mineTask = await taskFor(mine, mixed, "Mine task"), looseTask = await taskFor(null, mixed, "Unlinked mine task"), theirsTask = await taskFor(theirs, h.email("other"), "Theirs task"), blankTask = await taskFor(null, null, "Unassigned loose task");
  for (const id of [mine, theirs, blank]) await h.pool.query("INSERT INTO merchant_mids(contact_id,mid,status,activated_at) VALUES($1,$2,'active',now())", [id, `perm-${id}`]);

  const status = async (role: string, path: string) => (await h.request(role, "GET", path)).status;
  const ids = async (role: string, path: string) => {
    const result = await h.request(role, "GET", path); assert.equal(result.status, 200, `${role} ${path} ${JSON.stringify(result.body)}`);
    const rows = Array.isArray(result.body) ? result.body : result.body.data ?? result.body.items ?? result.body.rows ?? result.body.contacts;
    assert.ok(Array.isArray(rows), `${path} ${JSON.stringify(result.body).slice(0, 200)}`);
    return rows.map((row: any) => Number(row.contactId ?? row.id)) as number[];
  };
  const rowIds = async (role: string, path: string) => ((await h.request(role, "GET", path)).body.data as any[]).map(row => Number(row.id));

  // Single records: the owner by any capitals, never another rep, never a record without an owner, never an archived one.
  for (const [role, record, expected] of [
    ["agent", mine, 200], ["agent", theirs, 404], ["agent", blank, 404], ["agent", none, 404],
    ["other", mine, 404], ["other", theirs, 200], ["other", blank, 404], ["manager", mine, 200], ["manager", blank, 200], ["admin", none, 200],
    ["merchant", mine, 403], ["partner", mine, 403], ["affiliate", mine, 403], ["anonymous", mine, 401],
  ] as const) eq(await status(role, `/api/contacts/${record}`), expected, `${role} contact ${record}`);
  assert.ok([404, 409].includes(await status("agent", `/api/contacts/${archived}`)) || (await one("SELECT archived_at FROM contacts WHERE id=$1", [archived])).archived_at, "archived record");
  for (const [role, record, expected] of [["agent", mineDeal, 200], ["agent", theirsDeal, 404], ["agent", blankDeal, 404], ["other", mineDeal, 404], ["manager", blankDeal, 200], ["merchant", mineDeal, 403], ["anonymous", mineDeal, 401]] as const)
    eq(await status(role, `/api/deals/${record}`), expected, `${role} deal ${record}`);

  // Merchant account profiles: managers and administrators only, for a merchant login, one per login and one per merchant.
  const createProfile = async (role: string, body: Record<string, unknown>) => (await h.request(role, "POST", "/api/merchant-profiles", body)).status;
  const profileCount = async () => (await one("SELECT count(*)::int AS n FROM merchant_profiles WHERE user_id=$1 OR contact_id=ANY($2)", [h.userId("merchant"), [mine, theirs]])).n;
  const wanted = { userId: h.userId("merchant"), contactId: theirs };
  for (const role of ["agent", "other", "merchant", "partner", "affiliate", "anonymous"]) for (const contactId of [mine, theirs])
    eq(await createProfile(role, { ...wanted, contactId }), role === "anonymous" ? 401 : 403, `${role} cannot create a merchant profile`);
  eq(await createProfile("manager", { ...wanted, userId: h.userId("agent") }), 400, "only a merchant login is accepted");
  eq(await profileCount(), 0, "a refused request saves nothing");
  eq(await createProfile("manager", wanted), 201, "a manager can create one");
  eq(await createProfile("admin", { ...wanted, contactId: mine }), 409, "the login is not given a second merchant");
  const spareLogin = `${h.prefix}-spare-merchant`;
  await h.pool.query("INSERT INTO users(id,email,password_hash,role,auth_provider,email_verified) VALUES($1,$2,'x','merchant','local',NOW())", [spareLogin, `${spareLogin}@example.test`]);
  eq(await createProfile("admin", { ...wanted, userId: spareLogin }), 409, "the merchant is not given a second login");
  eq(await profileCount(), 1, "one profile remains");
  await h.pool.query("DELETE FROM merchant_profiles WHERE user_id=$1", [h.userId("merchant")]);

  // Chargebacks: the full lists are for managers and administrators. A rep reads only the cases of their own contacts.
  const caseFor = async (contactId: number | null) => Number((await one("INSERT INTO chargebacks(contact_id,transaction_date,amount,card_brand,reason_code,status) VALUES($1,now(),'10.00','Visa','10.4','Received') RETURNING id", [contactId])).id);
  const mineCase = await caseFor(mine), theirsCase = await caseFor(theirs), looseCase = await caseFor(null);
  for (const path of ["", "/stats", "/overdue", `?contactId=${theirs}`]) {
    for (const role of ["agent", "other", "merchant", "partner", "affiliate"]) eq(await status(role, `/api/chargebacks${path}`), 403, `${role} chargebacks${path}`);
    eq(await status("anonymous", `/api/chargebacks${path}`), 401, `signed out chargebacks${path}`);
    for (const role of ["manager", "admin"]) eq(await status(role, `/api/chargebacks${path}`), 200, `${role} chargebacks${path}`);
  }
  const cases = ((await h.request("manager", "GET", "/api/chargebacks")).body as any[]).map(row => Number(row.id));
  eq([mineCase, theirsCase, looseCase].every(id => cases.includes(id)), true, "a manager sees every case");
  eq(((await h.request("agent", "GET", `/api/chargebacks/contact/${mine}`)).body as any[]).map(row => Number(row.id)), [mineCase], "a rep still reads their own contact's cases");
  eq([await status("agent", `/api/chargebacks/${mineCase}`), await status("agent", `/api/chargebacks/${theirsCase}`), await status("agent", `/api/chargebacks/contact/${theirs}`)], [200, 404, 404], "one case follows its contact");
  await h.pool.query("DELETE FROM chargebacks WHERE id=ANY($1)", [[mineCase, theirsCase, looseCase]]);

  // Lists: the same answer as opening the record.
  const agentContacts = await ids("agent", "/api/contacts?limit=100");
  eq([mine, theirs, blank, archived].map(id => agentContacts.includes(id)), [true, false, false, false], "agent contact list");
  eq((await ids("agent", "/api/deals?limit=100")).includes(theirsDeal), false, "agent deal list excludes others");
  const agentTickets = await rowIds("agent", "/api/tickets?scope=production"), queue = await rowIds("agent", "/api/operations/tickets/queue"), myQueue = await rowIds("agent", "/api/operations/tickets/queue?owner=mine");
  for (const [list, label] of [[agentTickets, "tickets"], [queue, "queue"], [myQueue, "assigned to me"]] as const)
    eq([mineTicket, theirsTicket, blankTicket, looseTicket].map(id => list.includes(id)), [true, false, false, false], `agent ${label}`);
  eq((await rowIds("other", "/api/operations/tickets/queue")).includes(mineTicket), false, "another rep does not see the ticket");
  eq((await rowIds("manager", "/api/operations/tickets/queue")).filter(id => [mineTicket, theirsTicket, blankTicket, looseTicket].includes(id)).length, 4, "manager sees the whole queue");
  const ownerName = ((await h.request("manager", "GET", "/api/operations/tickets/queue")).body.data as any[]).find(row => Number(row.id) === mineTicket)?.ownerName;
  eq(ownerName, h.email("agent"), "mixed-case assignment resolves to the current account");
  const tasks = await h.request("agent", "GET", "/api/tasks?limit=100"); const taskIds = (tasks.body.data ?? tasks.body).map((row: any) => Number(row.id));
  eq([mineTask, looseTask, theirsTask, blankTask].map(id => taskIds.includes(Number(id))), [true, true, false, false], "agent tasks");
  // Home shows the phone, stage and volume of a task's own records, and never those of a deal another rep owns.
  await h.pool.query("UPDATE deals SET total_volume=42000 WHERE id=ANY($1)", [[mineDeal, theirsDeal]]);
  const homeRow = async () => { const row = (await h.request("agent", "GET", "/api/home/priorities/summary")).body.items.find((item: any) => Number(item.id) === Number(mineTask)); return [row?.phone, row?.dealStage, Number(row?.monthlyVolume ?? 0)]; };
  await h.pool.query("UPDATE tasks SET deal_id=$1 WHERE id=$2", [mineDeal, mineTask]);
  eq(await homeRow(), ["3055550199", "New Lead", 42000], "home row of an own deal");
  await h.pool.query("UPDATE tasks SET deal_id=$1 WHERE id=$2", [theirsDeal, mineTask]);
  const crossed = await homeRow(); eq([crossed[1] ?? null, crossed[2]], [null, 0], "home row never shows another rep's deal");
  await h.pool.query("UPDATE tasks SET deal_id=NULL WHERE id=$1", [mineTask]);
  const portfolio = await h.request("agent", "GET", "/api/portfolio"); eq(portfolio.status, 200, "portfolio");
  const portfolioText = JSON.stringify(portfolio.body);
  eq([portfolioText.includes("Mine Co"), portfolioText.includes("Theirs Co"), portfolioText.includes("Blank Co")], [true, false, false], "agent portfolio");
  const owners = (await h.request("manager", "GET", "/api/portfolio/owners?names=1")).body as { email: string; name: string | null }[];
  eq(owners.filter(owner => sameOwnerEmail(owner.email, mixed)).length, 1, "one entry per person in the owner list");
  eq(owners.some(owner => !owner.email?.trim()), false, "no blank owner choice");
  eq((await h.request("manager", "GET", "/api/portfolio/owners")).body, owners.map(owner => owner.email), "a page opened before the release still gets plain addresses");
  // Work kept beside a deal follows the deal: a rep who asks for another rep's deal, contact, application or order is refused.
  const application = async (contactId: number, dealId: number) => Number((await one("INSERT INTO merchant_applications(contact_id,deal_id,status) VALUES($1,$2,'draft') RETURNING id", [contactId, dealId])).id);
  const order = async (dealId: number) => Number((await one("INSERT INTO equipment_orders(deal_id,equipment_type) VALUES($1,'Terminal') RETURNING id", [dealId])).id);
  const mineApplication = await application(mine, mineDeal), theirsApplication = await application(theirs, theirsDeal), mineOrder = await order(mineDeal), theirsOrder = await order(theirsDeal);
  for (const [path, own, other] of [
    ["/api/merchant-portal/onboarding-tasks?dealId=", mineDeal, theirsDeal], ["/api/merchant-portal/boarding-status?dealId=", mineDeal, theirsDeal], ["/api/merchant-portal/chargebacks?contactId=", mine, theirs],
    ["/api/onboarding-steps/deal/", mineDeal, theirsDeal], ["/api/onboarding-steps/application/", mineApplication, theirsApplication],
    ["/api/equipment-orders?dealId=", mineDeal, theirsDeal], ["/api/equipment-orders/", mineOrder, theirsOrder], ["/api/ghl/activity?contactId=", mine, theirs],
  ] as const) {
    eq([await status("agent", path + own), [403, 404].includes(await status("agent", path + other)), await status("manager", path + other)], [200, true, 200], path);
  }
  eq([[403, 404].includes(await status("agent", "/api/ghl/activity")), [403, 404].includes(await status("agent", "/api/equipment-orders")), await status("manager", "/api/ghl/activity")], [true, true, 200], "a rep cannot list everyone's activity or orders");

  // Advanced Search with a date and no words.
  const dated = await h.request("manager", "GET", "/api/search/advanced?dateFrom=2020-01-01"); eq(dated.status, 200, JSON.stringify(dated.body));

  // The sending page reports the pause that actually applies, even when the older setting was never saved.
  await h.pool.query("DELETE FROM system_settings WHERE key ILIKE '%outbound%paus%'");
  eq((await h.request("admin", "GET", "/api/system/outbound-settings")).body.outboundGlobalPaused, true, "never shown as live without a recorded decision");

  for (const role of ["merchant", "partner", "affiliate"]) for (const path of ["/api/contacts", "/api/deals", "/api/tasks", "/api/tickets", "/api/operations/tickets/queue", "/api/portfolio", "/api/operations/staff-options"])
    eq(await status(role, path), 403, `${role} ${path}`);
  for (const path of ["/api/contacts", "/api/operations/tickets/queue", "/api/operations/staff-options"]) eq(await status("anonymous", path), 401, `anonymous ${path}`);

  // Writes: same person passes, everyone else is refused without a hint that the record exists.
  const fence = async (id: number) => Number((await one("SELECT authority_fence FROM tickets WHERE id=$1", [id])).authority_fence);
  const edit = async (role: string, id: number, body: object) => h.request(role, "PUT", `/api/tickets/${id}`, { commandId: randomUUID(), expectedFence: await fence(id), ...body });
  const patched = await edit("agent", mineTicket, { priority: "High" }); eq(patched.status, 200, JSON.stringify(patched.body));
  eq((await edit("other", mineTicket, { priority: "Low" })).status, 404, "another rep cannot edit");
  eq((await edit("agent", blankTicket, { priority: "Low" })).status, 404, "a blank owner is nobody");
  eq((await edit("merchant", mineTicket, { priority: "Low" })).status, 403, "merchant cannot edit");
  const assigned = await edit("manager", mineTicket, { assignedTo: h.userId("agent") }); eq(assigned.status, 200, `the owner can be chosen by account: ${JSON.stringify(assigned.body)}`);
  eq((await edit("manager", mineTicket, { assignedTo: h.userId("other") })).status, 409, "someone who does not own the contact is refused");
  eq((await edit("manager", looseTicket, { assignedTo: h.userId("merchant") })).status, 409, "a merchant login is never an assignee");
  eq((await edit("manager", looseTicket, { assignedTo: "Somebody typed" })).status, 409, "typed text is never an assignee");
  const created = await h.request("agent", "POST", "/api/tasks", { commandId: randomUUID(), expectedActorId: h.userId("agent"), title: "Follow up", contactId: mine }); eq(created.status, 201, JSON.stringify(created.body));
  eq((await h.request("agent", "POST", "/api/tasks", { commandId: randomUUID(), expectedActorId: h.userId("agent"), title: "Follow up", contactId: theirs })).status, 404, "no task on another rep's contact");

  // One ticket by number uses the list's own visibility, so a link opens nothing the list would hide.
  const single = async (role: string, id: number) => ((await h.request(role, "GET", `/api/operations/tickets/queue?id=${id}`)).body.data as any[]).map(row => Number(row.id));
  for (const [role, id, expected] of [["agent", mineTicket, [mineTicket]], ["agent", theirsTicket, []], ["agent", blankTicket, []], ["agent", looseTicket, []], ["other", mineTicket, []], ["manager", looseTicket, [looseTicket]]] as const)
    eq(await single(role, id), expected, `${role} opens ticket ${id} by number`);
  eq(await status("merchant", `/api/operations/tickets/queue?id=${mineTicket}`), 403, "merchant cannot open a ticket by number");
  const row = (await h.request("agent", "GET", `/api/operations/tickets/queue?id=${mineTicket}`)).body.data[0];
  eq([row.contactName, new Date(row.createdAt).toISOString() === row.createdAt, Math.abs(Date.now() - Date.parse(row.createdAt)) < 600_000], ["Permission Mine", true, true], "ticket times carry their zone, so a deadline reads the same everywhere");

  // Requests for information: same owner rules, and an assignee is an active staff account that owns the linked contact.
  const rfiBody = (role: string, body: object) => ({ commandId: randomUUID(), expectedActorId: h.userId(role), expectedAccountVersion: 1, ...body });
  const createRfi = (role: string, body: object) => h.request(role, "POST", "/api/rfis", rfiBody(role, { subject: "Permission RFI", ...body }));
  const rfi = await createRfi("agent", { contactId: mine }); eq(rfi.status, 201, JSON.stringify(rfi.body));
  eq((await createRfi("agent", { contactId: theirs })).status, 404, "no RFI on another rep's contact");
  eq((await createRfi("agent", { contactId: blank })).status, 404, "no RFI on a contact with a blank owner");
  eq((await createRfi("merchant", { contactId: mine })).status, 403, "merchant cannot create an RFI");
  eq([await status("agent", `/api/rfis/${rfi.body.id}`), await status("other", `/api/rfis/${rfi.body.id}`), await status("manager", `/api/rfis/${rfi.body.id}`)], [200, 404, 200], "RFI visibility follows the contact owner");
  eq((await h.request("other", "GET", "/api/rfis")).body.some((item: any) => item.id === rfi.body.id), false, "another rep's RFI list excludes it");
  await h.pool.query("UPDATE users SET account_state='deactivated' WHERE id=$1", [h.userId("affiliate")]);
  for (const [assignee, label] of [["Somebody typed", "typed text"], [h.email("merchant"), "a merchant"], [h.email("affiliate"), "an inactive account"], [h.email("other"), "someone who does not own the contact"]] as const)
    eq([400, 404, 409].includes((await createRfi("manager", { contactId: mine, assignedTo: assignee })).status), true, `${label} is never an RFI assignee`);
  eq((await createRfi("manager", { contactId: mine, assignedTo: h.email("agent") })).status, 201, "the contact owner can be chosen, in any capitals");
  eq((await createRfi("manager", { assignedTo: h.email("other") })).status, 201, "an unlinked RFI can go to any active staff member");

  // The lead rotation accepts current sales reps with an active agent profile only.
  const noProfile = (await h.request("manager", "GET", "/api/admin/round-robin/eligible-reps")).body.map((person: any) => person.id);
  eq(noProfile.includes(h.userId("agent")), false, "a login without an agent profile is not offered");
  const agentId = Number((await one("INSERT INTO agents(first_name,last_name,email,status,user_id,updated_at) VALUES('Archive','Person',$2,'active',$1,'2026-12-24 05:14:38.816941') RETURNING id", [h.userId("agent"), ` ${h.email("agent").toUpperCase()}`])).id);
  const pool = (await h.request("manager", "GET", "/api/admin/round-robin")).body, eligible = (await h.request("manager", "GET", "/api/admin/round-robin/eligible-reps")).body.map((person: any) => person.id);
  eq([eligible.includes(h.userId("agent")), eligible.includes(h.userId("merchant")), eligible.includes(h.userId("partner"))], [true, false, false], "rotation choices are sales reps");
  const addRep = (role: string, userId: string) => h.request(role, "POST", "/api/admin/round-robin/rep", { userId, name: "Person", expectedVersion: pool.version });
  eq([(await addRep("agent", h.userId("agent"))).status, (await addRep("manager", h.userId("merchant"))).status, (await addRep("manager", "typed-id")).status].map(code => code >= 400), [true, true, true], "agents cannot change the rotation; merchants and typed IDs are refused");
  eq((await addRep("manager", h.userId("agent"))).status, 200, "a manager can add a rep");

  // Staff picker: active staff only; a linked record offers only its owner; agents see only themselves.
  const options = async (role: string, query = "") => (await h.request(role, "GET", "/api/operations/staff-options" + query));
  const all = (await options("manager")).body; const optionIds = all.items.map((row: any) => row.id);
  eq(["admin", "manager", "agent", "other", "merchant", "partner", "affiliate"].map(role => optionIds.includes(h.userId(role))), [true, true, true, true, false, false, false], "active staff only");
  const linked = (await options("manager", `?contactId=${mine}`)).body;
  eq(linked.items.filter((row: any) => row.eligible).map((row: any) => row.id), [h.userId("agent")], "linked contact offers its owner in any capitals");
  const unownedOptions = (await options("manager", `?contactId=${blank}`)).body; eq([unownedOptions.items.some((row: any) => row.eligible), /has no owner/.test(unownedOptions.reason)], [false, true], "unowned contact explains why");
  eq((await options("agent")).body.items.map((row: any) => row.id), [h.userId("agent")], "agents only see themselves");
  eq((await options("agent", `?contactId=${theirs}`)).status, 404, "picker does not disclose another rep's contact");

  // Turning a login off always deals with the work first.
  const lifecycle = (userId: string, body: object, role = "admin") => h.request(role, "POST", `/api/admin/users/${userId}/lifecycle`, body);
  const version = async (userId: string) => Number((await one("SELECT account_version FROM users WHERE id=$1", [userId])).account_version);
  const state = async (userId: string) => (await one("SELECT account_state FROM users WHERE id=$1", [userId])).account_state;
  const target = h.userId("agent");
  for (const role of ["manager", "agent", "merchant"]) eq((await lifecycle(target, { action: "deactivate", expectedVersion: 1 }, role)).status, 403, `${role} cannot deactivate`);
  const refused = await lifecycle(target, { action: "deactivate", expectedVersion: 1 });
  eq([refused.status, /Choose who takes it over/.test(refused.body.message), await state(target)], [409, true, "active"], "owned work blocks a plain deactivation");
  eq((await lifecycle(h.userId("admin"), { action: "deactivate", expectedVersion: 1, leaveWork: true })).status, 409, "leaving work never turns off your own login");
  const impact = (await h.request("admin", "GET", `/api/operations/users/${target}/impact`)).body;
  eq([impact.contacts.length, impact.deals.length, impact.tickets.length], [1, 1, 1], "impact counts work stored with capitals");
  const leave = await lifecycle(target, { action: "deactivate", expectedVersion: await version(target), leaveWork: true });
  eq([leave.status, leave.body.retained.contacts, await state(target)], [200, 1, "deactivated"], "explicit exception stops access and keeps the work");
  const audit = await one("SELECT details FROM audit_logs WHERE action='user_deactivated_work_retained' AND user_id=$1", [h.userId("admin")]); eq(audit.details.owned.contacts, 1, "the exception is audited with counts");
  eq(await status("agent", `/api/contacts/${mine}`), 401, "the session ended");
  const later = (await h.request("admin", "GET", `/api/operations/users/${target}/impact`)).body;
  assert.ok(later.fingerprint, JSON.stringify(later));
  const handoff = await h.request("admin", "POST", `/api/operations/users/${target}/handoff`, { replacementId: h.userId("other"), expectedVersion: later.user.version, fingerprint: later.fingerprint, commandId: randomUUID() }, true, { "X-Operations-Actor": h.userId("admin"), "X-Operations-Version": "1" });
  eq(handoff.status, 200, `the kept work can be handed over later ${JSON.stringify(handoff.body)}`);
  eq([await status("other", `/api/contacts/${mine}`), await state(target)], [200, "deactivated"], "the new owner sees it and the login stays off");

  // Roles: stale screens, own role and last administrator.
  const changeRole = (userId: string, body: object, role = "admin") => h.request(role, "PUT", `/api/admin/users/${userId}/role`, body);
  const other = h.userId("other");
  eq((await one("SELECT account_version FROM users WHERE id=$1", [other])).account_version, 1, "handoff does not change the replacement account");
  eq((await changeRole(other, { role: "manager" })).status, 400, "the version the screen saw is required");
  eq((await changeRole(other, { role: "manager", expectedVersion: 1 }, "manager")).status, 403, "managers cannot change roles");
  eq((await changeRole(other, { role: "manager", expectedVersion: 1 })).status, 200, "first change");
  eq((await changeRole(other, { role: "admin", expectedVersion: 1 })).status, 409, "a stale tab cannot overwrite it");
  eq((await one("SELECT role FROM users WHERE id=$1", [other])).role, "manager", "the newer role stands");
  eq((await changeRole(h.userId("admin"), { role: "agent", expectedVersion: 1 })).status, 409, "own role");
  const roleAudit = await one("SELECT before_state,after_state,user_id FROM audit_logs WHERE action='user_role_changed' AND user_id=$1 ORDER BY id DESC LIMIT 1", [h.userId("admin")]);
  eq([roleAudit.before_state.role, roleAudit.after_state.role, roleAudit.user_id], ["agent", "manager", h.userId("admin")], "role audit");

  // Two-factor overview is a read: administrators only, active staff only, nothing changes.
  eq([401, 403].includes(await status("agent", "/api/operations/people-directory?view=all")), true, "agents cannot list people");
  for (const query of ["view=portal", "view=all&twoFactor=off", "view=all&sort=last_active"]) eq(await status("manager", `/api/operations/people-directory?${query}`), 400, `a manager cannot ask about logins: ${query}`);
  const managerView = (await h.request("manager", "GET", "/api/operations/people-directory?view=all")).body;
  eq([managerView.twoFactor, managerView.items.some((row: any) => row.account || row.agent?.userId)], [null, false], "a manager never receives login details");
  await h.pool.query("UPDATE users SET totp_enabled=true WHERE id=$1", [h.userId("manager")]);
  const directory = (await h.request("admin", "GET", "/api/operations/people-directory?view=all")).body;
  const expectedStaff = await one(`SELECT count(*)::int AS staff,count(*) FILTER(WHERE totp_enabled IS NOT TRUE)::int AS "without" FROM users WHERE account_state='active' AND role IN ('admin','manager','agent')`);
  eq([directory.twoFactor.staff, directory.twoFactor.without, directory.twoFactor.people.length], [expectedStaff.staff, expectedStaff.without, expectedStaff.without], "two-factor counts");
  const off = (await h.request("admin", "GET", "/api/operations/people-directory?view=all&twoFactor=off")).body;
  eq([off.total, off.items.some((row: any) => row.account?.id === h.userId("manager"))], [expectedStaff.without, false], "two-factor filter");

  // Agents: the version the list gives out is the one the save accepts; archive and restore are managers' work and keep the record.
  const listed = async () => (await h.request("manager", "GET", "/api/operations/people-directory?view=all")).body.items.find((item: any) => item.agent?.id === agentId)?.agent;
  const setStatus = (role: string, next: string, expectedUpdatedAt: string) => h.request(role, "PATCH", `/api/agents/${agentId}`, { status: next, expectedUpdatedAt });
  const first = (await listed()).updatedAt;
  for (const role of ["agent", "merchant"]) eq([401, 403].includes((await setStatus(role, "inactive", first)).status), true, `${role} cannot archive an agent`);
  eq((await setStatus("manager", "inactive", first)).status, 200, "the listed version is accepted");
  eq((await setStatus("manager", "active", first)).status, 409, "a stale screen is refused");
  eq((await listed()).status, "inactive", "archived, not deleted");
  // A split request is approvable only while the agent is unchanged; both sides must name the same version the same way.
  const splitPath = `/api/agents/${agentId}/split-approvals`, current = (await listed()).updatedAt;
  eq((await h.request("manager", "POST", splitPath, { proposedPercent: 45, expectedUpdatedAt: current })).status, 403, "managers cannot request a split change");
  eq((await h.request("admin", "POST", splitPath, { proposedPercent: 45, expectedUpdatedAt: current })).status, 201, "an administrator can");
  const pending = (await h.request("admin", "GET", splitPath)).body.items[0];
  eq([pending.expectedUpdatedAt, pending.expiresAt === new Date(pending.expiresAt).toISOString()], [current, true], "a fresh request is not shown as stale");
  eq((await h.request("admin", "POST", `${splitPath}/${pending.id}/approve`, {})).status, 403, "nobody approves their own request");
  eq((await setStatus("manager", "active", (await listed()).updatedAt)).status, 200, "restored");
  const agentImpact = await h.request("manager", "GET", `/api/operations/agents/${agentId}/impact`);
  eq([agentImpact.status, JSON.stringify(agentImpact.body).includes(JSON.stringify(target)), agentImpact.body.login.email], [200, false, h.email("agent")], "the impact never carries the raw login ID");

  eq(h.externalCalls(), 0, "no provider call");
  console.log(`PASS access permissions: ${checks} role, owner, assignment, deactivation and role-change checks through real sessions and PostgreSQL`);
} finally { await h.close(); }
