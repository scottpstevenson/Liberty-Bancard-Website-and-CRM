import type { Express } from "express";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { parseId } from "./helpers";
import { storage } from "../storage";
import { z } from "zod";
import { randomBytes } from "crypto";
import { publicLeadRateLimit } from "../middleware/public-rate-limit";
import { serverError } from "../utils/server-error";

function generateReferralCode(): string {
  return randomBytes(4).toString("hex").toUpperCase();
}

export function registerLifecycleRoutes(app: Express) {

  // ── NPS Admin: stats endpoint MUST be registered BEFORE /:token to avoid token match ──
  app.get("/api/nps/stats", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const stats = await storage.getNpsStats();
      res.json(stats);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── NPS Survey (public — accessed via token) ────────────────────────────────
  app.get("/api/nps/:token", publicLeadRateLimit, async (req, res) => {
    try {
      const survey = await storage.getNpsResponseByToken(req.params.token as string);
      if (!survey) return res.status(404).json({ message: "Survey not found or expired" });
      if (survey.submittedAt) return res.json({ status: "already_submitted", dayTrigger: survey.dayTrigger });

      // 14-day expiry — measured from emailSentAt (or createdAt as fallback)
      const sentAt = survey.emailSentAt ?? survey.createdAt;
      const EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;
      if (sentAt && Date.now() - new Date(sentAt).getTime() > EXPIRY_MS) {
        return res.status(404).json({ message: "Survey link has expired" });
      }

      res.json({ status: "pending", dayTrigger: survey.dayTrigger, token: survey.token });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/nps/:token/submit", publicLeadRateLimit, async (req, res) => {
    try {
      const survey = await storage.getNpsResponseByToken(req.params.token as string);
      if (!survey) return res.status(404).json({ message: "Survey not found" });
      if (survey.submittedAt) return res.status(409).json({ message: "Survey already submitted" });

      // Enforce 14-day expiry on submission — same rule as GET
      const sentAt = survey.emailSentAt ?? survey.createdAt;
      const EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;
      if (sentAt && Date.now() - new Date(sentAt).getTime() > EXPIRY_MS) {
        return res.status(410).json({ message: "Survey link has expired" });
      }

      const { score, comment } = req.body;
      if (typeof score !== "number" || score < 0 || score > 10) {
        return res.status(400).json({ message: "Score must be 0–10" });
      }

      const updated = await storage.updateNpsResponse(survey.id, {
        score,
        comment: comment || null,
        submittedAt: new Date(),
      });

      // Detractor (0-6) → create health alert
      if (score <= 6 && !survey.healthAlertCreated && survey.contactId) {
        try {
          await storage.createHealthAlert({
            contactId: survey.contactId,
            dealId: survey.dealId || undefined,
            alertType: "volume_decline",
            severity: score <= 3 ? "critical" : "warning",
            title: `NPS Detractor: Day ${survey.dayTrigger} Score ${score}/10`,
            description: `Merchant submitted a Day-${survey.dayTrigger} NPS score of ${score}. Follow up required.${comment ? ` Comment: "${comment}"` : ""}`,
            metric: "nps_score",
            currentValue: String(score),
            threshold: "7",
            status: "active",
          });
          await storage.updateNpsResponse(survey.id, { healthAlertCreated: true });
        } catch (alertErr) {
          console.error("NPS health alert creation error:", alertErr);
        }
      }

      // Promoter (9-10) → queue review request
      if (score >= 9 && !survey.reviewRequestQueued) {
        try {
          await storage.createReviewRequest({
            contactId: survey.contactId || undefined,
            dealId: survey.dealId || undefined,
            channel: "email",
            status: "queued",
            npsResponseId: survey.id,
          });
          await storage.updateNpsResponse(survey.id, { reviewRequestQueued: true });
        } catch (reviewErr) {
          console.error("NPS review request queue error:", reviewErr);
        }
      }

      res.json({ status: "submitted", score, isPromoter: score >= 9, isDetractor: score <= 6 });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── NPS Admin Endpoints ─────────────────────────────────────────────────────
  app.get("/api/nps", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const responses = await storage.getNpsResponses();
      res.json(responses);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/nps", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const token = randomBytes(16).toString("hex");
      const { contactId, dealId, merchantProfileId, dayTrigger } = req.body;
      if (!dayTrigger || ![30, 90].includes(Number(dayTrigger))) {
        return res.status(400).json({ message: "dayTrigger must be 30 or 90" });
      }
      const survey = await storage.createNpsResponse({
        token,
        contactId: contactId || null,
        dealId: dealId || null,
        merchantProfileId: merchantProfileId || null,
        dayTrigger: Number(dayTrigger),
      });
      // Auto-send: if a contactId is present, enqueue the survey email immediately
      // (createAndSendNpsSurvey handles concurrency safety via send-lease).
      if (contactId) {
        const cid = Number(contactId);
        if (cid > 0) {
          import("../services/nps-email").then(({ createAndSendNpsSurvey }) => {
            createAndSendNpsSurvey({ contactId: cid, dealId: dealId ? Number(dealId) : undefined, dayTrigger: Number(dayTrigger) })
              .catch(e => console.error("[NPS] Auto-send error:", e));
          }).catch(e => console.error("[NPS] Auto-send import error:", e));
        }
      }
      res.status(201).json(survey);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── Review Collection ────────────────────────────────────────────────────────
  app.get("/api/review-requests", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const dealId = req.query.dealId ? (parseId(req.query.dealId as string) ?? undefined) : undefined;
      const requests = await storage.getReviewRequests(dealId);
      const contactIds = [...new Set(requests.flatMap(r => (r.contactId ? [r.contactId] : [])))];
      const people = new Map((contactIds.length ? await storage.getContactsByIds(contactIds) : []).map(c => [c.id, [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || null]));
      res.json(requests.map(r => ({ ...r, contactName: r.contactId ? people.get(r.contactId) ?? null : null })));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/review-requests/stats", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const all = await storage.getReviewRequests();
      const sent = all.filter(r => r.sentAt).length;
      const googleClicked = all.filter(r => (r as any).googleClickedAt).length;
      const trustpilotClicked = all.filter(r => (r as any).trustpilotClickedAt).length;
      res.json({ total: all.length, sent, googleClicked, trustpilotClicked });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/review-requests/:id/track-click", publicLeadRateLimit, async (req, res) => {
    try {
      const { platform } = req.body;
      const id = parseId(req.params.id);
      if (id === null) return res.status(404).json({ message: "Not found" });
      const updateData: Record<string, any> = {};
      if (platform === "google") updateData.googleClickedAt = new Date();
      if (platform === "trustpilot") updateData.trustpilotClickedAt = new Date();
      await storage.updateReviewRequest(id, updateData);
      res.json({ tracked: true });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // JSON carries dates as text; the columns need real dates.
  const reviewRequestChange = z.object({
    status: z.enum(["pending", "sent", "responded"]).optional(),
    sentAt: z.coerce.date().nullable().optional(), respondedAt: z.coerce.date().nullable().optional(),
    rating: z.number().int().min(1).max(5).nullable().optional(), reviewText: z.string().trim().max(5000).nullable().optional(),
    platform: z.string().max(60).nullable().optional(), reviewUrl: z.string().max(2000).nullable().optional(),
  }).refine(change => Object.keys(change).length > 0, { message: "Choose what to change." });
  app.patch("/api/review-requests/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const rrId = parseId(req.params.id);
      if (rrId === null) return res.status(404).json({ message: "Not found" });
      const updated = await storage.updateReviewRequest(rrId, reviewRequestChange.parse(req.body));
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  // ── Merchant Referrals ───────────────────────────────────────────────────────
  app.get("/api/merchant-referrals", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const profileId = req.query.profileId ? (parseId(req.query.profileId as string) ?? undefined) : undefined;
      const referrals = await storage.getMerchantReferrals(profileId);
      res.json(referrals);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/merchant-referrals", publicLeadRateLimit, async (req, res) => {
    try {
      const { referralCode, referredEmail, referredName, referredCompany } = req.body;
      if (!referralCode || !referredEmail) {
        return res.status(400).json({ message: "referralCode and referredEmail required" });
      }
      const [emailUser, emailDomain] = referredEmail.split("@");
      if (!emailDomain) return res.status(400).json({ message: "Invalid email" });

      const profiles = await storage.getMerchantProfiles();
      const referrer = profiles.find(p => p.referralCode === referralCode);
      if (!referrer) return res.status(404).json({ message: "Invalid referral code" });

      const referral = await storage.createMerchantReferral({
        referrerProfileId: referrer.id,
        referredEmail,
        referredName: referredName || null,
        referredCompany: referredCompany || null,
        referralCode,
        status: "pending",
        creditAmount: "50",
      });

      res.status(201).json(referral);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.patch("/api/merchant-referrals/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const refId = parseId(req.params.id);
      if (refId === null) return res.status(404).json({ message: "Not found" });
      const updated = await storage.updateMerchantReferral(refId, req.body);
      if (!updated) return res.status(404).json({ message: "Not found" });

      // If activating, credit the referrer
      if (req.body.status === "activated" && updated.referrerProfileId) {
        const profile = await storage.getMerchantProfile(updated.referrerProfileId);
        if (profile) {
          const currentCredits = parseFloat(profile.referralCredits || "0");
          const creditAmt = parseFloat(updated.creditAmount || "50");
          await storage.updateMerchantProfile(profile.id, {
            referralCredits: String(currentCredits + creditAmt),
            referralCount: (profile.referralCount || 0) + 1,
          });
          await storage.updateMerchantReferral(updated.id, { status: "credited", creditPaidAt: new Date() });
        }
      }

      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Generate/refresh referral code for a merchant profile
  app.post("/api/merchant-portal/referral-code", isAuthenticated, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const profile = await storage.getMerchantProfileByUser(userId);
      if (!profile) return res.status(404).json({ message: "No merchant profile found" });

      if (profile.referralCode) {
        return res.json({ referralCode: profile.referralCode });
      }

      let code = generateReferralCode();
      const profiles = await storage.getMerchantProfiles();
      while (profiles.some(p => p.referralCode === code)) {
        code = generateReferralCode();
      }

      const updated = await storage.updateMerchantProfile(profile.id, { referralCode: code });
      res.json({ referralCode: updated?.referralCode });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-portal/referrals", isAuthenticated, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const profile = await storage.getMerchantProfileByUser(userId);
      if (!profile) return res.status(404).json({ message: "No merchant profile found" });
      const referrals = await storage.getMerchantReferrals(profile.id);
      res.json({ profile: { referralCode: profile.referralCode, referralCredits: profile.referralCredits, referralCount: profile.referralCount }, referrals });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── Retention Campaign Configs ───────────────────────────────────────────────
  app.get("/api/retention-campaign-configs", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const configs = await storage.getRetentionCampaignConfigs();
      res.json(configs);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/retention-campaign-configs", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { alertType, campaignName, enabled, suggestedMessage, taskPriority, taskDueDays } = req.body;
      if (!alertType || !campaignName) {
        return res.status(400).json({ message: "alertType and campaignName required" });
      }
      const config = await storage.createRetentionCampaignConfig({
        alertType,
        campaignName,
        enabled: enabled !== false,
        suggestedMessage: suggestedMessage || null,
        taskPriority: taskPriority || "high",
        taskDueDays: taskDueDays || 1,
      });
      res.status(201).json(config);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.patch("/api/retention-campaign-configs/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const cfgId = parseId(req.params.id);
      if (cfgId === null) return res.status(404).json({ message: "Not found" });
      const updated = await storage.updateRetentionCampaignConfig(cfgId, req.body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.delete("/api/retention-campaign-configs/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const delCfgId = parseId(req.params.id);
      if (delCfgId === null) return res.status(404).json({ message: "Not found" });
      const deleted = await storage.deleteRetentionCampaignConfig(delCfgId);
      if (!deleted) return res.status(404).json({ message: "Not found" });
      res.json({ deleted: true });
    } catch (err: any) {
      serverError(res, err);
    }
  });
}
