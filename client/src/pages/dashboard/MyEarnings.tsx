import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState, CrmPage, CrmPageHeader, ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { AgentReportsNavigation } from "@/components/crm/AgentReportsNavigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { formatBusinessDate, formatBusinessDateTime } from "@shared/crm-format";
import { monthLabel, recordedAmount } from "@/lib/recorded-amount";
import { DollarSign, Clock, CheckCircle, Banknote, TrendingUp } from "lucide-react";

interface AgentPayout {
  id: number;
  agentUserId: string;
  partnerOrgId: number | null;
  periodMonth: string;
  grossResidual: string;
  agentShare: string;
  partnerShare: string;
  status: string;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  currency?: string | null;
}

function PayoutStatusBadge({ status }: { status: string }) {
  if (status === "paid") {
    return (
      <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0">
        <Banknote className="w-3 h-3 mr-1" aria-hidden="true" />Marked paid
      </Badge>
    );
  }
  if (status === "approved") {
    return (
      <Badge className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-0">
        <CheckCircle className="w-3 h-3 mr-1" />Approved
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      <Clock className="w-3 h-3 mr-1" />Pending
    </Badge>
  );
}

export default function MyEarnings() {
  const { data: payouts = [], isLoading, isError, refetch, dataUpdatedAt } = useQuery<AgentPayout[]>({
    queryKey: ["/api/payouts/my"],
    queryFn:async({signal})=>{
      const response=await fetch("/api/payouts/my",{credentials:"include",signal});
      if(!response.ok)throw new Error("Your payouts could not be loaded");
      const data=await response.json();
      if(!Array.isArray(data) || data.some(p=>typeof p.agentShare!=="string" || !/^[-+]?\d+(\.\d+)?$/.test(p.agentShare.trim()) || !Number.isFinite(Number(p.agentShare)) || !["pending","approved","paid"].includes(p.status)))
        throw new Error("Payout amount observation incomplete");
      return data;
    },
  });

  const paidObservations=payouts.filter(p=>p.status==="paid");
  const pendingObservations=payouts.filter(p=>p.status!=="paid");
  const totalPaid = paidObservations.length ? paidObservations.reduce((acc,p)=>acc+Number(p.agentShare),0) : null;
  const totalPending = pendingObservations.length ? pendingObservations.reduce((acc,p)=>acc+Number(p.agentShare),0) : null;

  // A month can hold several payouts: one for direct merchants and one for each partner.
  const latestMonth = payouts.reduce<string | null>((latest, p) => latest === null || p.periodMonth > latest ? p.periodMonth : latest, null);
  const latestPayouts = payouts.filter(p => p.periodMonth === latestMonth);
  // A total is in dollars only when every payout in it is.
  const usd = (rows: AgentPayout[]) => rows.length > 0 && rows.every(p => p.currency === "USD") ? "USD" : null;
  const latestTotal = latestPayouts.reduce((acc, p) => acc + Number(p.agentShare), 0);

  return (
    <CrmPage className="space-y-6" data-testid="page-my-earnings">
      <AgentReportsNavigation />
      <div>
        <CrmPageHeader title="My earnings" description="Your share of residuals, month by month" titleTestId="text-page-title" />
        <p className="text-xs text-muted-foreground">{payouts.some(p => p.currency !== "USD") ? "Amounts without a dollar sign come from statements whose currency is not recorded. " : ""}{dataUpdatedAt ? `Data as of ${formatBusinessDateTime(new Date(dataUpdatedAt))}.` : ""}</p>
      </div>
      {isError ? <CrmDataState state="unavailable" message="Your earnings could not be loaded. This does not mean they are zero." onRetry={()=>void refetch()}/> : <>

      {/* KPI Cards */}
      <ScopedMetricStrip className="grid-cols-1 sm:grid-cols-3 md:grid-cols-3 xl:grid-cols-3" testId="section-earnings-kpis" scopeId="my-earnings">
        <Card data-testid="card-total-paid">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Marked paid</CardTitle>
            <Banknote className="w-4 h-4 text-green-600" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold text-green-600" data-testid="text-total-paid">
                {payouts.length?recordedAmount(totalPaid,"—",usd(paidObservations)):"—"}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">Your share in months marked paid</p>
          </CardContent>
        </Card>

        <Card data-testid="card-pending-earnings">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Not paid yet</CardTitle>
            <Clock className="w-4 h-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold" data-testid="text-pending-earnings">
                {payouts.length?recordedAmount(totalPending,"—",usd(pendingObservations)):"—"}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">Waiting for approval, or approved and not yet paid</p>
          </CardContent>
        </Card>

        <Card data-testid="card-latest-period">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Latest month</CardTitle>
            <TrendingUp className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : latestMonth ? (
              <>
                <div className="text-2xl font-bold" data-testid="text-latest-period-amount">
                  {recordedAmount(latestTotal, undefined, usd(latestPayouts))}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{monthLabel(latestMonth)}{latestPayouts.length > 1 ? `, ${latestPayouts.length} payouts added up` : ""}</p>
              </>
            ) : (
              <div className="text-2xl font-bold text-muted-foreground">—</div>
            )}
          </CardContent>
        </Card>
      </ScopedMetricStrip>

      {/* Payout History Table */}
      <Card data-testid="card-payout-history">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-primary" />
            Payout history
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            “Marked paid” means Liberty recorded the payment. Check your bank for when the money arrived.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : payouts.length === 0 ? (
            <div className="py-12 text-center" data-testid="text-no-earnings">
              <DollarSign className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No payouts recorded for you yet.</p>
              <p className="text-xs text-muted-foreground mt-1">
                They appear here after a month’s statement is confirmed. Ask your manager if you expected one.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="table-payout-history">
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Gross residual</TableHead>
                    <TableHead className="text-right">Your share</TableHead>
                    <TableHead className="text-right">Partner share</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Paid on</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payouts.map((payout) => (
                    <TableRow key={payout.id} data-testid={`row-payout-${payout.id}`}>
                      <TableCell className="font-medium">{monthLabel(payout.periodMonth)}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground" data-testid={`text-payout-source-${payout.id}`}>{payout.partnerOrgId == null ? "Direct" : "Through a partner"}</TableCell>
                      <TableCell className="text-right">{recordedAmount(payout.grossResidual, undefined, payout.currency)}</TableCell>
                      <TableCell className="text-right font-semibold text-green-600 dark:text-green-400">
                        {recordedAmount(payout.agentShare, undefined, payout.currency)}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {parseFloat(payout.partnerShare || "0") > 0
                          ? recordedAmount(payout.partnerShare, undefined, payout.currency)
                          : <span className="text-xs">—</span>}
                      </TableCell>
                      <TableCell>
                        <PayoutStatusBadge status={payout.status} />
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {payout.paidAt
                          ? formatBusinessDate(payout.paidAt)
                          : <span className="text-xs">—</span>}
                      </TableCell>
                      <TableCell className="min-w-[160px] max-w-[280px] whitespace-normal break-words text-xs text-muted-foreground">
                        {payout.notes || <span>—</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      </>}
    </CrmPage>
  );
}
