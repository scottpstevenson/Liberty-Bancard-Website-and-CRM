import { ghlEmailHeaders } from "./ghl-message-normalization";
import { ghlPayloadFingerprint } from "./ghl-webhook-receipts";

/**
 * Canonical identity of one inbound provider message, for the CRM-side local effects of a delivery.
 *
 * The generic (/api/webhooks/ghl) and specialized (/api/webhooks/ghl/message-received) deliveries of one message name
 * it with the same provider message id (the specialized route claims `ghl:inbound_message:<messageId ?? eventId>`), so
 * both resolve to the same key here. A delivery with no provider id is NOT folded into a shared key: its identity is
 * the canonical fingerprint of its own payload, and the basis is reported so the gap is visible. Two genuinely
 * different messages always carry different provider ids or different payloads.
 */
export type InboundMessageIdentity = { key: string; basis: "provider_message_id" | "provider_event_id" | "payload_fingerprint" };

export function canonicalInboundMessageIdentity(payload: unknown): InboundMessageIdentity {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" || typeof value === "number") && String(value).trim() ? String(value).trim().slice(0, 200) : null;
  const messageId = text(p.messageId);
  if (messageId) return { key: `msg:${messageId}`, basis: "provider_message_id" };
  const eventId = text(p.eventId);
  // Same precedence as the specialized route's verified-event claim (messageId, then eventId).
  if (eventId) return { key: `msg:${eventId}`, basis: "provider_event_id" };
  // The generic inbound-message payload's bare id names the message (this is only used for direction=inbound messages).
  const bareId = text(p.id);
  if (bareId) return { key: `msg:${bareId}`, basis: "provider_event_id" };
  return { key: `fp:${ghlPayloadFingerprint(payload)}`, basis: "payload_fingerprint" };
}

export interface InboundCanonicalEventInput {
  contactId: number;
  dealId?: number | null;
  /** The provider payload that names this message (used only for its canonical identity). */
  payload: unknown;
  channel: "email" | "sms" | "call";
  occurredAt?: Date;
  provider?: "ghl";
  subject?: string | null;
  body?: string | null;
  status?: "received" | "replied" | "bounced" | "failed";
  ghlMessageId?: string | null;
  automationStopped?: boolean;
  automationStopReason?: string | null;
  metadata?: Record<string, unknown>;
  /** Distinguishes effects of one message; the default is the generic inbound message event. */
  effect?: string;
}

/**
 * The ONE canonical inbound-message event write shared by every delivery alias of a provider message (generic webhook,
 * specialized message-received route, bounce). The strict writer runs inside the effect-receipt transaction under the
 * same effect key the generic route uses, so a generic+specialized pair, a re-sent webhook, or a crash between the
 * event and the receipt yields exactly one canonical event. Failures propagate (the webhook is retryable); an
 * unavailable database is never reported as "no reply".
 */
export async function recordCanonicalInboundMessageEventOnce(input: InboundCanonicalEventInput): Promise<"applied" | "replay"> {
  const identity = canonicalInboundMessageIdentity(input.payload);
  const effect = input.effect ?? "communication_event";
  const { applyLocalEffectOnce } = await import("./workflow-local-actions");
  const { recordInboundEventInTx } = await import("./communication-events");
  const outcome = await applyLocalEffectOnce({
    effectKey: `ghl_inbound:${input.contactId}:${identity.key}:${effect}`,
    ownerKind: "ghl_inbound_message", ownerId: `${input.contactId}:${identity.key}`, channel: effect,
  }, async (tx) => {
    // Both signed webhook routes converge here. Keep From on the canonical observation so the existing
    // Inbox trigger can retain it. Do not change the receipt, contact or communication status.
    const headers = input.channel === "email" && input.status === "received" && input.payload && typeof input.payload === "object"
      ? ghlEmailHeaders(input.payload as Record<string, unknown>) : undefined;
    const from = headers?.senderName ? `${headers.senderName} <${headers.senderAddress}>` : headers?.senderAddress;
    await recordInboundEventInTx(tx, {
      contactId: input.contactId,
      dealId: input.dealId ?? null,
      channel: input.channel,
      occurredAt: input.occurredAt,
      provider: input.provider ?? "ghl",
      subject: headers?.subject ?? input.subject ?? null,
      body: input.body ?? null,
      status: input.status ?? "received",
      ghlMessageId: input.ghlMessageId ?? null,
      automationStopped: input.automationStopped,
      automationStopReason: input.automationStopReason,
      metadata: from ? { from, ...input.metadata } : input.metadata,
    });
  });
  return outcome === "replay" ? "replay" : "applied";
}

/**
 * A STOP from an inbound message, the same for every webhook entrance. One message counts once. A message that arrives
 * with no id looks the same as an earlier identical one, so if the person said yes in between, it is a new STOP.
 */
export async function applyInboundStop(input: { contactId: number; channel: "sms" | "email"; payload: unknown; entrance?: string }): Promise<void> {
  const { applyConsentCommand } = await import("./consent-authority");
  const { pool } = await import("../db");
  const p = (input.payload && typeof input.payload === "object" ? input.payload : {}) as Record<string, unknown>;
  const identity = canonicalInboundMessageIdentity(p);
  const inboundOccurrenceId = String(p.id ?? p.messageId ?? identity.key);
  for (const withdrawalChannel of input.channel === "sms" ? ["sms", "automated_phone"] as const : ["email"] as const) {
    const eventKey = `${input.contactId}:${input.channel}:${inboundOccurrenceId}:${withdrawalChannel}`;
    const withdraw = (key: string) => applyConsentCommand({
      subject: { type: "contact", id: input.contactId }, kind: "opt_out", channel: withdrawalChannel, purpose: "outreach",
      eventNamespace: "ghl_inbound_message", eventKey: key, source: "ghl_inbound_message",
      evidence: { channel: input.channel, withdrawalChannel, messageId: p.id ?? p.messageId ?? null, inboundOccurrenceId, ...(input.entrance ? { entrance: input.entrance } : {}) },
    });
    const result = await withdraw(eventKey);
    if (!result.duplicate || identity.basis !== "payload_fingerprint") continue;
    const { rows: [yes] } = await pool.query(`SELECT source_event_id FROM consent_subject_channel_states
      WHERE subject_id=$1 AND channel=$2 AND purpose='outreach' AND permission_state='permitted'`, [result.subjectId, withdrawalChannel]);
    if (yes) await withdraw(`${eventKey}:after:${yes.source_event_id}`);
  }
}

/** The receipt check answers an identical message before any handler runs. A STOP in it must still hold. */
export async function honorRepeatedStop(payload: unknown): Promise<void> {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, any>;
  const text = p.body ?? p.message;
  if (p.direction !== "inbound" || typeof text !== "string" || canonicalInboundMessageIdentity(p).basis !== "payload_fingerprint") return;
  const { isOptOutMessage } = await import("./communications/opt-out-text");
  if (!isOptOutMessage(text)) return;
  const { normalizeGhlInboundChannel } = await import("./ghl");
  const channel = normalizeGhlInboundChannel(p.messageType ?? p.channel ?? p.type);
  const { resolveInboundIdentity } = await import("./ghl-inbound-identity");
  const identity = await resolveInboundIdentity(p.contactId);
  if (channel && identity.state === "resolved") await applyInboundStop({ contactId: identity.contact.id, channel, payload });
}
