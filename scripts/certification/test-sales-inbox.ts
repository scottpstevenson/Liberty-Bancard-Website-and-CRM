import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import http from "node:http";
import { Readable } from "node:stream";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Sales inbox HTTP certification" });
applyCertificationProviderDenyBoundary({ fatal: true });

const account = "sales@meetlibertybancard.com";
const staff = "sales-inbox-fixture@libertybancard.com";
const forwardTo = "sales-inbox-forward@libertybancard.com";
const sender = "<staff-inbound@fixture.test>";
Object.assign(process.env, {
  SFP_COLD_IMAP_HOST: "mailforge.fixture.test",
  SFP_COLD_SMTP_HOST: "core.thecentralunity.com",
  SFP_COLD_SMTP_FROM: account,
  SFP_COLD_SMTP_USER: account,
  SFP_COLD_SMTP_PASS: "disposable-fixture-only",
  SFP_COLD_SMTP_PORT: "465",
  SFP_COLD_ACCOUNT_CAP_ONLY_FOR: account,
  EMAIL_ENGAGEMENT_TRACKING_ENABLED: "true",
  EMAIL_ENGAGEMENT_TRACKING_SECRET: "local-fixture-email-engagement-key-no-live-access",
});

const { pool } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const { registerSalesInboxRoutes } = await import("../../server/routes/sales-inbox");
const { registerInboxOwnershipRoutes } = await import("../../server/routes/inbox-ownership");
const { registerEmailEngagementRoutes, registerSentEmailRoutes } = await import("../../server/routes/sent-email");
const { addEmailEngagement } = await import("../../server/services/email-engagement");
const { createSecurityMiddleware } = await import("../../server/lib/security");
const { recordSfpMailforgeBounce, recordSfpMailforgeReply, recordSfpSalesReply } = await import("../../server/services/sfp-sales-reply");
const { pollSalesImapOnce, salesImapReaderReady } = await import("../../server/services/sfp-sales-imap-reader");
const { imapMessageMetadata } = await import("../../server/services/sfp-imap-message");
const { ImapFlow } = await import("imapflow");
const { default: nodemailer } = await import("nodemailer");
const { default: express } = await import("express");

let imapReads = 0;
let wire: Array<{ from: string; to: string; subject: string; html: string; text: string; messageId: string; inReplyTo?: string }> = [];
const fixture = {
  uid: 1, envelope: { from: [{ name: "Staff fixture", address: staff }], subject: "Fixture statement question", messageId: sender },
  flags: new Set(), internalDate: new Date(),
  headers: Buffer.from(`From: ${staff}\r\nMessage-ID: ${sender}\r\nContent-Type: text/plain\r\n`),
  bodyStructure: { type: "text/plain" },
};
ImapFlow.prototype.connect = async () => { imapReads++; };
ImapFlow.prototype.getMailboxLock = async function (path, options) {
  assert.equal(path, "INBOX");
  assert.equal(options?.readOnly, true);
  Object.assign(this, { mailbox: { uidValidity: 1n, uidNext: 2 } });
  return { path, release() {} };
};
ImapFlow.prototype.search = async query => query.body ? [] : [1];
ImapFlow.prototype.fetchAll = async () => [{ seq: 1, ...fixture }];
ImapFlow.prototype.fetchOne = async () => ({ seq: 1, ...fixture });
ImapFlow.prototype.download = async () => ({ meta: {}, content: Readable.from(["Plain fixture text."]) });
ImapFlow.prototype.close = () => {};
nodemailer.createTransport = ((options: any) => {
  assert.equal(options.host, "core.thecentralunity.com");
  assert.equal(options.port, 587, "The saved 465 setting still uses required STARTTLS");
  assert.equal(options.requireTLS, true);
  assert.equal(options.auth.user, account);
  return {
    sendMail: async (envelope: typeof wire[number]) => {
      wire.push(envelope);
      const response = envelope.inReplyTo ? "250 2.0.0 Ok: queued as 4kSalesReply" : "250 2.0.0 Accepted";
      return { messageId: envelope.messageId, accepted: [envelope.to], response };
    },
  };
}) as typeof nodemailer.createTransport;

const app = express();
app.use(createSecurityMiddleware(["https://libertybancard.com"], "production").helmet);
app.use(express.json());
app.use((req: any, _res, next) => {
  const role = req.headers["x-test-role"];
  req.isAuthenticated = () => !!role;
  req.user = role ? { id: "sales-inbox-cert", role, authEpoch: 0, accountVersion: 1 } : undefined;
  next();
});
registerEmailEngagementRoutes(app);
registerSalesInboxRoutes(app);
registerSentEmailRoutes(app);
registerInboxOwnershipRoutes(app);
const server = http.createServer(app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as { port: number }).port;
async function call(path: string, role: string | null, body?: object, method = body ? "POST" : "GET") {
  const headers = { ...(role ? { "x-test-role": role } : {}), ...(body ? { "Content-Type": "application/json" } : {}) };
  const result = await fetch(`http://127.0.0.1:${port}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: result.status, data: await result.json() };
}

try {
  await pool.query("DELETE FROM outbound_pause_control");
  await pool.query("INSERT INTO outbound_pause_control(state,reason,epoch,actor) VALUES ('unpaused','fixture',1,'fixture')");
  await storage.setSystemSetting("outboundDailyEmailCap", 200);
  await pool.query(`INSERT INTO sending_identities (label,domain,email_address,is_active,warmup_status)
    VALUES ('Sales fixture','meetlibertybancard.com',$1,TRUE,'warm')`, [account]);
  await pool.query(`INSERT INTO outbound_send_counters (date,channel,scope,count) VALUES
    ((now() AT TIME ZONE 'UTC')::date,'email','cold_outreach',198)`);
  await pool.query("INSERT INTO users(id,email,role) VALUES ('sales-inbox-cert',$1,'admin')", [staff]);
  const staffContact = (await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,email_status)
    VALUES ('Staff','Fixture',$1,'+12025550150','production','unvalidated') RETURNING id`, [staff])).rows[0].id;

  assert.equal((await call("/api/inbox/sales", null)).status, 401);
  assert.equal((await call("/api/inbox/sales", "manager")).status, 403);
  assert.equal(imapReads, 0);
  const list = await call("/api/inbox/sales?search=fixture", "admin");
  assert.equal(list.status, 200);
  assert.equal(list.data.items[0].subject, fixture.envelope.subject);
  assert.equal(list.data.items[0].messageId, undefined);
  assert.equal((await call("/api/inbox/sales/2%3A1", "admin")).status, 409);
  assert.equal((await call("/api/inbox/sales/1%3A1", "admin")).data.body, "Plain fixture text.");

  const send = (body: object) => call("/api/inbox/sales/1%3A1/send", "admin", body);
  const reply = { requestId: randomUUID(), action: "reply", body: "<b>Plain reply</b>\nBook at https://libertybancard.com/book." };
  assert.equal((await send({ ...reply, to: "override@example.test" })).status, 400);
  assert.equal((await send(reply)).status, 409, "An unverified staff account cannot use the self-reply path");
  await pool.query("UPDATE users SET email_verified=now() WHERE id='sales-inbox-cert'");
  await pool.query("UPDATE contacts SET opted_out_email=TRUE WHERE id=$1", [staffContact]);
  assert.equal((await send(reply)).status, 409, "Staff self-replies still honor opt-outs");
  await pool.query("UPDATE contacts SET opted_out_email=FALSE WHERE id=$1", [staffContact]);
  await storage.setSystemSetting("emailChannelPaused", true);
  assert.equal((await send(reply)).status, 409);
  await storage.setSystemSetting("emailChannelPaused", false);
  assert.equal(wire.length, 0);

  const sentReply = await send(reply);
  assert.equal(sentReply.status, 200, JSON.stringify(sentReply.data));
  assert.equal((await send(reply)).data.receiptId, sentReply.data.receiptId);
  assert.equal(wire.length, 1);
  assert.match(wire[0].from, /Liberty Bancard Sales/);
  assert.equal(wire[0].to, staff);
  assert.equal(wire[0].inReplyTo, sender);
  assert.equal(wire[0].subject, "Re: Fixture statement question");
  assert.match(wire[0].html, /&lt;b&gt;Plain reply&lt;\/b&gt;/);
  const threadPath = "/api/inbox/sales/1%3A1/conversation";
  assert.equal((await call(threadPath,"manager")).status,403);
  const thread = await call(threadPath,"admin");
  assert.equal(thread.status,200,JSON.stringify(thread.data));
  assert.equal(thread.data.messages.length,2);
  assert.ok(thread.data.messages.some((m:any)=>m.body.includes("Plain reply")));
  const replyContent = `/api/inbox/sent-email/${sentReply.data.receiptId}/content`;
  assert.equal((await call(replyContent, null)).status, 401);
  assert.equal((await call(replyContent, "manager")).status, 404);
  assert.deepEqual((await call(replyContent, "admin")).data, {
    content: { html: wire[0].html, text: wire[0].text },
    smtpReceipt: { route: { host: "core.thecentralunity.com", port: 587, tls: "STARTTLS" }, response: "250 2.0.0 Ok: queued as 4kSalesReply", queueId: "4kSalesReply" },
  });
  const pixel = wire[0].html.match(/src="([^"]+\/email-engagement\/open\/[^"]+)"/)?.[1];
  const click = wire[0].html.match(/href="([^"]+\/email-engagement\/click\/[^"]+)"/)?.[1];
  assert.ok(pixel && click);
  const visit = (url: string, options?: RequestInit) => fetch(
    'http://127.0.0.1:' + port + new URL(url).pathname, { redirect: "manual", ...options },
  );
  assert.equal((await visit(pixel, { method: "HEAD" })).status, 200);
  assert.equal((await visit(pixel, { headers: { "Sec-Purpose": "prefetch" } })).status, 200);
  assert.equal((await visit(click, { headers: { "Sec-Purpose": "prefetch" } })).status, 302);
  assert.equal((await pool.query("SELECT count(*)::int as n FROM email_engagement_signals")).rows[0].n, 0);
  const pixelResponse = await visit(pixel);
  assert.equal(pixelResponse.headers.get("content-type"), "image/gif");
  assert.equal(pixelResponse.headers.get("cross-origin-resource-policy"), "cross-origin");
  assert.equal((await visit(click)).headers.get("location"), "https://libertybancard.com/book");
  await visit(pixel);
  await visit(click);
  const invalidTarget = Buffer.from("//example.test/other").toString("base64url");
  assert.equal((await visit(click.replace(/\/[^/]+$/, "/" + invalidTarget))).status, 404);
  assert.equal((await pool.query("SELECT count(*)::int as n FROM email_engagement_signals")).rows[0].n, 2);
  const clicked = await call("/api/inbox/sent-email?status=clicked", "admin");
  assert.equal(clicked.data.items[0].id, sentReply.data.receiptId);
  assert.ok(clicked.data.items[0].openedAt && clicked.data.items[0].clickedAt);
  assert.equal(clicked.data.items[0].content, undefined, "The paginated list excludes saved bodies");
  assert.equal(clicked.data.items[0].smtpReceipt, undefined, "The list excludes SMTP diagnostics");

  const staffCopy = { html: "<p>Isolated staff test</p>", text: "Isolated staff test" };
  const occurrence = randomUUID();
  const testReceipt = (await pool.query<{ id: number }>(`
    INSERT INTO sfp_seed_sent_emails (occurrence_id, recipient, sender, subject, step, sent_at, content)
    VALUES ($1, $2, $3, 'Isolated staff test', 1, now(), $4) RETURNING id
  `, [occurrence, staff, account, staffCopy])).rows[0].id;
  const testList = await call("/api/inbox/sent-email?search=Isolated", "admin");
  assert.equal(testList.data.items[0].source, "seed");
  assert.equal(testList.data.items[0].groupName, "SFP staff test");
  assert.equal(testList.data.items[0].deliveredAt, null, "A staff test's acceptance does not confirm delivery");
  assert.equal(testList.data.items[0].content, undefined);
  assert.ok(Date.parse(testList.data.items[0].sentAt));
  const { hashSeedMailbox, seedReceiptKey } = await import("../../server/services/sfp-seed-authority");
  const { finalDsnFailures } = await import("../../server/services/sfp-imap-message");
  const messageId = "<staff-delivery@meetlibertybancard.com>";
  const receiptKey = seedReceiptKey(randomUUID());
  await pool.query("INSERT INTO system_settings(key,value) VALUES($1,$2::jsonb)", [receiptKey, JSON.stringify({
    occurrenceId: occurrence, state: "sent", fromAddress: account, messageId, mailboxHash: hashSeedMailbox(staff),
  })]);
  const [dsn] = finalDsnFailures(Buffer.from(`Reporting-MTA: dns; fixture.test\r\n\r\nFinal-Recipient: rfc822;${staff}\r\nAction: failed\r\nStatus: 5.0.0\r\nDiagnostic-Code: smtp; 554 5.7.1 [HM08] Message rejected due to local policy`),
    Buffer.from(`From: Liberty Bancard Sales <${account}>\r\nMessage-ID: ${messageId}\r\n\r\n`));
  const event = { ...dsn, receivedAt: new Date(Date.now() + 1000) };
  assert.equal(await recordSfpMailforgeBounce({ ...event, recipient: forwardTo }), "ignored");
  assert.equal(await recordSfpMailforgeBounce({ ...event, messageId: "<other@fixture.test>" }), "ignored");
  assert.equal(await recordSfpMailforgeBounce({ ...event, sender: forwardTo }), "ignored");
  assert.equal(await recordSfpMailforgeBounce({ ...event, status: "4.2.0" }), "ignored");
  assert.equal(await recordSfpMailforgeBounce(event), "applied");
  assert.equal(await recordSfpMailforgeBounce(event), "duplicate");
  const failedTest = (await call("/api/inbox/sent-email?search=Isolated&status=bounced", "admin")).data.items;
  assert.equal(failedTest.length, 1);
  assert.equal(failedTest[0].status, "bounced");
  assert.equal(failedTest[0].rejection, "554 5.7.1 HM08");
  assert.equal(failedTest[0].sentAt, testList.data.items[0].sentAt);
  assert.equal(failedTest[0].bouncedAt, event.receivedAt.toISOString());
  assert.equal((await pool.query("SELECT value FROM system_settings WHERE key=$1", [receiptKey])).rows[0].value.rejection, "554 5.7.1 HM08");
  const staffContent = `/api/inbox/sent-email/${testReceipt}/content?source=seed`;
  assert.deepEqual((await call(staffContent, "admin")).data, { content: staffCopy, smtpReceipt: null });
  assert.equal((await call(staffContent, "manager")).status, 404);
  assert.deepEqual((await call("/api/inbox/sent-email?search=Isolated", "manager")).data.items, []);

  const campaignId = (await pool.query(`INSERT INTO outbound_messages (to_email, subject, channel, status)
    VALUES ('campaign@fixture.test', 'Campaign tracking fixture', 'email', 'queued') RETURNING id`)).rows[0].id;
  const campaign = addEmailEngagement({
    html: '<a href="https://libertybancard.com/upload-statement?utm_source=email">Review</a>'
      + '<a href="https://libertybancard.com/unsubscribe?t=fixture">Unsubscribe</a>'
      + '<a href="https://libertybancard.com/activate-portal#token=fixture">Activate</a>',
    text: "Review: https://libertybancard.com/upload-statement?utm_source=email",
  }, { source: "campaign", id: campaignId });
  const campaignClick = campaign.html.match(/href="([^"]+\/email-engagement\/click\/[^"]+)"/)?.[1];
  assert.ok(campaignClick && campaign.text?.includes(campaignClick));
  assert.match(campaign.html, /href="https:\/\/libertybancard\.com\/unsubscribe\?t=fixture"/);
  assert.match(campaign.html, /href="https:\/\/libertybancard\.com\/activate-portal#token=fixture"/);
  await visit(campaignClick);
  assert.deepEqual((await call("/api/inbox/sent-email?status=clicked&search=Campaign", "admin")).data.items, []);
  await pool.query("UPDATE outbound_messages SET status='sent', sent_at=now() AT TIME ZONE 'UTC' WHERE id=$1", [campaignId]);
  assert.equal((await visit(campaignClick)).headers.get("location"), "https://libertybancard.com/upload-statement?utm_source=email");
  const [clickedCampaign] = (await call("/api/inbox/sent-email?status=clicked&search=Campaign", "admin")).data.items;
  assert.equal(clickedCampaign.source, "campaign");
  assert.equal(clickedCampaign.id, campaignId);
  assert.ok(clickedCampaign.clickedAt);

  const forward = { requestId: randomUUID(), action: "forward", body: "Please see below", to: forwardTo };
  const sentForward = await send(forward);
  assert.equal(sentForward.status, 200, JSON.stringify(sentForward.data));
  assert.equal(wire[1].subject, "Fwd: Fixture statement question");
  assert.match(wire[1].text, /Plain fixture text\./);
  assert.equal(wire[1].inReplyTo, undefined);
  assert.equal((await send({ ...forward, requestId: randomUUID() })).status, 409);
  assert.equal(wire.length, 2);
  assert.equal((await pool.query(`SELECT count FROM outbound_send_counters WHERE scope = 'cold_outreach'`)).rows[0].count, 200);

  assert.equal(await recordSfpMailforgeBounce({
    sender: account, recipient: forwardTo, messageId: wire[1].messageId,
    status: "5.1.1", receivedAt: new Date(Date.now() + 1000),
  }), "applied");
  const bounced = await call("/api/inbox/sent-email?search=statement&status=bounced", "admin");
  assert.equal(bounced.status, 200, JSON.stringify(bounced.data));
  assert.equal(bounced.data.items.length, 1);
  assert.equal(bounced.data.items[0].id, sentForward.data.receiptId);
  assert.ok(bounced.data.items[0].bouncedAt);
  assert.deepEqual((await call(`/api/inbox/sent-email/${sentForward.data.receiptId}/content`, "admin")).data, {
    content: { html: wire[1].html, text: wire[1].text },
    smtpReceipt: { route: { host: "core.thecentralunity.com", port: 587, tls: "STARTTLS" }, response: "250 2.0.0 Accepted", queueId: null },
  }, "A later bounce preserves the original message and acceptance response even without a queue ID");
  assert.equal((await call("/api/inbox/sent-email?search=statement", "manager")).data.items.length, 0);

  const prospect = "reply@fixture.test";
  const contact = (await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,assigned_to)
    VALUES ('Reply','Fixture',$1,'+12025550151','production','existing-fixture-owner@example.test') RETURNING id`, [prospect])).rows[0].id;
  const outboundId = "<known-manual-outbound@meetlibertybancard.com>";
  const older = await pool.query<{ id: number }>(`INSERT INTO outbound_send_log (idempotency_key, contact_id, channel, from_address,
    to_address, subject, provider_message_id, status, sent_at)
    VALUES ('sales-inbox:reply-fixture',$1,'email_smtp',$2,$3,'Follow-up test',$4,'sent',now()-interval '1 minute') RETURNING id`,
  [contact, account, prospect, outboundId]);
  assert.deepEqual((await call(`/api/inbox/sent-email/${older.rows[0].id}/content`, "admin")).data, { content: null, smtpReceipt: null });

  const rawReply = (messageId: string) => Buffer.from(`From: ${prospect}\r\nMessage-ID: <${messageId}@fixture.test>\r\nIn-Reply-To: ${outboundId}\r\nSubject: Re: Follow-up test\r\n`);
  const replyHeaders = imapMessageMetadata(rawReply("first"));
  assert.equal(await recordSfpMailforgeReply(account, {
    providerMessageId: "1:1", threadId: null, receivedAt: new Date(), headers: replyHeaders, recipientHeaders: [],
  }, new Date()), "applied");
  process.env.SFP_COLD_REPLY_GMAIL_ACCOUNT = staff;
  assert.equal(await recordSfpSalesReply(staff, {
    providerMessageId: "GmailCopy", threadId: "forwarded", receivedAt: new Date(),
    headers: replyHeaders, recipientHeaders: [account],
  }, new Date()), "duplicate", "Gmail and Mailforge share identity for the same RFC reply");
  await pool.query(`UPDATE communication_events SET external_message_id=$2, metadata=metadata #- '{sfp,messageKey}'
    WHERE contact_id=$1 AND automation_stop_reason='sfp_sales_reply'`,
    [contact, createHash("sha256").update(`sfp-mailforge_imap:${account}:1:1`).digest("hex")]);

  let folder = "";
  const second = { ...fixture, uid: 2, headers: rawReply("second"), internalDate: new Date() };
  const firstCopy = { ...fixture, headers: rawReply("first"), internalDate: new Date() };
  ImapFlow.prototype.list = async () => [
    { path: "Junk", pathAsListed: "Junk", name: "Junk", delimiter: "/", parent: [], parentPath: "", flags: new Set(), specialUse: "\\Junk", listed: true, subscribed: true },
  ];
  ImapFlow.prototype.getMailboxLock = async function (path, options) {
    assert.equal(options?.readOnly, true);
    folder = path;
    Object.assign(this, { mailbox: { uidValidity: 1n, uidNext: 3 } });
    return { path, release() {} };
  };
  ImapFlow.prototype.search = async query => query.body ? (folder === "Junk" ? [] : [2]) : [1, 2];
  ImapFlow.prototype.fetchAll = async () => folder === "Junk"
    ? [{ seq: 1, ...firstCopy }, { seq: 2, ...second }]
    : [{ seq: 1, ...firstCopy }, { seq: 2, ...second, headers: rawReply("warmup-must-not-count") }];
  const originalSearch = ImapFlow.prototype.search;
  const originalFetch = ImapFlow.prototype.fetchAll;
  const relevant = [
    { ...fixture, seq:1, uid:1, headers:rawReply("warm") },
    { ...fixture, seq:2, uid:2, headers:Buffer.from("From: postmaster@example.test\r\n") },
    { ...fixture, seq:3, uid:3, headers:Buffer.from("Auto-Submitted: auto-replied\r\n") },
    { ...fixture, seq:4, uid:4, headers:rawReply("unknown") },
  ];
  ImapFlow.prototype.search = async query => query.body ? (assert.equal(query.body,"Yvonne-wheel"),[1,2]) : [1,2,3,4];
  ImapFlow.prototype.fetchAll = async () => relevant;
  const lock = ImapFlow.prototype.getMailboxLock;
  ImapFlow.prototype.getMailboxLock = async function(path,options) {
    const result=await lock.call(this,path,options);
    Object.assign(this,{mailbox:{uidValidity:12n,uidNext:5}});
    return result;
  };
  for (const [category,expected] of Object.entries({inbox:[4],other:[4],prospect:[],bounce:[2],auto_reply:[3],warmup:[1],mail:[4,3,2],all:[4,3,2,1]})) {
    const page=await call("/api/inbox/sales?category="+category,"admin");
    assert.deepEqual(page.data.items.map((item:any)=>item.id),expected.map(id=>"12:"+id),category);
  }
  assert.deepEqual((await call("/api/inbox/sales","admin")).data.items.map((item:any)=>item.id),["12:4","12:3","12:2"],"Warm-up mail is left out unless it is asked for");
  ImapFlow.prototype.getMailboxLock=lock;
  ImapFlow.prototype.search=originalSearch;
  ImapFlow.prototype.fetchAll=originalFetch;
  const poll = await pollSalesImapOnce();
  assert.deepEqual({ status: poll.status, scanned: poll.scanned, replies: poll.replies, duplicates: poll.duplicates },
    { status: "polled", scanned: 4, replies: 1, duplicates: 2 }, "Junk and Inbox have separate cursors and share message identity");
  assert.equal(await salesImapReaderReady(), true);
  assert.equal((await pollSalesImapOnce()).scanned, 0, "Both folder cursors persist");
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM communication_events
    WHERE contact_id=$1 AND automation_stop_reason='sfp_sales_reply'`, [contact])).rows[0].n, 2,
    "Two distinct replies to the same sent email are tracked individually");
  const replied = await call("/api/inbox/sent-email?search=follow-up&status=replied", "admin");
  assert.equal(replied.status, 200);
  assert.equal(replied.data.items.length, 1);
  assert.ok(replied.data.items[0].repliedAt);
  const junkId = `j:${Buffer.from("Junk").toString("base64url")}:1:2`;
  ImapFlow.prototype.fetchOne = async uid => Number(uid) === 2 ? { seq: 2, ...second } : { seq: 1, ...firstCopy };
  const matched = await call("/api/inbox/sales?folder=junk&category=prospect","admin");
  assert.ok(matched.data.items.some((item:any)=>item.id===junkId && item.kind==="prospect"));
  await pool.query("UPDATE outbound_send_log SET to_address=$1 WHERE id=$2",[staff, older.rows[0].id]);
  const internalDetail = await call(`/api/inbox/sales/${encodeURIComponent(junkId)}`, "admin");
  assert.equal(internalDetail.data.kind, "other");
  assert.equal(internalDetail.data.workSourceKey, null);
  const staffPage = await call("/api/inbox/sales?folder=junk&category=prospect","admin");
  assert.deepEqual(staffPage.data.items, []);
  const otherPage = await call("/api/inbox/sales?folder=junk&category=other","admin");
  assert.ok(otherPage.data.items.some((item:any)=>item.id===junkId && item.kind==="other"));
  await pool.query("UPDATE outbound_send_log SET to_address=$1 WHERE id=$2",[prospect, older.rows[0].id]);
  const opened = await call(`/api/inbox/sales/${encodeURIComponent(junkId)}`, "admin");
  assert.equal(opened.status, 200);
  assert.equal(opened.data.contactId, contact);
  assert.match(opened.data.workSourceKey, /^audit:local::email:\d+$/);
  const work = `/api/inbox/items/${encodeURIComponent(opened.data.workSourceKey)}/ownership`;
  const initialWork = await call(work, "admin");
  assert.equal(initialWork.data.ownerId, null);
  const change = { commandId: randomUUID(), expectedVersion: initialWork.data.version,
    expectedActorId: "sales-inbox-cert", expectedAccountVersion: 1,
    ownerId: "sales-inbox-cert", status: "waiting" };
  assert.equal((await call(work, null, change, "PATCH")).status, 401);
  const saved = await call(work, "admin", change, "PATCH");
  assert.equal(saved.status, 200);
  assert.equal(saved.data.item.ownerId, change.ownerId);
  assert.equal((await call(work, "admin", change, "PATCH")).data.replayed, true);
  assert.equal((await call(work, "admin", { ...change, commandId: randomUUID() }, "PATCH")).status, 409);
  await call(`/api/inbox/sales/${encodeURIComponent(junkId)}`, "admin");
  assert.equal((await call(work, "admin")).data.status, "waiting");
  assert.equal((await pool.query("SELECT assigned_to FROM contacts WHERE id=$1", [contact])).rows[0].assigned_to, "existing-fixture-owner@example.test");
  assert.equal(wire.length, 2, "Assigning a reply produces no email");
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("PASS Sales inbox, reply and forward receipts, access, tracking, pauses and shared 200/day cap");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
}
