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
  // A stored line without an account number cannot be counted, and does not stop the others.
  await sql(`INSERT INTO merchant_residuals(deal_id,merchant_mid,merchant_name,month,revenue) VALUES($1,NULL,$2,$3,'5.00')`, [annDeal, `NONE-${tag}`, month]);
  assert.ok((await h.request("manager", "POST", "/api/residuals/uncounted/register", {})).body.registered >= 1);
  assert.deepEqual((await h.request("manager", "GET", "/api/residuals/uncounted")).body.filter((r: any) => r.merchantName === `NONE-${tag}`).map((r: any) => [r.mid, r.reason]), [[null, "no_account"]]);
  assert.ok((await counted()).includes(mids.loose), "lines confirmed earlier can be added to Revenue");

  const payouts = await h.request("admin", "POST", `/api/payouts/generate/${month}`, {});
  assert.ok(payouts.status < 300, JSON.stringify(payouts.body));
  assert.ok((await h.request("admin", "POST", `/api/payouts/generate/${month}`, {})).status < 300, "creating payouts twice is safe");
  const mine = (await h.request("agent", "GET", "/api/payouts/my")).body;
  assert.deepEqual(mine.map((p: any) => [p.partnerOrgId, p.agentShare]).sort((a: any, b: any) => (a[0] ?? 0) - (b[0] ?? 0)), [[null, "260.00"], [org, "315.00"]], "one direct payout and one through a partner, 575.00 together");

  // Only the chosen statement is recorded as US dollars, and the mark can be taken off again.
  const other = (await sql(`INSERT INTO residual_imports(month,file_name,status,total_rows,matched_rows,unmatched_rows,flagged_rows) VALUES('2026-09','september.csv','confirmed',0,0,0,0) RETURNING id`))[0].id;
  const currencies = async () => (await sql(`SELECT id,currency FROM residual_imports WHERE id = ANY($1) ORDER BY id`, [[importId, other]])).map((r: any) => r.currency);
  const record = (role: "agent" | "manager", ids: number[], currency: unknown) => h.request(role, "POST", "/api/residuals/imports/currency", { ids, currency });
  assert.equal((await record("agent", [importId], "USD")).status, 403);
  assert.equal((await record("manager", [importId], "EUR")).status, 400);
  assert.equal((await h.request("manager", "POST", "/api/residuals/imports/currency", { ids: [importId] })).status, 400, "leaving the currency out changes nothing");
  assert.deepEqual((await record("manager", [importId], "USD")).body, { recorded: 1 });
  assert.deepEqual(await currencies(), ["USD", null], "the other statement stays unmarked");
  assert.deepEqual((await record("manager", [importId], "USD")).body, { recorded: 0 }, "recording twice changes nothing");
  assert.deepEqual((await record("manager", [importId, other], null)).body, { recorded: 1 });
  assert.deepEqual(await currencies(), [null, null]);

  // A second statement with the same accounts is either corrected or extra money. Nothing is counted until someone says which.
  const second = (await sql(`INSERT INTO residual_imports(month,file_name,status,total_rows,matched_rows,unmatched_rows,flagged_rows) VALUES($1,'november-2.csv','pending',2,0,2,0) RETURNING id`, [month]))[0].id;
  const more = async (mid: string, gross: string, dealId: number) => {
    const row = (await sql(`INSERT INTO residual_import_rows(import_id,mid,merchant_name,gross_residual,net_residual,is_matched,variance_status) VALUES($1,$2,$2,$3,$3,false,'in_range') RETURNING id`, [second, mid, gross]))[0].id;
    assert.equal((await h.request("manager", "PATCH", `/api/residuals/imports/${second}/rows/${row}/match`, { dealId })).status, 200);
  };
  // Cat's deal already shows an account number that was never registered. It must survive a line for another one.
  const cat = await contact("Cat"), catDeal = await deal("Cat deal", cat), oldMid = `OLD-${tag}`, newMid = `NEW-${tag}`;
  await sql(`UPDATE deals SET mid=$1 WHERE id=$2`, [oldMid, catDeal]);
  await sql(`INSERT INTO agent_merchants(agent_id,deal_id) VALUES($1,$2)`, [agent, catDeal]);
  await more(newMid, "100.00", catDeal);
  await more(mids.ann, "540.00", annDeal);
  const asked = await h.request("manager", "POST", `/api/residuals/imports/${second}/confirm`, {});
  assert.deepEqual([asked.status, asked.body.code, asked.body.statements.map(({ id, fileName, accounts, onlyThere }: any) => ({ id, fileName, accounts, onlyThere }))], [409, "ALREADY_COUNTED", [{ id: importId, fileName: "november.csv", accounts: 1, onlyThere: 3 }]], "the question names the earlier file and what a replacement would drop");
  assert.equal((await h.request("manager", "POST", `/api/residuals/imports/${second}/confirm`, { overlap: "both" })).status, 409, "an unknown answer is no answer");
  assert.equal((await h.request("manager", "POST", `/api/residuals/imports/${second}/confirm`, { overlap: "replace" })).status, 200);
  assert.deepEqual((await counted()).filter((name) => name !== `NONE-${tag}`), [mids.ann, newMid].sort(), "Revenue counts only the corrected statement");
  assert.equal((await sql(`SELECT mid FROM deals WHERE id=$1`, [catDeal]))[0].mid, oldMid, "a statement never replaces a saved account number");
  assert.equal((await sql(`SELECT id FROM merchant_mids WHERE mid=$1`, [newMid])).length, 1);
  assert.ok((await h.request("admin", "POST", `/api/payouts/generate/${month}`, {})).status < 300);
  const shares = async () => ((await h.request("agent", "GET", "/api/payouts/my")).body as any[]).sort((a, b) => (a.partnerOrgId ?? 0) - (b.partnerOrgId ?? 0)).map((p) => p.agentShare);
  assert.deepEqual(await shares(), ["320.00", "0.00"], "270.00 for Ann's corrected line and 50.00 for Cat. The partner payout has no line behind it any more");
  // A decided payout stays as it is, and creating payouts says that it no longer matches.
  await sql(`UPDATE agent_payouts SET status='approved',agent_share='260.00' WHERE period_month=$1 AND partner_org_id IS NULL`, [month]);
  const again = (await h.request("admin", "POST", `/api/payouts/generate/${month}`, {})).body.rows.find((row: any) => row.partnerOrgId === null);
  assert.deepEqual([again.agentShare, again.statementShare], ["260.00", "320.00"]);

  // The processor may later report the account for another deal of the same merchant. A statement's guess gives way.
  const catOnboarding = await deal("Cat onboarding", cat);
  const { assignMerchantMidToCanonical } = await import("../server/services/merchant-mid-service");
  assert.equal((await assignMerchantMidToCanonical({ dealId: catOnboarding, contactId: cat, mid: newMid, processorName: "payarc" })).midRow.dealId, catOnboarding);

  // One month at a time: a full statement, then a second file about the same accounts.
  const statement = async (period: string, file: string, values: Array<[string, string, number]>, confirmedBefore = false) => {
    const id = (await sql(`INSERT INTO residual_imports(month,file_name,status,total_rows,matched_rows,unmatched_rows,flagged_rows) VALUES($1,$2,'pending',0,0,0,0) RETURNING id`, [period, file]))[0].id as number;
    for (const [mid, amount, dealId] of values) {
      await sql(`INSERT INTO residual_import_rows(import_id,mid,merchant_name,gross_residual,net_residual,is_matched,matched_deal_id,agent_id,variance_status) VALUES($1,$2,$2,$3,$3,true,$4,$5,'in_range')`, [id, mid, amount, dealId, agent]);
      if (confirmedBefore) await sql(`INSERT INTO merchant_residuals(import_id,deal_id,merchant_mid,merchant_name,month,revenue,net_revenue,agent_id,agent_commission) VALUES($1,$2,$3,$3,$4,$5,$5,$6,$7)`, [id, dealId, mid, period, amount, agent, (Number(amount) / 2).toFixed(2)]);
    }
    if (confirmedBefore) await sql(`UPDATE residual_imports SET status='confirmed',confirmed_at=now() WHERE id=$1`, [id]);
    return id;
  };
  const confirm = (id: number, body: object = {}) => h.request("manager", "POST", `/api/residuals/imports/${id}/confirm`, body);
  const pay = async (period: string) => {
    const made = await h.request("admin", "POST", `/api/payouts/generate/${period}`, {});
    if (made.status >= 300) return made.body.code as string;
    return (await sql(`SELECT agent_share FROM agent_payouts WHERE period_month=$1`, [period])).map((row: any) => row.agent_share).join();
  };
  const [right, wrong] = [`RGT-${tag}`, `WRG-${tag}`];

  // The corrected file has another account number for the same merchant, so the wrong line shares nothing with it.
  assert.equal((await confirm(await statement("2026-08", "august.csv", [[mids.ann, "200.00", annDeal], [wrong, "400.00", catDeal]]))).status, 200);
  assert.equal(await pay("2026-08"), "300.00");
  const corrected = await statement("2026-08", "august-corrected.csv", [[mids.ann, "200.00", annDeal], [right, "400.00", catDeal]]);
  assert.equal((await confirm(corrected, { overlap: "replace" })).status, 200);
  assert.equal(await pay("2026-08"), "300.00", "the wrong account number is not paid as well");

  // An adjustment is extra money: both amounts of the account count.
  const main = await statement("2026-07", "july.csv", [[mids.ann, "1000.00", annDeal]]);
  assert.equal((await confirm(main)).status, 200);
  assert.equal((await confirm(await statement("2026-07", "july-adjustment.csv", [[mids.ann, "40.00", annDeal]]), { overlap: "add" })).status, 200);
  assert.equal(await pay("2026-07"), "520.00", "500.00 and the 20.00 adjustment");

  // A corrected adjustment replaces the adjustment. The main statement keeps counting, and nobody can leave out which one is meant.
  const [aprilMain, aprilAdjustment] = [await statement("2026-04", "april.csv", [[mids.ann, "1000.00", annDeal]]), await statement("2026-04", "april-adjustment.csv", [[mids.ann, "40.00", annDeal]])];
  assert.equal((await confirm(aprilMain)).status, 200);
  assert.equal((await confirm(aprilAdjustment, { overlap: "add" })).status, 200);
  const aprilCorrected = await statement("2026-04", "april-adjustment-2.csv", [[mids.ann, "45.00", annDeal]]);
  const both = [aprilMain, aprilAdjustment];
  for (const unclear of [{ overlap: "replace" }, { overlap: "replace", replaces: [] }, { overlap: "replace", replaces: [aprilAdjustment, importId] }, { overlap: "replace", replaces: "all" },
    { overlap: "replace", replaces: [aprilAdjustment], asked: [aprilAdjustment] }, { overlap: "add", asked: [aprilMain] }]) {
    const refused = await confirm(aprilCorrected, unclear);
    assert.deepEqual([refused.status, refused.body.code, refused.body.statements.map((s: any) => s.id)], [409, "ALREADY_COUNTED", both], JSON.stringify(unclear));
  }
  assert.equal((await confirm(aprilCorrected, { overlap: "replace", replaces: [aprilAdjustment], asked: both })).status, 200);
  assert.deepEqual((await sql(`SELECT status FROM residual_imports WHERE month='2026-04' ORDER BY id`)).map((row: any) => row.status), ["confirmed", "replaced", "confirmed"]);
  assert.equal(await pay("2026-04"), "522.50", "500.00 of the main statement and 22.50 of the corrected adjustment");

  // The same three files, confirmed before anyone was asked. Each later one is answered on its own.
  const [marchMain, marchAdjustment, marchCorrected] = [await statement("2026-03", "march.csv", [[mids.ann, "1000.00", annDeal]], true),
    await statement("2026-03", "march-adjustment.csv", [[mids.ann, "40.00", annDeal]], true), await statement("2026-03", "march-adjustment-2.csv", [[mids.ann, "45.00", annDeal]], true)];
  const say = (id: number, body: object) => h.request("manager", "POST", `/api/residuals/imports/${id}/overlap`, body);
  assert.equal((await say(marchCorrected, { overlap: "replace" })).status, 409, "which one is replaced must be said");
  assert.equal((await say(marchCorrected, { overlap: "replace", replaces: [marchAdjustment], asked: [marchMain, marchAdjustment] })).status, 200);
  assert.equal(await pay("2026-03"), "522.50", "a replaced adjustment has nothing left to ask");

  // Two processors of one month share no account, so nobody is asked and both count.
  assert.equal((await confirm(await statement("2026-06", "first.csv", [[mids.ann, "100.00", annDeal]]))).status, 200);
  assert.equal((await confirm(await statement("2026-06", "other.csv", [[right, "100.00", catDeal]]))).status, 200);
  assert.equal(await pay("2026-06"), "100.00");

  // Statements confirmed before anyone was asked: no payouts until someone answers, and the answer can be given afterwards.
  const early = await statement("2026-05", "may.csv", [[mids.ann, "200.00", annDeal], [wrong, "400.00", catDeal]], true);
  const late = await statement("2026-05", "may-corrected.csv", [[mids.ann, "200.00", annDeal], [right, "400.00", catDeal]], true);
  assert.equal(await pay("2026-05"), "STATEMENT_OVERLAP_UNDECIDED");
  const listed = async () => (await h.request("manager", "GET", "/api/residuals/imports")).body.filter((row: any) => row.overlapQuestion).map((row: any) => [row.id, row.overlapQuestion.statements.map((s: any) => s.id)]);
  assert.deepEqual(await listed(), [[late, [early]]], "only the later statement asks");
  const answer = (role: "agent" | "manager", id: number, overlap: string) => h.request(role, "POST", `/api/residuals/imports/${id}/overlap`, { overlap });
  assert.equal((await answer("agent", late, "replace")).status, 403);
  assert.equal((await answer("manager", early, "replace")).status, 409, "the earlier statement is not the question");
  assert.equal((await answer("manager", late, "replace")).status, 200);
  assert.equal((await answer("manager", late, "add")).status, 409, "it is answered once");
  assert.deepEqual(await listed(), []);
  assert.equal(await pay("2026-05"), "300.00");
  // A replaced statement cannot come back: deleting it would set its lines free, and confirming it again would count them.
  assert.equal((await h.request("manager", "DELETE", `/api/residuals/imports/${early}`)).status, 409);
  assert.equal((await confirm(early)).status, 400);
  // A decided payout that no statement stands behind any more is reported, not changed.
  await sql(`UPDATE agent_payouts SET status='paid' WHERE period_month='2026-07'`);
  await sql(`UPDATE residual_imports SET status='replaced' WHERE month='2026-07'`);
  const orphan = (await h.request("admin", "POST", "/api/payouts/generate/2026-07", {})).body.rows;
  assert.deepEqual(orphan.map((row: any) => [row.agentShare, row.statementShare]), [["520.00", "0.00"]]);

  // A line of an archived merchant is left out of Revenue, and says so.
  await sql(`UPDATE contacts SET archived_at=now() WHERE id=$1`, [ann]);
  const hidden = (await h.request("manager", "GET", "/api/residuals/uncounted")).body.filter((r: any) => r.merchantName === mids.ann);
  assert.deepEqual([...new Set(hidden.map((r: any) => `${r.reason} ${r.canRegister}`))], ["hidden_record false"]);
  console.log("PASS test-audit-finance-counting");
} finally { await h.close(); }
