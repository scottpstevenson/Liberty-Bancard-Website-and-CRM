import { Link } from "wouter";
import { MerchantProgress } from "@/components/crm/MerchantProgress";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { formatAge } from "@shared/crm-format";
import type { MyMerchant } from "@shared/my-merchants";

const GROUPS: Array<[string, (merchant: MyMerchant) => boolean]> = [
  ["Getting set up", (merchant) => merchant.progress.outcome === "in_progress" || merchant.progress.outcome === "unknown"],
  ["Live", (merchant) => merchant.progress.outcome === "live"],
  ["Stopped", (merchant) => ["declined", "withdrawn", "closed"].includes(merchant.progress.outcome)],
];

/** A rep's own merchants after the sale: the step each is on and what is still missing. Nothing here can be changed. */
export function MyMerchantsList({ contactHref }: { contactHref: (contactId: number) => string }) {
  const { data, isLoading, isError, isFetching, refetch } = useCrmQuery<{ merchants: MyMerchant[] }>({ queryKey: ["/api/my-merchants"], staleTime: 60_000 });

  if (isLoading) return <div className="space-y-3" role="status" aria-label="Loading your merchants">{[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>;
  if (isError || !data) return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm" role="alert">
      <span>Your merchants could not be loaded.</span>
      <Button type="button" variant="outline" className="min-h-11" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? "Trying…" : "Try again"}</Button>
    </div>
  );
  if (!data.merchants.length) return <p className="py-12 text-center text-sm text-muted-foreground" role="status">You have no signed merchants yet. A merchant shows here when you close the sale.</p>;

  return (
    <div className="space-y-6">
      {GROUPS.map(([title, belongs]) => {
        const rows = data.merchants.filter(belongs);
        return rows.length > 0 && (
          <section key={title} aria-label={title}>
            <h2 className="mb-2 text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">{rows.length}</span></h2>
            <ul className="divide-y rounded-lg border bg-card">
              {rows.map((merchant) => (
                <li key={merchant.dealId} className="grid gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] md:items-center md:gap-6" data-testid={`my-merchant-${merchant.dealId}`}>
                  <div className="min-w-0">
                    {merchant.contactId
                      ? <Link href={contactHref(merchant.contactId)} className="inline-flex min-h-11 items-center break-words text-sm font-medium underline-offset-2 hover:underline md:min-h-0">{merchant.merchantName}</Link>
                      : <span className="break-words text-sm font-medium">{merchant.merchantName}</span>}
                    {merchant.stageEnteredAt && title === "Getting set up" && <p className="text-xs text-muted-foreground">{merchant.stage} for {formatAge(merchant.stageEnteredAt).toLowerCase()}</p>}
                  </div>
                  <MerchantProgress progress={merchant.progress} compact />
                  {title === "Getting set up" && <p className="text-sm text-muted-foreground">
                    {merchant.missing === null ? "The document checklist has not been started." : merchant.missing.length ? <><span className="font-medium text-foreground">Missing:</span> {merchant.missing.join(", ")}</> : "All documents are in."}
                  </p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
