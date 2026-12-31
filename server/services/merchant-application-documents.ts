/**
 * Documents an applicant adds to their own merchant application.
 *
 * Bytes go to the existing encrypted protected-object store and each file is an ordinary `documents` row, so staff read
 * it with the same access checks as every other document. Which application a file came in with is kept as an audit entry
 * written with the document, so no table changes are needed.
 *
 * Before submitting, an applicant proves who they are with the draft token already in their browser. Submitting ends that
 * token; from then on only a signed link works, and it only opens the upload page for one application. Neither can
 * download a file: the applicant sees names and types only.
 */
import crypto from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { auditLogs, documents, merchantApplications, onboardingChecklistItems, protectedObjects } from "@shared/schema";
import { MAX_APPLICATION_DOCUMENTS, merchantUploadType } from "@shared/merchant-upload";
import { ConflictError, NotFoundError, ValidationError, verifyDraftToken } from "./merchant-application-service";
import { putProtectedObject } from "./protected-object";

export const DOCUMENT_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const ADDED = "merchant_application_document_added";
/** Voided checks and bank details are still needed after approval, so only closed applications refuse files. */
const OPEN_STATUSES = new Set(["draft", "in_progress", "submitted", "under_review", "approved"]);
const CHECKLIST_KEY: Record<string, string> = { "Voided Check": "voided_check", "Photo ID": "government_id" };

export interface ApplicationDocumentView { id: number; fileName: string; category: string; addedAt: string | null }
type Application = typeof merchantApplications.$inferSelect;

function sign(value: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set. Application document links cannot be signed.");
  return crypto.createHmac("sha256", secret).update(`application-documents:v1:${value}`).digest("base64url");
}

/** `<application id>.<expiry in seconds>.<signature>` */
export function createApplicationDocumentLink(applicationId: number, now = Date.now()): string {
  const value = `${applicationId}.${Math.floor((now + DOCUMENT_LINK_TTL_MS) / 1000)}`;
  return `${value}.${sign(value)}`;
}

/** The token sits after `#`, so it is never sent to a server log, an ad pixel or another site. */
export function applicationDocumentUrl(applicationId: number): string {
  return `${process.env.APP_URL || "https://libertybancard.com"}/application-documents#${createApplicationDocumentLink(applicationId)}`;
}

export function readApplicationDocumentLink(token: string, now = Date.now()): number | null {
  const match = /^(\d{1,9})\.(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const expected = Buffer.from(sign(`${match[1]}.${match[2]}`));
  if (!crypto.timingSafeEqual(expected, Buffer.from(match[3]))) return null;
  return Number(match[2]) * 1000 > now ? Number(match[1]) : null;
}

/** One answer for every failure, so a guess learns nothing. */
export async function authorizeApplicationDocuments(applicationId: number, proof: { draftToken?: string; link?: string }): Promise<Application> {
  if (!Number.isInteger(applicationId) || applicationId <= 0) throw new NotFoundError();
  const [row] = await db.select().from(merchantApplications).where(eq(merchantApplications.id, applicationId)).limit(1);
  const allowed = !!row && (proof.link
    ? readApplicationDocumentLink(proof.link) === applicationId
    : verifyDraftToken(proof.draftToken ?? "", row));
  if (!row || !allowed || !OPEN_STATUSES.has(String(row.status))) throw new NotFoundError();
  return row;
}

async function applicationDocumentIds(applicationId: number, executor: Pick<typeof db, "select"> = db): Promise<number[]> {
  const rows = await executor.select({ details: auditLogs.details }).from(auditLogs)
    .where(and(eq(auditLogs.entityType, "merchant_application"), eq(auditLogs.entityId, applicationId), eq(auditLogs.action, ADDED)));
  return rows.map((r) => Number((r.details as { documentId?: unknown } | null)?.documentId)).filter((id) => Number.isInteger(id) && id > 0);
}

export async function listApplicationDocuments(applicationId: number): Promise<ApplicationDocumentView[]> {
  const ids = await applicationDocumentIds(applicationId);
  if (ids.length === 0) return [];
  const rows = await db.select({ id: documents.id, fileName: documents.fileName, category: documents.category, createdAt: documents.createdAt })
    .from(documents).where(inArray(documents.id, ids)).orderBy(asc(documents.id));
  return rows.map((r) => ({ id: r.id, fileName: r.fileName, category: r.category ?? "Other", addedAt: r.createdAt?.toISOString() ?? null }));
}

export async function addApplicationDocument(
  application: Application,
  file: { bytes: Buffer; mimeType: string; fileName: string },
  category: unknown,
): Promise<ApplicationDocumentView[]> {
  const type = merchantUploadType(category);
  if (!type) throw new ValidationError("Choose what this file is.", "category");
  const fileName = file.fileName.replace(/[\u0000-\u001f\u007f\\/]/g, "_").slice(0, 180) || "document";
  const checksum = crypto.createHash("sha256").update(file.bytes).digest("hex");
  await db.transaction(async (tx) => {
    // One upload at a time per application, so files sent together cannot pass the limit or be stored twice.
    const [current] = await tx.select({ status: merchantApplications.status }).from(merchantApplications)
      .where(eq(merchantApplications.id, application.id)).for("update");
    if (!current || !OPEN_STATUSES.has(String(current.status))) throw new NotFoundError();
    const ids = await applicationDocumentIds(application.id, tx);
    const held = ids.length === 0 ? [] : await tx.select({ category: documents.category, checksum: protectedObjects.checksumSha256 })
      .from(documents).leftJoin(protectedObjects, sql`${protectedObjects.objectRef}::text = ${documents.storageKey}`).where(inArray(documents.id, ids));
    // A retry after a lost reply sends the same file again. Only the same contents count: banks reuse file names every month.
    if (held.some((d) => d.checksum === checksum && d.category === category)) return;
    if (held.length >= MAX_APPLICATION_DOCUMENTS) {
      throw new ConflictError(`You can add up to ${MAX_APPLICATION_DOCUMENTS} files. Contact us if you need to add more.`, "too_many_documents");
    }
    // Held as internal until the application has a contact; attachApplicationDocuments then moves it to that contact.
    const object = await putProtectedObject({ bytes: file.bytes, mimeType: file.mimeType, fileName, tenantScope: "internal" }, tx);
    const [doc] = await tx.insert(documents).values({
      type, category: String(category), fileName, fileSize: file.bytes.length, mimeType: file.mimeType,
      uploadedBy: "Applicant", storageKey: object.objectRef, accessScope: "internal", status: "pending",
    }).returning({ id: documents.id });
    await storage.createAuditLog({
      action: ADDED, entityType: "merchant_application", entityId: application.id, actorType: "user",
      details: { documentId: doc.id, category: String(category) },
    }, tx);
  });
  await attachApplicationDocuments(application.id);
  return listApplicationDocuments(application.id);
}

/** Gives the application's files to its contact once there is one. Safe to repeat. */
export async function attachApplicationDocuments(applicationId: number): Promise<number> {
  const ids = await applicationDocumentIds(applicationId);
  if (ids.length === 0) return 0;
  return db.transaction(async (tx) => {
    const [app] = await tx.select({ contactId: merchantApplications.contactId, dealId: merchantApplications.dealId })
      .from(merchantApplications).where(eq(merchantApplications.id, applicationId)).limit(1);
    if (!app?.contactId) return 0;
    const waiting = await tx.select({ id: documents.id, storageKey: documents.storageKey, category: documents.category })
      .from(documents).where(and(inArray(documents.id, ids), isNull(documents.contactId))).for("update");
    for (const doc of waiting) {
      // The stored file and its record change owner together, or the file could no longer be opened.
      await tx.update(protectedObjects).set({ tenantScope: `contact:${app.contactId}` })
        .where(and(sql`${protectedObjects.objectRef}::text = ${doc.storageKey}`, eq(protectedObjects.tenantScope, "internal")));
      await tx.update(documents).set({ contactId: app.contactId, dealId: app.dealId }).where(eq(documents.id, doc.id));
      const itemKey = CHECKLIST_KEY[doc.category ?? ""];
      if (itemKey && app.dealId) {
        await tx.update(onboardingChecklistItems).set({ status: "received", documentId: doc.id, updatedAt: new Date() })
          .where(and(eq(onboardingChecklistItems.dealId, app.dealId), eq(onboardingChecklistItems.itemKey, itemKey),
            inArray(onboardingChecklistItems.status, ["not_requested", "requested"])));
      }
    }
    return waiting.length;
  });
}

/** The upload page for the newest open application on a deal, for messages that ask for documents. */
export async function documentUrlForDeal(dealId: number): Promise<string | null> {
  const [app] = await db.select({ id: merchantApplications.id }).from(merchantApplications)
    .where(and(eq(merchantApplications.dealId, dealId), inArray(merchantApplications.status, Array.from(OPEN_STATUSES))))
    .orderBy(sql`${merchantApplications.id} DESC`).limit(1);
  return app ? applicationDocumentUrl(app.id) : null;
}
