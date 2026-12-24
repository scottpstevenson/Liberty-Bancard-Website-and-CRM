import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { recordInboundEventInTx } from "./communication-events";
import { communicationContactLockKey } from "./communication-contact-lock";
import { SFP_LAUNCH_SEQUENCE_FAMILY_PREFIX } from "./cro03/sfp-launch-content";
import { isSfpSalesAddress } from "./sender-policy";
import { recordSeedBounce, recordSeedReply } from "./sfp-seed-authority";
import { classifyMailboxMessage, extractAddresses, type MailboxMessageHeaders } from "./website-email-contracts";
import { isFinalDsnFailureStatus, rfcMessageIds } from "./sfp-imap-message";
import { recordReachabilityObservation } from "./consent-authority";
import { sanitizeAuditPayload } from "./audit-sanitizer";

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
  legacyProviderMessageId?: string;
  salesMessageId?: string;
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
  const directIds = rfcMessageIds(headers.inReplyTo ?? "");
  const messageIds = directIds.length ? directIds : rfcMessageIds(headers.references ?? "");
  if (!messageIds.length) return "ignored";
  const matches = await db.execute<{ contact_id: number; enrollment_id: number | null; send_id: number; sender: string }>(sql`
    SELECT DISTINCT ON (send.contact_id, enrollment.id)
      send.contact_id, enrollment.id AS enrollment_id, send.id AS send_id, lower(send.from_address) AS sender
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
  const inboxHref = message.salesMessageId
    ? `/dashboard/comms-hub?view=sales${message.salesMessageId.startsWith("j:") ? "&salesFolder=junk" : ""}&salesMessage=${encodeURIComponent(message.salesMessageId)}`
    : "/dashboard/comms-hub?view=sales";
  if (matches.rows.length !== 1) {
    const identity = rfcMessageIds(headers.messageId ?? "")[0] ?? message.providerMessageId;
    const key = createHash("sha256").update(JSON.stringify([classification.fromAddress, identity])).digest("hex");
    await db.execute(sql`INSERT INTO notifications (channel,title,message,type,command_key,metadata)
      VALUES ('internal','Sales reply needs review','More than one sent email matches this reply. Review the message and contact history before responding.',
        'alert',${`sales-reply-review:${key}`},${JSON.stringify({ link: inboxHref, audienceRoles: ["admin"], eventType: "sales_reply_review" })}::jsonb)
      ON CONFLICT (command_key) WHERE command_key IS NOT NULL DO NOTHING`);
    return "ignored";
  }
  const match = matches.rows[0];
  const providerId = (id: string) => createHash("sha256").update(`sfp-${source}:${account.toLowerCase()}:${id}`).digest("hex");
  const ids = rfcMessageIds(headers.messageId ?? "");
  const messageKey = ids.length === 1 ? createHash("sha256")
    .update(JSON.stringify(["sfp-sales-reply", match.sender, classification.fromAddress, ids[0]]))
    .digest("hex") : null;
  const fallbackId = providerId(message.providerMessageId);
  const legacyId = message.legacyProviderMessageId ? providerId(message.legacyProviderMessageId) : fallbackId;
  const externalId = messageKey ?? fallbackId;
  const subject = headers.subject?.trim().slice(0, 300) || "Sales email reply";
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${communicationContactLockKey(match.contact_id).toString()}::bigint)`);
    const prior = await tx.execute<{ id: number }>(sql`
      SELECT id FROM communication_events
      WHERE contact_id = ${match.contact_id} AND direction = 'inbound' AND channel = 'email'
        AND automation_stop_reason = 'sfp_sales_reply'
        AND (external_message_id IN (${externalId}, ${fallbackId}, ${legacyId}) OR metadata->'sfp'->>'messageKey' = ${messageKey})
      ORDER BY (external_message_id = ${externalId}) DESC, id
      LIMIT 1
    `);
    if (prior.rows[0]) {
      if (messageKey || message.salesMessageId) {
        await tx.execute(sql`UPDATE communication_events
          SET metadata = jsonb_set(metadata, '{sfp}', (metadata->'sfp') ||
            jsonb_strip_nulls(jsonb_build_object('messageKey',coalesce(metadata->'sfp'->>'messageKey',${messageKey}::text),
              'salesMessageId',coalesce(metadata->'sfp'->>'salesMessageId',${message.salesMessageId ?? null}::text))))
          WHERE id = ${prior.rows[0].id} AND
            ((metadata->'sfp'->>'messageKey' IS NULL AND ${messageKey}::text IS NOT NULL)
             OR (metadata->'sfp'->>'salesMessageId' IS NULL AND ${message.salesMessageId ?? null}::text IS NOT NULL))`);
      }
      return "duplicate";
    }
    const eventId = await recordInboundEventInTx(tx, {
      contactId: match.contact_id,
      channel: "email",
      provider: source === "gmail" ? "gmail" : "smtp",
      subject,
      automationStopped: true,
      automationStopReason: "sfp_sales_reply",
      externalMessageId: externalId,
      occurredAt: receivedAt,
      metadata: { nativeAccountId:account.toLowerCase(),nativeMessageId:message.salesMessageId ?? message.providerMessageId,nativeThreadId:message.threadId,providerAccountId:createHash("sha256").update((source==="gmail"?"gmail-account:":"sales-account:")+account.toLowerCase()).digest("hex"),sfp: { sendId: match.send_id, enrollmentId: match.enrollment_id, threadId: message.threadId, source, messageKey, salesMessageId: message.salesMessageId } },
    });
    await tx.execute(sql`
      INSERT INTO audit_logs (action, entity_type, entity_id, actor_type, details)
      VALUES ('email_inbound', 'contact', ${match.contact_id}, 'system',
        ${JSON.stringify(sanitizeAuditPayload({ snippet: "Read the reply in the shared sales inbox.", channel: "email", communicationEventId: eventId }))}::jsonb)
    `);
    const receiptHref = `/dashboard/comms-hub?view=sent&sentReceipt=${match.send_id}`;
    await tx.execute(sql`INSERT INTO notifications (channel,title,message,type,command_key,metadata)
      VALUES ('internal','New Sales reply',${subject},'info',${`sales-reply:${eventId}`},
        ${JSON.stringify({ link: message.salesMessageId ? inboxHref : receiptHref, audienceRoles: ["admin"], eventType: "sales_reply_received" })}::jsonb)
      ON CONFLICT (command_key) WHERE command_key IS NOT NULL DO NOTHING`);
    return "applied";
  });
}

/** Record a final delivery failure against the exact SMTP receipt and failed recipient. */
export async function recordSfpMailforgeBounce(input: {
  sender: string; recipient: string; messageId: string; status: string; receivedAt: Date;
  originalSubject?: string; originalDate?: string; rejection?: string;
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
  if (!result.rows.length) return recordSeedBounce(input);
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
    if (match.contact_id != null && ["5.1.1", "5.1.3", "5.1.6"].includes(input.status)) {
      await recordReachabilityObservation({
        subject: { type: "contact", id: match.contact_id }, channel: "email", state: "bounced",
        eventNamespace: "mailforge_dsn", eventKey: `send:${match.id}`, source: "mailforge_imap",
        observedAt: input.receivedAt, details: { sendId: match.id, status: input.status },
      }, { transaction: tx, expectedEmail: input.recipient });
    }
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
        ${JSON.stringify(sanitizeAuditPayload({ sendId: match.id, enrollmentId: match.sequence_enrollment_id, deliveryStatus: input.status }))}::jsonb)
    `);
    return "applied";
  });
}
