/** A merchant can answer a chargeback from the portal, and nobody is told a case is late before its day ends. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { byChargebackUrgency, chargebackDue } from "../shared/chargeback-due";
applyCertificationProviderDenyBoundary({ fatal: true });

// 9 PM on December 26 in New York is already December 27 in UTC.
const evening = new Date("2026-12-27T02:00:00Z"), due = (date: string | null, status = "New") => chargebackDue({ status, responseDeadline: date && `${date}T00:00:00Z` }, evening);
assert.deepEqual(due("2026-12-26"), { state: "today", days: 0 }, "due today until the New York day ends");
assert.deepEqual(due("2026-12-25"), { state: "late", days: -1 });
assert.deepEqual(due("2026-12-28"), { state: "open", days: 2 });
assert.equal(due(null).state, "undated");
assert.equal(due("2026-12-01", "Responded").state, "settled", "an answered case is not late");
const row = (id: number, date: string | null, status = "New") => ({ id, status, responseDeadline: date, transactionDate: "2026-11-01" });
assert.deepEqual(byChargebackUrgency([row(1, "2027-01-30"), row(2, null), row(3, "2026-12-26"), row(4, "2026-12-01", "Won"), row(5, "2026-12-20")], evening).map((r) => r.id), [5, 3, 1, 2, 4]);

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/documents")).registerDocumentsRoutes(app);
  (await import("../server/routes/chargebacks")).registerChargebacksRoutes(app);
}, { authMail: { sendAuthEmail: async () => { throw Error("MAIL_DENIED"); }, isGhlConfigured: () => false, sendGhlEmail: async () => { throw Error("PROVIDER_DENIED"); } } }, { backgroundProfile: "off" });
const headers = (role: string) => { const session = h.sessions.get(role)!; return { Cookie: session.cookie, "X-CSRF-Token": session.token }; };
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows;
try {
  const contact = async (name: string) => (await sql(`INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES($1,'Chargeback','2025550'||lpad((random()*999)::int::text,3,'0'),'production') RETURNING id`, [name]))[0].id as number;
  const mine = await contact("Mine"), other = await contact("Other");
  await sql(`INSERT INTO merchant_profiles(user_id,contact_id) VALUES($1,$2)`, [h.userId("merchant"), mine]);
  const add = async (contactId: number, status = "New", deadline = "2027-01-30") => (await sql(`INSERT INTO chargebacks(contact_id,transaction_date,amount,card_brand,reason_code,status,response_deadline) VALUES($1,'2026-11-01',125.5,'Visa','13.1',$2,$3) RETURNING id`, [contactId, status, deadline]))[0].id as number;
  const open = await add(mine), answered = await add(mine, "Responded"), foreign = await add(other);
  const pdf = Buffer.from("%PDF-1.4 fixture");
  const send = async (role: string, id: number, kind = "receipt", bytes = pdf) => {
    const body = new FormData(); body.append("kind", kind); body.append("file", new Blob([bytes], { type: "application/pdf" }), "receipt.pdf");
    const res = await fetch(`${h.base}/api/merchant-portal/chargebacks/${id}/evidence`, { method: "POST", headers: headers(role), body }); return res;
  };
  assert.equal((await send("merchant", foreign)).status, 404, "another merchant's case is not reachable");
  assert.equal((await send("agent", open)).status, 403, "staff use their own upload");
  assert.equal((await send("merchant", open, "unknown")).status, 400);
  assert.equal((await send("merchant", open, "receipt", Buffer.from("plain text"))).status, 400, "the file is checked by its content");
  assert.equal((await send("merchant", answered)).status, 409);
  assert.deepEqual((await Promise.all([send("merchant", open), send("merchant", open, "messages")])).map((r) => r.status), [201, 201], "two files sent together are both kept");

  const portal = await h.request("merchant", "GET", "/api/merchant-portal/chargebacks");
  assert.equal(portal.status, 200);
  const shown = portal.body.find((r: any) => r.id === open);
  assert.deepEqual(shown.files.map((f: any) => f.kind).sort(), ["messages", "receipt"]);
  assert.ok(!JSON.stringify(portal.body).includes("storageKey"), "the portal never returns storage keys");
  assert.equal((await sql(`SELECT count(*)::int n FROM notifications WHERE metadata->>'chargebackId'=$1`, [String(open)]))[0].n, 2, "staff are told each time");

  const key = (await sql(`SELECT evidence_files FROM chargebacks WHERE id=$1`, [open]))[0].evidence_files[0].storageKey;
  const file = await fetch(`${h.base}/api/chargebacks/${open}/evidence/download?key=${encodeURIComponent(key)}`, { headers: headers("admin") });
  assert.equal(file.status, 200);
  assert.equal(Buffer.from(await file.arrayBuffer()).toString(), pdf.toString(), "staff can open what the merchant sent");
  console.log("PASS test-audit-merchant-chargebacks");
} finally { await h.close(); }
