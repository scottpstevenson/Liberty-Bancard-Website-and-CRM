// Targeted terminal landing page test. Disposable PostgreSQL and loopback only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Public W-C intake certification" });
applyCertificationProviderDenyBoundary({ fatal: true });
process.env.APP_URL = "https://libertybancard.com";
process.env.BACKGROUND_JOB_PROFILE = "off";

const { pool } = await import("../../server/db");
const { setupAuth } = await import("../../server/replit_integrations/auth/replitAuth");
const { csrfTokenEndpoint } = await import("../../server/middleware/csrf");
const { registerPublicRoutes } = await import("../../server/routes/public");
const { registerLeadOpsRoutes } = await import("../../server/routes/lead-ops");

let checks = 0;
const check = (value: unknown, message: string) => {
  assert(value, message);
  checks++;
  console.log(`✓ [WC-${String(checks).padStart(3, "0")}] ${message}`);
};
const tag = randomUUID().slice(0, 8);
// Real pause state: the global outbound pause stays in force for the whole certification.
{
  const updated = await pool.query(`UPDATE outbound_pause_control SET state='paused', reason='public W-C certification', committed_at=NOW()`);
  if (updated.rowCount === 0) {
    await pool.query(`INSERT INTO outbound_pause_control (state,reason,epoch,actor,idempotency_key,committed_at)
      VALUES ('paused','public W-C certification',1,'wc-cert',$1,NOW())`, [`wc-cert-${randomUUID()}`]);
  }
  (await import("../../server/services/outbound-pause-authority")).invalidatePauseStateCache();
}
const app = express();
app.set("trust proxy", true);
app.use(express.json());
app.use(cookieParser());
await setupAuth(app);
app.get("/api/csrf-token", csrfTokenEndpoint);
registerPublicRoutes(app);
registerLeadOpsRoutes(app);
const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const url = `http://127.0.0.1:${(server.address() as any).port}`;
let ipCounter = 40;
let phoneSeq = 1;
const callers = new Map<string, string>();
const nextIp = () => `198.51.100.${ipCounter++}`;
const uniquePhone = () => {
  const n = phoneSeq++;
  const exchange = 200 + (Number.parseInt(tag, 16) % 700);
  return `(3${String(10 + (n % 80))}) ${exchange}-${String(1000 + n).padStart(4, "0")}`;
};
const ipFor = (key: string) => callers.get(key) ?? callers.set(key, nextIp()).get(key)!;

async function post(path: string, body: unknown, options: { key?: string | null; ip?: string } = {}) {
  const key = options.key === null ? null : options.key ?? randomUUID();
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": options.ip ?? (key ? ipFor(key) : nextIp()) };
  if (key) headers["idempotency-key"] = key;
  const response = await fetch(`${url}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  let json: any = null;
  try { json = await response.json(); } catch { /* non-JSON */ }
  return { status: response.status, body: json, key };
}
const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);
const requestFor = async (key: string) => (await pool.query(`SELECT * FROM inbound_requests WHERE idempotency_key=$1`, [key])).rows[0];
const contactByEmail = async (email: string) => (await pool.query(`SELECT * FROM contacts WHERE lower(email)=lower($1)`, [email])).rows[0];

try {
  const password = randomUUID(), hash = await bcrypt.hash(password, 4);
  const sessions: Record<string, { cookie: string; id: string }> = {};
  for (const role of ["admin"]) {
    const email = `${randomUUID()}@example.invalid`, id = randomUUID();
    await pool.query(`INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,$4)`, [id, email, hash, role]);
    const login = await fetch(`${url}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200, `Real local ${role} sign-in must succeed`);
    sessions[role] = { id, cookie: login.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ") };
  }
  const endpoint = "/api/public/get-started";
  for (const terminalIndustry of ["auto-repair", "restaurants"]) {
    const auto = terminalIndustry === "auto-repair";
    const body = {
      mode:"equipment_inquiry", offer:"free-terminal", terminalIndustry,
      businessType:auto ? "Automotive" : "Restaurant", acceptingCards:auto ? "yes" : "no",
      volumeBand:auto ? "5000_24999" : "not_processing_yet", businessName:"QA "+terminalIndustry,
      phone:uniquePhone(), name:"Test Owner", email:tag+terminalIndustry+"@example.com",
      utmSource:"google",utmMedium:"cpc",utmCampaign:"12345678",landingPage:"/offers/"+terminalIndustry,
    };
    for (const bad of [{phone:""},{acceptingCards:undefined},{volumeBand:""},{businessType:"Retail"},{acceptingCards:auto?"no":"yes"}]) {
      assert.equal((await post(endpoint,{...body,...bad})).status,400);
    }
    const key = randomUUID();
    const result = await post(endpoint,body,{key});
    assert.equal(result.status,201,JSON.stringify(result.body));
    const replay = await post(endpoint,body,{key});
    assert.equal(replay.body.requestReceipt,result.body.requestReceipt);
    const r = await requestFor(key), contact = await contactByEmail(body.email);
    check(contact?.company_name===body.businessName && contact.phone && contact.vertical===body.businessType,terminalIndustry+" contact and vertical");
    check(await count("SELECT count(*) n FROM deals WHERE inbound_request_id=$1 AND contact_id=$2",[r.id,contact.id])===1,"one deal after retry");
    const tasks = (await pool.query("SELECT t.description FROM inbound_request_work_links l JOIN tasks t ON t.id=l.task_id WHERE l.request_id=$1",[r.id])).rows;
    const notes = (await pool.query("SELECT message FROM notifications WHERE inbound_request_id=$1",[r.id])).rows;
    for (const messages of [tasks.map(t=>t.description),notes.map(n=>n.message)]) {
      check(messages.length===1 && messages[0].includes("accepting cards: "+body.acceptingCards) && !messages[0].includes("lease:"),"card acceptance in CRM");
    }
    const rows = await (await fetch(url+"/api/lead-ops/inbound-requests?ref="+result.body.reference,{headers:{cookie:sessions.admin.cookie}})).json();
    const info = rows[0].inquiry;
    check(info.businessType===body.businessType && info.acceptingCards===(auto?"Yes":"No") && info.currentlyLeasing===null && info.volumeBand===(auto?"$5,000–$24,999":"Not processing yet") && !info.smsPermissionRequested && rows[0].acquisition.campaignId===body.utmCampaign, "staff view and attribution");
  }
} finally {
  server.close();
  await pool.end();
}
process.exit(0);
