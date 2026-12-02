import { htmlToPlainText } from "./gmail-mime";

/** Official HighLevel message contract (search is a conversation projection,
 * not an occurrence). Identity is provider/location/message, never channel,
 * conversation, timestamp or body. Unknown projections are not guessed. */
export type NormalizedGhlMessage = {
  id:string; providerMessageId:string; ghlConversationId:string;
  channel:"email"|"sms"|"ghl_chat"|"voicemail"; direction:"inbound";
  receivedAt:string; body:string; subject?:string; voicemailUrl?:string|null;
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
    ...(channel==="email" && typeof raw.subject==="string"?{subject:raw.subject.slice(0,512)}:{}),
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
