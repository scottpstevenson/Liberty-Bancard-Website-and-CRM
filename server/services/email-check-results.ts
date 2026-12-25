/**
 * ZeroBounce's exact answer, kept beside the append-only receipt in provider_observations.
 * A label explains and prevents repeat purchases; it never authorizes a send.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { labelZeroBounceResult, type EmailCheckLabel } from "@shared/email-check-labels";

type Executor = { execute(query: any): Promise<any> };
const rows = (result: any): any[] => result?.rows ?? result ?? [];

/** Label of a completed provider answer, or null when the call did not complete. */
export function completedCheckLabel(result: {
  status?: string; subStatus?: string | null; providerStatus?: string; label?: EmailCheckLabel; reason?: string; outcome?: string;
}): EmailCheckLabel | null {
  if (result.outcome !== "completed" || result.reason) return null;
  if (result.label) return result.label;
  const coarse: Record<string, string> = { valid: "valid", invalid: "invalid", unsafe: "do_not_mail" };
  return labelZeroBounceResult(result.providerStatus ?? coarse[String(result.status)] ?? "unknown", result.subStatus);
}

/**
 * Best effort by design: the receipt and billing are already committed, so a failure here must never undo
 * or repeat a paid call. Without the row the address is simply reported without its exact reason.
 */
export async function recordEmailCheckResult(input: {
  operationId: string; emailTokenHash: string; label: EmailCheckLabel; providerStatus?: string | null; subStatus?: string | null;
}): Promise<void> {
  const word = (value: string | null | undefined) => value && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value.toLowerCase() : null;
  try {
    await db.execute(sql`INSERT INTO email_check_results(operation_id,email_token_hash,label,provider_status,provider_sub_status)
      VALUES(${input.operationId}::uuid,${input.emailTokenHash},${input.label},${word(input.providerStatus)},${word(input.subStatus)})
      ON CONFLICT (operation_id) DO NOTHING`);
  } catch (error: any) {
    console.warn(`[email-check-results] exact answer not stored: ${String(error?.cause?.code ?? error?.code ?? "error")}`);
  }
}

/** The newest stored answer for this address, when it is a catch-all inside the reuse window. */
export async function findCurrentCatchAll(
  emailTokenHash: string, ttlDays: number, executor: Executor = db,
): Promise<{ operationId: string; checkedAt: string } | null> {
  // Asked separately so a database without the table cannot abort the caller's transaction.
  if (rows(await executor.execute(sql`SELECT to_regclass('public.email_check_results') IS NOT NULL AS installed`))[0]?.installed !== true) return null;
  const row = rows(await executor.execute(sql`SELECT operation_id,label,checked_at::text AS checked_at FROM email_check_results
    WHERE email_token_hash=${emailTokenHash} AND checked_at > now()-(${ttlDays}::text||' days')::interval
    ORDER BY checked_at DESC LIMIT 1`))[0];
  return row?.label === "catch_all" ? { operationId: String(row.operation_id), checkedAt: String(row.checked_at) } : null;
}
