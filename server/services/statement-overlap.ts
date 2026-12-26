import { sql, type SQL } from "drizzle-orm";
import { auditLogs, merchantResiduals } from "@shared/schema";

/**
 * Two confirmed statements of one month can hold the same merchant accounts. Only a person knows whether the later one
 * is the corrected statement or extra money, so it is asked once and kept on the later statement (`overlap_choice`).
 * A replaced statement keeps its lines for reference, with status "replaced", and counts nowhere.
 */
export type OverlapChoice = "replace" | "add";
export interface OverlappingStatement { id: number; fileName: string; uploadedAt: string | null; net: string | null; currency: string | null; accounts: number; onlyThere: number }
/** `replaced` holds the earlier statements this one stands in for. Earlier ones that are not in it keep counting. */
export interface OverlapAnswer { choice: OverlapChoice; replaced: number[] }
type Executor = { execute(query: SQL): Promise<{ rows: any[] }> };

/**
 * Reads an answer to the question about these statements, or null when it does not answer it. With several earlier
 * statements "replace" must name which: a corrected adjustment replaces the adjustment, not the main statement.
 */
export function readOverlapAnswer(body: any, overlaps: OverlappingStatement[]): OverlapAnswer | null {
  const ids = overlaps.map((row) => Number(row.id)), choice = body?.overlap;
  // The person was asked about other statements than there are now.
  if (body?.asked !== undefined && !(Array.isArray(body.asked) && body.asked.length === ids.length && ids.every((id) => body.asked.includes(id)))) return null;
  if (choice === "add") return { choice, replaced: [] };
  if (choice !== "replace") return null;
  if (body.replaces === undefined) return ids.length === 1 ? { choice, replaced: ids } : null;
  if (!Array.isArray(body.replaces) || !body.replaces.length || !body.replaces.every((id: unknown) => ids.includes(id as number))) return null;
  return { choice, replaced: ids.filter((id) => body.replaces.includes(id)) };
}

/** For any read of merchant_residuals through Drizzle: leaves out lines of a replaced statement. */
export const countedResidual = sql`NOT EXISTS (SELECT 1 FROM residual_imports replaced_import WHERE replaced_import.id = ${merchantResiduals.importId} AND replaced_import.status = 'replaced')`;

/** One lock per month: confirming, answering and creating payouts never see each other half done. */
export const lockStatementMonth = (month: string) => sql`SELECT pg_advisory_xact_lock(hashtext('payouts_generate_' || ${month}))`;

/** Confirmed statements of the same month that share an account with this one. `onlyThere` counts their accounts this one does not have. */
export async function overlappingStatements(executor: Executor, statement: { id: number; month: string }): Promise<OverlappingStatement[]> {
  const { rows } = await executor.execute(sql`
    WITH mine AS (
      SELECT lower(trim(mid)) AS account FROM residual_import_rows WHERE import_id = ${statement.id} AND is_matched
      UNION SELECT lower(trim(merchant_mid)) FROM merchant_residuals WHERE import_id = ${statement.id}
    )
    SELECT ri.id, ri.file_name AS "fileName", to_char(ri.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "uploadedAt", ri.total_net_residual AS net, ri.currency,
      count(DISTINCT lower(trim(r.merchant_mid))) FILTER (WHERE mine.account IS NOT NULL)::int AS accounts,
      count(DISTINCT lower(trim(r.merchant_mid))) FILTER (WHERE mine.account IS NULL)::int AS "onlyThere"
    FROM residual_imports ri JOIN merchant_residuals r ON r.import_id = ri.id
    LEFT JOIN mine ON mine.account = lower(trim(r.merchant_mid))
    WHERE ri.month = ${statement.month} AND ri.status = 'confirmed' AND ri.id <> ${statement.id} AND nullif(trim(r.merchant_mid), '') IS NOT NULL
    GROUP BY ri.id HAVING count(*) FILTER (WHERE mine.account IS NOT NULL) > 0
    ORDER BY ri.id`);
  return rows as OverlappingStatement[];
}

/** Later statements, confirmed before anyone was asked, that share an account with an earlier one of the same month. */
export async function undecidedStatements(executor: Executor, month?: string): Promise<number[]> {
  const { rows } = await executor.execute(sql`
    SELECT DISTINCT later.id FROM residual_imports later
    JOIN residual_imports earlier ON earlier.month = later.month AND earlier.status = 'confirmed'
      AND (coalesce(earlier.confirmed_at, earlier.created_at), earlier.id) < (coalesce(later.confirmed_at, later.created_at), later.id)
    JOIN merchant_residuals a ON a.import_id = later.id AND nullif(trim(a.merchant_mid), '') IS NOT NULL
    JOIN merchant_residuals b ON b.import_id = earlier.id AND lower(trim(b.merchant_mid)) = lower(trim(a.merchant_mid))
    WHERE later.status = 'confirmed' AND later.overlap_choice IS NULL ${month === undefined ? sql`` : sql`AND later.month = ${month}`}
    ORDER BY later.id`);
  return rows.map((row) => Number(row.id));
}

/** The same as overlappingStatements for a confirmed statement, but only those confirmed before it: a later one has its own answer. */
export async function earlierOverlaps(executor: Executor, statement: { id: number; month: string }): Promise<OverlappingStatement[]> {
  const { rows } = await executor.execute(sql`SELECT e.id FROM residual_imports e JOIN residual_imports l ON l.id = ${statement.id}
    WHERE e.month = l.month AND e.status = 'confirmed' AND (coalesce(e.confirmed_at, e.created_at), e.id) < (coalesce(l.confirmed_at, l.created_at), l.id)`);
  const earlier = new Set(rows.map((row) => Number(row.id)));
  return (await overlappingStatements(executor, statement)).filter((row) => earlier.has(Number(row.id)));
}

/** Records the answer. Call it inside the transaction that holds the month lock. */
export async function recordOverlapChoice(tx: any, statement: { id: number; month: string }, overlaps: OverlappingStatement[], { choice, replaced }: OverlapAnswer, actorId: string | null): Promise<void> {
  await tx.execute(sql`UPDATE residual_imports SET overlap_choice = ${choice} WHERE id = ${statement.id}`);
  for (const id of replaced) await tx.execute(sql`UPDATE residual_imports SET status = 'replaced' WHERE id = ${id} AND status = 'confirmed'`);
  await tx.insert(auditLogs).values({ userId: actorId, actorId, action: choice === "replace" ? "statement_replaced_earlier" : "statement_added_to_earlier",
    entityType: "residual_import", entityId: statement.id, details: { month: statement.month, earlier: overlaps.map((row) => row.id), replaced } });
}

/** What the person is asked. The page shows the two answers next to it. */
export function overlapQuestion(overlaps: OverlappingStatement[]) {
  const accounts = Math.max(...overlaps.map((row) => row.accounts));
  const files = overlaps.map((row) => `“${row.fileName}”`).join(" and ");
  return { code: "ALREADY_COUNTED", accounts, statements: overlaps,
    message: `${files} already ${overlaps.length === 1 ? "counts" : "count"} ${accounts === 1 ? "one of these merchant accounts" : `${accounts} of these merchant accounts`} for this month.` };
}
