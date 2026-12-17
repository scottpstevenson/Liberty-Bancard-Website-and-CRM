import { extractAddress, type MailboxMessageHeaders } from "./website-email-contracts";

export function imapHeaders(source: Buffer | string): Map<string, string> {
  const headers = new Map<string, string>();
  for (const line of source.toString().split(/\r?\n\r?\n/, 1)[0].replace(/\r?\n[\t ]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const key = line.slice(0, colon).toLowerCase();
    const value = line.slice(colon + 1).trim();
    const previous = headers.get(key);
    headers.set(key, previous ? `${previous} ${value}` : value);
  }
  return headers;
}

export function imapMessageMetadata(source: Buffer, subject?: string): MailboxMessageHeaders {
  const headers = imapHeaders(source);
  const get = (key: string) => headers.get(key) ?? null;
  return {
    from: get("from"), subject: subject ?? get("subject"), messageId: get("message-id"),
    inReplyTo: get("in-reply-to"), references: get("references"),
    autoSubmitted: get("auto-submitted"), precedence: get("precedence"),
    xAutoreply: get("x-autoreply") ?? get("x-autorespond") ?? get("x-auto-reply-from"),
    xFailedRecipients: get("x-failed-recipients"), contentType: get("content-type"), labelIds: [],
  };
}

export function rfcMessageIds(value: string): string[] {
  return [...new Set(value.match(/<[^<>\s]{1,240}@[^<>\s]{1,253}>/g) ?? [])].slice(-32);
}

export function isFinalDsnFailureStatus(status: string) {
  return status === "4.4.7" || /^5\.\d{1,3}\.\d{1,3}$/.test(status);
}

/** The provider can report exhausted retries as a final failure with status 4.4.7. */
export function finalDsnFailures(deliveryReport: Buffer, returnedMessage: Buffer) {
  const original = imapHeaders(returnedMessage);
  const [messageId] = rfcMessageIds(original.get("message-id") ?? "");
  const sender = extractAddress(original.get("from"));
  if (!messageId || !sender) return [];
  const originalSubject = original.get("subject");
  const originalDate = original.get("date");
  return deliveryReport.toString().split(/\r?\n\r?\n/).flatMap((block) => {
    const fields = imapHeaders(block);
    const status = fields.get("status") ?? "";
    if (fields.get("action")?.toLowerCase() !== "failed" || !isFinalDsnFailureStatus(status)) return [];
    const recipient = extractAddress(fields.get("original-recipient") ?? fields.get("final-recipient"));
    // Keep only standardized codes, never echoed provider text or recipient data.
    const diagnostic = fields.get("diagnostic-code")?.match(/^smtp;\s*(5\d\d)\s+(5\.\d{1,3}\.\d{1,3})(?:\s+\[([A-Z0-9]{2,12})\])?/i);
    const rejection = diagnostic ? diagnostic.slice(1).filter(Boolean).join(" ") : undefined;
    return recipient ? [{ messageId, sender, recipient, status, originalSubject, originalDate, ...(rejection ? { rejection } : {}) }] : [];
  });
}
