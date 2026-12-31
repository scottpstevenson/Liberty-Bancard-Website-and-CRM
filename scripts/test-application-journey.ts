/**
 * Merchant application: drafts that last, documents, and partner credit. Disposable database only.
 * Run: npx tsx scripts/run-application-journey-local.ts
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Application journey" });
applyCertificationProviderDenyBoundary({ fatal: true });

const { pool, db } = await import("../server/db");
const { sql } = await import("drizzle-orm");
const svc = await import("../server/services/merchant-application-service");
const docs = await import("../server/services/merchant-application-documents");
const { settleApplicationPartnerCredit } = await import("../server/services/application-partner-credit");
const worker = (await import("../server/services/merchant-application-outbox-worker")).__test__;

let checks = 0;
const check = (ok: unknown, what: string) => { assert(ok, what); checks++; console.log(`ok ${checks} ${what}`); };
const rows = async (q: any) => ((await db.execute(q)) as any).rows as any[];
const refused = async (p: Promise<unknown>) => { try { await p; return null; } catch (e: any) { return e; } };
const tag = crypto.randomBytes(3).toString("hex");
const DAY = 24 * 60 * 60 * 1000;
const PDF = Buffer.from("%PDF-1.4 test statement");

const answers = (label: string, over: Record<string, unknown> = {}) => ({
  legalBusinessName: `Journey ${tag} ${label}`, businessType: "llc", businessAddress: "1 Fixture Way", businessCity: "Miami", businessState: "FL", businessZip: "33101",
  businessPhone: `305555${1000 + checks}`, businessEmail: `b-${tag}-${label}@example.invalid`, vertical: "restaurant",
  ownerFirstName: "Fixie", ownerLastName: label, ownerEmail: `o-${tag}-${label}@example.invalid`, ownerPhone: `305556${1000 + checks}`,
  ownerAddress: "2 Fixture Way", ownerCity: "Miami", ownerState: "FL", ownerZip: "33101", ownershipPercent: 100,
  ein: String(100000000 + crypto.randomInt(800000000)), ownerDob: "1980-01-02", ownerSsn: "123-45-6789",
  bankName: "Fixture Bank", bankRoutingNumber: "021000021", bankAccountNumber: "123456789", bankAccountType: "checking",
  estimatedMonthlyVolume: "50000", estimatedAvgTicket: "50", highestTicket: "500", acceptedCardTypes: ["visa"],
  terminalNeeded: false, ecommerceNeeded: false, preferredProgram: "traditional", reviewConfirmed: true, ...over,
});
const submit = (d: { id: number; draftToken: string }, body: unknown) =>
  svc.finalizeApplication({ appId: d.id, draftToken: d.draftToken, idempotencyKey: crypto.randomUUID(), body });
/** Runs only the steps that create the contact and settle credit, through the real worker; nothing that would reach a provider. */
const settle = async (id: number) => {
  for (const type of ["contact_link", "partner_credit"]) {
    for (const row of await rows(sql`UPDATE merchant_application_protected_outbox SET status = 'processing', attempts = 1
      WHERE application_id = ${id} AND event_type = ${type} RETURNING id, application_id, event_type, idempotency_key, payload, attempts`)) {
      await worker.processRow({ id: row.id, applicationId: row.application_id, eventType: row.event_type, idempotencyKey: row.idempotency_key, payload: row.payload, attempts: row.attempts } as any);
    }
  }
};
const expiry = async (id: number) => new Date((await rows(sql`SELECT (draft_token_expires_at AT TIME ZONE 'UTC') AS e FROM merchant_applications WHERE id = ${id}`))[0].e).getTime();

// ── Drafts ──
{
  const d = await svc.createDraft({ legalBusinessName: "Draft" });
  check((await expiry(d.id)) - Date.now() > 29 * DAY, "a new draft lasts 30 days");
  await db.execute(sql`UPDATE merchant_applications SET draft_token_expires_at = (now() AT TIME ZONE 'UTC') + interval '1 hour' WHERE id = ${d.id}`);
  await svc.getDraftForToken(d.id, d.draftToken);
  check((await expiry(d.id)) - Date.now() > 29 * DAY, "opening a draft renews it");
  await db.execute(sql`UPDATE merchant_applications SET draft_token_expires_at = (now() AT TIME ZONE 'UTC') + interval '1 hour' WHERE id = ${d.id}`);
  await svc.autosaveDraft(d.id, d.draftToken, { dba: "Shop" });
  check((await expiry(d.id)) - Date.now() > 29 * DAY, "saving a draft renews it");
  check(await refused(svc.getDraftForToken(d.id, "0".repeat(64))), "a wrong token opens nothing");
  await db.execute(sql`UPDATE merchant_applications SET draft_token_expires_at = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE id = ${d.id}`);
  check(await refused(svc.getDraftForToken(d.id, d.draftToken)), "an expired draft is not reopened");
}

// ── Documents ──
{
  const d = await svc.createDraft({});
  const other = await svc.createDraft({});
  const app = await docs.authorizeApplicationDocuments(d.id, { draftToken: d.draftToken });
  check(await refused(docs.authorizeApplicationDocuments(other.id, { draftToken: d.draftToken })), "one applicant cannot reach another application");
  const list = await docs.addApplicationDocument(app, { bytes: PDF, mimeType: "application/pdf", fileName: "march.pdf" }, "Statement");
  check(list.length === 1 && list[0].fileName === "march.pdf", "a statement is added to a draft");
  await docs.addApplicationDocument(app, { bytes: PDF, mimeType: "application/pdf", fileName: "march.pdf" }, "Statement");
  check((await docs.listApplicationDocuments(d.id)).length === 1, "sending the same file again does not store it twice");
  const april = await docs.addApplicationDocument(app, { bytes: Buffer.from("%PDF-1.4 another month"), mimeType: "application/pdf", fileName: "march.pdf" }, "Statement");
  check(april.length === 2, "a different file with the same name is kept");
  check(await refused(docs.addApplicationDocument(app, { bytes: PDF, mimeType: "application/pdf", fileName: "x.pdf" }, "Something else")), "an unknown document type is refused");
  const [stored] = await rows(sql`SELECT d.contact_id, o.encrypted_bytes, o.tenant_scope FROM documents d JOIN protected_objects o ON o.object_ref::text = d.storage_key WHERE d.id = ${list[0].id}`);
  check(!Buffer.from(stored.encrypted_bytes).includes(PDF) && stored.contact_id === null, "the stored bytes are encrypted and held for staff until there is a contact");

  // Files sent at the same moment.
  const busy = await svc.createDraft({});
  const busyApp = await docs.authorizeApplicationDocuments(busy.id, { draftToken: busy.draftToken });
  const held = async () => (await docs.listApplicationDocuments(busy.id)).length;
  const objects = async () => Number((await rows(sql`SELECT count(*)::int AS n FROM protected_objects`))[0].n);
  const objectsBefore = await objects();
  await Promise.all([1, 2, 3].map(() => docs.addApplicationDocument(busyApp, { bytes: PDF, mimeType: "application/pdf", fileName: "same.pdf" }, "Other")));
  check(await held() === 1, "one file sent three times at once is stored once");
  const flood = await Promise.all(Array.from({ length: 15 }, (_, i) => refused(docs.addApplicationDocument(busyApp, { bytes: Buffer.from(`%PDF-1.4 page ${i}`), mimeType: "application/pdf", fileName: "statement.pdf" }, "Other"))));
  check(await held() === 12 && flood.filter((e) => e?.code === "too_many_documents").length === 4, "files sent together cannot pass the limit");
  check(await objects() - objectsBefore === 12, "a refused or repeated file leaves nothing stored");

  await submit(d, answers("docs"));
  await settle(d.id);
  check(await refused(docs.authorizeApplicationDocuments(d.id, { draftToken: d.draftToken })), "the draft token stops working once the application is submitted");
  const [after] = await rows(sql`SELECT d.contact_id, a.contact_id AS app_contact, o.tenant_scope FROM documents d JOIN protected_objects o ON o.object_ref::text = d.storage_key JOIN merchant_applications a ON a.id = ${d.id} WHERE d.id = ${list[0].id}`);
  check(after.contact_id && after.contact_id === after.app_contact && after.tenant_scope === `contact:${after.contact_id}`, "after submission the file moves to the applicant's contact");

  const link = docs.createApplicationDocumentLink(d.id);
  check((await docs.authorizeApplicationDocuments(d.id, { link })).id === d.id, "the upload link opens its own application after submission");
  check(await refused(docs.authorizeApplicationDocuments(other.id, { link })), "the upload link does not open another application");
  check(docs.readApplicationDocumentLink(link.replace(/^\d+/, String(other.id))) === null, "a changed link is refused");
  check(docs.readApplicationDocumentLink(link, Date.now() + 15 * DAY) === null, "the link stops after 14 days");
  await docs.addApplicationDocument(await docs.authorizeApplicationDocuments(d.id, { link }), { bytes: PDF, mimeType: "application/pdf", fileName: "check.pdf" }, "Voided Check");
  const [late] = await rows(sql`SELECT contact_id FROM documents WHERE file_name = 'check.pdf' ORDER BY id DESC LIMIT 1`);
  check(late.contact_id === after.contact_id, "a file added later goes straight to the contact");
  await db.execute(sql`UPDATE merchant_applications SET status = 'declined' WHERE id = ${d.id}`);
  check(await refused(docs.authorizeApplicationDocuments(d.id, { link })), "a declined application takes no more files");
}

// ── Partner credit ──
{
  const partner = async (code: string, status = "active") => Number((await rows(sql`INSERT INTO partners (company_name, email, affiliate_code, status) VALUES (${code}, ${`${code}@example.invalid`}, ${code}, ${status}) RETURNING id`))[0].id);
  const a = await partner(`pa-${tag}`), b = await partner(`pb-${tag}`);
  await partner(`off-${tag}`, "inactive");
  const outcome = async (id: number) => (await rows(sql`SELECT details->>'outcome' AS o FROM audit_logs WHERE action = 'merchant_application_partner_credit' AND entity_id = ${id}`)).map((r) => r.o);
  const credits = async (id: number) => rows(sql`SELECT r.partner_id FROM referrals r JOIN merchant_applications m ON m.contact_id = r.contact_id WHERE m.id = ${id}`);
  const apply = async (label: string, first?: string, later?: string, over = {}) => {
    const d = await svc.createDraft(first ? { referralCode: first } : {});
    await submit(d, answers(label, { ...(later ? { referralCode: later } : {}), ...over }));
    await settle(d.id);
    return d.id;
  };

  const good = await apply("good", `pa-${tag}`, `PA-${tag}`);
  check((await outcome(good)).join() === "credited" && (await credits(good)).map((r) => Number(r.partner_id)).join() === String(a), "an active partner's link is credited once");
  await settleApplicationPartnerCredit(good, null);
  check((await credits(good)).length === 1 && (await outcome(good)).length === 1, "settling again changes nothing");
  const late = await apply("late", undefined, `pb-${tag}`);
  check((await credits(late)).map((r) => Number(r.partner_id)).join() === String(b), "a code first seen at submission is credited");
  const two = await apply("two", `pa-${tag}`, `pb-${tag}`);
  check((await outcome(two)).join() === "review_two_codes" && (await credits(two)).length === 0, "two different codes go to a person and credit nobody");
  const off = await apply("off", `off-${tag}`);
  check((await outcome(off)).join() === "review_partner_not_active" && (await credits(off)).length === 0, "an inactive partner is not credited");
  const own = await apply("own", `pa-${tag}`, undefined, { ownerEmail: `pa-${tag}@example.invalid` });
  check((await outcome(own)).join() === "review_own_business", "a partner's own business goes to a person");
  const none = await apply("none");
  check((await outcome(none)).length === 0 && (await credits(none)).length === 0, "no code means no credit");
  const made = await apply("unknown", `nobody-${tag}`);
  check((await outcome(made)).join() === "unknown_code" && (await credits(made)).length === 0, "an unknown code credits nobody");
  const notes = await rows(sql`SELECT 1 FROM notifications WHERE title = 'Partner credit needs a decision'`);
  check(notes.length === 3, "each unclear case tells an admin or manager once");
}

console.log(`Application journey: ${checks} checks passed.`);
await pool.end();
process.exit(0);
