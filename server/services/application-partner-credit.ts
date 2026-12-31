/**
 * Partner credit for a submitted merchant application.
 *
 * The browser only carries a code. The partner is looked up here, after submission, and only an active partner is
 * credited. Anything that is not clear (another partner's claim, two different codes, a partner who is not active, a
 * merchant already in the CRM) is left for a person: no credit is moved, split or guessed. Nothing is paid or sent.
 */
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { auditLogs, contactSourceEvents, merchantApplications, partnerIntroductions, partners, referrals } from "@shared/schema";
import { enqueueTeamIntakeAlert } from "./team-intake-alerts";

const SETTLED = "merchant_application_partner_credit";

/** A code as it appears in a partner link. Anything else is dropped before it is stored. */
export function cleanPartnerCode(value: unknown): string | null {
  const code = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[a-z0-9][a-z0-9_-]{1,63}$/.test(code) ? code : null;
}

export type PartnerCreditOutcome =
  | "credited" | "already_credited" | "unknown_code"
  | "review_two_codes" | "review_partner_not_active" | "review_own_business"
  | "review_another_partner" | "review_existing_contact";

const REVIEW_REASON: Partial<Record<PartnerCreditOutcome, string>> = {
  review_two_codes: "The applicant used two different partner links.",
  review_partner_not_active: "The partner on the link is not active.",
  review_own_business: "The partner and the applicant use the same email address.",
  review_another_partner: "Another partner has already referred this business.",
  review_existing_contact: "This business was already in the CRM before the application.",
};

/** Settles once per application. Requires the application's contact, so run it after the contact is linked. */
export async function settleApplicationPartnerCredit(applicationId: number, laterCode: string | null): Promise<PartnerCreditOutcome | "waiting" | "settled" | "no_code"> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"application-partner-credit:" + applicationId}))`);
    const [prior] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
      eq(auditLogs.action, SETTLED), eq(auditLogs.entityType, "merchant_application"), eq(auditLogs.entityId, applicationId))).limit(1);
    if (prior) return "settled";

    const [app] = await tx.select().from(merchantApplications).where(eq(merchantApplications.id, applicationId)).limit(1);
    const code = cleanPartnerCode(app?.referralCode);
    if (!app || !code) return "no_code";
    if (!app.contactId) return "waiting";
    const contactId = app.contactId;
    const email = (app.ownerEmail || app.businessEmail || "").trim().toLowerCase() || null;
    // The same lock partner introductions use, so two claims on one person cannot be decided at the same moment.
    if (email) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"partner-introduction-identity:" + email}))`);

    const [partner] = await tx.select().from(partners).where(eq(partners.affiliateCode, code)).limit(1);
    let outcome: PartnerCreditOutcome;
    let referralId: number | null = null;

    if (!partner) outcome = "unknown_code";
    else if (laterCode && laterCode !== code) outcome = "review_two_codes";
    else if (partner.status !== "active") outcome = "review_partner_not_active";
    else if (email && [app.ownerEmail, app.businessEmail].some((e) => e?.trim().toLowerCase() === partner.email?.trim().toLowerCase())) outcome = "review_own_business";
    else {
      const samePerson = or(eq(referrals.contactId, contactId), email ? sql`lower(${referrals.referredEmail}) = ${email}` : sql`false`);
      const [otherReferral] = await tx.select({ id: referrals.id }).from(referrals).where(and(ne(referrals.partnerId, partner.id), samePerson)).limit(1);
      const [otherIntroduction] = await tx.select({ id: partnerIntroductions.id }).from(partnerIntroductions).where(and(
        ne(partnerIntroductions.partnerId, partner.id), ne(partnerIntroductions.reviewState, "declined"),
        or(eq(partnerIntroductions.contactId, contactId), email ? sql`lower(${partnerIntroductions.contactEmail}) = ${email}` : sql`false`))).limit(1);
      const [own] = await tx.select().from(referrals).where(and(eq(referrals.partnerId, partner.id), samePerson)).orderBy(referrals.id).limit(1);
      const [firstEvent] = await tx.select({ eventKey: contactSourceEvents.eventKey }).from(contactSourceEvents)
        .where(eq(contactSourceEvents.contactId, contactId)).orderBy(contactSourceEvents.id).limit(1);

      if (otherReferral || otherIntroduction) outcome = "review_another_partner";
      else if (own) {
        // The same partner's earlier referral from another form: complete it instead of counting the business twice.
        await tx.update(referrals).set({ contactId, updatedAt: new Date() }).where(and(eq(referrals.id, own.id), isNull(referrals.contactId)));
        if (app.dealId) await tx.update(referrals).set({ dealId: app.dealId, updatedAt: new Date() }).where(and(eq(referrals.id, own.id), isNull(referrals.dealId)));
        referralId = own.id;
        outcome = "already_credited";
      } else if (!firstEvent?.eventKey?.startsWith(`merchant-application-contact:${applicationId}:`)) outcome = "review_existing_contact";
      else {
        const [created] = await tx.insert(referrals).values({
          partnerId: partner.id, contactId, dealId: app.dealId,
          referredName: [app.ownerFirstName, app.ownerLastName].filter(Boolean).join(" ") || null,
          referredEmail: email, referredPhone: app.ownerPhone || app.businessPhone || null,
          referredCompany: app.legalBusinessName || app.dba || null,
          status: "pending", incentiveType: "commission", notes: `Merchant application ${applicationId}`,
        }).returning({ id: referrals.id });
        await tx.update(partners).set({ totalReferrals: sql`COALESCE(${partners.totalReferrals}, 0) + 1` }).where(eq(partners.id, partner.id));
        await enqueueTeamIntakeAlert(tx as any, "referral", String(created.id));
        referralId = created.id;
        outcome = "credited";
      }
    }

    await storage.createAuditLog({
      action: SETTLED, entityType: "merchant_application", entityId: applicationId, actorType: "system",
      details: { outcome, partnerId: partner?.id ?? null, referralId },
    }, tx);
    const reason = REVIEW_REASON[outcome];
    if (reason) {
      await storage.createNotification({
        channel: "internal", type: "alert", title: "Partner credit needs a decision",
        message: `Application ${applicationId} came through a partner link and no credit was given. ${reason}`,
        commandKey: `application-partner-credit:${applicationId}`,
        metadata: {
          applicationId, partnerId: partner?.id ?? null, eventType: "application_partner_credit_review",
          audienceRoles: ["admin", "manager"], link: "/dashboard/merchant-applications",
        },
      } as any, tx as any);
    }
    return outcome;
  });
}
