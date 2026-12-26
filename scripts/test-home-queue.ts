/** Home's "What to do next", a contact's latest events and the sequence search, on the real registered routes: the right lines, in order, and only for people who may see them. */
import assert from "node:assert/strict";
import { routeApp } from "./fixtures/route-app";

const h = await routeApp(async (app) => {
  (await import("../server/routes/my-day")).registerMyDayRoutes(app);
  (await import("../server/routes/activity")).registerActivityRoutes(app);
  (await import("../server/routes/campaigns")).registerCampaignsRoutes(app);
});
const insert = async (table: string, row: Record<string, unknown>) => (await h.pool.query(
  `INSERT INTO ${table}(${Object.keys(row).join(",")}) VALUES(${Object.keys(row).map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(row))).rows[0].id as number;
const mine = h.email("agent"), theirs = h.email("other"), hours = (count: number) => new Date(Date.now() + count * 3_600_000);
const contact = (firstName: string, changes: Record<string, unknown> = {}) => insert("contacts", {
  first_name: firstName, last_name: "Queue", email: `${h.prefix}-${firstName.toLowerCase()}@example.test`, phone: "+18135550101", assigned_to: mine, record_class: "production", ...changes });
const task = (contactId: number, title: string, due: Date, owner = mine) => insert("tasks", { title, contact_id: contactId, due_date: due, assigned_to: owner, canonical_assignee: owner, status: "pending" });

try {
  const late = await contact("Late"), refused = await contact("Refused", { do_not_contact: true }), suggested = await contact("Suggested"), far = await contact("Far"), hidden = await contact("Hidden", { assigned_to: theirs });
  await task(late, "Email the quote", hours(-48));
  await task(late, "Call about the terminal", hours(-24));
  await task(refused, "Call back", hours(-1));
  await task(far, "Call next week", hours(24 * 9));
  await task(hidden, "Call the other rep's contact", hours(-72), theirs);
  for (const contactId of [suggested, refused, hidden]) {
    await insert("contact_nba", { contact_id: contactId, action_type: "CALL", channel: "call", reason_code: "test", explanation: `Suggested call ${contactId}`, status: "OPEN" });
  }

  const read = async (role: "agent" | "other" | "manager" | "merchant", query = "") => h.request(role, "GET", `/api/home/queue${query}`);
  const queue = (await read("agent")).body;
  assert.deepEqual(queue.items.map((item: any) => [item.contact?.name, item.title, item.action, item.urgency, item.more]), [
    ["Late Queue", "Email the quote", "email", "overdue", 1],
    ["Refused Queue", "Call back", "call", "overdue", 0],
    ["Suggested Queue", `Suggested call ${suggested}`, "call", null, 0],
  ], "one line for each person, most urgent first, without next week's work or a suggestion to call someone who said no");
  assert.equal(queue.items[1].contact.doNotContact, true, "the page is told who refused, so it can take the call button away");
  assert.equal(queue.scope, "mine");
  assert.equal((await read("agent", "?scope=team")).body.scope, "mine", "a rep cannot ask for the whole team");
  assert.deepEqual((await read("other")).body.items.map((item: any) => item.contact?.name), ["Hidden Queue"], "another rep sees only their own");
  const team = (await read("manager", "?scope=team&limit=200")).body;
  for (const name of ["Late Queue", "Hidden Queue"]) assert.ok(team.items.some((item: any) => item.contact?.name === name), "a manager can look at everyone's");
  assert.equal((await read("merchant")).status, 403);
  assert.equal((await read("agent", "?limit=0")).status, 400);

  // Later
  assert.ok([403, 404].includes((await h.request("agent", "POST", `/api/home/suggestions/${hidden}/later`)).status), "a rep cannot move another rep's suggestion");
  const moved = await h.request("agent", "POST", `/api/home/suggestions/${suggested}/later`);
  assert.equal(moved.status, 200);
  assert.ok(new Date(moved.body.dueAt).getTime() > Date.now(), "Later brings it back on a later day");

  // The latest things that happened with a contact, newest first
  await insert("notes", { entity_type: "contact", entity_id: late, content: "Asked for a quote", author_id: h.userId("agent"), created_at: hours(-5) });
  await insert("call_logs", { contact_id: late, direction: "outbound", outcome: "Left VM", summary: "Left a message", metadata: JSON.stringify({ loggedBy: h.userId("agent") }), created_at: hours(-2) });
  await insert("call_logs", { contact_id: late, direction: "outbound", outcome: "SMS Draft", created_at: hours(-1) });
  const latest = await h.request("agent", "GET", `/api/contacts/${late}/latest`);
  assert.deepEqual(latest.body.events.map((event: any) => [event.kind, event.who, event.text]), [["call", "you", "Left a message"], ["note", "you", "Asked for a quote"]], "a text that was only drafted is not an event");
  assert.ok([403, 404].includes((await h.request("agent", "GET", `/api/contacts/${hidden}/latest`)).status), "another rep's contact stays closed");

  // Sequences: what each one does, and a search through the wording of its steps
  const sequence = (name: string, owner: string) => insert("follow_up_sequences", { name, status: "paused", trigger_type: "manual", created_by: owner });
  const own = await sequence("Zebra welcome", h.userId("manager")), other = await sequence("Admin welcome", h.userId("admin"));
  for (const id of [own, other]) for (const [order, type] of ["email", "sms"].entries()) {
    await insert("sequence_steps", { sequence_id: id, step_order: order + 1, action_type: type, delay_days: 1, delay_hours: 0, subject: "Your quote", body: '<p class="hiddenword">Save on <strong>pangolin</strong> fees, 100% free</p>' });
  }
  assert.deepEqual((await h.request("manager", "GET", "/api/sequences")).body.find((row: any) => row.id === own).stepKinds.sort(), ["email", "sms"]);
  const find = async (role: "manager" | "admin" | "agent", q: string) => h.request(role, "GET", `/api/sequences/step-matches?q=${encodeURIComponent(q)}`);
  assert.deepEqual((await find("manager", "Quote PANGOLIN")).body, [own], "every word must be there, in the subject or the message, in a sequence they may read");
  assert.deepEqual((await h.request("manager", "GET", "/api/sequences/step-matches?scope=all&q=pangolin")).body.sort((a: number, b: number) => a - b), [own, other], "the page also searches the sequences a manager can only view");
  assert.deepEqual((await find("admin", "pangolin")).body.sort((a: number, b: number) => a - b), [own, other]);
  for (const nothing of ["hiddenword", "pango_in", "%%", ""]) assert.deepEqual((await find("admin", nothing)).body, [], `"${nothing}" matches no wording`);
  assert.equal((await find("agent", "pangolin")).status, 403);
  console.log("PASS home queue, latest events and sequence search show the right things to the right people");
} finally { await h.close(); }
