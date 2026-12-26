import { formatMoney } from "@shared/crm-format";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle2 } from "lucide-react";
import { formatDay, todayInMiami } from "./portal-format";

// ─── Chargebacks Tab ────────────────────────────────────────────────────────
type ChargebackRow = {
  id: number;
  transactionDate: string;
  amount: number;
  cardBrand: string;
  reasonCode: string;
  reasonDescription: string | null;
  status: string;
  responseDeadline: string | null;
  respondedAt: string | null;
  outcome: string | null;
  createdAt: string;
};

function getChargebackStatusBadge(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "Won": return "default";
    case "Lost": return "destructive";
    case "Responded": return "secondary";
    case "Under Review": return "outline";
    default: return "secondary";
  }
}

export function ChargebacksTab() {
  const { data: chargebacks, isLoading, isError, refetch } = useQuery<ChargebackRow[]>({
    queryKey: ["/api/merchant-portal/chargebacks"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/chargebacks", { credentials: "include" });
      if (!res.ok) throw new Error("Chargebacks unavailable");
      return res.json();
    },
  });

  return (
    <div className="space-y-4" data-testid="chargebacks-tab">
      <div>
        <h2 className="text-lg font-semibold" data-testid="text-chargebacks-title">Chargebacks</h2>
        <p className="text-sm text-muted-foreground">To respond to a case, contact your representative.</p>
      </div>

      {isLoading ? (
        <Card><CardContent className="p-6"><Skeleton className="h-40 w-full" /></CardContent></Card>
      ) : isError || !chargebacks ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">Chargebacks could not be loaded. <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Try again</Button></div>
      ) : chargebacks.length === 0 ? (
        <Card data-testid="card-chargebacks-empty">
          <CardContent className="flex flex-col items-center justify-center py-12 gap-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500" />
            <p className="text-base font-semibold" data-testid="text-chargebacks-empty">No chargebacks recorded</p>
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="card-chargebacks-list">
          <CardContent className="p-0"><ul className="divide-y">
            {chargebacks.map((cb) => {
              const closed = ["Won", "Lost", "Responded"].includes(cb.status);
              const isOverdue = !!cb.responseDeadline && cb.responseDeadline.slice(0, 10) < todayInMiami() && !closed;
              return (
                <li key={cb.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm" data-testid={`row-chargeback-${cb.id}`}>
                  <span className="min-w-0"><span className="font-medium tabular-nums" data-testid={`text-chargeback-amount-${cb.id}`}>{formatMoney(cb.amount, { cents: true })}</span>, {cb.cardBrand}
                    <span className="block text-muted-foreground" data-testid={`text-chargeback-date-${cb.id}`}>Paid {formatDay(cb.transactionDate)}. {cb.reasonDescription || `Reason ${cb.reasonCode}`}</span></span>
                  <span className="sm:text-right"><Badge variant={getChargebackStatusBadge(cb.status)} data-testid={`text-chargeback-status-${cb.id}`}>{cb.status}</Badge>
                    <span className={`block ${isOverdue ? "font-medium text-destructive" : "text-muted-foreground"}`} data-testid={`text-chargeback-deadline-${cb.id}`}>{cb.outcome || (cb.responseDeadline ? `${isOverdue ? "Reply was due" : "Reply by"} ${formatDay(cb.responseDeadline)}` : "No reply date recorded")}</span></span>
                </li>
              );
            })}
          </ul></CardContent>
        </Card>
      )}
    </div>
  );
}
