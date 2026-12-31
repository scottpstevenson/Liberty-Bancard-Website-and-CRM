import { websiteMeasurement } from "../services/meta-website-intake";
import { createMetaEvent } from "../services/meta-capi";
import { websiteLedger } from "../services/meta-web-ledger";
import { SMART_CHAT } from "../config/ai-models";
import { rateLimit as metaLimit } from "express-rate-limit";
import { measurementPolicy } from "../services/measurement-region";
import { capture } from "../services/intake-evidence";
import { pool as evidencePool } from "../db";
import type { Express } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { and, desc, isNull, sql } from "drizzle-orm";
import { unsubscribeTokenIsFor, verifyUnsubscribeToken, verifySeedUnsubscribeToken } from "../services/unsubscribe-token";
import { sendGhlEmail, sendGhlSms } from "../services/ghl";
import { generateDealBlueprint } from "../services/deal-blueprint";
import { ingestBusinessFromContact } from "../services/sdr/dedupe";
import { writeContact, upsertContactSourceEvent } from "../services/contact-writer";
import { processExistingPublicFormSubmission } from "../services/public-form-submission";
import { buildPublicContactPayload } from "../services/public-form-payload";
import type { Contact } from "@shared/schema";
import { consentAuditLogs, contacts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { normalizePhoneE164 } from "../services/sdr/dedupe";
import { retainStatementAndTryEnqueue } from "../services/statement-command-worker";
import { inspectStatementFile, STATEMENT_MAX_BYTES } from "../services/statement-upload-file";
import { STATEMENT_UPLOAD_LIMITS } from "../../shared/statement-upload-limits";
import { campaignLinkValue, publicTrackingContext } from "../../shared/public-tracking-context";
import { ensureStatementOccurrenceNotification, inboundReviewLink } from "../services/statement-review-notification";
import { parseStatementFields, computeStatementFingerprintV2 } from "../services/public-statement-fields";
import {
  claimCommand,
  computeRequestFingerprint,
  isValidUUIDv4,
  markRecoverableFailed,
} from "../services/statement-upload-idempotency";
import { parse } from "csv-parse/sync";
import path from "path";
import fs from "fs";
import { upload, trackReferral } from "./helpers";
import { resolvePublicInboundSource, runInquiryIntake } from "./public-inquiry";
import { runSupportIntake } from "./public-support";
import { publicLeadRateLimit } from "../middleware/public-rate-limit";
import { recordPewcDecision } from "../services/consent-evidence";
import { recordEmailTipsNotice } from "../services/email-tips-notice";
import { recordWebsiteEmailConsent, validateWebsiteEmailConsent } from "../services/website-email-consent";
import { applyConsentCommand } from "../services/consent-authority";
// StatementChainTracker removed — not exported from statement-upload-chain
import { resolveReferralAttribution } from "../services/attribution";
import { serverError } from "../utils/server-error";
import { publicProofFor } from "../data/public-proof-register";
import { isProofSurface } from "@shared/public-proof";
import { recordAnalyticsEvent } from "../services/analytics-events";
import { FORM_SUBMITTED, DEAL_CREATED } from "@shared/analytics-events";
import {
  claimInboundRequest,
  getInboundRequestById,
  getPublicInboundRequestStatus,
  inboundShortRef,
  inboundSlaDueAt,
  orchestrateInboundRequest,
  queueAmbiguousCallbackReview,
  setInboundRequestLifecycle,
} from "../services/inbound-request-authority";
import {
  INBOUND_HANDOFF_RECOVERABLE,
  RECOVERABLE_SALES_SOURCE_TYPES,
  RECOVERABLE_SUPPORT_SOURCE_TYPES,
  bindOccurrenceProgress,
  claimInboundRecovery,
  contactHasOccurrenceEvidence,
  ensureOccurrenceNotification,
  findOccurrenceDeal,
  pewcDecisionRecorded,
  resolveCommittedOccurrenceProgress,
} from "../services/public-sales-occurrence";

import { nativePath, parseNative } from "./meta-native";
const PUBLIC_INBOUND_SOURCES: Record<string, [string, string]> = {
  [nativePath]: ["website_form", "general_inquiry"],
  "/api/public/estimate": ["website_form", "estimate_form"],
  "/api/public/support": ["website_form", "support_form"],
  "/api/public/get-started": ["website_form", "get_started_form"],
  "/api/public/integration-request": ["website_form", "integration_request"],
  "/api/public/callback": ["website_form", "callback_form"],
  "/api/equipment-order": ["website_form", "equipment_order"],
  "/api/public/testimonial-submit": ["website_form", "testimonial_submit"],
  "/api/newsletter/subscribe": ["website_form", "newsletter_signup"],
};

function publicInboundCallerScope(req: { ip?: string; path?: string }): string {
  if (req.path === nativePath) return "provider:liberty-meta";
  return `public:${req.ip || "unknown"}`;
}

export function registerPublicRoutes(app: Express) {
  const metaEvent = createMetaEvent(websiteLedger(evidencePool));
  app.post("/api/public/meta-events", metaLimit({ windowMs: 60000, max: 30 }), metaEvent);
  app.get("/api/public/measurement-policy", (req, res) => {
    res.set("Cache-Control", "private, no-store").vary("Sec-GPC").json({ mode: measurementPolicy(req) });
  });
  app.post(nativePath, parseNative);
  // Claim JSON public requests before any business mutation. The multipart
  // statement adapter has its own atomic command claim and is linked by its
  // command ID, so it is intentionally excluded from this middleware.
  app.use(async (req, res, next) => {
    if (req.method !== "POST") return next();
    // Path decides the source; get-started additionally honours an exactly allowlisted W-C inquiry mode.
    const source = resolvePublicInboundSource(req.path, req.body, PUBLIC_INBOUND_SOURCES);
    if (!source) return next();
    const suppliedKey = req.header("Idempotency-Key");
    if (!suppliedKey) {
      return res.status(400).json({ error: "MISSING_IDEMPOTENCY_KEY" });
    }
    const idempotencyKey = suppliedKey;
    res.setHeader("Idempotency-Key", idempotencyKey);
    try {
      const claim = await claimInboundRequest({
        idempotencyKey,
        sourceCategory: source[0],
        sourceType: source[1],
        callerScope: publicInboundCallerScope(req),
        actorType: "public",
        payload: req.body || {},
      });
      if (claim.outcome === "conflict") return res.status(409).json({ error: "Idempotency key conflicts with another request" });
      if (claim.outcome === "scope_mismatch") return res.status(404).json({ error: "Request not found" });
      if (claim.outcome === "replay") {
        // An unfinished sales occurrence (explicit recoverable hold, or a first execution silent past its lease) is
        // re-entered through the SAME handler, intent and key. Exactly one concurrent replay wins the atomic claim.
        const recoverableTypes = (RECOVERABLE_SALES_SOURCE_TYPES as readonly string[]).includes(claim.request.sourceType)
          ? RECOVERABLE_SALES_SOURCE_TYPES
          : (RECOVERABLE_SUPPORT_SOURCE_TYPES as readonly string[]).includes(claim.request.sourceType)
            ? RECOVERABLE_SUPPORT_SOURCE_TYPES
            : null;
        if (recoverableTypes) {
          const recovering = await claimInboundRecovery(claim.request.id, recoverableTypes);
          if (recovering) {
            (req as any).inboundRequestId = recovering.id;
            (req as any).inboundRequest = recovering;
            (req as any).inboundRecovery = true;
            return next();
          }
        }
        const { leadCountable } = await websiteMeasurement({ success: true, requestReceipt: claim.request.id, status: claim.request.lifecycleState });
        return res.status(200).json({
          success: true,
          replayed: true,
          requestReceipt: claim.request.id,
          status: claim.request.lifecycleState,
          ...(leadCountable ? { leadCountable } : {}),
          recoverable: claim.request.lifecycleState === "review_required" && claim.request.terminalReason === INBOUND_HANDOFF_RECOVERABLE,
        });
      }
      (req as any).inboundRequestId = claim.request.id;
      (req as any).inboundRequest = claim.request;
      return next();
    } catch (error) {
      const code = error instanceof Error ? error.message.split(":")[0] : "INBOUND_REQUEST_REJECTED";
      return res.status(code === "INVALID_INBOUND_IDEMPOTENCY_KEY" ? 400 : 503).json({ error: code });
    }
  });

  // A receipt is not sufficient to read a request. The caller must also prove
  // possession of the original idempotency key and arrive from its bound
  // caller scope. All failed capability checks intentionally look identical.
  app.get("/api/public/inbound-requests/:receipt/status", async (req, res) => {
    const idempotencyKey = req.header("Idempotency-Key");
    if (!idempotencyKey) return res.status(404).json({ error: "Request not found" });
    try {
      const status = await getPublicInboundRequestStatus({
        requestReceipt: req.params.receipt,
        idempotencyKey,
        callerScope: publicInboundCallerScope(req),
      });
      if (!status) return res.status(404).json({ error: "Request not found" });
      return res.status(200).json(status);
    } catch {
      // Do not disclose whether a supplied receipt was syntactically valid or
      // exists when the public capability cannot be verified.
      return res.status(404).json({ error: "Request not found" });
    }
  });
  const autoProposalRateLimit = new Map<string, number>();
  const AUTO_PROPOSAL_COOLDOWN_MS = 60 * 1000;

  async function acceptInbound(req: any, refs: {
    contactId?: number | null;
    dealId?: number | null;
    ticketId?: number | null;
    equipmentOrderIds?: number[];
    notificationId?: number | null;
  }) {
    const requestId = req.inboundRequestId as string | undefined;
    if (!requestId) return null;
    if(refs.contactId){
      // Capture before acceptance so subsequent Closed Won evidence can retain the occurrence's own click.
      // Measurement failure must never block an otherwise valid business request.
      try { await (await import('../services/google-offline-conversions')).captureOfflineAttribution(requestId,refs.contactId,req.body??{}); }
      catch { console.error('[Google offline] Accepted-intake attribution capture unavailable'); }
    }
    if (refs.contactId) await recordEmailTipsNotice({ contactId: refs.contactId, requestId, body: req.body, fromMeta: req.path === nativePath });
    const request = await orchestrateInboundRequest({ requestId, ...refs });
    if (refs.contactId && req.path !== nativePath && !req.inboundRecovery) await capture(evidencePool, req, requestId);
    return { success: true, requestReceipt: request.id, status: request.lifecycleState };
  }

  async function failInbound(req: any, status: number) {
    const requestId = req.inboundRequestId as string | undefined;
    if (requestId) await setInboundRequestLifecycle(requestId, "failed", `HTTP_${status}`);
  }

  const PEWC_EVENT_PREFIX: Record<string, string> = { estimate_form: "estimate", get_started_form: "get_started", callback_form: "callback", equipment_inquiry: "equipment_inquiry", general_inquiry: "general_inquiry" };

  /** Retained rows of THIS occurrence for a recovery re-entry (null when nothing committed). */
  async function recoveredContext(req: any, sourceType: string) {
    if (!req.inboundRecovery) return null;
    const requestId = req.inboundRequestId as string;
    const progress = await resolveCommittedOccurrenceProgress(requestId);
    if (!progress?.contactId) return null;
    const contact = await storage.getContact(progress.contactId);
    if (!contact) return null;
    return {
      contact,
      deal: await findOccurrenceDeal(requestId),
      hasEvidence: await contactHasOccurrenceEvidence(requestId, sourceType, contact.id),
    };
  }

  /**
   * Sales-form failure after local rows may already exist. Committed progress is read from the occurrence's own links
   * and immutable evidence (source event keyed by this request id, deal.inbound_request_id, this occurrence's consent
   * fact) and bound to the request. With real committed rows the answer is a truthful recoverable 202 and a replay of
   * the same key resumes the missing work. Without them it remains a real failure.
   */
  async function respondInboundFailure(req: any, res: any, err: unknown) {
    const requestId = req.inboundRequestId as string | undefined;
    let committed = false;
    if (requestId) {
      try {
        const request = await getInboundRequestById(requestId);
        const progress = request ? await resolveCommittedOccurrenceProgress(requestId) : null;
        if (request && progress?.contactId) {
          const prefix = PEWC_EVENT_PREFIX[request.sourceType];
          committed = !!progress.dealId
            || await contactHasOccurrenceEvidence(requestId, request.sourceType, progress.contactId)
            || (!!prefix && await pewcDecisionRecorded(`${prefix}:${requestId}`));
          if (committed) {
            // A bind that did not land is not fatal: the same progress remains provable from immutable evidence.
            await bindOccurrenceProgress(requestId, progress).catch((bindError) =>
              console.error("[PublicInbound] progress bind deferred to evidence:", requestId, bindError instanceof Error ? bindError.message : bindError));
            await setInboundRequestLifecycle(requestId, "review_required", INBOUND_HANDOFF_RECOVERABLE);
            console.error("[PublicInbound] retained recoverable handoff:", requestId, err instanceof Error ? err.message : err);
            return res.status(202).json({ success: false, recoverable: true, requestReceipt: requestId, status: "review_required", error: INBOUND_HANDOFF_RECOVERABLE });
          }
        }
      } catch (recoveryError) {
        console.error("[PublicInbound] recovery classification failed:", requestId, recoveryError instanceof Error ? recoveryError.message : recoveryError);
        if (committed) return res.status(503).json({ error: "INBOUND_HANDOFF_UNCONFIRMED" });
      }
    }
    await failInbound(req, 400).catch(() => {});
    return res.status(400).json({ error: "INVALID_SUBMISSION" });
  }

  async function legacyAutoProposalEmail(dealId: number, contactId: number, meta: { vertical?: string; businessName?: string; contactName?: string; email?: string; consentEmail?: boolean }) {
    try {
      if (meta.email) {
        const lastCall = autoProposalRateLimit.get(meta.email);
        if (lastCall && Date.now() - lastCall < AUTO_PROPOSAL_COOLDOWN_MS) {
          console.log("[AutoProposal] Rate limited for", meta.email);
          return;
        }
        autoProposalRateLimit.set(meta.email, Date.now());
        if (autoProposalRateLimit.size > 1000) {
          const oldest = [...autoProposalRateLimit.entries()].sort((a, b) => a[1] - b[1]).slice(0, 500);
          oldest.forEach(([key]) => autoProposalRateLimit.delete(key));
        }
      }

      const deal = await storage.getDeal(dealId);
      if (!deal) return;
      const contact = await storage.getContact(contactId);
      if (!contact) return;

      const volume = parseFloat((deal.totalVolume || "15000").toString().replace(/[^0-9.]/g, "")) || 15000;
      const effectiveRate = parseFloat((deal.effectiveRate || "2.8").toString().replace(/[^0-9.]/g, "")) || 2.8;
      const avgTicket = parseFloat((deal.avgTicket || "50").toString().replace(/[^0-9.]/g, "")) || 50;
      const currentMonthlyFees = volume * (effectiveRate / 100);

      let proposalData: any;
      let aiGenerationSucceeded = false; // tracked for _generationSource tag on the stored proposal

      const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
      const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
      if (apiKey) {
        try {
          const { OpenAI } = await import("openai");
          const openai = new OpenAI({ apiKey, baseURL });

          const { logAiCall: logAi } = await import("../services/ai-audit-logger");
          const pubStmtMessages = [
            {
              role: "system" as const,
              content: `You are Liberty Bancard's AI Pricing Strategist. Generate a brief, professional savings estimate email for a merchant who just uploaded their processing statement. Be concise and professional. Include a disclaimer that this is a preliminary estimate and actual savings depend on full statement review.

Return JSON with:
- subject: email subject line
- body: plain text email body (use \\n for line breaks)
- estimatedSavingsRange: string like "$200-$500/month"
- recommendedProgram: one of ["Cash Discount", "Interchange Plus", "Dual Pricing"]`
            },
            {
              role: "user" as const,
              content: `Merchant: ${meta.businessName || contact.companyName || meta.contactName || "Unknown"}
Industry: ${meta.vertical || contact.vertical || "General"}
Estimated Monthly Volume: $${volume.toLocaleString()}
Estimated Effective Rate: ${effectiveRate}%
Current Monthly Fees: $${currentMonthlyFees.toFixed(2)}
Average Ticket: $${avgTicket.toFixed(2)}
Current Provider: ${contact.currentProvider || "Unknown"}`
            },
          ];
          const { completion } = await logAi(
            { triggerType: "statement-analysis", actorType: "system", rawPrompt: JSON.stringify(pubStmtMessages) },
            () => openai.chat.completions.create({
              ...SMART_CHAT,
              messages: pubStmtMessages,
              max_completion_tokens: 8000,
            })
          );

          const raw = completion.choices[0]?.message?.content || "";
          const jsonMatch = raw.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            proposalData = JSON.parse(jsonMatch[0]);
            if (proposalData?.subject && proposalData?.body) aiGenerationSucceeded = true;
          }
        } catch (aiErr: any) {
          console.error("[AutoProposal] AI call failed:", aiErr.message?.slice(0, 100));
        }
      } else {
        console.log("[AutoProposal] No OpenAI API key configured, using fallback proposal");
      }

      if (!proposalData || !proposalData.subject || !proposalData.body) {
        const merchantName = meta.contactName || contact.firstName || "there";
        const savingsEst = Math.round(currentMonthlyFees * 0.25);
        proposalData = {
          subject: `Your Statement Review Is Underway — ${meta.businessName || "Your Business"}`,
          body: `Hi ${merchantName},\n\nThank you for uploading your processing statement. Our team is reviewing it now.\n\nWe will compare what you pay now with the options available to your business, then contact you with what we found. You can call or text us at 954-266-8214 with any questions.\n\nBest,\nLiberty Bancard Team\n\nAny savings depend on the full statement review. Eligibility, underwriting, card brand rules, and applicable laws apply.`,
          estimatedSavingsRange: `$${savingsEst}-$${savingsEst * 2}/month`,
          recommendedProgram: "Interchange Plus",
        };
      }

      // Tag the stored proposal so the UI can show a warning when AI was unavailable.
      proposalData._generationSource = aiGenerationSucceeded ? "ai" : "template";

      await storage.updateDeal(dealId, {
        savingsProposal: proposalData,
        proposalGeneratedAt: new Date(),
        recommendedPath: proposalData.recommendedProgram || deal.recommendedPath,
      });

      await storage.createAuditLog({
        action: "auto_proposal_generated",
        entityType: "deal",
        entityId: dealId,
        details: {
          source: "statement_upload_auto",
          recommendedProgram: proposalData.recommendedProgram,
          estimatedSavings: proposalData.estimatedSavingsRange,
        },
      });

      const hasEmailConsent = meta.consentEmail === true;
      if (meta.email && hasEmailConsent && proposalData.subject && proposalData.body) {
        try {
          const proposalEmailResult = await sendGhlEmail({
            contactId,
            dealId,
            subject: proposalData.subject,
            body: proposalData.body,
            commercialPurpose: "transactional_response",
          });
          if (proposalEmailResult.success) await storage.createAuditLog({
            action: "auto_proposal_emailed",
            entityType: "deal",
            entityId: dealId,
            details: { email: meta.email, subject: proposalData.subject },
          });
        } catch (emailErr: any) {
          console.error("[AutoProposal] Email send failed:", emailErr.message?.slice(0, 100));
        }
      }

      await storage.createNotification({
        channel: "internal",
        title: "Auto-Proposal Generated",
        message: `Auto-proposal for ${meta.contactName || meta.email || "Unknown"} - ${proposalData.estimatedSavingsRange || "N/A"} estimated savings${hasEmailConsent ? " (emailed)" : " (stored, not emailed - no consent)"}`,
        type: "info",
        metadata: { dealId, contactId },
      });
    } catch (err: any) {
      console.error("[AutoProposal] Error:", err.message?.slice(0, 200));
    }
  }


  // === PUBLIC FORM SUBMISSIONS ===
  // Multipart parsing runs before the handler claims anything, so a rejected file must answer with a structured,
  // non-sensitive code here: the size ceiling (10 MB, shared with every document upload) is 413 and an
  // unsupported media type is 415, never a generic 500 or an opaque error string.
  const parseStatementMultipart: import("express").RequestHandler = (req, res, next) => {
    upload.single("statementFile")(req, res, (err: unknown) => {
      if (!err) return next();
      const code = (err as { code?: string } | null)?.code;
      if (code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "STATEMENT_FILE_TOO_LARGE", message: `The statement must be ${Math.floor(STATEMENT_MAX_BYTES / 1024 / 1024)} MB or smaller.` });
      }
      if (typeof code === "string" && code.startsWith("LIMIT_")) {
        return res.status(400).json({ error: "STATEMENT_UPLOAD_REJECTED", message: "The upload could not be read. Please try again." });
      }
      return res.status(415).json({ error: "STATEMENT_FILE_TYPE_UNSUPPORTED", message: `Upload a ${STATEMENT_UPLOAD_LIMITS.typesLabel} statement.` });
    });
  };

  app.post("/api/public/statement-upload", publicLeadRateLimit, parseStatementMultipart, async (req, res) => {
    let ownedCommandId: string | null = null;
    let ownedInboundRequestId: string | null = null;
    // Set the moment the required inbound work is durable. Everything after that point is optional bookkeeping that must
    // never turn a retained, accepted upload into a failure answer (the visitor would retry and create a second request).
    let acceptedInboundResponse: Record<string, unknown> | null = null;
    try {
      const idempotencyKey = req.headers["idempotency-key"] as string | undefined;
      if (!idempotencyKey) {
        return res.status(400).json({
          error: "MISSING_IDEMPOTENCY_KEY",
          message: "Idempotency-Key header is required. Supply a UUID v4.",
        });
      }
      if (!isValidUUIDv4(idempotencyKey)) {
        return res.status(400).json({
          error: "INVALID_IDEMPOTENCY_KEY",
          message: "Idempotency-Key must be a valid UUID v4.",
        });
      }

      // The file is validated BEFORE anything is claimed, stored or created: a missing, oversize or non-statement
      // upload must leave no occurrence, contact or retained object behind.
      const fileVerdict = inspectStatementFile(req.file);
      if (!fileVerdict.ok) {
        return res.status(fileVerdict.status).json({
          error: fileVerdict.code,
          message: fileVerdict.code === "STATEMENT_FILE_REQUIRED"
            ? "Choose a statement file to upload."
            : fileVerdict.code === "STATEMENT_FILE_TOO_LARGE"
              ? `The statement must be ${Math.floor(STATEMENT_MAX_BYTES / 1024 / 1024)} MB or smaller.`
              : `Upload a ${STATEMENT_UPLOAD_LIMITS.typesLabel} statement.`,
        });
      }

      // Strict, bounded validation of every text field BEFORE anything is claimed: unknown multipart keys, oversized
      // values, a malformed phone, and text-message permission without a real number are all refused here.
      const fieldsVerdict = parseStatementFields(req.body);
      if (!fieldsVerdict.ok) {
        return res.status(400).json({ error: "INVALID_SUBMISSION", details: fieldsVerdict.issues });
      }
      const fields = fieldsVerdict.data;
      const { businessName, contactName, email, mobile, vertical, currentProvider, notes, referralCode, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, landingPage, gclid } = fields;
      const interestedIn0Percent = fields.interestedIn0Percent === true;
      const needTerminal = fields.needTerminal === true;
      const consentSms = fields.consentSms === true;
      const referrerHeader = req.headers["referer"] || req.headers["referrer"];
      const referrerUrl = fields.referrerUrl || (typeof referrerHeader === "string" ? referrerHeader : undefined);
      const nameParts = contactName.split(/\s+/).filter(Boolean);
      const firstName = nameParts[0] || contactName;
      const lastName = nameParts.slice(1).join(" ") || "";

      const parseBool = (v: unknown) => v === true || v === "true";

      // Check if the user is already authenticated — bind upload to their existing merchant record
      const authUserId = (req.user as any)?.id;
      let existingContactId: number | null = null;
      let existingDealId: number | null = null;

      if (authUserId) {
        try {
          const merchantProfile = await storage.getMerchantProfileByUser(authUserId);
          if (merchantProfile?.contactId) {
            existingContactId = merchantProfile.contactId;
          }
          if (merchantProfile?.dealId) {
            existingDealId = merchantProfile.dealId;
          }
        } catch (profileErr) {
          console.warn("[StatementUpload] Could not fetch merchant profile for user", authUserId, profileErr);
        }
      }

      // The request authority owns the public occurrence. Its multipart
      // fingerprint includes the statement bytes, while its caller scope is
      // identical to other public intake capability checks.
      const normalizedEmailForFp = email.trim().toLowerCase();
      // Versioned semantic fingerprint (see public-statement-fields.ts). The pre-W-C fingerprint is computed from the same
      // raw request and passed as a legacy match, so a retry that began under the older build still replays exactly once.
      const rawBody = (req.body || {}) as Record<string, string | undefined>;
      const fingerprint = computeStatementFingerprintV2({ data: fields, existingContactId, existingDealId, fileBuffer: req.file?.buffer ?? Buffer.alloc(0) });
      const legacyFingerprint = computeRequestFingerprint({
        fields: {
          email: (rawBody.email || "").trim().toLowerCase(),
          mobile: (rawBody.mobile || "").trim(),
          businessName: (rawBody.businessName || "").trim().toLowerCase(),
          source: "website",
          utmSource: rawBody.utmSource || null,
          utmCampaign: rawBody.utmCampaign || null,
          landingPage: rawBody.landingPage || "/upload-statement",
          existingContactId: existingContactId ?? null,
          existingDealId: existingDealId ?? null,
        },
        fileBuffer: req.file?.buffer ?? Buffer.alloc(0),
      });

      const callerScope = publicInboundCallerScope(req);
      const inboundClaim = await claimInboundRequest({
        idempotencyKey,
        sourceCategory: "website_form",
        sourceType: "statement_upload",
        callerScope,
        actorType: "public",
        requestFingerprint: fingerprint,
        legacyRequestFingerprints: [legacyFingerprint],
        payload: req.body || {},
      });
      if (inboundClaim.outcome === "conflict") {
        return res.status(409).json({ error: "Idempotency key conflicts with another request" });
      }
      if (inboundClaim.outcome === "scope_mismatch") {
        return res.status(404).json({ error: "Request not found" });
      }
      if (inboundClaim.outcome === "replay") {
        const status = inboundClaim.request.lifecycleState;
        // A replay answers from the stored occurrence: same reference, and the processing state it really has.
        const replayDeferred = String(inboundClaim.request.terminalReason ?? "").startsWith("STATEMENT_PROCESSING_DEFERRED");
        return res.status(status === "claimed" || status === "processing" ? 202 : 200).json({
          success: true,
          requestReceipt: inboundClaim.request.id,
          status,
          reference: inboundShortRef(inboundClaim.request.id),
          ...(["review_required", "processing", "accepted", "completed"].includes(status)
            ? { statementProcessing: replayDeferred ? "deferred" : "queued",
                leadEligible: (await websiteMeasurement({ success: true, requestReceipt: inboundClaim.request.id, status })).leadCountable === true }
            : {}),
        });
      }
      const submissionId = inboundClaim.request.id;
      ownedInboundRequestId = submissionId;
      (req as any).inboundRequestId = submissionId;

      // The statement command remains the protected-object/worker authority.
      // It deliberately shares the request fingerprint and caller scope with
      // the occurrence claim; it is never a public receipt.
      const claim = await claimCommand({
        requestId: idempotencyKey,
        fingerprint,
        legacyFingerprints: [legacyFingerprint],
        ownerScope: callerScope,
        source: "website",
        context: {
          email: normalizedEmailForFp,
          businessName: businessName || null,
          source: "website",
          submissionId,
        },
      });

      // ── Handle non-claimed outcomes before any business mutation ──────────
      if (claim.outcome === "conflict") {
        return res.status(409).json({
          error: "IDEMPOTENCY_KEY_CONFLICT",
          message: "This Idempotency-Key was already used with a different request payload.",
        });
      }
      if (claim.outcome === "scope_mismatch") {
        return res.status(403).json({
          error: "IDEMPOTENCY_KEY_SCOPE_MISMATCH",
          message: "This Idempotency-Key belongs to a different caller.",
        });
      }
      if (claim.outcome === "claimed_by_other") {
        return res.status(202).json({
          success: true,
          requestReceipt: submissionId,
          status: inboundClaim.request.lifecycleState,
        });
      }
      if (claim.outcome === "replay") {
        return res.status(200).json({
          success: true,
          requestReceipt: submissionId,
          status: inboundClaim.request.lifecycleState,
        });
      }
      if (claim.outcome === "recoverable_failed_replay") {
        await setInboundRequestLifecycle(submissionId, "failed", "STATEMENT_COMMAND_RECOVERABLE_FAILED");
        return res.status(422).json({ error: "REQUEST_PROCESSING_FAILED" });
      }

      // claim.outcome === "claimed" — we own this slot, proceed with business mutations
      const commandId = claim.command.id;
      ownedCommandId = commandId;

      const tags = ["src_website", "lead_statement_upload", `vertical_${(vertical || "unknown").toLowerCase().replace(/[^a-z]/g, "_")}`];
      if (utmSource) tags.push(`utm_src_${utmSource}`);

      let contact: Contact;
      let statementConsentHandledByMerge = false;
      if (existingContactId) {
        contact = (await storage.getContact(existingContactId))!;
      } else {
        const normalizedEmail = email?.trim().toLowerCase() || null;
        const existingByEmail = normalizedEmail ? await storage.getContactByEmail(normalizedEmail) : null;
        if (existingByEmail) {
          contact = await processExistingPublicFormSubmission({
            existingContact: existingByEmail,
            permittedProfileUpdates: buildPublicContactPayload("statement_upload", {
              firstName, lastName, email, phone: mobile ?? "",
              companyName: businessName, vertical, currentProvider,
              interestedIn0Percent: parseBool(interestedIn0Percent),
              needTerminal: parseBool(needTerminal),
              notes, utmSource, utmMedium, utmCampaign, utmContent, utmTerm,
              landingPage: landingPage || undefined,
              gclid: gclid || undefined,
            }),
            incomingConsent: { consentSms: parseBool(consentSms) ? true : undefined },
            submissionId,
            formType: "statement_upload",
            requestEvidence: {
              ipAddress: req.ip || req.socket.remoteAddress || "unknown",
              userAgent: req.headers["user-agent"] || "unknown",
            },
          });
          statementConsentHandledByMerge = true;
        } else {
          contact = await writeContact({
            mode: "local_first",
            mutation: {
              firstName, lastName, email, phone: mobile ?? "",
              companyName: businessName, vertical, currentProvider,
              interestedIn0Percent: parseBool(interestedIn0Percent),
              needTerminal: parseBool(needTerminal),
              notes,
              utmSource: utmSource || undefined,
              utmMedium: utmMedium || undefined,
              utmCampaign: utmCampaign || undefined,
              utmContent: utmContent || undefined,
              utmTerm: utmTerm || undefined,
              landingPage: landingPage || undefined,
              gclid: gclid || undefined,
              referrerUrl: referrerUrl || undefined,
              status: "New",
              tags,
            },
            provenance: {
              sourceCategory: "website_form",
              sourceType: "statement_upload",
              eventKey: `form:statement_upload:${submissionId}`,
              actorType: "public",
            },
            actor: { actorType: "public" },
          });
        }
      }

      if (!contact) throw new Error("Could not resolve contact record");

      const pewcConsent = fields.pewcConsent === true;
        if (!statementConsentHandledByMerge && parseBool(consentSms)) {
          await applyConsentCommand({
            subject: { type: "contact", id: contact.id },
            kind: "opt_in",
            channel: "sms",
            purpose: "outreach",
            eventNamespace: "public_form",
            eventKey: `statement_upload:${submissionId}:sms`,
            source: "statement_upload",
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
            evidence: { submissionId, formType: "statement_upload" },
          });
        }
        if (pewcConsent) {
          await recordPewcDecision({
          contactId: contact.id,
          checked: true,
          source: "statement_upload",
          ipAddress: req.ip || req.socket.remoteAddress || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
            eventKey: `statement_upload:${submissionId}`,
            details: { formType: "statement_upload", submissionId },
          });
      }

      const statementFileBuffer = req.file?.buffer;
      const rawStatementName = req.file?.originalname || (businessName ? businessName + "_statement" : "statement");
      const statementFileName = path.basename(rawStatementName).replace(/[^a-zA-Z0-9._-]/g, "_");

      // Resolve attribution BEFORE the chain so partnerOrgId flows into deal creation
      let resolvedPartnerOrgId: number | null = null;
      try {
        const attr = await resolveReferralAttribution(referralCode, contact.partnerOrgId);
        if (attr.partnerType === "partner_org" && attr.partnerOrgId) {
          if (!contact.partnerOrgId) {
            const orgUpdates: Record<string, unknown> = { partnerOrgId: attr.partnerOrgId, referralSource: attr.referralSource };
            if (attr.promoCode && !contact.promoCode) orgUpdates.promoCode = attr.promoCode;
            await storage.updateContact(contact.id, orgUpdates as Parameters<typeof storage.updateContact>[1]);
            resolvedPartnerOrgId = attr.partnerOrgId;
          } else {
            resolvedPartnerOrgId = contact.partnerOrgId;
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has partnerOrgId", existing: contact.partnerOrgId, inbound: attr.partnerOrgId } });
          }
        } else if (attr.partnerType === "affiliate_partner" && attr.promoCode) {
          if (!contact.promoCode) {
            await storage.updateContact(contact.id, { promoCode: attr.promoCode, referralSource: attr.referralSource });
          } else {
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has promoCode", existing: contact.promoCode, inbound: attr.promoCode } });
          }
        } else if (attr.partnerType !== "none" && attr.referralSource && !contact.referralSource) {
          await storage.updateContact(contact.id, { referralSource: attr.referralSource });
        }
      } catch (err) {
        console.error("[Attribution] statement-upload error:", err);
      }

      // Run the full 11-step conversion chain (fire-and-forget — merchant always gets 201).
      // Replay paths return early above, so everything below the claim runs exactly once
      // per approved Idempotency-Key — no need to serialize side effects behind the chain.
      const handoff = await retainStatementAndTryEnqueue({
        contactId: contact.id,
        dealId: existingDealId || null,
        fileBuffer: statementFileBuffer,
        fileName: statementFileName,
        source: "website",
        businessName: businessName || undefined,
        partnerOrgId: resolvedPartnerOrgId,
        commandId,
        requestId: idempotencyKey,
        inboundRequestId: submissionId,
      });
      // The retained object and the durable in-progress command now exist. If the queue refused the handoff, the
      // command stays unleased and the recovery tick re-enqueues it once a consumer is selected: that is a deferral
      // the operator must see, not a failure to report to the merchant, so the occurrence continues below.
      ownedCommandId = null;
      const deferred = handoff.state === "deferred";
      // Durable review obligation (task, SLA, assignment evidence) exists whether or not the queue accepted the job.
      const businessLabel = (businessName || contact.companyName || "").toString().trim() || null;
      try {
        await ensureStatementOccurrenceNotification({
          requestId: submissionId,
          contactId: contact.id,
          dealId: existingDealId || null,
          business: businessLabel,
          state: deferred ? "needs_attention" : "queued",
        });
      } catch (notificationError) {
        // The task and SLA are the durable obligation; a missing notification must not hide the retained upload.
        console.error("[StatementUpload] occurrence notification failed:", notificationError instanceof Error ? notificationError.name : "unknown");
        await storage.createAuditLog({
          action: "statement_occurrence_notification_failed", entityType: "contact", entityId: contact.id, actorType: "system",
          details: { requestId: submissionId },
        } as any).catch(() => {});
      }
      const accepted = await acceptInbound(req, {
        contactId: contact.id,
        dealId: existingDealId || null,
      });
      if (!accepted) throw new Error("INBOUND_REQUEST_HANDOFF_MISSING");
      if (deferred) {
        await setInboundRequestLifecycle(submissionId, "review_required", `STATEMENT_PROCESSING_DEFERRED:${handoff.code}`);
      }
      const inboundResponse = {
        ...accepted,
        status: deferred ? "review_required" : accepted.status,
        reference: inboundShortRef(submissionId),
        statementProcessing: deferred ? "deferred" : "queued",
        // Counts for Google unless it is a staff test. No Meta ticket: Meta stays off this page.
        leadEligible: (await websiteMeasurement(accepted)).leadCountable === true,
      };
      // Required inbound orchestration is now durable. Optional route-local
      // records below cannot rewrite the canonical request lifecycle.
      ownedInboundRequestId = null;
      acceptedInboundResponse = inboundResponse;

      const sfpRef=req.get("X-Liberty-Statement-Ref");
      if(sfpRef && measurementPolicy(req)!=="blocked"){
        try {
          const {confirmReference}=await import("../services/sfp-direct");
          await confirmReference(evidencePool,sfpRef,contact.id,email,String(submissionId));
        } catch { console.warn("[SFP] statement attribution unavailable"); }
      }
      // Fire-and-forget side effects — owner execution only (replays returned early above).
      // NOTE: statement_review enrollment is owned by enrollInInboundConfirmation inside
      // runStatementUploadChain (Step 9). Do NOT enroll here a second time.
      recordAnalyticsEvent({
        eventName: FORM_SUBMITTED,
        contactId: contact.id,
        sourceCategory: "website_form",
        formId: "statement_upload",
        vertical: vertical || undefined,
        utmSource: utmSource || undefined,
        utmMedium: utmMedium || undefined,
        utmCampaign: utmCampaign || undefined,
        utmContent: utmContent || undefined,
        utmTerm: utmTerm || undefined,
        gclidPresent: !!gclid,
        landingPage: landingPage || undefined,
        metadata: { formType: "statement_upload" },
      }).catch(() => {});
      trackReferral(referralCode, contactName, email, mobile, businessName).catch((err: Error) => console.error("Referral tracking error:", err));
      ingestBusinessFromContact(contact.id, "manual_upload", "website_statement").catch((err: Error) => console.warn("[Statement] Business ingest failed:", err));
      // Timeline record of the upload. The request, task and retained file are already durable, so a failure here is logged
      // and audited but must not change the answer: reporting failure for an accepted upload invites a duplicate retry.
      try {
        const { recordInboundEvent } = await import("../services/communication-events");
        await recordInboundEvent({
          contactId: contact.id,
          channel: "form",
          provider: "internal",
          subject: `Statement Upload — ${businessName || email || "unknown"}`,
          status: "received",
          metadata: { formType: "statement_upload", submissionId, vertical: vertical || null },
        });
      } catch (eventError) {
        console.error("[StatementUpload] inbound timeline event failed after acceptance:", eventError instanceof Error ? eventError.name : "unknown");
        await storage.createAuditLog({
          action: "statement_occurrence_event_failed", entityType: "contact", entityId: contact.id, actorType: "system",
          details: { requestId: submissionId },
        } as any).catch(() => {});
      }
      // NOTE: enrollInInboundConfirmation is owned by Step 9 of runStatementUploadChain.
      // Do NOT call it here — that would duplicate the merchant confirmation for every
      // new upload and break idempotency (replay paths skip the chain entirely).

      try {
        await storage.createAuditLog({
          action: "statement_uploaded",
          entityType: "contact",
          entityId: contact.id,
          details: { source: "website", hasFile: !!statementFileBuffer },
        });
      } catch (auditError) {
        console.error("[StatementUpload] upload audit record failed after acceptance:", auditError instanceof Error ? auditError.name : "unknown");
      }

      // onStatementReceived() is now called inside runStatementUploadChain() (STEP 5b)
      // so it runs for all upload paths uniformly. Do not call it here again.

      res.status(202).json(inboundResponse);
    } catch (err: any) {
      // Anything that throws after the required inbound work is durable (an unforeseen optional step) still answers with
      // the accepted receipt: the upload is retained and a failure answer would only invite a duplicate.
      if (acceptedInboundResponse && !res.headersSent) {
        console.error("[StatementUpload] optional step failed after acceptance:", err instanceof Error ? err.name : "unknown");
        return res.status(202).json(acceptedInboundResponse);
      }
      // If we owned an idempotency slot and failed before/around handing off to
      // the chain, honestly mark it recoverable-failed so the key never replays
      // as a success and can be retried.
      if (ownedCommandId) {
        await markRecoverableFailed(ownedCommandId, {
          error: err?.message ?? "unknown error",
          code: err?.code ?? null,
        }).catch(() => { /* best-effort */ });
      }
      if (ownedInboundRequestId) {
        await setInboundRequestLifecycle(ownedInboundRequestId, "failed", "STATEMENT_UPLOAD_FAILED").catch(() => {});
      }
      // Retention/binding faults are server-side and carry internal identifiers: answer with a stable code, never the message.
      if (typeof err?.message === "string" && /^(PROTECTED_OBJECT_|STATEMENT_COMMAND_|INBOUND_REQUEST_LINK_FAILED|STATEMENT_HANDOFF_)/.test(err.message)) {
        return res.status(503).json({ error: "REQUEST_PROCESSING_UNAVAILABLE" });
      }
      // Never echo an internal message to a public caller: a stable code the browser maps to calm, accurate copy.
      console.error("[StatementUpload] submission failed:", err instanceof Error ? err.name : "unknown");
      res.status(400).json({ error: "STATEMENT_UPLOAD_FAILED" });
    }
  });

  app.post("/api/public/estimate", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const schema = z.object({
        contactName: z.string().trim().min(1).max(120),
        businessName: z.string().trim().min(1).max(160),
        email: z.string().trim().email().max(160),
        phone: z.string().trim().min(10).max(40),
        vertical: z.enum(["Medical/Dental/Medspa", "Automotive", "Restaurant", "Home Services", "Retail", "Other"]),
        monthlyVolume: z.string().trim().min(1).max(40),
        totalFees: z.string().trim().min(1).max(40),
        currentProvider: z.string().max(120).optional(),
        notes: z.string().max(2000).optional(),
        pewcConsent: z.boolean().optional(),
        emailMarketingOptIn: z.boolean().optional(),
        emailDisclosureId: z.string().max(80).optional(),
        emailNoticeId: z.string().max(80).optional(),
        referralCode: z.string().max(120).optional(),
        utmSource: z.string().max(200).optional(),
        utmMedium: z.string().max(200).optional(),
        utmCampaign: z.string().max(200).optional(),
        utmContent: z.string().max(200).optional(),
        utmTerm: z.string().max(200).optional(),
        landingPage: z.string().max(1000).optional(),
        gclid: z.string().max(500).optional(),
        gbraid: z.string().max(500).optional(),
        wbraid: z.string().max(500).optional(),
        adsMeasurementConsent: z.boolean().optional(),
        adsMeasurementVersion: z.literal("ads-measurement-v1").optional(),
        adsMeasurementKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
        gclidPresent: z.boolean().optional(),
        fbclidPresent: z.boolean().optional(),
        msclkidPresent: z.boolean().optional(),
        referrerUrl: z.string().max(2000).optional(),
      }).strict();
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        await failInbound(req, 400);
        return res.status(400).json({
          error: "INVALID_SUBMISSION",
          details: parsed.error.issues.map(({ path, message }) => ({ path: path.join("."), message })),
        });
      }
      const estimateEmailConsent = validateWebsiteEmailConsent("estimate_form", parsed.data);
      if (estimateEmailConsent.kind === "invalid") {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION", details: [{ path: "emailMarketingOptIn", message: estimateEmailConsent.reason }] });
      }
      const { contactName, email, phone, monthlyVolume, totalFees, currentProvider, notes, pewcConsent: estimatePewcRaw, referralCode, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, landingPage, gclid, referrerUrl: estimateReferrerUrlBody } = parsed.data;
      const estimateReferrerUrl = estimateReferrerUrlBody
        || (typeof req.headers["referer"] === "string" ? req.headers["referer"] : undefined)
        || (typeof req.headers["referrer"] === "string" ? req.headers["referrer"] : undefined);
      const nameParts = (contactName || "").split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      const tags = ["src_website", "lead_estimate"];
      if (utmSource) tags.push(`utm_src_${utmSource}`);

      const normalizedEstimateEmail = email?.trim().toLowerCase() || null;
      const recovered = await recoveredContext(req, "estimate_form");
      const existingEstimateContact = recovered?.contact ?? (normalizedEstimateEmail ? await storage.getContactByEmail(normalizedEstimateEmail) : null);
      let contact: Contact;
      if (recovered?.hasEvidence) {
        // Recovery: this occurrence's contact step already committed; reuse it, write nothing again.
        contact = recovered.contact;
      } else if (existingEstimateContact) {
        // Bind the retained contact to the occurrence BEFORE mutating it.
        await bindOccurrenceProgress(submissionId, { contactId: existingEstimateContact.id });
        contact = await processExistingPublicFormSubmission({
          existingContact: existingEstimateContact,
          permittedProfileUpdates: buildPublicContactPayload("estimate_form", {
            firstName, lastName, email, phone: phone || "",
            monthlyVolume, currentProvider, notes,
            utmSource, utmMedium, utmCampaign, utmContent, utmTerm,
            landingPage: landingPage || undefined,
            gclid: gclid || undefined,
            referrerUrl: estimateReferrerUrl || undefined,
          }),
          incomingConsent: {},
          submissionId,
          formType: "estimate_form",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName, lastName, email, phone: phone || "",
            monthlyVolume, currentProvider, notes,
            utmSource: utmSource || undefined,
            utmMedium: utmMedium || undefined,
            utmCampaign: utmCampaign || undefined,
            utmContent: utmContent || undefined,
            utmTerm: utmTerm || undefined,
            landingPage: landingPage || undefined,
            gclid: gclid || undefined,
            referrerUrl: estimateReferrerUrl || undefined,
            status: "New",
            tags,
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "estimate_form",
            eventKey: `form:estimate_form:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
        await bindOccurrenceProgress(submissionId, { contactId: contact.id });
      }

      if (estimatePewcRaw === true && !(recovered && await pewcDecisionRecorded(`estimate:${submissionId}`))) {
        await recordPewcDecision({
          contactId: contact.id,
          checked: true,
          source: "estimate",
          ipAddress: req.ip || req.socket.remoteAddress || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          eventKey: `estimate:${submissionId}`,
          details: { formType: "estimate", submissionId },
        });
      }

      const estimateEmailConsentState = await recordWebsiteEmailConsent({
        surface: "estimate_form", requestId: submissionId, contactId: contact.id, submission: estimateEmailConsent,
        ipAddress: req.ip || req.socket.remoteAddress || "unknown", userAgent: req.headers["user-agent"] || "unknown",
      });

      const deal = recovered?.deal ?? await storage.createDeal({
        contactId: contact.id, pipeline: "sales", stage: "New Lead", inboundRequestId: submissionId,
        totalVolume: monthlyVolume, totalFees,
        notes: `Estimate request. Volume: ${monthlyVolume}, Fees: ${totalFees}`,
        leadSource: utmSource ? `utm:${utmSource}` : "website",
        campaignName: utmCampaign || undefined,
        ...(contact.partnerOrgId ? { partnerOrgId: contact.partnerOrgId } : {}),
      });
      await bindOccurrenceProgress(submissionId, { contactId: contact.id, dealId: deal.id });

      await ensureOccurrenceNotification(submissionId, {
        channel: "#sales", title: "New Estimate Request",
        message: `${firstName} ${lastName} - Volume: ${monthlyVolume}, Fees: ${totalFees}`,
        type: "info",
        // The request's own identity, so the alert opens that request's review page (no typed contact/deal target: a fresh
        // public contact is not yet production-classified and a typed target would hide it from every reader).
        metadata: { eventType: "estimate_request_received", requestId: submissionId, shortRef: inboundShortRef(submissionId), link: inboundReviewLink(submissionId) },
      });

      // Post-accept effects run only after the authority accepted the occurrence, so a recovered request runs them once.
      const runPostAcceptEffects = () => {

      recordAnalyticsEvent({
        eventName: FORM_SUBMITTED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "estimate_form",
        utmSource: utmSource || undefined,
        utmMedium: utmMedium || undefined,
        utmCampaign: utmCampaign || undefined,
        utmContent: utmContent || undefined,
        utmTerm: utmTerm || undefined,
        gclidPresent: !!gclid,
        landingPage: landingPage || undefined,
        metadata: { formType: "estimate" },
      }).catch(() => {});
      recordAnalyticsEvent({
        eventName: DEAL_CREATED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "estimate_form",
        utmSource: utmSource || undefined,
        utmMedium: utmMedium || undefined,
        utmCampaign: utmCampaign || undefined,
        metadata: { formType: "estimate", stage: "New Lead" },
      }).catch(() => {});
      trackReferral(referralCode, contactName, email, phone).catch(err => console.error("Referral tracking error:", err));
      resolveReferralAttribution(referralCode, contact.partnerOrgId).then(async attr => {
        if (attr.partnerType === "partner_org" && attr.partnerOrgId) {
          if (!contact.partnerOrgId) {
            const orgUpdates: Record<string, unknown> = { partnerOrgId: attr.partnerOrgId, referralSource: attr.referralSource };
            if (attr.promoCode && !contact.promoCode) orgUpdates.promoCode = attr.promoCode;
            await storage.updateContact(contact.id, orgUpdates as Parameters<typeof storage.updateContact>[1]);
            await storage.updateDeal(deal.id, { partnerOrgId: attr.partnerOrgId });
          } else {
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has partnerOrgId", existing: contact.partnerOrgId, inbound: attr.partnerOrgId } });
          }
        } else if (attr.partnerType === "affiliate_partner" && attr.promoCode) {
          if (!contact.promoCode) {
            await storage.updateContact(contact.id, { promoCode: attr.promoCode, referralSource: attr.referralSource });
          } else {
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has promoCode", existing: contact.promoCode, inbound: attr.promoCode } });
          }
        } else if (attr.partnerType !== "none" && attr.referralSource && !contact.referralSource) {
          await storage.updateContact(contact.id, { referralSource: attr.referralSource });
        }
      }).catch(err => console.error("[Attribution] estimate error:", err));
      ingestBusinessFromContact(contact.id, "manual_upload", "website_estimate").catch(err => console.warn("[Estimate] Business ingest failed:", err));
      };
      const accepted = await acceptInbound(req, { contactId: contact.id, dealId: deal.id });
      runPostAcceptEffects();
      res.status(201).json({ ...accepted, ...await websiteMeasurement(accepted), ...(estimateEmailConsentState ? { emailConsent: estimateEmailConsentState } : {}) });
    } catch (err: any) {
      await respondInboundFailure(req, res, err);
    }
  });

  // Support owns a per-effect resumable executor (contact, ticket, one factual receipt comment, one notification, accept).
  app.post("/api/public/support", publicLeadRateLimit, (req, res) =>
    runSupportIntake(req, res, { acceptInbound, recoveredContext, failInbound }));

  app.post(nativePath, (req,res) => {
    if (req.path !== nativePath || !(req as any).inboundRequestId) return res.sendStatus(400);
    return runInquiryIntake(req,res,"general_inquiry",{acceptInbound,recoveredContext,respondInboundFailure,failInbound});
  });
  app.post("/api/public/get-started", publicLeadRateLimit, async (req, res) => {
    // A W-C inquiry mode was resolved by the claim middleware from an allowlisted value; it never shares the generic schema.
    const inquiryMode = (req as any).inboundRequest?.sourceType;
    if (inquiryMode === "equipment_inquiry" || inquiryMode === "general_inquiry") {
      return runInquiryIntake(req, res, inquiryMode, { acceptInbound, recoveredContext, respondInboundFailure, failInbound });
    }
    try {
      const submissionId = (req as any).inboundRequestId;
      const schema = z.object({
        goal: z.enum(["lower fees", "deposit clarity", "0% interest", "need terminal", "compare vs flat-rate", "not sure"]),
        vertical: z.enum(["Medical/Dental/Medspa", "Automotive", "Restaurant", "Home Services", "Retail", "Other"]),
        monthlyVolume: z.enum(["Under $5k", "$5k-$15k", "$15k-$50k", "$50k-$150k", "$150k+"]),
        needTerminal: z.boolean(),
        interestedIn0Percent: z.boolean(),
        firstName: z.string().trim().min(1).max(100),
        lastName: z.string().trim().min(1).max(100),
        email: z.string().trim().email().max(160),
        phone: z.string().trim().min(10).max(40),
        pewcConsent: z.boolean().optional(),
        emailMarketingOptIn: z.boolean().optional(),
        emailDisclosureId: z.string().max(80).optional(),
        emailNoticeId: z.string().max(80).optional(),
        referralCode: z.string().max(120).optional(),
        promoCode: z.string().max(120).optional(),
        utmSource: z.string().max(200).optional(),
        utmMedium: z.string().max(200).optional(),
        utmCampaign: z.string().max(200).optional(),
        utmContent: z.string().max(200).optional(),
        utmTerm: z.string().max(200).optional(),
        landingPage: z.string().max(1000).optional(),
        gclid: z.string().max(500).optional(),
        gbraid: z.string().max(500).optional(),
        wbraid: z.string().max(500).optional(),
        adsMeasurementConsent: z.boolean().optional(),
        adsMeasurementVersion: z.literal("ads-measurement-v1").optional(),
        adsMeasurementKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
        gclidPresent: z.boolean().optional(),
        fbclidPresent: z.boolean().optional(),
        msclkidPresent: z.boolean().optional(),
      }).strict();
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        await failInbound(req, 400);
        return res.status(400).json({
          error: "INVALID_SUBMISSION",
          details: parsed.error.issues.map(({ path, message }) => ({ path: path.join("."), message })),
        });
      }
      const getStartedEmailConsent = validateWebsiteEmailConsent("get_started_form", parsed.data);
      if (getStartedEmailConsent.kind === "invalid") {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION", details: [{ path: "emailMarketingOptIn", message: getStartedEmailConsent.reason }] });
      }
      const { goal, vertical, monthlyVolume, needTerminal, interestedIn0Percent, firstName, lastName, email, phone, pewcConsent, referralCode, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, landingPage, gclid } = parsed.data;

      let offerPath = "Not Sure";
      if (goal === "0% interest" || interestedIn0Percent) offerPath = "0% Program";
      else if (goal === "lower fees") offerPath = "Wholesale";
      else if (goal === "need terminal") offerPath = "Terminal Needed";
      else if (goal === "compare vs flat-rate") offerPath = "Compare vs Square/Stripe";

      const tags = ["src_website", "lead_quiz", `vertical_${(vertical || "unknown").toLowerCase().replace(/[^a-z]/g, "_")}`];
      if (utmSource) tags.push(`utm_src_${utmSource}`);
      if (utmMedium) tags.push(`utm_med_${utmMedium}`);
      if (utmCampaign) tags.push(`utm_camp_${utmCampaign}`);

      const normalizedGsEmail = email?.trim().toLowerCase() || null;
      const recovered = await recoveredContext(req, "get_started_form");
      const existingGsContact = recovered?.contact ?? (normalizedGsEmail ? await storage.getContactByEmail(normalizedGsEmail) : null);
      let contact: Contact;
      if (recovered?.hasEvidence) {
        contact = recovered.contact;
      } else if (existingGsContact) {
        await bindOccurrenceProgress(submissionId, { contactId: existingGsContact.id });
        contact = await processExistingPublicFormSubmission({
          existingContact: existingGsContact,
          permittedProfileUpdates: buildPublicContactPayload("get_started_form", {
            firstName, lastName, email, phone: phone || "",
            vertical, monthlyVolume, primaryOfferPath: offerPath,
            interestedIn0Percent: interestedIn0Percent === true,
            needTerminal: needTerminal === true,
            utmSource, utmMedium, utmCampaign, utmContent, utmTerm,
            landingPage: landingPage || undefined,
            gclid: gclid || undefined,
          }),
          incomingConsent: {},
          submissionId,
          formType: "get_started_form",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName, lastName, email, phone: phone || "",
            vertical, monthlyVolume, primaryOfferPath: offerPath,
            interestedIn0Percent: interestedIn0Percent === true,
            needTerminal: needTerminal === true,
            utmSource: utmSource || undefined,
            utmMedium: utmMedium || undefined,
            utmCampaign: utmCampaign || undefined,
            utmContent: utmContent || undefined,
            utmTerm: utmTerm || undefined,
            landingPage: landingPage || undefined,
            gclid: gclid || undefined,
            status: "New",
            tags,
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "get_started_form",
            eventKey: `form:get_started_form:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
        await bindOccurrenceProgress(submissionId, { contactId: contact.id });
      }

      if (pewcConsent === true && !(recovered && await pewcDecisionRecorded(`get_started:${submissionId}`))) {
        await recordPewcDecision({
          contactId: contact.id,
          checked: true,
          source: "get_started",
          ipAddress: req.ip || req.socket.remoteAddress || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          eventKey: `get_started:${submissionId}`,
          details: { formType: "get_started", submissionId },
        });
      }

      const getStartedEmailConsentState = await recordWebsiteEmailConsent({
        surface: "get_started_form", requestId: submissionId, contactId: contact.id, submission: getStartedEmailConsent,
        ipAddress: req.ip || req.socket.remoteAddress || "unknown", userAgent: req.headers["user-agent"] || "unknown",
      });

      const deal = recovered?.deal ?? await storage.createDeal({
        contactId: contact.id, pipeline: "sales", stage: "New Lead", inboundRequestId: submissionId,
        offerPath,
        leadSource: utmSource ? `utm:${utmSource}` : "website",
        campaignName: utmCampaign || undefined,
        ...(contact.partnerOrgId ? { partnerOrgId: contact.partnerOrgId } : {}),
      });
      await bindOccurrenceProgress(submissionId, { contactId: contact.id, dealId: deal.id });

      await ensureOccurrenceNotification(submissionId, {
        channel: "#sales", title: "New Quiz Lead",
        message: `${firstName} ${lastName} - ${vertical}, ${monthlyVolume}, Goal: ${goal}${utmSource ? ` (via ${utmSource})` : ""}`,
        type: "info",
        metadata: { eventType: "quiz_lead_received", requestId: submissionId, shortRef: inboundShortRef(submissionId), link: inboundReviewLink(submissionId) },
      });

      // Post-accept effects run only after the authority accepted the occurrence, so a recovered request runs them once.
      const runPostAcceptEffects = () => {
      recordAnalyticsEvent({
        eventName: FORM_SUBMITTED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "get_started_form",
        vertical: vertical || undefined,
        utmSource: utmSource || undefined,
        utmMedium: utmMedium || undefined,
        utmCampaign: utmCampaign || undefined,
        utmContent: utmContent || undefined,
        utmTerm: utmTerm || undefined,
        gclidPresent: !!gclid,
        landingPage: landingPage || undefined,
        offerRoute: offerPath,
        metadata: { formType: "get_started", goal: goal || undefined },
      }).catch(() => {});
      recordAnalyticsEvent({
        eventName: DEAL_CREATED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "get_started_form",
        vertical: vertical || undefined,
        utmSource: utmSource || undefined,
        utmMedium: utmMedium || undefined,
        utmCampaign: utmCampaign || undefined,
        offerRoute: offerPath,
        metadata: { formType: "get_started", stage: "New Lead" },
      }).catch(() => {});
      trackReferral(referralCode, `${firstName} ${lastName}`, email, phone).catch(err => console.error("Referral tracking error:", err));
      resolveReferralAttribution(referralCode, contact.partnerOrgId).then(async attr => {
        if (attr.partnerType === "partner_org" && attr.partnerOrgId) {
          if (!contact.partnerOrgId) {
            const orgUpdates: Record<string, unknown> = { partnerOrgId: attr.partnerOrgId, referralSource: attr.referralSource };
            if (attr.promoCode && !contact.promoCode) orgUpdates.promoCode = attr.promoCode;
            await storage.updateContact(contact.id, orgUpdates as Parameters<typeof storage.updateContact>[1]);
            await storage.updateDeal(deal.id, { partnerOrgId: attr.partnerOrgId });
          } else {
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has partnerOrgId", existing: contact.partnerOrgId, inbound: attr.partnerOrgId } });
          }
        } else if (attr.partnerType === "affiliate_partner" && attr.promoCode) {
          if (!contact.promoCode) {
            await storage.updateContact(contact.id, { promoCode: attr.promoCode, referralSource: attr.referralSource });
          } else {
            await storage.createAuditLog({ action: "attribution_preserved", entityType: "contact", entityId: contact.id, actorType: "system", details: { reason: "contact already has promoCode", existing: contact.promoCode, inbound: attr.promoCode } });
          }
        } else if (attr.partnerType !== "none" && attr.referralSource && !contact.referralSource) {
          await storage.updateContact(contact.id, { referralSource: attr.referralSource });
        }
      }).catch(err => console.error("[Attribution] get-started error:", err));
      if (!contact.primaryOfferPath) {
        import("../services/offer-router").then(({ routeOfferDeterministic }) => {
          const deterministicResult = routeOfferDeterministic(contact);
          if (deterministicResult) {
            storage.updateContact(contact.id, {
              primaryOfferPath: deterministicResult.offerRoute,
              offerRoutingSource: deterministicResult.routingSource,
              offerConfidence: deterministicResult.offerConfidence,
              offerRoutedAt: new Date(),
              processorDetected: deterministicResult.processorDetected ?? null,
              offerMatchedSignals: deterministicResult.matchedSignals,
            }).catch(err => console.error("[OfferRouter] At-creation routing error:", err));
          }
        }).catch(err => console.error("[OfferRouter] Import error:", err));
      }
      generateDealBlueprint(deal.id).catch(err => console.error("Blueprint gen error:", err));
      storage.createReviewQueueItem({
        sourceType: "quiz",
        sourceId: contact.id,
        status: "pending",
        checklistState: {},
        metadata: {
          contactName: `${firstName} ${lastName}`.trim(),
          firstName,
          lastName,
          email,
          phone,
          vertical,
          monthlyVolume,
          goal,
          offerPath,
          source: "get_started",
          utmSource: utmSource || undefined,
          utmCampaign: utmCampaign || undefined,
          contactId: contact.id,
          dealId: deal.id,
        },
      }).catch((err: any) => console.error("[ReviewQueue] Get-started enqueue failed:", err.message));
      };
      const accepted = await acceptInbound(req, { contactId: contact.id, dealId: deal.id });
      runPostAcceptEffects();
      res.status(201).json({ ...accepted, ...await websiteMeasurement(accepted), ...(getStartedEmailConsentState ? { emailConsent: getStartedEmailConsentState } : {}) });
    } catch (err: any) {
      await respondInboundFailure(req, res, err);
    }
  });


  // === INTEGRATION REQUEST ===
  app.post("/api/public/integration-request", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const schema = z.object({
        softwareName: z.string().min(1, "Software name is required").max(120),
        softwareCategory: z.string().max(80).optional().default(""),
        contactName: z.string().min(1, "Name is required").max(120),
        email: z.string().email("Valid email required").max(160),
        businessName: z.string().max(160).optional().default(""),
        phone: z.string().max(40).optional().default(""),
        notes: z.string().max(2000).optional().default(""),
      });
      const data = schema.parse(req.body);

      const nameParts = data.contactName.trim().split(" ").filter(Boolean);
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      const softwareSlug = data.softwareName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "unknown";
      const tags = ["src_website", "lead_integration_request", `integration_${softwareSlug}`];

      const requestNote = `Integration request: ${data.softwareName}${data.softwareCategory ? ` (${data.softwareCategory})` : ""}.${data.notes ? ` Notes: ${data.notes}` : ""}`;

      const normalizedIrEmail = data.email?.trim().toLowerCase() || null;
      const existingIrContact = normalizedIrEmail ? await storage.getContactByEmail(normalizedIrEmail) : null;
      let contact: Contact;
      if (existingIrContact) {
        contact = await processExistingPublicFormSubmission({
          existingContact: existingIrContact,
          permittedProfileUpdates: buildPublicContactPayload("integration_request", {
            firstName, lastName, email: data.email,
            phone: data.phone || "",
            companyName: data.businessName || undefined,
            notes: requestNote,
          }),
          incomingConsent: {},
          submissionId,
          formType: "integration_request",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName,
            lastName,
            email: data.email,
            phone: data.phone || "",
            companyName: data.businessName || undefined,
            notes: requestNote,
            landingPage: "/integrations",
            status: "New",
            tags,
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "integration_request",
            eventKey: `form:integration_request:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
      }

      await storage.createNotification({
        channel: "#sales",
        title: "Integration Request",
        message: `${firstName} ${lastName}${data.businessName ? ` (${data.businessName})` : ""} asked about ${data.softwareName}${data.softwareCategory ? ` — ${data.softwareCategory}` : ""}`,
        type: "info",
        metadata: { contactId: contact.id, software: data.softwareName, category: data.softwareCategory },
      });

      await storage.createAuditLog({
        action: "integration_requested",
        entityType: "contact",
        entityId: contact.id,
        details: {
          software: data.softwareName,
          category: data.softwareCategory,
          notes: data.notes,
          source: "website_integrations_page",
        },
      });


      res.status(201).json(await acceptInbound(req, { contactId: contact.id }));
    } catch (err: any) {
      await failInbound(req, 400);
      if (err?.issues) {
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      res.status(400).json({ error: "INVALID_SUBMISSION" });
    }
  });

  // === CALLBACK REQUEST ===
  // Callback intake has no email identifier, so it resolves on normalized phone
  // only when that produces one unambiguous candidate. It does not write marketing
  // consent; PEWC consent remains on its separate evidence path.
  app.post("/api/public/callback", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const { name, phone, bestTime, notes, pewcConsent: pewcConsentRaw } = req.body;
      const pewcConsent = pewcConsentRaw === true;
      const nameParts = (name || "").trim().split(/\s+/).filter(Boolean);
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";
      const normalizedPhone = normalizePhoneE164(typeof phone === "string" ? phone : "");
      const phoneSuffix = normalizedPhone?.replace(/\D/g, "").slice(-10);
      const recovered = await recoveredContext(req, "callback_form");
      const possibleMatches = recovered ? [] : phoneSuffix
        ? await db.select().from(contacts).where(and(
          isNull(contacts.archivedAt),
          sql`regexp_replace(${contacts.phone}, '[^0-9]', '', 'g') LIKE ${`%${phoneSuffix}`}`,
        ))
        : [];
      // A recovery reuses the occurrence's own retained contact; it never re-matches by phone.
      const matchingContacts = recovered ? [recovered.contact] : possibleMatches.filter(
        (candidate) => normalizePhoneE164(candidate.phone) === normalizedPhone,
      );

      if (matchingContacts.length > 1) {
        const review = await queueAmbiguousCallbackReview({
          requestId: submissionId,
          candidateContactIds: matchingContacts.map((candidate) => candidate.id),
          name: `${firstName} ${lastName}`.trim(),
          phone: normalizedPhone || phone,
          bestTime,
        });
        return res.status(201).json({ success: true, requestReceipt: review.id, status: review.lifecycleState });
      }

      let contact: Contact;
      if (recovered?.hasEvidence) {
        contact = recovered.contact;
      } else if (matchingContacts.length === 1) {
        const existingContact = matchingContacts[0];
        await bindOccurrenceProgress(submissionId, { contactId: existingContact.id });
        const existingName = `${existingContact.firstName || ""} ${existingContact.lastName || ""}`.trim();
        const incomingName = `${firstName} ${lastName}`.trim();
        contact = await processExistingPublicFormSubmission({
          existingContact,
          permittedProfileUpdates: buildPublicContactPayload("callback_form", {
            ...(incomingName.length > existingName.length ? { firstName, lastName } : {}),
            phone: normalizedPhone || phone || "",
          }),
          incomingConsent: {},
          submissionId,
          formType: "callback_form",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName, lastName,
            // contacts.email is non-nullable and uniquely indexed. This follows
            // the existing no-email sentinel convention without pretending that
            // the callback supplied an email address.
            email: `no-email-${submissionId}@no-email.libertybancard.internal`,
            phone: normalizedPhone || phone || "",
            status: "New",
            tags: ["src_website", "lead_callback", `callback_${(bestTime || "anytime").toLowerCase().replace(/[^a-z]/g, "_")}`],
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "callback_form",
            eventKey: `form:callback_form:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
        await bindOccurrenceProgress(submissionId, { contactId: contact.id });
      }

      const deal = recovered?.deal ?? await storage.createDeal({
        contactId: contact.id, pipeline: "sales", stage: "New Lead", inboundRequestId: submissionId,
        notes: `Callback request. Best time: ${bestTime || "Anytime"}. Notes: ${notes || "None"}`,
      });

      await bindOccurrenceProgress(submissionId, { contactId: contact.id, dealId: deal.id });

      await ensureOccurrenceNotification(submissionId, {
        channel: "#sales", title: "Callback Requested",
        message: `${firstName} ${lastName} - ${phone} - Best time: ${bestTime || "Anytime"}`,
        type: "alert",
        metadata: { eventType: "callback_request_received", requestId: submissionId, shortRef: inboundShortRef(submissionId), link: inboundReviewLink(submissionId) },
      });

      if (pewcConsent && !(recovered && await pewcDecisionRecorded(`callback:${submissionId}`))) {
        await recordPewcDecision({
          contactId: contact.id,
          checked: true,
          source: "callback",
          ipAddress: req.ip || req.socket.remoteAddress || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          eventKey: `callback:${submissionId}`,
          details: { formType: "callback", submissionId },
        });
      }
      const runPostAcceptEffects = () => {
      recordAnalyticsEvent({
        eventName: FORM_SUBMITTED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "callback_form",
        metadata: { formType: "callback", bestTime: bestTime || "anytime" },
      }).catch(() => {});
      recordAnalyticsEvent({
        eventName: DEAL_CREATED,
        contactId: contact.id,
        dealId: deal.id,
        sourceCategory: "website_form",
        formId: "callback_form",
        metadata: { formType: "callback", stage: "New Lead" },
      }).catch(() => {});
      };
      const accepted = await acceptInbound(req, { contactId: contact.id, dealId: deal.id });
      runPostAcceptEffects();
      res.status(201).json({ ...accepted, ...await websiteMeasurement(accepted) });
    } catch (err: any) {
      await respondInboundFailure(req, res, err);
    }
  });

  app.post("/api/equipment-order", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const claimedRequest = (req as any).inboundRequest;
      if (!submissionId || claimedRequest?.id !== submissionId) {
        return res.status(503).json({ error: "INBOUND_REQUEST_CLAIM_REQUIRED" });
      }
      const { firstName, lastName, email, phone, businessName, message, items, referralCode, promoCode, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, landingPage } = req.body;
      if (!firstName || typeof firstName !== "string" || firstName.length > 100) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      if (!email || typeof email !== "string" || !email.includes("@") || email.length > 200) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      if (!phone || typeof phone !== "string" || phone.length > 30) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      const validatedItems = items.map((i: any) => ({
        name: String(i.name || "").slice(0, 100),
        quantity: Math.min(Math.max(1, Number(i.quantity) || 1), 50),
        price: String(i.price || "").slice(0, 50),
      }));

      const safeLastName = String(lastName || "").slice(0, 100);
      const safeBusiness = String(businessName || "").slice(0, 200);
      const safeMessage = String(message || "").slice(0, 1000);
      const sanitizedPromo = promoCode
        ? String(promoCode).toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20)
        : undefined;

      const orderTags = ["src_website", "lead_equipment_order", ...validatedItems.slice(0, 5).map((i: any) => `equip_${i.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`)];
      if (sanitizedPromo) orderTags.push(`promo_${sanitizedPromo.toLowerCase()}`);

      if (utmSource) orderTags.push(`utm_src_${utmSource}`);

      const normalizedEoEmail = email?.trim().toLowerCase() || null;
      const existingEoContact = normalizedEoEmail ? await storage.getContactByEmail(normalizedEoEmail) : null;
      let contact: Contact;
      if (existingEoContact) {
        contact = await processExistingPublicFormSubmission({
          existingContact: existingEoContact,
          permittedProfileUpdates: buildPublicContactPayload("equipment_order", {
            firstName: firstName.slice(0, 100), lastName: safeLastName,
            email: email.slice(0, 200), phone: phone.slice(0, 30),
            companyName: safeBusiness,
            utmSource, utmMedium, utmCampaign, utmContent, utmTerm,
            landingPage: landingPage || undefined,
          }),
          incomingConsent: {},
          submissionId,
          formType: "equipment_order",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName: firstName.slice(0, 100), lastName: safeLastName, email: email.slice(0, 200), phone: phone.slice(0, 30),
            companyName: safeBusiness,
            promoCode: sanitizedPromo,
            utmSource: utmSource || undefined,
            utmMedium: utmMedium || undefined,
            utmCampaign: utmCampaign || undefined,
            utmContent: utmContent || undefined,
            utmTerm: utmTerm || undefined,
            landingPage: landingPage || undefined,
            status: "New",
            tags: orderTags,
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "equipment_order",
            eventKey: `form:equipment_order:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
      }

      const itemSummary = validatedItems.map((i: any) => `${i.name} x${i.quantity} (${i.price})`).join(", ");
      const primaryTerminal = validatedItems[0]?.name || "Unknown";
      const allTerminals = validatedItems.map((i: any) => i.name).join(", ");
      const orderedAt = new Date();
      const fulfillmentDueAt = inboundSlaDueAt("fulfillment_request", claimedRequest.sourceReceivedAt);
      if (!fulfillmentDueAt) throw new Error("FULFILLMENT_SLA_UNAVAILABLE");

      const deal = await storage.createDeal({
        inboundRequestId: submissionId,
        contactId: contact.id, pipeline: "fulfillment", stage: "Order Received",
        notes: `Equipment order: ${itemSummary}. ${safeMessage}${sanitizedPromo ? `\nPromo Code: ${sanitizedPromo}` : ""}`.trim(),
        promoCode: sanitizedPromo,
        terminalRecommendation: allTerminals,
        terminalStatus: "Ordered — 24hr setup & testing before ship",
        hardwarePackage: allTerminals,
        leadSource: utmSource ? `utm:${utmSource}` : "website",
        campaignName: utmCampaign || undefined,
        ...(contact.partnerOrgId ? { partnerOrgId: contact.partnerOrgId } : {}),
      });

      const equipmentOrderIds: number[] = [];
      for (const [itemIndex, item] of validatedItems.entries()) {
        const order = await storage.createEquipmentOrder({
          inboundRequestId: submissionId,
          commandKey: `inbound:${submissionId}:equipment-order:${itemIndex}`,
          dealId: deal.id,
          contactId: contact.id,
          equipmentType: item.name,
          quantity: item.quantity,
          status: "pending",
          orderedAt,
          fulfillmentDueAt,
          notes: `Price: ${item.price}. 24-hour setup & testing period before shipment.`,
        });
        equipmentOrderIds.push(order.id);
      }

      const notification = await storage.createNotification({
        inboundRequestId: submissionId,
        commandKey: `inbound:${submissionId}:equipment-notification`,
        channel: "#sales", title: "Equipment Order Received",
        message: `${firstName} ${safeLastName} ordered: ${itemSummary}${sanitizedPromo ? ` (promo: ${sanitizedPromo})` : ""}`.slice(0, 500),
        type: "alert",
      });

      res.status(201).json(await acceptInbound(req, {
        contactId: contact.id,
        dealId: deal.id,
        equipmentOrderIds,
        notificationId: notification.id,
      }));
    } catch (err: any) {
      await failInbound(req, 400);
      res.status(400).json({ error: "INVALID_SUBMISSION" });
    }
  });

  // Public proof. An approved, published submission row is not proof by itself: it carries no recorded
  // permission, reporting period or calculation. Only entries in the proof register that pass the shared
  // projection are returned, and only their redacted public fields. Surface defaults to testimonials.
  app.get("/api/public/testimonials/approved", async (req, res) => {
    try {
      const requested = req.query.surface === undefined ? "testimonials" : req.query.surface;
      if (!isProofSurface(requested)) return res.status(400).json({ error: "INVALID_SURFACE" });
      const published = await storage.getPublishedTestimonialSubmissions();
      res.json(publicProofFor(requested, new Set(published.map((row) => row.id))));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/public/testimonial-submit", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const { name, businessName, email, phone, industry, videoLink, savingsAmount, story } = req.body;
      if (!name || typeof name !== "string" || name.length > 200) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      if (!email || typeof email !== "string" || !email.includes("@") || email.length > 200) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      if (!story || typeof story !== "string" || story.length < 10) {
        await failInbound(req, 400);
        return res.status(400).json({ error: "INVALID_SUBMISSION" });
      }
      const nameParts = (name || "").split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";
      const safePhone = String(phone || "").slice(0, 30);
      const safeBusiness = String(businessName || "").slice(0, 200);
      const safeIndustry = String(industry || "").slice(0, 100);
      const safeVideoLink = String(videoLink || "").slice(0, 500);
      const safeSavings = String(savingsAmount || "").slice(0, 100);
      const safeStory = String(story || "").slice(0, 5000);

      const normalizedTsEmail = email?.trim().toLowerCase() || null;
      const existingTsContact = normalizedTsEmail ? await storage.getContactByEmail(normalizedTsEmail) : null;
      let contact: Contact;
      if (existingTsContact) {
        contact = await processExistingPublicFormSubmission({
          existingContact: existingTsContact,
          permittedProfileUpdates: buildPublicContactPayload("testimonial_submit", {
            firstName, lastName, email, phone: safePhone,
          }),
          incomingConsent: {},
          submissionId,
          formType: "testimonial_submit",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName, lastName, email, phone: safePhone,
            status: "New",
            tags: ["src_testimonial_submit", "testimonial_prospect"],
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "testimonial_submit",
            eventKey: `form:testimonial_submit:${submissionId}`,
            actorType: "public",
          },
          actor: { actorType: "public" },
        });
      }

      const submission = await storage.createTestimonialSubmission({
        name: `${firstName} ${lastName}`.trim().slice(0, 200),
        businessName: safeBusiness || null,
        email,
        phone: safePhone || null,
        industry: safeIndustry || null,
        videoLink: safeVideoLink || null,
        savingsAmount: safeSavings || null,
        story: safeStory,
        status: "pending",
        publish: false,
        contactId: contact.id,
        dealId: null,
      });

      await storage.createNotification({
        channel: "#marketing", title: "New Testimonial Submission",
        message: `${firstName} ${lastName} (${safeBusiness}) submitted their story. Savings: ${safeSavings || "Not specified"}. Review at /dashboard/testimonial-submissions`.slice(0, 500),
        type: "info",
      });

      res.status(201).json(await acceptInbound(req, { contactId: contact.id }));
    } catch (err: any) {
      await failInbound(req, 400);
      res.status(400).json({ error: "INVALID_SUBMISSION" });
    }
  });

  // === NEWSLETTER SIGNUP ===
  app.post("/api/newsletter/subscribe", publicLeadRateLimit, async (req, res) => {
    try {
      const submissionId = (req as any).inboundRequestId;
      const schema = z.object({
        firstName: z.string().min(1).max(100),
        email: z.string().email(),
        sourceArticle: z.string().max(200).optional(),
        emailMarketingOptIn: z.boolean().optional(),
        emailDisclosureId: z.string().max(80).optional(),
      });
      const parsedNl = schema.parse(req.body);
      const { firstName, email, sourceArticle } = parsedNl;
      const newsletterEmailConsent = validateWebsiteEmailConsent("newsletter_signup", parsedNl);
      if (newsletterEmailConsent.kind === "invalid") throw new Error(newsletterEmailConsent.reason);

      const provenanceMetadata: Record<string, unknown> = { source: "blog_inline" };
      if (sourceArticle) provenanceMetadata.source_article = sourceArticle;

      const normalizedNlEmail = email?.trim().toLowerCase() || null;
      const existingNlContact = normalizedNlEmail ? await storage.getContactByEmail(normalizedNlEmail) : null;
      let contact: Contact;
      if (existingNlContact) {
        contact = await processExistingPublicFormSubmission({
          existingContact: existingNlContact,
          permittedProfileUpdates: buildPublicContactPayload("newsletter_signup", {
            firstName, email,
          }),
          incomingConsent: {},
          submissionId,
          formType: "newsletter_signup",
          requestEvidence: {
            ipAddress: req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.headers["user-agent"] || "unknown",
          },
        });
        // processExistingPublicFormSubmission does not carry our provenance metadata,
        // so the contact_source_events row it writes lacks source_article.
        // Write a separate attribution row so the newsletter-article-signups analytics
        // query can count this existing contact's signup correctly.
        if (sourceArticle) {
          upsertContactSourceEvent({
            contactId: contact.id,
            provenance: {
              sourceCategory: "website_form",
              sourceType: "newsletter_signup",
              eventKey: `form:newsletter_article:${submissionId}`,
              actorType: "public",
              metadata: { source: "blog_inline", source_article: sourceArticle },
            },
          }).catch(err => console.error("[Newsletter] article attribution upsert:", err));
        }
      } else {
        contact = await writeContact({
          mode: "local_first",
          mutation: {
            firstName,
            lastName: "",
            email,
            phone: "",
            status: "New",
            tags: ["NEWSLETTER-SIGNUP", "src_blog"],
            referralSource: "newsletter",
            landingPage: "/blog",
          },
          provenance: {
            sourceCategory: "website_form",
            sourceType: "newsletter_signup",
            eventKey: `form:newsletter_signup:${submissionId}`,
            actorType: "public",
            metadata: provenanceMetadata,
          },
          actor: { actorType: "public" },
        });
      }

      // The address is saved either way. Subscription is reported only from the recorded consent fact: a form that
      // submitted no opt-in (or one the authority declined to apply) is told it is NOT subscribed.
      const newsletterConsentState = await recordWebsiteEmailConsent({
        surface: "newsletter_signup", requestId: submissionId, contactId: contact.id, submission: newsletterEmailConsent,
        ipAddress: req.ip || req.socket.remoteAddress || "unknown", userAgent: req.headers["user-agent"] || "unknown",
      });
      const nlAccepted = await acceptInbound(req, { contactId: contact.id });
      res.status(201).json({ ...nlAccepted, emailConsent: newsletterConsentState ?? "not_recorded" });
    } catch (err: any) {
      await failInbound(req, 400);
      return res.status(400).json({ error: "INVALID_SUBSCRIPTION" });
    }
  });

  // ── CAN-SPAM unsubscribe endpoint ─────────────────────────────────────────
  // Opening the link only shows a confirm button and changes nothing: mail
  // security scanners and link previews open every link in a message, so an
  // opt-out on open would be recorded for people who never asked. The button and
  // the RFC 8058 one-click request that mail apps send for List-Unsubscribe-Post
  // are both POSTs. They verify the same signed token and apply the same consent
  // command, keyed by the token's occurrence, so a repeated or replayed request
  // cannot double-apply or write a second event.
  const confirmUnsubscribePage = (token: string) =>
    "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><meta name='robots' content='noindex'><title>Stop marketing emails</title></head>" +
    "<body style='font-family:Arial,sans-serif;max-width:600px;margin:60px auto;padding:0 16px;text-align:center;'>" +
    "<h1 style='color:#333;font-size:24px;'>Stop marketing emails from Liberty Bancard?</h1>" +
    "<p style='color:#555;'>Select the button and we will stop sending them to you.</p>" +
    `<form method='post' action='/unsubscribe?t=${encodeURIComponent(token)}'><input type='hidden' name='confirm' value='yes'>` +
    "<button type='submit' style='min-height:48px;padding:12px 28px;border:0;border-radius:6px;background:#0a1f5c;color:#fff;font-size:16px;cursor:pointer;'>Unsubscribe</button></form>" +
    "</body></html>";
  const handleUnsubscribe = async (req: any, res: any) => {
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const confirmed = req.method === "POST";
    // "same-origin" keeps the signed link from other sites. "no-referrer" would make the browser send
    // "Origin: null" with the button, which the CORS check refuses.
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "same-origin" });
    // Operator seed-test links are a different token kind. They record a seed event only and never reach a contact.
    if (token.startsWith("seed.")) {
      const seed = verifySeedUnsubscribeToken(token);
      if (!seed.valid) {
        return res.status(400).send("<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Invalid Link</title></head><body><h2>This unsubscribe link is invalid or has expired.</h2></body></html>");
      }
      if (!confirmed) return res.send(confirmUnsubscribePage(token));
      try {
        const { applySeedUnsubscribe } = await import("../services/sfp-seed-authority");
        await applySeedUnsubscribe(seed.occurrenceId);
        return res.send("<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Unsubscribed</title></head><body style='font-family:Arial,sans-serif;max-width:600px;margin:60px auto;padding:0 16px;text-align:center;'><h2 style='color:#333;'>You have been unsubscribed.</h2><p style='color:#666;'>This was a seed test message. No prospect was affected.</p></body></html>");
      } catch {
        return res.status(500).send("<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Error</title></head><body><h2>An error occurred.</h2></body></html>");
      }
    }
    const result = verifyUnsubscribeToken(token);

    if (!result.valid) {
      return res.status(400).send(
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Invalid Link</title></head><body>" +
        "<h2>This unsubscribe link is invalid or has expired.</h2>" +
        "<p>If you wish to unsubscribe, please reply directly to any email you received and ask to be removed.</p>" +
        "</body></html>"
      );
    }

    if (!confirmed) return res.send(confirmUnsubscribePage(token));

      const { contactId, occurrenceId } = result;
      // Only the page above sends confirm=yes; a mail app's own button may send its fields in any form, or none.
      const method = req.body?.confirm === "yes" ? "confirmed_on_page" : "mail_app_button";

    try {
      const contact = await storage.getContact(contactId);
      // The way back is offered only on a link made for the address we hold now.
      const undo = unsubscribeTokenIsFor(token, contact?.email)
        ? `<a href='/email-preferences?t=${encodeURIComponent(token)}' style='color:#0a1f5c;'>Change your email choices</a>, or reply` : "Reply";
      const UNSUB_PAGE =
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Unsubscribed</title></head><body style='font-family:Arial,sans-serif;max-width:600px;margin:60px auto;padding:0 16px;text-align:center;'>" +
        "<h2 style='color:#333;'>You have been unsubscribed.</h2>" +
        "<p style='color:#666;'>You will no longer receive marketing emails from Liberty Bancard.</p>" +
        "<p style='color:#666;font-size:14px;'>Unsubscribed by mistake? " + `${undo} to any email we sent you.</p>` +
        "</body></html>";

      if (!contact) {
        return res.send(UNSUB_PAGE);
      }

      {
        const optOut = (eventKey: string) => applyConsentCommand({
          subject: { type: "contact", id: contactId },
          kind: "opt_out",
          channel: "email",
          purpose: "outreach",
          eventNamespace: "public_unsubscribe",
          eventKey,
          source: "campaign_unsubscribe",
          ipAddress: req.ip || req.socket?.remoteAddress || null,
          userAgent: req.headers["user-agent"] || null,
          evidence: { tokenVerified: true, source: "email_footer", method },
          details: { source: "email_footer", email: contact.email, method },
        });
        const occurrenceKey = `contact:${contactId}:occurrence:${occurrenceId}`;
        let outcome = await optOut(occurrenceKey);
        // The link was used before, but email has been allowed again since then. They are asking again, so record it again;
        // otherwise the page would say "unsubscribed" while nothing changed. Keyed by the last record, so a repeat adds nothing.
        if (outcome.duplicate && !(contact.optedOutEmail && contact.emailStatus === "opted_out")) {
          const [last] = await db.select({ id: consentAuditLogs.id }).from(consentAuditLogs)
            .where(eq(consentAuditLogs.contactId, contactId)).orderBy(desc(consentAuditLogs.id)).limit(1);
          outcome = await optOut(`${occurrenceKey}:after:${last?.id ?? 0}`);
        }

        if (outcome.applied) {
          // Write emailStatus + consentTier back to the contacts row so:
          //   1. evaluateContactability.deriveConsentTier() returns "opted_out"
          //   2. tests reading contact.consentTier directly see the update
          await db.update(contacts)
            .set({ emailStatus: "opted_out", consentTier: "opted_out" })
            .where(eq(contacts.id, contactId));

        await storage.createAuditLog({
          action: "contact_email_unsubscribed_via_link",
          entityType: "contact",
          entityId: contactId,
          actorType: "system",
          details: {
            source: "email_footer",
            contactId,
            email: contact.email,
          },
        });

        // Suppress New Lead auto-enrollment so the next hourly sweep won't re-enroll
        const { suppressNewLeadAutoEnrollmentForContact } = await import("../services/new-lead-enrollment-job");
        suppressNewLeadAutoEnrollmentForContact(contactId, "email_unsubscribe_link").catch((err: any) =>
          console.error("[unsubscribe] suppression error:", err?.message)
        );
        }
      }

      return res.send(UNSUB_PAGE);
    } catch (err: any) {
      console.error("[unsubscribe] error processing opt-out:", err?.message);
      return res.status(500).send(
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Error</title></head><body>" +
        "<h2>An error occurred.</h2>" +
        "<p>Please try again or reply directly to any email and ask to be removed.</p>" +
        "</body></html>"
      );
    }
  };
  app.get("/unsubscribe", handleUnsubscribe);
  app.post("/unsubscribe", handleUnsubscribe);

  // Only pass bounded campaign fields. The redirect destination is always selected by the server.
  app.post("/api/public/sfp-booking",publicLeadRateLimit,async(req,res)=>{
    if (measurementPolicy(req)!=="blocked" && req.get("sec-fetch-site")==="same-origin" && req.get("X-SFP-Consent")==="marketing") {
      try {
        const {bookingHandoff}=await import("../services/sfp-direct");
        await bookingHandoff(evidencePool,req.get("X-Liberty-Booking-Ref")||"");
      } catch { console.warn("[SFP] booking attribution unavailable"); }
    }
    res.sendStatus(204);
  });
  app.get("/sfp-statement.js",(_req,res)=>res.type("application/javascript").send(`
      if (location.pathname === "/upload-statement" && /^#sfp=[A-Za-z0-9_-]{24}$/.test(location.hash)) {
        const ref = location.hash.slice(5);
        history.replaceState(history.state, "", location.pathname + location.search);
        Object.defineProperty(window, "__sfpStatement", {value:ref,configurable:true});
      }
  `));

  app.get("/sfp-booking.js",(_req,res)=>res.type("application/javascript").send(`
    (async()=>{
      const ref=location.hash.slice(5);
      history.replaceState(null,"",location.pathname+location.search);
      const next=new URL(document.getElementById("schedule").href);
      try {
        if(navigator.doNotTrack!=="1" && !navigator.globalPrivacyControl &&
          ["all","custom"].includes(localStorage.getItem("lb_cookie_consent")) &&
          JSON.parse(localStorage.getItem("lb_cookie_prefs")||"{}").marketing===true){
          const query=new URLSearchParams(location.search);
          for(const name of ["utm_source","utm_medium","utm_campaign"]) next.searchParams.set(name,query.get(name));
          if(/^[a-zA-Z0-9_-]{24}$/.test(ref)) await fetch("/api/public/sfp-booking",{method:"POST",headers:{"X-SFP-Consent":"marketing","X-Liberty-Booking-Ref":ref},signal:AbortSignal.timeout(2000)});
        }
      } catch {}
      location.replace(next.href);
    })();
  `));
  app.get("/book", async (_req, res) => {
    const { resolveSalesBooking } = await import("../services/message-cta-contract");
    const target = resolveSalesBooking(process.env);
    res.set("Cache-Control", "no-store");
    if (!target.available) {
      return res.status(503).type("html").send(
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
        "<meta name=\"robots\" content=\"noindex\"><title>Booking unavailable | Liberty Bancard</title></head><body style=\"font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;\">" +
        "<h1>Online booking is unavailable right now</h1><p>Reply to the email you received, or call 786-375-9726, and we will find a time.</p></body></html>",
      );
    }
    const q=_req.query;
    if(q.utm_source==="sfp" && q.utm_medium==="email" && typeof q.utm_campaign==="string" && /^[a-z0-9_-]{1,75}$/.test(q.utm_campaign)){
      const url=target.widgetUrl.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;");
      res.set("Referrer-Policy","no-referrer");
      return res.type("html").send(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Liberty Bancard | Book a call</title></head><body><a id="schedule" href="${url}">Continue to Liberty Bancard scheduling</a><script src="/sfp-booking.js"></script></body></html>`);
    }
    // Keep where the visitor came from. Only known campaign fields with a safe shape are passed on, never anything else.
    const next=new URL(target.widgetUrl);
    const text=(key:string)=>typeof q[key]==="string" ? q[key] as string : "";
    for(const key of ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"]){
      const value=campaignLinkValue(key,text(key),text("utm_source"),text("utm_medium"));
      if(value) next.searchParams.set(key,value);
    }
    for(const key of ["gclid","gbraid","wbraid"]) if(/^[A-Za-z0-9_-]{1,500}$/.test(text(key))) next.searchParams.set(key,text(key));
    if(/^btk_[a-z0-9_]{1,40}$/.test(text("btk"))) next.searchParams.set("btk",text("btk"));
    if(/^[a-z0-9_-]{1,60}$/i.test(text("cta_loc"))) next.searchParams.set("cta_loc",text("cta_loc"));
    if(publicTrackingContext(text("landing_page"))) next.searchParams.set("landing_page",text("landing_page"));
    return res.redirect(302, next.href);
  });

}
