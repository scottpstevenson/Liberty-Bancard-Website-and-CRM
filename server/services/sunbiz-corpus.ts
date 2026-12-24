import { sql } from "drizzle-orm";
import { db } from "../db";
import { liveSection } from "./live-section";
import type { storage as Storage } from "../storage";

/** Every whole-registry total the CRM shows. All of them come from one pass over sunbiz_entities. */
export interface SunbizCorpusStats {
  total: number; enriched: number; pending: number; processing: number; failed: number;
  withEmail: number; withPhone: number;
  hot: number; warm: number; cold: number; unqualified: number; classified: number; pendingPromotion: number;
  verticals: Record<string, number>;
  /** Same counts with the missing value kept apart from a real "Unclassified". */
  verticalCounts: Array<{ vertical: string | null; count: number; hot: number }>;
  /** Smallest groups, for totals under any mix of vertical, score and status. */
  groups: Array<{ vertical: string | null; score: string | null; status: string | null; count: number }>;
  /** Business or owner value present (Lead Gen Cleaner). */
  reachable: { withEmail: number; withPhone: number; withWebsite: number; withContactInfo: number };
  /** The same facts with blank text ignored (Lead Ops). */
  inventory: { email: number; phone: number; contactable: number; ownerName: number };
}

interface CorpusRow {
  vertical: string | null; score: string | null; status: string | null;
  n: string; email: string; phone: string; promotable: string;
  any_email: string; any_phone: string; website: string; any_contact: string;
  filled_email: string; filled_phone: string; filled_both: string; owner_name: string;
}

const LIMIT_MS = 60_000;

/**
 * Grouping by the three small columns turns seven separate full-table counts
 * into one scan; the totals are then added up here.
 */
export async function readSunbizCorpus(): Promise<SunbizCorpusStats> {
  const result = await db.transaction(async (tx) => {
    // Background read: allowed longer than a request, still bounded.
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${LIMIT_MS}`));
    return tx.execute(sql`
      SELECT vertical, score, enrichment_status AS status, count(*) AS n,
        count(email) AS email, count(phone) AS phone, count(website) AS website,
        count(*) FILTER (WHERE score IN ('hot','warm') AND email IS NOT NULL AND prospect_id IS NULL) AS promotable,
        count(coalesce(email, owner_email)) AS any_email,
        count(coalesce(phone, owner_phone)) AS any_phone,
        count(coalesce(email, owner_email, phone, owner_phone)) AS any_contact,
        count(coalesce(nullif(btrim(email), ''), nullif(btrim(owner_email), ''))) AS filled_email,
        count(coalesce(nullif(btrim(phone), ''), nullif(btrim(owner_phone), ''))) AS filled_phone,
        count(*) FILTER (WHERE coalesce(nullif(btrim(email), ''), nullif(btrim(owner_email), '')) IS NOT NULL
          AND coalesce(nullif(btrim(phone), ''), nullif(btrim(owner_phone), '')) IS NOT NULL) AS filled_both,
        count(nullif(btrim(owner_name), '')) AS owner_name
      FROM sunbiz_entities
      GROUP BY vertical, score, enrichment_status
    `);
  });
  return summarizeSunbizCorpus((result as unknown as { rows: CorpusRow[] }).rows);
}

export function summarizeSunbizCorpus(rows: CorpusRow[]): SunbizCorpusStats {
  const count = (value: string): number => {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("aggregate_count_out_of_range");
    return n;
  };
  const sum = (key: keyof CorpusRow, keep: (row: CorpusRow) => boolean = () => true) =>
    rows.reduce((total, row) => (keep(row) ? total + count(row[key] as string) : total), 0);
  const groups = new Map<string | null, { count: number; hot: number }>();
  for (const row of rows) {
    const group = groups.get(row.vertical) ?? { count: 0, hot: 0 };
    group.count += count(row.n);
    if (row.score === "hot") group.hot += count(row.n);
    groups.set(row.vertical, group);
  }
  const verticalCounts = Array.from(groups, ([vertical, group]) => ({ vertical, ...group })).sort((a, b) => b.count - a.count);
  const verticals: Record<string, number> = {};
  for (const { vertical, count: n } of verticalCounts) verticals[vertical ?? "Unclassified"] = (verticals[vertical ?? "Unclassified"] ?? 0) + n;
  return {
    total: sum("n"),
    enriched: sum("n", (r) => r.status === "enriched"),
    pending: sum("n", (r) => r.status === "pending"),
    processing: sum("n", (r) => r.status === "processing"),
    failed: sum("n", (r) => r.status === "failed"),
    withEmail: sum("email"),
    withPhone: sum("phone"),
    hot: sum("n", (r) => r.score === "hot"),
    warm: sum("n", (r) => r.score === "warm"),
    cold: sum("n", (r) => r.score === "cold"),
    unqualified: sum("n", (r) => r.score === "unqualified"),
    classified: sum("n", (r) => r.vertical !== null && r.vertical !== "Other"),
    pendingPromotion: sum("promotable"),
    verticals,
    verticalCounts,
    groups: rows.map((row) => ({ vertical: row.vertical, score: row.score, status: row.status, count: count(row.n) })),
    reachable: { withEmail: sum("any_email"), withPhone: sum("any_phone"), withWebsite: sum("website"), withContactInfo: sum("any_contact") },
    inventory: { email: sum("filled_email"), phone: sum("filled_phone"), contactable: sum("filled_both"), ownerName: sum("owner_name") },
  };
}

/** Shared by Campaigns, Lead Gen Cleaner and Lead Ops, so opening all three reads the registry once. */
export const sunbizCorpusSection = liveSection<SunbizCorpusStats>({
  key: "sunbiz-corpus",
  freshMs: 60_000,
  timeoutMs: LIMIT_MS,
  heavy: true,
  load: async () => {
    const { storage } = (await import("../storage")) as { storage: typeof Storage };
    return storage.getSunbizAggregateStats();
  },
});
