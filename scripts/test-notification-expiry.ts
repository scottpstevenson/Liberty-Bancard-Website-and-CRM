/** The badge counts only notices that need someone to act, and routine notices move to history without being changed. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const h = await stage3BHttpFixture(async app => {
  const { registerNotificationsRoutes } = await import("../server/routes/notifications");
  registerNotificationsRoutes(app);
});
try {
  // Other suites can leave their own notices in this database, so only the ones made here are compared.
  const mine = new Set<number>(), badge = async () => (await h.request("admin", "GET", "/api/notifications/count")).body;
  const before = await badge();
  const notice = async (title: string, daysOld: number, metadata: object, type = "info", recipient: string | null = null) =>
    remember((await h.pool.query(
      `INSERT INTO notifications(channel,title,message,type,metadata,recipient_id,created_at)
       VALUES('internal',$1,'Fixture',$2,$3,$4,NOW()-make_interval(days=>$5::integer)) RETURNING id`,
      [title, type, metadata, recipient, daysOld])).rows[0].id as number);
  const remember = (id: number) => { mine.add(id); return id; };
  const ticket = async (status: string) => (await h.pool.query(
    "INSERT INTO tickets(subject,description,status) VALUES('Fixture','Fixture',$1) RETURNING id", [status])).rows[0].id as number;
  const openTicket = await ticket("Open"), closedTicket = await ticket("Resolved");

  const freshDigest = await notice("Fresh digest", 1, { eventType: "daily_digest", digestType: "daily", link: "/dashboard" });
  const oldDigest = await notice("Old digest", 20, { eventType: "daily_digest", digestType: "daily", link: "/dashboard" });
  const lateOpen = await notice("Late, still open", 40, { eventType: "sla_breach", ticketId: openTicket }, "urgent");
  const lateDone = await notice("Late, resolved", 3, { eventType: "sla_breach", ticketId: closedTicket }, "urgent");
  const lateDoneOld = await notice("Late, resolved, old", 40, { eventType: "sla_breach", ticketId: closedTicket }, "urgent");
  const unlabelledFresh = await notice("No event, new", 1, {});
  const unlabelledOld = await notice("No event, old", 40, {});
  const unlabelledAlertOld = await notice("No event, old alert", 40, {}, "alert");
  const personalOld = await notice("Addressed to one person", 40, {}, "info", h.userId("admin"));

  const ids = async (query = "") => {
    const read = await h.request("admin", "GET", `/api/notifications?limit=100${query}`);
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.total, read.body.data.length, "the total matches the rows shown");
    return new Map<number, any>(read.body.data.filter((row: any) => mine.has(row.id)).map((row: any) => [row.id, row]));
  };
  const current = await ids(), history = await ids("&view=history");
  assert.deepEqual(new Set(current.keys()), new Set([freshDigest, lateOpen, lateDone, unlabelledFresh, unlabelledAlertOld, personalOld]));
  assert.deepEqual(new Set(history.keys()), new Set([oldDigest, lateDoneOld, unlabelledOld]), "expired notices stay readable in history");
  assert.equal(current.get(lateOpen).needsAction, true, "an open breach still needs action however old it is");
  for (const id of [freshDigest, lateDone]) assert.equal(current.get(id).needsAction, false, `${id} asks nobody to act`);

  const count = await badge();
  assert.deepEqual(count, { unread: before.unread + 4, unreadTotal: before.unreadTotal + 6 }, "the badge leaves out the digest and the finished ticket");
  assert.equal((await h.request("admin", "PUT", `/api/notifications/${lateOpen}/read`, {})).status, 200);
  assert.equal((await badge()).unread, before.unread + 3);

  await h.pool.query("UPDATE tickets SET status='Open' WHERE id=$1", [closedTicket]);
  assert.ok((await ids()).get(lateDoneOld)?.needsAction, "reopening the ticket brings its notice back");
  assert.equal((await h.request("admin", "GET", "/api/notifications?view=everything")).status, 400);
  assert.equal((await h.request("anonymous", "GET", "/api/notifications?view=history")).status, 401);
  const agent = await h.request("agent", "GET", "/api/notifications?view=history");
  assert.deepEqual(agent.body.data.filter((row: any) => mine.has(row.id)), [], "history follows the same audience rules");
  const kept = await h.pool.query("SELECT count(*)::int n FROM notifications WHERE id=ANY($1::int[]) AND read=false", [[oldDigest, lateDoneOld, unlabelledOld]]);
  assert.equal(kept.rows[0].n, 3, "expiry changes no row");
  assert.equal(h.externalCalls(), 0);
  console.log("PASS notification expiry: action-only badge, 14-day history, finished work, reopening, same audience, no row changed");
} finally { await h.close(); }
