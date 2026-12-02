import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { gmail_v1 } from "googleapis";
import { SCOTT_GMAIL_ADDRESS, SCOTT_GMAIL_PATH } from "../../shared/scott-gmail";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Scott Gmail inbox HTTP certification" });
applyCertificationProviderDenyBoundary({ fatal: true });

const { pool } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const { registerScottGmailRoutes } = await import("../../server/routes/scott-gmail");
const { registerSentEmailRoutes } = await import("../../server/routes/sent-email");
const { buildGmailMime } = await import("../../server/services/gmail-mime");
const { evaluateContactability } = await import("../../server/services/contactability");
const { default: express } = await import("express");
const address = "unlinked-fixture@libertybancard.com";
const message: gmail_v1.Schema$Message = {
  id: "message1", threadId: "thread1", internalDate: "1764000000000", labelIds: ["INBOX", "UNREAD"],
  snippet: "Inbox fixture",
  payload: { mimeType: "multipart/mixed", headers: [
    { name: "From", value: "Staff fixture <" + address + ">" },
    { name: "Subject", value: "Staff Gmail test" },
    { name: "Message-ID", value: "<test+incoming@fixture.test>" },
    { name: "References", value: "<earlier@fixture.test>" },
  ], parts: [
    { mimeType: "text/html", body: { data: Buffer.from('<p>Plain preview.</p><img src="https://example.invalid/pixel">').toString("base64url") } },
    { mimeType: "text/plain", filename: "staff.txt", body: { data: Buffer.from("Attachment contents.").toString("base64url") } },
  ] },
};

let account = SCOTT_GMAIL_ADDRESS;
let profile = SCOTT_GMAIL_ADDRESS;
let profileChecks = 0;
let sends = 0;
let lastList: gmail_v1.Params$Resource$Users$Messages$List | undefined;
const gmail = { users: {
  getProfile: async () => { profileChecks++; return { data: { emailAddress: profile } }; },
  messages: {
    list: async (params: gmail_v1.Params$Resource$Users$Messages$List) => {
      lastList = params;
      return { data: { messages: [{ id: message.id }, { id: "removed" }], nextPageToken: "page2" } };
    },
    get: async ({ id }: gmail_v1.Params$Resource$Users$Messages$Get) => {
      if (id !== message.id) throw Object.assign(new Error("Missing fixture"), { response: { status: 404 } });
      return { data: message };
    },
  },
} } as unknown as gmail_v1.Gmail;

const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  const actor = req.headers["x-test-actor"];
  req.isAuthenticated = () => !!actor;
  req.user = actor ? { id: actor, role: actor === "manager" ? "manager" : "admin", authEpoch: 0, accountVersion: 1 } : undefined;
  next();
});
registerScottGmailRoutes(app, {
  getReader: async () => ({ ok: true, account, gmail }),
  send: async input => {
    sends++;
    assert.equal(input.to, address);
    assert.equal(input.from, SCOTT_GMAIL_ADDRESS);
    assert.equal(input.subject, "Re: Staff Gmail test");
    assert.equal(input.commercialPurpose, "transactional_response");
    assert.equal(input.inboxReply?.account, SCOTT_GMAIL_ADDRESS);
    assert.equal(input.inboxReply?.threadId, "thread1");
    const { mime } = buildGmailMime({
      from: input.from!, to: input.to, subject: input.subject, html: input.html, text: input.text,
      messageId: "<outgoing@fixture.test>", inReplyTo: input.inboxReply?.inReplyTo, references: input.inboxReply?.references,
    });
    assert.match(mime, /\r\nIn-Reply-To: <test\+incoming@fixture.test>\r\n/);
    assert.match(mime, /\r\nReferences: <earlier@fixture.test>\r\n <test\+incoming@fixture.test>\r\n/);
    return { success: true, messageId: "gmail-reply", outcome: "accepted" };
  },
});
registerSentEmailRoutes(app);
const server = http.createServer(app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as { port: number }).port;
async function call(path: string, actor: string | null = "scott", body?: object) {
  const result = await fetch("http://127.0.0.1:" + port + path, {
    method: body ? "POST" : "GET",
    headers: { ...(actor ? { "x-test-actor": actor } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: result.status, cache: result.headers.get("cache-control"), data: await result.json() };
}

try {
  await pool.query("INSERT INTO users(id,email,role) VALUES ('scott',$1,'admin'),('other','other@libertybancard.com','admin')", [SCOTT_GMAIL_ADDRESS]);
  await pool.query("DELETE FROM outbound_pause_control");
  await pool.query("INSERT INTO outbound_pause_control(state,reason,epoch,actor) VALUES ('unpaused','fixture',1,'fixture')");
  assert.equal((await call(SCOTT_GMAIL_PATH, null)).status, 401);
  assert.equal((await call(SCOTT_GMAIL_PATH, "manager")).status, 403);
  assert.equal((await call(SCOTT_GMAIL_PATH, "other")).status, 403);
  assert.equal(profileChecks, 0);
  account = "other@libertybancard.com";
  assert.equal((await call(SCOTT_GMAIL_PATH)).status, 503);
  account = SCOTT_GMAIL_ADDRESS;
  profile = "other@libertybancard.com";
  assert.equal((await call(SCOTT_GMAIL_PATH)).status, 503);
  profile = SCOTT_GMAIL_ADDRESS;

  const first = await call(SCOTT_GMAIL_PATH);
  assert.equal(first.status, 200);
  assert.equal(first.cache, "private, no-store");
  assert.deepEqual(lastList?.labelIds, ["INBOX"]);
  assert.equal(first.data.items.length, 1);
  assert.equal(first.data.items[0].subject, "Staff Gmail test");
  assert.equal(first.data.items[0].unread, true);
  assert.equal(first.data.nextPage, "page2");
  assert.equal((await call(SCOTT_GMAIL_PATH + "?q=in%3Aanywhere+fixture&page=page2")).status, 200);
  assert.equal(lastList?.q, "in:anywhere fixture");
  assert.equal(lastList?.pageToken, "page2");
  assert.equal(lastList?.includeSpamTrash, true);
  assert.equal(lastList?.labelIds, undefined);

  const path = SCOTT_GMAIL_PATH + "/message1";
  const detail = await call(path);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.body, "Plain preview.");
  assert.deepEqual(detail.data.attachments, ["staff.txt"]);
  assert.equal(detail.data.replyTo, address);
  assert.match(detail.data.gmailUrl, /#all\/thread1$/);
  assert.equal((await call(SCOTT_GMAIL_PATH + "/removed")).status, 404);
  const request = { requestId: randomUUID(), body: "Staff Gmail reply" };
  const reply = (data: object = request) => call(path + "/reply", "scott", data);
  assert.equal((await reply({ ...request, to: "override@fixture.test" })).status, 400);
  await storage.setSystemSetting("emailChannelPaused", true);
  assert.equal((await reply()).status, 409);
  assert.equal(sends, 0);
  await storage.setSystemSetting("emailChannelPaused", false);
  const accepted = await reply();
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  assert.equal((await reply()).status, 200);
  assert.equal(sends, 1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM contacts WHERE email = $1", [address])).rows[0].n, 0);
  const receipt = (await pool.query("SELECT to_address, subject, status FROM outbound_send_log WHERE idempotency_key LIKE 'scott-gmail:%'")).rows[0];
  assert.deepEqual(receipt, { to_address: "", subject: null, status: "sent" });

  const contactId = (await pool.query(`
    INSERT INTO contacts (first_name, last_name, email, phone, record_class, email_status)
    VALUES ('Staff', 'Fixture', $1, '+12025550150', 'production', 'unvalidated') RETURNING id
  `, [address])).rows[0].id;
  const outreach = await evaluateContactability({ contactId, channel: "email", campaignType: "manual_reply", mode: "enforcement" });
  assert.equal(outreach.allowed, false);
  assert.equal(outreach.reason, "Email channel blocked — email status: unvalidated");
  const trackedContactReply = { ...request, requestId: randomUUID() };
  assert.equal((await reply(trackedContactReply)).status, 200);
  assert.equal((await reply(trackedContactReply)).status, 200);
  assert.equal(sends, 2);
  assert.equal((await pool.query("SELECT email_status FROM contacts WHERE id=$1", [contactId])).rows[0].email_status, "unvalidated");

  await pool.query("UPDATE contacts SET opted_out_email=TRUE WHERE id=$1", [contactId]);
  assert.equal((await reply({ ...request, requestId: randomUUID() })).status, 409);
  await pool.query("UPDATE contacts SET opted_out_email=FALSE,email_status='bounced' WHERE id=$1", [contactId]);
  assert.equal((await reply({ ...request, requestId: randomUUID() })).status, 409);
  await pool.query("UPDATE contacts SET email_status='unvalidated' WHERE id=$1", [contactId]);
  message.payload!.headers![0].value = "Different sender <different@fixture.test>";
  message.payload!.headers!.push({ name: "Reply-To", value: address });
  assert.equal((await reply({ ...request, requestId: randomUUID() })).status, 409);
  assert.equal(sends, 2);

  assert.equal((await call("/api/inbox/sent-email")).data.items.length, 0);
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("Scott Gmail HTTP, access, MIME, reply idempotency, privacy and pause checks passed.");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
}
