/** One group of counts is read and timed on its own. */
export interface OutreachSection { status: "current" | "refreshing" | "stale" | "preparing" | "unavailable"; asOf: string | null }
export type OutreachSectionKey = "registry" | "contacts" | "prospects" | "deals" | "campaigns" | "messages" | "activity";

/** A null group was not read yet or could not be read (see `sections`). It is never a zero. */
export interface OutreachStatus {
  sections: Record<OutreachSectionKey, OutreachSection>;
  entities: {
    total: number; enriched: number; pending: number; withEmail: number; withPhone: number;
    hot: number; warm: number; cold: number; unqualified: number; classified: number; pendingPromotion: number;
  } | null;
  prospects: {
    total: number;
    withEmail: number;
    converted: number;
    qualified: number;
    hot: number;
    warm: number;
    cold: number;
    unclassified: number;
  } | null;
  contacts: {
    total: number;
    fromSunbiz: number;
    newLeads: number;
    syncedToGhl: number;
    hot: number;
    warm: number;
    cold: number;
    unqualified: number;
    unclassified: number;
    withContactInfo: number;
  } | null;
  /** Population behind contacts.* (stated by the server). */
  contactsScope?: { key: string; label: string };
  deals: { total: number; openSalesProduction?: number; fromSunbiz: number; newLead: number; contacted: number; qualified: number; won: number } | null;
  activeCampaigns: number | null;
  verticalBreakdown: Record<string, number> | null;
  sourceBreakdown: Array<{ source: string; contactCount: number; dealCount: number }> | null;
  ghlSync: { configured: boolean; totalContacts: number | null; syncedToGhl: number | null; unsyncedToGhl: number | null; lastSyncTo: any; lastSyncFrom: any } | null;
  importProgress: { status: string; totalProcessed?: number; totalImported?: number; totalDuplicates?: number; totalSkipped?: number; error?: string } | null;
  cordataProgress: { status: string; totalProcessed?: number; totalUpdated?: number; totalNew?: number; totalSkipped?: number; error?: string } | null;
  enrichmentProgress: {
    status: string;
    total?: number;
    processed?: number;
    classified?: number;
    emailsFound?: number;
    phonesFound?: number;
    errors?: number;
    startedAt?: string;
    lastUpdate?: string;
    completedAt?: string;
    interruptedAt?: string;
    interruptionReason?: string;
    failedAt?: string;
    error?: string;
  } | null;
  openAiConfigured?: boolean;
  lastOutreachRun: any;
  workerRunning: boolean;
  workerStatus: any;
  /** True when the event breakdown query failed; the empty list then means unknown, not zero. */
  commEventsUnavailable?: boolean;
  /** Oldest read among the groups shown. */
  asOf: string | null;
  commEventSourceBreakdown?: Array<{ source: string; emailCount: number; smsCount: number; callCount: number; total: number }>;
  serper?: {
    configured: boolean;
    usage: {
      totalCalls: number;
      successfulCalls: number;
      failedCalls: number;
      websitesFound: number;
      emailsFound: number;
      phonesFound: number;
      lastCallAt: string | null;
      resetAt: string;
      monthlyQuota: number;
      remainingCalls: number;
    };
  } | null;
}
