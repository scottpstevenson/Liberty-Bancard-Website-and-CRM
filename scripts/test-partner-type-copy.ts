/** The one-time partner type copy that belongs to migration 0479: first run, staff choices, later runs, new partners and undo. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
applyCertificationProviderDenyBoundary({ fatal: true });

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/onboarding-stages")).registerOnboardingStagesRoutes(app);
}, {}, { backgroundProfile: "off" });
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows as any[];
const { PARTNER_TYPE_COPY_MARKER, SEED_TARGETS } = await import("../server/services/production-seed-convergence");
const run = SEED_TARGETS.find((target) => target.id === "partner_type_from_category_v1")!.write;
const add = async (name: string, type: string | null, category: string | null) =>
  (await sql(`INSERT INTO partners(company_name,partner_type,partner_category) VALUES($1,$2,$3) RETURNING id`, [`${name} ${h.prefix}`, type, category]))[0].id as number;
const typeOf = async (id: number) => { const [row] = await sql(`SELECT partner_type, partner_type_before_merge FROM partners WHERE id=$1`, [id]); return [row.partner_type, row.partner_type_before_merge]; };
const choose = (id: number, partnerType: string) => h.request("admin", "PATCH", `/api/partners/${id}/tracking`, { partnerType });

try {
  // As Publish leaves a live database: the column is there and empty, and nothing has been copied.
  await sql(`DELETE FROM system_settings WHERE key=$1`, [PARTNER_TYPE_COPY_MARKER]);
  await sql(`UPDATE partners SET partner_type_before_merge = NULL`);
  const agent = await add("agent", "referral", "agent"), bank = await add("no type", null, "cpa_accountant");
  const chosen = await add("chosen", "technology", "referral"), conflict = await add("conflict", "technology", "web_agency"), plain = await add("plain", "referral", "referral");
  const affiliate = await add("affiliate", "affiliate", "referral");
  // Staff settled these two before the copy could run, for example because CRM changes were blocked at the first start.
  const early = await add("early", "iso", "pos_vendor"), back = await add("back", "iso", "agent");
  assert.equal((await choose(early, "strategic")).status, 200);
  assert.equal((await choose(back, "referral")).status, 200);

  const [first, second] = await Promise.all([run(), run()]);
  assert.deepEqual([first.outcome, second.outcome].sort(), ["already_present", "backfilled"], "two servers starting together copy once");
  assert.deepEqual(await typeOf(agent), ["iso_agent", "referral"]);
  assert.deepEqual(await typeOf(bank), ["cpa_accountant", ""]);
  assert.deepEqual(await typeOf(chosen), ["technology", "technology"]);
  assert.deepEqual(await typeOf(conflict), ["technology", "technology"], "a chosen type is never overwritten");
  assert.deepEqual(await typeOf(plain), ["referral", "referral"], "partners with nothing to copy are settled too");
  assert.deepEqual(await typeOf(affiliate), ["affiliate", "affiliate"]);
  assert.equal((await typeOf(early))[0], "strategic");
  assert.equal((await typeOf(back))[0], "referral", "a type staff set back to Referral partner before the copy stays");
  assert.equal((await sql(`SELECT count(*)::int n FROM partners WHERE partner_type_before_merge IS NULL`))[0].n, 0, "the first run settles every partner");
  const [marker] = await sql(`SELECT value FROM system_settings WHERE key=$1`, [PARTNER_TYPE_COPY_MARKER]);
  assert.ok(marker.value.conflictingPartnerIds.includes(conflict) && !marker.value.conflictingPartnerIds.includes(agent));
  assert.ok([first, second].some((result) => result.detail.includes(String(conflict))), "the startup log names the partners whose two types disagreed");

  // Later starts change nothing: not a type staff changed back, not a partner added since.
  assert.equal((await choose(agent, "referral")).status, 200);
  assert.equal((await choose(plain, "bank_partner")).status, 200);
  const later = await add("later", "referral", "agent");
  assert.equal((await run()).outcome, "already_present");
  assert.equal((await typeOf(agent))[0], "referral"); assert.equal((await typeOf(plain))[0], "bank_partner");
  assert.deepEqual(await typeOf(later), ["referral", null]);

  // Undo, exactly as the migration file gives it: only types that still hold the copied value go back.
  const undo = readFileSync("migrations/0479_one_partner_record.sql", "utf8").split("-- TO UNDO")[1].split("\n").filter((line) => line.startsWith("--   ")).map((line) => line.slice(5)).join("\n").split(";")[0];
  assert.match(undo, /^UPDATE partners SET partner_type = NULLIF/);
  await sql(undo);
  assert.equal((await typeOf(bank))[0], null, "a copied type goes back to what it was");
  assert.equal((await typeOf(agent))[0], "referral"); assert.equal((await typeOf(plain))[0], "bank_partner", "a type staff chose after the copy stays");
  assert.equal((await typeOf(early))[0], "strategic"); assert.equal((await typeOf(chosen))[0], "technology");
  assert.equal((await run()).outcome, "already_present", "the copy does not come back after an undo");
  console.log("PASS partner type copy");
} finally { await h.close(); }
