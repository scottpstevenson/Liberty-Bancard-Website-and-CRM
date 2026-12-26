/**
 * Finds businesses that are on hold because their location is not settled, a section at a time.
 *
 * The industry history keeps every past result, so reading all of it on each run eventually outgrows the
 * database's 30-second limit. Both lookups here start from the businesses currently on hold (the partial index
 * sfp_classification_items_waiting_idx) and read a bounded section of them per run. The place each lookup stopped
 * is kept in system_settings, and it starts over once it reaches the end.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../../db";

/** Businesses on hold that one query examines. */
export const WAITING_SECTION = 5000;
/** A run examines at most this many sections while looking for work. */
export const WAITING_MAX_SECTIONS_PER_RUN = 10;
/** Well inside the connection's 30-second limit, so a slow section fails here and is logged by the caller. */
const SECTION_STATEMENT_TIMEOUT = "20s";

export type WaitingLookup = "recovery" | "followup";
export interface WaitingProgram { id: string; policy_version: number | string }
interface Selection { businessId: number; itemId: string | null }

const rows = (r: any): any[] => r?.rows ?? r ?? [];
/** Holds are stored as JSON, exclusions as plain text. */
const outcomeJson = (alias: string): SQL => sql.raw(
  `(CASE WHEN left(${alias}.outcome_code,1)='{' THEN ${alias}.outcome_code::jsonb ELSE '{}'::jsonb END)`);

export function waitingCursorKey(lookup: WaitingLookup, program: WaitingProgram): string {
  return `sfp_waiting_geography_cursor:${lookup}:${String(program.id)}:p${Number(program.policy_version)}`;
}

async function readCursor(lookup: WaitingLookup, program: WaitingProgram): Promise<number> {
  const found = rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${waitingCursorKey(lookup, program)}`))[0]?.value;
  const value = typeof found === "string" ? JSON.parse(found) : found ?? {};
  return Number.isInteger(value.businessId) ? value.businessId : 0;
}

/** Call only after the returned work was handled, so work from a failed run is found again. */
export async function saveWaitingCursor(lookup: WaitingLookup, program: WaitingProgram, businessId: number): Promise<void> {
  const value = JSON.stringify({ businessId, updatedAt: new Date().toISOString() });
  await db.execute(sql`
    INSERT INTO system_settings (key,value,updated_at) VALUES (${waitingCursorKey(lookup, program)},${value}::jsonb,NOW())
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`);
}

/** Exported so the speed check can explain the exact statements. */
export const waitingSectionSql = (cursor: number, size: number): SQL => sql`
  SELECT count(*)::int AS examined,COALESCE(max(business_id),${cursor})::int AS max_id FROM (
    SELECT DISTINCT business_id FROM sfp_classification_items
     WHERE state='skipped' AND business_id>${cursor} ORDER BY business_id LIMIT ${size}) s`;

/**
 * Businesses whose NEWEST result is an unsettled-location hold and whose location has not been looked up within
 * the retry window. The retry window is a business-level checkpoint: the newest recovery stamp across all of the
 * business's results counts, so an older unmarked hold can never re-select a business that was just attempted.
 */
export const recoverySelectionSql = (program: WaitingProgram, from: number, to: number, limit: number,
  recovery: { version: string; retryDays: number }): SQL => sql`
  SELECT l.id AS item_id,w.business_id
    FROM (SELECT DISTINCT business_id FROM sfp_classification_items
           WHERE state='skipped' AND business_id>${from} AND business_id<=${to}) w
    JOIN businesses b ON b.id=w.business_id AND b.record_class='canonical'
    CROSS JOIN LATERAL (
      SELECT i.id,i.state,i.outcome_code
        FROM sfp_classification_items i JOIN sfp_classification_runs r ON r.id=i.run_id
       WHERE i.business_id=w.business_id AND r.program_id=${String(program.id)}::uuid
         AND r.policy_version=${Number(program.policy_version)}
       ORDER BY i.created_at DESC,i.id DESC LIMIT 1
    ) l
    CROSS JOIN LATERAL (
      SELECT max((${outcomeJson("i")}->>'geographyRecoveryAt')::timestamptz) AS attempted_at
        FROM sfp_classification_items i JOIN sfp_classification_runs r ON r.id=i.run_id
       WHERE i.business_id=w.business_id AND r.program_id=${String(program.id)}::uuid
         AND r.policy_version=${Number(program.policy_version)}
         AND ${outcomeJson("i")}->>'geographyRecoveryVersion'=${recovery.version}
    ) c
   WHERE l.state='skipped' AND ${outcomeJson("l")} @> '{"route":"geography_review"}'::jsonb
     AND (c.attempted_at IS NULL OR c.attempted_at < NOW() - (${recovery.retryDays} * INTERVAL '1 day'))
   -- Within the section: never-attempted businesses first; then businesses that have a verified linked contact (the
   -- ones recovery can turn into recipients), and Florida/unstated-state before businesses whose own record already
   -- names another state (those can only resolve to out-of-territory).
   ORDER BY (c.attempted_at IS NULL) DESC,
     EXISTS(SELECT 1 FROM contacts k WHERE k.business_id=w.business_id AND k.record_class='production') DESC,
     (upper(btrim(COALESCE(b.state,''))) IN ('','FL','FLORIDA')) DESC,
     c.attempted_at NULLS FIRST,w.business_id
   LIMIT ${limit}`;

/** Businesses on a location hold whose record or locations changed after the hold was written. */
export const followupSelectionSql = (program: WaitingProgram, from: number, to: number, limit: number): SQL => sql`
  SELECT DISTINCT i.business_id,NULL::uuid AS item_id
    FROM sfp_classification_items i
    JOIN sfp_classification_runs r ON r.id=i.run_id
    JOIN businesses b ON b.id=i.business_id
   WHERE i.state='skipped' AND i.business_id>${from} AND i.business_id<=${to}
     AND r.program_id=${String(program.id)}::uuid AND r.policy_version=${Number(program.policy_version)}
     AND ${outcomeJson("i")}->>'route' IN ('geography_review','outside_territory')
     AND (
       b.updated_at > i.created_at
       OR EXISTS (SELECT 1 FROM business_locations l
                   WHERE l.business_id=i.business_id AND COALESCE(l.updated_at,l.created_at) > i.created_at)
       OR (${outcomeJson("i")}->>'geographyAliasPolicy' IS DISTINCT FROM 'florida_state_alias_v1'
           AND (upper(btrim(b.state))='FLORIDA' OR EXISTS (
             SELECT 1 FROM business_locations l WHERE l.business_id=i.business_id AND upper(btrim(l.state))='FLORIDA')))
     )
   ORDER BY i.business_id LIMIT ${limit}`;

export async function findWaitingBusinesses(input: {
  lookup: WaitingLookup; program: WaitingProgram; limit: number; sectionSize?: number; maxSections?: number;
  /** Must return at most `limit` rows from the business-id range (from, to]. */
  select: (from: number, to: number, limit: number) => SQL;
}): Promise<{ work: Selection[]; examined: number; next: number }> {
  const size = input.sectionSize ?? WAITING_SECTION;
  const start = await readCursor(input.lookup, input.program);
  return db.transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout='${SECTION_STATEMENT_TIMEOUT}'`));
    const work: Selection[] = [];
    let cursor = start;
    let examined = 0;
    for (let i = 0; i < (input.maxSections ?? WAITING_MAX_SECTIONS_PER_RUN) && work.length < input.limit; i++) {
      const section = rows(await tx.execute(waitingSectionSql(cursor, size)))[0];
      const count = Number(section.examined);
      const end = Number(section.max_id);
      const room = input.limit - work.length;
      const found = count === 0 ? [] : rows(await tx.execute(input.select(cursor, end, room)))
        .map((r: any) => ({ businessId: Number(r.business_id), itemId: r.item_id ? String(r.item_id) : null }));
      examined += count;
      work.push(...found);
      // Follow-ups come back in id order, so a full page resumes right after its last business. Recovery comes back
      // best-first, so it moves on and takes the section's next-best businesses on the following pass.
      if (input.lookup === "followup" && found.length >= room) { cursor = found[found.length - 1].businessId; break; }
      if (count < size) { cursor = 0; break; }
      cursor = end;
    }
    return { work, examined, next: cursor };
  });
}
