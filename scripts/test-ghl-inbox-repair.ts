import { safeProviderText } from "../server/services/communications/ghl-inbox-repair";
/** Isolated registered routes, stored projections and Postgres. Provider transport is denied. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { repairGhlInboxEmails } from "../server/services/communications/ghl-inbox-repair";
import { ghlEmailHeaders } from "../server/services/ghl-message-normalization";
import { inboxSubject } from "../client/src/lib/mail-format";
import { decodeQueuePage } from "../client/src/lib/communication-queue";

applyCertificationProviderDenyBoundary({ fatal: true });
process.env.GHL_LOCATION_ID = "fixture";
const h = await stage3BHttpFixture(async app => {
  (await import("../server/routes/inbox")).registerInboxRoutes(app, {
    config: () => ({ apiKey: "synthetic", locationId: "fixture", calendarId: undefined }),
    read: async () => { throw Error("No provider on Inbox reads"); },
  });
}, undefined, { backgroundProfile: "off" });
const query = async (sql: string, args: unknown[] = []) => (await h.pool.query(sql, args)).rows;
const itemKey = (id: string) => "ghl:fixture::message:" + id;
const detail = (id: string, role = "admin") => h.request(role, "GET", "/api/inbox/items/" + encodeURIComponent(itemKey(id)));
try {
  const [contact, other] = await query(`INSERT INTO contacts(first_name,last_name,phone,email,ghl_contact_id,assigned_to,record_class,archived_at)
    VALUES ('Jo','Lee','+15555550121','jo@example.test','provider-jo',$1,'production',null),
      ('Pat','Case','+15555550122','pat@example.test',null,$2,'production',null),
      ('Shared','One','+15555550123','shared@example.test',null,$1,'production',null),
      ('Shared','Two','+15555550124','SHARED@example.test',null,$1,'production',null),
      ('Old','Sender','+15555550125','old@example.test','old',$1,'production',now())
    RETURNING id`, [h.email("agent"), h.email("other")]);
  const cases: Record<string, any> = {
    failed: {}, foreign: { locationId: "another" }, wrong: { id: "another" }, thread: { conversationId: "another" },
    sent: { direction: "outbound" }, idOnly: { contactId: "provider-jo", from: undefined }, address: { from: 'Pat <PAT@example.test>' },
    ambiguous: { from: "shared@example.test" }, conflict: { contactId: "provider-jo", from: "pat@example.test" },
    old: { from: "old@example.test" }, manual: {}, raced: {}, stop: {}, none: { from: null, subject: null },
    exact: { contactId: "provider-jo" }, unrelated: { from: "Mira <mira@example.test>" },
  };
  for (const id of Object.keys(cases)) {
    await query(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_received_at,
        contact_id,source_projection,owner_id,status)
      VALUES('ghl:fixture',$1,'email','thread',$2,now(),$3,$4,$5,'waiting')`,
      ["message:" + id, id === "stop" ? "Please unsubscribe" : "Not the sender joe@body.test", id === "manual" ? other.id : null,
        id === "manual" ? { subject: "Saved", linkedByUserId: "human", visibility: "Restricted", allowedUserIds: [], isRead: true } : null,
        h.userId("manager")]);
  }
  await query("INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id) VALUES('ghl:another','message:bad','email','thread')");
  const before = await query("SELECT * FROM inbox_items ORDER BY id");
  let racing = false;
  const calls: string[] = [];
  const read = async (path: string) => {
    assert.match(path, /^\/conversations\/messages\/email\/[\w-]+$/);
    const id = path.split("/").at(-1)!;
    calls.push(id);
    if (id === "failed") throw Error("provider unavailable");
    if (racing && id === "raced") {
      await query("UPDATE inbox_items SET contact_id=$1,version=version+1 WHERE source_item_id='message:raced'", [other.id]);
      racing = false;
    }
    return { emailMessage: { id, locationId: "fixture", conversationId: "thread", direction: "inbound",
      from: { email: "jo@example.test", name: "Jo Lee" }, subject: "Invoice question", ...cases[id] } };
  };
  const opts = { locationId: "fixture", read };
  assert.equal((await repairGhlInboxEmails(h.pool, opts)).configured, false);
  assert.equal(calls.length, 0);
  await query("INSERT INTO crm_communication_accounts(source,account_id,direction,state) VALUES('ghl','fixture','read','active')");
  assert.equal(safeProviderText({}),false);
  assert.equal(safeProviderText({body:"hello",html:"<p>Do not contact</p>"}),false);
  assert.equal(safeProviderText({html:"<p>A question</p>"}),true);
  const preview = await repairGhlInboxEmails(h.pool, opts);
  assert.deepEqual([preview.scanned, preview.failed, preview.skipped, preview.linkable, preview.updated], [16, 1, 4, 4, 0]);
  assert.deepEqual(await query("SELECT * FROM inbox_items ORDER BY id"), before);
  assert.equal((await query("SELECT * FROM crm_inbox_backfill_progress WHERE source LIKE 'ghl:%'")).length, 0);
  assert.equal(calls.includes("bad"), false);
  racing = true;
  calls.length = 0;
  for (let i = 0; i < 8; i++) {
    const batch = await repairGhlInboxEmails(h.pool, { ...opts, apply: true, limit: 2 });
    assert.equal(batch.scanned, 2);
    assert.equal(batch.nextCursor === null, i === 7);
  }
  assert.deepEqual(calls, Object.keys(cases), "failed early reads never starve later messages");
  const rows = await query("SELECT * FROM inbox_items ORDER BY id");
  const get = (id: string) => rows.find(r => r.source_item_id === "message:" + id);
  for (const id of ["foreign", "wrong", "thread", "sent", "failed", "bad"]) assert.equal(get(id).source_projection, null);
  for (const id of ["ambiguous", "conflict", "old", "stop", "none", "unrelated"]) assert.equal(get(id).contact_id, null, id);
  for (const id of ["exact", "idOnly"]) assert.equal(get(id).contact_id, contact.id);
  assert.equal(get("address").contact_id, other.id);
  assert.equal(get("manual").contact_id, other.id);
  assert.equal(get("raced").contact_id, other.id);
  assert.equal(get("raced").source_projection, null, "concurrent link wins");
  assert.equal(get("manual").source_projection.subject, "Saved");
  for (const key of ["isRead", "visibility", "linkedByUserId", "allowedUserIds"])
    assert.deepEqual(get("manual").source_projection[key], before.find(r => r.id === get("manual").id).source_projection[key]);
  for (const [i, row] of rows.entries()) for (const field of ["source_body", "owner_id", "status", "source_received_at"])
    assert.deepEqual(row[field], before[i][field]);
  const prior = get("exact");
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  assert.deepEqual((await query("SELECT * FROM inbox_items WHERE id=$1", [prior.id]))[0], prior);
  assert.equal((await detail("exact", "agent")).body.subject, "Invoice question");
  assert.notEqual((await detail("unrelated", "agent")).status, 200);
  assert.notEqual((await detail("manual", "other")).status, 200);
  const message = (await detail("unrelated", "manager")).body;
  assert.deepEqual([message.senderName, message.senderAddress, message.subject], ["Mira", "mira@example.test", "Invoice question"]);
  const list = (await h.request("admin", "GET", "/api/inbox/items?channel=email")).body;
  const shown = list.items.find((i: any) => i.id === itemKey("unrelated"));
  assert.deepEqual([shown.senderName, shown.senderAddress, shown.subject], [message.senderName, message.senderAddress, message.subject]);
  assert.equal(decodeQueuePage("crm", list).items.find(i => i.nativeId === shown.id)?.sender, "Mira");
  const none = (await detail("none")).body;
  assert.equal(none.contactName, "HighLevel sender unavailable");
  assert.equal(none.subject, null);
  assert.equal(inboxSubject(none.subject), "Email · Subject unavailable");
  assert.equal(inboxSubject("(No subject)"), "Email · Subject unavailable");
  assert.equal(ghlEmailHeaders({ from: ["bad@example.test","extra@example.test"], body: "jo@example.test" }).senderAddress, undefined);
  assert.equal(ghlEmailHeaders({ from: "bad@example.test\r\nBcc: extra@example.test" }).senderAddress, undefined);
  // A partial response must not become a permanent blank, or cause a request on every tick.
  const reload = async (id: string) => (await query("SELECT * FROM inbox_items WHERE source_item_id=$1", ["message:" + id]))[0];
  const retryNow = async (id: string) => query("UPDATE inbox_items SET source_projection=source_projection-'ghlEmailRetryAt' WHERE source_item_id=$1", ["message:" + id]);
  assert.equal(get("none").source_projection.ghlEmailObservedAt, undefined);
  assert.equal(get("none").source_projection.ghlEmailRetryStep, 1);
  assert.ok(Date.parse(get("none").source_projection.ghlEmailRetryAt) > Date.now() + 29 * 60_000);
  assert.equal(calls.filter(id => id === "none").length, 1);
  cases.none = { from: "Late Person <late@example.test>", subject: null };
  await retryNow("none");
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  const partial = (await reload("none")).source_projection;
  assert.equal(partial.senderAddress, "late@example.test");
  assert.equal(partial.ghlEmailObservedAt, undefined);
  assert.ok(Date.parse(partial.ghlEmailRetryAt) > Date.now() + 23 * 3600_000);
  await retryNow("none");
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  assert.ok(Date.parse((await reload("none")).source_projection.ghlEmailRetryAt) > Date.now() + 6 * 86400_000);
  cases.none = { from: "Late Person <late@example.test>", subject: "Finally indexed" };
  await retryNow("none");
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  const complete = await reload("none");
  assert.equal(complete.source_projection.subject, "Finally indexed");
  assert.ok(complete.source_projection.ghlEmailObservedAt);
  assert.equal(complete.source_projection.ghlEmailRetryAt, undefined);
  assert.equal(complete.source_projection.ghlEmailRetryStep, undefined);
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  assert.deepEqual(await reload("none"), complete);

  const duplicateFrom = [{ name: "From", value: "jo@example.test" }, { name: "FROM", value: "jo@example.test" }];
  assert.equal(ghlEmailHeaders({ headers: duplicateFrom }).senderAddress, undefined);
  assert.equal(ghlEmailHeaders({ from: { email: "jo@example.test", address: "other@example.test" } }).senderAddress, undefined);
  assert.equal(ghlEmailHeaders({ from: "First, Second <jo@example.test>" }).senderAddress, undefined);
  assert.equal(ghlEmailHeaders({ from: '"Lee, Jo" <jo@example.test>' }).senderName, "Lee, Jo");
  assert.equal(ghlEmailHeaders({ from: "JO@example.test", headers: [duplicateFrom[0]] }).senderAddress, "jo@example.test");
  assert.equal(ghlEmailHeaders({ headers: [{name:"Subject", value:"One"}, {name:"Subject", value:"Two"}] }).subject, undefined);
  // Also recover incomplete projections stamped by the previous worker. Even a known ID must not
  // override a malformed sender envelope.
  await query(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_projection)
    VALUES ('ghl:fixture','message:duplicate','email','thread','Hello','{"ghlEmailObservedAt":"2020-01-01T00:00:00.000Z"}')`);
  cases.duplicate = { contactId: "provider-jo", headers: duplicateFrom };
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true });
  const duplicate = await reload("duplicate");
  assert.equal(duplicate.contact_id, null);
  assert.equal(duplicate.source_projection.senderAddress, undefined);
  assert.equal(duplicate.source_projection.ghlEmailObservedAt, undefined);
  assert.ok(duplicate.source_projection.ghlEmailRetryAt);
  console.log("PASS bounded retries, later enrichment, legacy partial observations and duplicate sender refusal");
  const { storeUnknownSenderMessage } = await import("../server/services/communications/unknown-sender");
  const payload = { messageId: "fresh", locationId: "fixture", conversationId: "thread", direction: "inbound",
    meta: { email: { from: '"New Person" <new@example.test>', subject: "New inquiry" } }, body: "Hello!" };
  await storeUnknownSenderMessage({ locationId: "fixture", payload, channel: "email", state: "not_found" });
  const fresh = (await detail("fresh")).body;
  assert.deepEqual([fresh.senderName, fresh.senderAddress, fresh.subject], ["New Person", "new@example.test", "New inquiry"]);
  const { recordCanonicalInboundMessageEventOnce } = await import("../server/services/ghl-inbound-effects");
  await recordCanonicalInboundMessageEventOnce({ payload: { ...payload, messageId: "canonical" }, ghlMessageId: "canonical",
    contactId: contact.id, channel: "email", status: "received", body: "Fresh inbound" });
  const [saved] = await query("SELECT source_projection FROM inbox_items WHERE source_namespace='canonical:local' AND source_body='Fresh inbound'");
  assert.equal(saved.source_projection.sender, "New Person <new@example.test>");
  assert.equal(saved.source_projection.subject, "New inquiry");
  // A competing contact appearing during a read and a restricted message must both remain unlinked.
  await query(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_projection)
    VALUES ('ghl:fixture','message:private','email','thread','Private question','{"visibility":"Restricted"}'),
      ('ghl:fixture','message:competing','email','thread','Another question',null)`);
  await repairGhlInboxEmails(h.pool, { ...opts, apply: true, read: async path => {
    if (path.endsWith("/competing")) {
      await query("INSERT INTO contacts(first_name,last_name,phone,email,record_class) VALUES('Second','Jo','+15555550126','jo@example.test','production')");
    }
    return read(path);
  }});
  for (const row of await query("SELECT * FROM inbox_items WHERE source_item_id IN ('message:private','message:competing')")) {
    assert.equal(row.contact_id, null);
    assert.equal(row.source_projection.sender, "Jo Lee");
  }
  assert.notEqual((await detail("private","manager")).status, 200);
  assert.equal(ghlEmailHeaders({ from: "other@example.test", emailFrom: "jo@example.test" }).senderAddress, undefined);
  assert.equal(ghlEmailHeaders({ headers: [{ name: "From", value: "Jo <jo@example.test>" }] }).senderName, "Jo");
  for (const key of ["fromEmail", "emailFrom"]) {
    assert.equal(ghlEmailHeaders({ from: "a@example.test", meta: { email: { [key]: "b@example.test" } } }).senderAddress, undefined);
  }
  const [base] = await query("SELECT max(id) AS id FROM inbox_items");
  const parents = ["single", "consensus", "many", "wrongChild", "outbound", "forbidden"];
  for (const key of parents) await query(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body)
    VALUES ('ghl:fixture',$1,'email',$2,'Message')`, ["message:" + key, "conv-" + key]);
  const paths: string[] = [];
  const repaired = await repairGhlInboxEmails(h.pool, { ...opts, apply:true, afterId:base.id, read:async path => {
    paths.push(path);
    const key = path.split("/").at(-1)!;
    if (parents.includes(key)) throw Object.assign(Error("detail unavailable"), { status: key === "forbidden" ? 403 : 400 });
    if (["first","second","one","two","three"].includes(key)) {
      const thread = ["first","second"].includes(key)?"many":"consensus";
      return {emailMessage:{id:key, locationId:"fixture", contactId:"provider-late", conversationId:"conv-"+thread,
        threadId:thread,direction:key==="three"?"outbound":"inbound",
        subject:key==="second"?"Different":"Original",from:key==="three"?"staff@example.test":"pat@example.test"}};
    }
    if (key.startsWith("child-")) {
      const parent = key.slice(6);
      return {emailMessage:{id:key, locationId:"fixture", contactId:"provider-late", conversationId:"conv-" + parent,
        threadId:parent === "wrongChild" ? "wrong" : parent, direction:parent === "outbound" ? "outbound" : "inbound",
        subject:"Verified occurrence", from:"real@example.test"}};
    }
    const conv = path.split("/")[2];
    const id = conv.slice(5);
    return {messages:{messages:[{id,locationId:"fixture",conversationId:conv,contactId:"provider-late",messageType:"TYPE_EMAIL",
      subject:"Thread summary",meta:{email:{messageIds:id === "consensus" ? ["one","two","three"] : id === "many" ? ["first","second"] : ["child-" + id]}}}]}};
  }});
  assert.deepEqual([repaired.updated, repaired.skipped, repaired.failed, repaired.linked], [2,3,1,0]);
  assert.equal((await reload("single")).source_projection.subject, "Verified occurrence");
  assert.equal((await reload("single")).source_projection.ghlEmailOccurrenceId, "child-single");
  assert.equal(paths.some(p => p.includes("conv-forbidden")), false);
  assert.equal((await reload("consensus")).source_projection.senderAddress,"pat@example.test");
  assert.equal((await reload("consensus")).source_projection.subject,"Original");
  assert.equal((await reload("consensus")).source_projection.ghlEmailThreadId,"consensus");
  assert.equal((await reload("consensus")).source_projection.ghlEmailOccurrenceId,undefined);
  assert.equal((await reload("consensus")).contact_id,null);
  for (const id of parents.slice(2)) assert.equal((await reload(id)).source_projection, null);
  // Load a legacy audit observation without a projection, never a similarly timed event or a private mailbox.
  for (const [provider, emailSubject, expected] of [["smtp","Original subject","Original subject"],["smtp",null,"Canonical subject"],["gmail","Private",null]]) {
    const [event] = await query(`INSERT INTO communication_events(contact_id,direction,channel,provider,subject,status)
      VALUES ($1,'inbound','email',$2,'Canonical subject','received') RETURNING id`,[contact.id,provider]);
    const [audit] = await query(`INSERT INTO audit_logs(action,entity_type,entity_id,details)
      VALUES ('email_inbound','contact',$1,$2) RETURNING id`, [contact.id,{channel:"email",communicationEventId:event.id,subject:emailSubject,snippet:"Read the reply"}]);
    const source = "email:" + audit.id;
    await query("UPDATE inbox_items SET source_projection=null WHERE source_namespace='audit:local' AND source_item_id=$1",[source]);
    const key = "audit:local::" + source;
    const loaded = await h.request("admin","GET","/api/inbox/items/" + encodeURIComponent(key));
    assert.equal(loaded.status,200);
    assert.equal(loaded.body.subject, expected);
    const feed = await h.request("admin","GET","/api/inbox/items?channel=email");
    assert.equal(feed.body.items.find((i:any) => i.id === key).subject, expected ?? "");
  }
  console.log("PASS HTTP 400 singleton recovery, grouped and foreign-child refusal, scoped local audit and canonical subjects");
  await assert.rejects(repairGhlInboxEmails(h.pool, { ...opts, apply: true, limit: 1, read: async () => {
    await query("UPDATE crm_communication_accounts SET version=version+1,state='closed' WHERE account_id='fixture'");
    return { id: "failed", locationId: "fixture", conversationId: "thread", direction: "inbound", subject: "Must not save" };
  }}), /GHL_INBOX_ACCOUNT_CHANGED/);
  assert.equal((await query("SELECT source_projection FROM inbox_items WHERE source_item_id='message:failed'"))[0].source_projection, null);
  assert.equal(h.externalCalls(), 0);
  assert.equal((await query("SELECT count(*)::int AS n FROM outbound_send_log"))[0].n, 0);
  console.log("PASS HighLevel email preview, replay, exact identity, permissions, work state, opt-outs, list, detail, unified and webhook capture");
} finally { await h.close(); }
