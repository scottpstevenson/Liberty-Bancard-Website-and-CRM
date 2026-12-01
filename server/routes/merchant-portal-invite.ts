/**
 * Merchant Portal Invitation Routes
 *
 * Public (CSRF-exempt) endpoints:
 *   POST /api/auth/portal-invite/validate  — identity-free validity check
 *   POST /api/auth/portal-invite/activate  — set password + create session
 *
 * Dashboard endpoints (admin and manager):
 *   GET /api/deals/:id/portal-invitation
 *   POST /api/deals/:id/resend-portal-invite
 */

import type { Express, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { users } from "@shared/models/auth";
import { merchantProfiles } from "@shared/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import { requireRole } from "../replit_integrations/auth";
import { db } from "../db";
import { logOperationalDiagnostic, serverError } from "../utils/server-error";
import { parseId } from "./helpers";
import { sendMerchantPortalInvite } from "../services/merchant-portal-invite";
import { storage } from "../storage";
import { consumeAuthAction, isAuthActionValid } from "../services/auth-actions";
import { AccountCommandError } from "../services/account-lifecycle";
import { closeStaffMerchantPortalTest, issueStaffMerchantPortalTest, readStaffMerchantPortalTest } from "../services/staff-merchant-portal-test";

function authActionHeaders(res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
}

export function registerMerchantPortalInviteRoutes(app: Express) {
  const staffTestRoute = "/api/admin/merchant-portal-test";
  const handleStaffTest = (run: (actorId: string) => Promise<unknown>) => async (req: Request, res: Response) => {
    authActionHeaders(res);
    const actorId = (req.user as { id?: string } | undefined)?.id;
    if (!actorId) return res.status(401).json({ message: "Unauthorized" });
    try {
      return res.json(await run(actorId));
    } catch (err) {
      if (err instanceof AccountCommandError) return res.status(err.status).json({ message: err.message });
      return serverError(res, err);
    }
  };
  app.get(staffTestRoute, requireRole("admin"), handleStaffTest(readStaffMerchantPortalTest));
  app.post(staffTestRoute, requireRole("admin"), handleStaffTest(issueStaffMerchantPortalTest));
  app.post(`${staffTestRoute}/close`, requireRole("admin"), handleStaffTest(closeStaffMerchantPortalTest));

  // ── Validate invite token (called by the frontend before showing the form) ─
  app.post("/api/auth/portal-invite/validate", async (req, res) => {
    authActionHeaders(res);
    try {
      const valid = await isAuthActionValid(typeof req.body?.token === "string" ? req.body.token : "", "merchant_activation");
      return res.status(valid ? 200 : 400).json({ valid });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── Activate portal account (set password + auto-login) ───────────────────
  app.post("/api/auth/portal-invite/activate", async (req, res) => {
    authActionHeaders(res);
    try {
      const { token, password } = req.body;

      if (!token || typeof token !== "string") {
        return res.status(400).json({ message: "Token is required" });
      }
      if (!password || typeof password !== "string") {
        return res.status(400).json({ message: "Password is required" });
      }
      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const consumed = await consumeAuthAction({
        token, purpose: "merchant_activation",
        mutate: async (subject, tx) => {
          if (subject.type !== "user") return null;
          const [user] = await tx.select().from(users).where(eq(users.id, String(subject.id)));
          if (!user || user.role !== "merchant") return null;
          await tx.update(users).set({ passwordHash, emailVerified: new Date(), updatedAt: new Date() })
            .where(eq(users.id, user.id));
          await storage.createAuditLog({
            action: "merchant_portal_activated",
            entityType: "user",
            entityKey: user.id,
            actorType: "user",
            actorId: user.id,
            details: { role: user.role },
          }, tx);
          return user;
        },
      });
      if (!consumed.ok || !consumed.value) {
        return res.status(400).json({ message: "This link is invalid or expired." });
      }
      const user = consumed.value;

      // Auto-login: create a session for the user
      await new Promise<void>((resolve, reject) => {
        req.login(user as any, (err) => (err ? reject(err) : resolve()));
      });

      // Track session in user_sessions table
      try {
        const { authStorage } = await import("../replit_integrations/auth/storage");
        const ip =
          (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
          req.socket?.remoteAddress ||
          undefined;
        const userAgent = req.headers["user-agent"] || undefined;
        await authStorage.createUserSession({
          userId: user.id,
          sessionId: req.sessionID,
          ip,
          userAgent,
        });
      } catch (sessionErr: any) {
        // Non-fatal — session is still established via req.login
        logOperationalDiagnostic("merchant_portal_activation", sessionErr, "session_record_failed", { userId: user.id });
      }

      return res.json({
        message: "Portal account activated. You are now logged in.",
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
        },
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/deals/:id/portal-invitation", requireRole("admin", "manager"), async (req, res) => {
    authActionHeaders(res);
    try {
      const dealId = parseId(req.params.id);
      if (dealId === null || !await storage.getDeal(dealId)) return res.status(404).json({ message: "Deal not found" });

      const [initialInvite, renewedInvite, activatedProfiles] = await Promise.all([
        storage.getLastAuditLogByAction("merchant_portal_invite_sent", "deal", dealId),
        storage.getLastAuditLogByAction("merchant_portal_invite_resent", "deal", dealId),
        db.select({ id: merchantProfiles.id })
          .from(merchantProfiles)
          .innerJoin(users, eq(users.id, merchantProfiles.userId))
          .where(and(eq(merchantProfiles.dealId, dealId), eq(users.role, "merchant"), isNotNull(users.passwordHash)))
          .limit(1),
      ]);
      const latest = Math.max(initialInvite?.createdAt?.getTime() ?? 0, renewedInvite?.createdAt?.getTime() ?? 0);
      return res.json({
        lastSentAt: latest ? new Date(latest).toISOString() : null,
        activated: activatedProfiles.length > 0,
      });
    } catch (err) {
      return serverError(res, err);
    }
  });

  // ── Resend invite (admin/manager only) ───────────────────────────────────
  // Agents are intentionally excluded: this action consumes merchant activation authority.
  // and sends an activation link, so it must be restricted to staff who have
  // verified deal-ownership authority across all merchants.
  app.post("/api/deals/:id/resend-portal-invite", requireRole("admin", "manager"), async (req, res) => {
    try {
      const dealId = parseId(req.params.id);
      if (dealId === null) return res.status(404).json({ message: "Deal not found" });

      const deal = await storage.getDeal(dealId);
      if (!deal) return res.status(404).json({ message: "Deal not found" });

      const result = await sendMerchantPortalInvite(dealId, { resend: true });

      if (!result.sent) {
        const messages: Record<string, string> = {
          no_contact: "This deal has no linked contact.",
          no_email: "The linked contact has no email address.",
          email_collision_privileged_role: "This contact's email is already used by a staff account. Please use a different email for the merchant portal.",
          smtp_not_configured: "SMTP is not configured — invitation could not be sent.",
          smtp_error: "Email delivery failed. Please try again.",
          unknown_error: "An unexpected error occurred.",
        };
        const message = messages[result.reason ?? "unknown_error"] ?? "Could not send invitation.";
        return res.status(422).json({ message, reason: result.reason });
      }

      return res.json({
        message: "Portal invitation sent.",
        userId: result.userId,
        profileId: result.profileId,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });
}
