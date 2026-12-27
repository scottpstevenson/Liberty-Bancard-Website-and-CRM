/**
 * Durable authority for the operator seed test. A seed message is a real message from the real cold sender to ONE
 * mailbox the operator explicitly authorized. It is not a prospect: it has no contact, enrollment, intent, release,
 * send-log row or capacity count, and its unsubscribe link records a seed event only.
 *
 * The SMTP transport re-verifies everything here from durable state (it never trusts a caller's flag), and the
 * global outbound pause authority still applies to the send.
 */
import { createHash } from "node:crypto";
import { pool } from "../db";
import type { CommercialComplianceLoader } from "./can-spam-footer";

export const SEED_AUTHORIZATION_KEY = "sfp_seed_test_authorization";
export const seedReceiptKey = (idempotencyKey: string) => `sfp_seed_test_receipt:${idempotencyKey}`;
export const seedUnsubscribeKey = (occurrenceId: string) => `sfp_seed_test_unsubscribe:${occurrenceId}`;
export const SEED_MAX_MESSAGES = 3;
export const SEED_MAX_AUTHORIZATION_HOURS = 24;

export interface SeedAuthorization {
  mailbox: string; mailboxHash: string; nonce: string;
  authorizedBy: string; authorizedAt: string; expiresAt: string;
  maxMessages: number; sentCount: number;
  unsubscribedAt: string | null; revokedAt: string | null;
}
/** claimed = admitted by the seed service; sending = consumed by the transport (single use); then sent | unsent | uncertain. */
export type SeedReceiptState = "claimed" | "sending" | "sent" | "unsent" | "uncertain";
/** A claim is a short lease. A claim that was never consumed within this window can no longer authorize a send. */
export const SEED_CLAIM_LEASE_MS = 10 * 60_000;
export interface SeedReceipt {
  workerEnrollmentId?: number;
  state: SeedReceiptState; mailboxHash: string; occurrenceId: string; requestFingerprint: string;
  packageKey: string; stepOrder: number; subjectHash: string; bodyHash: string;
  /** sha256 of the exact rendered subject and html the operator approved; the transport recomputes it. */
  messageHash: string; previewHash: string;
  claimedAt: string; finishedAt: string | null; messageId: string | null; error: string | null; actorId: string;
  fromAddress?: string;
  replyReceivedAt?: string;
  bouncedAt?: string;
  rejection?: string;
}

const MAILBOX_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const normalizeSeedMailbox = (raw: unknown): string | null => {
  const value = String(raw ?? "").trim().toLowerCase();
  return MAILBOX_RE.test(value) && value.length <= 254 ? value : null;
};
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const seedMessageHash = (subject: string, html: string) => sha256(JSON.stringify([subject, html]));
export const hashSeedMailbox = (mailbox: string) => sha256(`seed-mailbox:${mailbox}`);

export async function readSeedAuthorization(): Promise<SeedAuthorization | null> {
  const row = (await pool.query("SELECT value FROM system_settings WHERE key=$1", [SEED_AUTHORIZATION_KEY])).rows[0];
  return (row?.value as SeedAuthorization | undefined) ?? null;
}

/** Why a seed send cannot proceed under this authorization, or null when it may. */
export function seedAuthorizationProblem(auth: SeedAuthorization | null, now = new Date()): string | null {
  if (!auth) return "SEED_NOT_AUTHORIZED";
  if (auth.revokedAt) return "SEED_AUTHORIZATION_REVOKED";
  if (new Date(auth.expiresAt).getTime() <= now.getTime()) return "SEED_AUTHORIZATION_EXPIRED";
  if (auth.unsubscribedAt) return "SEED_MAILBOX_UNSUBSCRIBED";
  if (auth.sentCount >= auth.maxMessages) return "SEED_MESSAGE_LIMIT_REACHED";
  return null;
}

/**
 * Transport-side verification. Everything is re-read from durable state: the authorization must be live, the
 * recipient must be exactly the authorized mailbox, the receipt must be this claimed message, and the caller must
 * not be attaching the message to any contact or inbound request. Returns the compliance loader whose unsubscribe
 * link is a seed link (never a contact link).
 */
export async function verifySeedTransportCapability(
  params: { to: string; subject: string; html: string; text?: string; category?: string; contactId?: number;
    intendedRecipientContactId?: number; inboundRequestId?: string; commercialPurpose?: string },
  capability: { receiptKey: string; occurrenceId: string },
): Promise<{ ok: true; neutral?: "mailforge" | "sendgrid"; complianceLoader: CommercialComplianceLoader } | { ok: false; error: string }> {
  try {
    if (params.category !== "cold_outreach") return { ok: false, error: "SEED_CATEGORY_MUST_BE_COLD_OUTREACH" };
    if (params.contactId !== undefined || params.intendedRecipientContactId !== undefined || params.inboundRequestId) {
      return { ok: false, error: "SEED_MUST_NOT_REFERENCE_A_CONTACT" };
    }
    if (process.env.EMAIL_OVERRIDE_TO?.trim()) return { ok: false, error: "SEED_REFUSED_WHILE_DELIVERY_REDIRECT_ACTIVE" };
    const auth = await readSeedAuthorization();
    // A message already counted at claim time must still be sendable, so the limit is not re-checked here.
    const problem = seedAuthorizationProblem(auth ? { ...auth, sentCount: 0 } : auth);
    if (problem) return { ok: false, error: problem };
    const recipient = normalizeSeedMailbox(params.to);
    if (!recipient || recipient !== auth!.mailbox) return { ok: false, error: "SEED_RECIPIENT_NOT_THE_AUTHORIZED_MAILBOX" };
    const receipt = (await pool.query("SELECT value FROM system_settings WHERE key=$1", [capability.receiptKey]))
      .rows[0]?.value as SeedReceipt | undefined;
    if (!receipt || receipt.state !== "claimed") return { ok: false, error: "SEED_RECEIPT_NOT_CLAIMED" };
    if (receipt.mailboxHash !== auth!.mailboxHash || receipt.occurrenceId !== capability.occurrenceId) {
      return { ok: false, error: "SEED_RECEIPT_MISMATCH" };
    }
    if (Date.now() - new Date(receipt.claimedAt).getTime() > SEED_CLAIM_LEASE_MS) return { ok: false, error: "SEED_CLAIM_EXPIRED" };
    // The lease is for exactly the message the operator approved: same rendered subject and body, nothing appended.
    if (params.text || receipt.messageHash !== seedMessageHash(params.subject, params.html)) {
      return { ok: false, error: "SEED_MESSAGE_NOT_THE_APPROVED_MESSAGE" };
    }
    if (receipt.packageKey.startsWith("staff.")) {
      const { permitsStaffEnrollment } = await import("./sfp-seed-test");
      const bound = await pool.query(`SELECT 1 FROM system_settings WHERE key=$1 AND value->>'occurrenceId'=$2
        AND EXISTS (SELECT 1 FROM system_settings WHERE key='coldEmailChannelPaused' AND value='true'::jsonb)
        AND NOT EXISTS (SELECT 1 FROM contacts WHERE lower(trim(email))=$3)`,
        ["staff_placement_v1:" + receipt.mailboxHash + ":" + receipt.packageKey, receipt.occurrenceId, recipient]);
      if (!bound.rowCount || !permitsStaffEnrollment(recipient) || receipt.stepOrder !== 1)
        return { ok:false, error:"STAFF_DIAGNOSTIC_GUARD" };
      const { comparisons, openComparison } = await import("./sfp-comparison");
      if (comparisons.includes(receipt.packageKey) && !openComparison()) return {ok:false,error:"COMPARISON_EXPIRED"};
      if (receipt.packageKey === comparisons[0] || receipt.packageKey === "staff.mailforge.neutral" || receipt.packageKey === "staff.sendgrid.neutral") {
        return { ok:true, neutral:receipt.packageKey === "staff.sendgrid.neutral" ? "sendgrid" : "mailforge",
          complianceLoader: async () => ({ok:false, error:"STAFF_NEUTRAL_ONLY"}) };
      }
      if (!([...comparisons,"staff.mailforge.direct","staff.mailforge.direct23","staff.mailforge.short23"].includes(receipt.packageKey))) return {ok:false,error:"STAFF_DIAGNOSTIC_UNKNOWN"};
    }
    const { getCommercialComplianceConfig } = await import("./can-spam-footer");
    const { generateSeedUnsubscribeToken } = await import("./unsubscribe-token");
    return {
      ok: true,
      complianceLoader: async () => {
        const base = await getCommercialComplianceConfig();
        if (!base.ok) return base;
        const appUrl = process.env.APP_URL?.trim();
        let origin: string;
        try {
          const parsed = new URL(appUrl ?? "");
          if (parsed.protocol !== "https:") throw new Error("https required");
          origin = parsed.origin;
        } catch { return { ok: false, error: "COMPLIANCE_APP_URL_INVALID" }; }
        try {
          return { ...base, unsubscribeUrl: `${origin}/unsubscribe?t=${encodeURIComponent(generateSeedUnsubscribeToken(capability.occurrenceId))}` };
        } catch { return { ok: false, error: "COMPLIANCE_UNSUBSCRIBE_SECRET_MISSING" }; }
      },
    };
  } catch {
    return { ok: false, error: "SEED_AUTHORITY_UNAVAILABLE" };
  }
}

/**
 * Single use: the first caller to move this exact claim to "sending" wins; every other caller is refused. After this
 * the claim can never authorize another send, whatever happens to the network call.
 */
export async function consumeSeedClaim(receiptKey: string, occurrenceId: string): Promise<boolean> {
  const result = await pool.query(
    `UPDATE system_settings SET value=jsonb_set(value,'{state}','"sending"'), updated_at=NOW()
      WHERE key=$1 AND value->>'state'='claimed' AND value->>'occurrenceId'=$2`, [receiptKey, occurrenceId]);
  return (result.rowCount ?? 0) === 1;
}

/** A final DSN updates only the matched test, preserving its SMTP receipt and send authority. */
export async function recordSeedBounce(input: {
  sender: string; recipient: string; messageId: string; receivedAt: Date; status: string; rejection?: string;
}): Promise<"applied" | "duplicate" | "ignored"> {
  const recipient = normalizeSeedMailbox(input.recipient);
  if (!recipient || !input.messageId || !Number.isFinite(input.receivedAt.getTime()) ||
      !/^(?:4\.4\.7|5\.\d{1,3}\.\d{1,3})$/.test(input.status)) return "ignored";
  const rejection = input.rejection && /^5\d\d 5\.\d{1,3}\.\d{1,3}(?: [A-Z0-9]{2,12})?$/.test(input.rejection)
    ? input.rejection : input.status;
  const result = await pool.query<{ outcome: "applied" | "duplicate" | "ignored" }>(
    `WITH candidates AS (
      SELECT r.key FROM system_settings r JOIN sfp_seed_sent_emails e
        ON e.occurrence_id::text = r.value->>'occurrenceId'
      WHERE starts_with(r.key, 'sfp_seed_test_receipt:') AND r.value->>'state'='sent'
        AND r.value->>'mailboxHash'=$1 AND r.value->>'fromAddress'=$2 AND r.value->>'messageId'=$3
        AND lower(e.recipient)=$4 AND lower(e.sender)=$2 AND e.sent_at <= $5::timestamptz
      LIMIT 2
    ), matched AS (SELECT min(key) AS key FROM candidates HAVING count(*)=1),
    recorded AS (
      UPDATE system_settings r SET value=r.value || jsonb_build_object('bouncedAt',$5::text,'rejection',$6::text),
        updated_at=now() FROM matched WHERE r.key=matched.key AND NOT (r.value ? 'bouncedAt') RETURNING r.key
    )
    SELECT CASE WHEN EXISTS (SELECT 1 FROM recorded) THEN 'applied'
      WHEN EXISTS (SELECT 1 FROM matched) THEN 'duplicate' ELSE 'ignored' END AS outcome`,
    [hashSeedMailbox(recipient), input.sender, input.messageId, recipient, input.receivedAt.toISOString(), rejection]);
  return result.rows[0].outcome;
}

/** Confirm the staff mailbox's reply on its seed receipt without adding a contact or changing a sequence. */
export async function recordSeedReply(input: {
  fromAddress: string; salesRecipients: string[]; messageIds: string[]; receivedAt: Date;
}): Promise<"applied" | "duplicate" | "ignored"> {
  const sender = normalizeSeedMailbox(input.fromAddress);
  if (!sender) return "ignored";
  const result = await pool.query<{ outcome: "applied" | "duplicate" | "ignored" }>(
    `WITH candidates AS (
      SELECT key FROM system_settings
      WHERE key LIKE 'sfp_seed_test_receipt:%' AND value->>'state'='sent'
        AND value->>'mailboxHash'=$1 AND value->>'fromAddress'=ANY($2::text[])
        AND value->>'messageId'=ANY($3::text[]) AND value->>'finishedAt'<=$4
      LIMIT 2
    ), matched AS (
      SELECT min(key) AS key FROM candidates HAVING count(*)=1
    ), recorded AS (
      UPDATE system_settings AS receipt
      SET value=jsonb_set(receipt.value,'{replyReceivedAt}',to_jsonb($4::text)), updated_at=now()
      FROM matched WHERE receipt.key=matched.key AND NOT (receipt.value ? 'replyReceivedAt')
      RETURNING receipt.key
    )
    SELECT CASE WHEN EXISTS (SELECT 1 FROM recorded) THEN 'applied'
      WHEN EXISTS (SELECT 1 FROM matched) THEN 'duplicate' ELSE 'ignored' END AS outcome`,
    [hashSeedMailbox(sender), input.salesRecipients, input.messageIds, input.receivedAt.toISOString()],
  );
  return result.rows[0].outcome;
}

/**
 * Apply a seed unsubscribe. Records a seed event and ends the seed authorization for that mailbox. It touches no
 * contact, consent record, suppression or sequence, and is idempotent per occurrence.
 */
export async function applySeedUnsubscribe(occurrenceId: string): Promise<{ recorded: boolean; known: boolean }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT key, value FROM system_settings WHERE key LIKE 'sfp_seed_test_receipt:%' AND value->>'occurrenceId'=$1 FOR UPDATE`,
      [occurrenceId]);
    const receipt = found.rows[0]?.value as SeedReceipt | undefined;
    if (!receipt) { await client.query("COMMIT"); return { recorded: false, known: false }; }
    const event = { occurrenceId, mailboxHash: receipt.mailboxHash, receiptKey: found.rows[0].key, at: new Date().toISOString() };
    const inserted = await client.query(
      `INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW()) ON CONFLICT(key) DO NOTHING RETURNING id`,
      [seedUnsubscribeKey(occurrenceId), JSON.stringify(event)]);
    await client.query(
      `UPDATE system_settings SET value=jsonb_set(value,'{unsubscribedAt}',to_jsonb($2::text)), updated_at=NOW()
        WHERE key=$1 AND value->>'mailboxHash'=$3 AND value->>'unsubscribedAt' IS NULL`,
      [SEED_AUTHORIZATION_KEY, event.at, receipt.mailboxHash]);
    await client.query("COMMIT");
    return { recorded: (inserted.rowCount ?? 0) > 0, known: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
