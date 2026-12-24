import type { NextFunction, Request, Response } from "express";
import { storage } from "../storage";
import { getInboxItem,getInboxAccessMetadata } from "../storage/inbox";
import { db } from "../db";
import { sql } from "drizzle-orm";
import type { LiveChat } from "../../shared/schema";
import { recordIdInPath } from "./api-boundary";
import { ownerEmailSql, sameOwnerEmail } from "./owner-email";

type DashboardUser = { role?: string; email?: string | null };

const NOT_FOUND = { message: "Not found", code: "CRM_OBJECT_NOT_FOUND" };

function isPrivileged(user: DashboardUser | undefined): boolean {
  return user?.role === "admin" || user?.role === "manager";
}

export function canAccessOwner(user: DashboardUser | undefined, owner: string | null | undefined, exact: boolean): boolean {
  if (isPrivileged(user)) return true;
  return user?.role === "agent" && sameOwnerEmail(owner, user.email);
}

export function denyCrmObject(res: Response): false {
  res.status(404).json(NOT_FOUND);
  return false;
}

/** Existing live-chat access owner, shared by its routes and exact Inbox read. */
export async function authorizeLiveChatAccess(
  req: Request,
  res: Response,
  chat: LiveChat | undefined,
  options: { exactAssignment?: boolean } = {},
): Promise<LiveChat | false> {
  if (!chat) return denyCrmObject(res);
  const role = (req.user as DashboardUser | undefined)?.role;
  if (!chat.contactId) {
    return role === "admin" || role === "manager" ? chat : denyCrmObject(res);
  }
  const contact = await authorizeContactAccess(req, res, chat.contactId, options);
  return contact ? chat : false;
}

export async function authorizeContactAccess(
  req: Request,
  res: Response,
  contactId: number,
  options: { exactAssignment?: boolean } = {},
) {
  if (!Number.isInteger(contactId) || contactId <= 0) return denyCrmObject(res);
  const contact = await storage.getContact(contactId);
  if (!contact || !canAccessOwner(req.user as DashboardUser | undefined, contact.assignedTo, true)) {
    return denyCrmObject(res);
  }
  return contact;
}

export async function authorizeDealAccess(
  req: Request,
  res: Response,
  dealId: number,
  options: { exactAssignment?: boolean; includeArchived?: boolean } = {},
) {
  if (!Number.isInteger(dealId) || dealId <= 0) return denyCrmObject(res);
  const viewer=req.user as DashboardUser|undefined;
  const deal = await storage.getDeal(dealId,viewer?.role==="agent"?{...viewer,includeArchived:!!options.includeArchived}:undefined);
  if (!deal || (deal.archivedAt && !options.includeArchived) || !canAccessOwner(req.user as DashboardUser | undefined, deal.owner, !!options.exactAssignment)) {
    return denyCrmObject(res);
  }
  return deal;
}

/** Business access is derived from an already-authorized contact or owned,
 * non-archived deal. Unlinked businesses are deliberately privileged-only. */
export async function authorizeBusinessAccess(req: Request, res: Response, businessId: number) {
  if (!Number.isInteger(businessId) || businessId <= 0) return denyCrmObject(res);
  if (isPrivileged(req.user as DashboardUser | undefined)) {
    const row = (await db.execute(sql`SELECT id FROM businesses WHERE id=${businessId} LIMIT 1`) as any).rows?.[0];
    return row ? row : denyCrmObject(res);
  }
  const email = agentOwnershipEmail(req.user as DashboardUser | undefined);
  if (!email?.trim()) return denyCrmObject(res);
  const row = (await db.execute(sql`
    SELECT b.id FROM businesses b WHERE b.id=${businessId} AND (
      EXISTS (SELECT 1 FROM contacts c WHERE c.business_id=b.id AND c.archived_at IS NULL AND ${ownerEmailSql(sql`c.assigned_to`, email)})
      OR EXISTS (SELECT 1 FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE c.business_id=b.id AND c.archived_at IS NULL AND d.archived_at IS NULL AND ${ownerEmailSql(sql`d.owner`, email)})
    ) LIMIT 1
  `) as any).rows?.[0];
  return row ? row : denyCrmObject(res);
}

/** Resolve server-derived Inbox metadata; never accept a body contactId as authority. */
export async function authorizeInboxItemAccess(
  req: Request,
  res: Response,
  sourceItemId: string,
  options: { exactAssignment?: boolean } = {},
) {
  const metadata=await getInboxAccessMetadata(sourceItemId);
  const contactId = metadata?.contactId;
  if (!contactId) return denyCrmObject(res);
  const contact = await authorizeContactAccess(req, res, contactId, options);
  if (!contact) return false;
  const item = await getInboxItem(sourceItemId);
  if(!item || item.contactId!==contactId) return denyCrmObject(res);
  return {
    item,
    contact,
    channel: item?.sourceItemType as "email" | "sms" | "ghl_chat" | "voicemail" | "site" | undefined,
    providerConversationId: item?.providerConversationId ?? undefined,
    body: item?.sourceBody ?? undefined,
  };
}

/**
 * Covers every active `/api/contacts/:id` and `/api/deals/:id` detail path before
 * its handler runs. Route-specific helpers below remain necessary for indirect IDs
 * (notes, reviews, Inbox items), but this prevents drift across the large direct
 * Contact Detail inventory.
 */
export async function crmObjectAccessGuard(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user as DashboardUser | undefined;
    if (user?.role !== "agent") return next();

    const contactId = recordIdInPath(req.path, /^\/api\/contacts\/([^/]+)/i);
    if (contactId === "invalid") { denyCrmObject(res); return; }
    if (contactId !== null && !await authorizeContactAccess(req, res, contactId)) return;

    const dealId = recordIdInPath(req.path, /^\/api\/deals\/([^/]+)/i);
    if (dealId === "invalid") { denyCrmObject(res); return; }
    if (dealId !== null) {
      // Restore must reach the existing action owner for an archived record.
      // This is not permission to read/mutate its other archived subresources.
      const restoring=req.method==="POST" && req.path===`/api/deals/${dealId}/restore`;
      if (!await authorizeDealAccess(req, res, dealId,{includeArchived:restoring})) return;
    }

    // Lead summaries, scores and routing name a contact or deal in the path; the same assignment rule applies.
    const leadContactId = recordIdInPath(req.path, /^\/api\/lead-intelligence\/(?:full|score|route|routing)\/([^/]+)/i);
    if (leadContactId === "invalid") { denyCrmObject(res); return; }
    if (leadContactId !== null && !await authorizeContactAccess(req, res, leadContactId)) return;
    const leadDealId = recordIdInPath(req.path, /^\/api\/lead-intelligence\/(?:blueprint|doc-readiness)\/([^/]+)/i);
    if (leadDealId === "invalid") { denyCrmObject(res); return; }
    if (leadDealId !== null && !await authorizeDealAccess(req, res, leadDealId)) return;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function agentOwnershipEmail(user: DashboardUser | undefined): string | undefined {
  return user?.role === "agent" && user.email ? user.email : undefined;
}

export function parseStrictPagination(
  raw: Record<string, unknown>,
  options: { defaultLimit: number; maxLimit: number; page?: boolean },
): { limit: number; offset: number; page?: number } | { error: "INVALID_PAGINATION" } {
  const parseInteger = (value: unknown, fallback: number, min: number, max: number): number | null => {
    if (value === undefined || value === "") return fallback;
    if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) && numeric >= min && numeric <= max ? numeric : null;
  };

  const limit = parseInteger(raw.limit, options.defaultLimit, 1, options.maxLimit);
  if (limit === null) return { error: "INVALID_PAGINATION" };
  if (options.page) {
    const page = parseInteger(raw.page, 1, 1, Number.MAX_SAFE_INTEGER);
    return page === null ? { error: "INVALID_PAGINATION" } : { limit, offset: (page - 1) * limit, page };
  }
  const offset = parseInteger(raw.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  return offset === null ? { error: "INVALID_PAGINATION" } : { limit, offset };
}

export function invalidPagination(res: Response) {
  return res.status(400).json({ code: "INVALID_PAGINATION", message: "limit and offset/page must be positive whole-number values within the route limit" });
}