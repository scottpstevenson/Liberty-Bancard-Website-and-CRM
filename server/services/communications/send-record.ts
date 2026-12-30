import { recordOutboundSend } from "../communication-events";

type SendResult = { success: boolean; messageId?: string; provider?: string; skipped?: boolean; error?: string } | null | undefined;

/**
 * Keeps one person-to-person or workflow message in the contact's Communications, once, with who really sent it.
 * A message the rules stopped was never sent, so it is not recorded here. Never throws: a bookkeeping problem must not
 * make a message that already left look like a failure.
 */
export async function recordSend(input: {
  user?: { id?: string | null } | null;
  contactId: number; dealId?: number | null;
  channel: "email" | "sms";
  subject?: string | null; body?: string | null;
  source: string;
  result: SendResult;
}): Promise<void> {
  const { result, user } = input;
  if (!result || result.skipped || (!result.success && !result.messageId)) return;
  const provider = result.provider === "smtp" ? "smtp" as const : "ghl" as const;
  await recordOutboundSend({
    contactId: Number(input.contactId),
    dealId: input.dealId ? Number(input.dealId) : null,
    channel: input.channel, provider,
    subject: input.subject ?? null, body: input.body ?? null,
    status: result.success ? "sent" : "failed",
    actorUserId: user?.id ?? null,
    ghlMessageId: provider === "ghl" ? result.messageId ?? null : null,
    externalMessageId: provider === "smtp" ? result.messageId ?? null : null,
    metadata: { source: input.source },
  }).catch(() => null);
}
