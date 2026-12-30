import { useAuth } from "@/hooks/use-auth";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import {useUrlParam} from "@/hooks/use-url-param";
import {useReviewTarget} from "@/hooks/use-review-target";
import { StatementOverlapDialog, type OverlapAnswer, type OverlapQuestion } from "@/components/crm/StatementOverlapDialog";
import { DetailList, DisclosureRow } from "@/components/crm/DisclosureRow";
import {FinanceReviewPanel} from "@/components/crm/FinanceReviewPanel";
import { useState, useMemo, useRef, useEffect } from "react";
import { businessDayKey, formatBusinessDateTime } from "@shared/business-time";
import { formatAge, formatBusinessDate, plural } from "@shared/crm-format";
import { CURRENCY_NOTE, amountWithNote, centsAmount, isUsd, monthLabel, recordedAmount } from "@/lib/recorded-amount";
import { plainError } from "@/lib/report-error";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSearch, useLocation } from "wouter";
import { financeWorkspaceUrl, financeContextKeys, selectValue, safeParams, safeContextKeys, revenueTab, revenueViews,revenueFilterState,revenueFilterUrl,revenueFilterKeys,preserveRevenueFilters } from "@/lib/crm-destination-state";
import { getCsrfToken } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { ApiRequestError } from "@/lib/api-error";
import { Button } from "@/components/ui/button";
import { exportToCSV } from "@/lib/export-csv";
import {residualExportCell} from "@/lib/residual-observation-export";
import { residualPayeeObservationsSchema, type ResidualPayeeObservation } from "@shared/residual-payee-observation";
import { residualPartnerObservationsSchema, type ResidualPartnerObservations } from "@shared/residual-partner-observation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Link2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Users,
  AlertTriangle,
  Search,
  BarChart3,
  Percent,
  Download,
  Upload,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  Trash2,
  ChevronRight,
  AlertCircle,
  Activity,
  RefreshCw,
  Banknote,
} from "lucide-react";

interface ResidualReport {
  id: number;
  month: string;
  year: number;
  totalRevenue: number;
  totalCost: number;
  netRevenue: number;
  activeMerchants: number;
  attritionRate: number;
  createdAt: string;
}

interface MerchantResidual {
  id: number;
  merchantName: string;
  mid: string;
  volume: number|null;
  volumeChange: number|null;
  revenue: number|null;
  revenueChange: number|null;
  cost: number|null;
  netRevenue: number|null;
  month?: string;
  agentId?: number|null;
  agent: string;
  agentCommission: number|null;
  currency?: string|null;
  flags: string[];
}

interface ResidualImport {
  id: number;
  month: string;
  fileName: string;
  status: string;
  importedByName?: string | null;
  totalRows: number;
  matchedRows: number;
  unmatchedRows: number;
  flaggedRows: number;
  totalGrossResidual: string | null;
  totalNetResidual: string | null;
  totalVariance: string | null;
  varianceThresholdPct: number;
  varianceThresholdAmt: number;
  currency?: string | null;
  /** Set when an earlier statement of the month has the same accounts and nobody has said what this one does to it. */
  overlapQuestion?: OverlapQuestion | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  createdAt: string;
  rows?: ResidualImportRow[];
}

interface ResidualImportRow {
  id: number;
  importId: number;
  mid: string;
  merchantName: string | null;
  volume: string | null;
  grossResidual: string | null;
  netResidual: string | null;
  expectedResidual: string | null;
  variance: string | null;
  variancePct: string | null;
  varianceStatus: string;
  isMatched: boolean;
  matchedDealId: number | null;
  agentId: number | null;
  agentName: string | null;
  transactions?: number | null;
  processingCost?: string | null;
}

/** The two comparisons a statement line can fail, named as they are on the statement itself. */
const FLAG_LABEL: Record<string, string> = { under: "Below expected", over: "Above expected" };
const flagLabel = (flag: string) => FLAG_LABEL[flag] ?? flag.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());

function ChangeIndicator({ value }: { value: number|null }) {
  if(value==null || !Number.isFinite(value))return null;
  if (value === 0) return <span className="text-muted-foreground text-xs">No change</span>;
  const isPositive = value > 0;
  return (
    <span className={`flex items-center gap-0.5 text-xs ${isPositive ? "text-green-600" : "text-red-600"}`}>
      {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

function VarianceBadge({ status, variance }: { status: string; variance: string | null }) {
  if (variance === null) return <span className="block text-xs text-muted-foreground">Nothing to compare</span>;
  if (status === "in_range") return <Badge variant="secondary" className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">As expected</Badge>;
  if (status === "under") return <Badge variant="destructive" className="text-xs">{FLAG_LABEL.under}</Badge>;
  if (status === "over") return <Badge className="text-xs bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400 border-0">{FLAG_LABEL.over}</Badge>;
  return <Badge variant="secondary" className="text-xs">{status}</Badge>;
}

const varianceTone = (v: string | null) => Number(v) < 0 ? "text-red-700 dark:text-red-400" : Number(v) > 0 ? "text-orange-700 dark:text-orange-400" : "";

function ImportStatusBadge({ status }: { status: string }) {
  if (status === "confirmed") return <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0"><CheckCircle className="w-3 h-3 mr-1" />Confirmed</Badge>;
  if (status === "pending") return <Badge variant="secondary" className="text-xs"><Clock className="w-3 h-3 mr-1" />To check</Badge>;
  if (status === "rejected") return <Badge variant="destructive" className="text-xs"><XCircle className="w-3 h-3 mr-1" />Rejected</Badge>;
  if (status === "replaced") return <Badge variant="secondary" className="text-xs">Replaced</Badge>;
  return <Badge variant="secondary" className="text-xs">{status}</Badge>;
}

function KPISkeleton() {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-4 rounded" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-8 w-24 mb-1" />
        <Skeleton className="h-3 w-36" />
      </CardContent>
    </Card>
  );
}

function TableSkeleton({ rows = 5, cols = 9 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <TableRow key={i}>
          {Array.from({ length: cols }).map((_, j) => (
            <TableCell key={j}>
              <Skeleton className="h-4 w-full" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

function PartnerRevenue({data,isLoading,isError,onRetry,provenance,currency}:{
  data?:ResidualPartnerObservations;isLoading:boolean;isError:boolean;onRetry:()=>void;provenance:string;currency?:string|null;
}) {
  const rows=data?.rows??[];

  return (
    <section id="revenue-by-partner" tabIndex={-1} className="space-y-4" aria-label="Revenue by partner" data-testid="section-by-partner">
      {isError && <CrmDataState state="unavailable" message="Partner residuals could not be loaded. Try again before using these figures." onRetry={onRetry}/>}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Revenue by partner</CardTitle>
          <p className="text-xs text-muted-foreground">
            {provenance}
          </p>
          {!isError&&!isLoading&&data&&<details className="text-xs text-muted-foreground"><summary className="min-h-8 cursor-pointer font-medium">What is counted</summary>
            <p>Only lines from confirmed statement imports, matched to a deal that names a partner. {CURRENCY_NOTE} A confirmed import is not proof that a payment was made.</p>
            <p>{plural(data.confirmedObservationCount,"confirmed line")}; {plural(data.unattributedObservationCount,"line")} without a partner; {plural(data.unavailableRelationshipCount,"line")} without a linked deal; {plural(data.unconfirmedOrUnlinkedImportCount,"line")} not from a confirmed import.</p>
          </details>}
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : isError ? null : rows.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-muted-foreground" data-testid="text-by-partner-empty">
                No confirmed statement lines are linked to a partner for this month and search.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="table-by-partner">
                <TableHeader>
                  <TableRow>
                    <TableHead>Partner</TableHead>
                    <TableHead className="text-right">Merchant accounts</TableHead>
                    <TableHead className="text-right">Gross residual</TableHead>
                    <TableHead className="text-right">Net residual</TableHead>
                    <TableHead className="text-right">Partner commission</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map(row => (
                    <TableRow key={row.orgId} data-testid={`row-partner-${row.orgId}`}>
                      <TableCell className="font-medium text-foreground">
                        <div className="flex flex-col">
                          <span>{row.orgName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{row.registeredMidCount}<span className="block text-xs text-muted-foreground">{plural(row.observationCount,"line")}</span></TableCell>
                      <TableCell className="text-right">{recordedAmount(row.totalGrossResidual,undefined,currency)}</TableCell>
                      <TableCell className="text-right font-semibold text-foreground">{recordedAmount(row.totalNetResidual,undefined,currency)}</TableCell>
                       <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400">{recordedAmount(row.totalPartnerCommission,undefined,currency)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

interface AgentPayout {
  agentName?:string|null;
  id: number;
  agentUserId: string;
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

// ---------------------------------------------------------------------------
// Import History Row — lazy fetches detail when expanded
// ---------------------------------------------------------------------------
function ImportHistoryRow({ imp, onReimport, onCurrency, onOverlap }: { imp: ResidualImport; onReimport: (month: string) => void; onCurrency: (imp: ResidualImport) => void; onOverlap: (imp: ResidualImport) => void }) {
  const [expanded, setExpanded] = useState(false);

  // #1285/#1445 — Reconciliation: compare CSV row count vs actual DB row count
  const { data: recon, isError:reconError, isLoading:reconLoading, refetch:retryRecon } = useQuery<{
    importId: number;
    csvRowCount: number;
    dbRowCount: number;
    reconciled: boolean;
    difference: number;
  }>({
    queryKey: ["/api/residuals/imports", imp.id, "reconciliation"],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/residuals/imports/${imp.id}/reconciliation`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Reconciliation source unavailable");
      return res.json();
    },
    enabled: imp.status === "confirmed",
    staleTime: 5 * 60 * 1000,
  });

  const { data: detail, isLoading: detailLoading, isError:detailError, refetch:retryDetail } = useQuery<ResidualImport>({
    queryKey: ["/api/residuals/imports", imp.id],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/residuals/imports/${imp.id}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Failed to load import detail");
      return res.json() as Promise<ResidualImport>;
    },
    enabled: expanded,
  });

  const matchedDetailRows = detail?.rows?.filter(r => r.isMatched) ?? [];
  const unmatchedDetailRows = detail?.rows?.filter(r => !r.isMatched) ?? [];

  const wrongLineCount = !!recon && !recon.reconciled;

  return (
    <DisclosureRow testId={`row-history-${imp.id}`} onToggle={setExpanded}
      title={monthLabel(imp.month)}
      meta={`${imp.fileName} · Uploaded ${formatBusinessDate(imp.createdAt, "date not recorded")}`}
      value={recordedAmount(imp.totalNetResidual, undefined, imp.currency)}
      valueNote={wrongLineCount || imp.overlapQuestion ? <span className="font-medium text-amber-700 dark:text-amber-400">{[wrongLineCount && "Lines missing", imp.overlapQuestion && "Replaces or adds?"].filter(Boolean).join(" · ")}</span> : imp.status === "confirmed" ? "Confirmed" : imp.status === "pending" ? "To check" : imp.status === "replaced" ? "Replaced, not counted" : "Rejected"}>
      {imp.overlapQuestion && <div className="space-y-2" data-testid={`notice-overlap-${imp.id}`}>
        <p className="text-sm">{imp.overlapQuestion.message} No payouts can be created for {monthLabel(imp.month)} until someone says what this statement is.</p>
        <Button className="min-h-11" onClick={() => onOverlap(imp)} data-testid={`button-overlap-${imp.id}`}>Say what it is</Button>
      </div>}
      <DetailList items={[
        ["Gross residual", recordedAmount(imp.totalGrossResidual, undefined, imp.currency)],
        ["Net residual", recordedAmount(imp.totalNetResidual, undefined, imp.currency)],
        ["Currency", isUsd(imp.currency) ? "US dollars" : "Not recorded"],
        ["Uploaded", `${formatBusinessDateTime(imp.createdAt)}, ${imp.importedByName || "person not recorded"}`],
        ["Lines in the file", imp.totalRows],
        ["Lines saved", imp.status !== "confirmed" ? null : reconError
          ? <span>Could not be checked. <button type="button" className="min-h-9 underline" onClick={() => void retryRecon()}>Try again</button></span>
          : reconLoading || !recon ? "Checking…"
          : <span data-testid={`badge-reconciliation-${imp.id}`}>{recon.reconciled ? `All ${plural(recon.dbRowCount, "line")}` : `${recon.dbRowCount} of ${plural(recon.csvRowCount, "line")}`}</span>],
      ]} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" onClick={() => onReimport(imp.month)} data-testid={`button-reimport-${imp.id}`}>Import {monthLabel(imp.month)} again</Button>
        {imp.status !== "rejected" && imp.status !== "replaced" && <Button variant="outline" className="min-h-11" onClick={() => onCurrency(imp)} data-testid={`button-currency-${imp.id}`}>{isUsd(imp.currency) ? "Not in US dollars" : "Record as US dollars"}</Button>}
      </div>
      {detailError ? <CrmDataState state="unavailable" message="The lines in this statement could not be loaded." onRetry={()=>void retryDetail()}/> : detailLoading || !detail ? (
        <Skeleton className="h-16 w-full" />
      ) : <>
        {([["Matched", matchedDetailRows], ["Need a match", unmatchedDetailRows]] as const).map(([title, lines]) => lines.length > 0 && (
          <section key={title} aria-label={title}>
            <h4 className="text-sm font-semibold">{title} ({lines.length})</h4>
            <ul className="divide-y">
              {lines.map(row => (
                <li key={row.id} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                  <span className="min-w-0 break-words">{row.merchantName || "Name not in file"}
                    <span className="block text-xs text-muted-foreground">MID {row.mid} · {row.isMatched ? row.agentName || "No agent recorded" : "Not linked to a merchant in the CRM"}</span></span>
                  <span className="shrink-0 text-right tabular-nums">{recordedAmount(row.netResidual, undefined, imp.currency)}
                    {row.isMatched && row.varianceStatus !== "in_range" && <span className="block"><VarianceBadge status={row.varianceStatus} variance={row.variance} /></span>}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {matchedDetailRows.length === 0 && unmatchedDetailRows.length === 0 && <p className="text-sm text-muted-foreground">This statement has no lines.</p>}
      </>}
    </DisclosureRow>
  );
}

/** Matched lines of the statement being checked: the ones outside the expected range first, the rest folded away. */
function MatchedLines({ rows, currency }: { rows: ResidualImportRow[]; currency?: string | null }) {
  const flagged = rows.filter(row => row.varianceStatus !== "in_range").sort((a, b) => Math.abs(Number(b.variance)) - Math.abs(Number(a.variance))), usual = rows.filter(row => row.varianceStatus === "in_range");
  const amount = (value: string | null | undefined, empty?: string) => recordedAmount(value, empty, currency);
  const difference = (row: ResidualImportRow) => `${Number(row.variance) > 0 ? "+" : ""}${amount(row.variance, "—")}${Number(row.variancePct) ? ` (${Number(row.variancePct).toFixed(1)}%)` : ""}`;
  const lines = (list: ResidualImportRow[], testId?: string) => <>
    <ul className="divide-y md:hidden">
      {list.map(row => <DisclosureRow key={row.id} testId={`card-matched-${row.id}`} title={row.merchantName || `MID ${row.mid}`} meta={`MID ${row.mid} · expected ${amount(row.expectedResidual, "not recorded")}`}
        value={amount(row.netResidual)} valueNote={row.variance === null ? "Nothing to compare" : row.varianceStatus === "in_range" ? "As expected" : <span className={`font-medium ${varianceTone(row.variance)}`}>{difference(row)}</span>}>
        <DetailList items={[["Compared with expected", <VarianceBadge status={row.varianceStatus} variance={row.variance} />], ["Agent", row.agentName || "No agent recorded"], ["Volume", amount(row.volume)],
          ["Transactions", row.transactions != null ? Number(row.transactions).toLocaleString() : "Not recorded"], ["Processing cost", amount(row.processingCost)], ["Difference", difference(row)]]} />
      </DisclosureRow>)}
    </ul>
    <div className="hidden overflow-x-auto md:block">
      <Table data-testid={testId}>
        <TableHeader><TableRow>
          <TableHead>Merchant</TableHead><TableHead className="text-right">Expected</TableHead><TableHead className="text-right">Actual</TableHead><TableHead className="text-right">Difference</TableHead>
          <TableHead>Compared with expected</TableHead><TableHead className="text-right">Volume</TableHead><TableHead className="text-right">Transactions</TableHead><TableHead className="text-right">Processing cost</TableHead><TableHead>Agent</TableHead>
        </TableRow></TableHeader>
        <TableBody>{list.map(row => (
          <TableRow key={row.id} data-testid={`row-matched-${row.id}`}>
            <TableCell className="text-sm font-medium">{row.merchantName || "Name not in file"}<span className="block font-mono text-xs font-normal text-muted-foreground">{row.mid}</span></TableCell>
            <TableCell className="text-right text-sm tabular-nums">{amount(row.expectedResidual)}</TableCell>
            <TableCell className="text-right text-sm font-medium tabular-nums">{amount(row.netResidual)}</TableCell>
            <TableCell className={`whitespace-nowrap text-right text-sm font-medium tabular-nums ${varianceTone(row.variance)}`}>{difference(row)}</TableCell>
            <TableCell><VarianceBadge status={row.varianceStatus} variance={row.variance} /></TableCell>
            <TableCell className="text-right text-sm tabular-nums">{amount(row.volume)}</TableCell>
            {/* #1285 — transaction count and processing cost */}
            <TableCell className="text-right text-sm tabular-nums" data-testid={`cell-transactions-${row.id}`}>{row.transactions != null ? Number(row.transactions).toLocaleString() : "—"}</TableCell>
            <TableCell className="text-right text-sm tabular-nums" data-testid={`cell-proc-cost-${row.id}`}>{row.processingCost != null ? amount(row.processingCost) : "—"}</TableCell>
            <TableCell className="text-sm">{row.agentName || "—"}</TableCell>
          </TableRow>))}
        </TableBody>
      </Table>
    </div>
  </>;
  return <div className="space-y-4">
    {flagged.length > 0 && <section aria-label="Lines to look at" data-testid="section-flagged-lines">
      <h3 className="text-sm font-semibold" data-testid="banner-variance-alert">{plural(flagged.length, "line")} outside the expected range</h3>
      <p className="text-xs text-muted-foreground">A large shortfall can mean a billing error or a merchant at risk.</p>
      {lines(flagged, "table-matched-rows")}
    </section>}
    {usual.length > 0 && <details open={!flagged.length || undefined} data-testid="section-usual-lines">
      <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium">{plural(usual.length, "line")} as expected or with nothing to compare</summary>
      {lines(usual, flagged.length ? undefined : "table-matched-rows")}
    </details>}
  </div>;
}

interface UncountedLine { id: number; currency: string | null; month: string; mid: string | null; merchantName: string | null; revenue: string | null; canRegister: boolean; reason: "not_registered" | "no_account" | "no_contact" | "no_deal" | "hidden_record" }
const UNCOUNTED_REASON: Record<UncountedLine["reason"], string> = {
  not_registered: "the account number is not saved on a merchant yet",
  no_account: "the statement line has no account number",
  no_contact: "its deal has no contact yet",
  no_deal: "it is not linked to a deal",
  hidden_record: "its merchant is archived, a test record or not reviewed yet",
};
type ResidualScope={observationPartners:ResidualPartnerObservations;observationPayees:ResidualPayeeObservation[];parents:Array<{id:number;companyName:string|null;firstName:string;lastName:string}>;residualIds:number[];observations:MerchantResidual[];observationSeries:Array<{month:string;totalRevenue:number|null;currency?:string|null}>;observationSummary:{revenue:number|null;netRevenue?:number|null;averageRevenuePerRegisteredMid:number|null;registeredMidCount:number;period:string;currency:string;source:string;nativeExecution:string};asOf:string;completeness:string;snapshotIdentity:string};

/** One complete read for a month, group and search; the trend uses the same read for every month. */
async function readResidualScope(scope:{parentId:number|null;search:string;period:string},signal?:AbortSignal):Promise<ResidualScope>{
  const params=new URLSearchParams(scope.parentId ? {parentId:String(scope.parentId)} : {});
  params.set("search",scope.search);params.set("period",scope.period);
  const res=await apiRequest("GET",`/api/revenue/residual-group-scope?${params}`,undefined,undefined,signal);
  const data=await res.json();
  if(data?.completeness!=="complete_exact_relationship" || !Array.isArray(data.parents) || !Array.isArray(data.residualIds) || !Array.isArray(data.observations) || !Array.isArray(data.observationSeries) || !data.observationSummary || typeof data.snapshotIdentity!=="string" || !/^[a-f0-9]{64}$/.test(data.snapshotIdentity))
    throw new Error("Residual relationship completeness unavailable");
  data.observationPayees = residualPayeeObservationsSchema.parse(data.observationPayees);
  data.observationPartners = residualPartnerObservationsSchema.parse(data.observationPartners);
  return data;
}

type ReviewTotals={rows:unknown[];reconciled:Array<{currency:string;amountCents:string}>;quarantined:Array<{currency:string;amountCents:string}>};
const NO_AGENT="none";

export default function ResidualRevenue() {
  const search=useSearch();
  const [,navigate]=useLocation();
  const view=selectValue(new URLSearchParams(search),"revenueView",revenueViews,"dashboard");
  const activeTab=revenueTab(view.value);
  const setActiveTab=(next:string)=>{
    if(!revenueViews.includes(next as typeof activeTab))return;
    const params=safeParams(search,[...safeContextKeys,...revenueFilterKeys,...financeContextKeys]);
    preserveRevenueFilters(search,params);
    params.set("tab","financial");params.set("financialTab","revenue");params.set("revenueView",next);
    navigate(financeWorkspaceUrl(params.toString(),window.location.hash,"revenue"));
  };
  const filters=revenueFilterState(search);
  // One month covers the whole tab, the reviewed lines included. "All months" is an explicit choice, kept in the address.
  const selection=new URLSearchParams(search),reviewPeriod=selection.get("reviewPeriod");
  const currentMonth=(businessDayKey(new Date()) ?? new Date().toISOString()).slice(0,7);
  const searchQuery=filters.query,groupFilterParentId=filters.parentContactId;
  const reviewMonth=reviewPeriod && /^20\d{2}-(0[1-9]|1[0-2])$/.test(reviewPeriod) ? reviewPeriod : null;
  // A link to a reviewed line opens that line's month.
  const chosenPeriod=reviewMonth && /^[1-9]\d{0,18}$/.test(selection.get("reviewLine")??"") ? reviewMonth
    : selection.has("revenuePeriod") ? filters.period : reviewMonth;
  const { data: imports, isLoading: importsLoading, isError: importsError, refetch: retryImports } = useQuery<ResidualImport[]>({
    queryKey: ["/api/residuals/imports"],
  });
  const trend=useQuery<ResidualScope>({
    queryKey:["/api/revenue/residual-group-scope",{parentId:groupFilterParentId,search:searchQuery,period:"all",issues:filters.issues}],
    enabled:filters.issues.length===0&&(activeTab==="dashboard"||!chosenPeriod),
    queryFn:({signal})=>readResidualScope({parentId:groupFilterParentId,search:searchQuery,period:"all"},signal),staleTime:0,
  });
  // Without a chosen month the page opens on the latest one that has a statement, so it never starts on an empty month.
  const latestStatementMonth=[...(imports??[]).filter(i=>i.status==="confirmed").map(i=>i.month),...(trend.data?.observationSeries??[]).map(p=>p.month)].sort().at(-1)
    ?? (imports??[]).filter(i=>i.status==="pending").map(i=>i.month).sort().at(-1) ?? currentMonth;
  const periodReady=!!chosenPeriod||(!importsLoading&&!trend.isLoading);
  const observationPeriod=chosenPeriod??latestStatementMonth;
  const setFilters=(next:Partial<Omit<typeof filters,"issues">>)=>{
    const period=next.period??observationPeriod;
    const url=new URL(revenueFilterUrl(search,window.location.hash,{...filters,...next,period},"/dashboard/finance"),window.location.origin);
    url.searchParams.set("revenuePeriod",period);
    // The reviewed statement lines below use the same month.
    if(next.period){url.searchParams.delete("reviewLine");if(period==="all")url.searchParams.delete("reviewPeriod");else url.searchParams.set("reviewPeriod",period);}
    navigate(url.pathname+url.search+url.hash);
  };
  const setSearchQuery=(query:string)=>setFilters({query});
  const setObservationPeriod=(period:string)=>setFilters({period});
  const setGroupFilterParentId=(parentContactId:number|null)=>setFilters({parentContactId});
  const [uploadMonth, setUploadMonth] = useState(() => {
    return (businessDayKey(new Date()) ?? new Date().toISOString()).slice(0, 7);
  });
  const [agentFilter, setAgentFilter] = useState("all");
  const [thresholdPct, setThresholdPct] = useState("5");
  const [thresholdAmt, setThresholdAmt] = useState("50");
  const [selectedImportId, setSelectedImportId] = useState<number | null>(null);
  const [reviewTab, setReviewTab] = useState<"matched" | "unmatched">("matched");
  const [linkRow, setLinkRow] = useState<ResidualImportRow | null>(null);
  const [dealSearch, setDealSearch] = useState("");
  const [selectedDealId, setSelectedDealId] = useState<number | null>(null);
  const [asking, setAsking] = useState<{ kind: "confirm" | "delete" | "upload"; id: number; reason?: string } | null>(null);
  /** The second-statement question: while confirming, or for a statement confirmed before it was asked. */
  const [overlap, setOverlap] = useState<{ id: number; confirming: boolean; question: OverlapQuestion } | null>(null);
  // Nothing is chosen for the person, so a currency is only ever recorded on purpose.
  const [uploadCurrency, setUploadCurrency] = useState<"USD" | "unsure" | "">("");
  /** Open while someone chooses statements to record as US dollars. Holds the ones ticked. */
  const [usdChoice, setUsdChoice] = useState<number[] | null>(null);
  const [clearingUsd, setClearingUsd] = useState<ResidualImport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const membership=useQuery<ResidualScope>({
    queryKey:["/api/revenue/residual-group-scope",{parentId:groupFilterParentId,search:searchQuery,period:observationPeriod,issues:filters.issues}],
    enabled:filters.issues.length===0&&periodReady,
    queryFn:({signal})=>readResidualScope({parentId:groupFilterParentId,search:searchQuery,period:observationPeriod},signal),staleTime:0,
  });
  const reviewed=useQuery<ReviewTotals>({
    queryKey:["/api/finance-review?period="+observationPeriod],enabled:activeTab==="dashboard"&&periodReady&&observationPeriod!=="all",
  });
  const parentAccountsList=membership.data?.parents ?? [];
  const groupResidualIds=useMemo(()=>groupFilterParentId && membership.data && !membership.isError ?
    new Set(membership.data.residualIds) : null,[groupFilterParentId,membership.data,membership.isError]);

  const merchantResiduals=membership.data?.observations;
  const residualsLoading=membership.isLoading||!periodReady;
  const residualsError=membership.isError||filters.issues.length>0;
  const retryResiduals=membership.refetch;

  const { data: midStats, isLoading: midStatsLoading, isError:midStatsError, refetch:retryMidStats } = useQuery<{
    stats: Array<{
      mid: string;
      midMasked?: string | null; // REV-05A: server returns masked value; prefer midMasked when present
      dealId: number | null;
      merchantName: string | null;
      latestDate: string | null;
      latestVolume: string | null;
      latestTxCount: number | null;
      latestAvgTicket: string | null;
      latestEffectiveRate: string | null;
      latestChargebackCount: number | null;
      fetchedAt: string | null;
    }>;
    latestFetch: string | null;
    totalMids: number;
    activeMids: number;
  }>({
    queryKey: ["/api/mid-stats/summary"],
    queryFn: async () => {
      const res = await fetch("/api/mid-stats/summary", { credentials: "include" });
      if (!res.ok) throw new Error("Processing data unavailable");
      return res.json();
    },
  });

  const missingReview=useReviewTarget("reviewImport",activeTab==="reconcile"&&!importsError?imports:undefined,setSelectedImportId,()=>'[data-testid="card-review-panel"]');
  const { data: selectedImport, isLoading: selectedImportLoading, isError: selectedImportError, refetch: retrySelectedImport } = useQuery<ResidualImport | null>({
    queryKey: ["/api/residuals/imports", selectedImportId],
    queryFn: async (): Promise<ResidualImport | null> => {
      if (!selectedImportId) return null;
      const res = await fetch(`/api/residuals/imports/${selectedImportId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load import");
      return res.json() as Promise<ResidualImport>;
    },
    enabled: !!selectedImportId,
  });

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const residualHeaders: Record<string, string> = {};
      const csrfResidual = getCsrfToken();
      if (csrfResidual) residualHeaders["X-CSRF-Token"] = csrfResidual;
      const res = await fetch("/api/residuals/import", {
        method: "POST",
        headers: residualHeaders,
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw Object.assign(new Error(`${res.status}: ${JSON.stringify(err)}`), { sameFile: err?.code === "SAME_FILE" ? err.statement as Pick<ResidualImport, "month" | "fileName" | "status" | "createdAt"> : null });
      }
      return res.json() as Promise<ResidualImport & { skippedLines?: number }>;
    },
    onSuccess: (data) => {
      setAsking(null);
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      setSelectedImportId(data.id);
      setReviewTab(data.matchedRows ? "matched" : "unmatched");
      toast({ title: "Statement imported", description: `${plural(data.totalRows, "line")}: ${data.matchedRows} matched, ${data.unmatchedRows} to match.${data.skippedLines ? ` ${plural(data.skippedLines, "line")} without a MID ${data.skippedLines === 1 ? "was" : "were"} left out.` : ""} Check it, then confirm.` });
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (err: Error & { sameFile?: Pick<ResidualImport, "month" | "fileName" | "status" | "createdAt"> | null }) => {
      if (err.sameFile) return setAsking({ kind: "upload", id: 0, reason: `“${err.sameFile.fileName}” was uploaded for ${monthLabel(err.sameFile.month)} on ${formatBusinessDate(err.sameFile.createdAt)} and is ${err.sameFile.status === "confirmed" ? "already confirmed" : "waiting to be checked"}.` });
      setAsking(null);
      toast({ title: "Import failed", description: plainError(err), variant: "destructive" });
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async ({ id, answer }: { id: number; answer?: OverlapAnswer }) => {
      const res = await apiRequest("POST", `/api/residuals/imports/${id}/confirm`, answer ?? {});
      return res.json();
    },
    onSuccess: (confirmed: { uncountedMids?: string[] } | null) => {
      setAsking(null); setOverlap(null);
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports", selectedImportId] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-residuals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/revenue/residual-group-scope"] });
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/uncounted"] });
      const uncounted: string[] = confirmed?.uncountedMids ?? [];
      toast(uncounted.length
        ? { title: "Statement confirmed, but some lines are not in Revenue", description: `${uncounted.slice(0, 3).join(", ")}${uncounted.length > 3 ? ` and ${uncounted.length - 3} more` : ""} are left out. The Revenue tab says why for each one.`, variant: "destructive" as const }
        : { title: "Statement confirmed", description: "Revenue is counted for each matched merchant and agent." });
    },
    onError: (err: Error, { id }) => {
      setAsking(null);
      if (err instanceof ApiRequestError && err.code === "ALREADY_COUNTED") {
        const { statements } = JSON.parse(err.rawBody) as OverlapQuestion;
        return setOverlap({ id, confirming: true, question: { message: plainError(err), statements } });
      }
      setOverlap(null);
      toast({ title: "Statement not confirmed", description: plainError(err), variant: "destructive" });
    },
  });

  const overlapMutation = useMutation({
    mutationFn: async ({ id, answer }: { id: number; answer: OverlapAnswer }) => (await apiRequest("POST", `/api/residuals/imports/${id}/overlap`, answer)).json(),
    onSuccess: (_, { answer }) => {
      toast({ title: answer.overlap === "replace" ? `${plural(answer.replaces.length, "earlier statement")} replaced` : "Saved as extra money", description: "Create the payouts of that month again to bring them up to date." });
    },
    onError: (err: Error) => toast({ title: "Not saved", description: plainError(err), variant: "destructive" }),
    onSettled: () => {
      setOverlap(null);
      for (const key of ["/api/residuals/imports", "/api/residuals/uncounted", "/api/merchant-residuals", "/api/revenue/residual-group-scope", "/api/payouts"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const { data: dealsResp, isError: dealsError } = useQuery<{ data: Array<{ id: number; companyId: number | null; mid: string | null; stage: string; estimatedNetProfitMonthly: string | null; name: string | null; companyName: string | null; linkedCompanyName: string | null; contactName: string | null }> }>({
    queryKey: ["/api/deals", { limit: 500 }],
    queryFn: async () => {
      const res = await fetch("/api/deals?limit=500", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load deals");
      return res.json();
    },
    enabled: !!linkRow,
  });

  const linkMatchMutation = useMutation({
    mutationFn: async ({ rowId, dealId }: { rowId: number; dealId: number }) => {
      const res = await apiRequest("PATCH", `/api/residuals/imports/${selectedImportId}/rows/${rowId}/match`, { dealId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports", selectedImportId] });
      toast({ title: "Line linked", description: "The line is matched and its difference is worked out again." });
      setLinkRow(null);
      setSelectedDealId(null);
      setDealSearch("");
    },
    onError: (err: Error) => toast({ title: "Line not linked", description: plainError(err), variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/residuals/imports/${id}`);
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      if (selectedImportId === id) setSelectedImportId(null);
      setAsking(null);
      toast({ title: "Statement deleted" });
    },
    onError: (err: Error) => toast({ title: "Statement not deleted", description: plainError(err), variant: "destructive" }),
  });

  const { data: uncountedLines = [] } = useQuery<UncountedLine[]>({ queryKey: ["/api/residuals/uncounted"] });
  const countLinesMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/residuals/uncounted/register", {})).json() as Promise<{ registered: number }>,
    onSuccess: ({ registered }) => {
      for (const key of ["/api/residuals/uncounted", "/api/merchant-residuals", "/api/revenue/residual-group-scope"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast({ title: registered ? "Revenue updated" : "Nothing to add", description: registered ? `${plural(registered, "merchant account")} added. Their confirmed lines now count.` : "These lines still need a deal with a contact." });
    },
    onError: (err: Error) => toast({ title: "Revenue not updated", description: plainError(err), variant: "destructive" }),
  });

  const currencyMutation = useMutation({
    mutationFn: async (change: { ids: number[]; currency: "USD" | null }) => (await apiRequest("POST", "/api/residuals/imports/currency", change)).json() as Promise<{ recorded: number }>,
    onSuccess: ({ recorded }, { currency: saved }) => {
      setUsdChoice(null); setClearingUsd(null);
      for (const key of ["/api/residuals/imports", "/api/residuals/uncounted", "/api/revenue/residual-group-scope", "/api/payouts"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast({ title: "Currency saved", description: saved ? `${plural(recorded, "statement")} recorded as US dollars.` : "The currency of this statement is no longer recorded." });
    },
    onError: (err: Error) => { setUsdChoice(null); setClearingUsd(null); toast({ title: "Currency not saved", description: plainError(err), variant: "destructive" }); },
  });

  const upload = (again = false) => {
    const file = fileRef.current?.files?.[0];
    if (!file) return toast({ title: "Choose a CSV file first", variant: "destructive" });
    if (!uploadCurrency) return toast({ title: "Choose the currency first", description: "Pick “Not sure” if you do not know it. It can be recorded later.", variant: "destructive" });
    const fd = new FormData();
    fd.append("file", file);
    fd.append("month", uploadMonth);
    fd.append("varianceThresholdPct", thresholdPct);
    fd.append("varianceThresholdAmt", thresholdAmt);
    fd.append("currency", uploadCurrency === "USD" ? "USD" : "");
    if (again) fd.append("uploadAgain", "true");
    uploadMutation.mutate(fd);
  };

  // A saved link to the former "By partner" or "Import history" tab lands on that part of the page.
  const landing = view.value === "by-partner" ? "revenue-by-partner" : view.value === "history" ? "all-statements" : null;
  const landingReady = view.value === "by-partner" ? !!membership.data : !!imports;
  useEffect(() => {
    if (landing && landingReady) requestAnimationFrame(() => document.getElementById(landing)?.scrollIntoView({ block: "start" }));
  }, [landing, landingReady]);

  const last6Months = trend.data?.observationSeries.slice(-6)??[];
  const maxRevenue = last6Months.reduce((m,r)=>Math.max(m,Math.abs(r.totalRevenue??0)),0);
  const summary = residualsError?undefined:membership.data?.observationSummary;
  const hasData = !!merchantResiduals?.length;
  const periodName = observationPeriod==="all" ? "all months" : monthLabel(observationPeriod);
  const monthImports = importsError ? [] : (imports??[]).filter(i=>i.month===observationPeriod);
  const waitingImports = monthImports.filter(i=>i.status==="pending");
  const otherMonth = trend.data?.observationSeries.map(p=>p.month).filter(m=>m!==observationPeriod).at(-1);
  // An empty month shows one message, not a page of empty cards.
  const emptyMonth = !residualsError && !residualsLoading && !hasData && !searchQuery && !groupFilterParentId;
  const currency = summary?.currency;
  const withoutCurrency = importsError ? [] : (imports??[]).filter(i=>!i.currency&&i.status!=="rejected"&&i.status!=="replaced");
  const previousMonth = trend.data?.observationSeries.filter(p=>p.month<observationPeriod).at(-1);
  const reviewedLines = reviewed.data?.rows.length??0;

  const filteredMerchants = useMemo(() => {
    if (residualsError || !merchantResiduals) return [];
    const sorted = [...merchantResiduals].sort((a, b) => (b.revenue??-Infinity)-(a.revenue??-Infinity) || a.id-b.id);
    const afterGroup = groupFilterParentId ? (groupResidualIds ? sorted.filter(m => groupResidualIds.has(m.id)) : []) : sorted;
    const byAgent = agentFilter==="all" ? afterGroup : afterGroup.filter(m => agentFilter===NO_AGENT ? m.agentId==null : String(m.agentId)===agentFilter);
    if (!searchQuery) return byAgent;
    const q = searchQuery.toLowerCase();
    return byAgent.filter(
      (m) =>
        m.merchantName.toLowerCase().includes(q) ||
        m.mid.toLowerCase().includes(q) ||
        m.agent.toLowerCase().includes(q)
    );
  }, [merchantResiduals, searchQuery, groupResidualIds, groupFilterParentId, agentFilter, residualsError]);

  const agentSummary = membership.data?.observationPayees ?? [];

  const matchedRows = selectedImport?.rows?.filter(r => r.isMatched) || [];
  const unmatchedRows = selectedImport?.rows?.filter(r => !r.isMatched) || [];

  return (
    <div className="space-y-6" data-testid="page-residual-revenue">
      {view.issues.length>0 && <p role="status" className="border rounded p-3 text-sm">{view.issues[0].reason}</p>}
      {filters.issues.length>0 && <CrmDataState state="unavailable" message="This link has a filter that is not valid. Choose a month or clear the search to continue."/>}

        {/* ── REVENUE ───────────────────────────────────────────────────── */}
        <TabsContent value="dashboard" className="mt-0 space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-4" aria-labelledby="finance-lead-title" data-testid="finance-lead">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="finance-lead-title" className="text-lg font-semibold">{periodReady?`Revenue for ${periodName}`:"Revenue"}</h2>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label htmlFor="residual-recorded-period" className="sr-only">Month</Label>
                  <Input id="residual-recorded-period" type="month" value={!periodReady||observationPeriod==="all"?"":observationPeriod}
                    onChange={e=>{if(e.target.value)setFilters({period:e.target.value})}} className="min-h-11 w-44"/>
                </div>
                <Button variant="outline" className="min-h-11" aria-pressed={observationPeriod==="all"} data-testid="button-all-months"
                  onClick={()=>setFilters({period:observationPeriod==="all"?latestStatementMonth:"all"})}>{observationPeriod==="all"?"One month":"All months"}</Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => exportToCSV(filteredMerchants.map(row=>Object.fromEntries(Object.entries({
                      ...row,agent:row.agentId==null?"No agent recorded":row.agent,agentCommission:row.agentId==null?null:row.agentCommission,currency:row.currency??"Not recorded",
                      scope:[periodName,searchQuery&&`search: ${searchQuery}`].filter(Boolean).join("; "),
                      readAt:formatBusinessDateTime(membership.data?.asOf),
                    }).map(([key,value])=>[key,residualExportCell(value)]))), "residual_revenue", [
                      { key: "month", label: "Month" },
                      { key: "merchantName", label: "Merchant" },
                      { key: "mid", label: "Merchant account (MID)" },
                      { key: "agent", label: "Agent" },
                      { key: "volume", label: "Volume" },
                      { key: "revenue", label: "Revenue" },
                      { key: "cost", label: "Cost" },
                      { key: "netRevenue", label: "Net revenue" },
                      { key: "agentCommission", label: "Agent commission" },
                      { key: "currency", label: "Currency" },
                      { key: "scope", label: "Report covers" },
                      { key: "readAt", label: "Exported from data as of" },
                      { key: "id", label: "Statement line ID" },
                    ])}
                  data-testid="button-export-revenue"
                  disabled={residualsError || residualsLoading || !filteredMerchants.length}
                >
                  <Download className="w-4 h-4 mr-1" aria-hidden="true" /> Export
                </Button>
              </div>
            </div>

            {residualsError ? (
              <div data-testid="card-residuals-unavailable">
                <p className="sr-only" data-testid="text-total-revenue">Unavailable</p>
                <CrmDataState state="unavailable" message="Statement revenue could not be loaded. This does not mean revenue was zero." onRetry={filters.issues.length?undefined:()=>void retryResiduals()}/>
              </div>
            ) : residualsLoading ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4" role="status" aria-label="Loading revenue">{[1,2,3,4].map(i=><Skeleton key={i} className="h-14 w-full"/>)}</div>
            ) : hasData && summary ? (
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="section-kpi-cards">
                <div className="col-span-2 md:col-span-1">
                  <dt className="text-sm text-muted-foreground">Revenue</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-total-revenue">{recordedAmount(summary.revenue,undefined,currency)}</dd>
                  <dd className="text-xs text-muted-foreground">{previousMonth&&observationPeriod!=="all" ? `${recordedAmount(previousMonth.totalRevenue,undefined,previousMonth.currency)} in ${monthLabel(previousMonth.month)}` : isUsd(currency) ? "" : "Currency not recorded"}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Net revenue</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{recordedAmount(summary.netRevenue,undefined,currency)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Merchant accounts</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-active-merchants">{summary.registeredMidCount.toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Average per account</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-avg-revenue">{recordedAmount(summary.averageRevenuePerRegisteredMid,undefined,currency)}</dd>
                </div>
              </dl>
            ) : (
              <div className="space-y-3" data-testid="card-no-data">
                <p data-testid="text-no-data">
                  {searchQuery||groupFilterParentId ? `No statement lines match this search for ${periodName}.`
                    : waitingImports.length ? `${plural(waitingImports.length,"statement")} for ${periodName} ${waitingImports.length===1?"is":"are"} waiting to be checked and confirmed.`
                    : monthImports.length ? `The statement for ${periodName} is confirmed, but none of its lines match a merchant account in the CRM.`
                    : observationPeriod==="all" ? "No statements have been imported yet." : `No statements imported for ${periodName}.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {searchQuery||groupFilterParentId ? <Button className="min-h-11" variant="outline" onClick={()=>setFilters({query:"",parentContactId:null})}>Clear search</Button>
                    : monthImports.length ? <Button className="min-h-11" onClick={()=>{if(waitingImports[0])setSelectedImportId(waitingImports[0].id);setActiveTab("reconcile")}}>{waitingImports.length?"Check statement":"Open processor statements"}</Button>
                    : <Button className="min-h-11" onClick={()=>{if(observationPeriod!=="all")setUploadMonth(observationPeriod);setActiveTab("reconcile")}} data-testid="button-import-month"><Upload className="mr-2 h-4 w-4" aria-hidden="true"/>Import statement</Button>}
                  {otherMonth&&observationPeriod!=="all"&&<Button className="min-h-11" variant="outline" onClick={()=>setFilters({period:otherMonth})} data-testid="button-latest-month">Show {monthLabel(otherMonth)}</Button>}
                </div>
              </div>
            )}

            {uncountedLines.length>0&&<div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" data-testid="notice-uncounted-lines">
              <p className="font-medium">{plural(uncountedLines.length,"confirmed line")} {uncountedLines.length===1?"is":"are"} not counted in Revenue</p>
              <ul className="mt-2 space-y-1">{uncountedLines.slice(0,5).map(line=><li key={line.id}>{line.merchantName||"Name not recorded"}{line.mid?`, MID ${line.mid}`:""}, {monthLabel(line.month)}: {amountWithNote(line.revenue, line.currency)}, {UNCOUNTED_REASON[line.reason]}</li>)}</ul>
              {uncountedLines.length>5&&<p className="mt-1">And {uncountedLines.length-5} more.</p>}
              {uncountedLines.some(line=>line.canRegister)&&<Button className="mt-3 min-h-11" variant="outline" disabled={countLinesMutation.isPending} onClick={()=>countLinesMutation.mutate()} data-testid="button-count-lines">{countLinesMutation.isPending?"Adding…":"Count these lines"}</Button>}
            </div>}

            {reviewedLines>0&&reviewed.data&&<p className="border-t pt-3 text-sm" data-testid="finance-reviewed-total">
              Reviewed lines for {periodName}: {reviewed.data.reconciled.map(t=>`${centsAmount(t.amountCents,t.currency)} ${t.currency}`).join(", ")||"none matched yet"}
              {reviewed.data.quarantined.length>0&&<> · {reviewed.data.quarantined.map(t=>`${centsAmount(t.amountCents,t.currency)} ${t.currency}`).join(", ")} waiting for a match</>}. <span className="text-muted-foreground">Counted separately from the statement total.</span>
            </p>}
            <details className="text-xs text-muted-foreground"><summary className="min-h-8 cursor-pointer font-medium">How revenue is counted</summary>
              <p className="mt-1">Revenue is the sum of the statement lines that match a merchant account in the CRM, for the month written on the statement. If any line has no amount, the total shows “Not recorded” rather than a partial sum. {CURRENCY_NOTE} Statements show what the processor reported; they are not proof that money arrived.</p>
              {membership.data&&<p className="mt-1">Data as of {formatBusinessDateTime(membership.data.asOf)}.</p>}
            </details>
          </section>

          {(!emptyMonth||reviewedLines>0||!!selection.get("reviewLine"))&&<FinanceReviewDisclosure open={!!selection.get("reviewLine")} period={observationPeriod}/>}

          {!emptyMonth&&<>
          {!residualsError&&last6Months.length>1&&<Card data-testid="card-revenue-chart">
            <CardHeader className="pb-2"><CardTitle className="text-base">Revenue by month</CardTitle></CardHeader>
            <CardContent>
                <div className="flex h-40 items-end gap-3" data-testid="chart-revenue-bars" aria-hidden="true">
                  {last6Months.map((report) => {
                    const height = maxRevenue > 0 && report.totalRevenue!=null ? (Math.abs(report.totalRevenue) / maxRevenue) * 100 : 0;
                    return (
                      <div key={report.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-xs tabular-nums text-muted-foreground">{recordedAmount(report.totalRevenue,undefined,report.currency)}</span>
                        {report.totalRevenue!=null && <div className={`w-full max-w-24 rounded-t-sm ${report.totalRevenue<0?"bg-destructive":"bg-primary/80 dark:bg-primary/60"}`} style={{ height: `${Math.max(height*0.75, 2)}%` }} />}
                        <span className="text-xs text-muted-foreground">{monthLabel(report.month).replace(/^(\w{3})\w* \d\d/,"$1 ’")}</span>
                      </div>
                    );
                  })}
                </div>
                <details className="mt-3 text-sm"><summary className="min-h-8 cursor-pointer text-muted-foreground">Show as a table</summary>
                <Table aria-label="Recorded period chart data alternative">
                  <TableHeader><TableRow><TableHead>Month</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader>
                  <TableBody>{last6Months.map(row=><TableRow key={row.month}><TableCell>{monthLabel(row.month)}</TableCell><TableCell className="text-right tabular-nums">{recordedAmount(row.totalRevenue,undefined,row.currency)}</TableCell></TableRow>)}</TableBody>
                </Table></details>
            </CardContent>
          </Card>}

          <Card data-testid="card-merchant-residuals">
            <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap pb-3">
              <CardTitle className="text-base">Merchants{!residualsError&&membership.data&&<span className="ml-2 text-sm font-normal text-muted-foreground">{agentFilter==="all"?plural(filteredMerchants.length,"line"):`${filteredMerchants.length} of ${plural(merchantResiduals?.length??0,"line")}`}</span>}</CardTitle>
              <div className="flex w-full items-center gap-2 flex-wrap sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    placeholder="Search merchant, MID or agent"
                    aria-label="Search merchant, MID or agent"
                    maxLength={200}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 min-h-11"
                    data-testid="input-search-merchants"
                  />
                </div>
                <Select value={agentFilter} onValueChange={setAgentFilter}>
                  <SelectTrigger className="min-h-11 w-full sm:w-44" aria-label="Agent" data-testid="select-residuals-agent"><SelectValue/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All agents</SelectItem>
                    {agentSummary.map(a=><SelectItem key={a.agentId??NO_AGENT} value={a.agentId===null?NO_AGENT:String(a.agentId)}>{agentName(a)}</SelectItem>)}
                  </SelectContent>
                </Select>
                {parentAccountsList.length > 0 && (
                  <Select
                    value={groupFilterParentId ? String(groupFilterParentId) : "all"}
                    onValueChange={(v) => setGroupFilterParentId(v === "all" ? null : Number(v))}
                  >
                    <SelectTrigger className="min-h-11 w-full sm:w-44" aria-label="Merchant group" data-testid="select-residuals-group-filter">
                      <SelectValue placeholder="All groups" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" data-testid="residuals-group-all">All groups</SelectItem>
                      {parentAccountsList.map(c => (
                        <SelectItem key={c.id} value={String(c.id)} data-testid={`residuals-group-${c.id}`}>
                          {c.companyName || `${c.firstName} ${c.lastName}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {residualsError ? <p className="text-sm text-muted-foreground">Merchant lines could not be loaded.</p> : !residualsLoading && filteredMerchants.length===0 ? (
                <p className="py-6 text-sm text-muted-foreground">{searchQuery||agentFilter!=="all"||groupFilterParentId ? "No merchants match these filters." : `No merchant lines for ${periodName}.`}</p>
              ) : <>
              <ul className="divide-y md:hidden">
                {filteredMerchants.map(m=><DisclosureRow key={m.id} testId={`card-merchant-${m.id}`} title={m.merchantName}
                  meta={[observationPeriod==="all"&&m.month&&monthLabel(m.month),m.agentId==null?"No agent recorded":m.agent,...m.flags.map(flagLabel)].filter(Boolean).join(" · ")}
                  value={recordedAmount(m.revenue,undefined,m.currency)} valueNote={`Net ${recordedAmount(m.netRevenue,undefined,m.currency)}`}>
                  <DetailList items={[["MID",m.mid],["Volume",recordedAmount(m.volume,undefined,m.currency)],["Cost",recordedAmount(m.cost,undefined,m.currency)],["Net revenue",recordedAmount(m.netRevenue,undefined,m.currency)],["Commission",commissionShown(m,m.currency)],["Flags",m.flags.map(flagLabel).join(", ")||"None"]]}/>
                </DisclosureRow>)}
              </ul>
              <div className="hidden overflow-x-auto md:block">
              <Table data-testid="table-merchant-residuals">
                <TableHeader>
                  <TableRow>
                    <TableHead>Merchant</TableHead>
                    <TableHead>MID</TableHead>
                    {observationPeriod==="all"&&<TableHead>Month</TableHead>}
                    <TableHead className="text-right">Volume</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Net revenue</TableHead>
                    <TableHead>Agent</TableHead>
                    <TableHead className="text-right">Commission</TableHead>
                    <TableHead>Flags</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {residualsLoading ? (
                    <TableSkeleton rows={5} cols={9} />
                  ) : filteredMerchants.map((merchant) => (
                      <TableRow key={merchant.id} data-testid={`row-merchant-${merchant.id}`}>
                        <TableCell className="max-w-56 truncate font-medium" title={merchant.merchantName}>{merchant.merchantName}</TableCell>
                        <TableCell className="text-muted-foreground">{merchant.mid}</TableCell>
                        {observationPeriod==="all"&&<TableCell className="whitespace-nowrap">{monthLabel(merchant.month)}</TableCell>}
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.volume,undefined,merchant.currency)}<span className="flex justify-end"><ChangeIndicator value={merchant.volumeChange} /></span></TableCell>
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.revenue,undefined,merchant.currency)}<span className="flex justify-end"><ChangeIndicator value={merchant.revenueChange} /></span></TableCell>
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.cost,undefined,merchant.currency)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{recordedAmount(merchant.netRevenue,undefined,merchant.currency)}</TableCell>
                        <TableCell>{merchant.agentId==null?"No agent recorded":merchant.agent}</TableCell>
                        <TableCell className="text-right tabular-nums">{commissionShown(merchant,merchant.currency)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {merchant.flags.length > 0 ? (
                              merchant.flags.map((flag) => (
                                <Badge key={flag} variant={flag === "critical" ? "destructive" : "secondary"} className="text-xs">
                                  {flag === "critical" && <AlertTriangle className="w-3 h-3 mr-1" aria-hidden="true" />}{flagLabel(flag)}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">None</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
              </div></>}
            </CardContent>
          </Card>

          {/* ── MID DATA FRESHNESS PANEL: only once a merchant has an account number ── */}
          {(midStatsError||!!midStats?.totalMids)&&<Card data-testid="card-mid-stats-freshness">
            <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-primary" />
                <CardTitle className="text-base">Processing activity</CardTitle>
              </div>
              {midStats && midStats.latestFetch && (() => {
                const fetchDate = new Date(midStats.latestFetch);
                const hoursAgo = Math.round((Date.now() - fetchDate.getTime()) / 3600000);
                const isStale = hoursAgo > 26, age = formatAge(fetchDate);
                return (
                  <Badge
                    variant={isStale ? "destructive" : "secondary"}
                    className="flex items-center gap-1 text-xs"
                    data-testid="badge-mid-data-freshness"
                  >
                    {isStale ? <AlertCircle className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
                    {isStale
                      ? `Out of date: updated ${age} ago`
                      : `Updated ${age} ago`}
                  </Badge>
                );
              })()}
              {midStats && !midStats.latestFetch && !midStatsLoading && !midStatsError && (
                <Badge variant="outline" className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="badge-mid-data-never-synced">
                  <Clock className="w-3 h-3" /> No processor data yet
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {midStatsError ? <CrmDataState state="unavailable" message="Processing activity could not be loaded." onRetry={()=>void retryMidStats()}/> : midStatsLoading ? (
                <div className="flex gap-6">
                  <Skeleton className="h-12 w-32 rounded" />
                  <Skeleton className="h-12 w-32 rounded" />
                  <Skeleton className="h-12 w-32 rounded" />
                </div>
              ) : midStats && midStats.totalMids > 0 ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-6 text-sm">
                    <div data-testid="stat-total-mids">
                      <p className="text-muted-foreground text-xs">Merchant accounts</p>
                      <p className="text-2xl font-bold">{midStats.totalMids}</p>
                    </div>
                    <div data-testid="stat-active-mids">
                      <p className="text-muted-foreground text-xs">With recent data</p>
                      <p className="text-2xl font-bold text-green-600">{midStats.activeMids}</p>
                    </div>
                    <div data-testid="stat-pending-mids">
                      <p className="text-muted-foreground text-xs">No data yet</p>
                      <p className="text-2xl font-bold text-orange-500">{midStats.totalMids - midStats.activeMids}</p>
                    </div>
                  </div>
                  <details><summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium">Latest data for each account</summary>
                  <Table data-testid="table-mid-stats">
                    <TableHeader>
                      <TableRow>
                        <TableHead>MID</TableHead>
                        <TableHead>Merchant</TableHead>
                        <TableHead className="text-right">Latest volume</TableHead>
                        <TableHead className="text-right">Transactions</TableHead>
                        <TableHead className="text-right">Average ticket</TableHead>
                        <TableHead className="text-right">Effective rate</TableHead>
                        <TableHead className="text-right">Chargebacks</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {midStats.stats.map((s) => (
                        <TableRow key={s.midMasked ?? s.mid} data-testid={`row-mid-stat-${s.midMasked ?? s.mid}`}>
                          <TableCell className="font-mono text-xs">{s.midMasked ?? s.mid}</TableCell>
                          <TableCell className="text-muted-foreground">{s.merchantName ?? "—"}</TableCell>
                          <TableCell className="text-right">
                            {s.latestVolume != null
                              ? recordedAmount(s.latestVolume)
                              : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {s.latestTxCount != null ? s.latestTxCount.toLocaleString() : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {s.latestAvgTicket != null
                              ? recordedAmount(s.latestAvgTicket)
                              : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {s.latestEffectiveRate != null
                              ? `${parseFloat(s.latestEffectiveRate).toFixed(2)}%`
                              : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {s.latestChargebackCount != null ? (
                              <span className={s.latestChargebackCount > 0 ? "text-red-600 font-medium" : ""}>
                                {s.latestChargebackCount}
                              </span>
                            ) : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell>
                            {s.latestDate ? (
                              <Badge variant="outline" className="text-xs font-mono">
                                {s.latestDate}
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                <Clock className="w-3 h-3 mr-1" /> No data
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table></details>
                </div>
              ) : null}
            </CardContent>
          </Card>}

          <Card data-testid="card-agent-commissions">
            <CardHeader>
              <CardTitle className="text-base">Revenue by agent</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
              <Table data-testid="table-agent-commissions">
                <TableHeader>
                  <TableRow>
                    <TableHead>Agent</TableHead>
                    <TableHead className="text-right">Statement lines</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Commission</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {membership.isError || filters.issues.length>0 ? <TableRow><TableCell colSpan={4}>Agent totals could not be loaded.</TableCell></TableRow> : membership.isLoading ? (
                    <TableSkeleton rows={3} cols={4} />
                  ) : agentSummary.length > 0 ? (
                    agentSummary.map((agent) => (
                      <TableRow key={agent.agentId ?? "unattributed"} data-testid={`row-agent-${agent.agentId ?? "unattributed"}`}>
                        <TableCell className="font-medium">{agentName(agent)}                        </TableCell>
                        <TableCell className="text-right">{agent.observationCount} · {plural(agent.registeredMidCount,"account")}</TableCell>
                        <TableCell className="text-right">{recordedAmount(agent.revenue,undefined,currency)}</TableCell>
                        <TableCell className="text-right font-medium">{commissionShown(agent,currency)}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">No statement lines for this month and search.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>

          <PartnerRevenue data={membership.data?.observationPartners} isLoading={residualsLoading} currency={currency}
            isError={residualsError||(!residualsLoading&&!membership.data)}
            onRetry={()=>void membership.refetch()}
            provenance={`${periodName==="all months"?"All months":periodName}${searchQuery?` · search “${searchQuery}”`:""}`}/>
          </>}
        </TabsContent>

        {/* ── PAYOUTS TAB ─────────────────────────────────────────────────── */}
        <PayoutsTab defaultMonth={periodReady?(observationPeriod==="all"?latestStatementMonth:observationPeriod):undefined} waiting={!periodReady}/>

        {/* ── PROCESSOR STATEMENTS TAB: upload, check, and every statement so far ── */}
        <TabsContent value="reconcile" className="mt-0 space-y-6">
          {missingReview&&<p role="status">That statement is no longer available, or your account cannot open it.</p>}
          {selectedImportError && <CrmDataState state="unavailable" message="This statement could not be loaded." onRetry={()=>void retrySelectedImport()}/>}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {withoutCurrency.length>0&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm lg:col-span-3" data-testid="notice-no-currency">
              <p className="min-w-0 flex-1 basis-72">{withoutCurrency.length===1?"1 statement has":`${withoutCurrency.length} statements have`} no currency recorded, so {withoutCurrency.length===1?"its":"their"} amounts show no dollar sign.</p>
              <Button variant="outline" className="min-h-11" onClick={()=>setUsdChoice([])} data-testid="button-record-usd">Choose statements in US dollars</Button>
            </div>}
            {/* Upload Panel */}
            <Card className="lg:col-span-1" data-testid="card-upload">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Upload className="w-4 h-4 text-primary" />
                  Import a statement
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={e=>{e.preventDefault();upload();}} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="upload-month">Statement month</Label>
                    <Input
                      id="upload-month"
                      type="month"
                      value={uploadMonth}
                      onChange={e => setUploadMonth(e.target.value)}
                      data-testid="input-upload-month"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="upload-file">CSV file</Label>
                    <Input
                      id="upload-file"
                      type="file"
                      ref={fileRef}
                      accept=".csv,text/csv"
                      data-testid="input-upload-file"
                    />
                    <p className="text-xs text-muted-foreground">CSV from the processor with MID, merchant name, volume, gross residual and net residual.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="upload-currency">Currency</Label>
                    <select id="upload-currency" value={uploadCurrency} required onChange={e=>setUploadCurrency(e.target.value as "USD"|"unsure"|"")} data-testid="select-upload-currency"
                      className="block min-h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm"><option value="" disabled>Choose the currency</option><option value="USD">US dollars</option><option value="unsure">Not sure</option></select>
                    {uploadCurrency==="unsure"&&<p className="text-xs text-muted-foreground">Amounts will show no dollar sign until someone records the currency.</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="threshold-pct">Flag if off by (%)</Label>
                      <Input
                        id="threshold-pct"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={thresholdPct}
                        onChange={e => setThresholdPct(e.target.value)}
                        data-testid="input-threshold-pct"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="threshold-amt">Flag if off by (amount)</Label>
                      <Input
                        id="threshold-amt"
                        type="number"
                        min="0"
                        step="5"
                        value={thresholdAmt}
                        onChange={e => setThresholdAmt(e.target.value)}
                        data-testid="input-threshold-amt"
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={uploadMutation.isPending}
                    data-testid="button-upload-submit"
                  >
                    {uploadMutation.isPending ? "Reading file…" : "Upload statement"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Pending Imports List */}
            <Card className="lg:col-span-2" data-testid="card-pending-imports">
              <CardHeader>
                <CardTitle className="text-base">Statements to check</CardTitle>
              </CardHeader>
              <CardContent>
                {importsError ? <CrmDataState state="unavailable" message="Imported statements could not be loaded." onRetry={()=>void retryImports()}/> : importsLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
                  </div>
                ) : imports && imports.filter(i => i.status === "pending").length > 0 ? (
                  <div className="space-y-2" data-testid="list-pending-imports">
                    {imports.filter(i => i.status === "pending").map(imp => (
                      <button
                        type="button"
                        aria-pressed={selectedImportId === imp.id}
                        key={imp.id}
                        className={`flex w-full items-center justify-between p-3 text-left rounded-lg border cursor-pointer transition-colors ${selectedImportId === imp.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                        onClick={() => setSelectedImportId(imp.id)}
                        data-testid={`card-import-${imp.id}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate">{imp.fileName}</div>
                            <div className="text-xs text-muted-foreground">{monthLabel(imp.month)} · {plural(imp.totalRows,"line")} · {imp.matchedRows} matched{imp.flaggedRows ? ` · ${imp.flaggedRows} to check` : ""}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          <ImportStatusBadge status={imp.status} />
                          <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground" data-testid="text-no-pending">
                    <Upload className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">No statements are waiting. Upload one to start.</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Review Panel */}
          {selectedImportId && (
            <Card data-testid="card-review-panel">
              <CardHeader className="flex flex-row items-start justify-between gap-4 flex-wrap">
                <div>
                  <CardTitle className="text-base">
                    {selectedImportLoading ? <Skeleton className="h-5 w-48" /> : selectedImport?.fileName ?? "Statement"}
                  </CardTitle>
                  {selectedImport && (
                    <p className="text-sm text-muted-foreground mt-1">
                      {monthLabel(selectedImport.month)} · {selectedImport.matchedRows} matched · {selectedImport.unmatchedRows} to match
                    </p>
                  )}
                </div>
                {selectedImport && selectedImport.status === "pending" && (
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAsking({ kind: "delete", id: selectedImport.id })}
                      disabled={deleteMutation.isPending}
                      data-testid="button-reject-import"
                    >
                      <Trash2 className="w-4 h-4 mr-1" /> Delete statement
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setAsking({ kind: "confirm", id: selectedImport.id })}
                      disabled={confirmMutation.isPending}
                      data-testid="button-confirm-import"
                    >
                      <CheckCircle className="w-4 h-4 mr-1" />
                      {confirmMutation.isPending ? "Confirming…" : "Confirm statement"}
                    </Button>
                  </div>
                )}
                {selectedImport?.status === "confirmed" && (
                  <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0">
                    <CheckCircle className="w-3 h-3 mr-1" /> Confirmed {formatBusinessDate(selectedImport.confirmedAt,"")}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Summary KPIs */}
                {selectedImport && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Net residual</div>
                      <div className="font-bold text-lg">{recordedAmount(selectedImport.totalNetResidual,undefined,selectedImport.currency)}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Difference from expected</div>
                      <div className={`font-bold text-lg ${varianceTone(selectedImport.totalVariance)}`}>
                        {recordedAmount(selectedImport.totalVariance, "—", selectedImport.currency)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Matched accounts</div>
                      <div className="font-bold text-lg">{selectedImport.matchedRows}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Outside expected range</div>
                      <div className={`font-bold text-lg ${selectedImport.flaggedRows > 0 ? "text-orange-700 dark:text-orange-400" : ""}`}>{selectedImport.flaggedRows}</div>
                    </div>
                  </div>
                )}

                {/* Row tabs */}
                <Tabs value={reviewTab} onValueChange={v => setReviewTab(v as any)}>
                  <TabsList>
                    <TabsTrigger value="matched" data-testid="tab-matched">
                      Matched <Badge variant="secondary" className="ml-1.5 text-xs">{matchedRows.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="unmatched" data-testid="tab-unmatched">
                      Needs a match <Badge variant="secondary" className="ml-1.5 text-xs">{unmatchedRows.length}</Badge>
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="matched">
                    {selectedImportLoading ? (
                      <Table><TableBody><TableSkeleton rows={4} cols={7} /></TableBody></Table>
                    ) : matchedRows.length > 0 ? (
                      <MatchedLines rows={matchedRows} currency={selectedImport?.currency} />
                    ) : (
                      <div className="text-center py-8 text-muted-foreground text-sm">No matched accounts</div>
                    )}
                  </TabsContent>

                  <TabsContent value="unmatched">
                    {selectedImportLoading ? (
                      <Table><TableBody><TableSkeleton rows={4} cols={4} /></TableBody></Table>
                    ) : unmatchedRows.length > 0 ? (
                      <ul className="divide-y" data-testid="table-unmatched-rows">
                        {unmatchedRows.map(row => (
                          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm" data-testid={`row-unmatched-${row.id}`}>
                            <span className="min-w-0 flex-1 basis-40"><span className="block truncate font-medium">{row.merchantName || "Name not in file"}</span>
                              <span className="block text-xs text-muted-foreground">MID {row.mid} · volume {recordedAmount(row.volume, "not recorded", selectedImport?.currency)}</span></span>
                            <span className="font-medium tabular-nums">{recordedAmount(row.netResidual, undefined, selectedImport?.currency)}</span>
                            {selectedImport?.status === "pending" && <Button variant="outline" className="min-h-11" aria-label={`Link ${row.merchantName || row.mid} to a merchant`}
                              onClick={() => { setLinkRow(row); setSelectedDealId(null); setDealSearch(""); }} data-testid={`button-link-${row.id}`}>Link to a merchant</Button>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-center py-8 text-sm text-muted-foreground flex items-center justify-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-600" aria-hidden="true" /> {selectedImport?.rows?.length ? "Every line is matched" : "This statement has no lines"}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          )}

          <Card id="all-statements" className="scroll-mt-4" data-testid="card-history">
            <CardHeader className="pb-2"><CardTitle className="text-base">All statements{imports&&!importsError&&<span className="ml-2 text-sm font-normal text-muted-foreground">{imports.length}</span>}</CardTitle></CardHeader>
            <CardContent>
              {importsError ? <CrmDataState state="unavailable" message="Imported statements could not be loaded." onRetry={()=>void retryImports()}/> : importsLoading ? <Skeleton className="h-32 w-full" />
                : !imports?.length ? <p className="py-6 text-sm text-muted-foreground" data-testid="text-no-history">No statements yet. Upload the first one above.</p>
                : <ul className="divide-y" data-testid="table-history">
                  {imports.map(imp => <ImportHistoryRow key={imp.id} imp={imp} onReimport={month => { setUploadMonth(month); document.getElementById("upload-month")?.focus(); }}
                    onCurrency={chosen => { if (isUsd(chosen.currency)) setClearingUsd(chosen); else setUsdChoice([chosen.id]); }}
                    onOverlap={chosen => chosen.overlapQuestion && setOverlap({ id: chosen.id, confirming: false, question: chosen.overlapQuestion })} />)}
                </ul>}
            </CardContent>
          </Card>
        </TabsContent>

      <ConfirmDialog open={!!asking} testId="dialog-statement" onClose={() => setAsking(null)}
        title={asking?.kind === "delete" ? "Delete this statement?" : asking?.kind === "upload" ? "Upload the same file again?" : "Confirm this statement?"}
        description={asking?.kind === "delete" ? "Its lines are removed and nothing is counted. You can import the file again."
          : asking?.kind === "upload" ? `${asking.reason} Uploading it again can count the same money twice.`
          : `${plural(matchedRows.length, "matched line")} will be counted as revenue for ${monthLabel(selectedImport?.month)}. ${unmatchedRows.length ? `${plural(unmatchedRows.length, "line")} without a match will be left out and cannot be linked afterwards. ` : ""}You cannot undo this.`}
        confirmLabel={asking?.kind === "delete" ? "Delete statement" : asking?.kind === "upload" ? "Upload again" : "Confirm statement"}
        destructive={asking?.kind !== "confirm"} busy={confirmMutation.isPending || deleteMutation.isPending || uploadMutation.isPending}
        onConfirm={() => { if (asking?.kind === "delete") deleteMutation.mutate(asking.id); else if (asking?.kind === "upload") upload(true); else if (asking) confirmMutation.mutate({ id: asking.id }); }} />

      <StatementOverlapDialog question={overlap?.question ?? null} busy={confirmMutation.isPending || overlapMutation.isPending} onClose={() => setOverlap(null)}
        onConfirm={answer => { if (!overlap) return; if (overlap.confirming) confirmMutation.mutate({ id: overlap.id, answer }); else overlapMutation.mutate({ id: overlap.id, answer }); }} />

      <ConfirmDialog open={usdChoice !== null} testId="dialog-record-usd" title="Which statements are in US dollars?" onClose={() => setUsdChoice(null)}
        description="Tick only the ones you have checked. Their amounts, payouts and earnings will show a dollar sign. You can take it back in the list of all statements."
        confirmLabel={usdChoice?.length ? `Record ${plural(usdChoice.length, "statement")} as US dollars` : "Record as US dollars"} disabled={!usdChoice?.length}
        busy={currencyMutation.isPending} onConfirm={() => usdChoice && currencyMutation.mutate({ ids: usdChoice, currency: "USD" })}>
        <ul className="max-h-[45vh] divide-y overflow-y-auto rounded-md border px-3 text-sm" aria-label="Statements with no currency recorded">
          {withoutCurrency.map(imp => <li key={imp.id}><label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
            <Checkbox checked={!!usdChoice?.includes(imp.id)} data-testid={`check-usd-${imp.id}`}
              onCheckedChange={ticked => setUsdChoice(chosen => ticked ? [...(chosen ?? []), imp.id] : (chosen ?? []).filter(id => id !== imp.id))} />
            <span className="min-w-0 flex-1"><span className="block font-medium">{monthLabel(imp.month)}</span><span className="block break-words text-xs text-muted-foreground">{imp.fileName}</span></span>
            <span className="shrink-0 tabular-nums">{recordedAmount(imp.totalNetResidual)}</span></label></li>)}
        </ul>
      </ConfirmDialog>
      <ConfirmDialog open={!!clearingUsd} testId="dialog-clear-usd" title="Remove the US dollar mark?" onClose={() => setClearingUsd(null)}
        description={`The ${monthLabel(clearingUsd?.month)} statement (${clearingUsd?.fileName ?? "file name not recorded"}) goes back to no currency recorded, and its amounts lose the dollar sign. The amounts themselves do not change.`}
        confirmLabel="Remove the mark" busy={currencyMutation.isPending} onConfirm={() => clearingUsd && currencyMutation.mutate({ ids: [clearingUsd.id], currency: null })} />

      <Dialog open={!!linkRow} onOpenChange={(open) => { if (!open) { setLinkRow(null); setSelectedDealId(null); setDealSearch(""); } }}>
        <DialogContent data-testid="dialog-link-merchant" className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Link account to a merchant</DialogTitle>
            <DialogDescription>
              Choose the deal that account <span className="font-mono text-foreground">{linkRow?.mid}</span> belongs to. Its agent gets the credit when the statement is confirmed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Input
              autoFocus
              placeholder="Merchant name, MID or deal number"
              aria-label="Search deals"
              value={dealSearch}
              onChange={(e) => setDealSearch(e.target.value)}
              data-testid="input-deal-search"
            />
            <div className="border rounded-md max-h-72 overflow-y-auto">
              {(() => {
                if (dealsError) return <p role="alert" className="p-4 text-sm">Deals could not be loaded. Close this and try again.</p>;
                if (!dealsResp) return <p role="status" className="p-4 text-sm text-muted-foreground">Loading deals…</p>;
                const allDeals = dealsResp.data || [];
                const q = dealSearch.trim().toLowerCase();
                const results = allDeals
                  .map(d => {
                    const name = d.linkedCompanyName || d.companyName || d.contactName || d.name || `Deal ${d.id}`;
                    return { ...d, _name: name };
                  })
                  .filter(d => {
                    if (!q) return true;
                    return (
                      d._name.toLowerCase().includes(q) ||
                      String(d.id).includes(q) ||
                      (d.mid || "").toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 50);

                if (results.length === 0) {
                  return <div className="p-4 text-sm text-muted-foreground text-center" data-testid="text-no-deals">No deals match your search.</div>;
                }

                return (
                  <ul className="divide-y">
                    {results.map(d => (
                      <li key={d.id}>
                        <button
                          type="button"
                          aria-pressed={selectedDealId === d.id}
                          onClick={() => setSelectedDealId(d.id)}
                          className={`w-full text-left px-3 py-2 hover-elevate active-elevate-2 ${selectedDealId === d.id ? "bg-primary/10" : ""}`}
                          data-testid={`option-deal-${d.id}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{d._name}</div>
                              <div className="text-xs text-muted-foreground">
                                Deal {d.id} · {d.stage}
                                {d.mid ? <> · MID <span className="font-mono">{d.mid}</span></> : ""}
                              </div>
                            </div>
                            {d.estimatedNetProfitMonthly && (
                              <div className="text-xs text-muted-foreground whitespace-nowrap">
                                Expected {recordedAmount(d.estimatedNetProfitMonthly)} a month
                              </div>
                            )}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                );
              })()}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkRow(null)} data-testid="button-cancel-link">Cancel</Button>
            <Button
              onClick={() => {
                if (linkRow && selectedDealId) {
                  linkMatchMutation.mutate({ rowId: linkRow.id, dealId: selectedDealId });
                }
              }}
              disabled={!selectedDealId || linkMatchMutation.isPending}
              data-testid="button-confirm-link"
            >
              {linkMatchMutation.isPending ? "Linking…" : "Link to this deal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** With no agent on the line there is no commission to state; the stored 0 is only a placeholder. */
const commissionShown=(r:{agentId?:number|null;agentCommission:number|null},currency?:string|null)=>recordedAmount(r.agentId==null?null:r.agentCommission,undefined,currency);
const agentName=(a:{agentId:number|null;agentLabel:string})=>a.agentId===null?"No agent recorded":a.agentLabel==="Captured agent label unavailable"?"Agent name not recorded":a.agentLabel;

/** Line-by-line review stays one click away; a saved link to a line opens it. */
function FinanceReviewDisclosure({open,period}:{open:boolean;period:string}){
  return <details className="rounded-xl border bg-card" open={open||undefined} data-testid="finance-review-disclosure">
    <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Reviewed statement lines and where revenue came from</summary>
    <div className="border-t p-4">{period==="all"?<p className="text-sm text-muted-foreground">Choose one month above to see its reviewed lines.</p>:<FinanceReviewPanel period={period}/>}</div>
  </details>;
}

/** Opens on `defaultMonth`, the month the Revenue tab shows, until the reader chooses another. */
export function PayoutsTab({defaultMonth,waiting=false}:{defaultMonth?:string;waiting?:boolean}={}) {
  const [selectedMonth,setSelectedMonth]=useUrlParam("payoutMonth",defaultMonth??(businessDayKey(new Date())??new Date().toISOString()).slice(0,7),v=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)?v:undefined);
  const [statusFilter,setStatusFilter]=useUrlParam("payoutStatus","all",v=>["all","pending","approved","paid"].includes(v)?v:undefined);
  const { toast } = useToast();

  const { data: payoutRead, isLoading, isError, refetch } = useQuery<{
    rows:AgentPayout[];groups:Array<{period:string;rowIds:number[];totalAgent:string|null;totalGross:string|null;currency?:string|null}>;
    read:{asOf:string;snapshotIdentity:string;population:string;source:string;completeness:string;filters:{month:string|null;status:string|null}};
  }>({
    queryKey: ["/api/payouts", { month: selectedMonth, status: statusFilter,read:"1" }],
    enabled: !waiting,
    queryFn: async ({signal}) => {
      const params = new URLSearchParams();
      params.set("read","1");
      if (selectedMonth) params.set("month", selectedMonth);
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/payouts?${params}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Failed to load payouts");
      const data=await res.json();
      if(!Array.isArray(data?.rows)||!Array.isArray(data?.groups)||!data?.read?.snapshotIdentity||
        !Number.isFinite(Date.parse(data?.read?.asOf))||data.read.population!=="administrative_global_ledger"||
        data.read.completeness!=="complete_returned_ledger_rows"||
        data.read.filters?.month!==(selectedMonth||null)||data.read.filters?.status!==(statusFilter==="all"?null:statusFilter))
        throw new Error("Payouts could not be checked");
      return data;
    },
  });
  const payouts=payoutRead?.rows??[];

  const generateMutation = useMutation({
    mutationFn: async (month: string) => {
      const res = await apiRequest("POST", `/api/payouts/generate/${month}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(`${res.status}: ${JSON.stringify(err)}`);
      }
      return res.json();
    },
    onSuccess: (data) => {
      // The server also returns payouts it left alone because they are approved or paid.
      const waiting = (data.rows as AgentPayout[]).filter(row => row.status === "pending").length;
      const monthCurrency = payoutRead?.groups.find(group => group.period === selectedMonth)?.currency;
      const changed = (data.rows as Array<AgentPayout & { statementShare?: string }>).filter(row => row.statementShare !== undefined);
      if (changed.length) toast({ title: `${plural(changed.length, "decided payout")} no longer ${changed.length === 1 ? "matches" : "match"} the statements`, description: `${changed.slice(0, 3).map(row => `Paid out ${amountWithNote(row.agentShare, monthCurrency)}, statements now give ${amountWithNote(row.statementShare, monthCurrency)}`).join(". ")}. Decided payouts are not changed, so settle the difference yourself.`, variant: "destructive" });
      else toast(waiting > 0
        ? { title: "Payouts created", description: `${plural(waiting,"agent payout")} for ${monthLabel(selectedMonth)}, ready to approve.` }
        : { title: "No payouts to create", description: `${monthLabel(selectedMonth)} has no confirmed statement line with both a deal and an agent, or its payouts are already approved.` });
      refetch();
    },
    onError: (err: Error) => toast({ title: "Payouts not created", description: plainError(err), variant: "destructive" }),
  });

  const approveMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/payouts/${id}/approve`);
      return res.json();
    },
    onSuccess: () => { toast({ title: "Payout approved" }); refetch(); },
    onError: (err: Error) => toast({ title: "Payout not approved", description: plainError(err), variant: "destructive" }),
  });

  const markPaidMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/payouts/${id}/mark-paid`);
      return res.json();
    },
    onSuccess: () => { setPaying(null); toast({ title: "Payout marked paid",description:"This records your decision. It does not send money." }); refetch(); },
    onError: (err: Error) => { setPaying(null); toast({ title: "Payout not marked paid", description: plainError(err), variant: "destructive" }); },
  });

  const viewer = useAuth().user, isAdmin = viewer?.role === "admin";
  const [paying, setPaying] = useState<AgentPayout | null>(null);
  const byPeriod=(payoutRead?.groups??[]).map(group=>[group.period,{
    rows:payouts.filter(row=>group.rowIds.includes(row.id)),totalAgent:group.totalAgent,totalGross:group.totalGross,currency:group.currency,
  }] as const);

  return (
    <TabsContent value="payouts" className="space-y-6" data-testid="tab-content-payouts">
      {isError && <CrmDataState state="unavailable" message="Payouts could not be loaded. Try again before approving or paying anyone." onRetry={()=>void refetch()}/>}
      <details className="text-xs text-muted-foreground"><summary className="min-h-8 cursor-pointer font-medium">How payouts work</summary>
        <p>Confirm a statement first, then create payouts for that month, approve them, and mark them paid once the money has been sent. This screen records decisions; it does not send money. {CURRENCY_NOTE} The merchant search on the Revenue tab does not change this list.</p>
        {payoutRead&&!isError&&<p>Data as of {formatBusinessDateTime(payoutRead.read.asOf)}.</p>}
      </details>

      {/* Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Banknote className="w-4 h-4 text-primary" />
            Agent payouts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="payout-month">Month</Label>
              <Input
                id="payout-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-11 w-44"
                data-testid="input-payout-month"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-status">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger id="payout-status" className="min-h-11 w-36" data-testid="select-payout-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isAdmin && <Button
              onClick={() => generateMutation.mutate(selectedMonth)}
              disabled={generateMutation.isPending}
              className="min-h-11"
              data-testid="button-generate-payouts"
            >
              {generateMutation.isPending ? "Creating…" : "Create payouts"}
            </Button>}
          </div>
        </CardContent>
      </Card>

      {/* Payout table */}
      {isLoading||waiting ? (
        <Card><CardContent className="p-6 space-y-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
        </CardContent></Card>
      ) : isError||!payoutRead ? null : payouts.length === 0 ? (
        <Card><CardContent className="py-12 text-center">
          <Banknote className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground" data-testid="text-no-payouts">
            No payouts recorded for {monthLabel(selectedMonth)}{statusFilter==="all"?"":` that are ${statusFilter}`}.
          </p>
        </CardContent></Card>
      ) : (
        <div className="space-y-6">
          {byPeriod.map(([period, group]) => (
            <Card key={period} data-testid={`card-payout-period-${period}`}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="text-sm font-semibold">{monthLabel(period)}</CardTitle>
                  <div className="flex gap-4 text-xs text-muted-foreground">
                    <span>Gross: <strong className="text-foreground">{recordedAmount(group.totalGross,undefined,group.currency)}</strong></span>
                    <span>Agent share: <strong className="text-green-600">{recordedAmount(group.totalAgent,undefined,group.currency)}</strong></span>
                    <span>{plural(group.rows.length,"payout")}</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table data-testid={`table-payouts-${period}`}>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Agent</TableHead>
                        <TableHead className="text-right">Gross residual</TableHead>
                        <TableHead className="text-right">Agent share</TableHead>
                        <TableHead className="text-right">Partner share</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Paid on</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.rows.map((payout) => (
                        <TableRow key={payout.id} data-testid={`row-payout-${payout.id}`}>
                          <TableCell className="font-medium">{payout.agentName||"Name not recorded"}</TableCell>
                          <TableCell className="text-right">{recordedAmount(payout.grossResidual,undefined,payout.currency)}</TableCell>
                          <TableCell className="text-right font-semibold text-green-600 dark:text-green-400">
                            {recordedAmount(payout.agentShare,undefined,payout.currency)}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {parseFloat(payout.partnerShare || "0") > 0
                              ? recordedAmount(payout.partnerShare,undefined,payout.currency)
                              : <span className="text-xs">—</span>}
                          </TableCell>
                          <TableCell><PayoutStatusBadge status={payout.status} /></TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {payout.paidAt
                              ? formatBusinessDate(payout.paidAt)
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              {payout.status !== "paid" && payout.agentUserId === viewer?.id && <span className="text-xs text-muted-foreground">Yours. Someone else must {payout.status === "approved" ? "mark it paid" : "approve it"}.</span>}
                              {payout.status === "pending" && payout.agentUserId !== viewer?.id && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-9 text-xs"
                                  onClick={() => approveMutation.mutate(payout.id)}
                                  disabled={approveMutation.isPending}
                                  data-testid={`button-approve-${payout.id}`}
                                >
                                  Approve
                                </Button>
                              )}
                              {payout.status === "approved" && payout.agentUserId !== viewer?.id && (
                                <Button
                                  size="sm"
                                  className="min-h-9 text-xs"
                                  onClick={() => setPaying(payout)}
                                  disabled={markPaidMutation.isPending}
                                  data-testid={`button-mark-paid-${payout.id}`}
                                >
                                  Mark paid
                                </Button>
                              )}
                              {payout.status === "paid" && (
                                <span className="text-xs text-muted-foreground">Marked paid</span>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <ConfirmDialog open={!!paying} testId="dialog-mark-paid" title="Mark this payout paid?" onClose={() => setPaying(null)}
        description={`${paying?.agentName || "This agent"}: ${recordedAmount(paying?.agentShare,undefined,paying?.currency)} for ${monthLabel(paying?.periodMonth)}. Do this after the money has been sent. It cannot be undone here.`}
        confirmLabel="Mark paid" busy={markPaidMutation.isPending} onConfirm={() => paying && markPaidMutation.mutate(paying.id)} />
    </TabsContent>
  );
}

function PayoutStatusBadge({ status }: { status: string }) {
  if (status === "paid") return <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0"><Banknote className="w-3 h-3 mr-1" />Paid</Badge>;
  if (status === "approved") return <Badge className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-0"><CheckCircle className="w-3 h-3 mr-1" />Approved</Badge>;
  return <Badge variant="secondary" className="text-xs"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
}
