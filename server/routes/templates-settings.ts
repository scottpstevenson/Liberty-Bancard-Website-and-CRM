import type { Express } from "express";
import { savedView } from "@shared/liberty-saved-view";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { z } from "zod";
import { insertMessageTemplateSchema, insertSavedFilterSchema, insertSlaConfigSchema } from "@shared/schema";
import { getEmailSignatureHtml, getEmailSignaturePlainText, getStoredSignature, saveSignature } from "../services/email-signatures";
import { parse } from "csv-parse/sync";
import { serverError } from "../utils/server-error";
import {
  TemplateVersionError, discardDraft, getTemplateWorkspace, previewTemplate, previewTemplateFinal, publishDraft, saveDraft, setTemplateActive,
} from "../services/message-template-versions";

export function registerTemplatesSettingsRoutes(app: Express) {
  // === REVIEWED COPY CONVERGENCE (versioned wording repair; never enables, activates or sends) ===
  app.get("/api/message-copy/convergence", requireRole("admin"), async (_req, res) => {
    try {
      const { getCopyConvergenceStatus } = await import("../services/reviewed-copy-replacements");
      res.json({ last: await getCopyConvergenceStatus() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/message-copy/convergence", requireRole("admin"), async (_req, res) => {
    try {
      const { convergeReviewedCopy } = await import("../services/reviewed-copy-replacements");
      res.json(await convergeReviewedCopy());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === STORED SEQUENCE COPY ADOPTION (Stage 4C1; exact-substring, plan-hash bound, subject/body only) ===
  app.get("/api/message-copy/sequence-adoption", requireRole("admin"), async (_req, res) => {
    try {
      const { previewStoredSequenceCopyAdoption } = await import("../services/stored-sequence-copy-adoption");
      res.set("Cache-Control", "no-store");
      res.json(await previewStoredSequenceCopyAdoption());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/message-copy/sequence-adoption", requireRole("admin"), async (req, res) => {
    try {
      const { applyStoredSequenceCopyAdoption, SequenceCopyAdoptionError } = await import("../services/stored-sequence-copy-adoption");
      try {
        res.json(await applyStoredSequenceCopyAdoption(String(req.body?.planHash ?? ""), String((req.user as any)?.id ?? "admin")));
      } catch (err: any) {
        if (err instanceof SequenceCopyAdoptionError) return res.status(err.status).json({ code: err.code, message: err.message });
        throw err;
      }
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === REVIEW OWNER AND DUE TIME for partner applications and privacy requests (recorded policy only) ===
  app.get("/api/admin/inbound-review-policy", requireRole("admin"), async (_req, res) => {
    try {
      const { getReviewPolicy } = await import("../services/inbound-review-policy");
      res.json({ policy: await getReviewPolicy() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.put("/api/admin/inbound-review-policy", requireRole("admin"), async (req, res) => {
    try {
      const { setReviewPolicy } = await import("../services/inbound-review-policy");
      res.json({ policy: await setReviewPolicy(req.body?.policy ?? {}, String((req.user as any)?.id ?? "admin")) });
    } catch (err: any) {
      if (typeof err?.message === "string" && /^INVALID_REVIEW_/.test(err.message)) return res.status(400).json({ message: err.message });
      serverError(res, err);
    }
  });

  // === DEFAULT OWNER for new inbound requests (administrator-recorded; none recorded means no automatic owner) ===
  app.get("/api/admin/inbound-default-owner", requireRole("admin"), async (_req, res) => {
    try {
      const { getDefaultOwnerStatus } = await import("../services/inbound-default-owner");
      res.json(await getDefaultOwnerStatus());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.put("/api/admin/inbound-default-owner", requireRole("admin"), async (req, res) => {
    try {
      const { setDefaultOwner } = await import("../services/inbound-default-owner");
      const ownerUserId = req.body?.ownerUserId;
      if (ownerUserId !== null && typeof ownerUserId !== "string") return res.status(400).json({ message: "INVALID_DEFAULT_OWNER" });
      res.json(await setDefaultOwner(ownerUserId, String((req.user as any)?.id ?? "admin")));
    } catch (err: any) {
      if (err?.message === "INVALID_DEFAULT_OWNER") return res.status(400).json({ message: err.message });
      serverError(res, err);
    }
  });

  app.get("/api/admin/inbound-review-queue", requireRole("admin"), async (_req, res) => {
    try {
      const { getReviewQueueStatus } = await import("../services/inbound-review-policy");
      res.json({ classes: await getReviewQueueStatus() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/admin/inbound-review-queue/reconcile", requireRole("admin"), async (req, res) => {
    try {
      const { reconcileReviewAssignments } = await import("../services/inbound-review-policy");
      res.json(await reconcileReviewAssignments(String((req.user as any)?.id ?? "admin")));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === OPEN APPLICATION REVIEW OWNERSHIP (dry run first; completed reviews and other owners are never touched) ===
  app.post("/api/admin/application-review-ownership/repair", requireRole("admin"), async (req, res) => {
    try {
      const { repairApplicationReviewOwnership } = await import("../services/review-ownership");
      res.json(await repairApplicationReviewOwnership(String((req.user as any)?.id ?? "admin"), { dryRun: req.body?.dryRun !== false }));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === STAFF TEST RECORDS (labelled test submissions leave production lists and queues; history is kept) ===
  app.post("/api/admin/staff-test-records/reconcile", requireRole("admin"), async (req, res) => {
    try {
      const { reconcileStaffTestRecords } = await import("../services/staff-test-records");
      res.json(await reconcileStaffTestRecords(String((req.user as any)?.id ?? "admin"), { dryRun: req.body?.dryRun !== false }));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === GHL CALL CAPTURE (the website number 786-375-9726; read-only provider reads -> one follow-up task per call) ===
  app.get("/api/admin/ghl-calls/status", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { getGhlCallCaptureStatus } = await import("../services/ghl-call-followups");
      res.json(await getGhlCallCaptureStatus());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/admin/ghl-calls/poll", requireRole("admin"), async (req, res) => {
    try {
      const { pollGhlCalls, auditGhlCallPollRequest, getGhlCallCaptureStatus } = await import("../services/ghl-call-followups");
      const tally = await pollGhlCalls({ trigger: "admin" });
      await auditGhlCallPollRequest(String((req.user as any)?.id ?? "admin"), tally);
      res.json({ tally, status: await getGhlCallCaptureStatus() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === GOOGLE VOICE CALL CAPTURE (read-only mailbox notifications -> follow-up tasks) ===
  app.get("/api/admin/google-voice/status", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { getGoogleVoiceCaptureStatus } = await import("../services/google-voice-calls");
      res.json(await getGoogleVoiceCaptureStatus());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/admin/google-voice/poll", requireRole("admin"), async (req, res) => {
    try {
      const { pollGoogleVoiceNotifications, auditVoicePollRequest, getGoogleVoiceCaptureStatus } = await import("../services/google-voice-calls");
      const tally = await pollGoogleVoiceNotifications();
      await auditVoicePollRequest(String((req.user as any)?.id ?? "admin"), tally);
      res.json({ tally, status: await getGoogleVoiceCaptureStatus() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === BOOKING NOTIFICATION STATUS (read-only; GoHighLevel-native confirmations/reminders are reported as unverified here) ===
  app.get("/api/admin/booking-notifications/status", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { readBookingNotificationStatus } = await import("../services/booking-notification-status");
      res.json(await readBookingNotificationStatus());
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === MESSAGE TEMPLATES ===
  app.get("/api/message-templates", isAuthenticated, async (req, res) => {
    try {
      const category = req.query.category as string | undefined;
      const templates = category
        ? await storage.getMessageTemplatesByCategory(category)
        : await storage.getMessageTemplates();
      res.json(templates);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/message-templates/:id", isAuthenticated, async (req, res) => {
    try {
      const template = await storage.getMessageTemplate(Number(req.params.id));
      if (!template) return res.status(404).json({ message: "Not found" });
      res.json(template);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Creating a template never makes it live: it starts inactive and its wording follows the same
  // draft -> publish -> activate path as every other template.
  app.post("/api/message-templates", requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = insertMessageTemplateSchema.parse(req.body);
      const template = await storage.createMessageTemplate({ ...input, isActive: false });
      res.status(201).json(template);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  // Metadata only. Wording changes go through draft/publish and activation through the activation route.
  const templateMetadataSchema = z.object({
    name: z.string().min(1).optional(),
    category: z.string().min(1).optional(),
    channel: z.enum(["email", "sms"]).optional(),
    mergeFields: z.array(z.string()).nullable().optional(),
  }).strict();

  app.put("/api/message-templates/:id", requireRole("admin", "manager"), async (req, res) => {
    try {
      const body = templateMetadataSchema.safeParse(req.body);
      if (!body.success) {
        return res.status(400).json({ message: "Only name, category, channel and merge fields can be edited here. Use Save draft / Publish for wording and Activate for use." });
      }
      const updated = await storage.updateMessageTemplate(Number(req.params.id), body.data);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  const templateId = (req: any) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };
  const actor = (req: any) => String(req.user?.id ?? "");
  const versionError = (res: any, err: unknown) => {
    if (err instanceof TemplateVersionError) return res.status(err.status).json({ message: err.message, findings: err.findings, conflict: err.conflict });
    return serverError(res, err);
  };

  app.get("/api/message-templates/:id/workspace", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = templateId(req);
      if (!id) return res.status(400).json({ message: "Invalid template id" });
      res.json(await getTemplateWorkspace(id));
    } catch (err) { versionError(res, err); }
  });

  // Preview renders sample values only. It sends nothing and stores nothing.
  app.post("/api/message-templates/preview", requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = z.object({ subject: z.string().nullable().optional(), body: z.string().min(1), channel: z.enum(["email", "sms"]).optional() }).strict().parse(req.body);
      res.json(await previewTemplateFinal(input));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  // Live, read-only grouped overview (Current SFP / Sales library / Merchant lifecycle / History / Diagnostics).
  app.get("/api/content-workspace/overview", requireRole("admin", "manager"), async (req, res) => {
    try {
      const { getContentWorkspaceOverview } = await import("../services/content-workspace");
      res.setHeader("Cache-Control", "no-store");
      res.json(await getContentWorkspaceOverview(req.user as { role?: unknown; email?: unknown; id?: unknown }));
    } catch (err) { serverError(res, err); }
  });

  // Read-only catalog of the premium SFP draft packs and warm/service baseline. Proposals only: nothing is stored or published.
  app.get("/api/content-workspace/premium-drafts", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { premiumDraftCatalog } = await import("../services/cro03/sfp-premium-drafts");
      const { resolveSalesBooking } = await import("../services/message-cta-contract");
      res.json(premiumDraftCatalog({ salesBooking: resolveSalesBooking(process.env as any) }));
    } catch (err) { serverError(res, err); }
  });

  // Paired package publication (admin only). Read: the current version and every reason publication would be refused now.
  app.get("/api/content-workspace/packages/:packageKey", requireRole("admin"), async (req, res) => {
    try {
      const { getPackageEditState } = await import("../services/cro03/sfp-package-content-publish");
      const state = await getPackageEditState(String(req.params.packageKey));
      res.setHeader("Cache-Control", "no-store");
      if (!state) return res.status(404).json({ message: "No current package version for that key" });
      res.json(state);
    } catch (err) { serverError(res, err); }
  });

  // Publish operator-edited touches to the package's campaign and sequence together. Never activates, enrolls or sends.
  app.post("/api/content-workspace/packages/:packageKey/publish", requireRole("admin"), async (req, res) => {
    try {
      const input = z.object({
        expectedVersionId: z.string().min(1), expectedContentHash: z.string().min(1),
        touches: z.array(z.object({ subject: z.string(), body: z.string(), delayDays: z.number() }).strict()).min(1).max(10),
      }).strict().parse(req.body);
      const { publishPackageContent, PackagePublishError } = await import("../services/cro03/sfp-package-content-publish");
      try {
        const result = await publishPackageContent({ ...input, packageKey: String(req.params.packageKey), actorId: String((req.user as { id?: unknown }).id) });
        res.setHeader("Cache-Control", "no-store");
        res.json(result);
      } catch (err) {
        if (err instanceof PackagePublishError) return res.status(err.status).json({ code: err.code, message: err.message, detail: err.detail ?? null });
        throw err;
      }
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  // Transport-specific final preview for sequence/campaign email steps (simulation on sample data; sends nothing).
  app.post("/api/message-steps/final-preview", requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = z.object({
        subject: z.string().nullable(), body: z.string().min(1, "Message body is required"), transport: z.enum(["sfp_smtp", "gmail_non_cold"]),
        purpose: z.enum(["sales", "account_management"]).optional(),
      }).strict().parse(req.body);
      const { previewStepForTransport } = await import("../services/message-final-preview");
      res.json(await previewStepForTransport(input));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  // Asset-addressed final preview: the server resolves transport, signature and substitution from the sequence/campaign
  // itself (the caller supplies identity and optional unsaved text, never the transport). Simulation; sends nothing.
  app.post("/api/message-steps/asset-preview", requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = z.object({
        assetType: z.enum(["sequence", "campaign"]), assetId: z.number().int().positive(), stepId: z.number().int().positive(),
        draft: z.object({ subject: z.string().nullable(), body: z.string() }).strict().optional(),
      }).strict().parse(req.body);
      const { previewAssetStep } = await import("../services/message-final-preview");
      res.set("Cache-Control", "no-store");
      res.json(await previewAssetStep(input));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.put("/api/message-templates/:id/draft", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = templateId(req);
      if (!id) return res.status(400).json({ message: "Invalid template id" });
      const input = z.object({
        subject: z.string().nullable(), body: z.string().min(1, "Message body is required"), baseVersion: z.number().int().positive(),
        // Identity of the draft the editor last saw (null = none). Required: a save never silently replaces another draft.
        expectedDraftToken: z.string().min(1).nullable(),
      }).strict().parse(req.body);
      res.json(await saveDraft(id, input, actor(req)));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      versionError(res, err);
    }
  });

  app.delete("/api/message-templates/:id/draft", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = templateId(req);
      if (!id) return res.status(400).json({ message: "Invalid template id" });
      const input = z.object({ expectedDraftToken: z.string().min(1).nullable() }).strict().parse(req.body ?? {});
      res.json(await discardDraft(id, actor(req), input));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      versionError(res, err);
    }
  });

  // Publishing changes wording only. It never activates the template, enables a workflow or opens a send path.
  app.post("/api/message-templates/:id/publish", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = templateId(req);
      if (!id) return res.status(400).json({ message: "Invalid template id" });
      const input = z.object({ expectedVersion: z.number().int().positive(), expectedDraftToken: z.string().min(1) }).strict().parse(req.body);
      res.json(await publishDraft(id, input, actor(req)));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      versionError(res, err);
    }
  });

  // "Activate campaign actions": allows workflow and operator sends to use this template's published wording.
  app.post("/api/message-templates/:id/activation", requireRole("admin"), async (req, res) => {
    try {
      const id = templateId(req);
      if (!id) return res.status(400).json({ message: "Invalid template id" });
      const input = z.object({ active: z.boolean() }).strict().parse(req.body);
      res.json(await setTemplateActive(id, input.active, actor(req)));
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      versionError(res, err);
    }
  });


  // === SLA CONFIGS ===
  app.get("/api/sla-configs", isAuthenticated, async (req, res) => {
    try {
      const configs = await storage.getSlaConfigs();
      res.json(configs);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/sla-configs", isAuthenticated, async (req, res) => {
    try {
      const input = insertSlaConfigSchema.parse(req.body);
      const config = await storage.createSlaConfig(input);
      res.status(201).json(config);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.put("/api/sla-configs/:id", isAuthenticated, async (req, res) => {
    try {
      const updated = await storage.updateSlaConfig(Number(req.params.id), req.body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === EMAIL SIGNATURES ===
  app.get("/api/email-signatures/:type", isAuthenticated, async (req, res) => {
    try {
      const type = req.params.type as "sales" | "support" | "onboarding";
      const sig = await getStoredSignature(type);
      res.json({
        signature: sig,
        html: getEmailSignatureHtml(type, sig),
        plainText: getEmailSignaturePlainText(type, sig),
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.put("/api/email-signatures/:type", isAuthenticated, async (req, res) => {
    try {
      if (!['admin', 'manager'].includes((req.user as any)?.role)) return res.status(403).json({ message: "Admin/Manager only" });
      const type = req.params.type as "sales" | "support" | "onboarding";
      await saveSignature(type, req.body);
      const sig = await getStoredSignature(type);
      res.json({
        signature: sig,
        html: getEmailSignatureHtml(type as any, sig),
        plainText: getEmailSignaturePlainText(type as any, sig),
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/email-signatures", isAuthenticated, async (req, res) => {
    try {
      const types = ["sales", "support", "onboarding"];
      const signatures: Record<string, any> = {};
      for (const type of types) {
        const sig = await getStoredSignature(type);
        signatures[type] = {
          signature: sig,
          html: getEmailSignatureHtml(type as any, sig),
          plainText: getEmailSignaturePlainText(type as any, sig),
        };
      }
      res.json(signatures);
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === SAVED FILTERS ===
  app.get("/api/saved-filters", isDashboardUser, async (req, res) => {
    try {
      const userId = (req.user as any)?.id;
      const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
      const filters = await storage.getSavedFilters(userId, entityType);
      res.json(filters);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/saved-filters", isDashboardUser, async (req, res) => {
    try {
      const userId = (req.user as any)?.id;
      const view=savedView.parse(req.body);
      const name=z.string().trim().min(1).max(90).parse(req.body.name);
      const input = insertSavedFilterSchema.parse({ ...view,name,userId });
      const filter = await storage.createSavedFilter(input);
      res.status(201).json(filter);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.delete("/api/saved-filters/:id", isDashboardUser, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const userId = (req.user as any)?.id;
      if (!userId || !Number.isSafeInteger(id) || id < 1 || !await storage.deleteSavedFilter(id, userId))
        return res.status(404).json({ message: "Filter not found" });
      res.json({ success: true });
    } catch (err: any) {
      serverError(res, err);
    }
  });

}
