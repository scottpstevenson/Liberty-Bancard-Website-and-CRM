/**
 * Deal volume, company link and version checks on the real registered deal routes: what a visitor said is read from the
 * website request and never copied onto the deal, a typed volume wins and can be cleared, a bad value or a stale version
 * writes nothing, and a company can only be linked by someone who may open it.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/deals")).registerDealsRoutes(app);
}, undefined, { backgroundProfile: "off" });

let checks = 0;
const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const one = async (text: string, params: unknown[] = []) => (await h.pool.query(text, params)).rows[0];

try {
  const contact = async (role: string, name: string) => (await one(
    "INSERT INTO contacts(first_name,last_name,company_name,email,phone,assigned_to,record_class) VALUES($1,'Volume','Volume Test',$2,'3055550199',$3,'production') RETURNING id",
    [name, `${randomUUID()}@merchant.example`, h.email(role)])).id as number;
  const company = async (name: string, recordClass = "production", steward = h.userId("other")) => (await one(
    "INSERT INTO companies(legal_name,created_by_user_id,steward_user_id,record_class) VALUES($1,$2,$2,$3) RETURNING id", [name, steward, recordClass])).id as number;
  const deal = async (role: string, contactId: number, requestId: string | null = null) => (await one(
    "INSERT INTO deals(name,pipeline,stage,owner,contact_id,record_class,inbound_request_id) VALUES('Volume deal','sales','New Lead',$1,$2,'production',$3) RETURNING id",
    [h.email(role), contactId, requestId])).id as number;
  const stored = (id: number) => one("SELECT total_volume, company_id, next_action, stage FROM deals WHERE id=$1", [id]);

  const ownContact = await contact("agent", "Own"), otherContact = await contact("other", "Other");
  const hex = "a".repeat(64);
  const request = (await one(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,attribution_refs)
    VALUES($1,$1,$2,'website','get_started','public_form','public','anonymous','test',$2,'{"volumeBand":"25000_99999"}') RETURNING id::text`, [randomUUID(), hex])).id as string;
  const own = await deal("agent", ownContact, request), foreign = await deal("other", otherContact);
  const readable = await company("Harbor Volume LLC", "production", h.userId("agent")), closedOff = await company("Private Volume LLC"), unverified = await company("Unverified Volume LLC", "unknown", h.userId("agent"));

  const read = async (role = "agent", id = own) => (await h.request(role, "GET", `/api/deals/${id}`)).body;
  const listed = async (role: string) => (await h.request(role, "GET", "/api/deals?pipeline=sales&limit=250")).body.data as any[];
  const put = (body: Record<string, unknown>, role = "agent", id = own) => h.request(role, "PUT", `/api/deals/${id}`, body);

  // The visitor's own answer is derived on both readers and is never stored as the rep's number.
  const first = await read();
  eq([first.statedVolumeBand, first.totalVolume, first.linkedCompanyName], ["25000_99999", null, null], "the record shows the visitor's answer, not a stored volume");
  eq((await listed("agent")).map((row) => [row.id, row.statedVolumeBand, row.totalVolume]), [[own, "25000_99999", null]], "the list shows the same answer, and only this rep's deal");
  eq((await listed("admin")).find((row) => row.id === foreign).statedVolumeBand, null, "a deal without a website request claims nothing");

  // A typed volume is normalised, wins over the answer, and can be cleared again.
  let saved = await put({ totalVolume: "$42,500", expectedUpdatedAt: first.updatedAt });
  eq([saved.status, saved.body.totalVolume, (await read()).statedVolumeBand], [200, "42500", "25000_99999"], "typed money is stored as a plain number and the visitor's answer is untouched");
  for (const bad of ["lots", "-4", "0", "42.123", 9e12, { amount: 1 }]) {
    const refused = await put({ totalVolume: bad });
    eq([refused.status, /Monthly volume|monthly volume/.test(refused.body.message)], [400, true], `volume ${JSON.stringify(bad)} is refused in plain words`);
  }
  eq((await stored(own)).total_volume, "42500", "a refused volume writes nothing");
  saved = await put({ totalVolume: "" });
  eq([saved.status, (await stored(own)).total_volume], [200, null], "an empty volume clears it");

  // Versions: an old copy of the deal cannot overwrite a newer one, including together with a stage move.
  const seen = (await read()).updatedAt;
  eq((await put({ nextAction: "Call the owner", expectedUpdatedAt: seen })).status, 200, "the current version saves");
  const stale = await put({ totalVolume: "9000", expectedUpdatedAt: seen });
  eq([stale.status, /changed after you opened it/.test(stale.body.message)], [409, true], "an old version is refused with what to do");
  eq((await put({ stage: "Enriched", expectedStage: "New Lead", totalVolume: "9000", expectedUpdatedAt: seen })).status, 409, "an old version also stops a combined stage move");
  eq((await put({ totalVolume: "9000", expectedUpdatedAt: "yesterday" })).status, 400, "an unreadable version is refused");
  eq(await stored(own), { total_volume: null, company_id: null, next_action: "Call the owner", stage: "New Lead" }, "none of the refused saves left anything behind");

  // Company link: only a verified company this person may open.
  eq([(await put({ companyId: readable })).status, (await read()).linkedCompanyName], [200, "Harbor Volume LLC"], "a rep links a company they can open");
  for (const [id, label] of [[closedOff, "another rep's company"], [unverified, "a company still under review"], [2_000_000_000, "a company that does not exist"]] as const) {
    const refused = await put({ companyId: id });
    eq([refused.status, /cannot be linked/.test(refused.body.message)], [409, true], `${label} is refused without saying which it is`);
  }
  eq((await put({ companyId: String(readable) })).status, 400, "a company must come from the list");
  eq((await stored(own)).company_id, readable, "a refused link keeps the old one");
  eq([(await put({ companyId: null })).status, (await stored(own)).company_id], [200, null], "the link can be removed");
  eq((await put({ companyId: closedOff }, "manager")).status, 200, "a manager may link any verified company");

  // Permissions stay as they were.
  eq((await put({ totalVolume: "1" }, "agent", foreign)).status >= 403, true, "a rep cannot change another rep's deal");
  eq((await h.request("agent", "GET", `/api/deals/${foreign}/checklist-summary`)).status >= 403, true, "a rep cannot read another rep's checklist progress");
  eq((await h.request("agent", "GET", `/api/deals/${own}/checklist-summary`)).status, 200, "a rep reads their own deal's checklist progress");

  // New deal: volume and next step are kept, a rep always owns what they create, bad input creates nothing.
  const total = async () => (await one("SELECT count(*)::int n FROM deals")).n;
  const before = await total();
  eq([(await h.request("agent", "POST", "/api/deals", { name: "Bad", contactId: ownContact, totalVolume: "plenty" })).status, (await h.request("admin", "POST", "/api/deals", { name: "Bad", contactId: ownContact, companyId: unverified })).status, await total()],
    [400, 409, before], "a bad volume or an unverified company creates nothing");
  const made = await h.request("agent", "POST", "/api/deals", { name: "Made", contactId: ownContact, totalVolume: "12k", nextAction: "Ask for a statement" });
  eq([made.status, made.body.totalVolume, made.body.nextAction, made.body.owner], [201, "12000", "Ask for a statement", h.email("agent")], "a rep's new deal keeps its volume and next step");
  const managed = await h.request("admin", "POST", "/api/deals", { name: "Managed", contactId: ownContact, companyId: readable, nextAction: "Call" });
  eq([managed.status, managed.body.companyId, managed.body.nextAction], [201, readable, "Call"], "a manager's new deal keeps its company and next step");

  // Creating a deal also starts its AI brief in the background (existing behaviour). The fixture denies that call; let it settle.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  console.log(`deal record fields: ${checks} checks passed`);
} finally {
  await h.close();
}
process.exit(0);
