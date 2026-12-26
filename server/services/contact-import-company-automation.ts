/**
 * Works through imported contacts in small steps and connects them to their company's business.
 *
 * Off until an administrator turns it on; that administrator is recorded as the reviewer on every link. A daily
 * company limit (default 500) lets the first days be checked before the rest runs. The rules and the writes live in
 * contact-import-company-policy.ts and contact-import-company-links.ts. No provider call, validation, enrollment or send.
 */
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { sanitizeAuditPayload } from "./audit-sanitizer";
import { IMPORT_COMPANY_RULE } from "./contact-import-company-policy";
import { applyImportedCompany, readImportedCompanyWindow } from "./contact-import-company-links";

export const IMPORT_COMPANY_AUTOMATION_KEY = "contact_import_company_automation_v1";
export const DEFAULT_COMPANIES_PER_DAY = 500;
/** A finished pass starts again after this, so contacts imported or corrected later are picked up. */
export const RESCAN_HOURS = 24;
const WINDOW = 500;
const LEASE_MINUTES = 3;

export interface ImportedCompanyAutomationState {
  version: 1;
  rule: string;
  enabled: boolean;
  authorizedBy: string;
  maxCompaniesPerDay: number;
  /** Last contact id whose company has been handled in this pass; 0 between passes. */
  cursor: number;
  passes: number;
  /** Companies created or matched on `day` (UTC). */
  day: string;
  settledToday: number;
  created: number;
  matched: number;
  linked: number;
  /** Reasons from the current pass only. */
  held: Record<string, number>;
  refused: Record<string, number>;
  leaseToken: string | null;
  leaseUntil: string | null;
  lastPassCompletedAt: string | null;
  updatedAt: string;
  lastError: string | null;
}
const KEY = IMPORT_COMPANY_AUTOMATION_KEY;
const today = () => new Date().toISOString().slice(0, 10);
const valid = (v: any): v is ImportedCompanyAutomationState => v?.version === 1 && v?.rule === IMPORT_COMPANY_RULE;

export async function getImportedCompanyAutomationStatus(): Promise<ImportedCompanyAutomationState | null> {
  const value = (await pool.query("SELECT value FROM system_settings WHERE key=$1", [KEY])).rows[0]?.value;
  return valid(value) ? value : null;
}

export async function setImportedCompanyAutomation(input: { enabled: boolean; maxCompaniesPerDay?: number }, actorId: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [KEY]);
    if ((await client.query("SELECT role FROM users WHERE id=$1", [actorId])).rows[0]?.role !== "admin")
      throw new Error("IMPORT_COMPANY_ADMIN_REQUIRED");
    const previous = (await client.query("SELECT value FROM system_settings WHERE key=$1 FOR UPDATE", [KEY])).rows[0]?.value;
    const state: ImportedCompanyAutomationState = {
      ...(valid(previous) ? previous : {
        version: 1 as const, rule: IMPORT_COMPANY_RULE, maxCompaniesPerDay: DEFAULT_COMPANIES_PER_DAY, cursor: 0, passes: 0, day: today(),
        settledToday: 0, created: 0, matched: 0, linked: 0, held: {}, refused: {}, leaseToken: null, leaseUntil: null,
        lastPassCompletedAt: null, lastError: null,
      }),
      enabled: input.enabled, authorizedBy: actorId, updatedAt: new Date().toISOString(),
      ...(input.maxCompaniesPerDay ? { maxCompaniesPerDay: input.maxCompaniesPerDay } : {}),
    };
    await client.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=NOW()`, [KEY, JSON.stringify(state)]);
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_key,details,actor_type,actor_id)
      VALUES($1,'imported_company_automation_changed','contact_business_link_program',$2,$3::jsonb,'user',$1)`,
      [actorId, KEY, JSON.stringify(sanitizeAuditPayload({ enabled: state.enabled, maxCompaniesPerDay: state.maxCompaniesPerDay,
        rule: IMPORT_COMPANY_RULE, paidProviderCalls: 0, outboundChanges: 0 }))]);
    await client.query("COMMIT");
    return state;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

/** Operator-owned fields always come from the stored row, never from the worker's copy. */
const OPERATOR_FIELDS = `jsonb_build_object('enabled',value->'enabled','authorizedBy',value->'authorizedBy','maxCompaniesPerDay',value->'maxCompaniesPerDay')`;
/** Saves progress and renews the lease. False means another worker owns it or an administrator turned it off. */
async function save(state: ImportedCompanyAutomationState, token: string): Promise<boolean> {
  state.updatedAt = new Date().toISOString();
  const r = await pool.query(`UPDATE system_settings SET value=$2::jsonb || ${OPERATOR_FIELDS}
      || jsonb_build_object('leaseUntil',to_jsonb((clock_timestamp()+make_interval(mins=>$4))::text)),updated_at=NOW()
    WHERE key=$1 AND value->>'leaseToken'=$3 AND (value->>'leaseUntil')::timestamptz>clock_timestamp()
    RETURNING value->>'enabled' enabled`, [KEY, JSON.stringify(state), token, LEASE_MINUTES]);
  if (r.rowCount !== 1) throw new Error("IMPORT_COMPANY_LEASE_LOST");
  return r.rows[0].enabled === "true";
}
const bump = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };

/** One bounded step. Returns ran:false while off, busy elsewhere, at today's limit, or between passes. */
export async function processImportedCompanyAutomationTick(budget: { maxDurationMs?: number; maxCompanies?: number } = {}) {
  const deadline = Date.now() + (budget.maxDurationMs ?? 25_000);
  const token = crypto.randomUUID();
  const claim = await pool.query(`UPDATE system_settings SET value=value||jsonb_build_object('leaseToken',$2::text,
      'leaseUntil',(clock_timestamp()+make_interval(mins=>$3))::text),updated_at=NOW()
    WHERE key=$1 AND value->>'enabled'='true' AND value->>'version'='1' AND value->>'rule'=$4
      AND (value->>'leaseUntil' IS NULL OR (value->>'leaseUntil')::timestamptz<=clock_timestamp())
      AND (value->>'day'<>$5 OR (value->>'settledToday')::int<(value->>'maxCompaniesPerDay')::int)
      AND ((value->>'cursor')::int>0 OR value->>'lastPassCompletedAt' IS NULL
        OR (value->>'lastPassCompletedAt')::timestamptz<=clock_timestamp()-make_interval(hours=>$6))
    RETURNING value`, [KEY, token, LEASE_MINUTES, IMPORT_COMPANY_RULE, today(), RESCAN_HOURS]);
  const state = claim.rows[0]?.value as ImportedCompanyAutomationState | undefined;
  if (!state) return { ran: false as const };
  const before = { created: state.created, matched: state.matched, linked: state.linked };
  let handled = 0;
  try {
    if (state.day !== today()) { state.day = today(); state.settledToday = 0; }
    if (state.cursor === 0) { state.held = {}; state.refused = {}; }
    let open = true;
    while (open && Date.now() < deadline) {
      const window = await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL statement_timeout='90s'`);
        return readImportedCompanyWindow(state.cursor, WINDOW, tx);
      });
      let finished = true;
      for (const { firstContactId, group } of window.groups) {
        if (Date.now() >= deadline || state.settledToday >= state.maxCompaniesPerDay || handled >= (budget.maxCompanies ?? Infinity)) { finished = false; break; }
        const outcome = group.ready ? await applyImportedCompany(group, state.authorizedBy)
          : { status: "held" as const, reason: group.reasons[0], linked: 0, refused: {} };
        handled++;
        if (outcome.status === "held") bump(state.held, outcome.reason ?? "held");
        else { state[outcome.status]++; state.settledToday++; state.linked += outcome.linked; }
        for (const [code, n] of Object.entries(outcome.refused)) bump(state.refused, code, n);
        // Companies are ordered by their first waiting contact, so everything up to it is done.
        state.cursor = firstContactId;
        open = await save(state, token);
        if (!open) { finished = false; break; }
      }
      if (!finished) break;
      state.cursor = window.done ? 0 : window.throughContactId;
      if (window.done) { state.passes++; state.lastPassCompletedAt = new Date().toISOString(); }
      open = (await save(state, token)) && !window.done;
    }
    state.lastError = null;
    return { ran: true as const, created: state.created - before.created, matched: state.matched - before.matched,
      linked: state.linked - before.linked, companiesHandled: handled, cursor: state.cursor, passes: state.passes };
  } catch (error: any) {
    state.lastError = /^[A-Z][A-Z0-9_]{2,79}$/.test(String(error?.message)) ? error.message : String(error?.code ?? "IMPORT_COMPANY_STEP_FAILED");
    throw error;
  } finally {
    state.leaseToken = null; state.leaseUntil = null;
    await pool.query(`UPDATE system_settings SET value=$2::jsonb || ${OPERATOR_FIELDS},updated_at=NOW() WHERE key=$1 AND value->>'leaseToken'=$3`,
      [KEY, JSON.stringify(state), token]).catch(() => undefined);
  }
}
