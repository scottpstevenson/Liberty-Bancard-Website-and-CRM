/**
 * One limit on marketing messages per person, shared by every sender: at most one per New York calendar day and three in
 * any rolling seven days, across email and text together.
 *
 * It adds no store. Existing send records are counted:
 *   outbound_send_log            automated sequence sends, plus rows this module writes (keys starting "mkt:")
 *   website_email_send_receipts  promotional website emails only
 *   outbound_messages            campaign sends
 * Requested acknowledgements, appointment reminders, case notices and one-to-one staff replies are not marketing. They
 * must not call this module and are never counted. An attempt whose outcome is unknown is counted.
 *
 * A person is the contact plus any other contact saved with the same email address.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { BUSINESS_TIMEZONE } from "@shared/business-time";
import { communicationContactLockKey } from "./communication-contact-lock";

export const MARKETING_DAILY_LIMIT = 1;
export const MARKETING_WEEKLY_LIMIT = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;
const KEY_PREFIX = "mkt:";

type Tx = { execute: (query: any) => Promise<any> };
export type MarketingTouchChannel = "email" | "sms";
export type MarketingTouchRefusal = "DAILY_LIMIT" | "WEEKLY_LIMIT" | "ALREADY_ATTEMPTED" | "UNAVAILABLE";
export type MarketingTouchDecision =
  | { allowed: true }
  | { allowed: false; reason: MarketingTouchRefusal; nextEligibleAt: Date };

const dayOf = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIMEZONE }).format(at);

/** 9 AM New York on the day after `now`. */
function nextMorning(now: Date): Date {
  const [y, m, d] = dayOf(now).split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d + 1, 14));
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(guess));
  return new Date(guess.getTime() + (9 - hour) * 60 * 60 * 1000);
}

/** The rule itself, with no database. `touches` are the times of this person's earlier marketing messages. */
export function decideMarketingTouch(touches: readonly Date[], now: Date): MarketingTouchDecision {
  const recent = touches.map((t) => t.getTime()).filter((t) => t > now.getTime() - WEEK_MS).sort((a, b) => b - a);
  const today = recent.filter((t) => dayOf(new Date(t)) === dayOf(now)).length;
  const weekFull = recent.length >= MARKETING_WEEKLY_LIMIT;
  if (!weekFull && today < MARKETING_DAILY_LIMIT) return { allowed: true };
  const waits = [
    ...(today >= MARKETING_DAILY_LIMIT ? [nextMorning(now).getTime()] : []),
    ...(weekFull ? [recent[MARKETING_WEEKLY_LIMIT - 1] + WEEK_MS] : []),
  ];
  return { allowed: false, reason: weekFull ? "WEEKLY_LIMIT" : "DAILY_LIMIT", nextEligibleAt: new Date(Math.max(...waits)) };
}

/** Serializes every marketing decision about one person until the caller's transaction ends. Contact first, then address. */
async function lockPerson(tx: Tx, contactId: number): Promise<number[]> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${communicationContactLockKey(contactId).toString()}::bigint)`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('marketing-touch:' || lower(btrim(email)), 0))
    FROM contacts WHERE id = ${contactId} AND btrim(coalesce(email, '')) <> ''`);
  // Two exact lookups keep the ordinary email index usable. Saved addresses are normally lower case.
  const result = await tx.execute(sql`SELECT DISTINCT other.id FROM contacts own JOIN contacts other
      ON other.id = own.id OR (btrim(coalesce(own.email, '')) <> '' AND other.email IN (own.email, lower(btrim(own.email))))
    WHERE own.id = ${contactId}`);
  const ids = (result.rows as Array<{ id: number }>).map((r) => Number(r.id));
  if (!ids.length) throw new Error(`Marketing limit: contact ${contactId} not found`);
  return ids;
}

async function touchTimes(tx: Tx, contactIds: number[], now: Date, exceptKey: string | null): Promise<Date[]> {
  const ids = sql.join(contactIds.map((id) => sql`${id}`), sql`, `);
  const since = new Date(now.getTime() - WEEK_MS).toISOString();
  const result = await tx.execute(sql`
    SELECT extract(epoch FROM at) * 1000 AS at_ms FROM (
      SELECT coalesce(sent_at, updated_at) AS at FROM outbound_send_log
       WHERE contact_id IN (${ids}) AND idempotency_key IS DISTINCT FROM ${exceptKey}
         AND (sequence_enrollment_id IS NOT NULL OR idempotency_key LIKE 'seq-%' OR starts_with(idempotency_key, ${KEY_PREFIX}))
         AND (sent_at IS NOT NULL OR status IN ('dispatching', 'sent', 'delivered', 'bounced', 'complained'))
         AND NOT EXISTS (SELECT FROM follow_up_sequences s WHERE s.id = outbound_send_log.sequence_id
           AND s.trigger_config->>'communicationPurpose' IN ('transactional', 'human_response'))
      UNION ALL
      SELECT updated_at FROM website_email_send_receipts
       WHERE contact_id IN (${ids}) AND purpose = 'promotional' AND outcome IN ('pending', 'accepted', 'uncertain')
         AND idempotency_key IS DISTINCT FROM ${exceptKey}
      UNION ALL
      SELECT coalesce(m.sent_at, m.sending_at) AT TIME ZONE 'UTC' FROM outbound_messages m
        LEFT JOIN prospects p ON p.id = m.prospect_id
       WHERE coalesce(m.contact_id, p.contact_id) IN (${ids}) AND (m.sent_at IS NOT NULL OR m.status = 'sending')
         AND 'campaign:' || m.id IS DISTINCT FROM ${exceptKey}
    ) touches WHERE at > ${since}::timestamptz`);
  return (result.rows as Array<{ at_ms: string }>).map((r) => new Date(Number(r.at_ms)));
}

/**
 * For a sender that already keeps its own durable claim. Call it inside the transaction that writes the claim, so the
 * decision and the claim commit together. `exceptKey` is this message's own key, so a retry does not block itself.
 * Database errors are thrown: the caller must not send.
 */
export async function checkMarketingTouchInTx(
  tx: Tx, input: { contactId: number; exceptKey?: string | null; now?: Date },
): Promise<MarketingTouchDecision> {
  const now = input.now ?? new Date();
  const ids = await lockPerson(tx, input.contactId);
  return decideMarketingTouch(await touchTimes(tx, ids, now, input.exceptKey ?? null), now);
}

export interface MarketingTouchInput {
  contactId: number;
  channel: MarketingTouchChannel;
  /** Stable per message, for example "lead-followup:812:day3". The same key can never be sent twice. */
  key: string;
  /** The address or phone number the message goes to. */
  to: string;
  subject?: string | null;
  now?: Date;
}

/**
 * For a sender with no claim of its own. Checks the limit and writes the claim in one step. Send only when `allowed`,
 * then call `settleMarketingTouch`. Never throws: an unavailable check refuses the send.
 */
export async function reserveMarketingTouch(input: MarketingTouchInput): Promise<MarketingTouchDecision> {
  const now = input.now ?? new Date();
  const key = KEY_PREFIX + input.key;
  try {
    return await db.transaction(async (tx): Promise<MarketingTouchDecision> => {
      const decision = await checkMarketingTouchInTx(tx, { contactId: input.contactId, exceptKey: key, now });
      if (!decision.allowed) return decision;
      // Only a proven unsent attempt (released back to pending) may be claimed again.
      const claimed = await tx.execute(sql`
        INSERT INTO outbound_send_log (idempotency_key, contact_id, channel, to_address, subject, status, created_at, updated_at)
        VALUES (${key}, ${input.contactId}, ${input.channel === "sms" ? "sms_ghl" : "email_smtp"}, ${input.to},
          ${input.subject ?? null}, 'dispatching', ${now.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)
        ON CONFLICT (idempotency_key) DO UPDATE SET status = 'dispatching', updated_at = excluded.updated_at,
          to_address = excluded.to_address, subject = excluded.subject
          WHERE outbound_send_log.status = 'pending' AND outbound_send_log.contact_id = excluded.contact_id
        RETURNING id`);
      return claimed.rows.length
        ? { allowed: true } : { allowed: false, reason: "ALREADY_ATTEMPTED", nextEligibleAt: new Date(now.getTime() + RETRY_MS) };
    });
  } catch (error) {
    console.error("[Marketing limit] check unavailable, send refused:", error instanceof Error ? error.message : error);
    return { allowed: false, reason: "UNAVAILABLE", nextEligibleAt: new Date(now.getTime() + RETRY_MS) };
  }
}

/**
 * "sent": the provider accepted it. "not_sent": it was definitely not accepted, so it stops counting and may be retried.
 * When the result is unclear, call nothing: the claim keeps counting and the message cannot go twice.
 */
export async function settleMarketingTouch(
  key: string, outcome: "sent" | "not_sent",
  receipt: { providerMessageId?: string | null; fromAddress?: string | null; channel?: "email_gmail" | "email_ghl" | "email_smtp" | "sms_ghl" } = {},
): Promise<boolean> {
  const result = await db.execute(outcome === "sent"
    ? sql`UPDATE outbound_send_log SET status = 'sent', sent_at = coalesce(sent_at, now()), updated_at = now(),
        provider_message_id = coalesce(${receipt.providerMessageId ?? null}, provider_message_id),
        from_address = coalesce(${receipt.fromAddress ?? null}, from_address), channel = coalesce(${receipt.channel ?? null}, channel)
      WHERE idempotency_key = ${KEY_PREFIX + key} AND status = 'dispatching' RETURNING id`
    : sql`UPDATE outbound_send_log SET status = 'pending', updated_at = now(), failure_reason = 'not_sent'
      WHERE idempotency_key = ${KEY_PREFIX + key} AND status = 'dispatching' RETURNING id`);
  return result.rows.length === 1;
}
