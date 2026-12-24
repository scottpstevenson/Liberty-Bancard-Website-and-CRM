/** Real routes, sessions and database: unknown senders, voicemail, mixed-case owners, the record panel and paged sequence readiness. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
applyCertificationProviderDenyBoundary({ fatal: true });
process.env.GHL_LOCATION_ID = "fixture";
const h = await stage3BHttpFixture(async app => {
  app.use((await import("../server/services/crm-protection")).crmProtectionFence);
  (await import("../server/routes/inbox")).registerInboxRoutes(app, { config: () => ({ apiKey: "synthetic", locationId: "fixture" }), read: async () => { throw new Error("No provider read"); } } as any);
  (await import("../server/routes/communications-workspace")).registerCommunicationsWorkspace(app);
  (await import("../server/routes/crm-job-health")).registerCrmJobHealth(app);
}, undefined, { backgroundProfile: "off" });
const q = async (s: string, p: unknown[] = []) => (await h.pool.query(s, p)).rows;
const count = async (table: string) => (await q(`SELECT count(*)::int n FROM ${table}`))[0].n as number;
try {
  const mixed = h.email("agent").replace(/^./, c => c.toUpperCase()).replace("example.test", "Example.Test");
  const [own] = await q("INSERT INTO contacts(first_name,last_name,phone,email,company_name,assigned_to,record_class) VALUES('Own','Contact','+15555550151','own@example.test','Own Shop',$1,'production') RETURNING id", [mixed]);
  const [other] = await q("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Other','Contact','+15555550152',$1,'production') RETURNING id", [h.email("other")]);
  const [archived] = await q("INSERT INTO contacts(first_name,last_name,phone,record_class,archived_at) VALUES('Old','Contact','+15555550153','production',now()) RETURNING id");
  await q("INSERT INTO deals(contact_id,name,stage,owner,record_class) VALUES($1,'Own deal','New Lead',$2,'production'),($1,'Hidden deal','New Lead',$3,'production')", [own.id, mixed, h.email("other")]);

  // Voicemail reaches the Inbox as it is saved, once, and the owner sees it whatever the case of the saved address.
  const say = (contact: number, body: string, extra = {}) => q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata,external_message_id) VALUES($1,'inbound','voicemail','ghl',$2,'received',$3,$4) RETURNING id", [contact, body, { nativeAccountId: "fixture", nativeThreadId: "t", duration: 12, ...extra }, randomUUID()]);
  await say(own.id, "call me about terminals"); await say(other.id, "someone else");
  const voicemail = await h.request("agent", "GET", "/api/inbox/items?channel=all&limit=50");
  assert.equal(voicemail.status, 200, JSON.stringify(voicemail.body)); assert.deepEqual(voicemail.body.items.map((i: any) => [i.channel, i.body]), [["voicemail", "call me about terminals"]]);
  assert.equal((await h.request("admin", "GET", "/api/inbox/items?channel=all&limit=50")).body.items.length, 2);
  await q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status) VALUES($1,'outbound','voicemail','ghl','ours','sent')", [own.id]);
  assert.equal(await count("inbox_items"), 2, "Outbound voicemail is not an inbox message");
  console.log("PASS voicemail reaches the Inbox once, and a mixed-case owner address still belongs to its owner");

  // The record beside the message. The shared per-record access check has its own case tests; this uses the exact address.
  await q("UPDATE contacts SET assigned_to=$2 WHERE id=$1", [own.id, h.email("agent")]);
  const record = await h.request("agent", "GET", `/api/inbox/contacts/${own.id}/record`);
  assert.equal(record.status, 200, JSON.stringify(record.body)); assert.equal(record.body.deal.name, "Own deal", "Another owner's deal stays hidden from an agent"); assert.equal(record.body.company.name, "Own Shop");
  assert.notEqual((await h.request("agent", "GET", `/api/inbox/contacts/${other.id}/record`)).status, 200);
  for (const role of ["merchant", "affiliate", "partner"]) assert.equal((await h.request(role, "GET", `/api/inbox/contacts/${own.id}/record`)).status, 403, role);
  console.log("PASS the record panel follows contact and deal ownership");

  // Unknown senders through the real webhook handler.
  const { handleGhlWebhook } = await import("../server/services/ghl"); const before = { contacts: await count("contacts"), sends: await count("outbound_send_log"), tasks: await count("tasks") };
  const sender = `remote-${randomUUID()}`, message = (over: object) => ({ type: "InboundMessage", direction: "inbound", messageType: "SMS", locationId: "fixture", contactId: sender, phone: "+15555550199", firstName: "Pat", messageId: randomUUID(), body: "Do you support my register?", dateAdded: new Date().toISOString(), ...over });
  const first = message({}); await handleGhlWebhook(first); await handleGhlWebhook(first); await handleGhlWebhook(message({ body: "STOP texting me" })); await handleGhlWebhook(message({ locationId: "someone-else" })).catch(() => undefined);
  const unknown = "/api/inbox/items?channel=all&limit=50&sender=unknown";
  const list = await h.request("admin", "GET", unknown); assert.equal(list.status, 200, JSON.stringify(list.body)); assert.equal(list.body.items.length, 2, "Stored once each; another workspace's message is not kept");
  assert.deepEqual({ contacts: await count("contacts"), sends: await count("outbound_send_log"), tasks: await count("tasks") }, before, "No contact is created and nothing is sent");
  assert.equal((await h.request("agent", "GET", unknown)).body.items?.length ?? 0, 0, "A rep never sees an unlinked sender");
  const target = list.body.items.find((i: any) => i.body === first.body), at = `/api/inbox/items/${encodeURIComponent(target.id)}`;
  const detail = await h.request("admin", "GET", at); assert.equal(detail.status, 200); assert.equal(detail.body.detailAccess, "unlinked_message_read"); assert.ok(detail.body.version >= 1);
  assert.notEqual((await h.request("agent", "GET", at)).status, 200);
  const link = (role: string, contactId: number, expectedVersion = detail.body.version) => h.request(role, "POST", `${at}/link-contact`, { contactId, expectedVersion });
  assert.equal((await link("agent", own.id)).status, 403); assert.notEqual((await link("admin", archived.id)).status, 200); assert.equal((await link("admin", own.id, 99)).status, 409); assert.equal((await h.request("admin", "POST", `${at}/link-contact`, { contactId: own.id, expectedVersion: 1, extra: true })).status, 400);
  assert.equal((await q("SELECT count(*)::int n FROM inbox_items WHERE contact_id IS NULL"))[0].n, 2, "A refused link changes nothing");
  const linked = await link("manager", own.id); assert.equal(linked.status, 200, JSON.stringify(linked.body)); assert.equal(linked.body.linked, 2); assert.equal(linked.body.optOuts, 1);
  assert.equal((await q("SELECT count(*)::int n FROM audit_logs WHERE action='inbox_sender_linked'"))[0].n, 1);
  assert.equal((await q("SELECT sms_status='opted_out' AND consent_sms IS NOT TRUE AS stopped FROM contacts WHERE id=$1", [own.id]))[0].stopped, true, "The stop request now applies to the contact");
  assert.equal((await h.request("agent", "GET", "/api/inbox/items?channel=all&limit=50")).body.items.length, 3, "The owner can read the linked messages");
  assert.equal(await count("outbound_send_log"), before.sends);
  console.log("PASS unknown senders are kept once, shown to managers only, linked with an audit record, and a stop request is honoured");

  // Every member of a large sequence is checked in bounded pages.
  const [sequence] = await q("INSERT INTO follow_up_sequences(name,trigger_type,status) VALUES('Large','manual','active') RETURNING id");
  await q("INSERT INTO contacts(first_name,last_name,phone,record_class) SELECT 'M','ember '||n,'+1555600'||lpad(n::text,4,'0'),'production' FROM generate_series(1,230) n");
  await q("INSERT INTO sequence_enrollments(sequence_id,contact_id,status,next_action_at,metadata) SELECT $1,id,'active',now()-interval '1 hour',jsonb_build_object('canonicalRelease',jsonb_build_object('id','fixture')) FROM contacts WHERE first_name='M'", [sequence.id]);
  let after: number | null = null, checked = 0, pages = 0, reasons = 0;
  do {
    const path: string = `/api/communications/sequences/${sequence.id}/readiness${after === null ? "" : `?after=${after}`}`, page: any = await h.request("manager", "GET", path);
    assert.equal(page.status, 200, JSON.stringify(page.body)); assert.equal(page.body.total, 230); assert.ok(page.body.checked <= 64, "Each page stays bounded"); assert.equal(page.body.eligibilityIsSendPermission, false);
    checked += page.body.checked; reasons += page.body.eligible + page.body.held + page.body.waiting + page.body.unknown; after = page.body.nextAfter; pages++;
  } while (after !== null && pages < 10);
  assert.equal(checked, 230); assert.equal(reasons, 230); assert.equal(pages, 4);
  await q("UPDATE follow_up_sequences SET status='paused' WHERE id=$1", [sequence.id]);
  await q("UPDATE sequence_enrollments SET metadata='{}' WHERE sequence_id=$1", [sequence.id]);
  const paused = await h.request("manager", "GET", `/api/communications/sequences/${sequence.id}/readiness`);
  assert.deepEqual([paused.body.checked, paused.body.held, paused.body.nextAfter], [230, 230, null], "One counted read settles a paused sequence");
  assert.equal((await h.request("agent", "GET", `/api/communications/sequences/${sequence.id}/readiness`)).status, 403);
  assert.equal(await count("outbound_send_log"), before.sends);
  console.log(`PASS readiness covers all ${checked} members in ${pages} bounded pages`);

  assert.equal((await h.request("agent", "GET", "/api/system/job-health")).status, 403); const jobs = await h.request("manager", "GET", "/api/system/job-health"); assert.equal(jobs.status, 200); assert.equal(jobs.body.deadlines.run, "never_run");
  const alert = await h.request("agent", "GET", "/api/system/protection"); assert.equal(alert.status, 200); assert.equal(alert.body.objects, undefined, "Only an administrator sees routine names");
  console.log("PASS job health and the protection notice follow the reader's role");

  // One changed database routine: the same strict check refuses it, changes close, and reading stays up.
  const { admitPublishedCrm } = await import("../server/services/crm-protection");
  const admit = async () => { const client = await h.pool.connect(); try { return await admitPublishedCrm(client); } finally { client.release(); } };
  const definition = async (name: string) => (await q("SELECT pg_get_functiondef(oid) AS ddl FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=$1", [name]))[0].ddl as string;
  const drift = async (name: string) => { const ddl = await definition(name); await q(ddl.replace(/\bBEGIN\b/, "BEGIN\n /* changed */")); return () => q(ddl); };
  assert.equal((await admit()).state, "verified");
  const restore = await drift("crm_store_inbox_event"), blocked = await admit();
  assert.equal(blocked.state, "changes_blocked"); assert.deepEqual(blocked.objects, ["crm_store_inbox_event"]);
  assert.equal((await h.request("agent", "GET", "/api/inbox/items?channel=all&limit=50")).status, 200, "Reading still works");
  const refused = await h.request("admin", "POST", `${at}/link-contact`, { contactId: own.id, expectedVersion: 1 }); assert.equal(refused.status, 503); assert.equal(refused.body.code, "CRM_CHANGES_PAUSED");
  assert.deepEqual((await h.request("admin", "GET", "/api/system/protection")).body.objects, ["crm_store_inbox_event"]);
  assert.equal((await h.request("manager", "POST", "/api/system/protection/recheck", {})).status, 403);
  await h.request("admin", "POST", "/api/system/protection/recheck", {}); assert.equal((await h.request("admin", "POST", `${at}/link-contact`, { contactId: own.id, expectedVersion: 1 })).status, 503, "Still closed while the routine differs");
  await restore(); assert.equal((await h.request("admin", "POST", "/api/system/protection/recheck", {})).status, 200);
  assert.notEqual((await h.request("admin", "POST", `${at}/link-contact`, { contactId: own.id, expectedVersion: 1 })).status, 503, "Changes reopen after the check passes");
  const restoreCopy = await drift("crm_store_inbox_voicemail"); assert.equal((await admit()).state, "inbox_copy_limited", "A copy-only routine closes only voicemail in the Inbox");
  assert.equal((await admitPublishedCrm({ query: async () => { throw new Error("connection lost"); } } as any)).state, "inbox_copy_limited", "A check that cannot finish does not close every change"); await restoreCopy(); assert.equal((await admit()).state, "verified");
  console.log("PASS one mismatched routine closes CRM changes, keeps reading up, tells administrators, and reopens only after the check passes");

  // One damaged older message is skipped by name; the rest still reach the Inbox and the history finishes.
  const { backfillStoredInbox } = await import("../server/services/communications/stored-inbox-sync");
  await q("DELETE FROM inbox_items"); await q("DELETE FROM crm_inbox_backfill_progress");
  const seeded = (await q("SELECT id,body FROM communication_events WHERE channel='voicemail' AND direction='inbound' ORDER BY id"));
  assert.ok(seeded.length >= 2, "two stored voicemails");
  await q(`CREATE FUNCTION refuse_one() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.source_body='${seeded[0].body}' THEN RAISE EXCEPTION 'damaged row'; END IF; RETURN NEW; END $$`);
  await q("CREATE TRIGGER refuse_one BEFORE INSERT ON inbox_items FOR EACH ROW EXECUTE FUNCTION refuse_one()");
  for (let n = 0; n < 4; n++) await backfillStoredInbox(h.pool, 200);
  const copied = (await q("SELECT source_body AS body FROM inbox_items")).map((row: any) => row.body);
  assert.ok(copied.includes(seeded[1].body), JSON.stringify(copied)); assert.equal(copied.includes(seeded[0].body), false);
  await q("DROP TRIGGER refuse_one ON inbox_items");
  console.log("PASS one damaged older message does not stop the rest of the history");
} finally { await h.close(); }
