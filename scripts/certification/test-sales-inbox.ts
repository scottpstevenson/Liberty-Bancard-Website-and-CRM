import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
  SFP_COLD_SMTP_HOST: "mailforge.fixture.test",
  SFP_COLD_SMTP_FROM: account,
  SFP_COLD_SMTP_USER: account,
  SFP_COLD_SMTP_PASS: "disposable-fixture-only",
  SFP_COLD_SMTP_PORT: "465",
  SFP_COLD_ACCOUNT_CAP_ONLY_FOR: account,
});

const { pool } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const { registerSalesInboxRoutes } = await import("../../server/routes/sales-inbox");
const { registerSentEmailRoutes } = await import("../../server/routes/sent-email");
const { recordSfpMailforgeBounce, recordSfpMailforgeReply } = await import("../../server/services/sfp-sales-reply");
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
ImapFlow.prototype.search = async () => [1];
ImapFlow.prototype.fetchAll = async () => [{ seq: 1, ...fixture }];
ImapFlow.prototype.fetchOne = async () => ({ seq: 1, ...fixture });
ImapFlow.prototype.download = async () => ({ meta: {}, content: Readable.from(["Plain fixture text."]) });
ImapFlow.prototype.close = () => {};
nodemailer.createTransport = ((options: any) => {
  assert.equal(options.host, "mailforge.fixture.test");
  assert.equal(options.secure, true);
  assert.equal(options.auth.user, account);
  return {
    sendMail: async (envelope: typeof wire[number]) => {
      wire.push(envelope);
      return { messageId: envelope.messageId, accepted: [envelope.to] };
    },
  };
}) as typeof nodemailer.createTransport;

const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  const role = req.headers["x-test-role"];
  req.isAuthenticated = () => !!role;
  req.user = role ? { id: "sales-inbox-cert", role } : undefined;
  next();
});
registerSalesInboxRoutes(app);
registerSentEmailRoutes(app);
const server = http.createServer(app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as { port: number }).port;
async function call(path: string, role: string | null, body?: object) {
  const headers = { ...(role ? { "x-test-role": role } : {}), ...(body ? { "Content-Type": "application/json" } : {}) };
  const result = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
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
  const reply = { requestId: randomUUID(), action: "reply", body: "<b>Plain reply</b>" };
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
  assert.equal((await call("/api/inbox/sent-email?search=statement", "manager")).data.items.length, 0);

  const prospect = "reply@fixture.test";
  const contact = (await pool.query(`INSERT INTO contacts(first_name,last_name,email,phone)
    VALUES ('Reply','Fixture',$1,'+12025550151') RETURNING id`, [prospect])).rows[0].id;
  const outboundId = "<known-manual-outbound@meetlibertybancard.com>";
  await pool.query(`INSERT INTO outbound_send_log (idempotency_key, contact_id, channel, from_address,
    to_address, subject, provider_message_id, status, sent_at)
    VALUES ('sales-inbox:reply-fixture',$1,'email_smtp',$2,$3,'Follow-up test',$4,'sent',now()-interval '1 minute')`,
  [contact, account, prospect, outboundId]);
  const replyHeaders = imapMessageMetadata(Buffer.from(`From: ${prospect}\r\nIn-Reply-To: ${outboundId}\r\nSubject: Re: Follow-up test\r\n`));
  assert.equal(await recordSfpMailforgeReply(account, {
    providerMessageId: "1:2", threadId: null, receivedAt: new Date(), headers: replyHeaders, recipientHeaders: [],
  }, new Date()), "applied");
  const replied = await call("/api/inbox/sent-email?search=follow-up&status=replied", "admin");
  assert.equal(replied.status, 200);
  assert.equal(replied.data.items.length, 1);
  assert.ok(replied.data.items[0].repliedAt);
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("PASS Sales inbox, reply and forward receipts, access, tracking, pauses and shared 200/day cap");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
}
