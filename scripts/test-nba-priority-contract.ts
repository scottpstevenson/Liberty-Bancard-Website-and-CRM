/** The next-best-action page reads exactly what the registered route sends. No mocked response. */
import assert from "node:assert/strict";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { routeApp } from "./fixtures/route-app";
import { nbaPriorityFilters, nbaPriorityResponseSchema } from "../shared/nba-priority";

applyCertificationProviderDenyBoundary({ fatal: true });
const h = await routeApp(async (app) => { (await import("../server/routes/nba")).registerNbaRoutes(app); });
const contactIds: number[] = [];
try {
  const add = async (name: string, nba: { action: string; urgency: string; due: string | null; cents: number | null; human: boolean; status?: string }) => {
    const { rows: [contact] } = await h.pool.query(
      "INSERT INTO contacts(first_name, last_name, phone, company_name, record_class, assigned_to) VALUES($1, 'Fixture', '+15555550199', $2, 'production', $3) RETURNING id",
      [name, `${name} Cafe`, h.email("agent")]);
    contactIds.push(contact.id);
    await h.pool.query(`INSERT INTO contact_nba(contact_id, action_type, channel, due_at, urgency, reason_code, explanation, opportunity_value_cents, human_required, status)
      VALUES($1, $2, 'email', now() + $3::interval, $4, 'fixture', 'Fixture explanation', $5, $6, $7)`,
      [contact.id, nba.action, nba.due, nba.urgency, nba.cents, nba.human, nba.status ?? "OPEN"]);
    return contact.id as number;
  };
  const overdue = await add("Overdue", { action: "FOLLOW_UP_PROPOSAL", urgency: "critical", due: "-3 days", cents: 125_00, human: true });
  const later = await add("Later", { action: "SEND_EMAIL", urgency: "low", due: "2 days", cents: null, human: false });
  const risk = await add("Risk", { action: "RETENTION_CALL", urgency: "high", due: null, cents: 900_00, human: false });
  const done = await add("Done", { action: "SEND_EMAIL", urgency: "critical", due: "-9 days", cents: 1, human: true, status: "EXECUTED" });
  const archived = await add("Archived", { action: "SEND_EMAIL", urgency: "critical", due: "-9 days", cents: 900_000, human: true });
  await h.pool.query("UPDATE contacts SET archived_at = now() WHERE id = $1", [archived]);

  const read = async (query = "") => {
    const response = await h.request("manager", "GET", `/api/nba/priority?limit=200${query}`);
    assert.equal(response.status, 200, response.text);
    return nbaPriorityResponseSchema.strict().parse(response.body);
  };
  const mine = (page: { items: Array<{ contactId: number }> }) => page.items.map((item) => item.contactId).filter((id) => contactIds.includes(id));

  const all = await read();
  assert.deepEqual(mine(all), [overdue, risk, later], "critical, then high, then low; finished work is absent");
  const first = all.items.find((item) => item.contactId === overdue)!;
  assert.deepEqual({ ...first, id: 0, dueAt: null }, {
    id: 0, contactId: overdue, firstName: "Overdue", lastName: "Fixture", companyName: "Overdue Cafe", email: null, lifecycleState: "PROSPECT",
    actionType: "FOLLOW_UP_PROPOSAL", channel: "email", dueAt: null, urgency: "critical", explanation: "Fixture explanation", opportunityValueCents: 12500, humanRequired: true,
  }, "every field the page shows arrives under its own name");
  assert.ok(Date.now() - Date.parse(first.dueAt!) > 2.9 * 86_400_000, "due date keeps its instant");

  // Each view must keep the same shape: filtered rows used to arrive in another one.
  const expected: Record<(typeof nbaPriorityFilters)[number], number[]> = { overdue: [overdue], human_required: [overdue], highest_value: [risk, overdue], at_risk: [risk] };
  for (const filter of nbaPriorityFilters) assert.deepEqual(mine(await read(`&filter=${filter}`)), expected[filter], filter);

  const one = nbaPriorityResponseSchema.parse((await h.request("admin", "GET", "/api/nba/priority?limit=1&offset=0")).body);
  assert.equal(one.items.length, 1);
  assert.equal(one.total, all.total, "total covers the whole view, not the page");
  assert.equal(one.urgency.critical + one.urgency.high + one.urgency.normal + one.urgency.low, one.total);

  assert.equal((await h.request("agent", "GET", "/api/nba/priority")).status, 403, "agents keep no access to the team queue");
  assert.equal((await h.request(null, "GET", "/api/nba/priority")).status, 401);
  assert.equal((await h.request("manager", "GET", "/api/nba/priority?limit=abc&offset=-4")).status, 200, "bad paging falls back to the first page");
  assert.ok(!mine(all).includes(done));
  console.log("Next best action contract: passed");
} finally {
  await h.pool.query("DELETE FROM contact_nba WHERE contact_id = ANY($1)", [contactIds]);
  await h.pool.query("DELETE FROM contacts WHERE id = ANY($1)", [contactIds]);
  await h.close();
}
