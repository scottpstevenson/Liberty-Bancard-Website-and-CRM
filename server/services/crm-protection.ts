import type { Request, Response, NextFunction } from "express";
import type pg from "pg";
import { CRM_NATIVE_MISMATCHES } from "../native-objects/crm";
import { preparePublishedCrm, initializePublishedCrm } from "./crm-publication";

/**
 * Result of the published database protection check.
 *
 * The check itself is unchanged and as strict as before. What changed is the consequence: a mismatch used to end the
 * process, which also took down the public website, sign-in and every read. Now the features that rely on the mismatched
 * routine stay closed (CRM changes and background jobs) while reading keeps working, and administrators are told.
 */
export type CrmProtection = {
  state: "not_checked" | "verified" | "inbox_copy_limited" | "changes_blocked";
  objects: string[]; reason: string | null; checkedAt: string | null; blockedAt: string | null; jobsHeld: boolean;
};
let current: CrmProtection = { state: "not_checked", objects: [], reason: null, checkedAt: null, blockedAt: null, jobsHeld: false };
export const crmProtection = (): CrmProtection => ({ ...current, objects: [...current.objects] });
export const crmChangesBlocked = () => current.state === "changes_blocked";

/** These only copy an already saved message into the Inbox list. Nothing else relies on them, so nothing else closes. */
const INBOX_COPY_ONLY = new Set(["crm_store_inbox_voicemail", "crm_store_inbox_voicemail_trigger"]);

/**
 * Never throws for a failed check. A failed check never opens CRM changes. When only the Inbox copy was limited and a later
 * check cannot finish (a lock wait, a dropped connection), the earlier result stands: closing every change needs a proven mismatch.
 */
export async function admitPublishedCrm(client: pg.ClientBase): Promise<CrmProtection> {
  const checkedAt = new Date().toISOString(), starting = current.state === "not_checked";
  try {
    await preparePublishedCrm(client);
    current = { state: "verified", objects: [], reason: null, checkedAt, blockedAt: null, jobsHeld: current.jobsHeld };
  } catch (error: any) {
    let objects: string[] = [];
    let inboxOnly = false;
    try {
      const { rows } = await client.query(CRM_NATIVE_MISMATCHES);
      objects = rows.map((row) => String(row.name)).sort();
      const prerequisites = rows.every((row) => row.prerequisites === true);
      inboxOnly = objects.length > 0 && prerequisites && objects.every((name) => INBOX_COPY_ONLY.has(name));
      if (inboxOnly) await initializePublishedCrm(client);
    } catch { inboxOnly = false; }
    if (!inboxOnly && current.state === "inbox_copy_limited" && objects.every((name) => INBOX_COPY_ONLY.has(name))) {
      console.error(`[CrmProtection] recheck did not finish; the earlier result stands cause=${String(error?.message ?? "unknown").slice(0, 160)}`);
      return crmProtection();
    }
    current = {
      state: inboxOnly ? "inbox_copy_limited" : "changes_blocked", objects, checkedAt,
      reason: objects.length ? "A database safety routine does not match the reviewed version." : "The database safety check could not be completed.",
      blockedAt: inboxOnly ? null : current.blockedAt ?? checkedAt, jobsHeld: current.jobsHeld || (starting && !inboxOnly),
    };
    console.error(`[CrmProtection] ALERT state=${current.state} mismatched=${objects.join(",") || "unknown"} cause=${String(error?.message ?? "unknown").slice(0, 160)}`);
  }
  return crmProtection();
}

/** Sign-in and sign-out never touch the guarded CRM records. Account, role and password changes stay closed. */
const OPEN_WHILE_BLOCKED = new Set(["/api/auth/login", "/api/auth/logout", "/api/auth/totp/verify-login", "/api/system/protection/recheck"]);
export const CRM_CHANGES_PAUSED_MESSAGE = "Changes are paused because a database safety check did not pass. Nothing was saved. You can still read records.";
export function crmProtectionFence(req: Request, res: Response, next: NextFunction) {
  if (!crmChangesBlocked() || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const path = req.path.toLowerCase().replace(/\/+$/, "");
  if (OPEN_WHILE_BLOCKED.has(path)) return next();
  res.setHeader("Retry-After", "120");
  res.status(503).json({ code: "CRM_CHANGES_PAUSED", message: CRM_CHANGES_PAUSED_MESSAGE });
}

/** Re-runs the same strict check until it passes. Changes reopen then; held jobs start with the next restart. */
export function watchCrmProtection(connect: () => Promise<pg.PoolClient>, everyMs = 60_000) {
  const timer = setInterval(() => void recheckCrmProtection(connect).catch(() => undefined), everyMs);
  timer.unref?.();
  return timer;
}
let rechecking: Promise<CrmProtection> | null = null;
export function recheckCrmProtection(connect: () => Promise<pg.PoolClient>): Promise<CrmProtection> {
  if (current.state === "verified" || current.state === "not_checked") return Promise.resolve(crmProtection());
  rechecking ??= (async () => {
    const client = await connect();
    try { return await admitPublishedCrm(client); } finally { client.release(); }
  })().finally(() => { rechecking = null; });
  return rechecking;
}
