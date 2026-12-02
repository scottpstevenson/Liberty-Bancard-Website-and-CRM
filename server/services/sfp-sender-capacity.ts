/**
 * One definition of launch-sequence sending capacity, shared by release preview, release execution,
 * the launch readiness view and the sequence worker's dispatch reservation.
 *
 * The SFP launch sends through exactly one fixed sender: the cold-outreach address from the sender
 * policy. First emails use the configured new-contact ceiling. Follow-ups continue to record sender
 * usage and obey any mailbox-specific limit. Manual Sales sends use the general cold counter.
 * A reservation is released only when
 * the transport proves the message was not accepted; an uncertain outcome keeps the reservation.
 * Days roll over on the UTC date, so a new day is a new counter row.
 */
import { pool } from "../db";
import { isSfpSalesAddress, resolveSfpColdSenderPolicy } from "./sender-policy";
import { effectiveSenderDailyLimit, isUsableSenderIdentity } from "./sdr/sender-identity-state";

export const SENDER_COUNTER_CHANNEL = "email";
export const GLOBAL_COLD_SCOPE = "cold_outreach";
export const SFP_NEW_CONTACT_SCOPE = "sfp:new_contacts";
export const senderScope = (identityId: number) => `sender:${identityId}`;
export const capacityDay = (now: Date = new Date()) => now.toISOString().slice(0, 10);
type CapacityQuery = Pick<typeof pool, "query">;

export interface SelectedSender {
  id: number; emailAddress: string; isActive: boolean | null; warmupStatus: string | null;
  warmupStartedAt: Date | null;
  dailyLimit: number; sentToday: number; usable: boolean;
}

export async function readSelectedSender(executor: Pick<typeof pool, "query"> = pool, lock = false): Promise<SelectedSender | null> {
  const r = await executor.query(
    `SELECT id, email_address AS "emailAddress", is_active AS "isActive", warmup_status AS "warmupStatus",
            COALESCE(warmup_started_at, created_at) AS "warmupStartedAt",
            COALESCE(daily_limit,0)::int AS "dailyLimit", (CASE WHEN counter_date < (now() AT TIME ZONE 'America/New_York')::date THEN 0 ELSE COALESCE(sent_today,0) END)::int AS "sentToday"
       FROM sending_identities WHERE lower(email_address)=lower($1) ORDER BY id LIMIT 1
       ${lock ? "FOR UPDATE" : ""}`, [resolveSfpColdSenderPolicy().from]);
  const row = r.rows[0];
  if (!row) return null;
  return { ...row, usable: isUsableSenderIdentity(row) };
}

function identityDailyLimit(sender: SelectedSender, now: Date): number | null {
  const address = sender.emailAddress.trim().toLowerCase();
  if (isSfpSalesAddress(address) && address === process.env.SFP_COLD_ACCOUNT_CAP_ONLY_FOR?.trim().toLowerCase()) return null;
  // Preserve an explicit zero ceiling rather than falling back to the native default.
  return Math.max(0, Math.min(sender.dailyLimit, effectiveSenderDailyLimit(sender, now)));
}

async function counter(scope: string, day: string, query: CapacityQuery = pool): Promise<number | null> {
  const r = await query.query(
    `SELECT count FROM outbound_send_counters WHERE date=$1 AND channel=$2 AND scope=$3`,
    [day, SENDER_COUNTER_CHANNEL, scope]);
  return r.rows[0] ? Number(r.rows[0].count) : null;
}

/** Carry forward first touches from the old shared counter when the new counter is first used that day. */
async function newContactUsage(day: string, query: CapacityQuery = pool): Promise<number> {
  const used = await counter(SFP_NEW_CONTACT_SCOPE, day, query);
  if (used !== null) return used;
  const { rows } = await query.query<{ count: number }>(
    `SELECT count(*)::int AS count
       FROM outbound_send_log l
       JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id
       JOIN follow_up_sequences q ON q.id=l.sequence_id
      WHERE l.channel='email_smtp' AND l.step_order=1
        AND e.metadata ? 'canonicalRelease' AND q.sequence_family LIKE 'sfp-v2-cold-%'
        AND (
          (l.sent_at >= ($1::date::timestamp AT TIME ZONE 'UTC')
           AND l.sent_at < (($1::date + 1)::timestamp AT TIME ZONE 'UTC'))
          OR (l.sent_at IS NULL AND l.status='dispatching'
              AND COALESCE(e.metadata->'canonicalRelease'->'heldReservation'->>'day',
                           (l.updated_at AT TIME ZONE 'UTC')::date::text)=$1::text)
        )`, [day]);
  return rows[0].count;
}

export interface SenderCapacity {
  day: string;
  sender: { id: number; emailAddress: string; usable: boolean } | null;
  /** Null when the selected sender is governed by the account ceiling alone. */
  identityLimit: number | null;
  identityUsedElsewhere: number;
  identityUsedByLaunch: number;
  identityRemaining: number | null;
  globalCeiling: number;
  globalUsed: number;
  globalRemaining: number;
  /** Released emails due within 24 hours, across all steps. */
  committedNext24h: number;
  committedFirstEmails: number;
  scheduledByDay?: Array<{ day: string; nextSteps: number }>;
  /** Messages that may still be admitted today. */
  remaining: number;
  /** Remaining mailbox slots across steps. Null means no mailbox-specific limit. */
  remainingIncludingFollowUps: number | null;
  limitedBy: "no_selected_sender" | "sender_unusable" | "sender_limit" | "global_ceiling" | "committed_messages" | "none";
}

/** Reserve new-contact room for previously released first emails. Report follow-ups separately. */
export async function readSenderCapacity(now: Date = new Date()): Promise<SenderCapacity> {
  const day = capacityDay(now);
  const sender = await readSelectedSender();
  const { getEffectiveColdDailyCap } = await import("./outbound-cold-cap");
  const globalCeiling = await getEffectiveColdDailyCap();
  const globalUsed = await newContactUsage(day);
  const identityUsedByLaunch = sender ? (await counter(senderScope(sender.id), day)) ?? 0 : 0;
  const identityLimit = sender ? identityDailyLimit(sender, now) : 0;
  const identityUsedElsewhere = sender?.sentToday ?? 0;
  const identityRemaining = identityLimit === null ? null
    : sender?.usable ? Math.max(0, identityLimit - identityUsedElsewhere - identityUsedByLaunch) : 0;
  const globalRemaining = Math.max(0, globalCeiling - globalUsed);
  const committed = await pool.query<{ day: string; n: number; dueWithin24h: number; firstEmailsDue: number }>(
    `SELECT GREATEST($2::date, ((e.next_action_at AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')::date)::text AS day,
        count(*)::int AS n,
        count(*) FILTER(WHERE e.next_action_at IS NULL OR e.next_action_at <= $1::timestamptz + INTERVAL '24 hours')::int AS "dueWithin24h",
        count(*) FILTER(WHERE e.current_step=0
          AND (e.next_action_at IS NULL OR e.next_action_at <= $1::timestamptz + INTERVAL '24 hours'))::int AS "firstEmailsDue"
      FROM sequence_enrollments e JOIN follow_up_sequences q ON q.id=e.sequence_id
      WHERE e.status='active' AND COALESCE(e.metadata,'{}'::jsonb) ? 'canonicalRelease'
        AND (e.next_action_at IS NULL OR (e.next_action_at AT TIME ZONE 'UTC') < (($2::date + 7)::timestamp AT TIME ZONE 'America/New_York'))
        AND q.sequence_family LIKE 'sfp-v2-cold-%'
        AND NOT EXISTS (SELECT 1 FROM outbound_send_log l WHERE l.sequence_enrollment_id=e.id
          AND l.step_order=e.current_step + 1 AND (l.sent_at IS NOT NULL OR l.status='dispatching'))
      GROUP BY 1 ORDER BY 1`, [now.toISOString(), day]);
  const committedNext24h = committed.rows.reduce((total, row) => total + row.dueWithin24h, 0);
  const committedFirstEmails = committed.rows.reduce((total, row) => total + row.firstEmailsDue, 0);
  const remainingIncludingFollowUps = !sender?.usable || globalCeiling <= 0 ? 0 :
    identityRemaining === null ? null : Math.max(0, identityRemaining - committedNext24h);
  const firstEmailRoom = Math.max(0, globalRemaining - committedFirstEmails);
  const remaining = Math.min(firstEmailRoom, remainingIncludingFollowUps ?? firstEmailRoom);
  const limitedBy: SenderCapacity["limitedBy"] = !sender ? "no_selected_sender" : !sender.usable ? "sender_unusable"
    : remaining === 0 && (committedFirstEmails > 0 && globalRemaining > 0 ||
                         committedNext24h > 0 && identityRemaining !== null && identityRemaining > 0) ? "committed_messages"
    : identityRemaining !== null && identityRemaining <= globalRemaining ? "sender_limit" : "global_ceiling";
  return {
    day, sender: sender ? { id: sender.id, emailAddress: sender.emailAddress, usable: sender.usable } : null,
    identityLimit, identityUsedElsewhere, identityUsedByLaunch, identityRemaining,
    globalCeiling, globalUsed, globalRemaining, committedNext24h, committedFirstEmails, remaining, remainingIncludingFollowUps, limitedBy,
    scheduledByDay: committed.rows.map(row => ({ day: row.day, nextSteps: row.n })),
  };
}

export interface CapacityReservation {
  day: string;
  identityId: number;
  /** Undefined on reservations recorded before the SFP account counters were split. */
  accountScope?: typeof GLOBAL_COLD_SCOPE | typeof SFP_NEW_CONTACT_SCOPE | null;
}
export type ReserveResult =
  | { ok: true; reservation: CapacityReservation }
  | { ok: false; reason: "NO_SELECTED_SENDER" | "SENDER_UNUSABLE" | "SENDER_DAILY_LIMIT" | "GLOBAL_DAILY_CEILING" };

/**
 * Atomically reserves sender usage and the applicable account allowance in one transaction.
 * Concurrent workers serialize on the counter rows, so the limits are never overshot.
 */
export async function reserveSenderCapacity(now: Date = new Date(),
  kind: "general" | "first_email" | "follow_up" = "general"): Promise<ReserveResult> {
  const day = capacityDay(now);
  const { getEffectiveColdDailyCap } = await import("./outbound-cold-cap");
  const globalCeiling = await getEffectiveColdDailyCap();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Hold the identity stable while applying its current warm-up, eligibility and usage.
    const sender = await readSelectedSender(client, true);
    if (!sender || !sender.usable) {
      await client.query("ROLLBACK");
      return { ok: false, reason: sender ? "SENDER_UNUSABLE" : "NO_SELECTED_SENDER" };
    }
    const identityLimit = identityDailyLimit(sender, now);
    const remaining = identityLimit === null ? null : identityLimit - sender.sentToday;
    if (remaining !== null && remaining <= 0) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "SENDER_DAILY_LIMIT" };
    }
    if (globalCeiling <= 0) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "GLOBAL_DAILY_CEILING" };
    }
    const identity = await client.query(
      `INSERT INTO outbound_send_counters (date, channel, scope, count, updated_at)
       VALUES ($1, $2, $3, 1, now())
       ON CONFLICT (date, channel, scope) DO UPDATE
         SET count = outbound_send_counters.count + 1, updated_at = now()
         WHERE $4::int IS NULL OR outbound_send_counters.count < $4
       RETURNING count`,
      [day, SENDER_COUNTER_CHANNEL, senderScope(sender.id), remaining]);
    if (identity.rows.length === 0) { await client.query("ROLLBACK"); return { ok: false, reason: "SENDER_DAILY_LIMIT" }; }
    const accountScope = kind === "follow_up" ? null : kind === "first_email" ? SFP_NEW_CONTACT_SCOPE : GLOBAL_COLD_SCOPE;
    if (accountScope) {
      const used = kind === "first_email" ? await newContactUsage(day, client) : 0;
      const global = await client.query(
        `INSERT INTO outbound_send_counters (date, channel, scope, count, updated_at)
         SELECT $1::date, $2::text, $3::text, $5::int + 1, now() WHERE $5::int < $4::int
         ON CONFLICT (date, channel, scope) DO UPDATE
           SET count = outbound_send_counters.count + 1, updated_at = now()
           WHERE outbound_send_counters.count < $4::int
         RETURNING count`,
        [day, SENDER_COUNTER_CHANNEL, accountScope, globalCeiling, used]);
      if (global.rows.length === 0) { await client.query("ROLLBACK"); return { ok: false, reason: "GLOBAL_DAILY_CEILING" }; }
    }
    await client.query("COMMIT");
    return { ok: true, reservation: { day, identityId: sender.id, accountScope } };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Frees one reservation. Call only when the transport proved the message was not accepted.
 * With `within`, the decrement joins the caller's transaction so the caller can settle the reservation atomically
 * with the state change that makes the release correct (and exactly once).
 */
export async function releaseSenderCapacity(reservation: CapacityReservation, within?: { query: (q: string, p?: unknown[]) => Promise<any> }): Promise<void> {
  const accountScope = reservation.accountScope === undefined ? GLOBAL_COLD_SCOPE : reservation.accountScope;
  const scopes = [senderScope(reservation.identityId), ...(accountScope ? [accountScope] : [])];
  if (within) {
    for (const scope of scopes) {
      await within.query(
        `UPDATE outbound_send_counters SET count=GREATEST(0,count-1), updated_at=now()
          WHERE date=$1 AND channel=$2 AND scope=$3`, [reservation.day, SENDER_COUNTER_CHANNEL, scope]);
    }
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const scope of scopes) {
      await client.query(
        `UPDATE outbound_send_counters SET count=GREATEST(0,count-1), updated_at=now()
          WHERE date=$1 AND channel=$2 AND scope=$3`, [reservation.day, SENDER_COUNTER_CHANNEL, scope]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
