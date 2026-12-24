import { sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { liveSection } from "./live-section";

/** Whole-book contact totals, read once for Campaigns and every GoHighLevel panel. */
export interface ContactTotals {
  /** Unarchived contacts of every record class and owner. */
  active: {
    total: number; fromSunbiz: number; newLeads: number; syncedToGhl: number;
    hot: number; warm: number; cold: number; unqualified: number; unclassified: number; withContactInfo: number;
  };
  sources: Array<{ source: string; contactCount: number; dealCount: number }>;
  /** Archived contacts included, as the GoHighLevel link repair counts them. */
  allContacts: number;
  withoutGhlId: number;
  /** Has an email address but no GoHighLevel record. */
  emailWithoutGhlId: number;
}

const LIMIT_MS = 60_000;
const SOURCE_LIMIT = 30;
const sourceOf = (c: SQL) => sql`COALESCE(NULLIF(TRIM(${c}.lead_source), ''), NULLIF(TRIM(${c}.referral_source), ''), 'unknown')`;

/** One pass over contacts, grouped by source, instead of a separate full scan for each panel. */
export async function readContactTotals(): Promise<ContactTotals> {
  const [groups, dealRows] = await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${LIMIT_MS}`));
    const c = sql.raw("c");
    const contacts = await tx.execute(sql`
      SELECT ${sourceOf(c)} AS source, c.archived_at IS NOT NULL AS archived, count(*) AS n,
        count(*) FILTER (WHERE c.referral_source = 'sunbiz_enrichment' OR 'sunbiz' = ANY(c.tags)) AS from_sunbiz,
        count(*) FILTER (WHERE c.status = 'New') AS new_leads,
        count(c.ghl_contact_id) AS synced,
        count(*) FILTER (WHERE c.lead_score >= 70) AS hot,
        count(*) FILTER (WHERE c.lead_score >= 45 AND c.lead_score < 70) AS warm,
        count(*) FILTER (WHERE c.lead_score >= 20 AND c.lead_score < 45) AS cold,
        count(*) FILTER (WHERE c.lead_score >= 0 AND c.lead_score < 20) AS unqualified,
        count(*) FILTER (WHERE c.lead_score IS NULL) AS unclassified,
        count(*) FILTER (WHERE c.do_not_contact IS NOT TRUE AND (btrim(c.email) <> '' OR btrim(c.phone) <> '')) AS reachable,
        count(*) FILTER (WHERE c.ghl_contact_id IS NULL AND btrim(c.email) <> '') AS unlinked_email
      FROM contacts c GROUP BY 1, 2`);
    const deals = await tx.execute(sql`
      SELECT ${sourceOf(c)} AS source, count(*) AS n
      FROM deals d JOIN contacts c ON c.id = d.contact_id
      WHERE d.archived_at IS NULL AND c.archived_at IS NULL GROUP BY 1`);
    return [(contacts as any).rows, (deals as any).rows] as [Array<Record<string, any>>, Array<{ source: string; n: string }>];
  });
  const active = groups.filter((row) => !row.archived);
  const sum = (rows: typeof groups, key: string) => rows.reduce((total, row) => {
    const n = Number(row[key]);
    if (!Number.isSafeInteger(n)) throw new Error("aggregate_count_out_of_range");
    return total + n;
  }, 0);
  const deals = new Map(dealRows.map((row) => [row.source, Number(row.n)]));
  const allContacts = sum(groups, "n");
  return {
    active: {
      total: sum(active, "n"), fromSunbiz: sum(active, "from_sunbiz"), newLeads: sum(active, "new_leads"), syncedToGhl: sum(active, "synced"),
      hot: sum(active, "hot"), warm: sum(active, "warm"), cold: sum(active, "cold"), unqualified: sum(active, "unqualified"),
      unclassified: sum(active, "unclassified"), withContactInfo: sum(active, "reachable"),
    },
    sources: active
      .map((row) => ({ source: String(row.source), contactCount: Number(row.n), dealCount: deals.get(row.source) ?? 0 }))
      .sort((a, b) => b.contactCount - a.contactCount).slice(0, SOURCE_LIMIT),
    allContacts,
    withoutGhlId: allContacts - sum(groups, "synced"),
    emailWithoutGhlId: sum(groups, "unlinked_email"),
  };
}

export const contactTotalsSection = liveSection<ContactTotals>({
  key: "contact-totals",
  freshMs: 60_000,
  timeoutMs: LIMIT_MS,
  heavy: true,
  load: readContactTotals,
});
