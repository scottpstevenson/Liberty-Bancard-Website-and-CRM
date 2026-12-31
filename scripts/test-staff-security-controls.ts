import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

/** Required two-factor, own-payout, referral edit and backup checks, through the real handlers and sessions. */
const h = await stage3BHttpFixture(async app => {
  const { registerAdminRoutes } = await import("../server/routes/admin");
  const { registerResidualsRoutes } = await import("../server/routes/residuals") as any;
  const { registerPartnersRoutes } = await import("../server/routes/partners") as any;
  registerAdminRoutes(app); registerResidualsRoutes(app); registerPartnersRoutes(app);
}, { authMail: { sendAuthEmail: async () => "sent", isGhlConfigured: () => false, sendGhlEmail: async () => ({ success: true }) as any } });
const sql = async (text: string, values: unknown[] = []) => (await h.pool.query(text, values)).rows;
const audits = (action: string) => sql("SELECT * FROM audit_logs WHERE action=$1 AND user_id LIKE $2 ORDER BY id", [action, h.userId("admin").replace(/admin$/, "%")]);
try {
  const { generateSync } = await import("otplib");
  const { verifyDump } = await import("../server/services/db-backup");
  for (const role of ["admin", "manager", "agent", "merchant"]) await h.login(role);

  // Two-factor: the switch refuses until the person turning it on is protected themselves.
  assert.equal((await h.request("admin", "PUT", "/api/admin/mfa-settings", { mfaRequired: true })).status, 409);
  assert.equal((await h.request("admin", "GET", "/api/auth/user")).body.twoFactorSetupRequired, false);
  const enrol = async (role: string) => {
    const started = await h.request(role, "POST", "/api/auth/totp/enroll", {});
    assert.equal(started.status, 200, `${role} can start set-up`);
    const done = await h.request(role, "POST", "/api/auth/totp/confirm", { code: generateSync({ secret: started.body.secret }) });
    assert.equal(done.status, 200, `${role} can finish set-up`);
  };
  await enrol("admin");
  assert.equal((await h.request("admin", "PUT", "/api/admin/mfa-settings", { mfaRequired: true })).status, 200);
  assert.equal((await audits("two_factor_requirement_changed")).length, 1);

  // A manager who was already signed in is stopped at once, on every route and spelling, but can set it up and carry on.
  for (const url of ["/api/payouts", "/API/Payouts/", "/api/partners", "/api/auth/totp/trusted-devices"]) {
    const blocked = await h.request("manager", url.includes("trusted") ? "DELETE" : "GET", url);
    assert.equal(blocked.status, 403, url); assert.equal(blocked.body.code, "TWO_FACTOR_SETUP_REQUIRED", url);
  }
  assert.equal((await h.request("manager", "GET", "/api/auth/user")).body.twoFactorSetupRequired, true);
  assert.equal((await h.login("agent")).body.twoFactorSetupRequired, true, "a password alone signs in only as far as set-up");
  assert.equal((await h.request("merchant", "GET", "/api/auth/user")).body.twoFactorSetupRequired, false, "merchant logins have no set-up screen and are not covered");
  await enrol("manager");
  assert.equal((await h.request("manager", "GET", "/api/payouts")).status, 200, "same session works after set-up");
  assert.equal((await h.request("admin", "PUT", "/api/admin/mfa-settings", { mfaRequired: false })).status, 200);
  assert.equal((await audits("two_factor_requirement_changed")).length, 2);

  // Payouts: nobody decides their own, by any of the three ways a payout can be theirs.
  const payout = async (agent: string, extra: { partnerUserId?: string; partnerOrgId?: number } = {}, month = "2026-01") => (await sql(
    `INSERT INTO agent_payouts(agent_user_id,partner_user_id,partner_org_id,period_month,agent_share) VALUES($1,$2,$3,$4,'10.00') RETURNING id`,
    [h.userId(agent), extra.partnerUserId ?? null, extra.partnerOrgId ?? null, month]))[0].id;
  const org = (await sql("INSERT INTO partner_organizations(name,slug,email) VALUES('Fixture org',$1,$2) RETURNING id", [h.userId("org"), h.email("manager").toUpperCase()]))[0].id;
  const own = await payout("manager"), named = await payout("agent", { partnerUserId: h.userId("manager") }), viaOrg = await payout("agent", { partnerOrgId: org }, "2026-02");
  for (const id of [own, named, viaOrg]) for (const step of ["approve", "mark-paid"]) {
    const refused = await h.request("manager", "PATCH", `/api/payouts/${id}/${step}`);
    assert.equal(refused.status, 403); assert.equal(refused.body.code, "OWN_PAYOUT");
  }
  assert.equal((await audits("payout_approved")).length, 0);
  assert.equal((await h.request("admin", "PATCH", `/api/payouts/${own}/approve`)).status, 200, "another person can approve it");
  assert.equal((await h.request("manager", "PATCH", `/api/payouts/${own}/mark-paid`)).status, 403);
  assert.equal((await h.request("admin", "PATCH", `/api/payouts/${own}/mark-paid`, { notes: { bad: true } })).status, 400);
  assert.equal((await h.request("admin", "PATCH", `/api/payouts/${own}/mark-paid`, { notes: "Sent" })).status, 200);
  assert.equal((await h.request("admin", "PATCH", `/api/payouts/${own}/mark-paid`)).status, 409);
  const paid = await audits("payout_paid");
  assert.equal(paid.length, 1); assert.equal(paid[0].entity_id, own); assert.equal(paid[0].before_state.status, "approved");

  // Referrals: named fields only, administrators only, never your own partner record.
  const partner = async (email: string) => (await sql("INSERT INTO partners(company_name,email) VALUES('Fixture partner',$1) RETURNING id", [email]))[0].id;
  const referral = async (partnerId: number) => (await sql("INSERT INTO referrals(partner_id,referred_name) VALUES($1,'Fixture') RETURNING id", [partnerId]))[0].id;
  const id = await referral(await partner("someone@example.test")), mine = await referral(await partner(h.email("admin")));
  assert.equal((await h.request("manager", "PATCH", `/api/referrals/${id}`, { notes: "x" })).status, 403);
  for (const body of [{}, { partnerId: 1 }, { createdAt: "2020-01-01" }, { status: "anything" }, { commissionAmount: "lots" }, { commissionAmount: "-5" }])
    assert.equal((await h.request("admin", "PATCH", `/api/referrals/${id}`, body)).status, 400, JSON.stringify(body));
  assert.equal((await h.request("admin", "PATCH", `/api/referrals/${mine}`, { commissionAmount: "500" })).status, 403);
  const changed = await h.request("admin", "PATCH", `/api/referrals/${id}`, { status: "converted", commissionAmount: "250.00" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body)); assert.ok(changed.body.convertedAt);
  const [entry, ...more] = await audits("referral_updated");
  assert.equal(more.length, 0); assert.equal(entry.before_state.status, "pending"); assert.equal(entry.after_state.commissionAmount, "250.00");
  // The automatic go-live step has no person behind it and is recorded as the system.
  const { storage } = await import("../server/storage");
  const auto = await referral(await partner("auto@example.test"));
  await storage.updateReferral(auto, { status: "converted" }, null);
  const [system] = await sql("SELECT actor_type,user_id FROM audit_logs WHERE action='referral_updated' AND entity_id=$1", [auto]);
  assert.deepEqual(system, { actor_type: "system", user_id: null });
  const made = await h.request("agent", "POST", "/api/referrals", { partnerId: await partner("third@example.test"), referredName: "Fixture", status: "paid", commissionAmount: "999" });
  assert.equal(made.status, 201); assert.equal(made.body.status, "pending"); assert.equal(made.body.commissionAmount, null);

  // Backups: a file only counts when it is whole and holds CRM data.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-check-"));
  const file = (name: string, text: string | Buffer) => { const p = path.join(dir, name); fs.writeFileSync(p, typeof text === "string" ? gzipSync(text) : text); return p; };
  const table = (name: string, rows: number) => `COPY public.${name} (id) FROM stdin;\n${"1\n".repeat(rows)}\\.\n\n`;
  const end = "-- PostgreSQL database dump complete\n";
  const whole = table("users", 2) + table("deals", 1) + table("contacts", 3) + end;
  assert.deepEqual(await verifyDump(file("ok.gz", whole)), { tables: 3, users: 2, contacts: 3 });
  await assert.rejects(verifyDump(file("empty.gz", table("users", 0) + table("contacts", 0) + end)), /missing CRM data/);
  await assert.rejects(verifyDump(file("cut.gz", table("users", 2) + table("contacts", 3))), /cut short/);
  await assert.rejects(verifyDump(file("torn.gz", gzipSync(whole).subarray(0, 30))));
  await assert.rejects(verifyDump(path.join(dir, "absent.gz")));
  fs.rmSync(dir, { recursive: true });
  assert.equal(h.externalCalls(), 0);
  console.log("PASS required two-factor gate and set-up path, own-payout refusal, referral edit limits, audit entries, backup verification.");
} finally { await h.close(); }
