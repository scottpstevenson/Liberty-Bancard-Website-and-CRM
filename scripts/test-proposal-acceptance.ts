/**
 * Accepting a proposal from its emailed link, on the real registered route and database: the status, stage, audit row and
 * owner notice are saved once and together, a repeat or simultaneous click adds nothing, and a failure saves nothing.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { routeApp } from "./fixtures/route-app";

const h = await routeApp(async (app) => { (await import("../server/routes/ai")).registerAiRoutes(app); });
const one = async (text: string, params: unknown[] = []) => (await h.pool.query(text, params)).rows[0];
const saved = { merchantName: "Tidewater Grill", generatedAt: "2026-12-20T12:00:00Z", currentState: {}, plans: [], recommendedPlan: "", recommendedReason: "", urgencyCtas: [] };
const url = (token: string) => `/api/public/proposal/${token}`;
async function deal(changes: Record<string, unknown> = {}) {
  const token = randomUUID();
  const row: Record<string, unknown> = { stage: "Proposal Sent", pipeline: "sales", owner: h.email("agent"), record_class: "production", proposal_token: token,
    proposal_status: "viewed", savings_proposal: JSON.stringify(saved), ...changes };
  const { id } = await one(`INSERT INTO deals(${Object.keys(row).join(",")}) VALUES(${Object.keys(row).map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(row));
  return { id: id as number, token };
}
const state = (id: number) => one(`SELECT stage, proposal_status AS status,
  (SELECT count(*)::int FROM audit_logs WHERE entity_type='deal' AND entity_id=d.id AND action='proposal_accepted') AS audits,
  (SELECT count(*)::int FROM audit_logs WHERE entity_type='deal' AND entity_id=d.id AND action='deal_stage_transitioned') AS moves,
  (SELECT count(*)::int FROM notifications WHERE metadata->>'dealId'=d.id::text AND metadata->>'eventType'='proposal_accepted') AS notices
  FROM deals d WHERE id=$1`, [id]);

try {
  const first = await deal();
  assert.equal((await h.request(null, "GET", url(first.token))).body.accepted, false, "an open proposal is not accepted");
  const clicks = await Promise.all([1, 2, 3].map(() => h.request(null, "POST", `${url(first.token)}/accept`)));
  assert.deepEqual(clicks.map((r) => r.status), [200, 200, 200], "simultaneous clicks all succeed for the customer");
  const done = { stage: "Negotiation / Follow-Up", status: "accepted", audits: 1, moves: 1, notices: 1 };
  assert.deepEqual(await state(first.id), done, "three simultaneous clicks save one acceptance");
  await h.request(null, "POST", `${url(first.token)}/accept`);
  assert.deepEqual(await state(first.id), done, "a later click adds nothing");
  assert.equal((await h.request(null, "GET", url(first.token))).body.accepted, true, "reopening the link shows it is accepted");
  assert.equal((await one("SELECT recipient_id FROM notifications WHERE metadata->>'dealId'=$1", [String(first.id)])).recipient_id, h.userId("agent"), "the notice goes to the deal's owner");

  const priced = await deal({ savings_proposal: JSON.stringify({ ...saved, plans: [{ shortName: "flatRate", name: "Flat rate" }, { shortName: "interchangePlus", name: "Interchange plus" }] }) });
  assert.equal((await h.request(null, "POST", `${url(priced.token)}/accept`, { plan: "somethingElse" })).status, 400, "a plan that was not offered is refused");
  assert.equal((await state(priced.id)).status, "viewed", "and nothing is saved");
  assert.equal((await h.request(null, "POST", `${url(priced.token)}/accept`, { plan: "interchangePlus" })).status, 200);
  assert.equal((await one("SELECT savings_proposal->>'acceptedPlan' AS plan FROM deals WHERE id=$1", [priced.id])).plan, "interchangePlus", "the chosen plan is saved with the proposal");
  assert.match(JSON.stringify(await one("SELECT title, message FROM notifications WHERE metadata->>'dealId'=$1", [String(priced.id)])), /Interchange plus/, "the owner is told which plan");
  assert.equal((await h.request(null, "GET", url(priced.token))).body.acceptedPlan, "interchangePlus", "reopening the link shows the plan they chose");

  const later = await deal({ stage: "Verbal Commit" });
  await h.request(null, "POST", `${url(later.token)}/accept`);
  assert.deepEqual(await state(later.id), { ...done, stage: "Verbal Commit", moves: 0 }, "a deal already further along keeps its stage");

  for (const [label, changes] of Object.entries({
    archived: { archived_at: new Date() },
    unsent: { savings_proposal: JSON.stringify({ ...saved, pricingBasisVersion: "written-quote-v1" }), proposal_email_sent_at: null },
  })) {
    const closed = await deal(changes);
    assert.equal((await h.request(null, "POST", `${url(closed.token)}/accept`)).status, 404, `${label} proposal cannot be accepted`);
    assert.equal((await state(closed.id)).status, "viewed", `${label} proposal is unchanged`);
  }
  assert.equal((await h.request(null, "POST", `${url(randomUUID())}/accept`)).status, 404, "an unknown link is refused");

  const broken = await deal();
  await h.pool.query(`CREATE FUNCTION refuse_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
    CREATE TRIGGER refuse_notice BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION refuse_notice()`);
  try {
    assert.equal((await h.request(null, "POST", `${url(broken.token)}/accept`)).status, 500, "a failed save is reported");
    assert.deepEqual(await state(broken.id), { stage: "Proposal Sent", status: "viewed", audits: 0, moves: 0, notices: 0 }, "a failed save leaves nothing behind");
  } finally { await h.pool.query("DROP TRIGGER refuse_notice ON notifications; DROP FUNCTION refuse_notice()"); }
  assert.equal((await h.request(null, "POST", `${url(broken.token)}/accept`)).status, 200);
  assert.deepEqual(await state(broken.id), done, "trying again completes it");
  console.log("PASS proposal acceptance is saved once, together, and reaches the deal's owner");
} finally { await h.close(); }
