/** Address rules checked before any CRM handler runs. No database access here. */
import type { NextFunction, Request, Response } from "express";

/**
 * The record number a path names, read the way the handlers will read it. Express matches paths without regard
 * to case and decodes `%32` to `2`, and handlers accept "2.0" or "2abc", so anything that would become a number
 * but is not written as plain digits is "invalid" instead of slipping past the check. Named routes return null.
 */
export function recordIdInPath(path: string, pattern: RegExp): number | "invalid" | null {
  const segment = pattern.exec(path)?.[1];
  if (segment === undefined) return null;
  let text: string;
  try { text = decodeURIComponent(segment); } catch { return "invalid"; }
  if (/^\d+$/.test(segment)) return Number(segment);
  return Number.isNaN(Number.parseInt(text, 10)) && Number.isNaN(Number(text)) ? null : "invalid";
}

/**
 * CRM areas that only staff use. Many handlers here check only that somebody is signed in, so without this
 * a merchant portal login could read them. Public visitors are untouched: handlers still decide those.
 */
const STAFF_API_AREAS = new Set([
  "ai-memory", "businesses", "campaign-steps", "campaigns", "content", "content-workspace", "conversations",
  "email-signatures", "field-sales", "generate-image", "ghl", "information-flow", "integrations",
  "lead-intelligence", "lead-sources", "master-leads", "message-templates", "operator", "outbound-messages",
  "outreach", "outreach-queue", "partner-orgs", "partner-orgs-performance", "payouts", "save-cases", "sdr",
  "sequence-steps", "sequences", "sla-configs", "social", "sunbiz", "testimonial-submissions", "underwriting",
]);
/** Public website calls that live inside a staff area and must keep working for a signed-in merchant. */
const PUBLIC_IN_STAFF_AREA = new Set(["POST /api/ghl/permission-check"]);

export function isStaffApiPath(method: string, path: string): boolean {
  const clean = path.toLowerCase().replace(/\/+$/, "");
  const area = /^\/api\/([^/]+)/.exec(clean)?.[1];
  return !!area && STAFF_API_AREAS.has(area) && !PUBLIC_IN_STAFF_AREA.has(`${method} ${clean}`);
}

export function staffApiGuard(req: Request, res: Response, next: NextFunction) {
  const role = (req.user as { role?: string } | undefined)?.role;
  if (!req.user || role === "admin" || role === "manager" || role === "agent") return next();
  if (!isStaffApiPath(req.method, req.path)) return next();
  return res.status(403).json({ message: "This account does not have CRM access.", code: "STAFF_ONLY" });
}
