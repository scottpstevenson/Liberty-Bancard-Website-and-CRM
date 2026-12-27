/**
 * Local completion of a claimed partner-application (or affiliate-signup) occurrence.
 *
 * Every step is idempotent and uses the existing authorities: the contact writer with the partner source contract
 * (`website_form|partner_application`, event key derived from the occurrence), a command-keyed review notification, and
 * the inbound request orchestrator. Because the steps are repeatable, a replay of a partially completed occurrence
 * resumes the missing work once instead of telling the applicant to resubmit. No provider call is made here: the
 * contact writer records durable provider work, and the receipt owner decides whether any email is ever sent.
 */
import { crmChangesBlocked } from "./crm-protection";
import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db, pool } from "../db";
import { inboundRequests, notifications } from "@shared/schema";
import { storage } from "../storage";
import { createContactLocalFirst, upsertContactSourceEvent } from "./contact-writer";
import { ensurePartnerCredential } from "./partner-account";
import { applyConsentCommand } from "./consent-authority";
import { getApplicationForOccurrence } from "./partner-application";
import { PARTNER_PATH_LABEL } from "@shared/partner-public-content";
import { orchestrateInboundRequest, setInboundRequestLifecycle } from "./inbound-request-authority";
import type { InboundRequest } from "@shared/schema";
import { describeAckReceiptState } from "./inbound-acknowledgement";
import { resolveReviewAssignment, reviewMetadata } from "./inbound-review-policy";
import { stampFromAssignment } from "./review-ownership";
import { markIfStaffTest } from "./staff-test-records";
import { logOperationalDiagnostic } from "../utils/server-error";
import { recoverPartnerIntroductions } from "./partner-introductions";

export interface PartnerApplicationSubject {
  id: number;
  email: string;
  phone?: string | null;
  contactName?: string | null;
  companyName?: string | null;
  partnerType?: string | null;
  affiliateCode?: string | null;
}

export interface LocalCompletion {
  localContactId: number | null;
  contactRecorded: boolean;
  reviewNotified: boolean;
  emailReceipt: "queued" | "not_enabled";
}

function splitName(full: string | null | undefined): { firstName: string; lastName: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

/**
 * Serializes every local-completion pass for one occurrence (request path, replay and background recovery), so two
 * passes can never interleave their contact/notification steps. The lock is transaction-scoped on its own connection.
 */
async function withOccurrenceLock<T>(requestId: string, fn: () => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"partner-application:" + requestId}))`);
    return fn();
  });
}

export async function completePartnerApplicationLocal(
  inbound: Pick<InboundRequest, "id" | "sourceReceivedAt">,
  partner: PartnerApplicationSubject,
  variant: "partner" | "affiliate",
): Promise<LocalCompletion> {
  return withOccurrenceLock(inbound.id, () => completeLocked(inbound, partner, variant));
}

async function completeLocked(
  inbound: Pick<InboundRequest, "id" | "sourceReceivedAt">,
  partner: PartnerApplicationSubject,
  variant: "partner" | "affiliate",
): Promise<LocalCompletion> {
  const email = partner.email.trim().toLowerCase();
  const provenance = {
    sourceCategory: "website_form",
    sourceType: "partner_application",
    eventKey: `form:partner_application:${inbound.id}`,
  };

  let localContactId: number | null = null;
  let contactRecorded = false;
  try {
    const existing = await storage.getContactByEmail(email);
    if (existing) {
      // The same mailbox is the same contact: link it without modifying it, and append THIS occurrence's source
      // evidence (idempotent on the occurrence key) so the contact's history shows the application.
      await upsertContactSourceEvent({
        contactId: existing.id,
        provenance: { ...provenance, actorType: "system", metadata: { partnerId: partner.id, variant, via: "existing_contact" } },
      });
      localContactId = existing.id;
    } else {
      const { firstName, lastName } = splitName(partner.contactName);
      const created = await createContactLocalFirst({
        firstName,
        lastName,
        email,
        phone: partner.phone ?? "",
        companyName: partner.companyName || undefined,
        status: "Active",
        tags: variant === "affiliate" ? ["src_website", "affiliate"] : ["src_website", "iso_partner_application", partner.partnerType ?? "referral"],
      }, undefined, provenance);
      localContactId = created?.id ?? null;
    }
    contactRecorded = localContactId != null;
  } catch (err) {
    logOperationalDiagnostic("partner_application_sync", err, "contact_create_failed", { partnerId: partner.id });
  }

  // The application's own optional marketing box is the only marketing consent this routine can record, and only as
  // evidence of what the person ticked against the disclosure they were shown. Application-contact permission is not
  // marketing consent, and nothing here starts any send. The effective time is the application's acceptance time, so a
  // replay records the same fact (the event key is the occurrence).
  const application = variant === "partner" ? await getApplicationForOccurrence(inbound.id).catch(() => null) : null;
  if (localContactId && application?.marketingOptIn && application.marketingDisclosureId) {
    try {
      await applyConsentCommand({
        subject: { type: "contact", id: localContactId },
        kind: "opt_in",
        channel: "email",
        purpose: "outreach",
        eventNamespace: "partner_application",
        eventKey: `partner_application:${inbound.id}:email`,
        source: "website_form",
        effectiveAt: application.consentAcceptedAt,
        evidence: { inboundRequestId: inbound.id, disclosureId: application.marketingDisclosureId, surface: "partner_application" },
        details: { partnerId: partner.id, applicationId: application.id },
      });
    } catch (err) {
      logOperationalDiagnostic("partner_application_consent", err, "marketing_consent_record_failed", { partnerId: partner.id });
      contactRecorded = false;
    }
  }

  const assignment = await resolveReviewAssignment("partner_application_request", inbound.sourceReceivedAt ?? new Date());
  // The request itself carries the owner and deadline staff work from (guarded: an existing owner is never replaced).
  // The notification metadata below is only the display copy of the same decision.
  await stampFromAssignment(inbound.id, assignment).catch((err) => logOperationalDiagnostic("partner_application_review", err, "owner_stamp_failed", { partnerId: partner.id }));
  // An explicitly labelled staff test keeps its history but stays out of production application lists and queues.
  if (application) {
    await markIfStaffTest("applications", application.id, { texts: [partner.companyName, partner.contactName, JSON.stringify(application.answers ?? {})] });
  }
  const label = (partner.companyName || partner.contactName || "A new applicant").toString().trim().slice(0, 120);
  let reviewNotified = false;
  let emailReceipt: "queued" | "not_enabled" = "not_enabled";
  try {
    // Repeatable: the notification is command-keyed, so a pass after a crash reuses the one already written.
    const commandKey = `inbound:${inbound.id}:review-notification`;
    const [priorNotification] = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.commandKey, commandKey)).limit(1);
    const notification = priorNotification ?? await storage.createNotification({
      channel: "internal",
      title: variant === "affiliate" ? "New affiliate signup to review" : "New partner application to review",
      message: variant === "affiliate"
        ? `${label} signed up as an affiliate.`
        : `${label} applied as ${application ? PARTNER_PATH_LABEL[application.path as "referral" | "sales_agent"].toLowerCase() : (partner.partnerType ?? "referral").replace(/_/g, " ")}.`,
      type: "alert",
      inboundRequestId: inbound.id,
      commandKey,
      metadata: {
        partnerId: partner.id,
        link: "/dashboard/referral-program",
        eventType: "partner_application_received",
        audienceRoles: ["admin"],
        ...reviewMetadata(assignment),
      },
    } as any);
    const orchestrated = await orchestrateInboundRequest({ requestId: inbound.id, contactId: localContactId, notificationId: notification.id });
    reviewNotified = orchestrated.lifecycleState !== "review_required";
    emailReceipt = await describeAckReceiptState(inbound.id);
  } catch (err) {
    logOperationalDiagnostic("partner_application_review", err, "review_notification_failed", { partnerId: partner.id });
    await setInboundRequestLifecycle(inbound.id, "review_required", "REVIEW_NOTIFICATION_FAILED").catch(() => undefined);
  }
  if (!contactRecorded) {
    // Truthful and resumable: the contact record is missing, so the occurrence stays visible for review/resume.
    await setInboundRequestLifecycle(inbound.id, "review_required", "CONTACT_RECORD_FAILED").catch(() => undefined);
  }
  return { localContactId, contactRecorded, reviewNotified: reviewNotified && contactRecorded, emailReceipt };
}

/** An occurrence that has captured no mailbox is given this long before it is declared to have created no account. */
export const UNBOUND_OCCURRENCE_GRACE_MS = 60_000;

/**
 * Finish the missing local work of an occurrence from what was durably recorded.
 *
 * The account is found only through the occurrence's captured mailbox, which is written in the same transaction as the
 * account. A captured mailbox therefore proves an account exists (and resumes it); no captured mailbox proves none was
 * created. Within the grace period an unbound occurrence may still be executing, so it is reported as in progress
 * rather than failed.
 */
export async function resumePartnerApplication(
  request: Pick<InboundRequest, "id" | "lifecycleState" | "submittedEmail" | "sourceReceivedAt"> & { createdAt?: Date | null },
  variant: "partner" | "affiliate",
  now: Date = new Date(),
): Promise<{ failed?: string; state?: string }> {
  if (!["claimed", "processing", "review_required"].includes(String(request.lifecycleState))) return {};
  const email = request.submittedEmail?.trim().toLowerCase();
  if (!email) {
    const startedAt = (request.createdAt ?? request.sourceReceivedAt ?? now).getTime();
    if (now.getTime() - startedAt < UNBOUND_OCCURRENCE_GRACE_MS) return { state: String(request.lifecycleState) };
    await setInboundRequestLifecycle(request.id, "failed", "PARTIAL_INTAKE_NO_ACCOUNT");
    return { failed: "PARTIAL_INTAKE_NO_ACCOUNT" };
  }
  // An application-backed occurrence finds its partner through the application row; a legacy occurrence (created before
  // applications existed) falls back to the captured mailbox.
  const application = await getApplicationForOccurrence(request.id);
  const partner = application
    ? (await storage.getPartner(application.partnerId)) ?? undefined
    : await storage.getPartnerByEmail(email);
  if (!partner) {
    // Cannot happen for an occurrence bound by account creation; surface it instead of guessing.
    await setInboundRequestLifecycle(request.id, "failed", "BOUND_ACCOUNT_MISSING");
    return { failed: "BOUND_ACCOUNT_MISSING" };
  }
  // Variant follows the recorded account, not the caller, so recovery needs no browser context.
  const effectiveVariant: "partner" | "affiliate" = partner.partnerType === "affiliate" ? "affiliate" : variant;
  // An application has no credential to restore; only a legacy account that was created with one is repaired.
  if (!application) await ensurePartnerCredential(partner, effectiveVariant === "affiliate" ? "affiliate" : "partner");
  const done = await completePartnerApplicationLocal(request, partner as PartnerApplicationSubject, effectiveVariant);
  return { state: done.contactRecorded && done.reviewNotified ? "accepted" : "review_required" };
}

const RECOVERABLE_REASONS = ["CONTACT_RECORD_FAILED", "REVIEW_NOTIFICATION_FAILED"] as const;

/**
 * Ordinary background recovery: resumes occurrences that stopped part-way, with no browser replay. Finds claimed or
 * processing occurrences and review_required occurrences whose recorded reason is a failed local step. Occurrences
 * waiting on a human review for any other reason are left alone. Makes no provider call.
 */
export async function recoverPartnerApplications(opts: { now?: Date; staleMs?: number; limit?: number } = {}): Promise<{
  examined: number; resumed: number; failedNoAccount: number; skippedFresh: number;
}> {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - (opts.staleMs ?? 120_000));
  const rows = await db.select().from(inboundRequests).where(and(
    eq(inboundRequests.sourceCategory, "website_form"),
    eq(inboundRequests.sourceType, "partner_application"),
    lt(inboundRequests.updatedAt, cutoff),
    or(
      inArray(inboundRequests.lifecycleState, ["claimed", "processing"]),
      and(eq(inboundRequests.lifecycleState, "review_required"), inArray(inboundRequests.terminalReason, [...RECOVERABLE_REASONS])),
    ),
  )).orderBy(asc(inboundRequests.updatedAt)).limit(opts.limit ?? 25);
  const out = { examined: rows.length, resumed: 0, failedNoAccount: 0, skippedFresh: 0 };
  for (const row of rows) {
    try {
      const result = await resumePartnerApplication(row, "partner", now);
      if (result.failed) out.failedNoAccount += 1;
      else if (result.state === row.lifecycleState && !row.submittedEmail) out.skippedFresh += 1;
      else out.resumed += 1;
    } catch (err) {
      logOperationalDiagnostic("partner_application_recovery", err, "resume_failed", { requestId: row.id });
    }
  }
  return out;
}

let recoveryStarted = false;
const RECOVERY_INTERVAL_MS = 60_000;
const BOOKING_CANCELLATION_INTERVAL_MS = 5 * 60_000;

/** Starts the recovery sweep (same lifecycle as the acknowledgement worker; off with the background profile). */
export function startPartnerApplicationRecovery(): void {
  if (recoveryStarted) return;
  recoveryStarted = true;
  let running = false;
  let nextCancellationSweepAt = 0;
  let cancellationCursor = "";
  let bookingCancellations: unknown;
  const tick = async () => {
    if (crmChangesBlocked()) return; // Held while the database protection check is failing.
    if (running) return;
    running = true;
    try {
      const tally = await recoverPartnerApplications();
      // Same tick, same heartbeat: introductions whose local completion stopped part-way are resumed here (no new timer).
      let introductions: Awaited<ReturnType<typeof recoverPartnerIntroductions>> | { error: string };
      try { introductions = await recoverPartnerIntroductions(); }
      catch (err) { introductions = { error: err instanceof Error ? err.name : "NonError" }; }
      try { await (await import("./intake-center")).reconcileIntakeOperations(); }
      catch { await storage.setSystemSetting("intake_center_heartbeat", {at:new Date().toISOString(),failed:1,error:"reconciliation_unavailable"}).catch(()=>undefined); }
      let teamAlerts: unknown;
      try { teamAlerts = await (await import("./team-intake-alerts")).processTeamIntakeAlerts(); }
      catch (err) { teamAlerts = { error: err instanceof Error ? err.name : "NonError" }; }
      let metaOwners: unknown;
      try { metaOwners = await (await import("./meta-lead-reconciliation")).assignUnownedMetaLeadsOnce(); }
      catch (err) { metaOwners = { error: err instanceof Error ? err.name : "NonError" }; }
      if (process.env.META_LEAD_HISTORY_ENABLED === "true") {
        (await import("./meta-lead-reconciliation")).tickMetaHistory();
      }
      let metaApproval: unknown;
      if (process.env.META_VERIFIED_INTAKE_ENABLED==="true") {
        try {
          const approval=await import("./verified-meta-approval");
          void approval.tickVerifiedMetaApproval();
          metaApproval=approval.metaApprovalStatus();
        } catch { metaApproval={enabled:false,error:"approval_unavailable"}; }
      }
      let metaFeedback: unknown;
      if (process.env.META_CRM_SEND_ENABLED === "true") {
        try {
          const feedback = await import("./meta-crm-feedback");
          metaFeedback = await feedback.metaFeedbackReadiness(pool);
          void feedback.tickMetaFeedback(pool).catch(() => console.warn("[Meta feedback] Worker unavailable"));
        } catch {
          metaFeedback = { ready: false };
          console.warn("[Meta feedback] Readiness unavailable");
        }
      }
      let bookingConsent: unknown;
      if (Date.now() >= nextCancellationSweepAt) {
        nextCancellationSweepAt = Date.now() + BOOKING_CANCELLATION_INTERVAL_MS;
        try {
          const { reconcileGhlBookingCancellations } = await import("./ghl-booking-cancellation-sync");
          const { cursor, ...result } = await reconcileGhlBookingCancellations(cancellationCursor);
          cancellationCursor = cursor;
          bookingCancellations = { ...result, at: new Date().toISOString() };
        } catch (err) {
          bookingCancellations = { error: err instanceof Error ? err.name : "NonError", at: new Date().toISOString() };
        }
      }
      try { bookingConsent = await (await import("./ghl-booking-consent")).processGhlBookingConsentChecks(); }
      catch (err) { bookingConsent = { error: err instanceof Error ? err.name : "NonError" }; }
      let bookingConfirmationSms: unknown;
      try { bookingConfirmationSms = await (await import("./ghl-booking-sms")).processGhlBookingConfirmationSms(); }
      catch (err) { bookingConfirmationSms = { error: err instanceof Error ? err.name : "NonError" }; }
      let googleVoice: unknown;
      try { googleVoice = await (await import("./google-voice-calls")).tickGoogleVoiceCapture(); }
      catch (err) { googleVoice = { error: err instanceof Error ? err.name : "NonError" }; }
      let reviewOwnership: unknown;
      try { reviewOwnership = await (await import("./review-ownership")).tickReviewOwnershipConvergence(); }
      catch (err) { reviewOwnership = { error: err instanceof Error ? err.name : "NonError" }; }
      let staffTests: unknown;
      try { staffTests = await (await import("./staff-test-records")).tickStaffTestConvergence(); }
      catch (err) { staffTests = { error: err instanceof Error ? err.name : "NonError" }; }
      let ghlCalls: unknown;
      try { ghlCalls = await (await import("./ghl-call-followups")).tickGhlCallCapture(); }
      catch (err) { ghlCalls = { error: err instanceof Error ? err.name : "NonError" }; }
      await storage.setSystemSetting("partner_application_recovery_heartbeat", { at: new Date().toISOString(), outcome: "ok", googleVoice, ghlCalls, metaOwners, metaApproval, metaFeedback, reviewOwnership, staffTests, tally, introductions, teamAlerts, bookingConsent, bookingConfirmationSms, bookingCancellations, intervalMs: RECOVERY_INTERVAL_MS });
    } catch (err) {
      await storage.setSystemSetting("partner_application_recovery_heartbeat", {
        at: new Date().toISOString(), outcome: "error", errorName: err instanceof Error ? err.name : "NonError", intervalMs: RECOVERY_INTERVAL_MS,
      }).catch(() => undefined);
    } finally { running = false; }
  };
  const timer = setInterval(() => { void tick(); }, RECOVERY_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  const initial = setTimeout(() => void tick(), 15_000);
  if (typeof initial.unref === "function") initial.unref();
}

const REFUSAL_WHY: Record<string, string> = {
  OPEN_APPLICATION: "an application from this mailbox is already waiting for review",
  PRIOR_APPLICATION: "this mailbox already has a decided application",
  PARTNER_EXISTS: "this mailbox already has a partner record, usually its own earlier application",
  USER_EXISTS: "this mailbox already belongs to a user account",
};

/**
 * Staff see that a repeat submission was refused and why. The original application is untouched and the applicant's
 * answer stays identical for every refusal. No email address or name goes into the notice. One notice per occurrence.
 */
export async function notifyStaffOfRefusedApplication(inboundRequestId: string, reason: string): Promise<void> {
  try {
    await storage.createNotification({
      channel: "internal",
      title: "Repeat partner application refused",
      message: `A new partner application was refused because ${REFUSAL_WHY[reason] ?? "this mailbox has a prior application"}. The original application was not changed.`,
      type: "info",
      inboundRequestId,
      commandKey: `inbound:${inboundRequestId}:refusal-notice`,
      metadata: { eventType: "partner_application_refused", reason, link: "/dashboard/referral-program", audienceRoles: ["admin", "manager"] },
    } as any);
  } catch (err) {
    logOperationalDiagnostic("partner_application_sync", err, "refusal_notice_failed", { inboundRequestId });
  }
}
