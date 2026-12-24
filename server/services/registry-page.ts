import { sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { sunbizCorpusSection, type SunbizCorpusStats } from "./sunbiz-corpus";

export interface RegistryFilters {
  search?: string;
  /** Which text columns the search covers. */
  searchIn?: "owner" | "location";
  vertical?: string;
  score?: string;
  status?: string;
  contactable?: boolean;
  noContact?: boolean;
  quizLead?: boolean;
  listId?: number;
}
export interface RegistryPageRequest {
  filters: RegistryFilters;
  /** "priority": hot, warm, cold, then the rest. "newest": last added first. */
  order: "priority" | "newest";
  columns: SQL;
  limit: number;
  offset: number;
}
export interface RegistryPage {
  rows: Array<Record<string, unknown>>;
  /** null: the total is still being counted. */
  total: number | null;
  /** When the total was counted. */
  totalAsOf: string | null;
}

const PAGE_LIMIT_MS = 7_000;
// Must match sunbiz_entities_priority_order_idx exactly, or the default page sorts the whole registry.
export const REGISTRY_PRIORITY = sql.raw("(CASE score WHEN 'hot' THEN 1 WHEN 'warm' THEN 2 WHEN 'cold' THEN 3 ELSE 4 END)");
const ORDER = {
  priority: sql`${REGISTRY_PRIORITY}, enriched_at DESC NULLS LAST, created_at DESC, id DESC`,
  newest: sql`created_at DESC, id DESC`,
};

const likeTerm = (value: string) => `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function conditions(f: RegistryFilters): SQL[] {
  const out: SQL[] = [];
  if (f.listId) out.push(sql`list_id = ${f.listId}`);
  if (f.status) out.push(sql`enrichment_status = ${f.status}`);
  if (f.score) out.push(sql`score = ${f.score}`);
  if (f.vertical) out.push(sql`vertical ILIKE ${likeTerm(f.vertical)}`);
  if (f.contactable) out.push(sql`coalesce(email, owner_email, phone, owner_phone) IS NOT NULL`);
  if (f.noContact) out.push(sql`coalesce(email, owner_email, phone, owner_phone) IS NULL`);
  if (f.quizLead) out.push(sql`tags && ARRAY['quiz_lead_linked','lead_free_analysis','src_quiz']::text[]`);
  if (f.search) {
    const term = likeTerm(f.search);
    out.push(f.searchIn === "location"
      ? sql`(entity_name ILIKE ${term} OR owner_name ILIKE ${term} OR email ILIKE ${term} OR principal_city ILIKE ${term} OR filing_number ILIKE ${term})`
      : sql`(entity_name ILIKE ${term} OR owner_name ILIKE ${term} OR owner_email ILIKE ${term} OR email ILIKE ${term})`);
  }
  return out;
}

/** Totals for the classification filters are already in the shared whole-registry read. */
export function totalFromCorpus(f: RegistryFilters, corpus: SunbizCorpusStats): number | null {
  if (f.search || f.contactable || f.noContact || f.quizLead || f.listId) return null;
  const vertical = f.vertical?.toLowerCase();
  return corpus.groups.reduce((total, group) =>
    (!f.status || group.status === f.status) && (!f.score || group.score === f.score)
      && (!vertical || (group.vertical ?? "").toLowerCase().includes(vertical)) ? total + group.count : total, 0);
}

export async function readRegistryPage(request: RegistryPageRequest): Promise<RegistryPage> {
  const { filters, limit, offset } = request;
  const where = conditions(filters);
  const filter = where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``;
  const order = ORDER[request.order];
  type Run = <T>(query: SQL) => Promise<T[]>;
  const bounded = <T>(work: (run: Run) => Promise<T>) => db.transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${PAGE_LIMIT_MS}`));
    return work(async <R,>(query: SQL) => (await tx.execute(query) as unknown as { rows: R[] }).rows);
  });
  const needsScan = !!(filters.search || filters.contactable || filters.noContact || filters.quizLead || filters.listId);
  if (!needsScan) {
    const [rows, corpus] = await Promise.all([
      bounded((run) => run<Record<string, unknown>>(sql`SELECT ${request.columns} FROM sunbiz_entities ${filter} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`)),
      sunbizCorpusSection.read(2_500),
    ]);
    return { rows, total: corpus.value && totalFromCorpus(filters, corpus.value), totalAsOf: corpus.asOf };
  }
  // Text search has no index: read the registry once for both the count and the page, carrying only the sort columns.
  return bounded(async (run) => {
    const [hits] = await run<{ total: string; ids: number[] | null }>(sql`
      WITH hits AS MATERIALIZED (SELECT id, score, enriched_at, created_at FROM sunbiz_entities ${filter})
      SELECT (SELECT count(*) FROM hits) AS total,
        ARRAY(SELECT id FROM hits ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}) AS ids`);
    const ids = hits.ids ?? [];
    const rows = ids.length
      ? await run<Record<string, unknown>>(sql`SELECT ${request.columns} FROM sunbiz_entities WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) ORDER BY ${order}`)
      : [];
    return { rows, total: Number(hits.total), totalAsOf: new Date().toISOString() };
  });
}
