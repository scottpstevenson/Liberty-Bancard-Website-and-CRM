/** Lead follow-up against a throwaway database. Emails go through the real sender to a mail listener inside this test. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";

await assertDisposableTestInfrastructure({ operation: "lead-followup" });
applyCertificationProviderDenyBoundary();

const mail: string[] = [];
const listener = net.createServer((socket) => {
  let body = "", inData = false;
  socket.write("220 local\r\n");
  socket.on("error", () => {});
  socket.on("data", (chunk) => {
    const text = chunk.toString();
    if (inData) {
      body += text;
      if (body.endsWith("\r\n.\r\n")) { mail.push(body); body = ""; inData = false; socket.write("250 OK\r\n"); }
      return;
    }
    for (const line of text.split("\r\n").filter(Boolean)) {
      if (/^EHLO/i.test(line)) socket.write("250-local\r\n250 AUTH PLAIN LOGIN\r\n");
      else if (/^AUTH/i.test(line)) socket.write("235 OK\r\n");
      else if (/^DATA/i.test(line)) { inData = true; socket.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
      else socket.write("250 OK\r\n");
    }
  });
});
await new Promise<void>((r) => listener.listen(0, "127.0.0.1", r));
Object.assign(process.env, {
  SMTP_HOST: "127.0.0.1", SMTP_PORT: String((listener.address() as net.AddressInfo).port), SMTP_USER: "test", SMTP_PASS: "test",
  APP_URL: "https://libertybancard.com", UNSUBSCRIBE_TOKEN_SECRET: randomUUID() + randomUUID(), SESSION_SECRET: randomUUID() + randomUUID(),
});
delete process.env.EMAIL_OVERRIDE_TO;

const { pool } = await import("../server/db");
const { storage } = await import("../server/storage");
const lead = await import("../server/services/lead-followup");
const ack = await import("../server/services/inbound-acknowledgement");
const { sendSmtpEmail } = await import("../server/services/smtp-email");
const { classifyMailboxMessage } = await import("../server/services/website-email-contracts");
const shared = await import("../shared/lead-followup");

// Nothing is sent on a federal holiday, and the database clock cannot be moved, so this test has nothing to check that day.
if (!shared.isStaffedTime(new Date(), { staffedDays: [0, 1, 2, 3, 4, 5, 6], staffedStartHour: 0, staffedEndHour: 24 })) {
  console.log("[lead-followup] SKIPPED: today is a federal holiday, when lead follow-up sends nothing.");
  process.exit(0);
}

let checks = 0;
const eq = (a: unknown, b: unknown, label: string) => { assert.deepEqual(a, b, label); checks++; };
const ok = (v: unknown, label: string) => { assert.ok(v, label); checks++; };
const q = async (s: string, p: unknown[] = []) => (await pool.query(s, p)).rows;
const DAY = 864e5, ago = (days: number) => new Date(Date.now() - days * DAY);
let n = 0;

async function makeLead(days: number, o: { source?: string; category?: string; first?: "accepted" | "none"; phone?: string } = {}) {
  n++;
  const email = `lead${n}@example.test`, at = ago(days);
  const contactId = (await q(`INSERT INTO contacts(first_name,last_name,company_name,email,phone,state,city,record_class,email_status)
    VALUES('Maria','Test','Rosa''s Kitchen',$1,$2,'FL','Miami','unknown','unvalidated') RETURNING id`, [email, o.phone ?? `+1305555${String(1000 + n)}`]))[0].id as number;
  const requestId = (await q(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,
      source_received_at,contact_id,submitted_email,manifest_version,manifest_hash,lifecycle_state)
    VALUES($1,$1,md5($1)||md5($1),$2,$3,'sales_request','public','anonymous',$4,$5,$6,'inbound-v1',repeat('a',64),'accepted') RETURNING id`,
    [randomUUID(), o.category ?? "website_form", o.source ?? "estimate_form", at, contactId, email]))[0].id as string;
  const effectId = (await q(`INSERT INTO inbound_request_effects(request_id,effect_key,effect_type,state) VALUES($1,'transactional_ack','transactional_ack','held') RETURNING id`, [requestId]))[0].id as string;
  if (o.first !== "none") await q(`INSERT INTO inbound_acknowledgements(effect_id,request_id,source_class,recipient_email,recipient_contact_id,template_key,presentation_version,state,attempted_at,settled_at,created_at)
    VALUES($1,$2,'sales_request',$3,$4,'ack.sales_request','lead-email-v1','accepted',$5,$5,$5)`, [effectId, requestId, email, contactId, at]);
  return { contactId, requestId, email, effectId };
}
const receipts = (requestId: string) => q(`SELECT effect_key,channel,state,detail FROM followup_effect_receipts WHERE owner_id=$1 ORDER BY created_at,effect_key`, [requestId]);
const settle = (requestId: string, ...steps: string[]) => Promise.all(steps.map((s) => q(`INSERT INTO followup_effect_receipts(effect_key,owner_kind,owner_id,channel,state,detail,settled_at)
  VALUES($1,'lead_followup',$2,'none','refused','skipped:no_channel',now())`, [`lead_followup:${requestId}:${s}:none`, requestId])));
const next = async (requestId: string) => {
  const s = await lead.getLeadFollowupSettings();
  const [l] = await lead.readLeads(s, { requestId, now: new Date() });
  return shared.nextStep(l.facts, new Date(), s, l.timeZone);
};
const cleanup = () => q(`UPDATE inbound_requests SET lifecycle_state='cancelled'`);

try {
  await q("INSERT INTO outbound_pause_control(id,state,epoch,reason) VALUES(1,'paused',7,'test') ON CONFLICT(id) DO UPDATE SET state='paused',epoch=7");
  const owner = (await q(`INSERT INTO users(id,email,role,account_state,first_name) VALUES($1,'scott@libertybancard.com','admin','active','Scott') RETURNING id`, [randomUUID()]))[0].id;
  const backup = (await q(`INSERT INTO users(id,email,role,account_state,first_name) VALUES($1,'backup@example.test','manager','active','Bea') RETURNING id`, [randomUUID()]))[0].id;
  const agent = (await q(`INSERT INTO users(id,email,role,account_state,first_name) VALUES($1,'agent@example.test','agent','active','Al') RETURNING id`, [randomUUID()]))[0].id;
  ok(owner && agent, "staff exist");

  // ── Off by default ────────────────────────────────────────────────────────
  eq((await lead.getLeadFollowupSettings()).enabled, false, "off when nothing is saved");
  const quiet = await makeLead(1.1);
  eq((await lead.runLeadFollowupPass()).state, "off", "an off runner does nothing");
  const plain = await makeLead(0, { first: "none" });
  const plainAck = await ack.prepareAcknowledgement(plain.effectId);
  ok(plainAck?.presentationVersion !== lead.LEAD_FIRST_EMAIL_VERSION && !plainAck?.textBody?.includes("Hi Maria,\n\nThanks for asking us to look"), "the plain receipt is unchanged while off");
  eq((await receipts(quiet.requestId)).length, 0, "nothing written while off");

  // ── Settings ──────────────────────────────────────────────────────────────
  const input = { testOnly: false, testEmail: null, testPhone: null, enabled: true, textsEnabled: false, senderFirstName: "Scott", staffedDays: [0, 1, 2, 3, 4, 5, 6], staffedStartHour: 0, staffedEndHour: 24, responseMinutes: 15, backupUserId: backup };
  await assert.rejects(lead.saveLeadFollowupSettings({ ...input, backupUserId: agent }, "t"), /INVALID_BACKUP_PERSON/); checks++;
  const saved = await lead.saveLeadFollowupSettings(input, "t");
  ok(saved.enabled && Math.abs(Date.parse(saved.enabledAt!) - Date.now()) < 5000, "it starts from now");
  eq(await next(quiet.requestId).catch(() => "not_in_scope"), "not_in_scope", "earlier leads never enter");
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  await cleanup();

  // ── Test on one person only ───────────────────────────────────────────────
  const tester = await makeLead(0, { first: "none", phone: "+13055550150" }), stranger = await makeLead(0, { first: "none" });
  const testing = { ...input, testOnly: true, testEmail: tester.email, testPhone: "(305) 555-0150" };
  const setTest = (extra: object = {}) => storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...testing, enabledAt: ago(40).toISOString(), ...extra });
  await setTest({ testPhone: null });
  eq((await lead.getLeadFollowupSettings()).enabled, false, "a test with no phone number is off");
  await setTest();
  eq((await ack.prepareAcknowledgement(tester.effectId))?.presentationVersion, lead.LEAD_FIRST_EMAIL_VERSION, "the test person gets the personal email");
  ok((await ack.prepareAcknowledgement(stranger.effectId))?.presentationVersion !== lead.LEAD_FIRST_EMAIL_VERSION, "everyone else keeps the usual confirmation");
  const covered = async () => (await lead.readLeads(await lead.getLeadFollowupSettings(), { now: new Date() })).map((l) => l.requestId);
  eq(await covered(), [tester.requestId], "only the test person is followed up");
  await q(`UPDATE contacts SET phone='+13055550151' WHERE id=$1`, [tester.contactId]);
  eq(await covered(), [], "the right email with another phone number is not the test person");
  await q(`UPDATE contacts SET phone='+13055550150' WHERE id=$1`, [tester.contactId]);
  const strangerDue = await makeLead(1.1), strangerWaiting = await makeLead(1.1, { source: "callback_form" });
  await settle(strangerDue.requestId, "text1");
  const testPass = await lead.runLeadFollowupPass();
  eq([testPass.sent, testPass.alerts, mail.length], [0, 0, 0], "a test sends nothing to other leads and raises no alert about them");
  eq((await receipts(strangerDue.requestId)).length + (await receipts(strangerWaiting.requestId)).length, 1, "and records nothing for them");
  await setTest({ testEmail: strangerDue.email, testPhone: (await q(`SELECT phone FROM contacts WHERE id=$1`, [strangerDue.contactId]))[0].phone });
  eq((await next(strangerDue.requestId)).kind, "wait", "the same person is covered once chosen");
  await setTest();
  const opened = await lead.saveLeadFollowupSettings({ ...testing, testOnly: false }, "t");
  ok(Math.abs(Date.parse(opened.enabledAt!) - Date.now()) < 5000, "ending the test starts everyone from now");
  eq(await covered(), [], "people who wrote in during the test get no surprise message");
  const again = await lead.saveLeadFollowupSettings({ ...testing, testOnly: false, responseMinutes: 20 }, "t");
  eq(again.enabledAt, opened.enabledAt, "an ordinary change keeps the start");
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  await cleanup();

  // ── First email ───────────────────────────────────────────────────────────
  const fresh = await makeLead(0, { first: "none" });
  const personal = await ack.prepareAcknowledgement(fresh.effectId);
  eq(personal?.presentationVersion, lead.LEAD_FIRST_EMAIL_VERSION, "a new lead gets the personal email");
  ok(personal!.textBody!.startsWith("Hi Maria,") && personal!.textBody!.includes("Rosa's Kitchen") && personal!.textBody!.endsWith("Liberty Bancard"), "it uses their name and business");
  await cleanup();

  // ── Day 1 email through the real sender ───────────────────────────────────
  const a = await makeLead(1.1);
  await settle(a.requestId, "text1");
  eq(await next(a.requestId), { kind: "wait", step: "day1", reason: "reply_check" }, "waits until replies are being read");
  await storage.setSystemSetting("gmail_oauth_email", "support@libertybancard.com");
  await q(`INSERT INTO gmail_mailbox_reader_state(account_email,state,account_fingerprint,last_success_at,phase7_history_complete) VALUES('support@libertybancard.com','active','t',now(),true)`);
  await storage.setSystemSetting("compliance_mailing_address", "");
  eq((await lead.runLeadFollowupPass()).sent, 0, "no postal address, no follow-up");
  eq(mail.length, 0, "nothing left the program");
  await storage.setSystemSetting("compliance_mailing_address", "1 Test Street, Miami, FL 33101");
  await q(`DELETE FROM followup_effect_receipts WHERE owner_id=$1 AND channel='email'`, [a.requestId]);
  eq((await next(a.requestId)), { kind: "send", step: "day1", channel: "email" }, "due once replies are read");
  const ran = await lead.runLeadFollowupPass();
  eq([ran.sent, ran.errors], [1, 0], "one email sent while outreach stays paused: " + JSON.stringify(await receipts(a.requestId)));
  eq(mail.length, 1, "the listener received one message");
  ok(/^From: "?Scott at Liberty Bancard"? <support@libertybancard\.com>/m.test(mail[0]), "sender name and address");
  ok(mail[0].includes(`To: ${a.email}`) && /^Subject: Morning or afternoon\?/m.test(mail[0]), "recipient and subject");
  if (process.env.SHOW_MAIL) console.log("MAIL>>>\n" + mail[0] + "<<<MAIL");
  ok(/^List-Unsubscribe:\s+<https:\/\/libertybancard\.com\/unsubscribe\?t=/m.test(mail[0]) && mail[0].includes("1 Test Street"), "unsubscribe and postal address");
  eq((await q("SELECT state FROM outbound_pause_control WHERE id=1"))[0].state, "paused", "the pause was not changed");
  eq((await lead.runLeadFollowupPass()).sent, 0, "a second pass never repeats it");
  eq((await q("SELECT count(*)::int c FROM communication_events WHERE contact_id=$1 AND direction='outbound' AND sent_by='automation'", [a.contactId]))[0].c, 1, "it is on the timeline once");

  const touch = async (contactId: number) => (await q("SELECT status FROM outbound_send_log WHERE contact_id=$1 AND idempotency_key LIKE 'mkt:lead_followup:%'", [contactId])).map((r) => r.status);
  eq(await touch(a.contactId), ["sent"], "it counts once toward the shared marketing limit");

  // ── One marketing message a day, shared with campaigns and sequences ──────
  const { reserveMarketingTouch, settleMarketingTouch } = await import("../server/services/marketing-touch-limit");
  const busy = await makeLead(1.1);
  await settle(busy.requestId, "text1");
  eq((await reserveMarketingTouch({ contactId: busy.contactId, channel: "email", key: "other-sender:1", to: busy.email })).allowed, true, "another sender goes first");
  await settleMarketingTouch("other-sender:1", "sent");
  const held = await lead.runLeadFollowupPass();
  eq([held.sent, held.errors, mail.length], [0, 0, 1], "the follow-up waits when the person already got a marketing message today");
  eq((await receipts(busy.requestId)).length, 1, "waiting uses up no step");
  await q("DELETE FROM outbound_send_log WHERE contact_id=$1", [busy.contactId]);
  await lead.runLeadFollowupPass({ sendEmail: async () => ({ success: false, error: "refused before sending" }) });
  eq(await touch(busy.contactId), ["pending"], "an email that was definitely not sent gives its place back");
  await cleanup();

  // ── The lease refuses anything else ───────────────────────────────────────
  const outsider = await sendSmtpEmail({ to: "someone@example.test", subject: "x", html: "<p>x</p>", text: "x", category: "support", contactId: a.contactId, commercialPurpose: "transactional_response",
    inboundRequestId: a.requestId, intendedRecipientContactId: a.contactId, leadFollowup: { effectKey: lead.stepEffectKey(a.requestId, "day3", "email") } } as never);
  eq([outsider.success, mail.length], [false, 1], "an unclaimed message is refused");
  await cleanup();

  // ── Every stop rule ───────────────────────────────────────────────────────
  const stops: Array<[string, (l: Awaited<ReturnType<typeof makeLead>>) => Promise<unknown>]> = [
    ["replied", (l) => q(`INSERT INTO communication_events(contact_id,direction,channel,provider,status,sent_by) VALUES($1,'inbound','sms','ghl','received','human')`, [l.contactId])],
    ["staff_replied", (l) => q(`INSERT INTO communication_events(contact_id,direction,channel,provider,status,sent_by) VALUES($1,'outbound','call','ghl','sent','human')`, [l.contactId])],
    ["applied", (l) => q(`INSERT INTO merchant_applications(contact_id,legal_business_name,status) VALUES($1,'Test','draft')`, [l.contactId])],
    ["booked", async (l) => { await q(`UPDATE contacts SET ghl_contact_id=$2 WHERE id=$1`, [l.contactId, `ghl${l.contactId}`]);
      await q(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,contact_id,manifest_version,manifest_hash)
        VALUES($1,$1,md5($1)||md5($1),'ghl','appointment_booked','sales_request','webhook','system',$2,'inbound-v1',repeat('a',64))`, [randomUUID(), l.contactId]); }],
    ["blocked", (l) => q(`UPDATE contacts SET do_not_contact=true WHERE id=$1`, [l.contactId])],
    ["deal_moved_on", (l) => q(`INSERT INTO deals(contact_id,stage,inbound_request_id) VALUES($1,'Proposal Sent',$2)`, [l.contactId, l.requestId])],
    ["stopped_by_staff", (l) => lead.markLead(l.requestId, "stop", "t")],
  ];
  for (const [reason, act] of stops) {
    const l = await makeLead(1.1);
    await settle(l.requestId, "text1");
    eq((await next(l.requestId)).kind, "send", `${reason}: due before`);
    await act(l);
    eq(await next(l.requestId), { kind: "stop", reason }, `stops when ${reason}`);
    eq((await lead.runLeadFollowupPass()).sent, 0, `${reason}: nothing sent`);
    await cleanup();
  }
  const unsub = await makeLead(1.1);
  await settle(unsub.requestId, "text1");
  await q(`UPDATE contacts SET opted_out_email=true WHERE id=$1`, [unsub.contactId]);
  eq((await next(unsub.requestId)).kind, "skip", "an unsubscribed lead gets no email");
  await cleanup();

  // ── Mailbox evidence ──────────────────────────────────────────────────────
  const m = await makeLead(1.1);
  await settle(m.requestId, "text1");
  const classify = (h: Record<string, unknown>) => classifyMailboxMessage({ from: null, subject: null, messageId: null, inReplyTo: null, references: null, autoSubmitted: null, precedence: null,
    xAutoreply: null, xFailedRecipients: null, contentType: null, labelIds: [], ...h } as never);
  await lead.noteLeadMail({ messageId: "auto", rfcId: null, at: new Date(), to: [], classification: classify({ from: m.email, autoSubmitted: "auto-replied" }) });
  eq((await next(m.requestId)).kind, "send", "an out-of-office message does not stop it");
  await lead.noteLeadMail({ messageId: "own", rfcId: "<own@test>", at: ago(1.1), to: [m.email], classification: classify({ labelIds: ["SENT"] }) });
  eq((await next(m.requestId)).kind, "send", "our own sent copy is not a colleague answering");
  const replyAt = new Date(Date.now() - 20 * 60_000);
  const reply = { messageId: "reply1", rfcId: null, at: replyAt, to: [], classification: classify({ from: `Maria <${m.email}>`, subject: "Re: yes" }) };
  await lead.noteLeadMail(reply); await lead.noteLeadMail(reply);
  eq((await receipts(m.requestId)).filter((r) => r.channel === "reply").length, 1, "a replayed message counts once");
  eq(await next(m.requestId), { kind: "stop", reason: "replied" }, "their reply stops it");

  // ── Alerts ────────────────────────────────────────────────────────────────
  const before = mail.length;
  eq((await lead.runLeadFollowupPass()).alerts, 2, "owner and backup are told after 15 minutes: " + JSON.stringify(await receipts(m.requestId)));
  const alerts = mail.slice(before).join("\n");
  ok(alerts.includes("To: scott@libertybancard.com") && alerts.includes("To: backup@example.test"), "both staff emails arrived");
  eq((await lead.runLeadFollowupPass()).alerts, 0, "alerts are not repeated");
  await cleanup();
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, backupUserId: null, enabledAt: ago(40).toISOString() });
  const alone = await makeLead(1.1);
  await lead.noteLeadMail({ ...reply, messageId: "reply-alone", classification: classify({ from: alone.email }) });
  const mark = mail.length;
  eq((await lead.runLeadFollowupPass()).alerts, 2, "with no backup, the owner is told and then reminded");
  eq((mail.slice(mark).join("\n").match(/^To: scott@libertybancard\.com/gm) ?? []).length, 2, "both went to the owner");
  eq((await lead.runLeadFollowupPass()).alerts, 0, "one reminder only");
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  await cleanup();
  const soon = await makeLead(1.1);
  await lead.noteLeadMail({ ...reply, messageId: "reply2", at: new Date(), classification: classify({ from: soon.email }) });
  eq((await lead.runLeadFollowupPass()).alerts, 1, "only the owner at first");
  await lead.markLead(soon.requestId, "answered", "t");
  eq((await lead.readLeads(await lead.getLeadFollowupSettings(), { requestId: soon.requestId, now: new Date() }))[0].waitingSince, null, "marking it answered ends the wait");
  await cleanup();

  // ── Texts ─────────────────────────────────────────────────────────────────
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, textsEnabled: true, enabledAt: ago(40).toISOString() });
  const noon = new Date(); noon.setUTCHours(17, 0, 0, 0);
  // No text goes out on a Sunday or a holiday, so on those days this uses noon on the last ordinary day.
  while (!shared.textWindowOpen(noon, null)) noon.setUTCDate(noon.getUTCDate() - 1);
  const t = await makeLead((Date.now() - noon.getTime()) / DAY + 0.01, { phone: "+13055550199" });
  const texts: string[] = [];
  const sendText = async (i: { body: string; stillDue: () => Promise<boolean> }) => { eq(await i.stillDue(), true, "still due at the last look"); texts.push(i.body); return { success: true, detail: "ghl-1" }; };
  await lead.runLeadFollowupPass({ now: () => noon, sendText: sendText as never });
  eq(texts.length, 0, "no written permission, no text");
  await q(`DELETE FROM followup_effect_receipts WHERE owner_id=$1`, [t.requestId]);
  await q(`INSERT INTO consent_audit_logs(contact_id,channel,action,consented,consent_type,consented_phone) VALUES($1,'sms','opt_in',true,'express_written','(305) 555-0199')`, [t.contactId]);
  await lead.runLeadFollowupPass({ now: () => noon, sendText: sendText as never });
  eq(texts, ["Hi Maria, it's Scott with Liberty Bancard. Thanks for asking about your card processing costs. What's a good time to talk? Reply STOP to opt out."], "exact first text");
  const real = await import("../server/services/lead-followup-sms");
  const [row] = await lead.readLeads(await lead.getLeadFollowupSettings(), { requestId: t.requestId, now: noon });
  eq(await real.sendLeadText({ lead: row, body: "x", stillDue: async () => true }), { success: false, error: "texting_not_connected" }, "the real text sender refuses without a connection");
  const { db } = await import("../server/db");
  const { mayExportContact } = await import("../server/services/ghl-projection-authority");
  await q(`INSERT INTO contact_source_events(contact_id,event_key,source_category,source_type,actor_type) VALUES($1,$2,'website_form','estimate_form','public')`, [t.contactId, `form:estimate_form:${t.requestId}`]);
  eq(await mayExportContact(db, t.contactId), true, "an ordinary new lead may be created in HighLevel");
  await q(`UPDATE contacts SET record_class='test' WHERE id=$1`, [t.contactId]);
  eq(await mayExportContact(db, t.contactId), false, "a test record may not");
  await q(`UPDATE contacts SET record_class='unknown' WHERE id=$1`, [t.contactId]);
  await q(`INSERT INTO contact_provider_projections(contact_id,provider,projection_key,state,terminal_reason) VALUES($1,'ghl',$2,'terminal','pipeline_local_only')`, [t.contactId, `contact:${t.contactId}`]);
  eq(await mayExportContact(db, t.contactId), false, "nor may someone marked to stay out of HighLevel");
  await cleanup();

  // ── The one HighLevel contact a text needs, with contact sync off ─────────
  {
    const { getGhlSyncControl } = await import("../server/services/ghl-sync-control");
    eq((await getGhlSyncControl()).enabled, false, "contact sync is off");
    await q(`DELETE FROM contact_provider_projections WHERE contact_id=$1`, [t.contactId]);
    const { recordPewcDecision } = await import("../server/services/consent-evidence");
    await recordPewcDecision({ contactId: t.contactId, checked: true, source: "estimate_form", ipAddress: "127.0.0.1", userAgent: "test", eventKey: `estimate_form:${t.requestId}`, details: { formType: "estimate_form" } });
    await q(`INSERT INTO outbound_admin_attestations(gate_key,attested_by,attestation_note) VALUES('ghl_sms_a2p_approved','t','test')`);
    Object.assign(process.env, { GHL_PRIVATE_INTEGRATION_TOKEN: "test", GHL_API_KEY: "test", GHL_LOCATION_ID: "loc1" });
    const realFetch = globalThis.fetch;
    const calls: Array<{ method: string; path: string; body: any }> = [];
    let existing: any[] = [], held: any = null, createStatus = 200;
    globalThis.fetch = (async (url: any, init: any = {}) => {
      const u = new URL(String(url)), method = init.method ?? "GET", body = init.body ? JSON.parse(init.body) : null;
      if (u.hostname !== "services.leadconnectorhq.com") return realFetch(url, init);
      calls.push({ method, path: u.pathname, body });
      const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
      if (u.pathname === "/contacts/search/duplicate") return reply(200, { contact: existing[0] ?? null });
      if (method === "POST" && u.pathname === "/contacts/") { if (createStatus !== 200) return reply(createStatus, {}); held = { ...body, id: "ghl-new" }; return reply(201, { contact: held }); }
      if (method === "POST" && u.pathname === "/conversations/messages") return reply(201, { messageId: "msg-1" });
      if (method === "GET" && held && u.pathname === `/contacts/${held.id}`) return reply(200, { contact: held });
      return reply(404, {});
    }) as typeof fetch;
    const again = async () => {
      calls.length = 0;
      await q(`UPDATE contacts SET ghl_contact_id=NULL WHERE id=$1`, [t.contactId]);
      const [l] = await lead.readLeads(await lead.getLeadFollowupSettings(), { requestId: t.requestId, now: noon });
      return real.sendLeadText({ lead: l, body: "Hello", stillDue: async () => true });
    };
    const linked = async () => (await q(`SELECT ghl_contact_id FROM contacts WHERE id=$1`, [t.contactId]))[0].ghl_contact_id;
    const writes = () => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
    try {
      eq(await again(), { success: true, detail: "msg-1" }, "a new lead who agreed is texted while sync is off");
      eq(writes(), ["POST /contacts/", "POST /conversations/messages"], "one contact, one text, nothing else");
      eq(Object.keys(calls.find((c) => c.path === "/contacts/")!.body).sort(), ["companyName", "email", "firstName", "lastName", "locationId", "phone"], "only name, business, email and phone are copied; no tag");
      eq(await linked(), "ghl-new", "the contact is linked");
      existing = [{ id: "ghl-old", email: t.email }]; held = { id: "ghl-old", locationId: "loc1", phone: "+13055550199" };
      eq(await again(), { success: true, detail: "msg-1" }, "someone already in HighLevel is texted");
      eq([writes(), await linked()], [["POST /conversations/messages"], "ghl-old"], "and their record there is not changed");
      held = { ...held, dnd: true };
      eq([(await again()).success, writes()], [false, []], "a HighLevel opt-out still stops it");
      existing = [{ id: "ghl-old", email: "someone-else@example.test" }];
      eq([await again(), writes(), await linked()], [{ success: false, error: "lead_contact_needs_review" }, [], null], "a match on another email is left for a person");
      existing = [{ id: "ghl-taken", email: t.email }];
      const other = await makeLead(0.5); await q(`UPDATE contacts SET ghl_contact_id='ghl-taken' WHERE id=$1`, [other.contactId]);
      eq([await again(), writes()], [{ success: false, error: "lead_contact_needs_review" }, []], "a HighLevel record that belongs to someone else is never used");
      existing = []; createStatus = 400;
      eq([await again(), writes()], [{ success: false, error: "lead_contact_http_400" }, ["POST /contacts/"]], "a refused contact means no text");
      createStatus = 200;
      await q(`UPDATE contacts SET record_class='test' WHERE id=$1`, [t.contactId]);
      eq([(await again().catch(() => ({ success: false }))).success, writes()], [false, []], "a test record is never added");
    } finally {
      globalThis.fetch = realFetch;
      for (const k of ["GHL_PRIVATE_INTEGRATION_TOKEN", "GHL_API_KEY", "GHL_LOCATION_ID"]) delete process.env[k];
    }
    await cleanup();
  }

  // ── Education emails ──────────────────────────────────────────────────────
  {
    const { recordEmailTipsNotice } = await import("../server/services/email-tips-notice");
    const { EMAIL_TIPS_NOTICE } = await import("../shared/email-tips-notice");
    const on = { ...input, tipsEnabled: true, enabledAt: ago(80).toISOString(), tipsEnabledAt: ago(80).toISOString() };
    await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, on);
    const core = shared.LEAD_FOLLOWUP_STEPS.map((x) => x.key);
    const told = async (days: number, tell = true) => {
      const l = await makeLead(days); await settle(l.requestId, ...core);
      if (tell) await recordEmailTipsNotice({ contactId: l.contactId, requestId: l.requestId, body: { email: l.email, emailNoticeId: EMAIL_TIPS_NOTICE.id } });
      return l;
    };
    const yes = await told(17.1), no = await told(17.1, false), left = await told(17.1), sent = await told(17.1), late = await told(60);
    eq(await next(yes.requestId), { kind: "send", step: "tip1", channel: "email" }, "a person told about tips is due the first one");
    eq(await next(no.requestId), { kind: "stop", reason: "finished" }, "a person never told is finished");
    await q(`UPDATE contacts SET unsubscribe_status='unsubscribed',opted_out_email=true WHERE id=$1`, [left.contactId]);
    ok(["stop", "skip"].includes((await next(left.requestId)).kind), "an unsubscribe ends the tips");
    await q(`INSERT INTO merchant_applications(contact_id) VALUES($1)`, [sent.contactId]);
    eq((await next(sent.requestId)).kind, "stop", "an application ends them too");
    const n0 = mail.length;
    const pass = await lead.runLeadFollowupPass();
    const out = mail.slice(n0).filter((m) => m.includes(`To: ${yes.email}`)).join("\n").replace(/=\r\n/g, "");
    ok(out.includes("Subject: What are you actually paying to take cards?") && /unsubscribe/i.test(out), "the first tip went out with an unsubscribe link: " + JSON.stringify(pass));
    eq(mail.slice(n0).filter((m) => [no, left, sent].some((l) => m.includes(`To: ${l.email}`))).length, 0, "and to nobody else");
    eq(await touch(yes.contactId), ["sent"], "it counts toward the shared limit");
    eq((await lead.runLeadFollowupPass()).sent, 0, "the next one waits its turn");
    await lead.noteLeadMail({ ...reply, messageId: "reply-late", at: new Date(), classification: classify({ from: late.email }) });
    eq(await next(late.requestId), { kind: "stop", reason: "replied" }, "an answer two months later is still noticed");
    await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...on, tipsEnabled: false, tipsEnabledAt: null });
    const first = await lead.saveLeadFollowupSettings({ ...input, tipsEnabled: true }, "t");
    ok(Math.abs(Date.parse(first.tipsEnabledAt!) - Date.now()) < 5000 && first.enabledAt === on.enabledAt, "switching tips on starts them from now and leaves follow-up alone");
    eq((await lead.saveLeadFollowupSettings({ ...input, tipsEnabled: true, responseMinutes: 20 }, "t")).tipsEnabledAt, first.tipsEnabledAt, "another change keeps that start");
    await cleanup();
  }

  // ── Uncertain sends ───────────────────────────────────────────────────────
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  const u = await makeLead(1.1);
  await settle(u.requestId, "text1");
  let tries = 0;
  const lost = async () => { tries++; return { success: false, outcome: "uncertain", error: "socket closed" }; };
  await lead.runLeadFollowupPass({ sendEmail: lost }); await lead.runLeadFollowupPass({ sendEmail: lost });
  eq(tries, 1, "an uncertain email is never sent again");
  eq(await touch(u.contactId), ["dispatching"], "and still counts toward the limit");

  // ── Who may see and change it ─────────────────────────────────────────────
  const { default: express } = await import("express");
  const { registerLeadFollowupRoutes } = await import("../server/routes/lead-followup");
  const roleOf: Record<string, string> = {};
  for (const role of ["admin", "manager", "agent"]) {
    const [r] = await q(`SELECT id,email,role,auth_epoch,account_version FROM users WHERE id=$1`, [{ admin: owner, manager: backup, agent }[role]]);
    roleOf[role] = r;
  }
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => { const u: any = roleOf[String(req.headers["x-role"])]; req.isAuthenticated = () => !!u; req.user = u && { ...u, authEpoch: u.auth_epoch, accountVersion: u.account_version };
    req.session = { userId: u?.id, authEpoch: u?.auth_epoch, authenticatedAt: Date.now() }; next(); });
  registerLeadFollowupRoutes(app);
  const web = app.listen(0, "127.0.0.1");
  await new Promise((r) => web.once("listening", r));
  const call = async (role: string, method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${(web.address() as net.AddressInfo).port}/api/admin/lead-followup${path}`, { method, headers: { "x-role": role, "content-type": "application/json", connection: "close" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) });
    return { status: r.status, body: await r.json() as any };
  };
  eq((await call("nobody", "GET", "")).status, 401, "signed out is refused");
  eq((await call("agent", "GET", "")).status, 403, "an agent is refused");
  eq((await call("manager", "GET", "")).status, 200, "a manager can read it");
  eq((await call("manager", "PUT", "", input)).status, 403, "a manager cannot turn it on");
  eq((await call("admin", "PUT", "", { ...input, staffedStartHour: 18, staffedEndHour: 9 })).status, 400, "impossible hours are refused");
  eq((await call("admin", "PUT", "", { ...input, enabled: false })).body.settings.enabled, false, "an admin can turn it off");
  const words = (await call("manager", "GET", "/preview")).body;
  ok(words.firstEmails.length === 10 && words.followUps.length === 17 && words.followUps.filter((m: any) => m.tip).length === 10, "every message can be read before it is used");
  eq((await call("admin", "POST", `/${u.requestId}/stop`)).status, 200, "one lead can be stopped");
  eq((await call("admin", "POST", "/not-an-id/stop")).status, 404, "an unknown lead is refused");
  web.close();
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });

  // A Facebook or Instagram lead, stored the way its intake stores it, and the text box on the free analysis form.
  const refs = { schema: "wc-inquiry-v1", mode: "general_inquiry", intent: "processing", attribution: { landingPage: "meta:instant-form/100001" },
    note: "Meta Instant Form • PROCESSING\nBusiness: Retail store\nPayments: Online\nRequest: Compare my costs\nMonthly card volume: $10,000 to under $25,000\nMeta lead 200001 / form 100001" };
  const metaLead = await makeLead(0, { source: "general_inquiry" });
  await q(`UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1`, [metaLead.requestId, JSON.stringify(refs)]);
  const nowSettings = await lead.getLeadFollowupSettings();
  const on = { ...nowSettings, enabled: true, enabledAt: ago(30).toISOString() };
  const read = async (requestId: string) => (await lead.readLeads(on, { requestId, now: new Date() }))[0];
  eq((await read(metaLead.requestId)).message.answers, { meta: true, wants: "costs", takesPayments: "online", monthlyVolume: "$10,000 to $25,000", notTakingCards: false, provider: null }, "a Meta lead is included, with its answers");
  eq((await read(metaLead.requestId)).facts.canText, false, "a Meta lead has no text permission recorded");
  await q(`INSERT INTO consent_audit_logs(contact_id,channel,action,consented,consent_type,consented_phone) SELECT id,'sms','opt_in',true,'express_written',phone FROM contacts WHERE id=$1`, [metaLead.contactId]);
  eq((await read(metaLead.requestId)).facts.canText, false, "an older written yes does not replace the box on the Meta form");
  await q(`UPDATE inbound_requests SET attribution_refs='{}' WHERE id=$1`, [metaLead.requestId]);
  eq((await read(metaLead.requestId)).facts.canText, true, "the same yes still counts for a website form");
  await q(`UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1`, [metaLead.requestId, JSON.stringify(refs)]);
  const { recordMetaTextPermission, readMetaTextPermissions } = await import("../server/services/meta-text-permission");
  const yes = await makeLead(0, { source: "general_inquiry", phone: "+13055550177" });
  const grant = { contactId: yes.contactId, requestId: yes.requestId, phone: "(305) 555-0177", formId: "100001", leadId: "200009", at: new Date() };
  await recordMetaTextPermission(grant); await recordMetaTextPermission(grant);
  eq((await q(`SELECT count(*)::int n FROM consent_audit_logs WHERE event_key=$1`, [`meta_text:${yes.requestId}`]))[0].n, 1, "a repeated yes is kept once");
  eq((await read(yes.requestId)).facts.canText, true, "a Meta lead who said yes can be texted");
  await q(`UPDATE contacts SET phone='+13055550178' WHERE id=$1`, [yes.contactId]);
  eq((await read(yes.requestId)).facts.canText, false, "but not at a different number");
  await q(`UPDATE contacts SET phone='+13055550177', sms_status='opted_out' WHERE id=$1`, [yes.contactId]);
  eq((await read(yes.requestId)).facts.canText, false, "and not after STOP");

  // The checkbox, read from Meta during a real pass (fake Meta, fake texting).
  await cleanup();
  const { choicesFixture } = await import("./meta-form-fixture");
  const metaTexter = async (leadId: string, phone: string) => {
    const l = await makeLead(0.001, { source: "general_inquiry", phone });
    await q(`UPDATE inbound_requests SET caller_scope='provider:liberty-meta', attribution_refs=$2 WHERE id=$1`, [l.requestId,
      JSON.stringify({ ...refs, submittedPhone: phone, note: refs.note.replace("200001", leadId) })]);
    return l;
  };
  const ticked = await metaTexter("210001", "+13055550181"), unticked = await metaTexter("210002", "+13055550182"), down = await metaTexter("210003", "+13055550183");
  const calls: string[] = [];
  const tickedAt = new Date(Date.now() - 100_000).toISOString().replace(/\.\d+Z$/, "+0000");
  const fakeMeta = (async (url: unknown, init?: RequestInit) => {
    const path = new URL(String(url)).pathname.split("/").pop()!;
    calls.push(path);
    eq(init?.method, "GET", "Meta is only ever read");
    if (path === "210003") return new Response("{}", { status: 500 });
    return Response.json(path === "100001"
      ? choicesFixture(path, tickedAt, "text_me", "share")
      : { id: path, form_id: "100001", created_time: tickedAt, custom_disclaimer_responses: [{ checkbox_key: "text_me", is_checked: path === "210001" ? "1" : "" }, { checkbox_key: "share", is_checked: path === "210001" ? "" : "1" }],
        field_data: [{ name: "phone_number", values: [`+1305555018${path.slice(-1)}`] }] });
  }) as typeof fetch;
  const textOn = { ...input, textsEnabled: true, enabledAt: ago(40).toISOString() };
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, textOn);
  await lead.runLeadFollowupPass({ readMeta: fakeMeta });
  eq(calls.length, 0, "with no form listed, Meta is not asked");
  for (const l of [ticked, unticked, down]) await q(`DELETE FROM followup_effect_receipts WHERE owner_id=$1`, [l.requestId]);
  process.env.LIBERTY_META_TEXT_FORMS = "100001"; process.env.META_CRM_LEADS_READ_TOKEN = "fixture";
  await lead.runLeadFollowupPass({ readMeta: fakeMeta });
  const allowed = async (l: { requestId: string }) => (await read(l.requestId)).facts.canText;
  eq([await allowed(ticked), await allowed(unticked), await allowed(down)], [true, false, false], "only the ticked box gives permission");
  eq((await receipts(down.requestId)).length, 0, "while Meta cannot be read, the first text waits instead of being dropped");
  eq((await receipts(unticked.requestId)).map((r) => r.detail), ["skipped:no_channel"], "an unticked box means no text");
  const asked = calls.length;
  await lead.runLeadFollowupPass({ readMeta: fakeMeta });
  eq(calls.slice(asked), ["210003"], "known answers are not asked for again");
  // Twenty-five leads Meta will not show must not keep an older one from being read, or cost it its place.
  const older = await metaTexter("220099", "+13055550189");
  await q(`UPDATE inbound_requests SET source_received_at=now()-interval '20 minutes' WHERE id=$1`, [older.requestId]);
  for (let i = 0; i < 25; i++) await metaTexter(String(220000 + i), `+1305556${String(1000 + i)}`);
  const seen: string[] = [];
  const stubborn = (async (url: unknown) => { const path = new URL(String(url)).pathname.split("/").pop()!; seen.push(path); return path === "220099"
    ? Response.json({ id: path, form_id: "100001", created_time: new Date(Date.now() - 20 * 60_000).toISOString().replace(/\.\d+Z$/, "+0000"), field_data: [{ name: "phone_number", values: ["+13055550189"] }],
        custom_disclaimer_responses: [{ checkbox_key: "text_me", is_checked: "1" }, { checkbox_key: "share", is_checked: "" }] })
    : new Response("{}", { status: 500 }); }) as typeof fetch;
  const pass1 = await readMetaTextPermissions(new Date(), stubborn);
  eq([seen.length, seen.includes("220099"), pass1.waiting.has(older.requestId)], [20, false, true], "a lead not reached yet still waits for its answer");
  await readMetaTextPermissions(new Date(Date.now() + 1000), stubborn);
  ok(seen.includes("220099") && await allowed(older), "the next pass reaches it, and its tick counts");
  const late = await readMetaTextPermissions(new Date(Date.now() + 40 * 60_000), stubborn);
  eq([late.waiting.size, late.overdue], [0, 26], "answers still missing after the wait are reported to staff");
  delete process.env.LIBERTY_META_TEXT_FORMS; delete process.env.META_CRM_LEADS_READ_TOKEN;
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  const f = await makeLead(0, { source: "free_analysis" });
  const [{ phone }] = await q(`SELECT phone FROM contacts WHERE id=$1`, [f.contactId]);
  await q(`UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1`, [f.requestId, JSON.stringify({ phone })]);
  eq((await read(f.requestId)).facts.canText, false, "free analysis without the box ticked is not texted");
  await q(`INSERT INTO consent_audit_logs(contact_id,channel,action,consented,consent_type,source,event_key) VALUES($1,'sms','opt_in',true,'general_optin','free_analysis_quiz',$2)`, [f.contactId, `free_analysis:${f.requestId}:sms`]);
  eq((await read(f.requestId)).facts.canText, true, "free analysis with the box ticked can be texted");
  await q(`UPDATE contacts SET phone='+13055550999' WHERE id=$1`, [f.contactId]);
  eq((await read(f.requestId)).facts.canText, false, "but not at a different number");

  const status = await lead.readLeadFollowupStatus();
  ok(status.ready.repliesRead && status.ready.postalAddress && status.ready.backup && status.leads.length === 30, "status is readable");

  // More leads than one page holds: every one is read, once, and the newest is never missed.
  await cleanup();
  await q(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,source_received_at,contact_id,submitted_email,manifest_version,manifest_hash,lifecycle_state)
    SELECT 'page-'||g,'page-'||g,md5('p'||g)||md5('p'||g),'website_form','estimate_form','sales_request','public','anonymous',now()-interval '10 days'+(g/3)*interval '1 second',$1,'page@example.test','inbound-v1',repeat('a',64),'accepted' FROM generate_series(1,1005) g`, [f.contactId]);
  const newest = await makeLead(1.1);
  await settle(newest.requestId, "text1");
  const paged: string[] = [];
  for await (const page of lead.leadPages(on, { now: new Date() })) paged.push(...page.map((l) => l.requestId));
  const many = (await q(`SELECT id::text FROM inbound_requests WHERE idempotency_key LIKE 'page-%'`)).map((r) => r.id), once = new Set(paged);
  eq([many.length, paged.length - once.size, [...many, newest.requestId].filter((id) => !once.has(id)).length], [1005, 0, 0], "long lists are read to the end without repeats");
  await storage.setSystemSetting(shared.LEAD_FOLLOWUP_SETTINGS_KEY, { ...input, enabledAt: ago(40).toISOString() });
  const reached: string[] = [];
  await lead.runLeadFollowupPass({ sendEmail: async (p) => { reached.push(p.inboundRequestId ?? ""); return { success: true, messageId: `page-${reached.length}` }; } });
  ok(reached.includes(newest.requestId), "the newest lead gets its follow-up behind a thousand older ones");
  console.log(`${checks} lead follow-up database checks passed`);
  process.exit(0);
} catch (error) {
  // Exit at once: an open listener or pool would otherwise hide the failure behind a hang.
  console.error(error);
  process.exit(1);
}
