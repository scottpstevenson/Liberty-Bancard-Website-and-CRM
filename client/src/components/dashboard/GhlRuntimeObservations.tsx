import type { GhlInboundSyncStatus } from "@shared/ghl-inbound-sync";

type Runtime = GhlInboundSyncStatus["runtime"];
const MODE: Record<string, string> = { manual_request: "started by hand", webhook: "started by GHL", not_observed: "no run recorded" };
const OWNER: Record<string, string> = { lease_observed: "a run is in progress", lease_expired: "the last run stopped before finishing", not_observed: "no run in progress" };
const FRESH: Record<string, string> = { current: "recent", stale: "out of date", not_observed: "never" };
const plain = (words: Record<string, string>, value: string | undefined) => value ? words[value] ?? value.replace(/_/g, " ") : "unknown";
const time = (value: string | null | undefined, none: string) => value
  ? <time dateTime={value}>{new Date(value).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })} Eastern</time> : none;

/** Only stored incoming-run observations; never substitute these for fleet proof. */
export function GhlRuntimeObservations({ runtime }: { runtime?: Runtime }) {
  return <div className="space-y-1 rounded-md border p-3 text-sm" data-testid="ghl-inbound-runtime">
    <p>Incoming sync: {plain(MODE, runtime?.mode)}; {plain(OWNER, runtime?.owner)}.</p>
    <p>Progress: {runtime?.checkpoint ? `${runtime.checkpoint.phase.replace(/_/g, " ")}, ${runtime.checkpoint.pages} pages read, ${runtime.checkpoint.planned} changes planned, ${runtime.checkpoint.applied} applied` : "none recorded"}.</p>
    <p>Last update: {time(runtime?.lastUpdatedAt, runtime ? "never" : "unknown")}, {plain(FRESH, runtime?.freshness)}
      {runtime ? ` (counts as recent for ${runtime.freshnessThresholdMs / 60_000} minutes)` : ""}.</p>
    <p>Checked: {time(runtime?.asOf, "unknown")}.</p>
    <p className="text-muted-foreground">This shows saved run records only. It does not test the GHL connection, and it does not cover outgoing sync, enrichment, deadline checks or sending. Stage and workflow IDs here are settings, not confirmed matches in GHL.</p>
  </div>;
}
