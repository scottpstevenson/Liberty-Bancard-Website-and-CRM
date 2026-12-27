import {gap} from "./sfp-direct";
import type { Pool, PoolClient } from "pg";

export const SFP_GAP_MINUTES = 50;
export type SfpFailure = "temporary" | "recipient" | "policy" | "authentication" | "permanent";

// Only classify errors already proven unsent. In particular a dropped DATA
// connection must never become retryable through this function.
export function sfpFailure(err: {code?: string; responseCode?: number; response?: string; command?: string}): SfpFailure {
  const code = Number(err.responseCode);
  if (code >= 400 && code < 500) return "temporary";
  if (err.code === "EAUTH" || code === 535 || code === 530 || err.command?.startsWith("AUTH")) return "authentication";
  if (code >= 500 && code < 600) {
    if (/\b5\.7\.\d+\b/.test(err.response ?? "") || code === 554) return "policy";
    return err.command === "RCPT TO" ? "recipient" : "permanent";
  }
  return ["ECONNREFUSED","ETIMEDOUT","EDNS","ENOTFOUND"].includes(err.code ?? "") ? "temporary" : "permanent";
}

export function sfpRetryMinutes(attempt: number) {
  return Math.min(720, 60 * 2 ** Math.max(0, attempt - 1));
}

function key(mailbox: string) {
  if (!mailbox?.trim()) throw new Error("SFP_MAILBOX_REQUIRED");
  return "sfp_delivery_clock:" + mailbox.trim().toLowerCase();
}

type Store = Pick<Pool, "query">;

// Independent of quota counters. PostgreSQL serializes concurrent workers
// on this key, including after a restart. Never accumulate catch-up credits.
export async function claimSfpSlot(db: Store, mailbox: string): Promise<boolean> {
  const r = await db.query(`
    INSERT INTO system_settings (key,value,updated_at)
    VALUES ($1,jsonb_build_object('nextAt',now()+make_interval(mins => $2::int)),now())
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()
    WHERE NOT (system_settings.value ? 'hold')
      AND (system_settings.value->>'nextAt')::timestamptz <= now()
    RETURNING key`, [key(mailbox), gap()]);
  return r.rowCount === 1;
}

// An operator must clear a sender hold after correcting the provider issue.
// Throttling affects the entire mailbox. Never shorten an existing cooldown.
export async function applySfpFailure(db: Store, mailbox: string, kind: SfpFailure, attempt: number, enrollmentId: number) {
  if (kind === "recipient" || kind === "permanent") return;
  const hold = kind === "temporary" ? null : kind;
  const result = await db.query(`
    UPDATE system_settings SET updated_at=now(), value=value ||
      jsonb_strip_nulls(jsonb_build_object('hold',$2::text,'holdOwner',CASE WHEN $2::text IS NOT NULL THEN $4::int END,'nextAt',
        greatest((value->>'nextAt')::timestamptz,now()+make_interval(mins => $3::int))))
    WHERE key=$1 RETURNING key`, [key(mailbox), hold, sfpRetryMinutes(attempt), enrollmentId]);
  if (result.rowCount !== 1) throw new Error("SFP_DELIVERY_CLOCK_MISSING");
}

// Avoid creating claims and releasing quota on every scheduler tick.
// This read is only an optimization. The atomic claim is authoritative.
export async function sfpSlotAvailable(db: Store, mailbox: string) {
  const result = await db.query(`
    SELECT NOT (value ? 'hold') AND (value->>'nextAt')::timestamptz <= now() AS ready
    FROM system_settings WHERE key=$1`, [key(mailbox)]);
  return result.rows.length === 0 || result.rows[0].ready === true;
}

// Only an explicit operator resolution of the originating enrollment can
// clear the matching hold. Preserve the cooldown and all quota/pause state.
export async function clearSfpSenderHold(client: PoolClient, mailbox: string, enrollmentId: number, kind: string) {
  const result = await client.query(`
    UPDATE system_settings SET value=value - 'hold' - 'holdOwner', updated_at=now()
    WHERE key=$1 AND value->>'holdOwner'=$2::text AND value->>'hold'=$3
    RETURNING key`, [key(mailbox), enrollmentId, kind]);
  return result.rowCount === 1;
}
