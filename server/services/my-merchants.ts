import { sql } from "drizzle-orm";
import { db } from "../db";
import { ONBOARDING_CHECKLIST_ITEM_KEYS, type OnboardingChecklistItemKey } from "@shared/schema";
import { merchantProgress } from "@shared/merchant-progress";
import type { MyMerchant } from "@shared/my-merchants";
import { ownerEmailSql } from "./owner-email";

/** Everyday names for what a merchant still owes. The files themselves are never named, linked or counted here. */
const MISSING_LABEL: Record<OnboardingChecklistItemKey, string> = {
  voided_check: "Voided check", government_id: "Photo ID", signed_agreement: "Signed agreement", bank_letter: "Bank letter", business_license: "Business license",
};

/**
 * The day each deal moved into the stage it is in now, from the movement log every deal change writes.
 * A deal that was already there when the log began has no known day, so it is left out instead of guessed.
 */
export async function stageEnteredDays(dealIds: number[]): Promise<Map<number, Date>> {
  if (!dealIds.length) return new Map();
  const found = await db.execute(sql`
    SELECT deal_id, max(recorded_at) AS entered FROM crm_deal_movements
    WHERE deal_id IN (${sql.join(dealIds.map((id) => sql`${id}`), sql`, `)})
      AND (event_kind = 'created' OR (event_kind = 'changed' AND before_state->>'stage' IS DISTINCT FROM after_state->>'stage'))
    GROUP BY deal_id`);
  return new Map(found.rows.map((row: any) => [Number(row.deal_id), new Date(row.entered)]));
}

/**
 * The signed merchants one person owns, with the step each is on and what is still missing. Read-only.
 * Managers and administrators get their own merchants here too, not everyone's. The columns are listed by hand so
 * bank details, identity documents and merchant IDs cannot reach a phone by being added to a table later.
 */
export async function readMyMerchants(email: string | null | undefined): Promise<MyMerchant[]> {
  const found = await db.execute(sql`
    SELECT d.id, d.stage, d.boarding_status, (nullif(btrim(d.mid), '') IS NOT NULL) AS has_mid,
      CASE WHEN ${ownerEmailSql(sql`c.owner`, email)} THEN c.id END AS contact_id,
      coalesce(nullif(btrim(c.company_name), ''), nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), 'Name not recorded') AS merchant_name,
      app.status AS application_status, profile.account_status,
      (SELECT jsonb_object_agg(i.item_key, i.status) FROM onboarding_checklist_items i WHERE i.deal_id = d.id) AS checklist
    FROM deals d
    LEFT JOIN contacts c ON c.id = d.contact_id
    LEFT JOIN LATERAL (SELECT a.status FROM merchant_applications a WHERE a.deal_id = d.id OR a.deal_id = d.sales_deal_id
      ORDER BY a.updated_at DESC NULLS LAST, a.id DESC LIMIT 1) app ON true
    LEFT JOIN LATERAL (SELECT p.account_status FROM merchant_profiles p WHERE p.deal_id = d.id OR p.deal_id = d.sales_deal_id
      ORDER BY p.id DESC LIMIT 1) profile ON true
    WHERE ${ownerEmailSql(sql`d.owner`, email)} AND d.archived_at IS NULL AND d.record_class = 'production'
      AND (d.pipeline = 'onboarding' OR (d.pipeline = 'sales' AND d.stage = 'Closed Won'
        AND NOT EXISTS (SELECT 1 FROM deals child WHERE child.sales_deal_id = d.id AND child.archived_at IS NULL)))
    ORDER BY d.id DESC`);
  const rows = found.rows as any[];
  const entered = await stageEnteredDays(rows.map((row) => Number(row.id)));
  return rows.map((row) => {
    const progress = merchantProgress({
      // A won sale with no onboarding deal yet is waiting at the first step, Application.
      dealStage: row.stage === "Closed Won" ? "Application Submitted" : row.stage, applicationStatus: row.application_status, boardingStatus: row.boarding_status, hasMerchantId: row.has_mid, accountStatus: row.account_status });
    const checklist = row.checklist as Record<string, string> | null;
    const owes = progress.outcome === "in_progress" || progress.outcome === "unknown";
    return {
      dealId: Number(row.id), contactId: row.contact_id == null ? null : Number(row.contact_id), merchantName: row.merchant_name, stage: row.stage ?? null, progress,
      stageEnteredAt: entered.get(Number(row.id))?.toISOString() ?? null,
      missing: !owes ? [] : !checklist ? null : ONBOARDING_CHECKLIST_ITEM_KEYS.filter((key) => !["received", "approved"].includes(checklist[key])).map((key) => MISSING_LABEL[key]),
    };
  });
}
