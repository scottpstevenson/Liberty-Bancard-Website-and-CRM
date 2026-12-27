/** Only read the Liberty location. No writes, no inferred inbound replies or call attempts. */
import { conversation, type Exchange } from "./meta-exchange";
export const libertyLocation = "BbcWy2xmyg4izLjlFfLQ";
export type Identity = {
  email: string;
  phone: string;
  ghlId: string | null;
  since: Date;
};
export type History = {
  reportingHold?: boolean;
  exchanges?: Exchange[];
  remoteId: string;
  unresolvedRecipients: number;
  unresolvedStatuses?: number;
  messages: {
    id: string;
    channel: "email" | "sms" | "call";
    disposition?: string;
    aliases: string[];
    at: Date;
    status: string;
    human: boolean;
  }[];
};
export const phoneKey = (value: unknown) =>
  String(value ?? "")
    .replace(/\D/g, "")
    .replace(/^1(?=\d{10}$)/, "");
const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[\w-]{1,128}$/.test(id);
type Read = (path: string) => Promise<any>;

export function highLevelReportingHold(person: any): boolean {
  return !!person.dnd || !!person.isDnd || Object.entries(person.dndSettings ?? {}).some(
    ([channel, settings]) => ["email","sms"].includes(channel.toLowerCase()) &&
      String((settings as {status?:unknown})?.status).toLowerCase() !== "inactive"
  );
}

export async function readMetaHistory(
  identity: Identity,
  read: Read,
): Promise<History> {
  const query = new URLSearchParams({
    locationId: libertyLocation,
    email: identity.email,
  });
  const result = await read("/contacts/search/duplicate?" + query);
  const candidates = Array.isArray(result?.contacts)
    ? result.contacts
    : [result?.contact];
  const remote = candidates[0];
  if (
    candidates.length !== 1 ||
    !validId(remote?.id) ||
    remote.locationId !== libertyLocation ||
    (identity.ghlId && identity.ghlId !== remote.id) ||
    remote.email?.trim().toLowerCase() !== identity.email ||
    !identity.phone ||
    phoneKey(remote.phone) !== identity.phone
  )
    throw Error("identity_review");
  const remoteId = remote.id;
  const search = await read(
    "/conversations/search?" +
      new URLSearchParams({
        locationId: libertyLocation,
        contactId: remoteId,
        limit: "100",
      }),
  );
  if (
    !Array.isArray(search?.conversations) ||
    search.conversations.length >= 100 ||
    Number(search.total) > search.conversations.length
  )
    throw Error("incomplete_search");
  let unresolvedRecipients = 0;
  let unresolvedStatuses = 0;
  const paired=conversation(identity,remoteId,libertyLocation);
  const messages: History["messages"] = [];
  for (const thread of search.conversations) {
    if (
      !validId(thread.id) ||
      thread.contactId !== remoteId ||
      thread.locationId !== libertyLocation
    )
      throw Error("thread_mismatch");
    const seen = new Set<string>();
    let cursor = "";
    for (;;) {
      const page = (
        await read(
          "/conversations/" +
            thread.id +
            "/messages?limit=100" +
            (cursor ? "&lastMessageId=" + cursor : ""),
        )
      )?.messages;
      if (!Array.isArray(page?.messages) || typeof page.nextPage !== "boolean")
        throw Error("incomplete_messages");
      const occurrences: any[] = [];
      const parents=new Map<object,object>();

      for (const entry of page.messages) {
        const kind = String(entry.messageType ?? entry.type).toUpperCase().replace(/^(?:TYPE_)?(?:CAMPAIGN_)?/, "");
        if (kind === "SMS" || kind === "CALL") {
          if (kind==="SMS") paired.observe(entry,"sms",thread.id);
          if (entry.direction === "inbound") continue;
          if (!validId(entry.id) || entry.contactId !== remoteId ||
              entry.locationId !== libertyLocation || entry.conversationId !== thread.id ||
              entry.direction !== "outbound") throw Error("message_mismatch");
          const at = new Date(entry.dateAdded);
          if (!Number.isFinite(+at) || +at > Date.now() + 60000) throw Error("invalid_time");
          if (at < identity.since) continue;
          // A conversation is not recipient evidence. Require the actual destination.
          const target = entry.to ?? entry.meta?.call?.to ?? entry.meta?.sms?.to;
          if (typeof target !== "string" || !/^\+?[0-9(). -]+$/.test(target) ||
              phoneKey(target) !== identity.phone) {
            unresolvedRecipients++;
            continue;
          }
          const disposition = String(kind === "CALL"
            ? entry.meta?.call?.status ?? entry.meta?.callStatus ?? entry.status
            : entry.status).toLowerCase();
          const failed = ["failed", "undelivered", "busy", "no-answer", "canceled", "cancelled"].includes(disposition);
          const status = failed ? "failed" : kind === "CALL"
            ? (disposition === "completed" ? "sent" : null)
            : (["sent", "delivered"].includes(disposition) ? disposition : null);
          if (!status) { unresolvedRecipients++; continue; }
          messages.push({
            id: entry.id, channel: kind === "CALL" ? "call" : "sms", disposition,
            aliases: [entry.altId].filter(validId), at, status,
            human: !!entry.userId && entry.source !== "workflow",
          });
          continue;
        }
        // HighLevel adds an activity when an appointment changes. The activity
        // itself has no recipient and is not a call, SMS or email attempt.
        if (kind === "ACTIVITY_APPOINTMENT") continue;
        if (kind !== "EMAIL") {
          // A numeric or new provider type has no safe channel mapping here.
          if (entry.direction === "outbound") unresolvedRecipients++;
          continue;
        }
        const ids = entry.meta?.email?.messageIds;
        if (ids == null) {
          occurrences.push(entry);
          continue;
        }
        if (
          !validId(entry.id) ||
          entry.contactId !== remoteId ||
          entry.locationId !== libertyLocation ||
          entry.conversationId !== thread.id ||
          !Array.isArray(ids) ||
          !ids.length ||
          ids.length > 200 ||
          !ids.every(validId)
        )
          throw Error("invalid_thread");
        // Always use the status of the individual occurrence, even on a sent thread.
        for (const id of new Set(ids)) {
          const result = await read("/conversations/messages/email/" + id);
          const email = result?.emailMessage ?? result;
          if (email?.id !== id || email.threadId !== entry.id)
            throw Error("invalid_email");
          parents.set(email,entry);
          occurrences.push(email);
        }
      }
      for (const m of occurrences) {
        if (
          !validId(m.id) ||
          m.contactId !== remoteId ||
          m.conversationId !== thread.id ||
          m.locationId !== libertyLocation
        )
          throw Error("message_mismatch");
        paired.observe(m,"email",thread.id,parents.get(m));
        if (m.direction === "inbound") continue;
        if (m.direction !== "outbound") throw Error("unknown_direction");
        const at = new Date(m.dateAdded);
        if (!Number.isFinite(+at) || +at > Date.now() + 60000)
          throw Error("invalid_time");
        if (at < identity.since) continue;
        const recipient = m.to ?? m.meta?.email?.to;
        const to = typeof recipient === "string" ? [recipient] : recipient;
        if (
          !Array.isArray(to) ||
          to.length !== 1 ||
          typeof to[0] !== "string" ||
          to[0]
            .trim()
            .replace(/^[^<>]*<([^<>]+)>$/, "$1")
            .trim()
            .toLowerCase() !== identity.email
        ) {
          unresolvedRecipients++;
          continue;
        }
        const status = String(m.status).toLowerCase();
        if (
          ![
            "pending",
            "sent",
            "delivered",
            "read",
            "opened",
            "clicked",
            "failed",
            "bounced",
            "undelivered",
          ].includes(status)
        ) {
          unresolvedStatuses++;
          continue;
        }
        const aliases = [m.altId].filter(validId);
        messages.push({
          id: m.id,
          channel: "email",
          aliases,
          at,
          status:
            status === "undelivered"
              ? "failed"
              : status === "read"
                ? "opened"
                : status,
          human: !!m.userId && m.source !== "workflow",
        });
      }
      if (!page.nextPage) break;
      cursor = page.lastMessageId;
      if (!validId(cursor) || seen.has(cursor) || seen.size >= 100)
        throw Error("incomplete_messages");
      seen.add(cursor);
    }
  }
  const reportingHold=highLevelReportingHold(remote) || paired.stopped();
  const exchanges = reportingHold ? [] : paired.exchanges();
  return { remoteId, messages, unresolvedRecipients, unresolvedStatuses, ...(reportingHold ? {reportingHold:true} : {}), ...(exchanges.length ? {exchanges} : {}) };
}

export async function fetchMetaHistory(identity: Identity) {
  if (process.env.GHL_LOCATION_ID !== libertyLocation)
    throw Error("wrong_location");
  const { readMetaLeadResource } = await import("./ghl");
  return readMetaHistory(identity, readMetaLeadResource);
}
