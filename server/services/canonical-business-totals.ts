import { sql } from "drizzle-orm";
import { effectiveBusinessVerticalSql } from "@shared/effective-vertical";
import { db } from "../db";
import { liveSection } from "./live-section";

export interface CanonicalBusinessTotals {
  total: number;
  /** Largest first; businesses without a vertical count towards the total only. */
  verticals: Array<{ vertical: string; count: number }>;
}

/** The vertical of a business is derived from its evidence, so each one is worked out once per read and shared. */
export const canonicalBusinessTotalsSection = liveSection<CanonicalBusinessTotals>({
  key: "canonical-business-totals",
  freshMs: 60_000,
  timeoutMs: 60_000,
  heavy: true,
  load: () => db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL statement_timeout = 60000`);
    const result = await tx.execute(sql`
      SELECT vertical, count(*)::int AS count
      FROM (SELECT ${sql.raw(effectiveBusinessVerticalSql("b"))} AS vertical FROM businesses b WHERE b.record_class = 'canonical') resolved
      GROUP BY vertical ORDER BY count DESC`);
    const rows = (result as unknown as { rows: Array<{ vertical: string | null; count: number }> }).rows;
    return {
      total: rows.reduce((sum, row) => sum + row.count, 0),
      verticals: rows.flatMap((row) => (row.vertical === null ? [] : [{ vertical: row.vertical, count: row.count }])),
    };
  }),
});
