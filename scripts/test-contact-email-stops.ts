/** Emailing a proposal or a savings link follows the merchant's own record: whose it is, and whether they said stop. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";

const h = await stage3BHttpFixture(async app => {
  const { registerPartnerOrgsRoutes } = await import("../server/routes/partner-orgs");
  const { registerSavingsRoutes } = await import("../server/routes/savings");
  await registerPartnerOrgsRoutes(app); await registerSavingsRoutes(app);
});
try {
  const { contacts, deals, coBrandedProposals, partnerOrganizations } = await import("../shared/schema");
  const [org] = await h.db.insert(partnerOrganizations).values({ name: `${h.prefix} Partner`, slug: `${h.prefix}-partner` } as any).returning();
  const make = async (name: string, stop: object) => {
    const [contact] = await h.db.insert(contacts).values({ firstName: name, lastName: "Merchant", email: `${h.prefix}-${name}@example.test`, phone: "", recordClass: "production", assignedTo: h.email("agent"), ...stop } as any).returning();
    const [deal] = await h.db.insert(deals).values({ title: name, contactId: contact.id, owner: h.email("agent"), stage: "New Lead", recordClass: "production", savingsProposal: { any: true } } as any).returning();
    const [proposal] = await h.db.insert(coBrandedProposals).values({ dealId: deal.id, contactId: contact.id, partnerOrgId: org.id, token: `${h.prefix}-${name}`, merchantName: name } as any).returning();
    return { deal, proposal };
  };
  const open = await make("open", {});
  const stopped = [await make("dnc", { doNotContact: true }), await make("unsubscribed", { unsubscribeStatus: "unsubscribed", consentEmail: true }), await make("bounced", { bounceStatus: "hard" })];

  for (const action of ["send", "enroll-workflow"]) {
    const refused = await h.request("other", "POST", `/api/co-branded-proposals/${open.proposal.id}/${action}`, { workflowKey: "any" });
    assert.equal(refused.status, 404, `another rep cannot ${action} this proposal`);
  }
  for (const { deal, proposal } of stopped) for (const [role, path] of [["agent", `/api/co-branded-proposals/${proposal.id}/send`], ["admin", `/api/co-branded-proposals/${proposal.id}/send`], ["admin", `/api/deals/${deal.id}/email-share-link`]] as const) {
    const read = await h.request(role, "POST", path, {});
    assert.equal(read.status, 409, `${role} ${path}: ${JSON.stringify(read.body)}`); assert.equal(read.body.code, "CONTACT_EMAIL_STOPPED");
  }
  const own = await h.request("agent", "POST", `/api/co-branded-proposals/${open.proposal.id}/send`, {});
  assert.ok(![403, 404, 409].includes(own.status), `the owner of an open contact gets as far as delivery, which is off here (${own.status})`);
  const delivered = await h.pool.query("SELECT count(*)::int n FROM co_branded_proposals WHERE token LIKE $1 AND delivered_at IS NOT NULL", [`${h.prefix}%`]);
  assert.equal(delivered.rows[0].n, 0, "nothing was marked as sent");
  assert.equal(h.externalCalls(), 0);
  console.log("PASS proposal and savings emails: another rep is refused, stopped contacts are never emailed, nothing left this process");
} finally { await h.close(); }
