import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { systemSettings } from "@shared/schema";
import { db } from "../db";

/** Staff roles are the ones with a two-factor set-up screen, so they are the ones the setting covers. */
export const TWO_FACTOR_STAFF_ROLES: readonly string[] = ["admin", "manager", "agent"];

/** All a staff member without two-factor can reach while it is required: enough to set it up, or to leave. */
const OPEN_DURING_SETUP = new Set([
  "GET /api/auth/user",
  "GET /api/auth/totp/status",
  "POST /api/auth/totp/enroll",
  "POST /api/auth/totp/confirm",
  "POST /api/auth/login",
  "POST /api/auth/totp/verify-login",
  "POST /api/auth/logout",
  "GET /api/logout",
  "GET /api/csrf-token",
]);

/** Throws when the setting cannot be read. An unreadable security setting must never count as "off". */
export async function isTwoFactorRequired(): Promise<boolean> {
  const [setting] = await db.select().from(systemSettings).where(eq(systemSettings.key, "mfa_required"));
  return setting?.value === true;
}

export async function mustSetUpTwoFactor(
  user: { role?: string | null; totpEnabled?: boolean | null } | null | undefined,
): Promise<boolean> {
  if (!user || user.totpEnabled || !TWO_FACTOR_STAFF_ROLES.includes(user.role ?? "")) return false;
  return isTwoFactorRequired();
}

/** Mounted once, straight after the session is restored, so no individual route can forget the check. */
export async function twoFactorGate(req: Request, res: Response, next: NextFunction) {
  // Express matches routes in any letter case and with a trailing slash; compare the same way.
  const path = req.path.toLowerCase().replace(/\/+$/, "");
  if (!path.startsWith("/api/") || path.startsWith("/api/public/") || path.startsWith("/api/webhooks/")) return next();
  if (!req.isAuthenticated?.() || OPEN_DURING_SETUP.has(`${req.method} ${path}`)) return next();
  try {
    if (!await mustSetUpTwoFactor(req.user as any)) return next();
  } catch {
    return res.status(503).json({ message: "Sign-in rules could not be checked. Please try again shortly.", code: "TWO_FACTOR_CHECK_UNAVAILABLE" });
  }
  return res.status(403).json({ message: "Set up two-factor sign-in to continue.", code: "TWO_FACTOR_SETUP_REQUIRED" });
}
