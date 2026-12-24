import { sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { contactTotalsSection } from "./contact-totals";
import { liveSection, oldestAsOf, type SectionRead } from "./live-section";
import { sunbizCorpusSection } from "./sunbiz-corpus";
import { isWorkerRunning } from "./daily-outreach";
import { getGhlLinkStatus } from "./ghl-sync";
import { getSerperUsage, isSerperConfigured } from "./serper";

/** Below the browser's 8 second limit for this read, so a first-ever read still answers. */
export const OUTREACH_FIRST_READ_WAIT_MS = 3_500;
const FRESH_MS = 60_000;
const HEAVY_LIMIT_MS = 60_000;

const boundedRead = <T>(query: ReturnType<typeof sql>, limitMs = HEAVY_LIMIT_MS): Promise<T[]> =>
  db.transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${limitMs}`));
    return (await tx.execute(query) as unknown as { rows: T[] }).rows;
  });

const prospectsSection = liveSection({
  key: "outreach-prospects", freshMs: FRESH_MS, timeoutMs: HEAVY_LIMIT_MS, heavy: true,
  load: () => storage.getProspectAggregateStats(),
});
const dealsSection = liveSection({
  key: "outreach-deals", freshMs: FRESH_MS, timeoutMs: 20_000,
  load: () => storage.getDealAggregateStats(),
});
const campaignsSection = liveSection({
  key: "outreach-campaigns", freshMs: FRESH_MS, timeoutMs: 20_000,
  load: async () => (await boundedRead<{ total: number }>(sql`SELECT count(*)::int AS total FROM campaigns WHERE status = 'active'`, 20_000))[0].total,
});
const messagesSection = liveSection({
  key: "outreach-messages", freshMs: FRESH_MS, timeoutMs: HEAVY_LIMIT_MS, heavy: true,
  load: async () => {
    const rows = await boundedRead<{ source: string; channel: string; n: string }>(sql`
      SELECT COALESCE(sent_by, 'automation') AS source, channel, count(*) AS n
      FROM communication_events
      WHERE direction = 'outbound' AND created_at >= now() - interval '90 days'
      GROUP BY 1, 2`);
    const bySource = new Map<string, { emailCount: number; smsCount: number; callCount: number; total: number }>();
    for (const row of rows) {
      const n = Number(row.n);
      const totals = bySource.get(row.source) ?? { emailCount: 0, smsCount: 0, callCount: 0, total: 0 };
      if (row.channel === "email") totals.emailCount += n;
      else if (row.channel === "sms") totals.smsCount += n;
      else if (row.channel === "call") totals.callCount += n;
      totals.total += n;
      bySource.set(row.source, totals);
    }
    return Array.from(bySource, ([source, totals]) => ({ source, ...totals })).sort((a, b) => b.total - a.total);
  },
});
const activitySection = liveSection({
  key: "outreach-activity", freshMs: 15_000, timeoutMs: 20_000,
  load: async () => {
    const [importProgress, cordataProgress, enrichmentProgress, lastOutreachRun, workerStatus, ghlLink, serperUsage] = await Promise.all([
      storage.getSystemSetting("corevt_import_progress"),
      storage.getSystemSetting("cordata_import_progress"),
      storage.getSystemSetting("enrichment_progress"),
      storage.getSystemSetting("daily_outreach_last_run"),
      storage.getSystemSetting("outreach_worker_status"),
      getGhlLinkStatus(),
      getSerperUsage(),
    ]);
    return { importProgress, cordataProgress, enrichmentProgress, lastOutreachRun, workerStatus, ghlLink, serperUsage };
  },
});

/** Each group is read and timed on its own; one slow or failed group leaves the others intact. */
export async function readOutreachStatus(waitMs = OUTREACH_FIRST_READ_WAIT_MS) {
  const [registry, contacts, prospects, deals, campaigns, messages, activity] = await Promise.all([
    sunbizCorpusSection.read(waitMs), contactTotalsSection.read(waitMs), prospectsSection.read(waitMs), dealsSection.read(waitMs),
    campaignsSection.read(waitMs), messagesSection.read(waitMs), activitySection.read(waitMs),
  ]);
  const state = ({ status, asOf }: SectionRead<unknown>) => ({ status, asOf });
  const totals = contacts.value?.active ?? null;
  const ghl = activity.value?.ghlLink ?? null;
  const registryTotals = registry.value;
  return {
    // null means not read yet or unavailable (see sections), never zero.
    entities: registryTotals && {
      total: registryTotals.total, enriched: registryTotals.enriched, pending: registryTotals.pending,
      withEmail: registryTotals.withEmail, withPhone: registryTotals.withPhone,
      hot: registryTotals.hot, warm: registryTotals.warm, cold: registryTotals.cold, unqualified: registryTotals.unqualified,
      classified: registryTotals.classified, pendingPromotion: registryTotals.pendingPromotion,
    },
    prospects: prospects.value,
    contacts: totals,
    // States the exact population behind contacts.* so no client has to guess: archived rows are excluded; record class and owner are not filtered.
    contactsScope: { key: "all_unarchived_contacts_all_record_classes_all_owners", label: "All unarchived contacts (all record classes, all owners)" },
    deals: deals.value,
    activeCampaigns: campaigns.value,
    verticalBreakdown: registryTotals?.verticals ?? null,
    sourceBreakdown: contacts.value?.sources ?? null,
    commEventSourceBreakdown: messages.value ?? [],
    commEventsUnavailable: messages.value === null,
    ghlSync: ghl && {
      ...ghl,
      totalContacts: totals?.total ?? null,
      syncedToGhl: totals?.syncedToGhl ?? null,
      unsyncedToGhl: totals ? totals.total - totals.syncedToGhl : null,
    },
    importProgress: activity.value && (activity.value.importProgress ?? { status: "idle" }),
    cordataProgress: activity.value && (activity.value.cordataProgress ?? { status: "idle" }),
    enrichmentProgress: activity.value && (activity.value.enrichmentProgress ?? { status: "idle" }),
    lastOutreachRun: activity.value?.lastOutreachRun ?? null,
    workerRunning: isWorkerRunning(),
    workerStatus: activity.value?.workerStatus ?? null,
    openAiConfigured: !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    serper: activity.value && { configured: isSerperConfigured(), usage: activity.value.serperUsage },
    /** Oldest read among the groups shown. */
    asOf: oldestAsOf([registry, contacts, prospects, deals, campaigns, messages, activity]),
    sections: {
      registry: state(registry), contacts: state(contacts), prospects: state(prospects), deals: state(deals),
      campaigns: state(campaigns), messages: state(messages), activity: state(activity),
    },
  };
}
export type OutreachStatusRead = Awaited<ReturnType<typeof readOutreachStatus>>;
