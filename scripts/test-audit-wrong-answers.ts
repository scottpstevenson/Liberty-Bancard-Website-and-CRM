/** The CRM no longer says "none" when there are some, starts work nobody asked for, or counts staff as the merchant. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { getSalesScript, salesScriptParts, salesScriptText } from "../shared/sales-advisor-guidance";
applyCertificationProviderDenyBoundary({ fatal: true });

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/campaigns")).registerCampaignsRoutes(app);
  (await import("../server/routes/workflows")).registerWorkflowsRoutes(app);
  (await import("../server/routes/partner-orgs")).registerPartnerOrgsRoutes(app);
  (await import("../server/routes/executive")).registerExecutiveRoutes(app);
  (await import("../server/routes/documents")).registerDocumentsRoutes(app);
}, { authMail: { sendAuthEmail: async () => { throw Error("MAIL_DENIED"); }, isGhlConfigured: () => false, sendGhlEmail: async () => { throw Error("PROVIDER_DENIED"); } } }, { backgroundProfile: "off" });
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows;
try {
  // Managers see every sequence and campaign, and can change only their own.
  const own = (await sql(`INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Manager series','paused','manual',$1) RETURNING id`, [h.email("manager")]))[0].id;
  const admins = (await sql(`INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Admin series','paused','manual',$1) RETURNING id`, [h.email("admin")]))[0].id;
  const campaign = (await sql(`INSERT INTO campaigns(name,status,created_by) VALUES('Admin campaign','draft',$1) RETURNING id`, [h.email("admin")]))[0].id;
  const all = (await h.request("manager", "GET", "/api/sequences?scope=all")).body;
  assert.equal(all.find((s: any) => s.id === own).canEdit, true);
  assert.equal(all.find((s: any) => s.id === admins).canEdit, false, "an administrator's sequence is listed, view only");
  assert.ok(!(await h.request("manager", "GET", "/api/sequences")).body.some((s: any) => s.id === admins), "lists that choose a sequence still offer only what the manager may use");
  assert.equal((await h.request("manager", "GET", `/api/sequences/${admins}/steps`)).status, 200);
  assert.equal((await h.request("manager", "GET", "/api/campaigns?scope=all")).body.find((c: any) => c.id === campaign).canEdit, false);
  assert.equal((await h.request("manager", "GET", `/api/campaigns/${campaign}/steps`)).status, 200);
  assert.equal((await h.request("manager", "PUT", `/api/campaigns/${campaign}`, { name: "Changed" })).status, 403, "viewing never becomes changing");
  assert.equal((await h.request("manager", "POST", `/api/sequences/${admins}/steps`, { stepOrder: 1, actionType: "email", subject: "x", body: "y" })).status, 403);
  assert.equal((await h.request("agent", "GET", "/api/sequences?scope=all")).status, 403);
  assert.equal((await h.request("manager", "GET", "/api/sequences/grouping-meta")).status, 200, "a manager sees how sequences are grouped");
  assert.equal((await h.request("agent", "GET", "/api/sequences/grouping-meta")).status, 403);

  // A new workflow is off, even when the request says on.
  const workflow = await h.request("admin", "POST", "/api/workflows", { name: "New one", triggerType: "manual", actions: [{ type: "create_task", title: "Call" }], enabled: true });
  assert.equal(workflow.status, 201);
  assert.equal(workflow.body.enabled, false);

  // Weekly goals refuse what the Leaderboard refuses.
  const goal = async () => (await sql(`SELECT value::float8 v FROM executive_goals WHERE key='weekly_deals'`))[0]?.v;
  const goalBefore = await goal();
  for (const value of [-5, 2.5, "10", null]) assert.equal((await h.request("admin", "PUT", "/api/executive/goals", [{ key: "weekly_deals", value }])).status, 400, `goal ${value}`);
  assert.equal(await goal(), goalBefore, "a refused goal is not saved");
  assert.equal((await h.request("admin", "PUT", "/api/executive/goals", [{ key: "weekly_deals", value: 10 }, { key: "gross_margin_pct", value: 0.75 }])).status, 200);

  // Staff and partners checking a proposal are not the merchant opening it.
  const org = (await sql(`INSERT INTO partner_organizations(name,slug) VALUES('Fixture Partner',$1) RETURNING id`, [h.prefix]))[0].id;
  const token = `${h.prefix}-proposal`;
  await sql(`INSERT INTO co_branded_proposals(partner_org_id,merchant_name,token,status) VALUES($1,'Fixture Merchant',$2,'sent')`, [org, token]);
  const viewed = async () => (await sql(`SELECT viewed_at FROM co_branded_proposals WHERE token=$1`, [token]))[0].viewed_at;
  for (const role of ["admin", "agent", "partner"]) assert.equal((await h.request(role, "GET", `/api/public/co-branded-proposal/${token}`)).status, 200);
  assert.equal(await viewed(), null, "staff and partner visits are not counted");
  assert.equal((await fetch(`${h.base}/api/public/co-branded-proposal/${token}`)).status, 200);
  assert.ok(await viewed(), "the merchant's visit is");

  // A document whose file is gone says so before a preview or download is offered.
  const contact = (await sql(`INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES('Missing','File','2025550188','production') RETURNING id`))[0].id;
  const lost = (await sql(`INSERT INTO documents(contact_id,type,file_name,storage_key,mime_type,category,status) VALUES($1,'Statement','statement.pdf','merchant_docs/not-there.pdf','application/pdf','Statement','pending') RETURNING id`, [contact]))[0].id;
  assert.equal((await h.request("admin", "GET", `/api/merchant-documents/${lost}/access-token`)).body.available, false);

  // One comparison call script, everywhere it is shown.
  const script = getSalesScript("comparison");
  assert.doesNotMatch(salesScriptText(script), /near zero|full card-brand approval/i);
  const { seedKnowledgeBaseScripts } = await import("../server/services/seed-content-engine");
  await seedKnowledgeBaseScripts();
  const [article] = await sql(`SELECT content FROM knowledge_base WHERE title=$1`, [script.title]);
  for (const [, text] of salesScriptParts(script)) assert.ok(article.content.includes(text));
  console.log("PASS test-audit-wrong-answers");
} finally { await h.close(); }
