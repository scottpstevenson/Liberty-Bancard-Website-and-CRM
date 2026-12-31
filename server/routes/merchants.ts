import { capture } from "../services/intake-evidence";
import { pool as evidencePool } from "../db";
import type { Express, RequestHandler } from "express";
import { listMerchantApplicationsPage, countPendingMerchantApplications } from "../services/merchant-application-read-model";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { z } from "zod";
import { DateValidationError } from "../utils/date-coerce";
import { and, eq, or } from "drizzle-orm";
import { insertEquipmentOrderSchema, insertMerchantProfileSchema, insertOnboardingStepSchema, deals, merchantApplications, merchantProfiles, users } from "@shared/schema";
import { db } from "../db";
import crypto from "crypto";
import { getDocumentStatus } from "../services/ghl";
import { computeOrderEconomics } from "../services/terminal-economics";
import { enrollInGhlWorkflow } from "../services/ghl-workflows";
import { sendMerchantPortalWelcomeEmail } from "../services/merchant-welcome";
import { parse } from "csv-parse/sync";
import path from "path";
import { applicationDraftRateLimit, publicLeadRateLimit, webhookRateLimit } from "../middleware/public-rate-limit";
import { serverError, safeMessage } from "../utils/server-error";
import { LifecycleService } from "../services/lifecycle-service";

import * as merchantAppService from "../services/merchant-application-service";
import {
  NotFoundError,
  ConflictError,
  ValidationError,
  ServiceUnavailableError,
  ForbiddenError,
} from "../services/merchant-application-service";
import { ProtectedDataValidationError } from "../services/merchant-protected-data";
import { startMerchantApplicationOutboxWorker, triggerOutboxTick } from "../services/merchant-application-outbox-worker";
import { addApplicationDocument, applicationDocumentUrl, attachApplicationDocuments, authorizeApplicationDocuments, createApplicationDocumentLink, listApplicationDocuments } from "../services/merchant-application-documents";
import { evidenceFileType, merchantFile } from "./documents";
import { authorizeContactAccess, authorizeDealAccess } from "../services/crm-object-access";
import { statusesForFilter } from "@shared/merchant-application-status";
import { isLocalOutboxWorkerSelected } from "../services/background-profile";

/** What an applicant can do about a value that was refused. Never repeats the value. */
const PROTECTED_FIELD_HELP: Record<string, string> = {
  ein: "Check the EIN. It needs 9 digits.",
  ssn: "Check the owner's Social Security number. It is not a valid number.",
  dob: "Check the owner's date of birth.",
  routing: "Check the routing number. It is not a valid bank routing number.",
  account: "Check the account number. It needs 4 to 17 digits.",
};

/**
 * Map service/domain errors to HTTP responses. Generic 404 for capability
 * failures (NotFoundError) to avoid existence leaks.
 */
function respondServiceError(res: any, err: unknown): void {
  if (err instanceof z.ZodError) {
    return void res.status(400).json({ message: "Invalid request", field: err.issues[0]?.path?.join(".") });
  }
  if (err instanceof ProtectedDataValidationError) {
    return void res.status(400).json({ message: PROTECTED_FIELD_HELP[err.field] ?? "Check the owner and bank details.", field: err.field });
  }
  if (err instanceof ValidationError) {
    return void res.status(400).json({ message: err.message, field: err.field });
  }
  if (err instanceof NotFoundError) {
    return void res.status(404).json({ message: "Not found" });
  }
  if (err instanceof ForbiddenError) {
    return void res.status(403).json({ message: "Forbidden" });
  }
  if (err instanceof ConflictError) {
    return void res.status(409).json({ message: err.message, code: (err as any).code });
  }
  if (err instanceof ServiceUnavailableError) {
    return void res.status(503).json({ message: "Service temporarily unavailable" });
  }
  serverError(res, err);
}

const EMAIL_COOLDOWN_MS = 5 * 60 * 1000;

function createEmailCooldown(cooldownMs: number) {
  const cooldowns = new Map<number, Date>();

  function checkCooldown(key: number): { inCooldown: boolean; retryAfter: number; lastSentAt: Date | null } {
    const lastSentAt = cooldowns.get(key) ?? null;
    if (!lastSentAt) return { inCooldown: false, retryAfter: 0, lastSentAt: null };
    const elapsed = Date.now() - lastSentAt.getTime();
    if (elapsed < cooldownMs) {
      const retryAfter = Math.ceil((cooldownMs - elapsed) / 1000);
      return { inCooldown: true, retryAfter, lastSentAt };
    }
    return { inCooldown: false, retryAfter: 0, lastSentAt };
  }

  function recordSend(key: number): Date {
    const sentAt = new Date();
    cooldowns.set(key, sentAt);
    return sentAt;
  }

  async function hydrateFromAuditLog(key: number, action: string, entityType: string): Promise<void> {
    if (cooldowns.has(key)) return;
    try {
      const lastLog = await storage.getLastAuditLogByAction(action, entityType, key);
      if (lastLog?.createdAt) {
        cooldowns.set(key, new Date(lastLog.createdAt));
      }
    } catch {}
  }

  return { checkCooldown, recordSend, hydrateFromAuditLog };
}

const welcomeEmailCooldown = createEmailCooldown(EMAIL_COOLDOWN_MS);

const isAdminOrManager: RequestHandler = (req, res, next) => {
  const role = (req.user as any)?.role;
  if (req.isAuthenticated() && (role === "admin" || role === "manager")) {
    return next();
  }
  return res.status(403).json({ message: "Admin or manager access required" });
};

function canAccessApplication(req: any, application: { userId?: string | null }): boolean {
  const user = req.user as any;
  if (!user) return false;
  const role = user.role;
  if (role === "admin" || role === "manager") return true;
  if (application.userId && user.id && application.userId === user.id) return true;
  return false;
}

export function registerMerchantsRoutes(app: Express) {
  // CRO-02 observation moved to the CRO02_OBSERVATION BullMQ job — not on HTTP requests.
  // Start the durable outbox worker only when background workers are enabled.
  // Off mode = HTTP/API only, no background processing.
  if (isLocalOutboxWorkerSelected()) {
    startMerchantApplicationOutboxWorker();
  } else {
    console.log("[BackgroundProfile] not selected — MerchantApplicationOutboxWorker not started");
  }

  // === DRAFT PERSISTENCE (server-side, public endpoints) ===

  // Create a server-side draft — returns {id, draftToken}
  app.post("/api/merchant-applications/draft", publicLeadRateLimit, async (req, res) => {
    if (req.query.probe === "1") return res.json({ probe: true, endpoint: "/api/merchant-applications/draft" });
    try {
      const result = await merchantAppService.createDraft(req.body);
      res.json(result);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // EIN duplicate check (public, rate-limited, fingerprint-only, fail-closed 503)
  app.post("/api/merchant-applications/check-duplicate", publicLeadRateLimit, async (req, res) => {
    try {
      const { ein } = req.body ?? {};
      if (!ein || typeof ein !== "string") {
        return res.json({ exists: false });
      }
      // R01-4: a draft's own saved submission must never be reported as a duplicate of itself.
      const draftToken = (req.headers["x-draft-token"] as string) || "";
      const draftId = Number(req.body?.draftId);
      const exists = await merchantAppService.checkDuplicateEinForDraft(
        ein, Number.isInteger(draftId) && draftId > 0 ? draftId : null, draftToken);
      res.json({ exists });
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // Autosave non-sensitive draft fields — header-only x-draft-token, strict DTO.
  app.patch("/api/merchant-applications/:id/autosave", applicationDraftRateLimit, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const draftToken = (req.headers["x-draft-token"] as string) || "";
      if (!draftToken) return res.status(404).json({ message: "Not found" });
      await merchantAppService.autosaveDraft(appId, draftToken, req.body);
      res.json({ ok: true });
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // Read draft non-sensitive fields — public, header-only x-draft-token.
  app.get("/api/merchant-applications/:id/autosave", applicationDraftRateLimit, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const draftToken = (req.headers["x-draft-token"] as string) || "";
      if (!draftToken) return res.status(404).json({ message: "Not found" });
      const safe = await merchantAppService.getDraftForToken(appId, draftToken);
      res.json(safe);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // R01-4: read-only "Check saved submission" — never dispatches a submit.
  app.get("/api/merchant-applications/:id/finalize-receipt", publicLeadRateLimit, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const draftToken = (req.headers["x-draft-token"] as string) || "";
      const idempotencyKey = (req.headers["idempotency-key"] as string) || "";
      if (!draftToken || !idempotencyKey || !Number.isInteger(appId)) return res.status(404).json({ message: "Not found" });
      const receipt = await merchantAppService.getSavedSubmissionReceipt(appId, draftToken, idempotencyKey);
      res.json(receipt.saved ? { ...receipt, documentLink: createApplicationDocumentLink(appId) } : receipt);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // Finalize: full submission — header-only draft token, Idempotency-Key required.
  app.patch("/api/merchant-applications/:id/finalize", publicLeadRateLimit, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const draftToken = (req.headers["x-draft-token"] as string) || "";
      if (!draftToken) return res.status(404).json({ message: "Not found" });
      const idempotencyKey = (req.headers["idempotency-key"] as string) || "";
      if (!idempotencyKey) {
        return res.status(400).json({ message: "Idempotency-Key header required" });
      }

      // Resolve dealId from shareToken (non-sensitive) before delegating.
      const { _shareToken } = req.body ?? {};
      let resolvedDealId: number | undefined;
      if (_shareToken && typeof _shareToken === "string") {
        const [matchedDeal] = await db.select({ id: deals.id }).from(deals).where(eq(deals.shareToken, _shareToken)).limit(1);
        if (!matchedDeal) return res.status(400).json({ message: "This share link is no longer valid. Nothing was submitted." });
        resolvedDealId = matchedDeal.id;
      }

      const result = await merchantAppService.finalizeApplication({
        appId,
        draftToken,
        idempotencyKey,
        body: req.body,
        resolvedDealId,
        requestEvidence: { ipAddress: req.ip ?? null, userAgent: String(req.headers?.["user-agent"] ?? "") || null },
      });
      // Schedule an immediate outbox tick so contact_link and consent_record rows
      // are processed promptly (otherwise the poller waits up to 15 s).
      if (!result.replayed) await capture(evidencePool, req, "merchant:" + appId);
      triggerOutboxTick();
      // Return safe ack with a fresh e-sign capability plaintext (once).
      res.json({ ...result.ack, documentLink: createApplicationDocumentLink(appId), replayed: result.replayed === true, ...(result.esignCapability ? { esignCapability: result.esignCapability } : {}) });
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // === APPLICATION DOCUMENTS ===
  // Proof is a header, checked before any file bytes are read: the browser's own draft token, or a signed upload link.
  const applicationFileAccess: RequestHandler = async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.locals.application = await authorizeApplicationDocuments(Number(req.params.id), {
        draftToken: String(req.headers["x-draft-token"] ?? ""), link: String(req.headers["x-document-link"] ?? ""),
      });
      next();
    } catch (err) { respondServiceError(res, err); }
  };
  app.get("/api/merchant-applications/:id/documents", applicationDraftRateLimit, applicationFileAccess, async (_req, res) => {
    try {
      const { id, legalBusinessName, dba } = res.locals.application;
      res.json({ businessName: legalBusinessName || dba || null, documents: await listApplicationDocuments(id) });
    } catch (err) { respondServiceError(res, err); }
  });
  app.post("/api/merchant-applications/:id/documents", applicationDraftRateLimit, applicationFileAccess, merchantFile("PDF, JPG or PNG"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "Choose a file first." });
      const mimeType = evidenceFileType(req.file.buffer);
      if (!mimeType) return res.status(400).json({ message: "This kind of file cannot be used. Choose a PDF, JPG or PNG." });
      res.status(201).json({ documents: await addApplicationDocument(res.locals.application, { bytes: req.file.buffer, mimeType, fileName: req.file.originalname }, req.body?.category) });
    } catch (err) { respondServiceError(res, err); }
  });
  /** Staff copy this link and send it themselves. Creating it sends nothing. */
  app.post("/api/merchant-applications/:id/document-link", isAdminOrManager, async (req, res) => {
    try {
      const application = await storage.getMerchantApplication(Number(req.params.id));
      if (!application || ["declined", "withdrawn"].includes(String(application.status))) return res.status(404).json({ message: "This application is closed or was not found." });
      await storage.createAuditLog({ userId: (req.user as any)?.id ?? null, action: "merchant_application_document_link_created", entityType: "merchant_application", entityId: application.id, actorType: "user", details: {} });
      res.json({ url: applicationDocumentUrl(application.id) });
    } catch (err) { respondServiceError(res, err); }
  });

  // === PREFILL TOKENS (dashboard → share application form link) ===

  app.post("/api/merchant-applications/prefill-token", isDashboardUser, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, any>;
      const contactIdRaw = body.contactId, dealIdRaw = body.dealId;
      const contactId = contactIdRaw != null && contactIdRaw !== "" ? Number(contactIdRaw) : null;
      const dealId = dealIdRaw != null && dealIdRaw !== "" ? Number(dealIdRaw) : null;
      if ((contactId != null && !Number.isInteger(contactId)) || (dealId != null && !Number.isInteger(dealId))) {
        return res.status(400).json({ message: "Invalid contact or deal id" });
      }

      // Per-object authorization for every supplied ID (own/assigned scope for agents).
      let contact: Awaited<ReturnType<typeof storage.getContact>> | null = null;
      if (contactId != null) {
        const c = await authorizeContactAccess(req, res, contactId);
        if (!c) return;
        contact = c;
      }
      if (dealId != null) {
        const d = await authorizeDealAccess(req, res, dealId);
        if (!d) return;
        // A lone dealId is bound to the deal's own contact; a supplied contact must match.
        if (contactId != null && d.contactId !== contactId) {
          return res.status(400).json({ message: "Deal is not linked to this contact — cannot generate prefill token" });
        }
        if (contactId == null && d.contactId != null) {
          const c = await authorizeContactAccess(req, res, d.contactId);
          if (!c) return;
          contact = c;
        }
      }

      const fields: Record<string, unknown> = {
        ...body,
        legalBusinessName: body.legalBusinessName || contact?.companyName || undefined,
        businessPhone: body.businessPhone || contact?.phone || undefined,
        businessEmail: body.businessEmail || contact?.email || undefined,
        website: body.website || contact?.website || undefined,
        ownerFirstName: body.ownerFirstName || contact?.firstName || undefined,
        ownerLastName: body.ownerLastName || contact?.lastName || undefined,
        ownerEmail: body.ownerEmail || contact?.email || undefined,
        ownerPhone: body.ownerPhone || contact?.phone || undefined,
      };
      const created = await merchantAppService.createPrefillDraft({
        fields,
        contactId: contact?.id ?? contactId,
        dealId,
        actorId: (req.user as any)?.id ?? null,
      });
      const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
      res.json({ token: created.token, url: `${baseUrl}/merchant-application?prefillToken=${created.token}` });
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  app.get("/api/merchant-applications/prefill-token/:token", publicLeadRateLimit, async (req, res) => {
    try {
      const data = await merchantAppService.readPrefillDraft(String(req.params.token ?? ""));
      // Strict whitelist — never expose contact/deal IDs, EIN, SSN, DOB, or bank data.
      res.json({ ...data.fields, draftId: data.draftId, draftToken: data.draftToken });
    } catch (err: any) {
      if (err instanceof NotFoundError) return res.status(404).json({ message: "Token not found or expired" });
      respondServiceError(res, err);
    }
  });

  // === MERCHANT APPLICATIONS ===
  // POST is an operator-only endpoint (admin/manager) for creating applications
  // on behalf of a contact. Public applicants use /draft + /finalize instead.
  app.post("/api/merchant-applications", isAdminOrManager, async (req, res) => {
    try {
      // Resolve dealId from shareToken (non-sensitive) before delegating.
      const { _shareToken } = req.body ?? {};
      let resolvedDealId: number | undefined;
      if (_shareToken && typeof _shareToken === "string") {
        const [matchedDeal] = await db.select({ id: deals.id }).from(deals).where(eq(deals.shareToken, _shareToken));
        if (matchedDeal) resolvedDealId = matchedDeal.id;
      }

      // Canonical strict create: non-sensitive shell + encrypted protected update
      // in one transaction; all side effects go through the durable outbox.
      const { dto } = await merchantAppService.operatorCreate({
        body: req.body,
        userId: (req.user as any)?.id ?? null,
        resolvedDealId,
      });
      res.status(201).json(dto);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  app.get("/api/merchant-applications", isAdminOrManager, async (req, res) => {
    try {
      const { status, search, limit = "50", offset = "0", recordScope } = req.query as Record<string, string>;
      if (recordScope !== undefined && recordScope !== "production" && recordScope !== "all") {
        return res.status(400).json({ message: "recordScope must be production or all", code: "INVALID_RECORD_SCOPE" });
      }
      const page = await listMerchantApplicationsPage({
        statuses: status && status !== "all" ? statusesForFilter(status) : undefined,
        search: typeof search === "string" ? search : undefined,
        limit: Number.parseInt(String(limit), 10),
        offset: Number.parseInt(String(offset), 10),
        recordScope: recordScope === "all" ? "all" : "production",
      });
      res.json({
        applications: page.rows.map((a) => ({ ...merchantAppService.toOperatorDto(a as any), contactRecordClass: (a as any).contactRecordClass ?? null })),
        total: page.total, limit: page.limit, offset: page.offset,
        recordScope: page.recordScope, hiddenByRecordClass: page.hiddenByRecordClass,
        hasMore: page.offset + page.rows.length < page.total,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-applications/pending-count", isAdminOrManager, async (_req, res) => {
    try {
      const count = await countPendingMerchantApplications();
      res.json({ count });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-applications/user/:userId", isAuthenticated, async (req, res) => {
    try {
      const currentUser = req.user as any;
      const targetUserId = req.params.userId as string;
      // Only allow users to fetch their own application, unless they are admin/manager
      const isPrivileged = currentUser?.role === "admin" || currentUser?.role === "manager";
      if (!isPrivileged && currentUser?.id !== targetUserId) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const application = await storage.getMerchantApplicationByUser(targetUserId);
      if (!application) return res.status(404).json({ message: "Not found" });
      const isPrivilegedRole = currentUser?.role === "admin" || currentUser?.role === "manager";
      res.json(isPrivilegedRole ? merchantAppService.toOperatorDto(application as any) : merchantAppService.toUserDto(application as any));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-applications/:id", isAuthenticated, async (req, res) => {
    try {
      const application = await storage.getMerchantApplication(Number(req.params.id));
      if (!application) return res.status(404).json({ message: "Not found" });
      if (!canAccessApplication(req, application)) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const role = (req.user as any)?.role;
      res.json(role === "admin" || role === "manager"
        ? merchantAppService.toOperatorDto(application as any)
        : merchantAppService.toUserDto(application as any));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.patch("/api/merchant-applications/:id", isAdminOrManager, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      // Canonical operator update: strict allowlist DTO, expected-state/version
      // transition, redacted audit, and status side effects via durable outbox.
      const dto = await merchantAppService.operatorUpdate({
        appId,
        body: req.body,
        user: (req.user as any) || {},
      });
      // Files added before the application had a contact move to it now.
      if (req.body?.contactId) await attachApplicationDocuments(appId);
      res.json(dto);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // Authenticated e-sign send — owner/admin/manager only. Atomic queue via
  // outbox; the provider send happens worker-side. Returns generic status.
  app.post("/api/merchant-applications/:id/send-esign", isAuthenticated, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const application = await storage.getMerchantApplication(appId);
      if (!application) return res.status(404).json({ message: "Application not found" });
      if (!canAccessApplication(req, application)) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const result = await merchantAppService.requestEsignSend({
        appId,
        actor: "authenticated",
        userId: (req.user as any)?.id ?? null,
      });
      res.json(result);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // Public e-sign request — requires x-esign-capability header + applicationId.
  // NO email authorization. Constant-time verify; generic response.
  app.post("/api/merchant-applications/request-esign", publicLeadRateLimit, async (req, res) => {
    try {
      const { applicationId } = req.body ?? {};
      const capability = (req.headers["x-esign-capability"] as string) || "";
      if (!applicationId || !capability) {
        return res.status(404).json({ message: "Not found" });
      }
      const appId = Number(applicationId);
      const [row] = await db
        .select({
          id: merchantApplications.id,
          esignCapabilityHash: merchantApplications.esignCapabilityHash,
          esignCapabilityExpiresAt: merchantApplications.esignCapabilityExpiresAt,
          esignCapabilityRevokedAt: merchantApplications.esignCapabilityRevokedAt,
        })
        .from(merchantApplications)
        .where(eq(merchantApplications.id, appId))
        .limit(1);
      if (!row || !merchantAppService.verifyEsignCapability(capability, row as any)) {
        // Generic 404 — no existence leak.
        return res.status(404).json({ message: "Not found" });
      }
      const result = await merchantAppService.requestEsignSend({ appId, actor: "public" });
      res.json(result);
    } catch (err: any) {
      respondServiceError(res, err);
    }
  });

  // PURE READ of the locally stored e-sign state. It never calls the provider and never writes.
  // `sendState` distinguishes queued/sending/sent/failed; `status` is the signing state; neither is inferred.
  app.get("/api/merchant-applications/:id/esign-status", isAuthenticated, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const application = await storage.getMerchantApplication(appId);
      if (!application) return res.status(404).json({ message: "Application not found" });
      if (!canAccessApplication(req, application)) {
        return res.status(403).json({ message: "Forbidden" });
      }
      res.json({
        status: application.esignStatus || "pending",
        sendState: (application as any).esignSendState ?? "idle",
        esignedAt: application.esignedAt ?? null,
        providerDocumentRecorded: !!application.esignDocumentId,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Governed provider refresh (explicit operator command, separate from the read above). It asks the provider for
  // the document state and applies a "signed" observation through the canonical conditional updater. An
  // unreachable provider is reported as unavailable (502); it is never reported as "not signed".
  app.post("/api/merchant-applications/:id/esign-status/refresh", isAuthenticated, async (req, res) => {
    try {
      const appId = Number(req.params.id);
      const application = await storage.getMerchantApplication(appId);
      if (!application) return res.status(404).json({ message: "Application not found" });
      if (!canAccessApplication(req, application)) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (!application.esignDocumentId) {
        return res.json({ refreshed: false, reason: "no_provider_document", status: application.esignStatus || "pending" });
      }
      const docStatus = await getDocumentStatus(application.esignDocumentId);
      if (docStatus.status === "error" || docStatus.status === "unknown") {
        return res.status(502).json({ refreshed: false, reason: "provider_unavailable", status: application.esignStatus || "pending" });
      }
      if (docStatus.status === "completed" || docStatus.status === "signed") {
        await merchantAppService.applyEsignDocumentState({
          applicationId: appId,
          esignStatus: "signed",
          esignedAt: docStatus.signedAt ? new Date(docStatus.signedAt) : new Date(),
        });
        return res.json({ refreshed: true, status: "signed" });
      }
      res.json({ refreshed: true, status: application.esignStatus || "pending", providerStatus: docStatus.status });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GHL document webhook — signature validated constant-time; indexed lookup;
  // returns non-2xx on internal failure; replay-safe canonical local update.
  app.post("/api/webhooks/ghl-document", webhookRateLimit, async (req, res) => {
    try {
      const webhookSecret = process.env.GHL_WEBHOOK_SECRET;
      if (!webhookSecret && process.env.NODE_ENV === "production") {
        console.error("[GHL Document Webhook] GHL_WEBHOOK_SECRET not configured — rejecting webhook in production");
        return res.status(503).json({ received: false, error: "Webhook signing not configured" });
      }
      if (webhookSecret) {
        const signature = (req.headers["x-ghl-signature"] || req.headers["x-webhook-signature"]) as string | undefined;
        const provided = Buffer.from(String(signature ?? ""), "utf8");
        const expected = Buffer.from(webhookSecret, "utf8");
        const valid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
        if (!valid) {
          console.warn("[GHL Document Webhook] Invalid signature, rejecting");
          return res.status(401).json({ received: false });
        }
      }

      const { documentId, status } = req.body ?? {};

      if (documentId && (status === "completed" || status === "signed")) {
        // Indexed lookup by esignDocumentId — no full table scan.
        const [app] = await db
          .select({ id: merchantApplications.id })
          .from(merchantApplications)
          .where(eq(merchantApplications.esignDocumentId, documentId))
          .limit(1);
        if (app) {
          await merchantAppService.applyEsignDocumentState({
            documentId,
            esignStatus: "signed",
            esignedAt: new Date(),
          });
        }
      }

      res.json({ received: true });
    } catch (err: any) {
      // Non-2xx on internal failure so the provider retries (replay-safe).
      console.error("[GHL Document Webhook] Error:", err?.message);
      res.status(500).json({ received: false });
    }
  });


  // === MERCHANT PROFILES ===
  app.get("/api/merchant-profile", isAuthenticated, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const profile = await storage.getMerchantProfileByUser(userId);
      if (!profile) return res.status(404).json({ message: "Not found" });
      // Enrich response with business name from associated contact
      let businessName: string | null = null;
      if (profile.contactId) {
        try {
          const contact = await storage.getContact(profile.contactId);
          businessName = contact?.companyName || null;
        } catch {}
      }
      res.json({ ...profile, businessName });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/merchant-profiles", requireRole('admin', 'manager'), async (req, res) => {
    try {
      const input = insertMerchantProfileSchema.parse(req.body);
      const [login] = await db.select({ role: users.role }).from(users).where(eq(users.id, input.userId));
      if (login?.role !== "merchant") return res.status(400).json({ message: "Choose a merchant login.", field: "userId" });
      const [linked] = await db.select({ id: merchantProfiles.id }).from(merchantProfiles)
        .where(or(eq(merchantProfiles.userId, input.userId), input.contactId ? eq(merchantProfiles.contactId, input.contactId) : undefined)).limit(1);
      if (linked) return res.status(409).json({ message: "This login or merchant already has an account profile." });
      const profile = await storage.createMerchantProfile(input);
      res.status(201).json(profile);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join('.') });
      res.status(400).json({ message: err.message });
    }
  });

  app.patch("/api/merchant-profiles/:id", isAuthenticated, async (req, res) => {
    try {
      const user = (req as any).user;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }
      const id = Number(req.params.id);
      const existing = await storage.getMerchantProfile(id);
      if (!existing) return res.status(404).json({ message: "Not found" });

      const allowed = ["merchantMid", "accountStatus", "programType", "currentMonthlyVolume"] as const;
      const updates: Record<string, unknown> = {};
      for (const k of allowed) {
        if (req.body[k] !== undefined) {
          updates[k] = req.body[k] === "" ? null : req.body[k];
        }
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No editable fields supplied" });
      }
      const updated = await storage.updateMerchantProfile(id, updates as any);
      if (!updated) return res.status(404).json({ message: "Not found" });

      const wasActivated =
        existing.accountStatus !== "active" && updated.accountStatus === "active";

      if (wasActivated) {
        welcomeEmailCooldown.hydrateFromAuditLog(id, "merchant_portal_welcome_sent", "merchant_profile").then(() => {
          const { inCooldown } = welcomeEmailCooldown.checkCooldown(id);
          if (inCooldown) {
            console.warn(`[Merchant Profile] Skipping portal welcome email for profile #${id} — cooldown active`);
            return;
          }
          welcomeEmailCooldown.recordSend(id);
          sendMerchantPortalWelcomeEmail(updated).catch(err =>
            console.error("[Merchant Profile] Portal welcome email error:", err)
          );
        }).catch(err => console.error("[Merchant Profile] Cooldown hydration error:", err));

        // ── Lifecycle side-effect: merchant profile activated → ACTIVE_PROCESSING
        if (updated.contactId) {
          LifecycleService.transition(updated.contactId, "ACTIVE_PROCESSING", {
            trigger: "merchant_profile_activated",
            source: "merchants-route",
            metadata: { profileId: id },
          }).catch((err: Error) =>
            console.warn(`[Lifecycle] Side-effect transition failed for contact #${updated.contactId}:`, err.message),
          );
        }
      }

      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/merchant-profiles/:id/welcome-email-status", isAdminOrManager, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const profile = await storage.getMerchantProfile(id);
      if (!profile) return res.status(404).json({ message: "Merchant profile not found" });

      await welcomeEmailCooldown.hydrateFromAuditLog(id, "merchant_portal_welcome_sent", "merchant_profile");
      const { retryAfter: cooldownRemaining, lastSentAt } = welcomeEmailCooldown.checkCooldown(id);

      res.json({
        lastSentAt: lastSentAt?.toISOString() ?? null,
        cooldownRemaining,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/merchant-profiles/:id/send-welcome", isAdminOrManager, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const profile = await storage.getMerchantProfile(id);
      if (!profile) return res.status(404).json({ message: "Merchant profile not found" });

      if (profile.accountStatus !== "active") {
        return res.status(400).json({ message: "Welcome email can only be sent to active merchant accounts" });
      }

      await welcomeEmailCooldown.hydrateFromAuditLog(id, "merchant_portal_welcome_sent", "merchant_profile");
      const { inCooldown, retryAfter, lastSentAt } = welcomeEmailCooldown.checkCooldown(id);

      if (inCooldown) {
        return res.status(429).json({
          message: `Please wait ${Math.ceil(retryAfter / 60)} minute(s) before resending the welcome email.`,
          retryAfter,
          lastSentAt: lastSentAt!.toISOString(),
        });
      }

      await sendMerchantPortalWelcomeEmail(profile);
      const sentAt = welcomeEmailCooldown.recordSend(id);

      // #220 — record actor who triggered the resend so history shows who sent it
      const actor = (req as any).user;
      await storage.createAuditLog({
        action: "merchant_portal_welcome_sent",
        entityType: "merchant_profile",
        entityId: id,
        actorType: actor ? "user" : "system",
        actorId: actor?.id ?? null,
        details: {
          triggeredBy: actor?.email ?? "system",
          triggeredByRole: actor?.role ?? null,
          recipientEmail: null, // merchantProfiles does not carry email; contact email is on the contacts table
          merchantId: profile.id,
        },
      });

      res.json({ success: true, message: "Welcome email has been resent", lastSentAt: sentAt.toISOString() });
    } catch (err: any) {
      console.error(`[Resend Welcome] Error for profile #${req.params.id}:`, err);
      serverError(res, err);
    }
  });

  app.get("/api/merchant-profiles", isAdminOrManager, async (req, res) => {
    try {
      const profiles = await storage.getMerchantProfiles();
      res.json(profiles);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-profiles/:id", isAdminOrManager, async (req, res) => {
    try {
      const profile = await storage.getMerchantProfile(Number(req.params.id));
      if (!profile) return res.status(404).json({ message: "Not found" });
      res.json(profile);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/merchant-profiles/:id/welcome-email-history", isAdminOrManager, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const profile = await storage.getMerchantProfile(id);
      if (!profile) return res.status(404).json({ message: "Merchant profile not found" });

      // #226 — support load-older via ?offset= param
      const limit = Math.min(parseInt(String(req.query.limit ?? "20"), 10), 100);
      const offset = Math.max(parseInt(String(req.query.offset ?? "0"), 10), 0);
      const allLogs = await storage.getAuditLogsByEntity("merchant_profile", id, limit + offset);
      const welcomeLogs = allLogs
        .filter(l => l.action === "merchant_portal_welcome_sent")
        .slice(offset, offset + limit);
      res.json({ logs: welcomeLogs, total: welcomeLogs.length, offset, limit });
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === MERCHANT FINANCIAL OVERVIEW ===
  app.get("/api/merchant/financial-overview", isAuthenticated, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const profile = await storage.getMerchantProfileByUser(userId);
      if (!profile) return res.status(404).json({ message: "No merchant profile found" });

      const deal = profile.dealId ? await storage.getDeal(profile.dealId) : null;
      const mid = profile.merchantMid || deal?.mid || null;
      const dailyStats = mid
        ? await storage.getMidDailyStats(mid)
        : profile.dealId
          ? await storage.getMidDailyStatsByDeal(profile.dealId, 400)
          : [];

      const today = new Date();
      const todayDate = today.toISOString().slice(0, 10);
      const cutoff = new Date(today);
      cutoff.setUTCDate(cutoff.getUTCDate() - 29);
      const since = cutoff.toISOString().slice(0, 10);
      const period = dailyStats.filter(({ date }) => date >= since && date <= todayDate);
      const latestActivityDate = dailyStats.reduce<string | null>(
        (latest, { date }) => date <= todayDate && (!latest || date > latest) ? date : latest,
        null,
      );

      const { maskMid } = await import("../utils/mask-mid");
      res.json({
        hasData: period.length > 0,
        midMasked: maskMid(mid),
        hasMid: !!mid,
        latestActivityDate,
        overview: {
          vol30: period.reduce((volume, row) => volume + (Number(row.volume) || 0), 0),
          tx30: period.every(row => row.txCount !== null)
            ? period.reduce((total, row) => total + (row.txCount ?? 0), 0)
            : null,
          chargebacks30: period.every(row => row.chargebackCount !== null)
            ? period.reduce((total, row) => total + (row.chargebackCount ?? 0), 0)
            : null,
        },
      });
    } catch (err) {
      serverError(res, err);
    }
  });

  // === EQUIPMENT ORDERS ===
  app.get("/api/equipment-orders", isDashboardUser, async (req, res) => {
    try {
      const dealId = req.query.dealId ? Number(req.query.dealId) : undefined;
      // A rep sees the equipment on their own deals, one deal at a time.
      if ((req.user as any)?.role === "agent" && !await authorizeDealAccess(req, res, dealId ?? 0)) return;
      const orders = dealId ? await storage.getEquipmentOrdersByDeal(dealId) : await storage.getEquipmentOrders();
      res.json(orders);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/equipment-orders/:id", isDashboardUser, async (req, res) => {
    try {
      const order = await storage.getEquipmentOrder(Number(req.params.id));
      if (!order) return res.status(404).json({ message: "Not found" });
      if ((req.user as any)?.role === "agent" && !await authorizeDealAccess(req, res, order.dealId ?? 0)) return;
      res.json(order);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/equipment-orders", isDashboardUser, async (req, res) => {
    try {
      const input = insertEquipmentOrderSchema.parse(req.body);

      const adminOverride = req.body.adminOverride === true;
      const userRole = (req.user as any)?.role as string | undefined;
      const isAdminOrManager = userRole === "admin" || userRole === "manager";

      let economicsFields: Record<string, unknown> = {};
      if (input.dealId) {
        const deal = await storage.getDeal(input.dealId);
        const terminalStatus = (deal as any)?.terminalApprovalStatus as string | undefined;

        if (terminalStatus === "pending_approval" || terminalStatus === "rejected") {
          if (!adminOverride || !isAdminOrManager) {
            return res.status(403).json({
              message: terminalStatus === "pending_approval"
                ? "Equipment order blocked: this deal has a terminal recommendation pending manager approval. Wait for approval, or an admin/manager can pass adminOverride=true."
                : "Equipment order blocked: the terminal recommendation on this deal was rejected. Update the terminal selection or a manager can override.",
              code: terminalStatus === "pending_approval" ? "terminal_approval_pending" : "terminal_approval_rejected",
              canOverride: isAdminOrManager,
            });
          }
          await storage.createAuditLog({
            action: "terminal_approval_order_override",
            entityType: "deal",
            entityId: input.dealId,
            userId: (req.user as any)?.id ?? null,
            details: {
              overriddenStatus: terminalStatus,
              overriddenBy: (req.user as any)?.email,
              role: userRole,
            },
          });
        }

        if (!req.body.libertyCost) {
          const vol = deal?.totalVolume ? Number(String(deal.totalVolume).replace(/[^0-9.]/g, "")) : null;
          const eco = computeOrderEconomics(input.equipmentType, vol);
          economicsFields = {
            libertyCost: String(eco.libertyCost),
            estimatedMonthlyGp: String(eco.estimatedMonthlyGp),
            ...(eco.paybackMonths != null ? { paybackMonths: String(eco.paybackMonths) } : {}),
            approvalTier: eco.approvalTier,
          };
        }


        if (deal?.terminalRecommendation && !(deal as any).terminalCostAtOrder) {
          const models = await storage.getEquipmentModels();
          const rec = deal.terminalRecommendation.toLowerCase();
          const model = models.find(m =>
            m.name.toLowerCase() === rec ||
            rec.includes(m.name.toLowerCase().split(" ")[0])
          );
          if (model) {
            await storage.updateDeal(input.dealId, { terminalCostAtOrder: model.libertyCost } as any);
          }
        }
      }

      const order = await storage.createEquipmentOrder({ ...input, ...economicsFields } as any);
      res.status(201).json(order);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join('.') });
      res.status(400).json({ message: err.message });
    }
  });

  app.patch("/api/equipment-orders/:id", requireRole("admin", "manager"), async (req, res) => {
    try {
      const equipmentDateSchema = z.object({
        orderedAt: z.coerce.date().optional().nullable(),
        shippedAt: z.coerce.date().optional().nullable(),
        deliveredAt: z.coerce.date().optional().nullable(),
        approvedAt: z.coerce.date().optional().nullable(),
      }).passthrough();
      const body = equipmentDateSchema.parse(req.body);
      const updated = await storage.updateEquipmentOrder(Number(req.params.id), body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join(".") });
      if (err instanceof DateValidationError) return res.status(400).json({ message: err.message, field: err.field });
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/equipment-orders/:id/approve", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      const updated = await storage.updateEquipmentOrder(Number(req.params.id), {
        managerApproved: true,
        approvedAt: new Date(),
        approvedByUserId: user?.id ?? null,
      } as any);
      if (!updated) return res.status(404).json({ message: "Order not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });


  // === ONBOARDING STEPS ===
  app.get("/api/onboarding-steps/deal/:dealId", isAuthenticated, async (req, res) => {
    try {
      const dealId = Number(req.params.dealId);
      const user = req.user as any;
      // Merchants may only read onboarding steps for their own deal.
      if (user.role === "merchant") {
        const profile = await storage.getMerchantProfileByUser(user.id);
        if (!profile || profile.dealId !== dealId) {
          return res.status(403).json({ message: "Forbidden" });
        }
      } else if (user.role !== "admin" && user.role !== "manager" && user.role !== "agent") {
        return res.status(403).json({ message: "Forbidden" });
      } else if (!await authorizeDealAccess(req, res, dealId)) return;
      const steps = await storage.getOnboardingStepsByDeal(dealId);
      res.json(steps);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/onboarding-steps/application/:applicationId", isDashboardUser, async (req, res) => {
    try {
      const applicationId = Number(req.params.applicationId);
      if ((req.user as any)?.role === "agent") {
        // An application belongs to whoever owns its deal, or its contact before a deal exists.
        const application = Number.isInteger(applicationId) && applicationId > 0 ? await storage.getMerchantApplication(applicationId) : undefined;
        if (application?.dealId) { if (!await authorizeDealAccess(req, res, application.dealId)) return; }
        else if (!await authorizeContactAccess(req, res, application?.contactId ?? 0)) return;
      }
      const steps = await storage.getOnboardingStepsByApplication(applicationId);
      res.json(steps);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/onboarding-steps", requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = insertOnboardingStepSchema.parse(req.body);
      const step = await storage.createOnboardingStep(input, { actorType: "user", userId: (req.user as any)?.id ?? null });
      res.status(201).json(step);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join('.') });
      res.status(400).json({ message: err.message });
    }
  });

  app.patch("/api/onboarding-steps/:id", requireRole("admin", "manager"), async (req, res) => {
    try {
      const onboardingDateSchema = z.object({
        completedAt: z.coerce.date().optional().nullable(),
        dueDate: z.coerce.date().optional().nullable(),
      }).passthrough();
      const body = onboardingDateSchema.parse(req.body);
      const updated = await storage.updateOnboardingStep(Number(req.params.id), body, { userId: (req.user as any)?.id ?? null });
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join(".") });
      if (err instanceof DateValidationError) return res.status(400).json({ message: err.message, field: err.field });
      res.status(400).json({ message: err.message });
    }
  });

}
