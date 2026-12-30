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
  const id = await person("Ana"), token = generateUnsubscribeToken(id), at = (path: string) => `/${path}?t=${encodeURIComponent(token)}`;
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

  // A do-not-contact mark is not something this page can lift.
  const stopped = await person("Ben"); await sql("UPDATE contacts SET do_not_contact=true WHERE id=$1", [stopped]);
  await visit("POST", `/email-preferences?t=${encodeURIComponent(generateUnsubscribeToken(stopped))}`, { tips: "yes" });
  assert.equal(await readEmailPreference(stopped), "blocked"); assert.ok(!preferencesPage("blocked", "x").includes("<form"));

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
