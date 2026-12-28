import { htmlToPlainText, parseMailbox } from "./gmail-mime";

type EmailHeaders = { senderName?: string; senderAddress?: string; subject?: string };
const header = (value: unknown, limit: number) => typeof value === "string" && !/[\r\n\0]/.test(value)
  ? value.trim().slice(0, limit) || undefined : undefined;

function headerValues(raw: Record<string, any>, name: string): unknown[] {
  const values: unknown[] = [];
  for (const headers of [raw.headers, raw.meta?.email?.headers]) {
    if (!headers || typeof headers !== "object") continue;
    if (Array.isArray(headers)) {
      for (const field of headers) if (typeof field?.name === "string" && field.name.toLowerCase() === name) values.push(field.value);
    } else {
      for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() === name) values.push(value);
    }
  }
  return values;
}

/** A missing envelope permits a provider-ID match. An invalid, multiple or conflicting From never does. */
export function ghlEmailSender(raw: Record<string, any>): Pick<EmailHeaders, "senderName" | "senderAddress"> | null {
  const email = raw.meta?.email;
  const fromHeaders = headerValues(raw, "from");
  // Duplicate RFC fields are invalid, even if they spell the same address. A provider's flattened
  // fields may mirror a single header, but every representation must point to the same mailbox.
  if (fromHeaders.length > 1 || fromHeaders.some(value => value == null)) return null;
  const sources = [raw.from, raw.emailFrom, raw.fromEmail, email?.from, email?.fromEmail, email?.emailFrom, ...fromHeaders];
  let senderName: string | undefined, senderAddress: string | undefined;
  for (const from of sources) {
    if (from == null) continue;
    const one = Array.isArray(from) ? (from.length === 1 ? from[0] : null) : from;
    if (one?.email != null && one?.address != null && (typeof one.email !== "string" ||
        typeof one.address !== "string" || one.email.trim().toLowerCase() !== one.address.trim().toLowerCase())) return null;
    const value = typeof one === "string" ? one : one?.email ?? one?.address;
    if (typeof value !== "string" || value.length > 512 || /[\r\n\0]/.test(value)) return null;
    const display = value.includes("<") ? value.slice(0, value.lastIndexOf("<")).trim() : "";
    if (/[,;]/.test(display) && !/^"[^"]*"$/.test(display)) return null;
    const mailbox = parseMailbox(value);
    if (!mailbox || mailbox.address.length > 254 || /[<>@]/.test(mailbox.name ?? "")) return null;
    if (senderAddress && senderAddress.toLowerCase() !== mailbox.address.toLowerCase()) return null;
    const name = header(mailbox.name ?? one?.name ?? raw.fromName ?? email?.fromName, 254);
    if (name && !/[<>@]/.test(name)) senderName ??= name;
    senderAddress = mailbox.address;
  }
  return { ...(senderName ? {senderName} : {}), ...(senderAddress ? {senderAddress} : {}) };
}

/** Only the envelope can identify a sender. A recipient, quoted reply, body or contact lookup never supplies From. */
export function ghlEmailHeaders(raw: Record<string, any>): EmailHeaders {
  const subjects = headerValues(raw, "subject");
  const subject = subjects.length > 1 ? undefined : header(raw.subject ?? raw.meta?.email?.subject ?? subjects[0], 512);
  return { ...ghlEmailSender(raw), ...(subject && !/^\(?no subject\)?$/i.test(subject) ? {subject} : {}) };
}

/** The retained Inbox trigger stores From as one string. Split it on reads as well as supporting newer typed fields. */
export function storedInboxHeaders(projection: Record<string, any> | null | undefined) {
  const sender = header(projection?.sender, 512);
  const mailbox = sender && sender.includes("@") ? ghlEmailHeaders({ from: sender }) : {};
  const senderAddress = header(projection?.senderAddress, 254) ?? mailbox.senderAddress ?? null;
  const senderName = mailbox.senderName ?? (mailbox.senderAddress ? null : sender) ?? senderAddress;
  return { senderName, senderAddress, subject: header(projection?.subject, 512) ?? null };
}

/** Official HighLevel message contract (search is a conversation projection,
 * not an occurrence). Identity is provider/location/message, never channel,
 * conversation, timestamp or body. Unknown projections are not guessed. */
export type NormalizedGhlMessage = {
  id:string; providerMessageId:string; ghlConversationId:string;
  channel:"email"|"sms"|"ghl_chat"|"voicemail"; direction:"inbound";
  receivedAt:string; body:string; subject?:string; senderName?:string; senderAddress?:string; voicemailUrl?:string|null;
  voicemailDuration?:number|null; transcript?:string|null;
};
export function normalizeGhlMessage(locationId:string, raw:any): NormalizedGhlMessage | null {
  if(!raw || typeof raw.id!=="string" || !raw.id || raw.locationId!==locationId ||
    typeof raw.conversationId!=="string" || !raw.conversationId ||
    typeof raw.dateAdded!=="string" || !Number.isFinite(Date.parse(raw.dateAdded))) {
    throw new Error("GHL_MESSAGE_IDENTITY_UNAVAILABLE");
  }
  const type=String(raw.messageType ?? "").toUpperCase().replace(/^TYPE_/,"");
  const channel = ["SMS","CAMPAIGN_SMS","SMS_REVIEW_REQUEST","SMS_NO_SHOW_REQUEST"].includes(type)?"sms"
    : ["EMAIL","CAMPAIGN_EMAIL"].includes(type)?"email"
    : ["WEBCHAT","LIVE_CHAT"].includes(type)?"ghl_chat"
     : ["VOICEMAIL","CAMPAIGN_VOICEMAIL"].includes(type) ? "voicemail" : null;
  // A call, including missed/inbound calls, is not proof of voicemail.
  if(!channel) return null;
  if(raw.direction==="outbound") return null;
  if(raw.direction!=="inbound") throw new Error("GHL_MESSAGE_DIRECTION_UNAVAILABLE");
  return {id:`ghl:${encodeURIComponent(locationId)}::message:${encodeURIComponent(raw.id)}`,
    providerMessageId:raw.id,ghlConversationId:raw.conversationId,channel,direction:"inbound",
    receivedAt:new Date(raw.dateAdded).toISOString(),body:typeof raw.body==="string"?raw.body.slice(0,2000):"",
    ...(channel==="email" ? ghlEmailHeaders(raw) : {}),
    ...(channel==="voicemail"?{voicemailUrl:raw.voicemailUrl ?? raw.meta?.voicemailUrl ?? null,
      voicemailDuration:typeof raw.meta?.callDuration==="number"?raw.meta.callDuration:null,
      transcript:typeof raw.transcript==="string"?raw.transcript:null}:{})};
}

/** A conversation's TYPE_EMAIL row can stand for a whole thread with no body or direction.
 * Read its constituent email records and preserve the actual inbound message identity. */
export async function readGhlConversationEmail(
  locationId: string,
  conversation: { id: string; contactId?: string },
  read: (path: string) => Promise<any>,
): Promise<NormalizedGhlMessage | null> {
  const response = await read(`/conversations/${encodeURIComponent(conversation.id)}/messages?limit=4&type=TYPE_EMAIL`);
  const messages = response?.messages?.messages ?? response?.messages;
  if (!Array.isArray(messages)) throw new Error("GHL_MESSAGE_SHAPE_INVALID");
  for (const thread of messages) {
    if (thread?.locationId !== locationId || thread?.conversationId !== conversation.id || typeof thread.id !== "string" || !thread.id ||
        (conversation.contactId && thread.contactId !== conversation.contactId)) {
      throw new Error("GHL_EMAIL_THREAD_SCOPE_INVALID");
    }
    if (!/^(?:TYPE_)?(?:CAMPAIGN_)?EMAIL$/i.test(String(thread.messageType ?? ""))) continue;
    const ids = thread.meta?.email?.messageIds;
    if (ids == null) {
      const direct = normalizeGhlMessage(locationId, thread);
      if (direct?.channel === "email") return direct;
      continue;
    }
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !id)) throw new Error("GHL_EMAIL_THREAD_SHAPE_INVALID");
    // The provider supplies the thread's message IDs oldest first. Bound the
    // number of reads for a thread and look at its newest replies first.
    for (const id of [...new Set<string>(ids)].slice(-8).reverse()) {
      const result = await read(`/conversations/messages/email/${encodeURIComponent(id)}`);
      const email = result?.emailMessage ?? result;
      if (email?.id !== id || email.threadId !== thread.id || email.locationId !== locationId ||
          email.conversationId !== conversation.id || (conversation.contactId && email.contactId !== conversation.contactId) ||
          typeof email.body !== "string") {
        throw new Error("GHL_EMAIL_RESPONSE_SCOPE_INVALID");
      }
      const normalized = normalizeGhlMessage(locationId, { ...email, messageType: "TYPE_EMAIL" });
      if (!normalized) continue;
      const body = email.body.slice(0, 120_000);
      const isHtml = typeof email.contentType === "string"
        ? email.contentType.toLowerCase().startsWith("text/html")
        : /<\/?[a-z][^>]*>/i.test(body);
      return { ...normalized, body: (isHtml ? htmlToPlainText(body) : body).slice(0, 2000) };
    }
  }
  return null;
}
