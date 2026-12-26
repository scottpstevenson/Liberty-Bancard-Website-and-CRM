/**
 * SFP operator seed-test certification (disposable PostgreSQL + local fake SMTP server only).
 *
 * Proves the seed send path end to end without any real message: the real renderer, the real SMTP service and the
 * real compliance footer/headers, against a fake mail server. Nothing leaves the machine and no provider is called.
 */
import assert from "node:assert/strict";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { SFP_TEST_COLD_FROM, startSfpColdSmtpFixture } from "./sfp-cold-smtp-fixture";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "SFP seed test certification" });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });

interface Captured { rcpt: string[]; data: string }
const captured: Captured[] = [];
let smtpMode: "ok" | "reject" | "drop" = "ok";
const smtp = net.createServer((sock) => {
  let inData = false; let buf = ""; let cur: Captured = { rcpt: [], data: "" };
  sock.on("error", () => {});
  sock.write("220 fake ESMTP\r\n");
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    for (;;) {
      if (inData) {
        const end = buf.indexOf("\r\n.\r\n");
        if (end < 0) return;
        cur.data = buf.slice(0, end); buf = buf.slice(end + 5); inData = false;
        if (smtpMode === "reject") { sock.write("554 rejected\r\n"); cur = { rcpt: [], data: "" }; continue; }
        if (smtpMode === "drop") { captured.push(cur); sock.destroy(); return; }
        captured.push(cur); cur = { rcpt: [], data: "" };
        sock.write("250 2.0.0 Ok: queued as SeedQueue123\r\n"); continue;
      }
      const nl = buf.indexOf("\r\n"); if (nl < 0) return;
      const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
      const cmd = line.toUpperCase();
      if (cmd.startsWith("EHLO")) sock.write("250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n");
      else if (cmd.startsWith("AUTH")) sock.write("235 ok\r\n");
      else if (cmd.startsWith("RCPT TO")) { cur.rcpt.push(line.toLowerCase()); sock.write("250 OK\r\n"); }
      else if (cmd === "DATA") { inData = true; sock.write("354 go\r\n"); }
      else if (cmd.startsWith("QUIT")) { sock.write("221 bye\r\n"); sock.end(); }
      else sock.write("250 OK\r\n");
    }
  });
});
await new Promise<void>((r) => smtp.listen(0, "127.0.0.1", () => r()));
process.env.SMTP_HOST = "127.0.0.1"; process.env.SMTP_PORT = String((smtp.address() as net.AddressInfo).port);
process.env.SMTP_USER = "cert"; process.env.SMTP_PASS = "cert";
const coldSmtp = await startSfpColdSmtpFixture(smtp);
process.env.APP_URL = "https://liberty.example.test";
process.env.UNSUBSCRIBE_TOKEN_SECRET ||= "cert-unsubscribe-secret-0123456789abcdef";
delete process.env.EMAIL_OVERRIDE_TO;
process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED = "true";
process.env.EMAIL_ENGAGEMENT_TRACKING_SECRET = randomUUID();

const { pool, db } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const seed = await import("../../server/services/sfp-seed-test");
const authority = await import("../../server/services/sfp-seed-authority");
const { sendSmtpEmail } = await import("../../server/services/smtp-email");
const content = await import("../../server/services/cro03/sfp-launch-content");
const { computeLivePackageContentHash } = await import("../../server/services/cro03/sfp-campaign-packages");
const tokens = await import("../../server/services/unsubscribe-token");
const pauseAuthority = await import("../../server/services/outbound-pause-authority");

const prefix = `cert_seed_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
let checks = 0;
const check = (value: unknown, message: string) => { assert(value, message); checks++; };
const one = async (q: string, p: unknown[] = []) => (await pool.query(q, p)).rows[0];
const count = async (table: string) => Number((await one(`SELECT count(*) c FROM ${table}`)).c);
const expectError = async (work: () => Promise<unknown>, code: string, message: string) => {
  try { await work(); } catch (error: any) { check(error?.code === code, `${message} (got ${error?.code ?? error?.message})`); return; }
  assert.fail(`${message}: expected ${code}`);
};

async function setPause(state: "paused" | "unpaused") {
  await pool.query(`DELETE FROM outbound_pause_control`);
  await pool.query(`INSERT INTO outbound_pause_control(state,reason,epoch,actor) VALUES($1,'cert',1,'cert')`, [state]);
  pauseAuthority.invalidatePauseStateCache();
}

// ── Decode the captured MIME so the assertions read what a recipient's client would show ──────────────────────
function decodeBody(headers: string, body: string): string {
  const cte = /content-transfer-encoding:\s*(\S+)/i.exec(headers)?.[1]?.toLowerCase();
  if (cte === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  if (cte === "quoted-printable") {
    const unfolded = body.replace(/=\r?\n/g, "");
    const bytes: number[] = [];
    for (let i = 0; i < unfolded.length; i++) {
      if (unfolded[i] === "=" && /^[0-9A-F]{2}$/i.test(unfolded.slice(i + 1, i + 3))) { bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16)); i += 2; }
      else bytes.push(...Buffer.from(unfolded[i], "utf8"));
    }
    return Buffer.from(bytes).toString("utf8");
  }
  return body;
}
function parseMessage(raw: string) {
  const split = raw.indexOf("\r\n\r\n");
  const headerText = raw.slice(0, split).replace(/\r\n[ \t]+/g, " ");
  const bodyText = raw.slice(split + 4);
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(headerText)?.[1];
  const texts: string[] = [];
  if (boundary) {
    for (const part of bodyText.split(`--${boundary}`)) {
      const at = part.indexOf("\r\n\r\n"); if (at < 0) continue;
      texts.push(decodeBody(part.slice(0, at), part.slice(at + 4)));
    }
  } else texts.push(decodeBody(headerText, bodyText));
  const header = (name: string) => new RegExp(`^${name}:\\s*(.*)$`, "im").exec(headerText)?.[1]?.trim() ?? null;
  return { headerText, header, all: texts.join("\n") };
}

await setPause("paused");
// ── Fixture: a current launch package, plus one real-looking prospect that must stay untouched ─────────────
const packageKey = "sfp.construction_trades_home_services.v2";
const sequenceId = Number((await pool.query(`INSERT INTO follow_up_sequences
  (name,status,trigger_type,trigger_config,sequence_family,total_steps) VALUES($1,'paused','contact_created','{}'::jsonb,'sfp-v2-cold-construction-trades-home-services',3) RETURNING id`,
  [`${prefix}_seq`])).rows[0].id);
const campaignId = Number((await pool.query(`INSERT INTO campaigns (name,status,total_steps,created_by) VALUES($1,'draft',3,'cert') RETURNING id`, [`${prefix}_campaign`])).rows[0].id);
for (const d of content.buildLaunchStepDrafts(packageKey)) {
  await pool.query(`INSERT INTO sequence_steps (sequence_id,step_order,action_type,delay_days,delay_hours,subject,body,config)
    VALUES($1,$2,'email',$3,0,$4,$5,'{"format":"plain_text"}'::jsonb)`, [sequenceId, d.stepOrder, d.delayDays, d.subject, d.body]);
  await pool.query(`INSERT INTO campaign_steps (campaign_id,step_order,step_type,delay_days,subject,body_template,channel)
    VALUES($1,$2,'follow_up',$3,$4,$5,'email')`, [campaignId, d.stepOrder, d.delayDays, d.subject, d.body]);
}
const hash = await computeLivePackageContentHash(db, campaignId, sequenceId);
await pool.query(`INSERT INTO sfp_campaign_package_versions
  (package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,effective_at,actor_id)
  SELECT $1,'Construction/Trades/Home Services',$2,c.name,$3,s.name,s.sequence_family,$4,'current',NOW(),'cert' FROM campaigns c, follow_up_sequences s WHERE c.id=$2 AND s.id=$3`,
  [packageKey, campaignId, sequenceId, hash]);
await storage.setSystemSetting("compliance_mailing_address", "100 Test Way, Miami, FL 33130");
const prospectEmail = `${prefix}.prospect@example.test`;
const prospectId = Number((await pool.query(`INSERT INTO contacts (first_name,last_name,email,phone,record_class,company_name) VALUES('Pat','Prospect',$1,$2,'production',$3) RETURNING id`,
  [prospectEmail, `+1305${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`, `${prefix} Prospect Co`])).rows[0].id);

const mailbox = `${prefix}.seedbox@example.test`;
for (const key of ["emailChannelPaused", "coldEmailChannelPaused", "smsChannelPaused"]) await storage.setSystemSetting(key, true);
// A parked enrollment exactly like the ones a global unpause would reactivate. It must stay parked.
const parkedId = Number((await pool.query(`INSERT INTO sequence_enrollments (contact_id,sequence_id,status,current_step,metadata)
  VALUES($1,$2,'paused',0,'{"_globalPauseBlockReason":"global_paused","_globalPauseBlockStep":1}'::jsonb) RETURNING id`, [prospectId, sequenceId])).rows[0].id);
const snapshot = async () => ({
  contacts: await count("contacts"), enrollments: await count("sequence_enrollments"), intents: await count("cr04_enrollment_intents"),
  sendLog: await count("outbound_send_log"), counters: await count("outbound_send_counters"),
  communicationEvents: await count("communication_events"),
  consent: await one(`SELECT count(*) c FROM audit_logs WHERE action LIKE 'contact_email_unsubscribed%'`).then(r => Number(r.c)),
  prospect: (await one(`SELECT email_status, opted_out_email, do_not_contact FROM contacts WHERE id=$1`, [prospectId])),
  pause: await one(`SELECT state, reason, epoch::text, actor FROM outbound_pause_control`),
  pauseAudit: await count("outbound_pause_audit"),
  channelFlags: (await pool.query(`SELECT key, value FROM system_settings WHERE key IN ('emailChannelPaused','coldEmailChannelPaused','smsChannelPaused') ORDER BY key`)).rows,
  sequenceStatus: await one(`SELECT status FROM follow_up_sequences WHERE id=$1`, [sequenceId]),
  parked: await one(`SELECT status, metadata FROM sequence_enrollments WHERE id=$1`, [parkedId]),
  holds: await count("logical_job_control_holds"),
});
const before = await snapshot();

// ═══ 1. Authorization rules ═══════════════════════════════════════════════════════════════════════════════
await expectError(() => seed.authorizeSeedMailbox({ mailbox: "not-an-email", actorId: "cert" }), "SEED_MAILBOX_INVALID", "A malformed mailbox is refused");
await expectError(() => seed.authorizeSeedMailbox({ mailbox: prospectEmail.toUpperCase(), actorId: "cert" }), "SEED_MAILBOX_IS_A_CONTACT", "An existing prospect's address can never be a seed mailbox");
await expectError(() => seed.authorizeSeedMailbox({ mailbox, expiresInHours: 99, actorId: "cert" }), "SEED_EXPIRY_OUT_OF_RANGE", "The authorization window is bounded");
await expectError(() => seed.authorizeSeedMailbox({ mailbox, maxMessages: 10, actorId: "cert" }), "SEED_MESSAGE_LIMIT_OUT_OF_RANGE", "The message count is bounded");
await expectError(() => seed.previewSeedSend({ packageKey, stepOrder: 1 }), "SEED_NOT_AUTHORIZED", "Nothing can be previewed or sent before an explicit authorization");

// Transport-level refusal with no authorization: a forged capability cannot send, whatever the caller says.
const forged = await sendSmtpEmail({ to: mailbox, subject: "x", html: "<p>x</p>", category: "cold_outreach",
  seedTest: { receiptKey: "sfp_seed_test_receipt:forged", occurrenceId: randomUUID() } });
check(!forged.success && forged.error === "SEED_NOT_AUTHORIZED" && captured.length === 0, "The transport refuses a seed capability when nothing is authorized");
const plain = await sendSmtpEmail({ to: mailbox, subject: "x", html: "<p>x</p>", category: "cold_outreach" });
check(!plain.success && /COMMERCIAL_(CONTACT_REQUIRED|CLASS_UNKNOWN)/.test(plain.error ?? "") && captured.length === 0, "Ordinary cold outreach with no contact is still refused by the transport");

const auth = await seed.authorizeSeedMailbox({ mailbox: mailbox.toUpperCase(), maxMessages: 2, expiresInHours: 2, actorId: "cert" });
check(auth.mailbox === mailbox && auth.maxMessages === 2 && !auth.revokedAt, "The mailbox is normalized and authorized with its own message limit");

// ═══ 2. The global pause is on: ordinary senders stay blocked ═════════════════════════════════════════════
let preview = await seed.previewSeedSend({ packageKey, stepOrder: 1 });
check(preview.outboundPause.allowed === false && preview.outboundPause.seedLease.eligible === true && preview.mailbox === mailbox
  && preview.fromAddress === SFP_TEST_COLD_FROM, "The preview names the mailbox and cold sender, and shows ordinary sending blocked with a seed lease available");
check(preview.unresolvedPlaceholders.length === 0 && preview.subject.length > 0, "The preview renders every placeholder");
const ordinaryOps = await sendSmtpEmail({ to: mailbox, subject: "x", html: "<p>x</p>", category: "internal_ops" });
check(!ordinaryOps.success && /Outbound paused: global_paused/.test(ordinaryOps.error ?? "") && captured.length === 0, "An ordinary operational send is blocked by the global pause");
const ordinaryContact = await sendSmtpEmail({ to: prospectEmail, subject: "x", html: "<p>x</p>", category: "cold_outreach", contactId: prospectId });
check(!ordinaryContact.success && captured.length === 0, "An ordinary cold send to a prospect is blocked");
const ordinaryAuthorize = await pauseAuthority.authorize({ exceptionKey: "sfp_seed_test" });
check(!ordinaryAuthorize.allowed && pauseAuthority.resolveException("sfp_seed_test") === null, "The ordinary authority has no seed exception: a category, key or parameter cannot acquire seed authority");

// Direct lease tests with a hand-made claimed receipt (the seed service is the only writer of real ones).
const directKey = authority.seedReceiptKey("direct");
const directOccurrence = randomUUID();
const msgX = { subject: "x", html: "<p>x</p>" };
const claimDirect = async (over: Record<string, unknown> = {}) => {
  await pool.query(`DELETE FROM system_settings WHERE key=$1`, [directKey]);
  await pool.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW())`, [directKey, JSON.stringify({
    state: "claimed", mailboxHash: auth.mailboxHash, occurrenceId: directOccurrence, requestFingerprint: "x", packageKey, stepOrder: 1,
    subjectHash: "x", bodyHash: "x", messageHash: authority.seedMessageHash(msgX.subject, msgX.html), previewHash: "x",
    claimedAt: new Date().toISOString(), finishedAt: null, messageId: null, error: null, actorId: "cert", ...over })]);
};
const leaseReq = (over: Record<string, unknown> = {}) => ({ to: mailbox, ...msgX, category: "cold_outreach", receiptKey: directKey, occurrenceId: directOccurrence, ...over });
const receiptState = async () => (await one(`SELECT value->>'state' s FROM system_settings WHERE key=$1`, [directKey])).s;
await claimDirect();
check((await pauseAuthority.authorizeSeedSend(leaseReq({ to: "someone.else@example.test" }))).error === "SEED_RECIPIENT_NOT_THE_AUTHORIZED_MAILBOX", "The lease is refused for any other recipient");
check((await pauseAuthority.authorizeSeedSend(leaseReq({ subject: "changed" }))).error === "SEED_MESSAGE_NOT_THE_APPROVED_MESSAGE", "The lease is refused for a different subject");
check((await pauseAuthority.authorizeSeedSend(leaseReq({ html: "<p>x</p><p>extra</p>" }))).error === "SEED_MESSAGE_NOT_THE_APPROVED_MESSAGE", "The lease is refused for a different body");
check((await pauseAuthority.authorizeSeedSend(leaseReq({ text: "plain" }))).error === "SEED_MESSAGE_NOT_THE_APPROVED_MESSAGE", "The lease is refused when extra content is added");
check((await pauseAuthority.authorizeSeedSend(leaseReq({ contactId: prospectId }))).error === "SEED_MUST_NOT_REFERENCE_A_CONTACT", "The lease is refused when a contact is attached");
check((await pauseAuthority.authorizeSeedSend(leaseReq({ category: "support" }))).error === "SEED_CATEGORY_MUST_BE_COLD_OUTREACH", "The lease is refused for any other sender category");
check((await receiptState()) === "claimed", "Refused lease requests do not consume the claim");
// Pause-state edge cases: mid-activation and unreadable pause state never grant a lease.
const pauseRow = await one(`SELECT state, reason, epoch::text, actor FROM outbound_pause_control`);
await pool.query(`UPDATE outbound_pause_control SET state='activating'`); pauseAuthority.invalidatePauseStateCache();
const activating = await pauseAuthority.authorizeSeedSend(leaseReq());
check(!activating.allowed && activating.reasonCode === "activating" && (await receiptState()) === "claimed", "No lease is granted while the pause is activating");
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: preview.previewHash, idempotencyKey: randomUUID(), actorId: "cert" }),
  "SEED_PAUSE_STATE_UNAVAILABLE", "The seed service refuses before claiming when the pause state cannot back a lease");
await pool.query(`DELETE FROM outbound_pause_control`); pauseAuthority.invalidatePauseStateCache();
const unreadable = await pauseAuthority.authorizeSeedSend(leaseReq());
check(!unreadable.allowed && unreadable.reasonCode === "safe_default", "No lease is granted when the pause row is missing (fail closed)");
await pool.query(`INSERT INTO outbound_pause_control(state,reason,epoch,actor) VALUES($1,$2,$3,$4)`, [pauseRow.state, pauseRow.reason, pauseRow.epoch, pauseRow.actor]);
pauseAuthority.invalidatePauseStateCache();
check(Number((await one(`SELECT count(*) c FROM system_settings WHERE key LIKE 'sfp_seed_test_receipt:%' AND key<>$1`, [directKey])).c) === 0, "Refused attempts left no real receipt");
// Claim lease expiry and single use.
await claimDirect({ claimedAt: new Date(Date.now() - 11 * 60_000).toISOString() });
check((await pauseAuthority.authorizeSeedSend(leaseReq())).error === "SEED_CLAIM_EXPIRED", "A claim that was never used expires");
await claimDirect();
const racers = await Promise.all([pauseAuthority.authorizeSeedSend(leaseReq()), pauseAuthority.authorizeSeedSend(leaseReq()), pauseAuthority.authorizeSeedSend(leaseReq())]);
check(racers.filter(r => r.allowed).length === 1 && racers.find(r => r.allowed)?.reasonCode === "seed_lease", "Three concurrent requests for one claim grant exactly one seed lease, under the global pause");
check((await receiptState()) === "sending" && !(await pauseAuthority.authorizeSeedSend(leaseReq())).allowed, "A consumed claim can never authorize another send");
check(captured.length === 0, "Lease decisions alone sent nothing");
await pool.query(`DELETE FROM system_settings WHERE key=$1`, [directKey]);

// ═══ 3. Transport refuses misuse of a valid capability ════════════════════════════════════════════════════
await claimDirect();
const cap = { receiptKey: directKey, occurrenceId: directOccurrence };
const base = { ...msgX, category: "cold_outreach" as const, seedTest: cap };
check((await sendSmtpEmail({ ...base, to: "someone.else@example.test" })).error === "SEED_RECIPIENT_NOT_THE_AUTHORIZED_MAILBOX", "The transport refuses a different recipient");
check((await sendSmtpEmail({ ...base, to: prospectEmail })).error === "SEED_RECIPIENT_NOT_THE_AUTHORIZED_MAILBOX", "The transport refuses a real prospect's address");
check((await sendSmtpEmail({ ...base, to: mailbox, contactId: prospectId })).error === "SEED_MUST_NOT_REFERENCE_A_CONTACT", "A seed can never be attached to a contact");
check((await sendSmtpEmail({ ...base, to: mailbox, category: "support" })).error === "SEED_CATEGORY_MUST_BE_COLD_OUTREACH", "Only the cold-outreach sender is used");
check((await sendSmtpEmail({ ...base, to: mailbox, subject: "other" })).error === "SEED_MESSAGE_NOT_THE_APPROVED_MESSAGE", "The transport refuses a message that is not the approved one");
check((await sendSmtpEmail({ ...base, to: mailbox, seedTest: { ...cap, occurrenceId: randomUUID() } })).error === "SEED_RECEIPT_MISMATCH", "A receipt for a different occurrence is refused");
check((await sendSmtpEmail({ ...base, to: mailbox, seedTest: { ...cap, receiptKey: authority.seedReceiptKey("missing") } })).error === "SEED_RECEIPT_NOT_CLAIMED", "An unclaimed receipt is refused");
process.env.EMAIL_OVERRIDE_TO = "redirect@example.test";
check((await sendSmtpEmail({ ...base, to: mailbox })).error === "SEED_REFUSED_WHILE_DELIVERY_REDIRECT_ACTIVE", "A seed is never silently redirected by the global delivery override");
delete process.env.EMAIL_OVERRIDE_TO;
check(captured.length === 0 && (await receiptState()) === "claimed", "None of the refused misuse attempts reached the mail server or consumed the claim");
await pool.query(`DELETE FROM system_settings WHERE key=$1`, [directKey]);
// Revocation after a claim still stops the lease.
const revokedAuth = await seed.authorizeSeedMailbox({ mailbox, actorId: "cert" });
await claimDirect({ mailboxHash: revokedAuth.mailboxHash });
await seed.revokeSeedMailbox();
check((await pauseAuthority.authorizeSeedSend(leaseReq())).error === "SEED_AUTHORIZATION_REVOKED", "Revoking the authorization ends a claimed but unused lease");
await pool.query(`DELETE FROM system_settings WHERE key=$1`, [directKey]);
const authAfterRevoke = await seed.authorizeSeedMailbox({ mailbox: mailbox.toUpperCase(), maxMessages: 2, expiresInHours: 2, actorId: "cert" });
check(authAfterRevoke.mailboxHash === auth.mailboxHash && authAfterRevoke.nonce !== auth.nonce, "A fresh authorization replaces the revoked one");
preview = await seed.previewSeedSend({ packageKey, stepOrder: 1 });
const key1 = randomUUID();

// ═══ 4. The real seed send ════════════════════════════════════════════════════════════════════════════════
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: "0".repeat(64), idempotencyKey: randomUUID(), actorId: "cert" }),
  "SEED_PREVIEW_CHANGED", "A send must carry the hash of the exact message that was previewed");
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: preview.previewHash, idempotencyKey: "not-a-uuid", actorId: "cert" }),
  "SEED_IDEMPOTENCY_KEY_REQUIRED", "A send requires an idempotency key");
delete process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED;
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: preview.previewHash, idempotencyKey: key1, actorId: "cert" }),
  "SEED_TRACKING_UNAVAILABLE", "Missing tracking fails before claiming or sending");
process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED = "true";
const sent = await seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: preview.previewHash, idempotencyKey: key1, actorId: "cert" });
check(sent.receipt.state === "sent" && !sent.replayed && captured.length === 1 && coldSmtp.dedicatedConnections() === 1,
  "The seed message is accepted once through the dedicated TLS connection");
const msg = parseMessage(captured[0].data);
check(captured[0].rcpt.length === 1 && captured[0].rcpt[0].includes(mailbox), "Its only recipient is the authorized mailbox");
check(msg.header("From")?.toLowerCase().includes(SFP_TEST_COLD_FROM.toLowerCase()), "It is sent from the actual cold sender");
check(msg.all.includes(preview.subject) || msg.header("Subject")?.includes(preview.subject.slice(0, 12)), "It carries the rendered subject");
const plainBody = preview.html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
check(msg.all.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").includes(plainBody), "It carries the same rendered body the sequence worker would send");
check(/data-can-spam-footer/.test(msg.all) && msg.all.includes("100 Test Way, Miami, FL 33130") && msg.all.includes("Commercial message from Liberty Bancard"), "The transport added the compliance footer and mailing address");
// Finished customer format: exactly the sequence worker's rendering, through the real transport.
const norm = msg.all.replace(/\r\n/g, "\n");
const occurs = (re: RegExp) => (norm.match(re) ?? []).length;
check(/^"?Scott Stevenson"?\s*</.test(msg.header("From") ?? ""), "The From display name is Scott Stevenson");
check(occurs(/data-sfp-signature/g) === 1 && occurs(/data-can-spam-footer/g) === 1, "The HTML part has one signature and one transport footer");
check(occurs(/CAN-SPAM-FOOTER/g) === 0 && occurs(/Commercial message from Liberty Bancard/g) === 2 && occurs(/Scott Stevenson\nLiberty Bancard\n786-375-9726 \| libertybancard\.com/g) === 1, "The plain-text part has one signature and one transport footer");
check(occurs(/<img\b/g) === 1 && !norm.includes("/api/email-engagement/open/") && msg.all.includes('src="https://libertybancard.com/logo-blue.png"') && msg.all.includes('alt="Liberty Bancard logo"'), "One small existing logo with descriptive alt text");
check(msg.all.indexOf("<img") > msg.all.indexOf("data-sfp-signature") && msg.all.indexOf("<img") < msg.all.indexOf("data-can-spam-footer"), "The logo sits beneath the signature and above the transport footer");
check(!/\{\{|\}\}|undefined|\[object/.test(msg.all), "No unresolved placeholders reach the recipient");
check(msg.all.includes('/api/email-engagement/click/seed.') && msg.all.includes('/Lw"'), "The signature website link is present");
const unsubUrl = /https:\/\/liberty\.example\.test\/unsubscribe\?t=([^"\s<>]+)/.exec(msg.all);
check(!!unsubUrl && decodeURIComponent(unsubUrl[1]).startsWith("seed."), "The footer's unsubscribe link is a seed link, not a contact link");
check(/<https:\/\/liberty\.example\.test\/unsubscribe\?t=seed\./.test(msg.header("List-Unsubscribe") ?? ""), "The List-Unsubscribe header carries the same seed link");
check(/One-Click/i.test(msg.header("List-Unsubscribe-Post") ?? ""), "The one-click unsubscribe header is present");
const consumed = await sendSmtpEmail({ to: mailbox, subject: preview.subject, html: preview.html, category: "cold_outreach",
  seedTest: { receiptKey: authority.seedReceiptKey(key1), occurrenceId: sent.receipt.occurrenceId } });
check(!consumed.success && consumed.error === "SEED_RECEIPT_NOT_CLAIMED" && captured.length === 1, "A used claim cannot be replayed at the transport");
const ordinaryAfter = await sendSmtpEmail({ to: mailbox, subject: "x", html: "<p>x</p>", category: "internal_ops" });
check(!ordinaryAfter.success && /Outbound paused: global_paused/.test(ordinaryAfter.error ?? "") && captured.length === 1, "After a seed send the global pause still blocks every ordinary sender");
const after1 = await snapshot();
check(JSON.stringify(after1) === JSON.stringify(before), "A seed send under the global pause changed no pause state, channel pause, sequence status, parked enrollment, hold, contact, intent, send-log row, capacity count or consent event");
check((await seed.readSeedStatus()).authorization?.sentCount === 1, "The seed authorization counts the message");

// ═══ 5. Replay, limit, expiry, revocation ═════════════════════════════════════════════════════════════════
const replay = await seed.executeSeedSend({ packageKey, stepOrder: 1, previewHash: preview.previewHash, idempotencyKey: key1, actorId: "cert" });
check(replay.replayed && captured.length === 1, "Repeating the same request returns the stored receipt and sends nothing");
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 2, previewHash: preview.previewHash, idempotencyKey: key1, actorId: "cert" }),
  "SEED_IDEMPOTENCY_KEY_REUSED", "Reusing a key for a different message is refused");

// Proven-unsent failure returns the message to the allowance; an uncertain failure stays counted.
const preview2 = await seed.previewSeedSend({ packageKey, stepOrder: 2 });
smtpMode = "reject";
const rejected = await seed.executeSeedSend({ packageKey, stepOrder: 2, previewHash: preview2.previewHash, idempotencyKey: randomUUID(), actorId: "cert" });
check(rejected.receipt.state === "unsent" && (await seed.readSeedStatus()).authorization?.sentCount === 1, "A message the server declined is recorded unsent and not counted");
smtpMode = "drop";
const dropped = await seed.executeSeedSend({ packageKey, stepOrder: 2, previewHash: preview2.previewHash, idempotencyKey: randomUUID(), actorId: "cert" });
check(dropped.receipt.state === "uncertain" && (await seed.readSeedStatus()).authorization?.sentCount === 2, "A connection lost after the body was sent is recorded uncertain and stays counted");
smtpMode = "ok";
const captured2 = captured.length;
const preview3 = await seed.previewSeedSend({ packageKey, stepOrder: 3 });
await expectError(() => seed.executeSeedSend({ packageKey, stepOrder: 3, previewHash: preview3.previewHash, idempotencyKey: randomUUID(), actorId: "cert" }),
  "SEED_MESSAGE_LIMIT_REACHED", "The authorization's message limit is enforced");
check(captured.length === captured2, "Nothing is sent past the limit");

// ═══ 6. Seed unsubscribe stays out of the prospect world ══════════════════════════════════════════════════
const seedToken = decodeURIComponent(unsubUrl![1]);
check(!tokens.verifyUnsubscribeToken(seedToken).valid, "A seed token never verifies as a contact token");
check(!tokens.verifySeedUnsubscribeToken(tokens.generateUnsubscribeToken(prospectId)).valid, "A contact token never verifies as a seed token");
check(!tokens.verifySeedUnsubscribeToken(seedToken.slice(0, -2) + "00").valid, "A tampered seed token is invalid");
const verified = tokens.verifySeedUnsubscribeToken(seedToken);
check(verified.valid, "The emailed seed token verifies");
const applied = await authority.applySeedUnsubscribe((verified as any).occurrenceId);
check(applied.known && applied.recorded, "The seed unsubscribe is recorded");
const appliedAgain = await authority.applySeedUnsubscribe((verified as any).occurrenceId);
check(appliedAgain.known && !appliedAgain.recorded, "A repeated seed unsubscribe is idempotent");
check((await authority.applySeedUnsubscribe(randomUUID())).known === false, "An unknown occurrence records nothing");
const after2 = await snapshot();
check(JSON.stringify({ ...after2 }) === JSON.stringify(before), "The seed unsubscribe changed no contact, consent record, suppression or enrollment");
check((await seed.readSeedStatus()).blockedBecause === "SEED_MAILBOX_UNSUBSCRIBED", "An unsubscribed seed mailbox is not sent to again");
await expectError(async () => seed.executeSeedSend({ packageKey, stepOrder: 3, previewHash: "x", idempotencyKey: randomUUID(), actorId: "cert" }),
  "SEED_MAILBOX_UNSUBSCRIBED", "A further seed send is refused after unsubscribe");

// Expiry and revocation.
const auth2 = await seed.authorizeSeedMailbox({ mailbox, actorId: "cert" });
check(auth2.nonce !== auth.nonce && auth2.sentCount === 0 && auth2.maxMessages === 1, "A fresh authorization starts clean with the default single message");
await pool.query(`UPDATE system_settings SET value=jsonb_set(value,'{expiresAt}',to_jsonb($2::text)) WHERE key=$1`, [authority.SEED_AUTHORIZATION_KEY, new Date(Date.now() - 1000).toISOString()]);
check((await seed.readSeedStatus()).blockedBecause === "SEED_AUTHORIZATION_EXPIRED", "An expired authorization blocks sending");
const auth3 = await seed.authorizeSeedMailbox({ mailbox, actorId: "cert" });
check((await seed.revokeSeedMailbox()).revoked && (await seed.readSeedStatus()).blockedBecause === "SEED_AUTHORIZATION_REVOKED" && !!auth3, "Revocation blocks sending");

// The approved Mailforge identity must work through the same staff-only lease while every pause stays in place.
const mailforgeAddress = "sales@meetlibertybancard.com";
process.env.SFP_COLD_SMTP_FROM = mailforgeAddress;
const smtpService = await import("../../server/services/smtp-email");
const localMailer = (await import("nodemailer")).default;
const fixtureTransport = localMailer.createTransport;
const fixtureUser = process.env.SFP_COLD_SMTP_USER;
const fixtureHost = process.env.SFP_COLD_SMTP_HOST;
const assignedHost = "core.thecentralunity.com";
check(!smtpService.verifiedMailforgeRoute(),"Reject wrong host");
process.env.SFP_COLD_SMTP_HOST = assignedHost;
check(!smtpService.verifiedMailforgeRoute(),"Reject mismatched login");
process.env.SFP_COLD_SMTP_USER = mailforgeAddress;
process.env.SFP_COLD_SMTP_PORT = "25";
check(!smtpService.verifiedMailforgeRoute(),"Reject unsupported port");
process.env.SFP_COLD_SMTP_PORT = "587";
check(smtpService.verifiedMailforgeRoute()?.tls === "STARTTLS","Require STARTTLS on 587");
process.env.SFP_COLD_SMTP_PORT = "465";
localMailer.createTransport = ((options:any) => {
  if(options.host !== assignedHost) return fixtureTransport(options);
  assert.equal(options.auth.user,mailforgeAddress);
  assert.equal(options.port,587);
  assert.equal(options.secure,false);
  assert.equal(options.requireTLS,true);
  if(options.tls) assert.equal(options.tls.rejectUnauthorized,true);
  return fixtureTransport({...options,port:465,secure:true,requireTLS:false,host:fixtureHost,auth:{...options.auth,user:fixtureUser}});
}) as typeof fixtureTransport;
await seed.authorizeSeedMailbox({ mailbox, actorId: "cert" });
const mailforgePreview = await seed.previewSeedSend({ packageKey, stepOrder: 1 });
check(mailforgePreview.fromAddress === mailforgeAddress
  && !mailforgePreview.outboundPause.allowed, "The staff preview names the Mailforge sender while ordinary outbound stays paused");
const mailforgeCaptureStart = captured.length;
const mailforgeSend = await seed.executeSeedSend({
  packageKey, stepOrder: 1, previewHash: mailforgePreview.previewHash, idempotencyKey: randomUUID(), actorId: "cert",
});
check(mailforgeSend.receipt.state === "sent" && captured.length === mailforgeCaptureStart + 1,
  "The staff-only Mailforge seed is accepted once");
const mailforgeCapture = captured[mailforgeCaptureStart];
const mailforgeMessage = parseMessage(mailforgeCapture.data);
check(mailforgeCapture.rcpt.length === 1 && mailforgeCapture.rcpt[0].includes(mailbox)
  && mailforgeMessage.header("From")?.includes(mailforgeAddress)
  && mailforgeMessage.header("Reply-To") === mailforgeAddress
  && mailforgeMessage.header("Message-ID") === mailforgeSend.receipt.messageId,
  "The wire message has the exact Sales address, the one staff recipient and the durable Message-ID");
check(JSON.stringify(await snapshot()) === JSON.stringify(before),
  "The Mailforge seed changes no prospect, sequence or pause state");

const { recordSfpSalesReply } = await import("../../server/services/sfp-sales-reply");
const gmailAccount = "scott@libertybancard.com";
process.env.SFP_COLD_REPLY_GMAIL_ACCOUNT = gmailAccount;
const staffReply = {
  providerMessageId: "cert-mailforge-staff-reply",
  threadId: "cert-mailforge-staff-thread",
  receivedAt: new Date(),
  recipientHeaders: [mailforgeAddress, "sales@libertybancard.com", gmailAccount],
  headers: {
    from: mailbox, subject: "Re: Staff seed", messageId: "<staff-reply@example.test>", inReplyTo: mailforgeSend.receipt.messageId,
    references: null, autoSubmitted: null, precedence: null, xAutoreply: null, xFailedRecipients: null,
    contentType: "text/plain", labelIds: ["INBOX"],
  },
};
check(await recordSfpSalesReply(gmailAccount, {
  ...staffReply, headers: { ...staffReply.headers, from: prospectEmail },
}, new Date()) === "ignored", "A reply from another mailbox cannot confirm the staff receipt");
const staffReplyResults = await Promise.all([
  recordSfpSalesReply(gmailAccount, staffReply, new Date()),
  recordSfpSalesReply(gmailAccount, staffReply, new Date()),
]);
check(staffReplyResults.includes("applied") && staffReplyResults.includes("duplicate"),
  "Concurrent reads of the forwarded staff reply record exactly one confirmation");
const seedReplyReceipt = (await seed.readSeedStatus()).receipts.find(value => value.occurrenceId === mailforgeSend.receipt.occurrenceId);
check(seedReplyReceipt?.replyReceivedAt === staffReply.receivedAt.toISOString(),
  "Staff seed status shows the forwarded reply was received");
check(JSON.stringify(await snapshot()) === JSON.stringify(before),
  "Confirming the reply changes no prospect, sequence, communication event or pause state");

const savedSeed = await one(`SELECT recipient, sender, subject, content, smtp_receipt FROM sfp_seed_sent_emails WHERE occurrence_id=$1`,
  [mailforgeSend.receipt.occurrenceId]);
check(savedSeed.recipient === mailbox && savedSeed.sender === mailforgeAddress && savedSeed.subject === mailforgePreview.subject,
  "The saved copy matches the authorized staff mailbox, real sender and rendered subject");
check(savedSeed.content.html.includes("data-can-spam-footer") && savedSeed.content.html.includes("seed.")
  && !savedSeed.content.text.includes("CAN-SPAM-FOOTER") && savedSeed.content.text.includes("Unsubscribe: https://"),
  "The saved copy uses both final transport parts and the staff-only unsubscribe link");
assert.deepEqual(savedSeed.smtp_receipt, { response: "250 2.0.0 Ok: queued as SeedQueue123", queueId: "SeedQueue123", route:{host:assignedHost,port:587,tls:"STARTTLS"} });
const { recordEmailEngagement } = await import("../../server/services/email-engagement");
check(!savedSeed.content.html.includes("/api/email-engagement/open/"), "SFP sends no open pixel");
const clicks = [...savedSeed.content.html.matchAll(/click\/(seed[.][^/]+)\/([a-zA-Z0-9_-]+)/g)];
for (const path of ["/book", "/upload-statement", "/"]) {
  const link = clicks.find(m => Buffer.from(m[2], "base64url").toString() === path);
  check(link && mailforgeMessage.all.includes(link[0]), "Signed link in SMTP capture " + path);
}
const signals = async () => (await one("SELECT value FROM system_settings WHERE value->>'occurrenceId'=$1 AND starts_with(key,'sfp_seed_test_receipt:')", [mailforgeSend.receipt.occurrenceId])).value;
await recordEmailEngagement(clicks[0][1], "click", "tampered");
check(!(await signals()).clickedAt, "Reject changed destination");
await recordEmailEngagement(clicks[0][1], "click", clicks[0][2]);
const firstSignals = await signals();
await recordEmailEngagement(clicks[0][1], "click", clicks[0][2]);
check(!firstSignals.openedAt && firstSignals.clickedAt && (await signals()).clickedAt === firstSignals.clickedAt, "Only the first staff click is recorded");
check(await count("sfp_seed_sent_emails") === 2, "Only accepted staff emails have saved copies");

await pool.query(`UPDATE outbound_pause_control SET state='unpaused'`);
pauseAuthority.invalidatePauseStateCache();
const unpausedBefore = await snapshot();
await seed.authorizeSeedMailbox({ mailbox, actorId: "cert" });
const unpausedPreview = await seed.previewSeedSend({ packageKey, stepOrder: 1 });
const unpausedSend = await seed.executeSeedSend({
  packageKey, stepOrder: 1, previewHash: unpausedPreview.previewHash, idempotencyKey: randomUUID(), actorId: "cert",
});
check(unpausedPreview.outboundPause.allowed && unpausedSend.receipt.state === "sent"
  && await count("sfp_seed_sent_emails") === 3, "The existing staff-only authority saves an accepted message while outbound is unpaused");
check(JSON.stringify(await snapshot()) === JSON.stringify(unpausedBefore),
  "The unpaused staff test changes no prospect data, caps, sequence or pause state");
await seed.revokeSeedMailbox();
const workerPackage = "sfp.construction_trades_home_services.v2";
await seed.authorizeSeedMailbox({mailbox, actorId:"cert"});
const runOnce = async () => {
  const view = await seed.previewSeedSend({packageKey:workerPackage,stepOrder:1});
  return seed.executeSeedSend({packageKey:workerPackage,stepOrder:1,workerOnce:true,previewHash:view.previewHash,idempotencyKey:randomUUID(),actorId:"cert"});
};
await expectError(runOnce,"STAFF_WORKER_NOT_ALLOWED","Ordinary staff authorization cannot enroll arbitrary mailboxes");
await seed.revokeSeedMailbox();
// Exercise the real allowlist without storing a staff address in source.
const staff = process.env.SFP_CERT_STAFF_MAILBOX?.trim().toLowerCase();
if (staff) {
  if (!seed.permitsStaffEnrollment(staff) || process.env.VG_PROVIDER_DENY_MODE !== "1"
    || process.env.SMTP_HOST !== "127.0.0.1" || process.env.SFP_COLD_SMTP_HOST !== assignedHost || fixtureHost !== "smtp.cold.example.test")
    throw new Error("Staff certification requires approved identity and isolated SMTP fixtures");
  await setPause("paused");
  const baseline = await snapshot();
  const start = captured.length;
  const connections = coldSmtp.dedicatedConnections();
  await seed.authorizeSeedMailbox({mailbox: staff, actorId:"cert", maxMessages:2});
  const {receipt} = await runOnce();
  const id = receipt.workerEnrollmentId;
  check(receipt.state === "sent" && receipt.stepOrder === 1 && !!id, "Worker accepted Email 1 in the local sink");
  const row = await one("SELECT status,current_step,next_action_at,completed_at,contact_id,deal_id FROM sequence_enrollments WHERE id=$1", [id]);
  check(row.status === "completed" && row.current_step === 1 && row.completed_at && row.next_action_at === null
    && row.contact_id === null && row.deal_id === null, "Staff enrollment completed after Email 1 without scheduling a follow-up");
  check(!(await storage.getActiveEnrollments()).some(e => e.id === id), "Staff row excluded from active worker selection");
  await expectError(runOnce, "STAFF_ALREADY_ENROLLED", "Duplicate staff enrollment blocked");
  check(captured.length === start+1 && captured[start].rcpt.length === 1 && captured[start].rcpt[0].includes(staff)
    && coldSmtp.dedicatedConnections() === connections+1, "Exactly one dedicated SMTP capture for the approved staff recipient");
  check(JSON.stringify(await snapshot()) === JSON.stringify({...baseline, enrollments:baseline.enrollments+1}),
    "Staff worker leaves prospect records, counters and pause controls unchanged");
  await seed.revokeSeedMailbox();
  const fresh = () => seed.authorizeSeedMailbox({mailbox: staff, actorId:"cert", maxMessages:1});
  await fresh();
  await expectError(runOnce, "STAFF_ALREADY_ENROLLED", "Fresh authorization alone cannot repeat an arbitrary enrollment");
  // Recreate one of the four approved historical occurrences in the disposable database.
  await pool.query(`UPDATE sequence_enrollments SET metadata=jsonb_set(metadata,'{occurrenceId}',to_jsonb($2::text)),
    completed_at=now()-interval '4 days' WHERE id=$1`, [id,"d3e2621f-2271-4719-8e57-47f4dbfb5fdd"]);
  const repeat = (await runOnce()).receipt;
  const done = await one("SELECT * FROM sequence_enrollments WHERE id=$1", [repeat.workerEnrollmentId]);
  check(repeat.state==="sent" && done.id!==id && done.status==="completed" && done.current_step===1
    && done.next_action_at===null && done.contact_id===null && done.deal_id===null, "Approved retest stops after Email 1");
  await fresh();
  await expectError(runOnce, "STAFF_ALREADY_ENROLLED", "An unrecognized pair is refused even with fresh authorization");
  check(captured.length===start+2 && captured[start+1].rcpt.length===1 && captured[start+1].rcpt[0].includes(staff)
    && coldSmtp.dedicatedConnections()===connections+2, "Only one additional staff delivery through dedicated SMTP");
  check(JSON.stringify(await snapshot())===JSON.stringify({...baseline,enrollments:baseline.enrollments+2}),
    "Retest preserves original enrollment, prospect counts, caps and pause controls");
  await pool.query(`UPDATE sequence_enrollments SET metadata=jsonb_set(metadata,'{occurrenceId}',to_jsonb($2::text)),
    completed_at=now()-interval '1 day' WHERE id=$1`, [done.id,"495b6f22-86bf-483a-8690-32139b92e437"]);
  await storage.setSystemSetting("coldEmailChannelPaused",false);
  await expectError(runOnce,"STAFF_RETEST_REQUIRES_PAUSE","Release check requires paused prospects");
  await storage.setSystemSetting("coldEmailChannelPaused",true);
  const release = (await runOnce()).receipt;
  const final = await one("SELECT * FROM sequence_enrollments WHERE id=$1", [release.workerEnrollmentId]);
  check(release.state==="sent" && final.status==="completed" && final.current_step===1
    && final.next_action_at===null && final.contact_id===null && final.deal_id===null, "Release check ends after Email 1");
  await fresh();
  await expectError(runOnce,"STAFF_ALREADY_ENROLLED","Fourth enrollment refused");
  check(captured.length===start+3 && captured[start+2].rcpt.length===1 && captured[start+2].rcpt[0].includes(staff)
    && JSON.stringify(await snapshot())===JSON.stringify({...baseline,enrollments:baseline.enrollments+3}),
    "Exactly one release check, with caps, pause and prospects unchanged");
  await pool.query(`UPDATE sequence_enrollments SET metadata=jsonb_set(metadata,'{occurrenceId}',to_jsonb($2::text)),
    completed_at=now()-interval '1 hour' WHERE id=$1`,[final.id,"cd43e180-a93e-437a-967a-205ff7c59ee8"]);
  await storage.setSystemSetting("coldEmailChannelPaused",false);
  await expectError(runOnce,"STAFF_RETEST_REQUIRES_PAUSE","STARTTLS run requires paused prospects");
  await storage.setSystemSetting("coldEmailChannelPaused",true);
  const tlsRun=(await runOnce()).receipt;
  const completed=await one("SELECT * FROM sequence_enrollments WHERE id=$1",[tlsRun.workerEnrollmentId]);
  check(tlsRun.state==="sent" && completed.status==="completed" && completed.current_step===1
    && completed.next_action_at===null && completed.contact_id===null && completed.deal_id===null,"STARTTLS stops after one worker step");
  await fresh();
  await expectError(runOnce,"STAFF_ALREADY_ENROLLED","No fifth enrollment");
  check(captured.length===start+4 && captured[start+3].rcpt.length===1 && captured[start+3].rcpt[0].includes(staff)
    && JSON.stringify(await snapshot())===JSON.stringify({...baseline,enrollments:baseline.enrollments+4}),"STARTTLS preserves pause and caps");
  await seed.revokeSeedMailbox();
  const checkVariant = async (packageKey: string) => {
    const preview = await seed.previewSeedSend({packageKey, stepOrder:1});
    return seed.executeSeedSend({packageKey, stepOrder:1, previewHash:preview.previewHash,
      idempotencyKey:randomUUID(),actorId:"cert"});
  };
  const neutral = "staff.mailforge.neutral";
  await seed.authorizeSeedMailbox({mailbox, actorId:"cert"});
  await expectError(() => checkVariant(neutral),"STAFF_DIAGNOSTIC_MAILBOX_DENIED","Only allowlisted staff");
  await fresh();
  await storage.setSystemSetting("coldEmailChannelPaused",false);
  await expectError(() => checkVariant(neutral),"STAFF_DIAGNOSTIC_REQUIRES_PAUSE_AND_NONCONTACT","Requires paused prospects");
  await storage.setSystemSetting("coldEmailChannelPaused",true);
  const before = await snapshot();
  const offset = captured.length;
  await expectError(() => seed.previewSeedSend({packageKey:neutral,stepOrder:2}),"STAFF_DIAGNOSTIC_STEP","No follow-ups");
  check((await checkVariant(neutral)).receipt.state==="sent","Neutral via Mailforge");
  await fresh();
  await expectError(() => checkVariant(neutral),"STAFF_DIAGNOSTIC_ALREADY_ATTEMPTED","Reauthorization cannot duplicate a test");
  check((await checkVariant("staff.mailforge.direct")).receipt.state==="sent","Direct campaign copy");
  const direct = parseMessage(captured[offset+1].data);
  check(!direct.all.includes("/api/email-engagement/") && direct.all.includes("/book") &&
    direct.all.includes("/upload-statement") && !!direct.header("List-Unsubscribe"),"Direct CTAs and compliance without engagement");
  await fresh();
  const mailer = (await import("nodemailer")).default;
  const saved = mailer.createTransport;
  process.env.SENDGRID_API_KEY="fixture-only";
  mailer.createTransport = ((opts:any) => {
    assert.equal(opts.host,"smtp.sendgrid.net");
    assert.equal(opts.auth.user,"apikey");
    assert.equal(opts.secure,true);
    return saved({host:"127.0.0.1",port:Number(process.env.SMTP_PORT),secure:false});
  }) as typeof saved;
  try {
    check((await checkVariant("staff.sendgrid.neutral")).receipt.state==="sent","SendGrid control");
  } finally { mailer.createTransport=saved; delete process.env.SENDGRID_API_KEY; }
  const a=parseMessage(captured[offset].data), d=parseMessage(captured[offset+2].data);
  check(a.all===d.all && a.header("Subject")===d.header("Subject") && a.all.includes("Hi Matt") &&
    !/https?:|786-|Biscayne|<img/.test(a.all),"Identical plain-text neutral controls");
  check(a.header("From")?.includes(mailforgeAddress) && d.header("From")?.includes("support@libertybancard.com")
    && d.header("X-SMTPAPI")?.includes("clicktrack"),"Route identities and tracking controls");
  check(captured.length===offset+3 && captured.slice(offset).every(x=>x.rcpt.length===1 && x.rcpt[0].includes(staff)) &&
    JSON.stringify(before)===JSON.stringify(await snapshot()),"Only three staff sends and no enrollment, cap or pause effects");
  for (const variant of ["staff.mailforge.direct23","staff.mailforge.short23"]) {
    await fresh();
    const message = await checkVariant(variant);
    const raw = parseMessage(captured[captured.length-1].data);
    check(message.receipt.state==="sent" && !message.receipt.workerEnrollmentId,"Paired staff send only");
    check(raw.all.includes("/book") && raw.all.includes("/upload-statement") && raw.all.includes("logo-blue.png")
      && !raw.all.includes("email-engagement") && !!raw.header("List-Unsubscribe"),"Both direct links, branding and opt-out");
    check(raw.all.includes("final payment") === variant.endsWith("short23"),"Distinct short version");
    await fresh();
    await expectError(()=>checkVariant(variant),"STAFF_DIAGNOSTIC_ALREADY_ATTEMPTED","No replay of paired test");
  }
  check(captured.length===offset+5 && JSON.stringify(before)===JSON.stringify(await snapshot()),"No additional sends or enrollment changes");
  await seed.revokeSeedMailbox();
} else console.log("SKIP positive staff worker check without SFP_CERT_STAFF_MAILBOX");
localMailer.createTransport=fixtureTransport;
delete process.env.SFP_COLD_SMTP_FROM;
delete process.env.SFP_COLD_REPLY_GMAIL_ACCOUNT;

// Static census: only the seed service and one-shot worker may present a seed capability, and only the mail service may ask the authority for a lease.
const { execSync } = await import("node:child_process");
const grep = (pattern: string) => execSync(`grep -rlE "${pattern}" server --include=*.ts || true`, { encoding: "utf8" }).split("\n").filter(Boolean).sort();
check(JSON.stringify(grep("seedTest[?]?:[[:space:]]*([{]|capability)")) === JSON.stringify(["server/services/sequence-worker.ts", "server/services/sfp-seed-test.ts", "server/services/smtp-email.ts"]),
  "Only the seed service, sequence worker and mail service declare or present the seed capability");
check(JSON.stringify(grep("authorizeSeedSend")) === JSON.stringify(["server/services/outbound-pause-authority.ts", "server/services/smtp-email.ts"]), "Only the mail service asks the pause authority for a seed lease");
check(JSON.stringify(grep("consumeSeedClaim")) === JSON.stringify(["server/services/outbound-pause-authority.ts", "server/services/sfp-seed-authority.ts"]), "Only the pause authority consumes seed claims");

check(getBlockedCertificationNetworkAttemptCount() === 0, "No provider or external network call was attempted");
console.log(`PASS SFP seed test (${checks} checks)`);
coldSmtp.close();
smtp.close();
await pool.end().catch(() => {});
