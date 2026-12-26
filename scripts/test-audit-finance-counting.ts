/** Statement confirmation, Revenue counting and payout creation on a database built only from the repository's migrations. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
applyCertificationProviderDenyBoundary({ fatal: true });

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/residuals")).registerResidualsRoutes(app);
}, { authMail: { sendAuthEmail: async () => { throw Error("MAIL_DENIED"); }, isGhlConfigured: () => false, sendGhlEmail: async () => { throw Error("PROVIDER_DENIED"); } } }, { backgroundProfile: "off" });
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows;
const tag = h.prefix.slice(-8).toUpperCase();
const month = "2026-11";
try {
  const { readResidualGroupScope } = await import("../server/services/revenue-read-authority");
  const contact = async (name: string) => (await sql(`INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES($1,'Finance','2025550'||lpad((random()*999)::int::text,3,'0'),'production') RETURNING id`, [name]))[0].id;
  const deal = async (name: string, contactId: number | null, partner: number | null = null) =>
    (await sql(`INSERT INTO deals(name,contact_id,partner_org_id,record_class) VALUES($1,$2,$3,'production') RETURNING id`, [name, contactId, partner]))[0].id;
  const org = (await sql(`INSERT INTO partner_organizations(name,slug) VALUES($1,$2) RETURNING id`, [`Org ${tag}`, `org-${tag.toLowerCase()}`]))[0].id;
  const agent = (await sql(`INSERT INTO agents(user_id,first_name,last_name,email,commission_split_percent) VALUES($1,'Pay','Ee',$2,50) RETURNING id`, [h.userId("agent"), h.email("agent")]))[0].id;
  const [ann, bob, partnerContact] = [await contact("Ann"), await contact("Bob"), await contact("Pat")];
  const annDeal = await deal("Ann deal", ann), bobDeal = await deal("Bob deal", bob), partnerDeal = await deal("Partner deal", partnerContact, org), looseDeal = await deal("No contact deal", null);
  for (const id of [annDeal, partnerDeal]) await sql(`INSERT INTO agent_merchants(agent_id,deal_id) VALUES($1,$2)`, [agent, id]);

  const importId = (await sql(`INSERT INTO residual_imports(month,file_name,status,total_rows,matched_rows,unmatched_rows,flagged_rows) VALUES($1,'november.csv','pending',4,0,4,0) RETURNING id`, [month]))[0].id;
  const line = async (mid: string, gross: string) => (await sql(`INSERT INTO residual_import_rows(import_id,mid,merchant_name,gross_residual,net_residual,is_matched,variance_status) VALUES($1,$2,$2,$3,$3,false,'in_range') RETURNING id`, [importId, mid, gross]))[0].id;
  const mids = { ann: `AAA-${tag}`, partner: `PPP-${tag}`, loose: `LLL-${tag}`, taken: `TTT-${tag}` };
  const lines = { ann: await line(mids.ann, "520.00"), partner: await line(mids.partner, "630.00"), loose: await line(mids.loose, "10.00"), taken: await line(mids.taken, "99.00") };
  // Registered in a different letter case, and to Bob.
  await sql(`INSERT INTO merchant_mids(contact_id,deal_id,mid) VALUES($1,$2,$3)`, [bob, bobDeal, mids.taken.toLowerCase()]);

  const link = (row: number, dealId: number) => h.request("manager", "PATCH", `/api/residuals/imports/${importId}/rows/${row}/match`, { dealId });
  const refused = await link(lines.taken, annDeal);
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /already belongs to another merchant/);
  // A link can be corrected while the statement is pending: nothing is registered yet.
  assert.equal((await link(lines.ann, bobDeal)).status, 200);
  assert.equal((await sql(`SELECT id FROM merchant_mids WHERE mid=$1`, [mids.ann])).length, 0);
  for (const [row, id] of [[lines.ann, annDeal], [lines.partner, partnerDeal], [lines.loose, looseDeal], [lines.taken, bobDeal]]) assert.equal((await link(row, id)).status, 200);

  const confirmed = await h.request("manager", "POST", `/api/residuals/imports/${importId}/confirm`, {});
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.deepEqual(confirmed.body.uncountedMids, [mids.loose], "the line with no merchant is named, not silently dropped");
  const registered = await sql(`SELECT contact_id,deal_id,processor_name FROM merchant_mids WHERE mid=$1`, [mids.ann]);
  assert.deepEqual(registered, [{ contact_id: ann, deal_id: annDeal, processor_name: "Not recorded" }]);

  const counted = async () => (await readResidualGroupScope({ role: "manager", email: h.email("manager") }, undefined, { period: month })).observations.map((o: any) => o.merchantName as string).filter((name: string) => name.endsWith(tag)).sort();
  assert.deepEqual(await counted(), [mids.ann, mids.partner, mids.taken].sort(), "every confirmed line of a known merchant is in Revenue, whatever its letter case");

  const uncounted = await h.request("manager", "GET", "/api/residuals/uncounted");
  assert.deepEqual(uncounted.body.filter((r: any) => r.merchantName === mids.loose).map((r: any) => [r.mid, r.revenue, r.canRegister]), [[`••••${mids.loose.slice(-4)}`, "10.00", false]]);
  assert.equal((await h.request("agent", "GET", "/api/residuals/uncounted")).status, 403);
  assert.equal((await h.request("agent", "POST", "/api/residuals/uncounted/register", {})).status, 403);
  await sql(`UPDATE deals SET contact_id=$1 WHERE id=$2`, [bob, looseDeal]);
  assert.ok((await h.request("manager", "POST", "/api/residuals/uncounted/register", {})).body.registered >= 1);
  assert.ok((await counted()).includes(mids.loose), "lines confirmed earlier can be added to Revenue");

  const payouts = await h.request("admin", "POST", `/api/payouts/generate/${month}`, {});
  assert.ok(payouts.status < 300, JSON.stringify(payouts.body));
  assert.ok((await h.request("admin", "POST", `/api/payouts/generate/${month}`, {})).status < 300, "creating payouts twice is safe");
  const mine = (await h.request("agent", "GET", "/api/payouts/my")).body;
  assert.deepEqual(mine.map((p: any) => [p.partnerOrgId, p.agentShare]).sort((a: any, b: any) => (a[0] ?? 0) - (b[0] ?? 0)), [[null, "260.00"], [org, "315.00"]], "one direct payout and one through a partner, 575.00 together");
  console.log("PASS test-audit-finance-counting");
} finally { await h.close(); }
