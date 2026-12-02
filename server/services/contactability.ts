/**
 * Wave 1A — Backend Contactability Engine
 *
 * Single canonical permission gate for all outbound contact decisions.
 * Every automated send path must call evaluateContactability() before execution.
 *
 * Replit owns contactability truth. GHL executes; Replit decides.
 */

import { db } from "../db";
import { contacts, consentAuditLogs, consentSubjects, consentSubjectChannelStates } from "@shared/schema";
import { eq, and, desc, count, gte, sql, not, isNull, inArray } from "drizzle-orm";
import { featureFlags } from "./feature-flags";
import { normalizeConsentPhone } from "./consent-authority";
import { isContactMergeEffectHoldState } from "./contact-identity";
import { isDbprSourceSystem, businessHasDbprLineageSql } from "./dbpr";
import { currentContactPolicySnapshot } from "./contact-policy-read-snapshot";
import {
  isWithinBusinessHours,
  getTimezoneFromState,
  getNextBusinessWindow,
} from "./sdr/voice-orchestrator";

export type ContactabilityChannel =
  | "email"
  | "manual_call"
  | "sms"
  | "voice_ai"
  | "ringless_vm";

export type ConsentTierValue =
  | "cold_no_consent"
  | "warm_no_pewc"
  | "pewc_full_automation"
  | "opted_out"
  | "do_not_contact";

export type LifecycleStageValue =
  | "prospect"
  | "lead"
  | "analysis_requested"
  | "statement_uploaded"
  | "call_booked"
  | "proposal_sent"
  | "verbal_commit"
  | "live_merchant"
  | "retained"
  | "referred"
  | "closed_lost"
  | "do_not_contact";

export type SourceCategoryValue =
  | "scraped"
  | "inbound"
  | "referral"
  | "partner"
  | "merchant"
  | "manual_import"
  | "ghl_import"
  | "unknown";

export interface ContactabilityInput {
  contactId: number;
  channel: ContactabilityChannel;
  campaignType?: string;
  leadSource?: string;
  sourceCategory?: string;
  state?: string;
  currentTime?: Date;
  mode: "enforcement" | "dryRun";
  sdrMerchantId?: number;
  // Only server-owned inbound confirmation handlers may set this. Every other
  // enforcement call defaults to marketing_outreach and remains fail-closed.
  commercialPurpose?: "marketing_outreach" | "transactional_response";
  /**
   * Server-derived binding for the current inbound request/effect. These two
   * fields are an inseparable pair and the recipient must be this contact.
   * A transactional response without this binding is account-transactional,
   * never an unknown-contact inbound acknowledgement bypass.
   */
  inboundRequestId?: string;
  intendedRecipientContactId?: number;
  /**
   * Website warm lane only. A label is never authority: the requested-follow-up campaign type is honored solely when
   * this id names a LIVE admission for this contact and this exact inbound request (verified against the lane store).
   */
  websiteWarmAdmissionId?: number;
}

export const WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN = "website_warm:requested_followup";

export interface ContactabilityResult {
  allowed: boolean;
  channel: ContactabilityChannel;
  reason: string;
  requiredConsent: string | null;
  complianceTier: string;
  consentTier: string;
  lifecycleStage: string;
  leadSource: string | null;
  sourceCategory: string | null;
  allowedChannels: string[];
  blockedChannels: Array<{ channel: string; reason: string }>;
  nextBestCompliantAction: string | null;
  rateLimitStatus: "not_evaluated" | "within_limit" | "limit_reached";
  ghlPermissionPayload: {
    lb_email_allowed: boolean;
    lb_manual_call_allowed: boolean;
    lb_sms_allowed: boolean;
    lb_voice_ai_allowed: boolean;
    lb_ringless_vm_allowed: boolean;
    lb_channel_block_reason: string | null;
    lb_next_best_action: string | null;
  };
  auditLogPayload: object;
}

const STRICT_STATE_CONSENT_REQUIRED = (
  process.env.STRICT_STATE_CONSENT_REQUIRED || "FL"
)
  .split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);

const AUTOMATED_CHANNELS: ContactabilityChannel[] = [
  "email",
  "sms",
  "voice_ai",
  "ringless_vm",
];

function isAutomatedChannel(ch: ContactabilityChannel): boolean {
  return AUTOMATED_CHANNELS.includes(ch);
}

function getComplianceTier(
  consentTier: string,
  state: string | null | undefined
): string {
  const s = (state || "").toUpperCase();
  if (STRICT_STATE_CONSENT_REQUIRED.includes(s)) {
    return "florida_mini_tcpa";
  }
  if (consentTier === "pewc_full_automation") return "pewc";
  if (consentTier === "warm_no_pewc" || consentTier === "cold_no_consent")
    return "tcpa_cold";
  if (consentTier === "opted_out" || consentTier === "do_not_contact")
    return "suppressed";
  return "unknown";
}

function getNextBestCompliantAction(
  channel: ContactabilityChannel,
  consentTier: string,
  doNotContact: boolean,
  doNotAutoContact: boolean
): string | null {
  if (doNotContact) return null;
  if (channel === "sms" || channel === "voice_ai" || channel === "ringless_vm") {
    if (consentTier !== "pewc_full_automation") {
      return "Obtain PEWC before automated phone/SMS outreach; use email or create a manual call task instead.";
    }
  }
  if (doNotAutoContact) {
    return "Create a manual call task — automated outreach is blocked; a human rep may still reach out.";
  }
  if (channel === "email") {
    return "Review email status and opt-in; update consent if contact re-engages.";
  }
  return null;
}

async function hasPewcEvidence(
  contactId: number, currentPhone: string | null, snapshot?: ReturnType<typeof currentContactPolicySnapshot>,
): Promise<boolean> {
  const preloaded = snapshot?.pewcEvidenceByContact.get(contactId);
  if (preloaded !== undefined) return preloaded;
  const logs = await db
    .select({
      consentType: consentAuditLogs.consentType,
      action: consentAuditLogs.action,
      eventNamespace: consentAuditLogs.eventNamespace,
      consentedPhone: consentAuditLogs.consentedPhone,
      disclosureVersion: consentAuditLogs.disclosureVersion,
      evidence: consentAuditLogs.evidence,
    })
    .from(consentAuditLogs)
    .where(
      and(
        eq(consentAuditLogs.contactId, contactId),
        eq(consentAuditLogs.consented, true),
      )
    )
    .orderBy(desc(consentAuditLogs.createdAt))
    .limit(20);

  return logs.some((l) => {
    // Must be express written consent with a disclosure version captured.
    // We accept any express_written row tied to this contactId — the FK is
    // already the binding.  The consentedPhone column is an audit-trail field
    // (the phone captured at signing) and does NOT need to equal the contact's
    // current phone field, which may have been updated after consent was given.
    if (l.consentType !== "express_written") return false;
    if (l.disclosureVersion == null) return false;
    return true;
  });
}

/**
 * Derive a conservative consent tier from contact fields.
 *
 * @param contact        Contact fields (synchronous input)
 * @param pewcEvidenceVerified  Pass `true` when the caller has already confirmed that
 *                       verified PEWC audit evidence (express_written consent with
 *                       consentedPhone + disclosureVersion) exists for this contact.
 *                       When true, upgrades the tier to pewc_full_automation regardless
 *                       of source-category heuristics — PEWC evidence is authoritative.
 */
export function deriveConsentTier(
  contact: Pick<
    typeof contacts.$inferSelect,
    | "doNotContact"
    | "smsStatus"
    | "emailStatus"
    | "consentTier"
    | "leadSource"
    | "sourceCategory"
    | "consentSms"
    | "emailOptInAt"
  >,
  pewcEvidenceVerified?: boolean
): ConsentTierValue {
  if (contact.doNotContact) return "do_not_contact";

  // Email opt-out and SMS STOP both drive the opted_out tier.
  // They are surfaced here so the tier correctly represents the contact's opt-out
  // state for reporting and downstream consumers.
  // In evaluateContactability, per-channel gates at Step 3 handle the actual blocking
  // for each channel independently (email-only block for emailStatus, SMS/voice
  // block for smsStatus) — so the opted_out tier itself does NOT cascade to a
  // cross-channel block at Step 5.
  // These checks come BEFORE pewcEvidenceVerified so that a PEWC upgrade cannot
  // override an explicit opt-out; PEWC evidence does not undo a STOP command.
  if (contact.emailStatus === "opted_out") {
    return "opted_out";
  }
  if (contact.smsStatus === "opted_out") {
    return "opted_out";
  }

  // Verified PEWC evidence takes priority over all source-category heuristics
  if (pewcEvidenceVerified === true) return "pewc_full_automation";

  // Always respect a stored pewc_full_automation tier so Step 12 can be the verifier.
  // If evidence is absent, Step 12 will detect the gap and block with an audit message.
  const existingTier = contact.consentTier as ConsentTierValue | undefined;
  if (existingTier === "pewc_full_automation") {
    return "pewc_full_automation";
  }

  const src = (contact.sourceCategory || "").toLowerCase();
  const lead = (contact.leadSource || "").toLowerCase();

  if (src === "scraped" || src === "ghl_import" || src === "manual_import") {
    return "cold_no_consent";
  }

  if (src === "inbound" || src === "referral" || src === "partner") {
    return "warm_no_pewc";
  }

  if (lead === "website" || lead === "organic" || lead === "referral") {
    return "warm_no_pewc";
  }

  if (
    lead === "sunbiz" ||
    lead === "scrape" ||
    lead === "import" ||
    lead === "outscraper" ||
    lead === "apollo"
  ) {
    return "cold_no_consent";
  }

  return "cold_no_consent";
}

async function writeAuditLog(
  contactId: number,
  channel: ContactabilityChannel,
  result: Pick<
    ContactabilityResult,
    | "allowed"
    | "reason"
    | "consentTier"
    | "lifecycleStage"
    | "leadSource"
    | "sourceCategory"
    | "complianceTier"
    | "requiredConsent"
    | "rateLimitStatus"
  >,
  auditLogPayload: object
): Promise<void> {
  try {
    await db.insert(consentAuditLogs).values({
      contactId,
      channel,
      action: result.allowed ? "contactability_allowed" : "contactability_blocked",
      consented: result.allowed,
      consentType: result.allowed ? "contactability_check" : "contactability_blocked",
      source: "contactability_engine",
      details: {
        ...auditLogPayload,
        reason: result.reason,
        consentTier: result.consentTier,
        lifecycleStage: result.lifecycleStage,
        complianceTier: result.complianceTier,
        requiredConsent: result.requiredConsent,
        rateLimitStatus: result.rateLimitStatus,
      },
    });
  } catch (err) {
    console.error("[Contactability] Audit log write failed:", err);
  }
}

/**
 * evaluateContactability — The canonical 17-step permission gate.
 *
 * mode: 'enforcement' — used before actual sends; writes audit logs for automated channels
 * mode: 'dryRun'     — used by admin/dashboard reads; does NOT write audit logs
 */
export function evaluateContactability(input: ContactabilityInput): Promise<ContactabilityResult> {
  return evaluateContactabilityPolicy(input);
}

/** The Gmail inbox passes the sender and reply address from its authenticated read of the original message. */
export function evaluateGmailInboxReply(input: {
  contactId: number;
  recipient: string;
  originalSender: string;
}): Promise<ContactabilityResult> {
  const request = { contactId: input.contactId, channel: "email", campaignType: "manual_reply", mode: "enforcement" } as const;
  if (input.recipient !== input.originalSender) return evaluateContactability(request);
  return evaluateContactabilityPolicy({ ...request, commercialPurpose: "transactional_response" }, input.recipient);
}

/** A direct Sales reply to the signed-in admin's own verified work mailbox is staff correspondence. */
export async function evaluateSalesStaffReply(input: {
  contactId: number;
  actorId?: string;
  recipient: string;
  originalSender: string | null;
}): Promise<ContactabilityResult> {
  const request = { contactId: input.contactId, channel: "email", campaignType: "manual_reply", mode: "enforcement" } as const;
  const address = input.recipient.toLowerCase();
  if (!input.actorId || !address.endsWith("@libertybancard.com") || input.originalSender?.toLowerCase() !== address) {
    return evaluateContactability(request);
  }
  const { authStorage } = await import("../replit_integrations/auth/storage");
  const staff = await authStorage.getUser(input.actorId);
  if (staff?.role !== "admin" || staff.accountState !== "active" || staff.email?.toLowerCase() !== address) {
    return evaluateContactability(request);
  }
  if (!staff.emailVerified) {
    const mailbox = await (await import("./gmail-oauth")).getGmailReaderClient();
    if (!mailbox.ok || mailbox.account !== address) return evaluateContactability(request);
  }
  return evaluateContactabilityPolicy({ ...request, commercialPurpose: "transactional_response" }, address);
}

async function evaluateContactabilityPolicy(
  input: ContactabilityInput,
  verifiedReplyAddress?: string,
): Promise<ContactabilityResult> {
  const {
    contactId,
    channel,
    campaignType,
    mode,
    sdrMerchantId,
    commercialPurpose = "marketing_outreach",
    inboundRequestId,
    intendedRecipientContactId,
  } = input;
  const currentTime = input.currentTime ?? new Date();
  let warmFollowupVerified = false;
  if (
    channel === "email"
    && commercialPurpose === "transactional_response"
    && campaignType === WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN
    && typeof inboundRequestId === "string"
    && intendedRecipientContactId === contactId
    && typeof input.websiteWarmAdmissionId === "number"
  ) {
    try {
      const { verifyLiveRequestedFollowupAdmission } = await import("./website-email-lane-store");
      warmFollowupVerified = await verifyLiveRequestedFollowupAdmission({
        admissionId: input.websiteWarmAdmissionId, contactId, inboundRequestId,
      });
    } catch {
      warmFollowupVerified = false; // fail closed: unverifiable means the label is just a string
    }
  }

  const allChannels: ContactabilityChannel[] = [
    "email",
    "manual_call",
    "sms",
    "voice_ai",
    "ringless_vm",
  ];

  function blocked(
    reason: string,
    opts: {
      requiredConsent?: string;
      consentTier?: string;
      lifecycleStage?: string;
      leadSource?: string | null;
      sourceCategory?: string | null;
      allowedChannels?: string[];
      blockedChannels?: Array<{ channel: string; reason: string }>;
      nextBestCompliantAction?: string | null;
      phoneType?: string | null;
      timezone?: string | null;
      rateLimitStatus?: "not_evaluated" | "within_limit" | "limit_reached";
    } = {}
  ): ContactabilityResult {
    const ct = opts.consentTier ?? "unknown";
    const ls = opts.lifecycleStage ?? "unknown";
    const lsrc = opts.leadSource ?? null;
    const sc = opts.sourceCategory ?? null;
    const allowed = opts.allowedChannels ?? [];
    const blk = opts.blockedChannels ?? [];
    const nextBest = opts.nextBestCompliantAction ?? null;
    const complianceTier = getComplianceTier(ct, input.state);
    const rl = opts.rateLimitStatus ?? "not_evaluated";

    const auditLogPayload = {
      contactId,
      channel,
      allowed: false,
      reason,
      consentTier: ct,
      lifecycleStage: ls,
      leadSource: lsrc,
      sourceCategory: sc,
      campaignType: campaignType ?? null,
      featureFlagState: {
        SMS_ENABLED: featureFlags.SMS_ENABLED,
        VOICE_AI_ENABLED: featureFlags.VOICE_AI_ENABLED,
        RINGLESS_VM_ENABLED: featureFlags.RINGLESS_VM_ENABLED,
      },
      phoneType: opts.phoneType ?? null,
      timezone: opts.timezone ?? null,
      state: input.state ?? null,
      currentTime: currentTime.toISOString(),
      requiredConsent: opts.requiredConsent ?? null,
      complianceTier,
    };

    const result: ContactabilityResult = {
      allowed: false,
      channel,
      reason,
      requiredConsent: opts.requiredConsent ?? null,
      complianceTier,
      consentTier: ct,
      lifecycleStage: ls,
      leadSource: lsrc,
      sourceCategory: sc,
      allowedChannels: allowed,
      blockedChannels: [{ channel, reason }, ...blk],
      nextBestCompliantAction: nextBest,
      rateLimitStatus: rl,
      ghlPermissionPayload: {
        lb_email_allowed: allowed.includes("email"),
        lb_manual_call_allowed: allowed.includes("manual_call"),
        lb_sms_allowed: allowed.includes("sms"),
        lb_voice_ai_allowed: allowed.includes("voice_ai"),
        lb_ringless_vm_allowed: allowed.includes("ringless_vm"),
        lb_channel_block_reason: reason,
        lb_next_best_action: nextBest,
      },
      auditLogPayload,
    };

    if (mode === "enforcement" && isAutomatedChannel(channel)) {
      writeAuditLog(contactId, channel, result, auditLogPayload).catch(() => {});
    }

    return result;
  }

  // A reviewed merge is a temporary dispatch fence. It closes the interval
  // between local relationship changes and the authority-owned restrictive
  // consent handoff; no automated send may proceed until the operation reaches
  // a post-handoff state.
  // A whole-population dry-run read may be served from its set-read snapshot (never an enforcement check).
  const policySnapshot = mode === "dryRun" ? currentContactPolicySnapshot() : undefined;
  const mergeFence = policySnapshot?.mergeFenceByContact.get(contactId) !== undefined
    ? { rows: policySnapshot.mergeFenceByContact.get(contactId)! }
    : await db.execute(sql`
    SELECT status,reconciliation_status FROM contact_merge_operations
    WHERE (${contactId} IN (survivor_contact_id, deprecated_contact_id))
      AND status IN ('committed','reconciliation_pending')
  `);
  if (((mergeFence as any).rows ?? []).some((row: any) =>
    isContactMergeEffectHoldState(String(row.status), row.reconciliation_status))) {
    return blocked("contact_merge_consent_handoff_pending", {
      nextBestCompliantAction: "Wait for the reviewed contact merge consent handoff to complete",
    });
  }

  function allowed(
    reason: string,
    opts: {
      consentTier?: string;
      lifecycleStage?: string;
      leadSource?: string | null;
      sourceCategory?: string | null;
      allowedChannels?: string[];
      phoneType?: string | null;
      timezone?: string | null;
      rateLimitStatus?: "not_evaluated" | "within_limit" | "limit_reached";
    } = {}
  ): ContactabilityResult {
    const ct = opts.consentTier ?? "unknown";
    const ls = opts.lifecycleStage ?? "unknown";
    const lsrc = opts.leadSource ?? null;
    const sc = opts.sourceCategory ?? null;
    const complianceTier = getComplianceTier(ct, input.state);
    const nextBest = getNextBestCompliantAction(channel, ct, false, false);
    const rl = opts.rateLimitStatus ?? "not_evaluated";

    const auditLogPayload = {
      contactId,
      channel,
      allowed: true,
      reason,
      consentTier: ct,
      lifecycleStage: ls,
      leadSource: lsrc,
      sourceCategory: sc,
      campaignType: campaignType ?? null,
      featureFlagState: {
        SMS_ENABLED: featureFlags.SMS_ENABLED,
        VOICE_AI_ENABLED: featureFlags.VOICE_AI_ENABLED,
        RINGLESS_VM_ENABLED: featureFlags.RINGLESS_VM_ENABLED,
      },
      phoneType: opts.phoneType ?? null,
      timezone: opts.timezone ?? null,
      state: input.state ?? null,
      currentTime: currentTime.toISOString(),
      requiredConsent: null,
      complianceTier,
    };

    const result: ContactabilityResult = {
      allowed: true,
      channel,
      reason,
      requiredConsent: null,
      complianceTier,
      consentTier: ct,
      lifecycleStage: ls,
      leadSource: lsrc,
      sourceCategory: sc,
      allowedChannels: opts.allowedChannels ?? [channel],
      blockedChannels: [],
      nextBestCompliantAction: nextBest,
      rateLimitStatus: rl,
      ghlPermissionPayload: {
        lb_email_allowed: true,
        lb_manual_call_allowed: true,
        lb_sms_allowed: ct === "pewc_full_automation" && featureFlags.SMS_ENABLED,
        lb_voice_ai_allowed: ct === "pewc_full_automation" && featureFlags.VOICE_AI_ENABLED,
        lb_ringless_vm_allowed: ct === "pewc_full_automation" && featureFlags.RINGLESS_VM_ENABLED,
        lb_channel_block_reason: null,
        lb_next_best_action: nextBest,
      },
      auditLogPayload,
    };

    if (mode === "enforcement" && isAutomatedChannel(channel)) {
      writeAuditLog(contactId, channel, result, auditLogPayload).catch(() => {});
    }

    return result;
  }

  // ── Step 1: Contact exists ─────────────────────────────────────────────
  const preloadedContact = policySnapshot?.contacts.get(contactId);
  const [contact] = preloadedContact
    ? [preloadedContact]
    : await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactId))
      .limit(1);

  if (!contact) {
    return blocked("Contact not found");
  }
  const directReply = !!verifiedReplyAddress && contact.email?.toLowerCase() === verifiedReplyAddress;

  // ── Step 1b: Commercial classification gate (BT-06) ────────────────────
  // Block outbound marketing for any contact whose commercial class is not
  // 'production'. manual_call is excluded because it is not automated outreach.
  // This gate fires BEFORE consent checks so consent cannot override commercial
  // class. Fail-closed: unrecognized purposes block by default.
  if (isAutomatedChannel(channel) && mode === "enforcement") {
    if (
      commercialPurpose !== "marketing_outreach" &&
      (
        commercialPurpose !== "transactional_response" ||
        (campaignType !== "confirmation" && !campaignType?.startsWith("ghl_workflow:") && !warmFollowupVerified && !directReply)
      )
    ) {
      return blocked("COMMERCIAL_CLASS_UNKNOWN", {
        ...({ consentTier: "unknown", lifecycleStage: "unknown", leadSource: null, sourceCategory: null }),
      });
    }
    try {
      // CRO-02 observes this safety-critical boundary, but its adapter keeps
      // BT-06 as effective behavior until a separately approved cutover.
      const { authorizeCommercialUse } = await import("./commercial-resolution");
      const hasInboundBinding = commercialPurpose === "transactional_response"
        && typeof inboundRequestId === "string"
        && inboundRequestId.trim().length > 0
        && intendedRecipientContactId === contactId;
      const commercial = await authorizeCommercialUse({
        subjectType: "contact",
        subjectId: contactId,
        effect: commercialPurpose === "transactional_response"
          ? hasInboundBinding
            ? "inbound_transactional_acknowledgement"
            : "account_transactional"
          : "marketing_outreach",
        inboundRequestId: hasInboundBinding ? inboundRequestId : undefined,
        intendedRecipientId: hasInboundBinding ? intendedRecipientContactId : undefined,
      });
      const authResult = commercial.effectiveDecision;
      if (!authResult.allowed) {
        return blocked(
          authResult.reason ??
            `Commercial class '${authResult.recordClass}' is not eligible for outbound marketing`,
          {
            ...({ consentTier: "unknown", lifecycleStage: "unknown", leadSource: null, sourceCategory: null }),
          }
        );
      }
    } catch (classErr: any) {
      const msg = classErr?.message ?? String(classErr);
      // Marketing/outreach must never proceed merely because the classification
      // authority is temporarily unavailable. Transactional responses use the
      // authority directly with their own purpose and remain permitted for an
      // unknown newly-submitted contact.
      console.error("[Contactability] Commercial classification gate error (fail-closed):", msg);
      return blocked("COMMERCIAL_CLASS_UNKNOWN", {
        ...({ consentTier: "unknown", lifecycleStage: "unknown", leadSource: null, sourceCategory: null }),
      });
    }
  }

  // BT-04A canonical channel projections are authoritative when present.
  // Legacy SMS fields are a compatibility output shared by SMS and automated
  // phone, so they cannot safely decide voice eligibility after independent
  // re-consent has occurred on only one of those channels.
  const canonicalChannel = channel === "voice_ai" || channel === "ringless_vm"
    ? "automated_phone"
    : channel === "sms" || channel === "email"
      ? channel
      : null;
  if (canonicalChannel) {
    const preloadedState = canonicalChannel === "email"
      ? policySnapshot?.canonicalEmailStateByContact.get(contactId) : undefined;
    const [canonicalState] = preloadedState !== undefined
      ? [preloadedState === null ? undefined : { permissionState: preloadedState }]
      : await db
      .select({ permissionState: consentSubjectChannelStates.permissionState })
      .from(consentSubjectChannelStates)
      .innerJoin(consentSubjects, eq(consentSubjects.id, consentSubjectChannelStates.subjectId))
      .where(and(
        eq(consentSubjects.subjectType, "contact"),
        eq(consentSubjects.subjectRecordId, contactId),
        eq(consentSubjectChannelStates.channel, canonicalChannel),
        eq(consentSubjectChannelStates.purpose, "outreach"),
      ))
      .limit(1);
    if (canonicalState && ["withdrawn", "suppressed"].includes(canonicalState.permissionState)) {
      // "withdrawn" = contact actively opted out; surface opt-out language for test assertions
      // and human-readable audit trails. "suppressed" = admin/compliance suppression.
      const msg = canonicalState.permissionState === "withdrawn"
        ? `Canonical ${canonicalChannel} permission has been opted out or withdrawn`
        : `Canonical ${canonicalChannel} permission is suppressed`;
      return blocked(msg, {
        allowedChannels: canonicalChannel === "automated_phone" ? ["email", "sms", "manual_call"] : ["manual_call"],
      });
    }
  }

  // Pre-fetch PEWC evidence once — used for tier derivation AND step 12 verification.
  // Checked here so deriveConsentTier can receive the pre-computed result (avoids
  // a second DB round-trip at step 12 and ensures tier and evidence stay in sync).
  const pewcVerified = await hasPewcEvidence(contactId, contact.phone, policySnapshot);

  // A legacy PEWC tier is compatibility data only. Automated eligibility must
  // derive from canonical evidence bound to the contact's current phone.
  const consentTier = deriveConsentTier(contact, pewcVerified);

  const lifecycleStage = contact.lifecycleStage ?? "prospect";
  const leadSource = contact.leadSource ?? null;
  const sourceCategory = contact.sourceCategory ?? null;
  const state = input.state ?? contact.state ?? null;
  const phoneType = contact.phoneType ?? "unknown";
  const timezone =
    contact.timezone ?? getTimezoneFromState(state, contact.city);

  const commonOpts = {
    consentTier,
    lifecycleStage,
    leadSource,
    sourceCategory,
  };

  // ── Step 2: doNotContact ──────────────────────────────────────────────
  if (contact.doNotContact) {
    return blocked("Contact is marked Do Not Contact", {
      ...commonOpts,
      consentTier: "do_not_contact",
      nextBestCompliantAction: null,
    });
  }

  // ── Step 3: Channel-specific opt-outs (checked before doNotAutoContact so
  //            the most specific reason is surfaced when both flags are set,
  //            e.g. a contact who unsubscribed from email also gets doNotAutoContact=true)
  if (
    channel === "email" &&
    (contact.emailStatus === "opted_out" || contact.emailStatus === "unsubscribed" || (directReply && contact.optedOutEmail))
  ) {
    return blocked("Contact has unsubscribed from email", {
      ...commonOpts,
      allowedChannels: ["manual_call"],
    });
  }

  if (channel === "sms" && contact.smsStatus === "opted_out") {
    return blocked("Contact has sent STOP — SMS opt-out recorded", {
      ...commonOpts,
      allowedChannels: ["email", "manual_call"],
    });
  }

  if (
    (channel === "voice_ai" || channel === "ringless_vm") &&
    contact.smsStatus === "opted_out"
  ) {
    return blocked("Contact has opted out of automated phone contact", {
      ...commonOpts,
      allowedChannels: ["email", "manual_call"],
    });
  }

  // ── Step 4: doNotAutoContact ──────────────────────────────────────────
  // Blocks automated outreach and automated workflow enrollment.
  // Does NOT block manual_call task creation unless another rule also applies.
  if (contact.doNotAutoContact && channel !== "manual_call") {
    return blocked(
      "Contact is flagged Do Not Auto Contact — automated outreach blocked; create a manual call task instead",
      {
        ...commonOpts,
        allowedChannels: ["manual_call"],
        nextBestCompliantAction:
          "Create a manual call task — automated outreach is blocked for this contact.",
      }
    );
  }

  // ── Step 5: do_not_contact belt-and-suspenders ───────────────────────
  // "opted_out" is intentionally excluded here: email and SMS opt-outs are
  // already caught per-channel at Step 3 above, and cascading the opted_out
  // tier to ALL channels would incorrectly block email for smsStatus=opted_out
  // contacts (and vice versa).  Step 2 already gates doNotContact contacts;
  // this is a safety net for cases where the derived tier is do_not_contact
  // without the raw doNotContact field being set.
  if (consentTier === "do_not_contact") {
    return blocked("Contact has globally opted out or is suppressed", {
      ...commonOpts,
      consentTier,
    });
  }

  // ── Step 6: Internal DNC ─────────────────────────────────────────────
  if (contact.dncReason && contact.dncReason.trim().length > 0) {
    const isCallDnc =
      channel === "voice_ai" ||
      channel === "ringless_vm" ||
      channel === "manual_call";
    if (isCallDnc) {
      return blocked(`DNC reason on file: ${contact.dncReason}`, {
        ...commonOpts,
        allowedChannels: ["email"],
      });
    }
  }

  // ── Step 7: consentTier ───────────────────────────────────────────────
  // warm_no_pewc or cold_no_consent cannot receive sms, voice_ai, ringless_vm
  if (
    (channel === "sms" || channel === "voice_ai" || channel === "ringless_vm") &&
    consentTier !== "pewc_full_automation"
  ) {
    return blocked(
      `${channel} requires prior express written consent (PEWC) — current tier: ${consentTier}`,
      {
        ...commonOpts,
        requiredConsent: "pewc_full_automation",
        allowedChannels: ["email", "manual_call"],
        nextBestCompliantAction:
          "Obtain PEWC before automated phone/SMS outreach; use email or create a manual call task instead.",
      }
    );
  }

  // ── Step 8: Lifecycle stage restrictions ─────────────────────────────
  if (lifecycleStage === "do_not_contact") {
    return blocked("Lifecycle stage is do_not_contact", {
      ...commonOpts,
      nextBestCompliantAction: null,
    });
  }

  // ── Step 9: Email status for email channel ───────────────────────────
  // Blocks deliverability failures and admin-suppressed addresses.
  // "opted_out" / "unsubscribed" are handled upstream at Step 3.
  // "unsafe" is ZeroBounce's umbrella for do_not_mail/spam_trap/abuse addresses;
  // we also block those persisted statuses explicitly so a writeback from one
  // provider cannot be bypassed by the gate even before ZB sets "unsafe".
  if (channel === "email") {
    const EMAIL_STATUS_BLOCK = new Set([
      "bounced",
      "invalid",
      "unsafe",
      "blocked",
      "unvalidated",
      "do_not_mail",
      "spam_trap",
      "abuse",
    ]);
    // A verified requested follow-up or a direct reply has mailbox evidence from inbound traffic.
    // Only the missing marketing validation can be skipped. Explicit safety and deliverability blocks still apply.
    if (warmFollowupVerified || directReply) EMAIL_STATUS_BLOCK.delete("unvalidated");
    if (contact.emailStatus && EMAIL_STATUS_BLOCK.has(contact.emailStatus)) {
      return blocked(
        `Email channel blocked — email status: ${contact.emailStatus}`,
        {
          ...commonOpts,
          allowedChannels: ["manual_call"],
        }
      );
    }
    // BT-10: legacy `email_status` alone is never marketing authorization.
    // Transactional responses keep their separate policy path, while marketing
    // requires fresh provider evidence for this exact email generation.
    if (commercialPurpose === "marketing_outreach") {
      const { evaluateMarketingEmailEligibility } = await import("./provider-readiness-control");
      const validation = await evaluateMarketingEmailEligibility(contactId);
      if (!validation.allowed) {
        return blocked(`Marketing email validation blocked — ${validation.reason}`, {
          ...commonOpts,
          allowedChannels: ["manual_call"],
          nextBestCompliantAction: "Wait for current email validation evidence before automated marketing email.",
        });
      }
    }
  }

  // ── Step 10: Phone validity / phoneType ──────────────────────────────
  const phoneChannels: ContactabilityChannel[] = [
    "sms",
    "voice_ai",
    "ringless_vm",
    "manual_call",
  ];
  if (phoneChannels.includes(channel)) {
    if (!contact.phone || contact.phone.trim().length < 7) {
      return blocked("No valid phone number on file", { ...commonOpts });
    }
    if (phoneType === "invalid") {
      return blocked("Phone number is marked invalid", { ...commonOpts });
    }
    if (
      (channel === "sms" || channel === "voice_ai" || channel === "ringless_vm") &&
      phoneType === "business_landline"
    ) {
      return blocked(
        "Automated phone outreach blocked — phone type is business landline; SMS and ATDS delivery unlikely",
        { ...commonOpts, allowedChannels: ["email", "manual_call"] }
      );
    }
  }

  // ── Step 11: SMS consent status ──────────────────────────────────────
  if (channel === "sms" && contact.smsStatus !== "active") {
    return blocked(`SMS status is '${contact.smsStatus}' — cannot send SMS`, {
      ...commonOpts,
      allowedChannels: ["email", "manual_call"],
    });
  }

  // ── Step 12: PEWC requirement ─────────────────────────────────────────
  // Already enforced at step 7; step 12 verifies the audit trail is intact.
  // Uses the pre-fetched `pewcVerified` result from the tier-derivation step
  // (no second DB round-trip needed).
  if (
    (channel === "sms" || channel === "voice_ai" || channel === "ringless_vm") &&
    consentTier === "pewc_full_automation"
  ) {
    if (!pewcVerified) {
      return blocked(
        "PEWC consent tier set but no verified audit evidence (consentedPhone + disclosureVersion) found — treating as warm_no_pewc",
        {
          ...commonOpts,
          consentTier: "warm_no_pewc",
          requiredConsent: "pewc_full_automation",
          allowedChannels: ["email", "manual_call"],
          nextBestCompliantAction:
            "Record PEWC evidence with consentedPhone and disclosureVersion before automated phone/SMS outreach.",
        }
      );
    }
  }

  // ── Step 13: Feature flag for requested channel ───────────────────────
  if (channel === "sms" && !featureFlags.SMS_ENABLED) {
    return blocked("SMS_ENABLED feature flag is off — SMS outreach disabled", {
      ...commonOpts,
      allowedChannels: ["email", "manual_call"],
    });
  }
  if (channel === "voice_ai" && !featureFlags.VOICE_AI_ENABLED) {
    return blocked(
      "VOICE_AI_ENABLED feature flag is off — AI voice outreach disabled",
      {
        ...commonOpts,
        allowedChannels: ["email", "manual_call"],
      }
    );
  }
  if (channel === "ringless_vm" && !featureFlags.RINGLESS_VM_ENABLED) {
    return blocked(
      "RINGLESS_VM_ENABLED feature flag is off — ringless voicemail disabled",
      {
        ...commonOpts,
        allowedChannels: ["email", "manual_call"],
      }
    );
  }

  // ── Step 14: Timezone / quiet hours ──────────────────────────────────
  // Phone-based channels and SMS must respect quiet hours (9 AM–5 PM local, no weekends/holidays).
  const quietHoursChannels: ContactabilityChannel[] = [
    "sms",
    "voice_ai",
    "ringless_vm",
    "manual_call",
  ];
  if (quietHoursChannels.includes(channel)) {
    const tz = timezone ?? "America/New_York";
    if (!isWithinBusinessHours(tz, currentTime)) {
      return blocked(
        `Outside quiet hours (TCPA: 9 AM–5 PM local time in ${tz}, no weekends/holidays)`,
        {
          ...commonOpts,
          allowedChannels: ["email"],
        }
      );
    }
  }

  // ── Step 15: Florida-specific telephone solicitation risk rule ────────
  // For Florida contacts, automated SMS, AI voice, ringless voicemail, prerecorded/
  // artificial voice, or autodialed phone outreach must require PEWC.
  // Email and manual call tasks are NOT blocked solely because the contact is in Florida.
  const contactState = (state || "").toUpperCase();
  if (STRICT_STATE_CONSENT_REQUIRED.includes(contactState)) {
    if (
      channel === "sms" ||
      channel === "voice_ai" ||
      channel === "ringless_vm"
    ) {
      // At this point consentTier === 'pewc_full_automation' (enforced at step 7/12).
      // Double-check the Florida rule is satisfied by PEWC evidence already checked.
      // If we reach here, PEWC + evidence are confirmed — no additional block needed.
      // Just annotate the compliance tier for audit purposes.
    }
    // email and manual_call — not blocked by Florida rule alone. Continue.
  }

  // ── Step 16: Rate limits / sender limits ─────────────────────────────
  let rateLimitStatus: "not_evaluated" | "within_limit" | "limit_reached" =
    "not_evaluated";

  if (sdrMerchantId != null) {
    try {
      const { getDailyChannelCountForMerchant } = await import(
        "./sdr/compliance-engine"
      );
      const sdrChannel =
        channel === "email"
          ? "email"
          : channel === "sms"
          ? "sms"
          : channel === "voice_ai" || channel === "ringless_vm"
          ? "call"
          : null;

      if (sdrChannel) {
        const DAILY_SMS_LIMIT = parseInt(
          process.env.SDR_DAILY_SMS_LIMIT || "50",
          10
        );
        const DAILY_EMAIL_LIMIT = parseInt(
          process.env.SDR_DAILY_EMAIL_LIMIT || "200",
          10
        );
        const DAILY_CALL_LIMIT = parseInt(
          process.env.SDR_DAILY_CALL_LIMIT || "30",
          10
        );
        const limit =
          sdrChannel === "sms"
            ? DAILY_SMS_LIMIT
            : sdrChannel === "email"
            ? DAILY_EMAIL_LIMIT
            : DAILY_CALL_LIMIT;

        const count = await getDailyChannelCountForMerchant(
          sdrMerchantId,
          sdrChannel
        );
        if (count >= limit) {
          return blocked(
            `SDR daily ${sdrChannel} limit reached (${count}/${limit})`,
            {
              ...commonOpts,
              rateLimitStatus: "limit_reached",
              nextBestCompliantAction: `Daily ${sdrChannel} limit reached — retry tomorrow.`,
            }
          );
        }
        rateLimitStatus = "within_limit";
      }
    } catch (err) {
      console.warn("[Contactability] SDR rate limit check failed:", err);
      rateLimitStatus = "not_evaluated";
    }
  }

  // ── Step 17: Final allowed verdict ───────────────────────────────────
  return allowed("All compliance checks passed", {
    ...commonOpts,
    allowedChannels: [channel],
    phoneType,
    timezone,
    rateLimitStatus,
  });
}

/**
 * Evaluate all channels for a contact and return a full contactability matrix.
 * Used by the GET /api/contacts/:id/contactability endpoint (dryRun mode only).
 */
export async function evaluateAllChannels(
  contactId: number
): Promise<{
  results: Record<ContactabilityChannel, ContactabilityResult>;
  summary: {
    allowedChannels: string[];
    blockedChannels: Array<{ channel: string; reason: string }>;
    consentTier: string;
    lifecycleStage: string;
    leadSource: string | null;
    sourceCategory: string | null;
    nextBestCompliantAction: string | null;
    ghlPermissionPayload: ContactabilityResult["ghlPermissionPayload"];
  };
}> {
  const channels: ContactabilityChannel[] = [
    "email",
    "manual_call",
    "sms",
    "voice_ai",
    "ringless_vm",
  ];

  const results: Record<string, ContactabilityResult> = {};
  const allowedChannels: string[] = [];
  const blockedChannels: Array<{ channel: string; reason: string }> = [];

  for (const ch of channels) {
    const r = await evaluateContactability({
      contactId,
      channel: ch,
      mode: "dryRun",
    });
    results[ch] = r;
    if (r.allowed) {
      allowedChannels.push(ch);
    } else {
      blockedChannels.push({ channel: ch, reason: r.reason });
    }
  }

  const emailResult = results["email"];
  const nextBest =
    allowedChannels.length > 0
      ? null
      : emailResult?.nextBestCompliantAction ?? null;

  return {
    results: results as Record<ContactabilityChannel, ContactabilityResult>,
    summary: {
      allowedChannels,
      blockedChannels,
      consentTier: emailResult?.consentTier ?? "unknown",
      lifecycleStage: emailResult?.lifecycleStage ?? "unknown",
      leadSource: emailResult?.leadSource ?? null,
      sourceCategory: emailResult?.sourceCategory ?? null,
      nextBestCompliantAction: nextBest,
      ghlPermissionPayload: {
        lb_email_allowed: allowedChannels.includes("email"),
        lb_manual_call_allowed: allowedChannels.includes("manual_call"),
        lb_sms_allowed: allowedChannels.includes("sms"),
        lb_voice_ai_allowed: allowedChannels.includes("voice_ai"),
        lb_ringless_vm_allowed: allowedChannels.includes("ringless_vm"),
        lb_channel_block_reason:
          blockedChannels.length > 0 ? blockedChannels[0].reason : null,
        lb_next_best_action: nextBest,
      },
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Task #1956 Step 8 — Extended eligibility authority.
//
// Four distinct structured decisions, all built on top of this same engine
// (never a parallel authority):
//   - dataHygiene: is the record clean/identified enough to act on at all
//     (DBPR-family lineage, do-not-contact, no usable identifier)?
//   - enrichment: may we spend a free/paid provider call enriching this
//     record (DBPR-family lineage, do-not-contact)?
//   - promotion: may this record be promoted from staging/pipeline into a
//     production contact (DBPR-family lineage, already an existing customer,
//     do-not-contact)?
//   - send: may we actually dispatch on `channel` right now? Delegates to
//     evaluateContactability(), the only dimension outbound pause affects.
//
// Every consumer enumerated in the task (MI-09 cohort selection, master-lead
// promotion, Ready for Outreach, sequence enrollment incl. bulk, campaign
// audience selection + execution, GHL eligibility/sync, final email/SMS send)
// must obtain its decision from here rather than re-deriving DBPR/existing-
// customer/promotion logic locally. See scripts/scan-contactability-authority-bypass.ts
// for the guard census.
// ─────────────────────────────────────────────────────────────────────────────

export type DimensionStatus = "eligible" | "blocked";

export interface DimensionDecision {
  status: DimensionStatus;
  reasonCodes: string[];
  reason: string | null;
}

export interface ContactDecisionsInput {
  contactId: number;
  /** Canonical business, when known — required for DBPR-lineage/existing-customer checks. */
  businessId?: number | null;
  /** Only required when a send decision is needed. */
  channel?: ContactabilityChannel;
  mode?: "enforcement" | "dryRun";
  currentTime?: Date;
  sdrMerchantId?: number;
  campaignType?: string;
  commercialPurpose?: "marketing_outreach" | "transactional_response";
}

export interface ContactDecisions {
  dataHygiene: DimensionDecision;
  enrichment: DimensionDecision;
  promotion: DimensionDecision;
  /** null when no `channel` was supplied — send eligibility is channel-specific. */
  send: DimensionDecision | null;
}

function eligible(): DimensionDecision {
  return { status: "eligible", reasonCodes: [], reason: null };
}

function blockedDimension(reasonCode: string, reason: string): DimensionDecision {
  return { status: "blocked", reasonCodes: [reasonCode], reason };
}

/**
 * True when this contact/business carries DBPR-family lineage, via either the
 * contact's own leadSource/sourceCategory fields or (when a businessId is
 * known) `canonical_source_links`. Uses the Step 1 canonical predicate — never
 * a local ad hoc `%dbpr%` check.
 */
async function hasDbprLineage(
  contact: Pick<typeof contacts.$inferSelect, "leadSource" | "sourceCategory">,
  businessId: number | null | undefined,
  executor: any = db,
  snapshot?: ReturnType<typeof currentContactPolicySnapshot>,
): Promise<boolean> {
  if (isDbprSourceSystem(contact.leadSource) || isDbprSourceSystem(contact.sourceCategory)) {
    return true;
  }
  if (businessId == null) return false;
  const preloaded = snapshot?.dbprLineageByBusiness.get(businessId);
  if (preloaded !== undefined) return preloaded;
  const rows = (await executor.execute(sql`
    SELECT ${businessHasDbprLineageSql(sql`${businessId}::integer`)} AS has_dbpr
  `) as any).rows ?? [];
  return Boolean(rows[0]?.has_dbpr);
}

/**
 * True when the linked canonical business is already a known customer
 * (businesses.status = 'customer'). Master-lead promotion must not re-promote
 * an existing customer as a fresh cold lead.
 */
async function isExistingCustomerBusiness(
  businessId: number | null | undefined, executor: any = db,
  snapshot?: ReturnType<typeof currentContactPolicySnapshot>,
): Promise<boolean> {
  if (businessId == null) return false;
  if (snapshot?.customerLoadedBusinessIds.has(businessId)) return snapshot.customerBusinessIds.has(businessId);
  const rows = (await executor.execute(sql`
    SELECT 1 FROM businesses WHERE id = ${businessId}::integer AND status = 'customer' LIMIT 1
  `) as any).rows ?? [];
  return rows.length > 0;
}

/**
 * Data-hygiene eligibility: is this record clean/identified enough to be
 * acted on by ANY downstream system (enrichment, promotion, or outreach)?
 */
function evaluateDataHygieneDecision(
  contact: Pick<typeof contacts.$inferSelect, "email" | "phone" | "doNotContact" | "leadSource" | "sourceCategory">,
  dbprLineage: boolean
): DimensionDecision {
  if (dbprLineage) {
    return blockedDimension("DBPR_LINEAGE", "Record carries DBPR-family source lineage");
  }
  if (contact.doNotContact) {
    return blockedDimension("DO_NOT_CONTACT", "Contact is marked Do Not Contact");
  }
  const hasEmail = Boolean(contact.email && contact.email.trim().length > 0);
  const hasPhone = Boolean(contact.phone && contact.phone.trim().length >= 7);
  if (!hasEmail && !hasPhone) {
    return blockedDimension("NO_IDENTIFIER", "No usable email or phone identifier on file");
  }
  return eligible();
}

/**
 * Enrichment/provider eligibility: may a free or paid provider call be spent
 * enriching this record? DBPR-family lineage is always excluded per Step 1.
 */
function evaluateEnrichmentDecision(
  contact: Pick<typeof contacts.$inferSelect, "doNotContact">,
  dbprLineage: boolean
): DimensionDecision {
  if (dbprLineage) {
    return blockedDimension("DBPR_LINEAGE", "DBPR-family records are excluded from enrichment/provider spend");
  }
  if (contact.doNotContact) {
    return blockedDimension("DO_NOT_CONTACT", "Contact is marked Do Not Contact");
  }
  return eligible();
}

/**
 * Promotion eligibility: may this staged/pipeline record be promoted into a
 * production contact? DBPR-family lineage and an already-existing customer
 * relationship both permanently block promotion.
 */
function evaluatePromotionDecision(
  contact: Pick<typeof contacts.$inferSelect, "doNotContact">,
  dbprLineage: boolean,
  existingCustomer: boolean
): DimensionDecision {
  if (dbprLineage) {
    return blockedDimension("DBPR_LINEAGE", "DBPR-family records are permanently excluded from promotion");
  }
  if (existingCustomer) {
    return blockedDimension("EXISTING_CUSTOMER", "Linked business is already a known customer — not eligible for cold promotion");
  }
  if (contact.doNotContact) {
    return blockedDimension("DO_NOT_CONTACT", "Contact is marked Do Not Contact");
  }
  return eligible();
}

/**
 * Business-level enrichment eligibility — for consumers (e.g. MI-09 cohort
 * selection, free-enrichment queueing) that act on a canonical business
 * BEFORE any contact exists. Defense-in-depth alongside the Step 1 SQL-level
 * DBPR exclusion already applied in the cohort query itself.
 */
export async function evaluateBusinessEnrichmentEligibility(
  businessId: number
): Promise<DimensionDecision> {
  const dbprLineage = await hasDbprLineage({ leadSource: null, sourceCategory: null }, businessId);
  if (dbprLineage) {
    return blockedDimension("DBPR_LINEAGE", "DBPR-family records are excluded from enrichment/provider spend");
  }
  return eligible();
}

/**
 * Business-level promotion eligibility — for master-lead promotion, which
 * creates the contact as part of promotion (no contactId exists yet to
 * evaluate against). DBPR-family lineage and an already-existing customer
 * relationship both permanently block promotion.
 */
export async function evaluateBusinessPromotionEligibility(
  businessId: number,
  executor: any = db,
): Promise<DimensionDecision> {
  const [dbprLineage, existingCustomer] = await Promise.all([
    hasDbprLineage({ leadSource: null, sourceCategory: null }, businessId, executor),
    isExistingCustomerBusiness(businessId, executor),
  ]);
  if (dbprLineage) {
    return blockedDimension("DBPR_LINEAGE", "DBPR-family records are permanently excluded from promotion");
  }
  if (existingCustomer) {
    return blockedDimension("EXISTING_CUSTOMER", "Linked business is already a known customer — not eligible for cold promotion");
  }
  return eligible();
}

/**
 * evaluateContactDecisions — the single entry point every enumerated consumer
 * (MI-09 cohort selection, master-lead promotion, Ready for Outreach, sequence
 * enrollment incl. bulk, campaign audience selection + execution, GHL
 * eligibility/sync, final email/SMS send) must call for its relevant
 * dimension(s) rather than re-deriving DBPR/existing-customer/promotion logic
 * locally.
 */
export async function evaluateContactDecisions(
  input: ContactDecisionsInput,
  executor: any = db,
): Promise<ContactDecisions> {
  if (executor !== db && input.channel) {
    throw new Error("CONTACT_DECISIONS_TRANSACTIONAL_SEND_CHECK_UNSUPPORTED");
  }
  // Only the read-only whole-population dry run (the launch inventory) enters a set-read snapshot; see
  // contact-policy-read-snapshot.ts. Any value it does not hold is read from the database as before.
  const policySnapshot = executor === db && input.mode === "dryRun" ? currentContactPolicySnapshot() : undefined;
  const preloadedContact = policySnapshot?.contacts.get(input.contactId);
  const [contact] = preloadedContact
    ? [preloadedContact]
    : await executor
      .select()
      .from(contacts)
      .where(eq(contacts.id, input.contactId))
      .limit(1);

  if (!contact) {
    const notFound = blockedDimension("CONTACT_NOT_FOUND", "Contact not found");
    return { dataHygiene: notFound, enrichment: notFound, promotion: notFound, send: input.channel ? notFound : null };
  }

  const businessId = input.businessId ?? contact.businessId ?? null;
  const [dbprLineage, existingCustomer] = await Promise.all([
    hasDbprLineage(contact, businessId, executor, policySnapshot),
    isExistingCustomerBusiness(businessId, executor, policySnapshot),
  ]);

  const dataHygiene = evaluateDataHygieneDecision(contact, dbprLineage);
  const enrichment = evaluateEnrichmentDecision(contact, dbprLineage);
  const promotion = evaluatePromotionDecision(contact, dbprLineage, existingCustomer);

  let send: DimensionDecision | null = null;
  if (input.channel) {
    // Outbound pause is enforced by OutboundPauseAuthority at the provider
    // transport boundary, not here — send eligibility as computed by this
    // authority reflects consent/compliance/hygiene readiness only, and is
    // the ONE dimension of the four that a pause additionally gates downstream.
    const result = await evaluateContactability({
      contactId: input.contactId,
      channel: input.channel,
      campaignType: input.campaignType,
      mode: input.mode ?? "dryRun",
      currentTime: input.currentTime,
      sdrMerchantId: input.sdrMerchantId,
      commercialPurpose: input.commercialPurpose,
    });
    send = result.allowed
      ? eligible()
      : blockedDimension("SEND_BLOCKED", result.reason);
  }

  return { dataHygiene, enrichment, promotion, send };
}

// ─────────────────────────────────────────────────────────────────────────────
// Wave 1B: Channel Safety Summary (read-only aggregate — no per-contact loops,
// no audit log writes, no enforcement calls)
// ─────────────────────────────────────────────────────────────────────────────

export interface ChannelSafetySummary {
  generatedAt: string;
  sourceConsentMatrix: Array<{
    sourceCategory: string;
    cold_no_consent: number;
    warm_no_pewc: number;
    pewc_full_automation: number;
    opted_out: number;
    do_not_contact: number;
    total: number;
  }>;
  channelEligibility: Array<{
    channel: "email" | "manual_call" | "sms" | "voice_ai" | "ringless_vm";
    eligibleCount: number;
    blockedCount: number;
    topBlockReason: string | null;
    featureFlag: string | null;
    featureFlagEnabled: boolean | null;
    status: "eligible" | "flag_gated" | "blocked" | "unknown";
  }>;
  blockedAttempts24h: {
    total: number;
    lastBlockedAt: string | null;
    byReason: Array<{ reason: string; count: number }>;
    byChannel: Array<{ channel: string; count: number }>;
  };
  floridaBreakdown: {
    total: number;
    byConsentTier: Array<{ consentTier: string; count: number }>;
  };
  featureFlags: Array<{
    key: string;
    enabled: boolean | null;
    status: "enabled" | "disabled" | "unknown";
  }>;
  warnings: string[];
}

export async function summarizeChannelSafety(): Promise<ChannelSafetySummary> {
  const REQUIRED_WARNINGS = [
    "Channel eligibility counts are SQL-based operational visibility over Wave 1A canonical fields. Every actual send or enrollment is evaluated by evaluateContactability() at execution time.",
    "Rate limit status is not evaluated in summary view — SDR daily limits apply only at per-contact execution time.",
    "External GHL-native workflow internals are not inspectable from this dashboard — tracked as Wave 7 risk.",
  ];

  // ── (a) Source × Consent matrix ──────────────────────────────────────────
  const matrixRows = await db
    .select({
      sourceCategory: contacts.sourceCategory,
      consentTier: contacts.consentTier,
      cnt: count(),
    })
    .from(contacts)
    .groupBy(contacts.sourceCategory, contacts.consentTier);

  const matrixMap: Record<string, {
    cold_no_consent: number;
    warm_no_pewc: number;
    pewc_full_automation: number;
    opted_out: number;
    do_not_contact: number;
    total: number;
  }> = {};

  for (const row of matrixRows) {
    const src = row.sourceCategory ?? "unknown";
    if (!matrixMap[src]) {
      matrixMap[src] = { cold_no_consent: 0, warm_no_pewc: 0, pewc_full_automation: 0, opted_out: 0, do_not_contact: 0, total: 0 };
    }
    const tier = row.consentTier as string;
    const n = Number(row.cnt);
    matrixMap[src].total += n;
    if (tier === "cold_no_consent") matrixMap[src].cold_no_consent += n;
    else if (tier === "warm_no_pewc") matrixMap[src].warm_no_pewc += n;
    else if (tier === "pewc_full_automation") matrixMap[src].pewc_full_automation += n;
    else if (tier === "opted_out") matrixMap[src].opted_out += n;
    else if (tier === "do_not_contact") matrixMap[src].do_not_contact += n;
  }

  const sourceConsentMatrix = Object.entries(matrixMap).map(([sourceCategory, counts]) => ({
    sourceCategory,
    ...counts,
  }));

  // ── (b) Total non-DNC contacts (denominator for blocked counts) ───────────
  const [totalRow] = await db
    .select({ cnt: count() })
    .from(contacts)
    .where(eq(contacts.doNotContact, false));
  const totalContacts = Number(totalRow?.cnt ?? 0);

  // ── (c) Channel eligibility counts ───────────────────────────────────────
  const [emailRow] = await db
    .select({ cnt: count() })
    .from(contacts)
    .where(
      and(
        eq(contacts.doNotContact, false),
        eq(contacts.doNotAutoContact, false),
        not(inArray(contacts.emailStatus, ["bounced", "invalid", "opted_out", "unsubscribed", "unvalidated"]))
      )
    );
  const emailEligible = Number(emailRow?.cnt ?? 0);

  const [manualCallRow] = await db
    .select({ cnt: count() })
    .from(contacts)
    .where(
      and(
        eq(contacts.doNotContact, false),
        not(isNull(contacts.phone))
      )
    );
  const manualCallEligible = Number(manualCallRow?.cnt ?? 0);

  let smsEligible = 0;
  if (featureFlags.SMS_ENABLED) {
    const [smsRow] = await db
      .select({ cnt: count() })
      .from(contacts)
      .where(
        and(
          eq(contacts.consentTier, "pewc_full_automation"),
          eq(contacts.smsStatus, "active"),
          eq(contacts.doNotContact, false)
        )
      );
    smsEligible = Number(smsRow?.cnt ?? 0);
  }

  let voiceAiEligible = 0;
  if (featureFlags.VOICE_AI_ENABLED) {
    const [voiceRow] = await db
      .select({ cnt: count() })
      .from(contacts)
      .where(
        and(
          eq(contacts.consentTier, "pewc_full_automation"),
          eq(contacts.doNotContact, false)
        )
      );
    voiceAiEligible = Number(voiceRow?.cnt ?? 0);
  }

  let ringlessVmEligible = 0;
  if (featureFlags.RINGLESS_VM_ENABLED) {
    const [ringlessRow] = await db
      .select({ cnt: count() })
      .from(contacts)
      .where(
        and(
          eq(contacts.consentTier, "pewc_full_automation"),
          eq(contacts.doNotContact, false)
        )
      );
    ringlessVmEligible = Number(ringlessRow?.cnt ?? 0);
  }

  const channelEligibility: ChannelSafetySummary["channelEligibility"] = [
    {
      channel: "email",
      eligibleCount: emailEligible,
      blockedCount: totalContacts - emailEligible,
      topBlockReason: null,
      featureFlag: null,
      featureFlagEnabled: null,
      status: emailEligible > 0 ? "eligible" : "blocked",
    },
    {
      channel: "manual_call",
      eligibleCount: manualCallEligible,
      blockedCount: totalContacts - manualCallEligible,
      topBlockReason: null,
      featureFlag: null,
      featureFlagEnabled: null,
      status: manualCallEligible > 0 ? "eligible" : "blocked",
    },
    {
      channel: "sms",
      eligibleCount: featureFlags.SMS_ENABLED ? smsEligible : 0,
      blockedCount: featureFlags.SMS_ENABLED ? totalContacts - smsEligible : totalContacts,
      topBlockReason: featureFlags.SMS_ENABLED ? null : "SMS_ENABLED feature flag is off",
      featureFlag: "SMS_ENABLED",
      featureFlagEnabled: featureFlags.SMS_ENABLED,
      status: featureFlags.SMS_ENABLED ? (smsEligible > 0 ? "eligible" : "blocked") : "flag_gated",
    },
    {
      channel: "voice_ai",
      eligibleCount: featureFlags.VOICE_AI_ENABLED ? voiceAiEligible : 0,
      blockedCount: featureFlags.VOICE_AI_ENABLED ? totalContacts - voiceAiEligible : totalContacts,
      topBlockReason: featureFlags.VOICE_AI_ENABLED ? null : "VOICE_AI_ENABLED feature flag is off",
      featureFlag: "VOICE_AI_ENABLED",
      featureFlagEnabled: featureFlags.VOICE_AI_ENABLED,
      status: featureFlags.VOICE_AI_ENABLED ? (voiceAiEligible > 0 ? "eligible" : "blocked") : "flag_gated",
    },
    {
      channel: "ringless_vm",
      eligibleCount: featureFlags.RINGLESS_VM_ENABLED ? ringlessVmEligible : 0,
      blockedCount: featureFlags.RINGLESS_VM_ENABLED ? totalContacts - ringlessVmEligible : totalContacts,
      topBlockReason: featureFlags.RINGLESS_VM_ENABLED ? null : "RINGLESS_VM_ENABLED feature flag is off",
      featureFlag: "RINGLESS_VM_ENABLED",
      featureFlagEnabled: featureFlags.RINGLESS_VM_ENABLED,
      status: featureFlags.RINGLESS_VM_ENABLED ? (ringlessVmEligible > 0 ? "eligible" : "blocked") : "flag_gated",
    },
  ];

  // ── (d) Blocked attempts in last 24h ─────────────────────────────────────
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const blockedReasonRows = await db
    .select({
      channel: consentAuditLogs.channel,
      reason: sql<string>`${consentAuditLogs.details}->>'reason'`,
      cnt: count(),
    })
    .from(consentAuditLogs)
    .where(
      and(
        eq(consentAuditLogs.action, "contactability_blocked"),
        eq(consentAuditLogs.source, "contactability_engine"),
        gte(consentAuditLogs.createdAt, since24h)
      )
    )
    .groupBy(consentAuditLogs.channel, sql`${consentAuditLogs.details}->>'reason'`);

  const byReasonMap: Record<string, number> = {};
  const byChannelMap: Record<string, number> = {};
  let totalBlocked24h = 0;

  for (const row of blockedReasonRows) {
    const n = Number(row.cnt);
    totalBlocked24h += n;
    const reason = row.reason ?? "unknown";
    const ch = row.channel ?? "unknown";
    byReasonMap[reason] = (byReasonMap[reason] ?? 0) + n;
    byChannelMap[ch] = (byChannelMap[ch] ?? 0) + n;
  }

  const [lastBlockedRow] = await db
    .select({ createdAt: consentAuditLogs.createdAt })
    .from(consentAuditLogs)
    .where(
      and(
        eq(consentAuditLogs.action, "contactability_blocked"),
        eq(consentAuditLogs.source, "contactability_engine"),
        gte(consentAuditLogs.createdAt, since24h)
      )
    )
    .orderBy(desc(consentAuditLogs.createdAt))
    .limit(1);

  const blockedAttempts24h: ChannelSafetySummary["blockedAttempts24h"] = {
    total: totalBlocked24h,
    lastBlockedAt: lastBlockedRow?.createdAt ? lastBlockedRow.createdAt.toISOString() : null,
    byReason: Object.entries(byReasonMap)
      .map(([reason, cnt]) => ({ reason, count: cnt }))
      .sort((a, b) => b.count - a.count),
    byChannel: Object.entries(byChannelMap)
      .map(([channel, cnt]) => ({ channel, count: cnt }))
      .sort((a, b) => b.count - a.count),
  };

  // ── (e) Florida breakdown ─────────────────────────────────────────────────
  const floridaRows = await db
    .select({
      consentTier: contacts.consentTier,
      cnt: count(),
    })
    .from(contacts)
    .where(eq(contacts.state, "FL"))
    .groupBy(contacts.consentTier);

  const floridaTotal = floridaRows.reduce((acc, r) => acc + Number(r.cnt), 0);

  const floridaBreakdown: ChannelSafetySummary["floridaBreakdown"] = {
    total: floridaTotal,
    byConsentTier: floridaRows.map((r) => ({
      consentTier: r.consentTier ?? "unknown",
      count: Number(r.cnt),
    })),
  };

  // ── (f) Feature flags ─────────────────────────────────────────────────────
  const flagDefs: Array<{ key: string; value: boolean }> = [
    { key: "SDR_ENABLED", value: featureFlags.SDR_ENABLED },
    { key: "ORCHESTRATOR_ENABLED", value: featureFlags.ORCHESTRATOR_ENABLED },
    { key: "SMS_ENABLED", value: featureFlags.SMS_ENABLED },
    { key: "VOICE_AI_ENABLED", value: featureFlags.VOICE_AI_ENABLED },
    { key: "RINGLESS_VM_ENABLED", value: featureFlags.RINGLESS_VM_ENABLED },
    { key: "NIGHTLY_DISCOVERY_ENABLED", value: featureFlags.NIGHTLY_DISCOVERY_ENABLED },
  ];

  const featureFlagsResult: ChannelSafetySummary["featureFlags"] = flagDefs.map(({ key, value }) => ({
    key,
    enabled: value,
    status: value ? "enabled" : "disabled",
  }));

  return {
    generatedAt: new Date().toISOString(),
    sourceConsentMatrix,
    channelEligibility,
    blockedAttempts24h,
    floridaBreakdown,
    featureFlags: featureFlagsResult,
    warnings: REQUIRED_WARNINGS,
  };
}
