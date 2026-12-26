/** One partner portal and one partner record: a single sign-in for partners and organizations, and staff-made connections only. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
applyCertificationProviderDenyBoundary({ fatal: true });

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/partners")).registerPartnersRoutes(app);
  (await import("../server/routes/partner-orgs")).registerPartnerOrgsRoutes(app);
  (await import("../server/routes/partner-portal")).registerPartnerPortalRoutes(app);
  (await import("../server/routes/partner-program")).registerPartnerProgramRoutes(app);
}, { authMail: { sendAuthEmail: async () => { throw Error("MAIL_DENIED"); }, isGhlConfigured: () => false, sendGhlEmail: async () => { throw Error("PROVIDER_DENIED"); } } }, { backgroundProfile: "off" });
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows as any[];
const tag = h.prefix.slice(-12), mail = (name: string) => `${name}-${tag}@example.test`;
const other = "another-password-123", otherHash = await (await import("bcryptjs")).default.hash(other, 4);

const partner = async (name: string, values: { type?: string; percent?: number | null; status?: string; hash?: string | null; email?: string | null } = {}) =>
  (await sql(`INSERT INTO partners(company_name,contact_name,email,partner_type,commission_percent,status,password_hash,affiliate_code) VALUES($1,$1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [name, values.email === undefined ? mail(name) : values.email, values.type ?? "referral", values.percent === undefined ? 20 : values.percent, values.status ?? "active", values.hash === undefined ? h.passwordHash : values.hash, `${name}${tag}`]))[0].id as number;
const org = async (name: string, rate: number | null = 20) =>
  (await sql(`INSERT INTO partner_organizations(name,slug,status,commission_rate,email) VALUES($1,$2,'active',$3,$4) RETURNING id`, [name, `${name}-${tag}`, rate, mail(name)]))[0].id as number;
const orgUser = async (orgId: number, email: string, hash = h.passwordHash, role = "member") =>
  (await sql(`INSERT INTO partner_org_users(partner_org_id,email,first_name,password_hash,role,status) VALUES($1,$2,'Olive',$3,$4,'active') RETURNING id`, [orgId, email, hash, role]))[0].id as number;

/** A browser of its own: keeps cookies between requests, like the portal page does. */
let address = 1;
function browser() {
  const jar = new Map<string, string>(), ip = `10.44.0.${address++}`;
  return async (method: string, path: string, body?: unknown) => {
    const response = await fetch(h.base + path, { method, headers: { "Content-Type": "application/json", "X-Forwarded-For": ip, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of response.headers.getSetCookie()) { const [pair] = line.split(";"), at = pair.indexOf("="); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    return { status: response.status, body: await response.json() as any };
  };
}
const login = async (email: string, password = h.password, slug?: string) => {
  const go = browser(), result = await go("POST", "/api/partner-portal/login", { email, password, ...(slug ? { org: slug } : {}) });
  return { go, result };
};
const connect = (role: string, orgId: number, body: unknown) => h.request(role, "PUT", `/api/partner-orgs/${orgId}/partner-record`, body);

try {
  // Sign-in: wrong password, unknown address and nobody signed in all get a plain refusal.
  assert.equal((await browser()("GET", "/api/partner-portal/session")).status, 401);
  const solo = await partner("solo");
  assert.equal((await login(mail("solo"), "wrong-password")).result.status, 401);
  assert.deepEqual((await login(mail("nobody"))).result.body, (await login(mail("solo"), "wrong-password")).result.body, "the refusal does not reveal who has an account");

  // A partner sees their own page and no organization.
  const alone = await login(mail("solo"));
  assert.equal(alone.result.status, 200);
  let session = (await alone.go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.partner.partner.email, mail("solo")); assert.equal(session.member, null); assert.equal(session.ownPartnerLogin, true);
  assert.equal(JSON.stringify(session).includes("passwordHash"), false);

  // A pending applicant and an affiliate stay out of the portal.
  await partner("applicant", { status: "pending", hash: null });
  assert.equal((await login(mail("applicant"))).result.status, 401);
  await partner("affiliate", { type: "affiliate" });
  assert.equal((await login(mail("affiliate"))).result.status, 403);

  // An organization member sees the organization, and no partner record until staff connect one, even with a shared email address.
  const acme = await org("acme", 25);
  const twin = await partner("twin", { percent: 30, email: mail("acme") });
  await orgUser(acme, mail("olive"), h.passwordHash, "admin");
  const olive = await login(mail("olive"));
  session = (await olive.go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.member.org.name, "acme"); assert.equal(session.partner, null, "a shared email address never connects records");
  assert.equal((await olive.go("GET", "/api/partner-org/team")).status, 200, "the same sign-in opens the organization pages");
  assert.equal((await olive.go("GET", "/api/partners/me/introductions")).status, 404);

  // Only administrators connect, and two different commissions need a person to choose.
  assert.equal((await connect("manager", acme, { partnerId: twin })).status, 403);
  const differs = await connect("admin", acme, { partnerId: twin });
  assert.equal(differs.status, 409); assert.deepEqual([differs.body.code, differs.body.partner, differs.body.organization], ["CHOOSE_COMMISSION", 30, 25]);
  assert.equal((await sql(`SELECT partner_id FROM partner_organizations WHERE id=$1`, [acme]))[0].partner_id, null, "nothing changes until a commission is chosen");
  const joined = await connect("admin", acme, { partnerId: twin, commissionPercent: 27 });
  assert.equal(joined.status, 200); assert.equal(joined.body.commissionRate, 27);
  assert.deepEqual((await sql(`SELECT o.commission_rate, p.commission_percent FROM partner_organizations o JOIN partners p ON p.id=o.partner_id WHERE o.id=$1`, [acme]))[0], { commission_rate: 25, commission_percent: 27 }, "the organization keeps its earlier rate for undo");

  // A rate a partner record cannot hold is never rounded: the organization stays on its own rate, whatever is chosen.
  for (const [name, rate] of [["decimal", 12.5], ["free", 0]] as const) {
    const odd = await org(name, rate), spare = await partner(`${name}-partner`, { percent: 20 });
    for (const body of [{ partnerId: spare }, { partnerId: spare, commissionPercent: 13 }, { partnerId: "new", commissionPercent: 12 }]) {
      const refused = await connect("admin", odd, body);
      assert.equal(refused.status, 409); assert.equal(refused.body.code, "RATE_NOT_WHOLE"); assert.ok(refused.body.message.includes(`${rate}%`) && refused.body.message.includes("whole percents"));
    }
    assert.deepEqual((await sql(`SELECT partner_id, commission_rate FROM partner_organizations WHERE id=$1`, [odd]))[0], { partner_id: null, commission_rate: rate });
    assert.equal((await sql(`SELECT commission_percent FROM partners WHERE id=$1`, [spare]))[0].commission_percent, 20);
  }

  // Now the member sees the connected partner, and nobody else's.
  session = (await olive.go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.partner.partner.commissionPercent, 27); assert.equal(session.ownPartnerLogin, false);
  assert.equal((await olive.go("GET", "/api/partners/me/introductions")).status, 200);

  // The connected rate cannot be changed from the organization form.
  const row = (await sql(`SELECT * FROM partner_organizations WHERE id=$1`, [acme]))[0];
  await h.request("admin", "PATCH", `/api/partner-orgs/${acme}`, { name: row.name, slug: row.slug, commissionRate: 99 });
  assert.equal((await sql(`SELECT commission_rate FROM partner_organizations WHERE id=$1`, [acme]))[0].commission_rate, 25);

  // One organization per partner, and no affiliates.
  const beta = await org("beta", 27);
  assert.equal((await connect("admin", beta, { partnerId: twin })).status, 409);
  assert.equal((await connect("admin", beta, { partnerId: await partner("affiliate2", { type: "affiliate", percent: 27 }) })).status, 409);

  // Disconnecting keeps the agreed percent and hides the partner's record from the organization again.
  const parted = await connect("admin", acme, { partnerId: null });
  assert.equal(parted.status, 200); assert.equal(parted.body.commissionRate, 27);
  assert.equal((await olive.go("GET", "/api/partner-portal/session")).body.partner, null);

  // A new record can be made from the organization, but not a second one for the same email address.
  assert.equal((await connect("admin", acme, { partnerId: "new", commissionPercent: 27 })).body.partnerId, twin);
  assert.equal((await connect("admin", beta, { partnerId: "new" })).status, 400);
  const made = await connect("admin", beta, { partnerId: "new", commissionPercent: 27 });
  assert.equal(made.status, 200);
  assert.match((await sql(`SELECT affiliate_code FROM partners WHERE id=$1`, [made.body.partnerId]))[0].affiliate_code, /^beta/);
  assert.equal((await sql(`SELECT count(*)::int AS n FROM audit_logs WHERE action LIKE 'partner_org_record_%' AND entity_id IN ($1,$2)`, [acme, beta]))[0].n, 3, "every change is in the audit log");

  // One address with two organizations is asked which one; the same password can also open a partner's own page.
  const both = mail("both"); await partner("both");
  await orgUser(acme, both); await orgUser(beta, both);
  const asked = await login(both);
  assert.deepEqual(asked.result.body.choose.map((c: any) => c.name).sort(), ["acme", "beta"]);
  assert.equal((await asked.go("GET", "/api/partner-portal/session")).status, 401, "nobody is signed in before the choice");
  const picked = await login(both, h.password, `beta-${tag}`);
  session = (await picked.go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.member.org.name, "beta"); assert.equal(session.partner.partner.email, both); assert.equal(session.ownPartnerLogin, true);

  // A password only opens the account it belongs to.
  await sql(`UPDATE partner_org_users SET password_hash=$1 WHERE email=$2 AND partner_org_id=$3`, [otherHash, both, acme]);
  session = (await (await login(both, other)).go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.member.org.name, "acme"); assert.equal(session.ownPartnerLogin, false);

  // Signing in as someone else in the same browser leaves nothing of the first person behind.
  await picked.go("POST", "/api/partner-portal/login", { email: mail("solo"), password: h.password });
  session = (await picked.go("GET", "/api/partner-portal/session")).body;
  assert.equal(session.partner.partner.email, mail("solo")); assert.equal(session.member, null);
  await picked.go("POST", "/api/partner-portal/logout");
  assert.equal((await picked.go("GET", "/api/partner-portal/session")).status, 401);

  // Switched-off members and organizations lose access at once.
  await sql(`UPDATE partner_org_users SET status='inactive' WHERE email=$1`, [mail("olive")]);
  assert.equal((await olive.go("GET", "/api/partner-portal/session")).status, 401);
  assert.equal((await login(mail("olive"))).result.status, 403);

  // A reset link sent before the sign-in was turned off does not bring it back, whether staff turned it off here or not.
  const { issueAuthAction } = await import("../server/services/auth-actions");
  const zed = await orgUser(acme, mail("zed")), zedPath = `/api/partner-orgs/${acme}/users/${zed}`;
  const link = async () => (await issueAuthAction({ purpose: "partner_org_password_reset", subject: { type: "partner_org_user", id: zed }, ttlMs: 60_000 })).token;
  const use = (token: string) => browser()("POST", "/api/partner-org/auth-action/consume", { token, password: other, purpose: "partner_org_password_reset" });
  const zedState = async () => (await sql(`SELECT status FROM partner_org_users WHERE id=$1`, [zed]))[0].status;
  assert.equal((await use(await link())).status, 200, "an active sign-in can still choose a new password");
  const before = await link();
  assert.equal((await h.request("admin", "PATCH", zedPath, { status: "inactive" })).status, 200);
  assert.equal((await use(before)).status, 400); assert.equal(await zedState(), "inactive");
  assert.equal((await use(await link())).status, 400, "a link that was still open is refused too"); assert.equal(await zedState(), "inactive");
  assert.equal((await h.request("admin", "POST", `${zedPath}/reset-password`, {})).status, 409);
  assert.equal((await h.request("admin", "PATCH", zedPath, { status: "active" })).status, 200);
  assert.equal((await use(before)).status, 400, "turning it on again does not revive an old link");
  assert.equal((await login(mail("zed"), other)).result.status, 200);
  await sql(`UPDATE partner_org_users SET status='pending',password_hash=NULL WHERE id=$1`, [zed]);
  assert.equal((await use(await link())).status, 200, "someone still joining can set a first password"); assert.equal(await zedState(), "active");

  // The answer to a forgotten password never says whether the address is known.
  const known = await browser()("POST", "/api/partner-portal/forgot-password", { email: mail("solo") }), unknown = await browser()("POST", "/api/partner-portal/forgot-password", { email: mail("nobody") });
  assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]);
  assert.ok(solo);
  console.log("PASS test-audit-partner-portal");
} finally { await h.close(); }
