/**
 * Statement Review Routes — /api/statement-reviews/*
 *
 * Analyst workflow for processing statement reviews:
 * received → in_review → ai_analyzed → reviewed → complete (draft-only)
 */
import type { Express } from "express";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import {
  createStatementReview,
  getStatementReviews,
  getStatementReview,
  updateStatementReview,
} from "../storage/inbox";
import { z } from "zod";
import { FIRST_PARTY_BOOK_URL, resolveSalesBooking } from "../services/message-cta-contract";
import { serverError } from "../utils/server-error";

import { authorizeContactAccess, authorizeDealAccess } from "../services/crm-object-access";
import { formatMoney } from "@shared/crm-format";
import { resolveStatementRequestByDocument } from "../services/statement-request-link";

const DRAFT_STATUSES = ["received", "in_review", "ai_analyzed", "reviewed", "complete"] as const;
const TRANSITIONS: Record<string, readonly string[]> = {
  received: ["in_review"],
  in_review: ["ai_analyzed"],
  ai_analyzed: ["reviewed"],
  reviewed: ["complete"],
  complete: [],
  // Retained only to read historic records; no new "sent" assertion is allowed.
  follow_up_sent: [],
};

async function authorizeReview(req: any, res: any, review: any, exact = false) {
  if (!review) {
    res.status(404).json({ message: "Statement review not found" });
    return false;
  }
  if (!review.contactId) {
    res.status(404).json({ message: "Statement review has no linked contact" });
    return false;
  }
  const contact = await authorizeContactAccess(req, res, review.contactId, { exactAssignment: exact });
  if (!contact) return false;
  if (review.dealId) {
    const deal = await authorizeDealAccess(req, res, review.dealId, { exactAssignment: exact });
    if (!deal || deal.contactId !== review.contactId) {
      if (deal) res.status(409).json({ message: "Review deal/contact relationship is inconsistent" });
      return false;
    }
  }
  if (review.documentId) {
    const doc = await storage.getDocumentById(review.documentId);
    if (!doc || (doc.contactId && doc.contactId !== review.contactId) || (review.dealId && doc.dealId && doc.dealId !== review.dealId)) {
      res.status(409).json({ message: "Review document relationship is inconsistent" });
      return false;
    }
  }
  return contact;
}

function buildFollowUpDraft(params: {
  contactName: string;
  companyName: string;
  processor?: string;
  savings?: { amount: string; currency: string; period: "annual" | "monthly" };
}): string {
  const { contactName, companyName, processor, savings } = params;
  const firstName = contactName.split(" ")[0] || "there";
  const processorInfo = processor ? ` (currently with ${processor})` : "";
  const savingsText = savings
    ? `Our estimate shows possible savings of ${formatMoney(savings.amount, { currency: savings.currency })} a ${savings.period === "annual" ? "year" : "month"}.`
    : "We have prepared a review draft for your discussion.";

  const bookingLine = resolveSalesBooking(process.env).available
    ? `Book a time that works for you: ${FIRST_PARTY_BOOK_URL}`
    : "Reply to this email with a time that works for you and we will confirm it.";

  return `Hi ${firstName},

Thank you for submitting your processing statement${processorInfo}. Our team has completed a review draft for ${companyName || "your business"}.

${savingsText}

Next step: Let's connect for a call to walk through the review and answer any questions.

${bookingLine}

There's no obligation — just a chance to discuss the review.

Best,
Liberty Bancard Team`;
}

export function registerStatementReviewRoutes(app: Express) {
  // CRO-02 observation moved to the CRO02_OBSERVATION BullMQ job — not on HTTP requests.
  // GET /api/statement-reviews — list all reviews
  app.get("/api/statement-reviews", isDashboardUser, async (req, res) => {
    try {
      const allReviews = await getStatementReviews();
      const visible = await Promise.all(allReviews.map(async (review) =>
        (await authorizeReview(req, { status: () => ({ json: () => undefined }) } as any, review)) ? review : null,
      ));
      const reviews = visible.filter(Boolean) as typeof allReviews;

      // Enrich with contact and document info
      const enriched = await Promise.all(
        reviews.map(async (r) => {
          let contactName = "";
          let companyName = "";
          let documentName = "";
          const relatedData: Record<string, "ok" | "missing" | "unavailable"> = {};

          if (r.contactId) {
            try {
              const c = await storage.getContact(r.contactId);
              if (c) {
                contactName = [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || "";
                companyName = c.companyName || "";
                relatedData.contact = "ok";
              } else {
                relatedData.contact = "missing";
              }
            } catch { relatedData.contact = "unavailable"; }
          }

          if (r.documentId) {
            try {
              const doc = await storage.getDocumentById(r.documentId);
              if (doc) {
                documentName = doc.fileName;
                relatedData.document = "ok";
              } else relatedData.document = "missing";
            } catch { relatedData.document = "unavailable"; }
          }

          // The two figures a reviewer sorts by. Null means nobody has recorded them on the deal yet.
          const deal = r.dealId ? await storage.getDeal(r.dealId).catch(() => undefined) : undefined;
          return { ...r, contactName, companyName, documentName, relatedData, monthlyVolume: deal?.totalVolume ?? null, effectiveRate: deal?.effectiveRate ?? null };
        })
      );

      res.json(enriched);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/statement-reviews/:id/request — the retained website request that produced this review's document.
  // Website requests are managed by administrators and managers, so the same roles resolve the link. The link is derived only from
  // the recorded upload command for the review's own document; no name, contact or time match is ever used.
  app.get("/api/statement-reviews/:id/request", requireRole("admin", "manager"), async (req, res) => {
    try {
      const reviewId = typeof req.params.id === "string" && /^[1-9]\d{0,9}$/.test(req.params.id) ? Number(req.params.id) : NaN;
      if (!Number.isSafeInteger(reviewId) || reviewId > 2147483647) return res.status(400).json({ message: "Invalid review id" });
      const review = await getStatementReview(reviewId);
      // authorizeReview answers 404 itself for a missing review; short-circuiting on !review would leave the request hanging.
      if (!await authorizeReview(req, res, review)) return;
      if (!review) return; // authorizeReview owns the missing-record 404 above.
      res.setHeader("Cache-Control", "no-store");
      return res.json(await resolveStatementRequestByDocument(review.documentId ?? null));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/statement-documents/:documentId/request — the same recorded-command resolution for a retained document that
  // has NO analyst review yet (the website request's own file link). Admin/manager only, read-only, exact or an honest reason.
  app.get("/api/statement-documents/:documentId/request", requireRole("admin", "manager"), async (req, res) => {
    try {
      const documentId = typeof req.params.documentId === "string" && /^[1-9]\d{0,9}$/.test(req.params.documentId) ? Number(req.params.documentId) : NaN;
      if (!Number.isSafeInteger(documentId) || documentId > 2147483647) return res.status(400).json({ message: "Invalid document id" });
      res.setHeader("Cache-Control", "no-store");
      return res.json(await resolveStatementRequestByDocument(documentId));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/statement-reviews/:id — single review
  app.get("/api/statement-reviews/:id", isDashboardUser, async (req, res) => {
    try {
      const review = await getStatementReview(Number(req.params.id));
      if (!await authorizeReview(req, res, review)) return;
      if (!review) return; // authorizeReview owns the missing-record 404 above.

      let contactName = "";
      let companyName = "";
      let documentName = "";
      let deal: any = null;
      const relatedData: Record<string, "ok" | "missing" | "unavailable"> = {};

      if (review.contactId) {
        try {
          const c = await storage.getContact(review.contactId);
          if (c) {
            contactName = [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || "";
            companyName = c.companyName || "";
            relatedData.contact = "ok";
          } else {
            relatedData.contact = "missing";
          }
        } catch { relatedData.contact = "unavailable"; }
      }

      if (review.documentId) {
        try {
          const doc = await storage.getDocumentById(review.documentId);
          if (doc) {
            documentName = doc.fileName;
            relatedData.document = "ok";
          } else relatedData.document = "missing";
        } catch { relatedData.document = "unavailable"; }
      }

      if (review.dealId) {
        try {
          const rawDeal = await storage.getDeal(review.dealId);
          if (rawDeal) {
            // REV-05A: mask raw MID from deal before returning to the client.
            // Full MIDs are available only via dedicated receipted endpoints.
            const { serializeDeal } = await import("../utils/mask-mid");
            deal = serializeDeal(rawDeal as any);
            relatedData.deal = "ok";
          } else {
            relatedData.deal = "missing";
          }
        } catch { relatedData.deal = "unavailable"; }
      }

      res.json({ ...review, contactName, companyName, documentName, deal, relatedData });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // PATCH is an analyst-owned, optimistic-concurrency controlled draft workflow.
  app.patch("/api/statement-reviews/:id", requireRole("admin", "manager", "agent"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const user = req.user as any;

      const updateSchema = z.object({
        status: z.enum(DRAFT_STATUSES).optional(),
        analystNotes: z.string().max(10000).optional(),
        savingsEstimateOverride: z.string().regex(/^\d+(?:\.\d{1,2})?$/).optional(),
        followUpDraft: z.string().max(20000).optional(),
        version: z.number().int().nonnegative(),
      });

      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.issues[0].message });
      }

      const existing = await getStatementReview(id);
      // authorizeReview answers 404 itself for a missing review; short-circuiting on !existing would leave the request hanging.
      if (!await authorizeReview(req, res, existing, true)) return;
      if (!existing) return; // authorizeReview owns the missing-record 404 above.
      if (parsed.data.version !== existing.version) {
        return res.status(409).json({ code: "STATEMENT_REVIEW_VERSION_CONFLICT", currentVersion: existing.version });
      }
      const existingStatus = existing.status ?? "received";
      if (parsed.data.status && !TRANSITIONS[existingStatus]?.includes(parsed.data.status)) {
        return res.status(409).json({ message: "Invalid statement review status transition" });
      }

      const updates: Record<string, any> = { ...parsed.data };
      delete updates.version;

      // Auto-set analystName from user if assigning analyst without a name
      const actorId = String(user?.id || "");
      const actorName = user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : user?.email || "Unknown";
      if (existing.analystId && existing.analystId !== actorId && user?.role === "agent") {
        return res.status(403).json({ message: "Review is assigned to another analyst" });
      }
      updates.analystId = existing.analystId || actorId;
      updates.analystName = existing.analystName || actorName;

      // Auto-set reviewedAt when marking reviewed
      if (updates.status === "reviewed" && !existing.reviewedAt) {
        updates.reviewedAt = new Date();
      }

      if (updates.savingsEstimateOverride !== undefined) {
        if (!existing.documentId || !existing.aiSummary) {
          return res.status(409).json({ message: "Savings override requires an analyzed statement document as evidence" });
        }
        updates.savingsEvidence = {
          documentId: existing.documentId,
          aiSummaryRecordedAt: existing.updatedAt,
          overriddenBy: actorId,
          amount: updates.savingsEstimateOverride,
          currency: "USD",
          period: "annual",
        };
      }

      const updated = await updateStatementReview(id, updates, existing.version);
      if (!updated) return res.status(409).json({ code: "STATEMENT_REVIEW_VERSION_CONFLICT" });

      // Audit log every status change
      await storage.createAuditLog({
        userId: String(user?.id || ""),
        action: "statement_review_updated",
        entityType: "statement_review",
        entityId: id,
        actorType: "user",
        actorId: String(user?.id || ""),
        details: {
          from: existing.status,
          to: updates.status || existing.status,
          changes: Object.keys(parsed.data),
        },
      });

      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // POST /api/statement-reviews/:id/follow-up-draft — generate merchant-facing summary draft
  app.post("/api/statement-reviews/:id/follow-up-draft", isDashboardUser, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const review = await getStatementReview(id);
      // authorizeReview answers 404 itself for a missing review; short-circuiting on !review would leave the request hanging.
      if (!await authorizeReview(req, res, review, true)) return;
      if (!review) return; // authorizeReview owns the missing-record 404 above.

      let contactName = "";
      let companyName = "";

      if (review.contactId) {
        try {
          const c = await storage.getContact(review.contactId);
          if (c) {
            contactName = [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || "";
            companyName = c.companyName || "";
          }
        } catch { /* ignore */ }
      }

      // Unstructured AI values are not evidence for merchant-facing claims.
      const aiSummary = review.aiSummary as any;
      const processor = aiSummary?.processor || aiSummary?.current?.processor || "";
      const evidence = review.savingsEvidence as any;
      const savings = evidence?.documentId === review.documentId
        && typeof evidence.amount === "string"
        && /^\d+(?:\.\d{1,2})?$/.test(evidence.amount)
        && typeof evidence.currency === "string"
        && (evidence.period === "annual" || evidence.period === "monthly")
        ? { amount: evidence.amount, currency: evidence.currency, period: evidence.period }
        : undefined;

      const draft = buildFollowUpDraft({
        contactName,
        companyName,
        processor: processor ? String(processor) : undefined,
        savings,
      });

      // Persist draft on the review record
      const updated = await updateStatementReview(id, { followUpDraft: draft }, review.version);
      if (!updated) return res.status(409).json({ code: "STATEMENT_REVIEW_VERSION_CONFLICT" });

      const user = req.user as any;
      await storage.createAuditLog({
        userId: String(user?.id || ""),
        action: "statement_review_follow_up_draft_generated",
        entityType: "statement_review",
        entityId: id,
        actorType: "user",
        actorId: String(user?.id || ""),
        details: { contactId: review.contactId, dealId: review.dealId },
      });

      res.json({ draft, review: updated });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // POST /api/statement-reviews — create a review (normally auto-created on upload)
  app.post("/api/statement-reviews", requireRole("admin", "manager"), async (req, res) => {
    try {
      const schema = z.object({
        documentId: z.number().int().positive().optional(),
        contactId: z.number().int().positive().optional(),
        dealId: z.number().int().positive().optional(),
        createCommandKey: z.string().min(16).max(200),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });

      if (!parsed.data.documentId && !parsed.data.contactId) return res.status(400).json({ message: "documentId or contactId is required" });
      const doc = parsed.data.documentId ? await storage.getDocumentById(parsed.data.documentId) : undefined;
      if (parsed.data.documentId && !doc) return res.status(404).json({ message: "Statement document not found" });
      const contactId = doc ? doc.contactId : parsed.data.contactId;
      if (doc?.dealId && parsed.data.dealId && doc.dealId!==parsed.data.dealId) return res.status(409).json({message:"Statement deal mismatch"});
      if (!contactId) return res.status(409).json({message:"Link the statement to a contact before review"});
      if (!await authorizeContactAccess(req, res, contactId, { exactAssignment: true })) return;
      const dealId = doc?.dealId ?? parsed.data.dealId;
      if (parsed.data.contactId && parsed.data.contactId !== contactId) return res.status(409).json({ message: "Document does not belong to contact" });
      if (dealId) {
        const deal = await authorizeDealAccess(req, res, dealId, { exactAssignment: true });
        if (!deal) return;
        if (deal.contactId !== contactId || (doc?.dealId && doc.dealId !== dealId)) return res.status(409).json({ message: "Deal does not belong to contact/document" });
      }
      if (doc && !await (await import("../services/task-evidence")).retainedStatement(doc,true))
        return res.status(409).json({message:"The original file is unavailable. Verify the upload before review."});
      const review = await createStatementReview({
        documentId: parsed.data.documentId,
        contactId,
        dealId: dealId ?? null,
        createCommandKey: parsed.data.createCommandKey,
        status: "received",
      });

      res.status(201).json(review);
    } catch (err: any) {
      if (err.code==="STATEMENT_COMMAND_CONFLICT") return res.status(409).json({message:"Command or document already belongs to another review."});
      serverError(res, err);
    }
  });
}
