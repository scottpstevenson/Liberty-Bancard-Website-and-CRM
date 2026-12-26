/** The one partner portal: sign-in and session for partners and partner organizations, and the staff link between the two. */
import type { Express, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { partnerOrganizations, partners, type PartnerOrganization, type PartnerOrgUser } from "@shared/schema";
import { db } from "../db";
import { requireRole } from "../replit_integrations/auth";
import { uniqueAffiliateCode } from "../services/partner-application";
import { auditChange } from "../services/audit-change";
import { openMemberSession, portalAccess, portalMember, portalPartner, portalPartnerUser } from "../services/partner-portal-session";
import { storage } from "../storage";
import { holdsCommission } from "@shared/partner-types";
import { privatePartnerResponse } from "../utils/partner-response";
import { logOperationalDiagnostic, serverError } from "../utils/server-error";
import { requestOrgPasswordResets } from "./partner-orgs";
import {
  numericPartnerIdOnly, openPartnerSession, parseCommissionTerms, partnerDashboardData, partnerForgotPasswordRateLimit,
  partnerLoginRateLimit, requestPartnerPasswordReset, verifyPartnerPassword,
} from "./partners";

class Refusal extends Error { constructor(readonly status: number, message: string, readonly body: Record<string, unknown> = {}) { super(message); } }

async function portalSession(req: Request) {
  const [partner, member] = await Promise.all([portalPartner(req), portalMember(req)]);
  return {
    partner: partner && await partnerDashboardData(partner),
    ownPartnerLogin: !!portalPartnerUser(req),
    member: member && {
      user: { id: member.user.id, email: member.user.email, firstName: member.user.firstName, lastName: member.user.lastName, role: member.user.role },
      org: { id: member.org.id, name: member.org.name, slug: member.org.slug, logoUrl: member.org.logoUrl },
    },
  };
}

/** Drops whoever was signed in to the portal in this browser before, so two people's records never show together. Staff stay signed in. */
async function clearPortalSession(req: Request) {
  const session = req.session as any;
  for (const key of ["partnerOrgUserId", "partnerOrgId", "partnerOrgSlug", "partnerOrgArchiveVersion", "partnerOrgSessionVersion"]) delete session[key];
  if (portalPartnerUser(req)) await new Promise<void>((resolve, reject) => req.logout(error => error ? reject(error) : resolve()));
  else if (!req.isAuthenticated?.()) await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
}

export function registerPartnerPortalRoutes(app: Express) {
  // One sign-in: the same email and password can open the partner's own page, their organization, or both.
  app.post("/api/partner-portal/login", partnerLoginRateLimit, async (req, res) => {
    try {
      const { email, password, org: slug } = req.body ?? {};
      if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) return res.status(400).json({ message: "Enter your email and password." });
      const address = email.trim().toLowerCase();
      const partner = await verifyPartnerPassword(address, password);
      const members: Array<{ user: PartnerOrgUser; org: PartnerOrganization }> = [];
      let closed = false;
      for (const user of await storage.getPartnerOrgUsersByEmail(address)) {
        if (!user.passwordHash || !await bcrypt.compare(password, user.passwordHash)) continue;
        const org = await storage.getPartnerOrg(user.partnerOrgId);
        if (user.status === "active" && org?.status === "active") members.push({ user, org }); else closed = true;
      }
      const chosen = members.length > 1 && slug ? members.filter(m => m.org.slug === slug) : members;
      if (chosen.length > 1 || (members.length > 1 && !chosen.length)) return res.json({ choose: members.map(m => ({ slug: m.org.slug, name: m.org.name })) });
      const member = chosen[0];
      const partnerCanSignIn = partner && partner.partnerType !== "affiliate";
      if (!partnerCanSignIn && !member) {
        if (partner) return res.status(403).json({ message: "Please use the affiliate login." });
        return closed ? res.status(403).json({ message: "Your organization's access is switched off. Contact Liberty Bancard." }) : res.status(401).json({ message: "The email or password is not right." });
      }
      await clearPortalSession(req);
      if (partnerCanSignIn && !await openPartnerSession(req, res, partner)) return;
      if (member) openMemberSession(req, member);
      await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
      privatePartnerResponse(res);
      res.json({ signedIn: true });
    } catch (error) { if (!res.headersSent) serverError(res, error, "partner_portal_login"); }
  });

  app.get("/api/partner-portal/session", portalAccess, async (req, res) => {
    try { privatePartnerResponse(res); res.json(await portalSession(req)); }
    catch (error) { serverError(res, error, "partner_portal_session"); }
  });

  app.post("/api/partner-portal/logout", async (req, res) => {
    try { await clearPortalSession(req); res.json({ message: "Signed out" }); }
    catch (error) { serverError(res, error, "partner_portal_logout"); }
  });

  app.post("/api/partner-portal/forgot-password", partnerForgotPasswordRateLimit, async (req, res) => {
    try {
      const email = req.body?.email;
      if (typeof email !== "string" || !email.trim()) return res.status(400).json({ message: "Enter your email." });
      await requestPartnerPasswordReset(email.trim());
      await requestOrgPasswordResets(email.trim());
      // The answer never says whether the address is known.
      res.json({ message: "If an account with that email exists, a reset link has been sent." });
    } catch (error) {
      logOperationalDiagnostic("partner_password_reset", error, "reset_request_failed");
      res.status(500).json({ message: "The link was not sent. Try again." });
    }
  });

  // Staff connect an organization to its partner record. From then on the record's commission is the only one.
  app.put("/api/partner-orgs/:id/partner-record", numericPartnerIdOnly, requireRole("admin"), async (req, res) => {
    try {
      const input = z.object({ partnerId: z.union([z.number().int().positive(), z.literal("new")]).nullable(), commissionPercent: z.number().optional() }).strict().parse(req.body);
      const orgId = Number(req.params.id);
      await db.transaction(async tx => {
        const [org] = await tx.select().from(partnerOrganizations).where(eq(partnerOrganizations.id, orgId)).for("update");
        if (!org) throw new Refusal(404, "This organization was not found.");
        if (org.archivedAt) throw new Refusal(409, "Restore the archived organization first.");
        const audit = (action: string, before: Record<string, unknown>, after: Record<string, unknown>) => auditChange({ userId: String((req.user as any).id), action, entityType: "partner_org", entityId: orgId, before, after, details: {} }, tx);
        if (input.partnerId === null) {
          if (!org.partnerId) return;
          const [partner] = await tx.select({ commissionPercent: partners.commissionPercent }).from(partners).where(eq(partners.id, org.partnerId));
          // The agreed commission stays the same when the two are separated.
          const commissionRate = partner?.commissionPercent ?? org.commissionRate;
          await tx.update(partnerOrganizations).set({ partnerId: null, commissionRate, updatedAt: new Date() }).where(eq(partnerOrganizations.id, orgId));
          return audit("partner_org_record_disconnected", { partnerId: org.partnerId, commissionRate: org.commissionRate }, { partnerId: null, commissionRate });
        }
        // A partner record holds whole percents only. A rate such as 12.5% or 0% is never rounded: that organization keeps its own.
        const ownRate = org.partnerId ? null : org.commissionRate;
        if (ownRate !== null && !holdsCommission(ownRate)) throw new Refusal(409, `This organization's commission is ${ownRate}%. A partner record holds only whole percents from 1 to 100, so it keeps its own rate and cannot be connected.`, { code: "RATE_NOT_WHOLE" });
        const terms = parseCommissionTerms(input.commissionPercent);
        if (!terms.ok) throw new Refusal(400, "Commission must be a whole number from 1 to 100.");
        if (input.partnerId === "new") {
          if (terms.value === null) throw new Refusal(400, "Enter the agreed commission first.");
          const email = org.email?.trim().toLowerCase() || null;
          if (email) {
            const [same] = await tx.select({ id: partners.id, companyName: partners.companyName }).from(partners).where(sql`lower(${partners.email}) = ${email}`).limit(1);
            if (same) throw new Refusal(409, `${same.companyName} already uses this email. Choose that partner instead.`, { partnerId: same.id });
          }
          const [created] = await tx.insert(partners).values({
            companyName: org.name, contactName: org.contactName, email, phone: org.phone, partnerType: "iso", commissionPercent: terms.value,
            status: org.status === "active" ? "active" : "inactive", affiliateCode: await uniqueAffiliateCode(tx, org.name),
          }).returning({ id: partners.id });
          await tx.update(partnerOrganizations).set({ partnerId: created.id, updatedAt: new Date() }).where(eq(partnerOrganizations.id, orgId));
          return audit("partner_org_record_connected", { partnerId: org.partnerId, commissionRate: org.commissionRate }, { partnerId: created.id, commissionRate: terms.value, created: true });
        }
        const [partner] = await tx.select().from(partners).where(eq(partners.id, input.partnerId)).for("update");
        if (!partner) throw new Refusal(404, "This partner was not found.");
        if (partner.partnerType === "affiliate") throw new Refusal(409, "Affiliates have their own page and cannot have an organization.");
        const [taken] = await tx.select({ name: partnerOrganizations.name }).from(partnerOrganizations).where(and(eq(partnerOrganizations.partnerId, partner.id), ne(partnerOrganizations.id, orgId)));
        if (taken) throw new Refusal(409, `This partner is already connected to ${taken.name}.`);
        const commissionPercent = terms.value ?? partner.commissionPercent;
        // Two different percents are two different promises. Only a person can say which one is in the agreement.
        if (terms.value === null && (commissionPercent === null || (!org.partnerId && commissionPercent !== org.commissionRate))) {
          throw new Refusal(409, "The two records have different commissions. Choose the one in the agreement.", { code: "CHOOSE_COMMISSION", partner: partner.commissionPercent, organization: org.commissionRate });
        }
        if (commissionPercent !== partner.commissionPercent) await tx.update(partners).set({ commissionPercent, updatedAt: new Date() }).where(eq(partners.id, partner.id));
        await tx.update(partnerOrganizations).set({ partnerId: partner.id, updatedAt: new Date() }).where(eq(partnerOrganizations.id, orgId));
        return audit("partner_org_record_connected", { partnerId: org.partnerId, commissionRate: org.commissionRate, partnerCommission: partner.commissionPercent }, { partnerId: partner.id, commissionRate: commissionPercent });
      });
      res.json(await storage.getPartnerOrg(orgId));
    } catch (error: any) { refuse(res, error); }
  });
}

function refuse(res: Response, error: any) {
  if (error instanceof Refusal) return res.status(error.status).json({ message: error.message, ...error.body });
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Choose a partner and a whole-number commission." });
  if (error?.code === "23505" || error?.cause?.code === "23505") return res.status(409).json({ message: "This partner is already connected to another organization." });
  return serverError(res, error, "partner_org_record");
}
