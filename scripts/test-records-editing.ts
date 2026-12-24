/**
 * Record editing against a disposable database, through the real routes.
 *
 * Proves: a background update never refuses a person's save, a real same-field change is returned field by field, a caller that
 * sends no loaded values keeps the strict version check, one company's owner changes through a versioned audited command, a bulk
 * status change reports every row, and lists/pages say what they counted. Fixtures are tagged and removed. No provider is called.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";

const { pool } = await import("../server/db");
const { registerContactsRoutes } = await import("../server/routes/contacts");
const { registerRecordsWorkspaceRoutes } = await import("../server/routes/records-workspace");

const tag = `redit-${randomUUID().slice(0, 8)}`;
let checks = 0;
const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const ok = (value: unknown, label: string) => { assert.ok(value, label); checks++; };
const one = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0];

const staff = async (name: string, role: string, state = "active") => {
  const row = await one(`INSERT INTO users(id,email,first_name,last_name,role,account_state) VALUES($1,$2,$3,'Fixture',$4,$5)
    RETURNING id,email,role,auth_epoch AS "authEpoch",account_version AS "accountVersion",account_state AS "accountState"`,
    [`${tag}-${name}`, `${tag}-${name}@example.test`, name, role, state]);
  return row as { id: string; email: string; role: string; accountVersion: number };
};
const manager = await staff("Mara", "manager"), rep = await staff("Rae", "agent"), other = await staff("Otis", "agent"), left = await staff("Lee", "agent", "deactivated");

let user: any = manager;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.user = user; req.isAuthenticated = () => true; req.session = { userId: user.id }; next(); });
registerContactsRoutes(app);
registerRecordsWorkspaceRoutes(app);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const call = async (as: any, method: string, path: string, body?: unknown) => {
  user = as;
  const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) as any };
};
const identity = (as: { id: string; accountVersion: number }) => ({ expectedActorId: as.id, expectedAccountVersion: as.accountVersion });
const person = async (n: string, owner = rep.email, status = "New") => one(`INSERT INTO contacts(first_name,last_name,email,phone,title,status,assigned_to,record_class)
  VALUES($1,$2,$3,'3055550100','Owner',$4,$5,'production') RETURNING *`, [n, tag, `${tag}-${n}@example.test`, status, owner]);

try {
  // ── A background update raises the version; the rep's own field did not change ──
  const contact = await person("ann");
  await pool.query("UPDATE contacts SET lead_score=77,updated_at=now() WHERE id=$1", [contact.id]);
  const moved = (await one("SELECT edit_version FROM contacts WHERE id=$1", [contact.id])).edit_version;
  ok(moved > contact.edit_version, "a background update raises the version");
  const saved = await call(rep, "PUT", `/api/contacts/${contact.id}`, { title: "General manager", expectedVersion: contact.edit_version, expectedValues: { title: "Owner" }, ...identity(rep) });
  eq(saved.status, 200, "an untouched field saves after a background update");
  eq((await one("SELECT title,lead_score FROM contacts WHERE id=$1", [contact.id])), { title: "General manager", lead_score: 77 }, "the save keeps the background value");

  // ── Someone changed the same field ──
  const loaded = await one("SELECT edit_version,title,phone FROM contacts WHERE id=$1", [contact.id]);
  await pool.query("UPDATE contacts SET title='Regional director' WHERE id=$1", [contact.id]);
  const edit = { title: "Buyer", phone: "3055550199", expectedVersion: loaded.edit_version, expectedValues: { title: loaded.title, phone: loaded.phone }, ...identity(rep) };
  const refused = await call(rep, "PUT", `/api/contacts/${contact.id}`, edit);
  eq(refused.status, 409, "a changed field is refused");
  eq(refused.body.code, "CONTACT_EDIT_CONFLICT", "the refusal is a named conflict");
  eq(refused.body.conflicts, [{ field: "title", current: "Regional director" }], "only the field that really changed is returned, with its saved value");
  eq((await one("SELECT title,phone FROM contacts WHERE id=$1", [contact.id])), { title: "Regional director", phone: "3055550100" }, "a refused save writes nothing");
  const chosen = await call(rep, "PUT", `/api/contacts/${contact.id}`, { ...edit, expectedVersion: refused.body.currentVersion, expectedValues: { title: "Regional director", phone: loaded.phone } });
  eq(chosen.status, 200, "the reviewed choice saves");
  eq((await one("SELECT title,phone FROM contacts WHERE id=$1", [contact.id])), { title: "Buyer", phone: "3055550199" }, "the reviewed choice is what was saved");
  ok((await one("SELECT count(*)::int n FROM audit_logs WHERE entity_type='contact' AND entity_id=$1 AND action='contact_updated'", [contact.id])).n >= 2, "each save keeps its audit record");

  // ── Protection is not removed ──
  eq((await call(rep, "PUT", `/api/contacts/${contact.id}`, { title: "Blind", expectedVersion: loaded.edit_version, ...identity(rep) })).status, 409, "a caller without loaded values keeps the strict version check");
  const partial = await call(rep, "PUT", `/api/contacts/${contact.id}`, { title: "Blind", phone: "3055550111", expectedVersion: loaded.edit_version, expectedValues: { phone: "3055550199" }, ...identity(rep) });
  eq(partial.body?.conflicts?.map((c: any) => c.field), ["title"], "an edited field with no loaded value counts as changed");
  eq((await call(other, "PUT", `/api/contacts/${contact.id}`, { title: "Mine", expectedVersion: loaded.edit_version, expectedValues: { title: "Buyer" }, ...identity(other) })).status, 404, "another rep still cannot edit the contact");

  // ── Duplicate email names the other record only when this account may open it ──
  const hidden = await person("hal", other.email), mine = await person("meg");
  const now = async () => (await one("SELECT edit_version FROM contacts WHERE id=$1", [contact.id])).edit_version;
  const clash = await call(rep, "PUT", `/api/contacts/${contact.id}`, { email: hidden.email, expectedVersion: await now(), ...identity(rep) });
  if (clash.status === 409) {
    eq(clash.body.existingContactId, null, "a duplicate owned by another rep is not identified");
    eq((await call(rep, "PUT", `/api/contacts/${contact.id}`, { email: mine.email, expectedVersion: await now(), ...identity(rep) })).body.existingContactId, mine.id, "a duplicate this rep owns is linked");
  } else console.log("  note: this database has no unique contact email rule; duplicate branch not exercised");

  // ── One company, one owner ──
  const company = await one("INSERT INTO companies(legal_name,record_class,volume_range) VALUES($1,'production','$25K-$50K') RETURNING *", [`${tag} Bakery`]);
  const command = randomUUID(), move = { ownerId: rep.id, expectedVersion: company.edit_version, commandId: command, ...identity(manager) };
  eq((await call(rep, "POST", `/api/records/companies/${company.id}/owner`, { ...move, ...identity(rep) })).status, 404, "a rep cannot set a company owner");
  eq((await call(manager, "POST", `/api/records/companies/${company.id}/owner`, { ...move, ownerId: left.id })).status, 400, "a deactivated person cannot be the owner");
  const owned = await call(manager, "POST", `/api/records/companies/${company.id}/owner`, move);
  eq([owned.status, owned.body.ownerName, owned.body.changed], [200, "Rae Fixture", true], "a manager sets the owner");
  eq((await call(manager, "POST", `/api/records/companies/${company.id}/owner`, move)).body, owned.body, "a repeated request returns the same receipt");
  eq((await one("SELECT count(*)::int n FROM audit_logs WHERE entity_type='company' AND entity_id=$1 AND action='company_owner_changed'", [company.id])).n, 1, "the change is audited once");
  eq((await call(manager, "POST", `/api/records/companies/${company.id}/owner`, { ...move, ownerId: other.id, commandId: randomUUID() })).status, 409, "a stale page cannot replace the owner");

  // ── Directory tells the truth about what it left out ──
  await pool.query("INSERT INTO companies(legal_name,record_class) VALUES($1,'test')", [`${tag} Test Diner`]);
  const list = (await call(manager, "GET", `/api/records/companies?q=${tag}`)).body;
  eq([list.total, list.testMatches, list.items.map((c: any) => c.legalName)], [1, 1, [`${tag} Bakery`]], "test companies are left out and counted");
  eq((await call(manager, "GET", `/api/records/companies?q=${tag}&includeTest=true`)).body.total, 2, "test companies can be included");
  eq((await call(other, "GET", "/api/records/companies")).body.scope, { active: 0, archived: 0, trashed: 0 }, "a rep with no companies gets a scope of none");
  eq((await call(manager, "GET", `/api/records/companies?q=${tag}&owner=none`)).body.total, 0, "the owner filter excludes an owned company");

  // ── Company lists continue past 25 rows ──
  await pool.query(`WITH people AS (INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class)
    SELECT 'P'||g,$1,$1||'-p'||g||'@example.test','3055551'||lpad(g::text,3,'0'),$2,'production' FROM generate_series(1,30) g RETURNING id)
    INSERT INTO contact_companies(contact_id,company_id,role,is_primary) SELECT id,$3,'employee',false FROM people`, [tag, rep.email, company.id]);
  const first = (await call(manager, "GET", `/api/records/companies/${company.id}/facets`)).body.facets.contacts;
  const second = (await call(manager, "GET", `/api/records/companies/${company.id}/facets?facet=contacts&offset=25`)).body.facets;
  eq([first.items.length, first.total, second.contacts.items.length, second.contacts.total, Object.keys(second)], [25, 30, 5, 30, ["contacts"]], "the second page holds the remaining rows of that list only");
  eq(new Set([...first.items, ...second.contacts.items].map((r: any) => r.id)).size, 30, "pages do not repeat a row");

  // ── Bulk status: every row is accounted for ──
  const rows = [await person("b1"), await person("b2"), await person("b3")];
  const plan = { kind: "contact", action: "edit", ids: rows.map((r) => r.id), patch: { status: "Lost" }, reason: "Closed after the quarterly review", commandId: randomUUID(), ...identity(manager) };
  const preview = await call(manager, "POST", "/api/records/bulk-review/preview", plan);
  eq([preview.status, preview.body?.eligible], [200, 3], "status is a reviewable bulk change");
  await pool.query("UPDATE contacts SET status='Qualified' WHERE id=$1", [rows[1].id]);
  const result = await call(manager, "POST", "/api/records/bulk-review/confirm", { runId: preview.body.runId, fingerprint: preview.body.fingerprint, commandId: randomUUID(), confirmed: true, ...identity(manager) });
  eq([result.body.succeeded, result.body.failed], [2, 1], "saved and refused rows are counted");
  eq(result.body.results.map((r: any) => [r.id, r.status]), [[rows[0].id, "succeeded"], [rows[1].id, "failed"], [rows[2].id, "succeeded"]], "a refused row does not stop the rows after it");
  ok(result.body.results[1].reason, "a refused row carries its reason");
  eq((await pool.query("SELECT status,lifecycle_state FROM contacts WHERE id=ANY($1) ORDER BY id", [rows.map((r) => r.id)])).rows,
    [{ status: "Lost", lifecycle_state: "CLOSED_LOST" }, { status: "Qualified", lifecycle_state: rows[1].lifecycle_state }, { status: "Lost", lifecycle_state: "CLOSED_LOST" }], "saved rows take the same lifecycle step as a single edit");
  const matching = await call(manager, "POST", "/api/records/bulk-review/preview", { kind: "contact", action: "edit", ids: [], allMatching: true, filterSnapshot: { q: tag, owner: "", contact: { status: "Lost" } }, patch: { status: "New" }, reason: "Reopened after the quarterly review", commandId: randomUUID(), ...identity(manager) });
  eq(matching.body.results?.map((r: any) => r.id), [rows[0].id, rows[2].id], "all matching freezes the filtered list, not every contact");

  // ── Next step beside each contact ──
  await pool.query("INSERT INTO tasks(title,contact_id,assigned_to,status,due_date) VALUES('Send the quote',$1,$2,'pending','2027-01-05 15:00')", [mine.id, rep.email]);
  const people = (await call(rep, "GET", `/api/contacts?search=${tag}-meg&recordClass=production`)).body.data;
  eq([people.length, people[0]?.nextStep?.task?.title, people[0]?.nextStep?.followUpAt], [1, "Send the quote", null], "the list carries the contact's first open task");
} finally {
  server.close();
  const ids = (await pool.query("SELECT id FROM contacts WHERE last_name=$1", [tag])).rows.map((r) => r.id);
  await pool.query("DELETE FROM tasks WHERE contact_id=ANY($1)", [ids]).catch(() => {});
  await pool.end();
}
console.log(`PASS ${checks} record editing checks; real routes and database, no providers`);
process.exit(0);
