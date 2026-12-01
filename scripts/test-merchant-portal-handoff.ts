import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const fixture = await stage3BHttpFixture(async app => {
  (await import("../server/routes/merchant-portal-invite")).registerMerchantPortalInviteRoutes(app);
  (await import("../server/routes/merchants")).registerMerchantsRoutes(app);
}, undefined, { backgroundProfile: "off" });

try {
  const merchantId = fixture.userId("merchant");
  const mid = "990000000001";
  const { rows: [contact] } = await fixture.pool.query(
    "INSERT INTO contacts(first_name, last_name, email, phone) VALUES('Portal', 'Test', $1, '+12025550142') RETURNING id",
    [fixture.email("merchant")],
  );
  const { rows: [deal] } = await fixture.pool.query(
    "INSERT INTO deals(name, pipeline, stage, contact_id, owner) VALUES('Portal test', 'onboarding', 'Approved', $1, $2) RETURNING id",
    [contact.id, fixture.email("agent")],
  );
  const statusPath = `/api/deals/${deal.id}/portal-invitation`;
  const initial = await fixture.request("admin", "GET", statusPath);
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body, { lastSentAt: null, activated: false });
  assert.equal((await fixture.request("agent", "GET", statusPath)).status, 403);
  assert.equal((await fixture.request("merchant", "GET", statusPath)).status, 403);

  await fixture.pool.query("UPDATE users SET password_hash=NULL, email_verified=NULL WHERE id=$1", [merchantId]);
  await fixture.pool.query(
    "INSERT INTO merchant_profiles(user_id, contact_id, deal_id, merchant_mid) VALUES($1, $2, $3, $4)",
    [merchantId, contact.id, deal.id, mid],
  );
  const { storage } = await import("../server/storage");
  await storage.createAuditLog({ action: "merchant_portal_invite_sent", entityType: "deal", entityId: deal.id });
  const pending = await fixture.request("manager", "GET", statusPath);
  assert.equal(pending.status, 200);
  assert(pending.body.lastSentAt);
  assert.equal(pending.body.activated, false);

  const { issueAuthAction } = await import("../server/services/auth-actions");
  const invitation = await issueAuthAction({
    purpose: "merchant_activation", subject: { type: "user", id: merchantId }, ttlMs: 60_000,
  });
  const validate = await fixture.request("guest", "POST", "/api/auth/portal-invite/validate", { token: invitation.token });
  assert.equal(validate.status, 200);
  const activation = { token: invitation.token, password: fixture.password };
  const activated = await fixture.request("guest", "POST", "/api/auth/portal-invite/activate", activation);
  assert.equal(activated.status, 200);
  assert.equal(activated.body.user.id, merchantId);
  const cookie = activated.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert(cookie);
  const session = await fixture.request("guest", "GET", "/api/auth/user", undefined, true, { Cookie: cookie });
  assert.equal(session.status, 200);
  assert.equal(session.body.role, "merchant");
  assert.equal((await fixture.request("guest", "POST", "/api/auth/portal-invite/activate", activation)).status, 400);
  assert.equal((await fixture.request("admin", "GET", statusPath)).body.activated, true);
  const audit = await fixture.pool.query(
    `SELECT entity_id FROM audit_logs
     WHERE action = 'merchant_portal_activated' AND entity_type = 'user' AND actor_type = 'user' AND actor_id = $1`,
    [merchantId],
  );
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].entity_id, null);

  const overviewPath = "/api/merchant/financial-overview";
  const readPayments = () => fixture.request("guest", "GET", overviewPath, undefined, true, { Cookie: cookie });
  assert.equal((await readPayments()).body.hasData, false);
  await fixture.pool.query(`
    INSERT INTO mid_daily_stats(mid, date, volume, tx_count, chargeback_count)
    VALUES ($1, CURRENT_DATE::text, 120.50, 2, 0),
           ($1, (CURRENT_DATE - 1)::text, 80, 1, NULL),
           ($1, (CURRENT_DATE - 30)::text, 2000, 10, 1),
           ($1, (CURRENT_DATE + 1)::text, 2000, 10, 1)
  `, [mid]);

  const payments = await readPayments();
  assert.equal(payments.status, 200);
  assert.deepEqual(payments.body.overview, { vol30: 200.5, tx30: 3, chargebacks30: null });
  assert.notEqual(payments.body.midMasked, mid);
  assert.equal((await fixture.request("admin", "GET", overviewPath)).status, 404);
  assert.equal(fixture.externalCalls(), 0);
  console.log("Merchant portal invitation, activation, session, and recorded payments checks passed.");
} finally {
  await fixture.close();
}
