import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

/** One communications list per contact and company, who sent it, delivery results, mailbox privacy, and the lead scorecard. */
const h = await stage3BHttpFixture(async app => {
  const { registerContactsRoutes } = await import("../server/routes/contacts") as any;
  const { registerConversionFunnelRoutes } = await import("../server/routes/conversion-funnel");
  registerContactsRoutes(app); registerConversionFunnelRoutes(app);
}, { authMail: { sendAuthEmail: async () => "sent", isGhlConfigured: () => false, sendGhlEmail: async () => ({ success: true }) as any } });
const sql = async (text: string, values: unknown[] = []) => (await h.pool.query(text, values)).rows;
const get = async (role: string, path: string) => { const r = await h.request(role, "GET", path); assert.equal(r.status, 200, `${role} ${path} ${JSON.stringify(r.body)}`); return r.body; };
try {
  for (const role of ["admin", "manager", "agent"]) await h.login(role);
  const { recordSend } = await import("../server/services/communications/send-record");
  const { applyDeliveryResult } = await import("../server/services/communications/delivery-result");
  const { plainText } = await import("../server/services/communications/timeline");
  const tag = randomUUID().slice(0, 8);
  const person = async (name: string, owner: string | null) => (await sql(`INSERT INTO contacts(phone,first_name,last_name,email,assigned_to,ghl_contact_id,record_class) VALUES('8135550100',$1,'Fixture',$2,$3,$4,'production') RETURNING id`,
    [name, `${name}-${tag}@example.test`.toLowerCase(), owner, `ghl-${name}-${tag}`]))[0].id as number;
  const contact = await person("Ana", h.email("agent")), other = await person("Ben", h.email("manager"));
  const company = (await sql("INSERT INTO companies(legal_name,record_class,steward_user_id) VALUES($1,'production',$2) RETURNING id", [`Fixture ${tag}`, h.userId("admin")]))[0].id;
  for (const id of [contact, other]) await sql("INSERT INTO contact_companies(contact_id,company_id) VALUES($1,$2)", [id, company]);
  const list = async (role: string, of: "contacts" | "companies", id: number, query = "") => (await get(role, `/api/${of}/${id}/communication-timeline${query}`)).events as any[];

  // One send is one line, under the person who sent it, however often it is reported.
  const send = { contactId: contact, channel: "email" as const, subject: "Hello", body: "<p>Hi <b>Ana</b></p>", source: "staff_email", result: { success: true, provider: "ghl", messageId: `m1-${tag}` } };
  await recordSend({ ...send, user: { id: h.userId("agent") } }); await recordSend({ ...send, user: { id: h.userId("agent") } });
  await recordSend({ ...send, user: null, channel: "sms", source: "workflow", result: { success: true, provider: "ghl", messageId: `m2-${tag}` } });
  await recordSend({ ...send, result: { success: false, provider: "ghl", skipped: true } });
  let events = await list("agent", "contacts", contact);
  assert.equal(events.length, 2, "a repeated report adds nothing and a stopped message is not a send");
  const email = events.find(e => e.channel === "email"), text = events.find(e => e.channel === "sms");
  assert.equal(email.sentBy, "human"); assert.ok(email.senderName); assert.equal(email.body, "Hi Ana");
  assert.equal(text.sentBy, "automation"); assert.equal(text.senderName, null);
  assert.equal(plainText("5 < 6 and 7 > 2"), "5 < 6 and 7 > 2");

  // Delivery results only move forward and touch only the message they name.
  await sql("INSERT INTO outbound_send_log(idempotency_key,contact_id,channel,to_address,provider_message_id,status) VALUES($1,$2,'email_ghl','x@example.test',$3,'sent')", [`k-${tag}`, contact, `m1-${tag}`]);
  const statusOf = async (id: string) => (await sql("SELECT status FROM communication_events WHERE ghl_message_id=$1", [id]))[0].status;
  assert.equal(await applyDeliveryResult({ messageId: `m1-${tag}`, status: "delivered" }), "applied");
  assert.equal(await applyDeliveryResult({ messageId: `m1-${tag}`, status: "delivered" }), "unchanged");
  await applyDeliveryResult({ messageId: `m1-${tag}`, status: "bounced" }); await applyDeliveryResult({ messageId: `m1-${tag}`, status: "delivered" });
  assert.equal(await statusOf(`m1-${tag}`), "bounced"); assert.equal(await statusOf(`m2-${tag}`), "sent");
  assert.equal((await sql("SELECT status FROM outbound_send_log WHERE idempotency_key=$1", [`k-${tag}`]))[0].status, "bounced");
  assert.equal(await applyDeliveryResult({ messageId: `m1-${tag}`, status: "pending" }), "ignored");

  // Calls and appointments sit in the same list; a phone call GoHighLevel already recorded is not listed twice.
  await sql("INSERT INTO call_logs(contact_id,direction,outcome,summary,duration,metadata) VALUES($1,'outbound','Connected','Talked rates',120,$2),($1,'outbound','SMS Draft','draft',NULL,'{}')", [contact, { loggedBy: h.userId("agent") }]);
  await sql(`INSERT INTO communication_events(contact_id,direction,channel,provider,status,sent_by,ghl_message_id) VALUES($1,'inbound','call','ghl','received','human',$2)`, [contact, `c1-${tag}`]);
  for (const id of ["c1", "c2"]) await sql(`INSERT INTO voice_call_events(provider,provider_message_id,call_key,called_number,call_state,occurred_at,contact_id) VALUES('ghl',$1,$1,'8135550100','missed',now(),$2)`, [`${id}-${tag}`, contact]);
  await sql(`INSERT INTO ghl_appointment_state(appointment_id,ghl_contact_id,status,start_time,last_event_at) VALUES($1,$2,'showed',now()+interval '1 hour',now())`, [`a-${tag}`, `ghl-Ana-${tag}`]);
  events = await list("agent", "contacts", contact);
  assert.equal(events.length, 6);
  assert.equal((await list("agent", "contacts", contact, "?kind=call")).length, 3);
  assert.equal((await list("agent", "contacts", contact, "?kind=appointment")).length, 1);
  assert.equal((await list("agent", "contacts", contact, "?from=them")).length, 2);
  assert.equal((await list("agent", "contacts", contact, "?limit=1")).length, 1);
  assert.equal((await h.request("agent", "GET", `/api/contacts/${contact}/communication-timeline?kind=nope`)).status, 400);

  // Private mail stays with its owner on the contact, the company list and the company summary.
  await sql(`INSERT INTO communication_events(contact_id,direction,channel,provider,subject,status,sent_by) VALUES($1,'inbound','email','gmail','Private note','received','human'),($2,'inbound','email','ghl','For Ben','received','human')`, [contact, other]);
  for (const role of ["admin", "manager", "agent"]) {
    assert.ok(!(await list(role, "contacts", contact)).some(e => e.subject === "Private note"), role);
    assert.ok(!(await list(role, "companies", company)).some(e => e.subject === "Private note"), role);
    assert.ok(!(await get(role, `/api/companies/${company}/work`)).conversations.some((e: any) => e.channel === "email" && e.direction === "inbound" && e.contactId === contact), role);
  }
  const { readContactTimeline } = await import("../server/services/communications/timeline");
  const [owner] = await sql("INSERT INTO users(id,email,role,account_state) VALUES($1,'scott@libertybancard.com','admin','active') ON CONFLICT DO NOTHING RETURNING id", [`owner-${tag}`]);
  if (owner) {
    assert.ok((await readContactTimeline(contact, owner.id, { kind: "all", from: "all" }, 50)).some(e => e.subject === "Private note"), "the owner still sees it");
    await sql("DELETE FROM users WHERE id=$1", [owner.id]);
  }
  // A company shows each person's items to someone who may open that person.
  assert.ok((await list("manager", "companies", company)).some(e => e.subject === "For Ben" && e.contactName === "Ben Fixture"));
  assert.ok(!(await list("agent", "companies", company)).some(e => e.contactId === other), "an agent does not see another owner's contact");

  // Scorecard: one person is one lead, and a step nobody records is null instead of zero.
  // The first email bounced, so it is not a reply; this later text is.
  await recordSend({ ...send, channel: "sms", user: { id: h.userId("agent") }, result: { success: true, provider: "ghl", messageId: `m3-${tag}` } });
  const before = await get("manager", "/api/analytics/lead-scorecard?days=30");
  const request = (id: number, sourceClass: string, ago: string) => sql(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,lifecycle_state,contact_id,source_received_at)
    VALUES($1,$1,repeat('b',64),'website_form','callback_form',$2,'public','visitor','1',repeat('a',64),'accepted',$3,now()-$4::interval)`, [randomUUID(), sourceClass, id, ago]);
  await request(contact, "sales_request", "2 hours"); await request(contact, "sales_request", "1 hour"); await request(other, "support_request", "1 hour");
  const after = await get("manager", "/api/analytics/lead-scorecard?days=30");
  const step = (card: any, key: string) => card.steps.find((s: any) => s.key === key);
  assert.equal(after.leads - before.leads, 1);
  assert.equal(step(after, "replied").count - step(before, "replied").count, 1);
  assert.ok(step(after, "replied").medianMinutes >= 119);
  assert.equal(step(after, "showed").count - (step(before, "showed").count ?? 0), 1);
  const settled = (await sql("SELECT EXISTS(SELECT 1 FROM mid_daily_stats WHERE tx_count>0) AS kept"))[0].kept;
  if (!settled) assert.equal(step(after, "settled").count, null);
  // Boarding counts only with a dated account assigned after the request. A merchant we already had is never a new win.
  const board = async (name: string, assigned: string | null, processor = "payarc") => {
    const [{ id }] = await sql("INSERT INTO contacts(phone,first_name,last_name,email,record_class) VALUES('8135550177',$1,'Fixture',$2,'production') RETURNING id", [name, `${name}-${tag}@example.test`]);
    const mid = `mid-${name}-${tag}`;
    const [{ id: deal }] = await sql("INSERT INTO deals(contact_id,mid,record_class) VALUES($1,$2,'production') RETURNING id", [id, mid]);
    if (assigned) await sql("INSERT INTO merchant_mids(contact_id,deal_id,mid,processor_name,assigned_at) VALUES($1,$2,$3,$4,(now() AT TIME ZONE 'UTC')-$5::interval)", [id, deal, mid, processor, assigned]);
    await request(id, "sales_request", "3 hours");
    return { id, deal, mid };
  };
  const stats = (m: { id: number; deal: number; mid: string }, date: string) => sql("INSERT INTO mid_daily_stats(mid,deal_id,contact_id,date,volume,tx_count) VALUES($1,$2,$3,$4,100,2)", [m.mid, m.deal, m.id, date]);
  const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
  const { readLeadScorecard } = await import("../server/services/lead-scorecard");
  const start = await readLeadScorecard(30), startCount = (key: string) => step(start, key).count ?? 0;
  const won = await board("won", "1 hour"), old = await board("old", "400 days"), undated = await board("undated", null), found = await board("found", "1 hour", "Not recorded"), trading = await board("trading", "1 hour");
  for (const m of [won, old, undated, found, trading]) await stats(m, day(1));
  await stats(trading, day(-30));
  const boarded = await readLeadScorecard(30);
  assert.equal(boarded.leads - start.leads, 5);
  assert.equal(step(boarded, "boarded").count - startCount("boarded"), 1, "only the account assigned after the request is boarded");
  assert.equal(step(boarded, "settled").count - startCount("settled"), 1, "an existing merchant's settlements are not a new lead's");
  assert.ok(Math.abs(step(boarded, "boarded").medianMinutes - 120) <= 2, "the time to boarding is known");
  assert.equal((await h.request("agent", "GET", "/api/analytics/lead-scorecard")).status, 403);
  assert.equal((await h.request("manager", "GET", "/api/analytics/lead-scorecard?days=7")).status, 400);
  assert.equal(h.externalCalls(), 0);
  console.log("PASS one communications list, real sender, delivery results, calls and appointments, private mail, scorecard.");
} finally { await h.close(); }
