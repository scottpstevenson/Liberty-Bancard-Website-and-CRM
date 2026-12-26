import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { countText, plainLabel } from "@/lib/plain-label";
import type { OutreachStatus } from "@/types/outreach-status";
import { formatAge, formatRate, plural } from "@shared/crm-format";
import { MobileHeader } from "./mobile-parts";

/** The last run is stored as a plain time or as { value: time }. */
function lastRunText(raw: unknown): string {
  const at = raw && typeof raw === "object" ? (raw as { value?: unknown }).value : raw;
  return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? `Outreach last ran ${formatAge(at).toLowerCase()} ago.` : "No outreach run is recorded.";
}

function Count({ label, value, note }: { label: string; value: number | null | undefined; note?: string }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{countText(value)}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section><h2 className="mb-2 text-sm font-semibold">{title}</h2>{children}</section>
);

export default function MobileOutreach() {
  const [, setLocation] = useLocation();
  const { data, isLoading, isError, isFetching, refetch } = useCrmQuery<OutreachStatus>({ queryKey: ["/api/outreach/status"], staleTime: 5 * 60_000 });
  const { user } = useAuth(), own = user?.role === "agent";
  // A rep sees their own numbers first, counted the same way as Home and Pipeline.
  const mine = useCrmQuery<{ contacts: { total: number }; pipeline: { totalActive: number } }>({ queryKey: ["/api/kpi/summary"], staleTime: 60_000, enabled: own });
  const sources = [...(data?.sourceBreakdown ?? [])].sort((a, b) => b.contactCount - a.contactCount);
  const sourceTotal = sources.reduce((sum, source) => sum + source.contactCount, 0);
  const industries = Object.entries(data?.verticalBreakdown ?? {}).sort((a, b) => b[1] - a[1]);
  const ghl = data?.ghlSync;

  return (
    <div>
      <MobileHeader title="Outreach" back="More" onBack={() => setLocation("/mobile/more")} action={
        <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Refresh" disabled={isFetching} onClick={() => void refetch()}>
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
        </Button>} />
      {isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading outreach counts">{[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>
      ) : !data ? (
        <p className="m-4 rounded-lg border p-4 text-sm" role="alert">Outreach counts could not be loaded. <button type="button" className="min-h-11 font-medium underline" onClick={() => void refetch()}>Try again</button></p>
      ) : (
        <div className="space-y-5 p-4">
          {isError && <p className="text-sm" role="alert">These counts could not be refreshed. They are from {formatAge(data.asOf).toLowerCase()} ago.</p>}
          {own && <Section title="Mine">
            <dl className="grid grid-cols-2 divide-x rounded-lg border bg-card" data-testid="outreach-mine">
              <Count label="My contacts" value={mine.data?.contacts?.total} />
              <Count label="My open sales deals" value={mine.data?.pipeline?.totalActive} />
            </dl>
          </Section>}
          {own && <h2 className="!mb-[-0.75rem] text-sm font-semibold">Whole company</h2>}
          <dl className="grid grid-cols-2 divide-x rounded-lg border bg-card [&>*:nth-child(n+3)]:border-t">
            <Count label="Contacts" value={data.contacts?.total} note={data.contacts ? `${countText(data.contacts.withContactInfo)} with a phone or email` : undefined} />
            <Count label="Open sales deals" value={data.deals?.openSalesProduction} note={data.deals ? `${countText(data.deals.won)} won` : undefined} />
            <Count label="Prospects" value={data.prospects?.total} note="Found, not contacts yet" />
            <Count label="Active campaigns" value={data.activeCampaigns} />
          </dl>
          <p className="text-xs text-muted-foreground">Contacts are all unarchived contacts, for every owner, including test records. {lastRunText(data.lastOutreachRun)} {data.workerRunning ? "Outreach is running now." : ""}</p>

          <Section title="GoHighLevel sync">
            <p className="text-sm" data-testid="text-ghl-sync">
              {!ghl ? "The sync status could not be read." : !ghl.configured ? "GoHighLevel is not connected."
                : ghl.lastSyncTo ? `Connected. Last synced ${formatAge(typeof ghl.lastSyncTo === "object" ? ghl.lastSyncTo.value ?? null : ghl.lastSyncTo).toLowerCase()} ago.` : "Connected. No sync is recorded yet."}
              {ghl?.configured && ghl.unsyncedToGhl ? ` ${plural(ghl.unsyncedToGhl, "contact")} not synced.` : ""}
            </p>
          </Section>

          {sources.length > 0 && (
            <Section title="Where contacts came from">
              <ul className="divide-y rounded-lg border bg-card">
                {sources.slice(0, 8).map((source) => (
                  <li key={source.source} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{source.source === "unknown" ? "Not recorded" : plainLabel(source.source)}</span>
                    <span className="tabular-nums">{countText(source.contactCount)}</span>
                    <span className="w-10 text-right tabular-nums text-muted-foreground">{formatRate(source.contactCount, sourceTotal)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {industries.length > 0 && (
            <Section title="Industries">
              <ul className="divide-y rounded-lg border bg-card">
                {industries.slice(0, 6).map(([name, count]) => (
                  <li key={name} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm"><span className="min-w-0 flex-1 truncate">{plainLabel(name)}</span><span className="tabular-nums">{countText(count)}</span></li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
