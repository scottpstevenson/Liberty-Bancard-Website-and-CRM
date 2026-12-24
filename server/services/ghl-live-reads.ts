import { pool } from "../db";
import { checkGhlHealth } from "./ghl";
import { freshGhlPipelinesReadOnly } from "./ghl-specialized-commands";
import { liveSection } from "./live-section";

/** Provider pipelines change rarely; the last good list is shown while a new one is fetched. Saving a stage map still checks the provider live. */
export const ghlPipelinesSection = liveSection<Awaited<ReturnType<typeof freshGhlPipelinesReadOnly>>>({
  key: "ghl-pipelines",
  freshMs: 10 * 60_000,
  timeoutMs: 20_000,
  retryMs: 60_000,
  load: freshGhlPipelinesReadOnly,
});

/** Two index lookups; the former single query read every GoHighLevel audit row ever written. */
async function readGhlSyncAudit(): Promise<{ failureCount: number; lastSync: string | null }> {
  const [failures, success] = await Promise.all([
    pool.query<{ n: string }>(`SELECT count(*) AS n FROM audit_logs WHERE action = 'ghl_sync_failed' AND entity_type = 'ghl_sync' AND created_at >= now() - interval '24 hours'`),
    pool.query<{ created_at: Date }>(`SELECT created_at FROM audit_logs WHERE action = 'ghl_sync_success' AND entity_type = 'ghl_sync' AND created_at IS NOT NULL ORDER BY created_at DESC LIMIT 1`),
  ]);
  return { failureCount: Number(failures.rows[0].n), lastSync: success.rows[0]?.created_at.toISOString() ?? null };
}

/** The provider probe can retry for up to a minute, so nobody waits on it: the last answer is served with its time. */
export const ghlHealthSection = liveSection({
  key: "ghl-health",
  freshMs: 30_000,
  timeoutMs: 65_000,
  load: async () => {
    const [probe, audit] = await Promise.all([checkGhlHealth(), readGhlSyncAudit()]);
    const status = probe.connected ? "ok" : probe.error?.toLowerCase().includes("not configured") ? "unconfigured" : probe.error?.includes("timed out") ? "slow" : "expired";
    return { ...probe, status, ...audit, checkedAt: new Date().toISOString() };
  },
});
