/**
 * Who is signed in to the partner portal. One portal, two kinds of sign-in: a partner (a user with role "partner") and a
 * member of a partner organization (kept in the session by the organization sign-in). One person can be both at once.
 */
import type { NextFunction, Request, Response } from "express";
import type { Partner, PartnerOrganization, PartnerOrgUser } from "@shared/schema";
import { storage } from "../storage";
import { isPartnerAuthenticated } from "../replit_integrations/auth";

/** The signed-in partner's own user account, or null when only an organization member is signed in. */
export function portalPartnerUser(req: Request): { id: string; email: string } | null {
  const user = req.user as any;
  return req.isAuthenticated?.() && user?.role === "partner" ? user : null;
}

/** The signed-in organization member. The cookie only names them: status, password version and archiving are checked here. */
export async function portalMember(req: Request): Promise<{ user: PartnerOrgUser; org: PartnerOrganization } | null> {
  const session = req.session as any;
  if (!session?.partnerOrgUserId) return null;
  const user = await storage.getPartnerOrgUser(session.partnerOrgUserId);
  if (!user || user.status !== "active" || session.partnerOrgSessionVersion !== user.sessionVersion) return null;
  const org = await storage.getPartnerOrg(user.partnerOrgId);
  return org?.status === "active" && session.partnerOrgArchiveVersion === org.archiveVersion ? { user, org } : null;
}

/** The partner record this sign-in may see: their own, or the one staff connected to their organization. */
export async function portalPartner(req: Request): Promise<Partner | null> {
  const own = portalPartnerUser(req);
  if (own) return await storage.getPartnerByEmail(own.email) ?? null;
  const partnerId = (await portalMember(req))?.org.partnerId;
  return partnerId ? await storage.getPartner(partnerId) ?? null : null;
}

/** Lets a partner or an organization member through, and nobody else. */
export async function portalAccess(req: Request, res: Response, next: NextFunction) {
  if (portalPartnerUser(req)) return isPartnerAuthenticated(req, res, next);
  try {
    if (await portalMember(req)) return next();
  } catch (error) { return next(error); }
  return res.status(401).json({ message: "Sign in to your partner portal.", reason: "not_authenticated" });
}

export function openMemberSession(req: Request, { user, org }: { user: PartnerOrgUser; org: PartnerOrganization }) {
  Object.assign(req.session as any, {
    partnerOrgUserId: user.id, partnerOrgId: org.id, partnerOrgSlug: org.slug,
    partnerOrgArchiveVersion: org.archiveVersion, partnerOrgSessionVersion: user.sessionVersion,
  });
}
