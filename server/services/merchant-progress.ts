import { inArray, sql } from "drizzle-orm";
import { deals, merchantApplications, merchantProfiles } from "@shared/schema";
import { merchantProgress, type MerchantProgress } from "@shared/merchant-progress";
import { db } from "../db";

/**
 * The merchant step of each deal, from the same records everywhere. Callers check access to the deals first.
 * A deal with more than one application is read from its newest one.
 */
export async function merchantProgressByDeal(dealIds: number[], reader: Pick<typeof db, "select" | "selectDistinctOn"> = db): Promise<Map<number, MerchantProgress>> {
  const ids = [...new Set(dealIds)];
  if (!ids.length) return new Map();
  const dealRows = await reader.select({ id: deals.id, stage: deals.stage, boardingStatus: deals.boardingStatus, mid: deals.mid }).from(deals).where(inArray(deals.id, ids));
  const applicationRows = await reader.selectDistinctOn([merchantApplications.dealId], { dealId: merchantApplications.dealId, status: merchantApplications.status })
    .from(merchantApplications).where(inArray(merchantApplications.dealId, ids)).orderBy(merchantApplications.dealId, sql`${merchantApplications.id} DESC`);
  const profileRows = await reader.select({ dealId: merchantProfiles.dealId, status: merchantProfiles.accountStatus, mid: merchantProfiles.merchantMid }).from(merchantProfiles).where(inArray(merchantProfiles.dealId, ids));
  const application = new Map(applicationRows.map(row => [row.dealId, row.status]));
  const accounts = new Map<number, string | null>();
  const withMid = new Set<number | null>();
  for (const row of profileRows) {
    if (row.dealId != null && accounts.get(row.dealId) !== "active") accounts.set(row.dealId, row.status);
    if (row.mid?.trim()) withMid.add(row.dealId);
  }
  return new Map(dealRows.map(deal => [deal.id, merchantProgress({
    dealStage: deal.stage, boardingStatus: deal.boardingStatus, hasMerchantId: Boolean(deal.mid?.trim()) || withMid.has(deal.id),
    applicationStatus: application.get(deal.id), accountStatus: accounts.get(deal.id),
  })]));
}
