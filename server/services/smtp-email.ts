import {canonicalSmtpMessageId} from './communications/canonical-smtp-identity';
import { sfpFailure } from "./sfp-delivery";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { readSfpColdMailbox, resolvePolicy, resolveSfpColdSenderPolicy, assertNotProhibitedSync, isProhibitedAddress } from "./sender-policy";
import type { MessageCategory } from "./sender-policy";
import { getCommercialComplianceConfig, renderEmailPartsForPurpose } from "./can-spam-footer";
import type { CommercialComplianceLoader } from "./can-spam-footer";
import { redactToken } from "./audit-sanitizer";
import { denyCro03OrCro08aForbiddenEffect as denyCro03cForbiddenEffect } from "./cro03/cro08a-effect-fence";

type SmtpTransporter = ReturnType<typeof nodemailer.createTransport>;
let transporter: SmtpTransporter | null = null;

export function logSmtpStartupWarning(): void {
  if (!isSmtpConfigured()) {
    console.warn(
      "[SMTP] ⚠️  SMTP is NOT configured. Transactional emails (proposals, merchant welcome, rep alerts) " +
      "will fall back to GHL or be silently skipped. " +
      "Set SMTP_HOST, SMTP_USER, and SMTP_PASS to enable direct email delivery.",
    );
  } else {
    console.log(
      `[SMTP] ✓ SMTP configured — host=${process.env.SMTP_HOST} port=${process.env.SMTP_PORT || 587} user=${process.env.SMTP_USER}`,
    );
  }
}

export function getSmtpStatus(): { configured: boolean; host: string | null; port: number; user: string | null; from: string | null } {
  return {
    configured: isSmtpConfigured(),
    host: process.env.SMTP_HOST || null,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    user: process.env.SMTP_USER || null,
    from: process.env.SMTP_FROM || process.env.SMTP_USER || null,
  };
}

function getTransporter(): SmtpTransporter | null {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return transporter;
}

export function isSmtpConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function readSfpColdSmtpConfig() {
  const host = process.env.SFP_COLD_SMTP_HOST?.trim();
  const rawPort = (process.env.SFP_COLD_SMTP_PORT ?? "465").trim();
  const port = Number(rawPort);
  const from = readSfpColdMailbox();
  const user = process.env.SFP_COLD_SMTP_USER?.trim();
  const pass = process.env.SFP_COLD_SMTP_PASS;
  if (!host || !from || !user || !pass?.trim() || !/^\d{1,5}$/.test(rawPort) || port < 1 || port > 65535) return null;
  if (from.toLowerCase() === "sales@meetlibertybancard.com" &&
      (host.toLowerCase() !== "core.thecentralunity.com" || user.toLowerCase() !== from.toLowerCase()
        || !["465", "587"].includes(rawPort))) return null;
  if (host.toLowerCase() === process.env.SMTP_HOST?.trim().toLowerCase() &&
      user.toLowerCase() === process.env.SMTP_USER?.trim().toLowerCase()) return null;
  // This mailbox uses mandatory STARTTLS even on deployments with the old 465 setting.
  const mailforge = from.toLowerCase() === "sales@meetlibertybancard.com";
  return { host, port: mailforge ? 587 : port, user, pass, from };
}

export function verifiedMailforgeRoute() {
  const config = readSfpColdSmtpConfig();
  if (config?.from.toLowerCase() !== "sales@meetlibertybancard.com") return null;
  return { host: config.host, port: config.port, tls: config.port === 465 ? "implicit TLS" : "STARTTLS" };
}

export function isSfpColdSmtpConfigured(): boolean {
  return readSfpColdSmtpConfig() !== null;
}

/**
 * #1249 — Probe the SMTP connection with a live verify() call (10s timeout).
 * Returns true when the transporter can reach the server, false otherwise.
 * Use before sending critical user-facing emails so we fail gracefully when
 * SMTP is temporarily down rather than queuing silently broken sends.
 */
export async function verifySmtpLive(): Promise<boolean> {
  if (!isSmtpConfigured()) return false;
  const t = getTransporter();
  if (!t) return false;
  try {
    await Promise.race([
      t.verify(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SMTP verify timeout")), 10_000)),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * What is known about a send that did not succeed.
 *  - "unsent": refused before any bytes left this process, or rejected by the server before it accepted
 *    the message. Safe to treat as not delivered.
 *  - "uncertain": the connection failed after the message body was transmitted. The server may or may not
 *    have accepted it, so it must never be treated as unsent or retried automatically.
 */
export type SmtpSendOutcome = "sent" | "unsent" | "uncertain";
export interface SmtpSendResult {
  success: boolean;
  messageId?: string;
  fromAddress?: string;
  error?: string;
  outcome?: SmtpSendOutcome;
  sfpFailure?: import("./sfp-delivery").SfpFailure;
  sentContent?: import("./outbound-send-log").SentEmailContent;
  smtpReceipt?: import("./outbound-send-log").SmtpAcceptanceReceipt;
}

/** Conservative: only errors that prove the message was not accepted are "unsent". */
export function classifySmtpFailure(err: any): SmtpSendOutcome {
  const command = String(err?.command ?? "").toUpperCase();
  const code = String(err?.code ?? "");
  const responseCode = Number(err?.responseCode);
  const beforeData = ["EHLO", "HELO", "STARTTLS", "AUTH", "MAIL FROM", "RCPT TO", "API"].includes(command);
  if (code === "EAUTH" || code === "EENVELOPE" || code === "EMESSAGE" || code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "EDNS") return "unsent";
  // nodemailer reports every connection-level failure, including a connection lost AFTER the body was sent, as
  // command "CONN". Only the connect-phase messages prove nothing was transmitted; anything else is uncertain.
  if (command === "CONN") {
    const message = String(err?.message ?? "");
    const errno = String(err?.errno ?? err?.syscall ?? "");
    return /^(Connection timeout|Greeting never received)/i.test(message)
      || ["ECONNREFUSED", "ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH"].includes(errno) ? "unsent" : "uncertain";
  }
  if (beforeData) return "unsent";
  // A reply to the end of DATA with a final 4xx/5xx status means the server declined the message.
  if (command.startsWith("DATA") && Number.isFinite(responseCode) && responseCode >= 400 && responseCode < 600) return "unsent";
  return "uncertain";
}

/** Public SMTP entry point. Failures carry an outcome so callers can tell "not sent" from "unknown". */
export async function sendSmtpEmail(params: Omit<Parameters<typeof sendSmtpEmailCore>[0], "salesInbox">): Promise<SmtpSendResult> {
  return withSmtpOutcome(await sendSmtpEmailCore(params));
}

/** The released SFP sequence worker is the only caller of this entry point. */
export async function sendSfpColdSmtpEmail(params: Omit<Parameters<typeof sendSmtpEmailCore>[0], "salesInbox">): Promise<SmtpSendResult> {
  return withSmtpOutcome(await sendSmtpEmailCore({
    ...params, category: "cold_outreach", commercialPurpose: "marketing_outreach",
  }, true));
}

type SalesInboxEnvelope = { messageId: string; inReplyTo?: string; references?: string[] };

/** Staff-initiated responses use the Sales transport and the normal pause and commercial checks. */
export async function sendSalesInboxEmail(params: {
  to: string; subject: string; html: string; text: string; contactId?: number; envelope: SalesInboxEnvelope;
}): Promise<SmtpSendResult> {
  const { envelope, ...message } = params;
  return withSmtpOutcome(await sendSmtpEmailCore({
    ...message, salesInbox: envelope, category: "support", commercialPurpose: "transactional_response",
  }, true));
}

function withSmtpOutcome(result: SmtpSendResult): SmtpSendResult {
  if (result.success) return { ...result, outcome: "sent" };
  return { ...result, outcome: result.outcome ?? "unsent" };
}

/**
 * Send an email via SMTP.
 *
 * Sender resolution order (when `category` is supplied):
 *   1. From/Reply-To are resolved from the sender policy registry.
 *   2. The explicit `from` param is ignored — policy is authoritative.
 *
 * When `category` is absent (legacy callers still migrating):
 *   From resolves as: params.from → SMTP_FROM env → SMTP_USER env → "support@libertybancard.com"
 *   A deprecation warning is logged. Callers MUST be updated to pass `category`.
 *
 * Either way, the resolved From address is checked against the prohibition
 * guard — no-reply/noreply on any Liberty Bancard domain throws immediately.
 */
async function sendSmtpEmailCore(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Preferred: supply message category; From/Reply-To are resolved from the policy registry. */
  category?: MessageCategory;
  /**
   * @deprecated Pass `category` instead. Only used when `category` is absent.
   * Will be removed once all callers are updated.
   */
  from?: string;
  /**
   * Reply-To address override. When `category` is supplied, the policy's
   * replyTo is used automatically; this param is ignored. Only effective
   * for legacy callers that do not pass `category`.
   */
  replyTo?: string;
  /**
   * Fully-qualified mailto: and/or https:// unsubscribe URLs for the
   * List-Unsubscribe header (RFC 2369). Providing an https URL also enables
   * one-click unsubscribe (RFC 8058) via List-Unsubscribe-Post.
   */
  unsubscribeMailto?: string;
  unsubscribeUrl?: string;
  /**
   * DB contact ID used to generate a signed CAN-SPAM unsubscribe token.
   * When provided, the injected footer contains a functional `/unsubscribe?t=…`
   * link. When absent, a reply-to-unsubscribe instruction is used instead.
   */
  contactId?: number;
  commercialPurpose?: "marketing_outreach" | "transactional_response";
  inboundRequestId?: string;
  intendedRecipientContactId?: number;
  /**
   * Operator seed test only. Never a bypass: the transport re-verifies, from durable state, that this exact message
   * was claimed for the one mailbox the operator authorized. No contact exists for a seed, so it can never touch,
   * suppress or unsubscribe a prospect. The global pause authority below still applies.
   */
  seedTest?: { receiptKey: string; occurrenceId: string };
  /**
   * Inbound acknowledgement owner only. Never a bypass: the pause authority re-verifies from durable state that this
   * exact message was prepared for this recipient and claimed under this token, and that the default-closed delivery
   * capability is open. Cannot be combined with a seed or marketing purpose.
   */
  inboundAck?: { effectId: string; attemptToken: string };
  /** Lead follow-up owner only; checked against its stored claim at the pause boundary. */
  leadFollowup?: { effectKey: string };
  /** Name shown beside the address. Honored only for a lead email. */
  senderName?: string;
  /** Fixed-recipient staff intake owner only; verified against its durable claim at the pause boundary. */
  teamIntakeAlert?: import("./team-intake-alerts").TeamIntakeClaim;
  phase7Attempt?: { idempotencyKey: string };
  salesInbox?: SalesInboxEnvelope;
}, useSfpColdTransport = false): Promise<SmtpSendResult> {
  // CRO-03C initial-batch continuations are evidence-only. This is a canonical
  // SMTP boundary, so an inherited fence records and terminalizes the attempt.
  await denyCro03cForbiddenEffect("smtp_email");
  const isCommercial = params.category === "cold_outreach" || params.commercialPurpose === "marketing_outreach";
  let neutral: "mailforge" | "sendgrid" | undefined;
  let seedLoader: CommercialComplianceLoader | undefined;
  if (params.seedTest) {
    const { verifySeedTransportCapability } = await import("./sfp-seed-authority");
    const verdict = await verifySeedTransportCapability(params, params.seedTest);
    if (!verdict.ok) return { success: false, error: verdict.error, outcome: "unsent" };
    seedLoader = verdict.complianceLoader;
    neutral = verdict.neutral;
  }
  let rendered;
  try {
    rendered = neutral ? {html: params.html, text: undefined, complianceConfig: undefined} : await renderEmailPartsForPurpose({
      html: params.html,
      text: params.text,
      purpose: isCommercial ? "marketing_outreach" : "transactional_response",
      contactId: params.contactId,
      ...(seedLoader ? { complianceLoader: seedLoader } : {}),
    });
  } catch (error: any) {
    return { success: false, error: error.message ?? "COMPLIANCE_CONFIGURATION_UNAVAILABLE" };
  }
  if ((useSfpColdTransport || seedLoader) && isCommercial && rendered.text) {
    // Keep the actual commercial disclosure and signed unsubscribe URL in both parts.
    rendered.text = rendered.text.replace(/^\[\/?CAN-SPAM-FOOTER\]\r?\n?/gm, "").trimEnd();
  }
  // Final commercial classification boundary. No-contact exceptions are limited
  // to server-owned operational/security sender categories, never marketing.
  const serverOwnedNoContactCategories = new Set<MessageCategory>([
    "internal_ops", "security", "onboarding", "support", "partners",
  ]);
  if (seedLoader) {
    // Authorized by the verified seed capability above; a seed has no contact by construction.
  } else if (params.contactId) {
    try {
      const { authorizeCommercialUse } = await import("./commercial-resolution");
      const trustedTransactionalCategories = new Set<MessageCategory>([
        "security", "onboarding", "support", "partners",
      ]);
      const purpose = params.commercialPurpose ??
          (params.category && trustedTransactionalCategories.has(params.category)
            ? "transactional_response"
            : "marketing_outreach");
      const hasInboundBinding = purpose === "transactional_response"
        && !!params.inboundRequestId?.trim()
        && params.intendedRecipientContactId === params.contactId;
      const decision = await authorizeCommercialUse({
        subjectType: "contact",
        subjectId: params.contactId,
        effect: purpose === "marketing_outreach"
          ? "marketing_outreach"
          : hasInboundBinding ? "inbound_transactional_acknowledgement" : "account_transactional",
        inboundRequestId: hasInboundBinding ? params.inboundRequestId : undefined,
        intendedRecipientId: hasInboundBinding ? params.intendedRecipientContactId : undefined,
      });
      if (!decision.effectiveDecision.allowed) {
        return { success: false, error: decision.effectiveDecision.reasonCode };
      }
    } catch {
      return { success: false, error: "COMMERCIAL_CLASS_UNKNOWN" };
    }
  } else if (!params.category || !serverOwnedNoContactCategories.has(params.category)) {
    return { success: false, error: "COMMERCIAL_CLASS_UNKNOWN" };
  }
  // ── Unavoidable pause authority gate (transport boundary) ────────────────
  // Every SMTP send must clear the canonical pause authority BEFORE any
  // network I/O. This is the final enforcement boundary.
  try {
    const { authorize, recheckEpoch, authorizeSeedSend, authorizeInboundAckSend, authorizeTeamIntakeAlertSend, authorizeLeadFollowupSend, recheckSeedLeaseEpoch } = await import("./outbound-pause-authority");
    const { registerInflight, deregisterInflight } = await import("./outbound-control-service");
    // An operator seed message asks the authority for a per-message seed lease (see outbound-pause-authority.ts). Every
    // other caller gets the ordinary decision, which a paused system always refuses.
    if (params.inboundAck && (params.seedTest || isCommercial)) {
      return { success: false, error: "ACK_PURPOSE_MISMATCH", outcome: "unsent" };
    }
    if (params.teamIntakeAlert && (params.seedTest || params.inboundAck || params.phase7Attempt || isCommercial || params.contactId || params.inboundRequestId || params.commercialPurpose || process.env.EMAIL_OVERRIDE_TO?.trim())) {
      return {success:false,error:"TEAM_INTAKE_PURPOSE_MISMATCH",outcome:"unsent"};
    }
    // An occurrence-bound receipt is authorized for the exact mailbox the requester submitted. A delivery override
    // would silently send it somewhere else (and mark the occurrence acknowledged), so it fails closed instead.
    if (params.inboundAck && process.env.EMAIL_OVERRIDE_TO?.trim()) {
      return { success: false, error: "ACK_DELIVERY_OVERRIDE_ACTIVE", outcome: "unsent" };
    }
    if (params.leadFollowup && (params.seedTest || params.inboundAck || params.teamIntakeAlert || params.phase7Attempt || isCommercial)) {
      return { success: false, error: "LEAD_FOLLOWUP_PURPOSE_MISMATCH", outcome: "unsent" };
    }
    const seedDecision = params.seedTest
      ? await authorizeSeedSend({ ...params, ...params.seedTest, receiptKey: params.seedTest.receiptKey })
      : params.inboundAck
        ? await authorizeInboundAckSend(params, params.inboundAck)
        : params.teamIntakeAlert
          ? await authorizeTeamIntakeAlertSend(params, params.teamIntakeAlert)
          : params.leadFollowup
            ? await authorizeLeadFollowupSend(params, params.leadFollowup)
            : null;
    const decision = seedDecision ?? await authorize({});
    if (seedDecision && !seedDecision.allowed) {
      return { success: false, error: seedDecision.error ?? `Outbound paused: ${seedDecision.reasonCode}`, outcome: "unsent" };
    }
    if (!decision.allowed) {
      // C-16 (#1626): redact recipient and subject in operational logs
      console.warn(
        `[SMTP] Blocked by pause authority: ${decision.reasonCode} ` +
        `(subject=${redactToken(params.subject)}, to=${redactToken(params.to)})`,
      );
      return { success: false, error: `Outbound paused: ${decision.reasonCode}` };
    }
    const token = crypto.randomUUID();
    await registerInflight(token, decision.epoch);
    try {
      const epochOk = seedDecision ? await recheckSeedLeaseEpoch(decision.epoch) : await recheckEpoch(decision.epoch);
      if (!epochOk) {
        return { success: false, error: "Outbound paused: epoch changed before send", ...(seedDecision ? { outcome: "unsent" as const } : {}) };
      }
      if (params.inboundAck) {
        // Final dispatch boundary for a receipt: the purpose capability (closed/expired/revoked) and every durable
        // binding are verified again, not only the global pause epoch. This never lifts or relaxes the pause.
        const { verifyAckTransportCapability } = await import("./inbound-acknowledgement");
        const final = await verifyAckTransportCapability(params, params.inboundAck);
        if (!final.ok) return { success: false, error: final.error, outcome: "unsent" };
      }
      if (params.leadFollowup) {
        // Same last look for a lead follow-up: a reply, booking, opt-out or the off switch may have just landed.
        const { verifyLeadFollowupEmail } = await import("./lead-followup");
        const final = await verifyLeadFollowupEmail(params, params.leadFollowup);
        if (!final.ok) return { success: false, error: final.error, outcome: "unsent" };
      }
      if (params.teamIntakeAlert) {
        const final=await (await import("./team-intake-alerts")).markTeamIntakeAlertDispatch(params,params.teamIntakeAlert);
        if(!final.ok)return {success:false,error:final.error,outcome:"unsent"};
        if(!await recheckSeedLeaseEpoch(decision.epoch))return {success:false,error:"TEAM_INTAKE_EPOCH_CHANGED",outcome:"unsent"};
      }
      if (neutral) {
        // Only the durable, one-use seed receipt can select a neutral staff transport.
        // Construct the envelope here, without carrying over caller-supplied headers.
        const sg = neutral === "sendgrid";
        const from = sg ? resolvePolicy("support").from : readSfpColdMailbox();
        if (from !== (sg ? "support@libertybancard.com" : "sales@meetlibertybancard.com") ||
            process.env.EMAIL_OVERRIDE_TO?.trim()) return {success:false, outcome:"unsent", error:"STAFF_ROUTE_MISMATCH"};
        assertNotProhibitedSync(from, "staff diagnostic");
        const config = sg ? {host: "smtp.sendgrid.net", port: 465, user:"apikey",
          pass: process.env.SMTP_HOST?.trim().toLowerCase() === "smtp.sendgrid.net" && process.env.SMTP_USER === "apikey"
            ? process.env.SMTP_PASS : process.env.SENDGRID_API_KEY} : readSfpColdSmtpConfig();
        if (!config?.pass || (!sg && /gmail|googlemail|sendgrid/i.test(config.host)))
          return {success:false, outcome:"unsent",error:"STAFF_ROUTE_UNAVAILABLE"};
        const transport = nodemailer.createTransport({
          host:config.host, port:config.port, secure:config.port===465, requireTLS:config.port!==465,
          auth:{user:config.user,pass:config.pass},disableFileAccess:true,disableUrlAccess:true,
          connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
        });
        const text = params.html.replace(/<\/p>/g,"\n\n").replace(/<p>/g,"").trim();
        const info = await transport.sendMail({from: "Liberty Bancard <"+from+">",replyTo:from,to:params.to,
          subject:params.subject,text,...(sg ? {headers:{"X-SMTPAPI":JSON.stringify({filters:{
            clicktrack:{settings:{enable:0}},opentrack:{settings:{enable:0}},subscriptiontrack:{settings:{enable:0}}
          }})}} : {})}).catch((failure: unknown) => {
          throw Object.assign(new Error("STAFF_SMTP_FAILED"), {staffOutcome: classifySmtpFailure(failure)});
        });
        const response=String(info.response ?? "").slice(0,4096);
        return {success:true,outcome:"sent",messageId:info.messageId,fromAddress:from,
          smtpReceipt:{response,queueId:/queued as ([a-z0-9_-]+)/i.exec(response)?.[1] ?? null},
          sentContent:{html:params.html,text}};
      }
      const result = await _sendSmtpEmailInner(
        { ...params, html: rendered.html, text: rendered.text },
        rendered.complianceConfig,
        useSfpColdTransport || Boolean(seedLoader),
      );
      if ((useSfpColdTransport || seedLoader) && result.success) {
        return { ...result, sentContent: { html: rendered.html, text: rendered.text ?? null } };
      }
      return result;
    } finally {
      deregisterInflight(token);
    }
  } catch (gateErr: any) {
    console.error(`[SMTP] Pause authority gate error — fail closed: ${gateErr.message}`);
    return { success: false, error: `Pause gate error: ${gateErr.message}` };
  }
}

async function _sendSmtpEmailInner(params: {
  teamIntakeAlert?: import("./team-intake-alerts").TeamIntakeClaim;
  to: string;
  subject: string;
  html: string;
  text?: string;
  category?: import("./sender-policy").MessageCategory;
  from?: string;
  replyTo?: string;
  unsubscribeMailto?: string;
  unsubscribeUrl?: string;
  contactId?: number;
  commercialPurpose?: "marketing_outreach" | "transactional_response";
  inboundAck?: { effectId: string; attemptToken: string };
  /** Lead follow-up owner only; checked against its stored claim at the pause boundary. */
  leadFollowup?: { effectKey: string };
  /** Name shown beside the address. Honored only for a lead email. */
  senderName?: string;
  phase7Attempt?: { idempotencyKey: string };
  salesInbox?: SalesInboxEnvelope;
}, complianceConfig: Awaited<ReturnType<typeof getCommercialComplianceConfig>> | undefined, useSfpColdTransport: boolean): Promise<SmtpSendResult> {
  let fromAddress: string;
  let replyToAddress: string | undefined;
  let displayName: string | undefined;

  if (params.category) {
    const policy = useSfpColdTransport ? resolveSfpColdSenderPolicy() : resolvePolicy(params.category);
    fromAddress = policy.from;
    replyToAddress = policy.replyTo;
    if (params.category === "cold_outreach" || params.salesInbox) displayName = policy.displayName;
    else if ((params.leadFollowup || params.inboundAck) && params.senderName) displayName = params.senderName.replace(/[\r\n]/g, " ");
  } else {
    // Legacy path — warn and fall back
    console.warn(
      `[SMTP] sendSmtpEmail called without 'category' for subject=${redactToken(params.subject)} to=${redactToken(params.to)}. ` +
      "Pass a MessageCategory so From/Reply-To are resolved from the sender policy. " +
      "This fallback will be removed in a future release.",
    );
    fromAddress = params.from || process.env.SMTP_FROM || process.env.SMTP_USER || "support@libertybancard.com";
    replyToAddress = params.replyTo;
  }

  // Prohibition guard — fail closed, never silently substitute
  try {
    assertNotProhibitedSync(fromAddress, `SMTP sendSmtpEmail From (subject="${params.subject}")`);
    if (replyToAddress) {
      assertNotProhibitedSync(replyToAddress, `SMTP sendSmtpEmail Reply-To (subject="${params.subject}")`);
    }
  } catch (prohibitErr: any) {
    console.error(`[SMTP] ${prohibitErr.message}`);
    return { success: false, error: prohibitErr.message };
  }

  let route: ReturnType<typeof verifiedMailforgeRoute> = null;
  let transport: SmtpTransporter | null;
  if (useSfpColdTransport) {
    if (params.phase7Attempt) return { success: false, error: "CRO07_SENDGRID_FEEDBACK_REQUIRED", outcome: "unsent" };
    const config = readSfpColdSmtpConfig();
    if (!config) return { success: false, error: "SFP_COLD_SMTP_CONFIGURATION_REQUIRED", outcome: "unsent" };
    if (process.env.EMAIL_OVERRIDE_TO?.trim()) return {success:false,error:"SFP_DELIVERY_OVERRIDE_ACTIVE",outcome:"unsent"};
    route = verifiedMailforgeRoute();
    const allowedCategory = params.salesInbox ? params.category === "support" : params.category === "cold_outreach";
    if (!allowedCategory || fromAddress.toLowerCase() !== config.from.toLowerCase()
        || replyToAddress?.toLowerCase() !== config.from.toLowerCase()) {
      return { success: false, error: "SFP_COLD_SMTP_SENDER_MISMATCH", outcome: "unsent" };
    }
    transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      requireTLS: config.port !== 465,
      ...(route ? { tls: { servername: config.host, rejectUnauthorized: true, minVersion: "TLSv1.2" as const } } : {}),
      auth: { user: config.user, pass: config.pass },
      ...(params.salesInbox ? { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 } : {}),
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  } else {
    transport = getTransporter();
    if (!transport) return { success: false, error: "SMTP not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS)" };
  }

  const isCommercial = params.category === "cold_outreach" || params.commercialPurpose === "marketing_outreach";
  const listUnsubscribeParts: string[] = [];
  if (isCommercial && complianceConfig?.ok) {
    listUnsubscribeParts.push(`<${complianceConfig.unsubscribeUrl}>`);
  } else {
    if (params.unsubscribeMailto) listUnsubscribeParts.push(`<mailto:${params.unsubscribeMailto}>`);
    if (params.unsubscribeUrl) listUnsubscribeParts.push(`<${params.unsubscribeUrl}>`);
  }

  const headers: Record<string, string> = {};
  if (listUnsubscribeParts.length > 0) {
    headers["List-Unsubscribe"] = listUnsubscribeParts.join(", ");
  }
  if ((isCommercial && complianceConfig?.ok) || params.unsubscribeUrl) {
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  // Test-mode recipient override — set EMAIL_OVERRIDE_TO to redirect all mail to one address
  const overrideTo = process.env.EMAIL_OVERRIDE_TO?.trim();
  if (overrideTo && params.salesInbox) {
    return { success: false, error: "SALES_INBOX_DELIVERY_OVERRIDE_ACTIVE", outcome: "unsent" };
  }
  if (overrideTo && params.leadFollowup) return { success: false, error: "LEAD_FOLLOWUP_DELIVERY_OVERRIDE_ACTIVE", outcome: "unsent" };
  if (overrideTo && (params.inboundAck || params.teamIntakeAlert)) {
    // Defense in depth: the gate above already refuses; the recipient checked by the acknowledgement authority must
    // be the recipient the provider receives.
    return { success: false, error: params.teamIntakeAlert ? "TEAM_INTAKE_DELIVERY_OVERRIDE_ACTIVE" : "ACK_DELIVERY_OVERRIDE_ACTIVE", outcome: "unsent" };
  }
  const effectiveTo = overrideTo || params.to;
  const effectiveSubject = overrideTo
    ? `[TEST → ${params.to}] ${params.subject}`
    : params.subject;
  if (overrideTo) {
    console.log(`[SMTP] EMAIL_OVERRIDE_TO active — redirecting to ${redactToken(overrideTo)} (original: ${redactToken(params.to)})`);
  }

  const finalFromHeader = displayName ? `"${displayName.replace(/["\\]/g, "")}" <${fromAddress}>` : fromAddress;
  if(params.phase7Attempt){
    if(overrideTo)return {success:false,error:'CRO07_DELIVERY_OVERRIDE_ACTIVE',outcome:'unsent'};
    try{const {bindPhase7FinalEnvelope}=await import('./sequence-ab-authority');await bindPhase7FinalEnvelope({idempotencyKey:params.phase7Attempt.idempotencyKey,to:effectiveTo,subject:effectiveSubject,html:params.html,text:params.text,from:fromAddress,fromHeader:finalFromHeader,replyTo:replyToAddress,headers});}
    catch(e){return {success:false,error:e instanceof Error?e.message:'CRO07_FINAL_ENVELOPE_UNAVAILABLE',outcome:'unsent'};}
  }
  let messageId:string|undefined;
  try{messageId=await canonicalSmtpMessageId({contactId:params.contactId,recipient:effectiveTo,sender:fromAddress});}
  catch(error){return {success:false,outcome:'unsent',error:error instanceof Error?error.message:'CANONICAL_SMTP_IDENTITY_UNAVAILABLE'};}
  try {
    const info = await transport.sendMail({
      // Cold outreach shows the sender policy's person name (Scott Stevenson); the mailbox address is unchanged.
      from: finalFromHeader,
      to: effectiveTo,
      subject: effectiveSubject,
      ...(useSfpColdTransport ? {} : {html:params.html}),
      text: params.text,
      ...(replyToAddress ? { replyTo: replyToAddress } : {}),
      ...(messageId?{messageId}:{}),
      ...(params.salesInbox ? {
        messageId: params.salesInbox.messageId,
        inReplyTo: params.salesInbox.inReplyTo,
        references: params.salesInbox.references,
      } : {}),
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    });

    console.log(`[SMTP] Email sent to ${redactToken(effectiveTo)} from ${fromAddress} — messageId: ${info.messageId}`);
    const response = useSfpColdTransport && typeof info.response === "string"
      ? Buffer.from(info.response.replace(/\u0000/g, "").trim()).subarray(0, 4096).toString("utf8")
      : "";
    // Keep the final DATA reply even when the relay's queue ID format is unknown.
    const queueId = /\bqueued as\s+([a-z0-9_-]{1,128})(?=\s|$)/i.exec(response)?.[1]
      ?? /\bOK\s+id=([a-z0-9_-]{1,128})(?=\s|$)/i.exec(response)?.[1]
      ?? null;
    return {
      success: true, messageId: info.messageId, fromAddress, outcome: "sent",
      ...(response ? { smtpReceipt: { response, queueId, ...(route ? {route} : {}) } } : {}),
    };
  } catch (err: any) {
    console.error(`[SMTP] Failed to send email to ${redactToken(params.to)}:`, err.message);
    const outcome = classifySmtpFailure(err);
    return { success: false, error: err.message, outcome,
      ...(useSfpColdTransport && outcome === "unsent" ? { sfpFailure: sfpFailure(err) } : {}) };
  }
}
