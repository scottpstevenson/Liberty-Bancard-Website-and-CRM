/** Read-only: how many businesses each step would cover, and what the paid steps should cost. Returns counts only. */
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { buildIndustryRequest, costMicros, INDUSTRY_AI_BATCH, worstCaseMicros, type AiBusiness, type AiStep } from "./industry-ai";
import { decideIndustry } from "./industry-decision";
import { aiPriorityOf, aiViewOf, gatherIndustryEvidence, PAID_EXCLUSION_SQL } from "./industry-store";

const rows = (r: any): any[] => r?.rows ?? r ?? [];
/** Rough token counts: about four characters each; an answer is about 35 tokens per business. */
const CHARS_PER_TOKEN = 4, ANSWER_TOKENS = 35, WEBSITE_CHARS = 1600;

export interface IndustryEstimate {
  businesses: number; unreadable: number;
  free: { assigned: number; held: number; byIndustry: Record<string, number>; bySource: Record<string, number> };
  nameOnlySkipped: number; excludedFromPaid: number;
  aiHeldInfo: PaidStep & { byPriority: Record<string, number> }; aiWebsiteText: Omit<PaidStep, "businesses"> & { maximumBusinesses: number };
}
interface PaidStep { businesses: number; requests: number; expectedUsd: number; worstCaseUsd: number; expectedUsdPer1000: number }

export async function estimateIndustryWork(model = "gpt-6-luna", pageSize = 1000): Promise<IndustryEstimate> {
  const e: IndustryEstimate = { businesses: 0, unreadable: 0, free: { assigned: 0, held: 0, byIndustry: {}, bySource: {} }, nameOnlySkipped: 0, excludedFromPaid: 0,
    aiHeldInfo: { businesses: 0, requests: 0, expectedUsd: 0, worstCaseUsd: 0, expectedUsdPer1000: 0, byPriority: {} },
    aiWebsiteText: { maximumBusinesses: 0, requests: 0, expectedUsd: 0, worstCaseUsd: 0, expectedUsdPer1000: 0 } };
  const pending: Record<AiStep, AiBusiness[]> = { held: [], website: [] };
  const flush = (step: AiStep, all: boolean) => {
    const total = step === "held" ? e.aiHeldInfo : e.aiWebsiteText;
    while (pending[step].length >= (all ? 1 : INDUSTRY_AI_BATCH[step])) {
      const batch = pending[step].splice(0, INDUSTRY_AI_BATCH[step]); const body = buildIndustryRequest(model, step, batch);
      total.requests++; total.worstCaseUsd += worstCaseMicros(model, body) / 1e6;
      total.expectedUsd += costMicros(model, { promptTokens: Math.ceil(JSON.stringify(body).length / CHARS_PER_TOKEN), cachedTokens: 0, completionTokens: 10 + ANSWER_TOKENS * batch.length }) / 1e6;
    }
  };
  await db.transaction(async (transaction) => {
    const tx = transaction as unknown as typeof db;
    for (let cursor = 0; ;) {
      const page = rows(await tx.execute(sql`SELECT b.id,${sql.raw(PAID_EXCLUSION_SQL)} AS excluded FROM businesses b WHERE b.record_class='canonical' AND b.id>${cursor} ORDER BY b.id LIMIT ${pageSize}`));
      if (!page.length) break;
      const gathered = await gatherIndustryEvidence(page.map((r) => Number(r.id)), tx);
      e.businesses += page.length; e.unreadable += page.length - gathered.size; cursor = Number(page[page.length - 1].id);
      for (const row of page) {
        const b = gathered.get(Number(row.id)); if (!b) continue;
        const d = decideIndustry(b.evidence);
        if (d.status === "assigned") { e.free.assigned++; e.free.byIndustry[d.industry!] = (e.free.byIndustry[d.industry!] ?? 0) + 1; e.free.bySource[d.source!] = (e.free.bySource[d.source!] ?? 0) + 1; continue; }
        if (d.status === "held") { e.free.held++; continue; }
        const view = aiViewOf(b); const priority = aiPriorityOf(b, view);
        if (priority === null) { e.nameOnlySkipped++; continue; }
        if (row.excluded) { e.excludedFromPaid++; continue; }
        e.aiHeldInfo.businesses++; e.aiHeldInfo.byPriority[priority] = (e.aiHeldInfo.byPriority[priority] ?? 0) + 1; pending.held.push(view);
        if (b.domain) { e.aiWebsiteText.maximumBusinesses++; pending.website.push({ ...view, website: "x".repeat(WEBSITE_CHARS) }); }
      }
      flush("held", false); flush("website", false);
    }
  }, { accessMode: "read only", isolationLevel: "repeatable read" });
  flush("held", true); flush("website", true);
  const per1000 = (usd: number, n: number) => n ? Math.round((usd / n) * 1000 * 10000) / 10000 : 0;
  e.aiHeldInfo.expectedUsdPer1000 = per1000(e.aiHeldInfo.expectedUsd, e.aiHeldInfo.businesses);
  e.aiWebsiteText.expectedUsdPer1000 = per1000(e.aiWebsiteText.expectedUsd, e.aiWebsiteText.maximumBusinesses);
  return e;
}
