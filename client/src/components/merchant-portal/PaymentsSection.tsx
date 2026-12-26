import { formatMoney } from "@shared/crm-format";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreditCard, ExternalLink } from "lucide-react";
import { MERCHANT_PAYMENTS_PATH } from "@shared/merchant-access";
import { openChargebacks, useMerchantChargebacks } from "@/components/portal/MerchantChargebacks";
import { formatDate } from "./portal-format";

type FinancialOverview = {
  hasData: boolean;
  latestActivityDate: string | null;
  overview: { vol30: number; tx30: number | null };
};


/** The last 30 days, on Home and on Payments. */
export function ProcessingActivity() {
  const disputes = useMerchantChargebacks();
  const summary = useQuery<FinancialOverview | null>({
    queryKey: ["/api/merchant/financial-overview"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/merchant/financial-overview", { credentials: "include", signal });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to load processing activity");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const data = summary.data;
  return (
    <section aria-labelledby="merchant-processing-summary" className="space-y-3">
      <div>
        <h2 id="merchant-processing-summary" className="font-semibold">Processing activity</h2>
        <p className="text-sm text-muted-foreground">The last 30 days, as recorded by Liberty Bancard.</p>
      </div>
      {summary.isPending ? (
        <Skeleton className="h-24 w-full" data-testid="financial-loading" />
      ) : summary.isError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border p-4">
          <p role="status" className="text-sm text-muted-foreground">Processing activity could not be loaded.</p>
          <Button variant="outline" className="min-h-11" onClick={() => void summary.refetch()}>Try again</Button>
        </div>
      ) : data?.hasData ? (
        <MerchantStatLine label="Last 30 days" items={[
            { label: "processed", value: formatMoney(data.overview.vol30, { cents: true }) },
            { label: "transactions", value: data.overview.tx30?.toLocaleString("en-US") ?? "Not recorded" },
            { label: "open chargebacks", value: disputes.data ? openChargebacks(disputes.data).length.toLocaleString("en-US") : disputes.isError ? "Not loaded" : "…" },
          ]} />
      ) : (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">
          {data ? "No processing activity is recorded for this period." : "No merchant account is linked to this login yet."}
        </p>
      )}
      {data?.latestActivityDate && (
        <p className="text-xs text-muted-foreground">
          Most recent activity recorded on <time dateTime={data.latestActivityDate}>{formatDate(`${data.latestActivityDate}T12:00:00Z`)}</time>.
        </p>
      )}
    </section>
  );
}

export function FinancialTab() {
  return (
    <div className="space-y-6" data-testid="financial-tab">
      <Card className="border-primary/20">
        <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="flex max-w-xl items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
              <CreditCard className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-semibold">Payarc payments dashboard</h2>
              <p className="text-sm text-muted-foreground">
                If your business processes with Payarc, use your payments dashboard login to view
                transactions, deposits, fees and statements or manage refunds and disputes.
              </p>
            </div>
          </div>
          <Button asChild>
            <a href={MERCHANT_PAYMENTS_PATH} data-testid="merchant-open-payments">
              Open payments dashboard <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <ProcessingActivity />
    </div>
  );
}
