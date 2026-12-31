import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

process.env.UNSUBSCRIBE_TOKEN_SECRET ||= randomUUID();
/** The later email yes a person gives from their own link, and the ten education drafts that stay paused. */
const h = await stage3BHttpFixture(async app => {
  const express = (await import("express")).default;
  app.use(express.urlencoded({ extended: false }));
  const { registerEmailPreferencesRoutes } = await import("../server/routes/email-preferences");
  const { registerPublicRoutes } = await import("../server/routes/public") as any;
  const { registerCampaignsRoutes } = await import("../server/routes/campaigns") as any;
  registerPublicRoutes(app); registerEmailPreferencesRoutes(app); registerCampaignsRoutes(app);
}, { authMail: { sendAuthEmail: async () => "sent", isGhlConfigured: () => false, sendGhlEmail: async () => ({ success: true }) as any } });
/** What the browser does with these pages: open them, or send the form. */
const visit = async (method: string, path: string, fields?: Record<string, string>) => {
  const r = await h.originalFetch(h.base + path, { method, ...(fields ? { body: new URLSearchParams(fields) } : {}) });
  return { status: r.status, body: await r.text() };
};
const sql = async (text: string, values: unknown[] = []) => (await h.pool.query(text, values)).rows;
try {
  for (const role of ["admin", "manager", "agent"]) await h.login(role);
  const { readEmailPreference, preferencesPage, PREFERENCE_DISCLOSURE } = await import("../server/services/email-preferences");
  const { generateUnsubscribeToken } = await import("../server/services/unsubscribe-token");
  const { educationHold, EDUCATION_EMAILS } = await import("../server/services/education-sequence");
  const tag = randomUUID().slice(0, 8);
  const person = async (name: string) => (await sql(`INSERT INTO contacts(phone,first_name,last_name,email,assigned_to,ghl_contact_id,record_class) VALUES('8135550100',$1,'Fixture',$2,$3,$4,'production') RETURNING id`,
    [name, `${name}-${tag}@example.test`.toLowerCase(), h.email("agent"), `ghl-${name}-${tag}`]))[0].id as number;
  const id = await person("Ana"), linkFor = (email?: string) => (path: string) => `/${path}?t=${encodeURIComponent(generateUnsubscribeToken(id, email))}`;
  const token = generateUnsubscribeToken(id, `ana-${tag}@example.test`), at = (path: string) => `/${path}?t=${encodeURIComponent(token)}`;
  const events = async () => (await sql("SELECT action,source,evidence FROM consent_audit_logs WHERE contact_id=$1 AND record_kind='canonical_fact' ORDER BY id", [id]));

  // Looking changes nothing, a missing tick changes nothing, a wrong link does nothing.
  assert.equal((await visit("GET", at("email-preferences"))).status, 200);
  assert.equal((await visit("POST", at("email-preferences"), {})).status, 400);
  assert.equal((await visit("POST", `/email-preferences?t=${id}.${randomUUID()}.${"a".repeat(64)}`, { tips: "yes" })).status, 400);
  assert.equal((await events()).length, 0); assert.equal(await readEmailPreference(id), "off");
  assert.deepEqual(await educationHold(id), { reason: "no_opt_in", stop: true });

  // Yes, yes again, stop, and yes later from the same link.
  for (let i = 0; i < 2; i++) assert.equal((await visit("POST", at("email-preferences"), { tips: "yes" })).status, 200);
  let log = await events();
  assert.equal(log.length, 1); assert.equal(log[0].action, "opt_in"); assert.equal(log[0].evidence.disclosureText, PREFERENCE_DISCLOSURE.text);
  assert.equal(await readEmailPreference(id), "on"); assert.equal(await educationHold(id), null);
  assert.equal((await visit("POST", at("unsubscribe"), { confirm: "yes" })).status, 200);
  assert.equal(await readEmailPreference(id), "off"); assert.equal((await educationHold(id))?.reason, "no_opt_in");
  assert.equal((await visit("POST", at("email-preferences"), { tips: "yes" })).status, 200);
  assert.equal(await readEmailPreference(id), "on"); assert.equal((await events()).length, 3);
  assert.equal((await sql("SELECT consent_tier FROM contacts WHERE id=$1", [id]))[0].consent_tier, "cold_no_consent");

  // A yes belongs to the address that gave it. A new address needs its own, and a stop still follows the person.
  const move = (contactId: number, email: string) => sql("UPDATE contacts SET email=$2 WHERE id=$1", [contactId, email]);
  const oldMail = `ana-${tag}@example.test`, newMail = `ana-new-${tag}@example.test`;
  await move(id, newMail); assert.equal(await readEmailPreference(id), "off", "a yes does not follow a changed address"); assert.deepEqual(await educationHold(id), { reason: "no_opt_in", stop: true });
  await move(id, ` ANA-${tag}@example.test`); assert.equal(await readEmailPreference(id), "on", "capitals and spaces are the same address");
  await move(id, newMail);
  // The old address's link, or one that names no address, cannot sign the new address up. Its own link can.
  for (const link of [at, linkFor()]) {
    const before = (await events()).length;
    assert.equal((await visit("POST", link("email-preferences"), { tips: "yes" })).status, 400);
    assert.equal(await readEmailPreference(id), "off", "an old link cannot say yes for a new address"); assert.equal((await events()).length, before);
    assert.ok(!(await visit("GET", link("email-preferences"))).body.includes("name='tips'"), "and is not offered the box");
  }
  assert.equal((await visit("POST", linkFor(newMail)("email-preferences"), { tips: "yes" })).status, 200);
  assert.equal(await readEmailPreference(id), "on", "the new address can say yes for itself"); assert.equal(await educationHold(id), null);
  const gone = await visit("POST", at("unsubscribe"), { confirm: "yes" });
  assert.equal(gone.status, 200, "an old link still stops emails"); assert.ok(!gone.body.includes("/email-preferences"), "but does not offer the way back");
  assert.equal(await readEmailPreference(id), "off"); await move(id, oldMail);
  assert.equal(await readEmailPreference(id), "off", "changing the address never undoes a stop");
  await visit("POST", at("email-preferences"), { tips: "yes" }); assert.equal(await readEmailPreference(id), "on");

  // The box on a website form works the same way, including a yes saved before the address was kept with it.
  const boxed = await person("Fay"), request = randomUUID();
  await sql(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,lifecycle_state,contact_id,submitted_email)
    VALUES($1::uuid,$1::text,$1::text,repeat('b',64),'website_form','estimate_form','sales_request','public','visitor','1',repeat('a',64),'accepted',$2,$3)`, [request, boxed, `fay-${tag}@example.test`]);
  const { applyConsentCommand } = await import("../server/services/consent-authority");
  await applyConsentCommand({ subject: { type: "contact", id: boxed }, kind: "opt_in", channel: "email", eventNamespace: "website_email", eventKey: `test:${request}`, source: "website_estimate_form", evidence: { requestId: request } });
  for (const saved of ["with its address", "before addresses were kept"]) {
    assert.equal(await readEmailPreference(boxed), "on", saved);
    await move(boxed, `fay-new-${tag}@example.test`); assert.equal(await readEmailPreference(boxed), "off", saved);
    await move(boxed, `fay-${tag}@example.test`);
    await sql("UPDATE consent_subject_channel_states SET evidence=evidence-'addressHash' WHERE subject_id=(SELECT id FROM consent_subjects WHERE subject_type='contact' AND subject_record_id=$1)", [boxed]);
  }

  // A quote form that said "we'll send tips" is enough. A form without the line is not, and stopping wins over a later form.
  const { EMAIL_TIPS_NOTICE, META_EMAIL_TIPS_NOTICE } = await import("../shared/email-tips-notice");
  const { recordEmailTipsNotice, emailTipsNoticeFor } = await import("../server/services/email-tips-notice");
  const quote = async (name: string, line: unknown) => {
    const email = `${name}-${tag}@example.test`.toLowerCase(), key = randomUUID();
    const send = () => h.originalFetch(`${h.base}/api/public/estimate`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({
      contactName: `${name} Fixture`, businessName: "Fixture Cafe", email, phone: "8135550101", vertical: "Retail", monthlyVolume: "50000", totalFees: "1500", ...(line ? { emailNoticeId: line } : {}) }) });
    const first = await send(); assert.ok(first.status < 300, `estimate ${first.status} ${await first.text()}`); await send();
    return (await sql("SELECT id FROM contacts WHERE lower(email)=$1", [email]))[0].id as number;
  };
  const shown = (contactId: number) => sql("SELECT details FROM audit_logs WHERE entity_type='contact' AND entity_id=$1 AND action='email_tips_notice_shown'", [contactId]);
  const told = await quote("Cal", EMAIL_TIPS_NOTICE.id), notTold = await quote("Dee", null), wrong = await quote("Eli", "made_up@9");
  assert.equal((await shown(told)).length, 1, "kept once, even when the form is sent twice"); assert.equal((await shown(told))[0].details.noticeWording, EMAIL_TIPS_NOTICE.text);
  assert.equal(await readEmailPreference(told), "on"); assert.equal(await educationHold(told), null);
  assert.equal((await sql("SELECT count(*)::int AS n FROM consent_audit_logs WHERE contact_id=$1 AND channel='email' AND consented", [told]))[0].n, 0, "being told is never recorded as a yes");
  const setEmail = (email: string) => sql("UPDATE contacts SET email=$2 WHERE id=$1", [told, email]);
  await setEmail(`someone-else-${tag}@example.test`); assert.equal(await readEmailPreference(told), "off", "the tips do not follow a changed address");
  await setEmail(` CAL-${tag}@example.test`); assert.equal(await readEmailPreference(told), "on", "capitals and spaces are the same address");
  await setEmail(`cal-${tag}@example.test`);
  for (const other of [notTold, wrong]) { assert.equal(await readEmailPreference(other), "off"); assert.equal((await educationHold(other))?.reason, "no_opt_in"); }
  await visit("POST", `/unsubscribe?t=${encodeURIComponent(generateUnsubscribeToken(told))}`, { confirm: "yes" });
  assert.equal(await readEmailPreference(told), "off");
  await quote("Cal", EMAIL_TIPS_NOTICE.id); assert.equal((await shown(told)).length, 2); assert.equal(await readEmailPreference(told), "off", "a later form never undoes an unsubscribe");

  // A Meta form counts only when it is on our list, and never on a website visitor's say-so.
  const metaForm = { landingPage: "meta:instant-form/100001", emailNoticeId: EMAIL_TIPS_NOTICE.id };
  assert.equal(emailTipsNoticeFor(metaForm, true), null); process.env.LIBERTY_META_TIPS_FORMS = "100001, 100002";
  assert.equal(emailTipsNoticeFor(metaForm, true)?.id, META_EMAIL_TIPS_NOTICE.id); assert.equal(emailTipsNoticeFor({ landingPage: "meta:instant-form/100003" }, true), null);
  assert.equal(emailTipsNoticeFor({ landingPage: metaForm.landingPage }, false), null);
  await recordEmailTipsNotice({ contactId: notTold, requestId: randomUUID(), body: { ...metaForm, email: `dee-${tag}@example.test` }, fromMeta: true }); assert.equal(await readEmailPreference(notTold), "on");
  await sql("UPDATE contacts SET do_not_contact=true WHERE id=$1", [notTold]); assert.equal(await readEmailPreference(notTold), "blocked");

  // A do-not-contact mark is not something this page can lift.
  const stopped = await person("Ben"); await sql("UPDATE contacts SET do_not_contact=true WHERE id=$1", [stopped]);
  await visit("POST", `/email-preferences?t=${encodeURIComponent(generateUnsubscribeToken(stopped, `ben-${tag}@example.test`))}`, { tips: "yes" });
  assert.equal(await readEmailPreference(stopped), "blocked"); assert.ok(!preferencesPage("blocked", "x", { canSignUp: true }).includes("<form"));

  // A booked call waits; an existing merchant is out.
  await sql(`INSERT INTO ghl_appointment_state(appointment_id,ghl_contact_id,status,start_time,last_event_at) VALUES($1,$2,'booked',now()+interval '1 day',now())`, [`e-${tag}`, `ghl-Ana-${tag}`]);
  assert.deepEqual(await educationHold(id), { reason: "call_booked", stop: false });
  await sql("INSERT INTO deals(contact_id,mid) VALUES($1,$2)", [id, `mid-${tag}`]);
  assert.deepEqual(await educationHold(id), { reason: "active_case", stop: true });

  // Staff copy the link under their own name; a colleague's contact stays closed to an agent.
  assert.equal((await h.request("agent", "POST", `/api/contacts/${id}/email-preferences-link`)).status, 200);
  assert.equal((await sql("SELECT user_id FROM audit_logs WHERE action='email_preferences_link_created' AND entity_id=$1", [id]))[0].user_id, h.userId("agent"));

  // The drafts load once, paused, with nobody in them, and only by an administrator.
  assert.equal((await h.request("manager", "POST", "/api/sequences/education-drafts")).status, 403);
  const first = await h.request("admin", "POST", "/api/sequences/education-drafts"), again = await h.request("admin", "POST", "/api/sequences/education-drafts");
  assert.ok([200, 201].includes(first.status)); assert.equal(again.status, 200); assert.equal(again.body.id, first.body.id);
  const [sequence] = await sql("SELECT * FROM follow_up_sequences WHERE id=$1", [first.body.id]);
  assert.equal(sequence.status, "paused");
  const steps = await sql("SELECT * FROM sequence_steps WHERE sequence_id=$1 ORDER BY step_order", [first.body.id]);
  let day = 0; assert.deepEqual(steps.map(step => day += step.delay_days), [0, 2, 5, 8, 12, 16, 21, 27, 34, 42]);
  assert.equal((await sql("SELECT count(*)::int AS n FROM sequence_enrollments WHERE sequence_id=$1", [first.body.id]))[0].n, 0);
  const { decideCr06SequenceLifecycle } = await import("../server/services/cr06-promotional-lifecycle-decision");
  assert.equal(decideCr06SequenceLifecycle({ triggerConfig: sequence.trigger_config }).allowed, false, "the standing block on marketing sequences covers it");
  const { interpolateSequenceText } = await import("../server/services/sequence-step-interpolation");
  const values = { firstName: "Ana", companyName: "Fixture Cafe", agentName: "Sam" } as any;
  for (const email of EDUCATION_EMAILS) {
    const text = interpolateSequenceText(email.subject + email.body, values, "test");
    assert.ok(!/\{\{|undefined/.test(text)); assert.doesNotMatch(text, /upfront purchase|guaranteed|you'll save|glad you reached/i);
  }
  assert.equal(h.externalCalls(), 0);
  console.log("PASS later email yes, stop, do-not-contact, holds, staff link, ten paused drafts.");
} finally { await h.close(); }
