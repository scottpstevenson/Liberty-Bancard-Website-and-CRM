import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { recordInboundEventInTx } from "./communication-events";
import { communicationContactLockKey } from "./communication-contact-lock";
import { SFP_LAUNCH_SEQUENCE_FAMILY_PREFIX } from "./cro03/sfp-launch-content";
import { isSfpSalesAddress } from "./sender-policy";
import { recordSeedReply } from "./sfp-seed-authority";
import { classifyMailboxMessage, extractAddresses, type MailboxMessageHeaders } from "./website-email-contracts";
import { isFinalDsnFailureStatus, rfcMessageIds } from "./sfp-imap-message";

function configuredReaderAccount(): string | undefined {
  return process.env.SFP_COLD_REPLY_GMAIL_ACCOUNT?.trim().toLowerCase() || undefined;
}

export async function isSfpSalesReplyReaderReady(): Promise<boolean> {
  if (process.env.SFP_COLD_IMAP_HOST?.trim()) {
    const { salesImapReaderReady } = await import("./sfp-sales-imap-reader");
    return salesImapReaderReady();
  }
  const account = configuredReaderAccount();
  if (!account) return false;
  const { readGmailSenderEvidence } = await import("./gmail-oauth");
  if ((await readGmailSenderEvidence()).account !== account) return false;
  const result = await db.execute(sql`
    SELECT 1 FROM gmail_mailbox_reader_state
    WHERE account_email = ${account} AND state = 'active'
      AND history_cursor IS NOT NULL AND last_error IS NULL AND phase7_history_complete = TRUE
      AND last_success_at > now() - interval '10 minutes'
  `);
  return result.rows.length === 1;
}

type SalesReplyMessage = {
  providerMessageId: string;
  threadId: string | null;
  receivedAt: Date | null;
  headers: MailboxMessageHeaders;
  recipientHeaders: readonly (string | null)[];
};

/** Project a correlated human reply from Gmail into the CRM's existing Inbox and reply-stop authority. */
export async function recordSfpSalesReply(
  account: string,
  message: SalesReplyMessage,
  now: Date,
): Promise<"applied" | "duplicate" | "ignored"> {
  if (account.toLowerCase() !== configuredReaderAccount()) return "ignored";
  return recordSalesReply(account, message, now, "gmail");
}

/** Only the authenticated, read-only Mailforge reader calls this path. */
export function recordSfpMailforgeReply(account: string, message: SalesReplyMessage, now: Date) {
  if (!isSfpSalesAddress(account) || account !== process.env.SFP_COLD_SMTP_USER?.trim().toLowerCase()) {
    return Promise.resolve("ignored" as const);
  }
  return recordSalesReply(account, message, now, "mailforge_imap");
}

async function recordSalesReply(account: string, message: SalesReplyMessage, now: Date, source: "gmail" | "mailforge_imap"):
  Promise<"applied" | "duplicate" | "ignored"> {
  if (!message.providerMessageId) return "ignored";
  const salesRecipients = source === "mailforge_imap"
    ? [account] : [...new Set(message.recipientHeaders.flatMap(extractAddresses).filter(isSfpSalesAddress))];
  if (!salesRecipients.length) return "ignored";
  const { receivedAt, headers } = message;
  if (!receivedAt || !Number.isFinite(receivedAt.getTime()) || receivedAt.getTime() > now.getTime() + 60_000) return "ignored";
  if (headers.labelIds.some((label) => ["SPAM", "TRASH", "DRAFT"].includes(label))) return "ignored";
  const classification = classifyMailboxMessage(headers);
  if (classification.fromSentFolder || !classification.fromAddress || classification.kind === "auto_reply" || classification.kind === "bounce") return "ignored";
  const messageIds = rfcMessageIds(headers.inReplyTo?.trim() || headers.references || "");
  if (!messageIds.length) return "ignored";
  const matches = await db.execute<{ contact_id: number; enrollment_id: number | null; send_id: number }>(sql`
    SELECT DISTINCT ON (send.contact_id, enrollment.id)
      send.contact_id, enrollment.id AS enrollment_id, send.id AS send_id
    FROM outbound_send_log send
    LEFT JOIN sequence_enrollments enrollment
      ON enrollment.id = send.sequence_enrollment_id AND enrollment.contact_id = send.contact_id
    LEFT JOIN follow_up_sequences sequence ON sequence.id = send.sequence_id AND sequence.id = enrollment.sequence_id
    WHERE send.channel = 'email_smtp'
      AND lower(send.from_address) IN (${sql.join(salesRecipients.map((address) => sql`${address}`), sql`, `)})
      AND lower(send.to_address) = ${classification.fromAddress}
      AND send.provider_message_id IN (${sql.join(messageIds.map((id) => sql`${id}`), sql`, `)})
      AND send.sent_at <= ${receivedAt}
      AND ((sequence.sequence_family LIKE ${SFP_LAUNCH_SEQUENCE_FAMILY_PREFIX + "%"}
            AND COALESCE(enrollment.metadata, '{}'::jsonb) ? 'canonicalRelease')
           OR (send.idempotency_key LIKE 'sales-inbox:%' AND send.contact_id IS NOT NULL))
    ORDER BY send.contact_id, enrollment.id, send.sent_at DESC, send.id DESC
    LIMIT 2
  `);
  if (!matches.rows.length) {
    return recordSeedReply({ fromAddress: classification.fromAddress, salesRecipients, messageIds, receivedAt });
  }
  if (matches.rows.length !== 1) return "ignored";
  const match = matches.rows[0];
  const externalId = createHash("sha256").update(`sfp-${source}:${account.toLowerCase()}:${message.providerMessageId}`).digest("hex");
  const subject = headers.subject?.trim().slice(0, 300) || "Sales email reply";
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${communicationContactLockKey(match.contact_id).toString()}::bigint)`);
    const prior = await tx.execute(sql`
      SELECT 1 FROM communication_events
      WHERE contact_id = ${match.contact_id} AND direction = 'inbound' AND channel = 'email'
        AND automation_stop_reason = 'sfp_sales_reply'
        AND (external_message_id = ${externalId} OR metadata->'sfp'->>'sendId' = ${String(match.send_id)})
    `);
    if (prior.rows.length) return "duplicate";
    const eventId = await recordInboundEventInTx(tx, {
      contactId: match.contact_id,
      channel: "email",
      provider: source === "gmail" ? "gmail" : "smtp",
      subject,
      automationStopped: true,
      automationStopReason: "sfp_sales_reply",
      externalMessageId: externalId,
      occurredAt: receivedAt,
      metadata: { sfp: { sendId: match.send_id, enrollmentId: match.enrollment_id, threadId: message.threadId, source } },
    });
    await tx.execute(sql`
      INSERT INTO audit_logs (action, entity_type, entity_id, actor_type, details)
      VALUES ('email_inbound', 'contact', ${match.contact_id}, 'system',
        ${JSON.stringify({ subject, snippet: `${subject}\nRead the reply in the shared sales inbox.`, channel: "email", communicationEventId: eventId })}::jsonb)
    `);
    return "applied";
  });
}

/** Record a final delivery failure against the exact SMTP receipt and failed recipient. */
export async function recordSfpMailforgeBounce(input: {
  sender: string; recipient: string; messageId: string; status: string; receivedAt: Date;
  originalSubject?: string; originalDate?: string;
}): Promise<"applied" | "duplicate" | "ignored"> {
  if (!isSfpSalesAddress(input.sender) || input.sender !== process.env.SFP_COLD_SMTP_USER?.trim().toLowerCase() ||
      !isFinalDsnFailureStatus(input.status) || !Number.isFinite(input.receivedAt.getTime())) return "ignored";
  const sentDomain = input.sender.slice(input.sender.lastIndexOf("@") + 1);
  const alertSuffix = `@${sentDomain}-alert>`;
  const originalTime = Date.parse(input.originalDate ?? "");
  // Some delivery reports append -alert to the original Message-ID domain. Require
  // the returned subject and original time as additional evidence for this form.
  const alertMatch = input.messageId.endsWith(alertSuffix) && input.originalSubject && Number.isFinite(originalTime)
    ? sql`OR (l.provider_message_id = ${input.messageId.slice(0, -alertSuffix.length) + `@${sentDomain}>`}
      AND l.subject = ${input.originalSubject}
      AND abs(extract(epoch FROM l.sent_at - ${new Date(originalTime)}::timestamptz)) <= 120)`
    : sql``;
  const result = await db.execute<{ id: number; contact_id: number | null; sequence_enrollment_id: number | null; provider_message_id: string }>(sql`
    SELECT l.id, l.contact_id, l.sequence_enrollment_id, l.provider_message_id
    FROM outbound_send_log l
    LEFT JOIN sequence_enrollments e ON e.id = l.sequence_enrollment_id AND e.contact_id = l.contact_id
    LEFT JOIN follow_up_sequences s ON s.id = l.sequence_id AND s.id = e.sequence_id
    WHERE l.channel = 'email_smtp' AND lower(l.from_address) = ${input.sender}
      AND lower(l.to_address) = ${input.recipient} AND (l.provider_message_id = ${input.messageId} ${alertMatch})
      AND l.sent_at <= ${input.receivedAt}
      AND ((s.sequence_family LIKE ${SFP_LAUNCH_SEQUENCE_FAMILY_PREFIX + "%"}
            AND coalesce(e.metadata, '{}'::jsonb) ? 'canonicalRelease')
           OR l.idempotency_key LIKE 'sales-inbox:%')
    LIMIT 2
  `);
  if (result.rows.length !== 1) return "ignored";
  const match = result.rows[0];
  const deliveryFailure = input.status === "4.4.7" ? "delivery time expired" : "permanent delivery failure";
  return db.transaction(async (tx) => {
    if (match.contact_id != null) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${communicationContactLockKey(match.contact_id).toString()}::bigint)`);
    }
    const changed = await tx.execute(sql`
      UPDATE outbound_send_log SET status = 'bounced', failed_at = ${input.receivedAt},
        failure_reason = ${`Mailforge ${deliveryFailure} (${input.status})`}, updated_at = now()
      WHERE id = ${match.id} AND provider_message_id = ${match.provider_message_id} AND status IN ('sent', 'delivered')
      RETURNING id
    `);
    if (!changed.rows.length) return "duplicate";
    if (match.sequence_enrollment_id != null) {
      await tx.execute(sql`
        UPDATE sequence_enrollments SET status = 'completed', next_action_at = NULL, completed_at = now(), updated_at = now(),
          metadata = coalesce(metadata, '{}'::jsonb) || ${JSON.stringify({ terminal: { category: "delivery", reason: "email_bounced" } })}::jsonb
        WHERE id = ${match.sequence_enrollment_id} AND contact_id = ${match.contact_id} AND status IN ('active', 'paused')
      `);
    }
    await tx.execute(sql`
      INSERT INTO audit_logs (action, entity_type, entity_id, actor_type, details)
      VALUES ('sfp_sales_email_bounced', ${match.contact_id == null ? "outbound_send" : "contact"}, ${match.contact_id ?? match.id}, 'system',
        ${JSON.stringify({ sendId: match.id, enrollmentId: match.sequence_enrollment_id, deliveryStatus: input.status })}::jsonb)
    `);
    return "applied";
  });
}
