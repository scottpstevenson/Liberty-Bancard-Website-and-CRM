import {useUrlParam} from "@/hooks/use-url-param";
import {useReviewTarget} from "@/hooks/use-review-target";
import {FinanceReviewPanel} from "@/components/crm/FinanceReviewPanel";
import { useState, useMemo, useRef } from "react";
import { businessDayKey, formatBusinessDateTime } from "@shared/business-time";
import { formatAge, formatBusinessDate, plural } from "@shared/crm-format";
import { CURRENCY_NOTE, centsAmount, monthLabel, recordedAmount, recordedFigure } from "@/lib/recorded-amount";
import { plainError } from "@/lib/report-error";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSearch, useLocation } from "wouter";
import { financeWorkspaceUrl, financeContextKeys, selectValue, safeParams, safeContextKeys, destinationUrl, revenueViews,revenueFilterState,revenueFilterUrl,revenueFilterKeys,preserveRevenueFilters } from "@/lib/crm-destination-state";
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
  flags: string[];
}

interface ResidualImport {
  id: number;
  month: string;
  fileName: string;
  status: string;
  importedBy: string;
  totalRows: number;
  matchedRows: number;
  unmatchedRows: number;
  flaggedRows: number;
  totalGrossResidual: string;
  totalNetResidual: string;
  totalVariance: string;
  varianceThresholdPct: number;
  varianceThresholdAmt: number;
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
  volume: string;
  grossResidual: string;
  netResidual: string;
  expectedResidual: string;
  variance: string;
  variancePct: string;
  varianceStatus: string;
  isMatched: boolean;
  matchedDealId: number | null;
  agentId: number | null;
  agentName: string | null;
}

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

function VarianceBadge({ status }: { status: string }) {
  if (status === "in_range") return <Badge variant="secondary" className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">In Range</Badge>;
  if (status === "under") return <Badge variant="destructive" className="text-xs">Under</Badge>;
  if (status === "over") return <Badge className="text-xs bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400 border-0">Over</Badge>;
  return <Badge variant="secondary" className="text-xs">{status}</Badge>;
}

function ImportStatusBadge({ status }: { status: string }) {
  if (status === "confirmed") return <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0"><CheckCircle className="w-3 h-3 mr-1" />Confirmed</Badge>;
  if (status === "pending") return <Badge variant="secondary" className="text-xs"><Clock className="w-3 h-3 mr-1" />Pending Review</Badge>;
  if (status === "rejected") return <Badge variant="destructive" className="text-xs"><XCircle className="w-3 h-3 mr-1" />Rejected</Badge>;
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

function ByPartnerTab({data,isLoading,isError,onRetry,provenance}:{
  data?:ResidualPartnerObservations;isLoading:boolean;isError:boolean;onRetry:()=>void;provenance:string;
}) {
  const rows=data?.rows??[];

  return (
    <TabsContent value="by-partner" className="space-y-4" data-testid="tab-content-by-partner">
      {isError && <CrmDataState state="unavailable" message="Partner residuals could not be loaded. Try again before using these figures." onRetry={onRetry}/>}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            Residuals by partner
          </CardTitle>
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
                    <TableHead>Partner Organization</TableHead>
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
                      <TableCell className="text-right">{recordedAmount(row.totalGrossResidual)}</TableCell>
                      <TableCell className="text-right font-semibold text-foreground">{recordedAmount(row.totalNetResidual)}</TableCell>
                       <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400">{recordedAmount(row.totalPartnerCommission)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </TabsContent>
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
}

// ---------------------------------------------------------------------------
// Import History Row — lazy fetches detail when expanded
// ---------------------------------------------------------------------------
function ImportHistoryRow({ imp, onReimport }: { imp: ResidualImport; onReimport: (month: string) => void }) {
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

  const uploadedDate = formatBusinessDate(imp.createdAt, "—");

  return (
    <>
      <TableRow
        className="cursor-pointer hover:bg-muted/30"
        onClick={() => setExpanded(v => !v)}
        data-testid={`row-history-${imp.id}`}
      >
        <TableCell className="w-8 pr-0">
          <ChevronRight className={`w-4 h-4 text-muted-foreground transition-transform duration-150 ${expanded ? "rotate-90" : ""}`} />
        </TableCell>
        <TableCell className="text-sm text-muted-foreground whitespace-nowrap" title={formatBusinessDateTime(imp.createdAt)}>
          <div className="font-medium text-foreground">{uploadedDate}</div>
                  </TableCell>
        <TableCell className="font-medium">{monthLabel(imp.month)}</TableCell>
        <TableCell className="text-sm text-muted-foreground max-w-[180px] truncate" title={imp.fileName}>{imp.fileName}</TableCell>
        <TableCell className="text-right">{imp.totalRows}</TableCell>
        <TableCell className="text-right">{recordedAmount(imp.totalGrossResidual)}</TableCell>
        <TableCell className="text-right font-medium">{recordedAmount(imp.totalNetResidual)}</TableCell>
        <TableCell>
          <div className="flex flex-col gap-1">
            <ImportStatusBadge status={imp.status} />
            {reconError && <CrmDataState state="unavailable" message="The line check could not be loaded." onRetry={()=>void retryRecon()}/>}
            {imp.status==="confirmed" && reconLoading && <p role="status">Checking lines…</p>}
            {!reconError && recon && (
              <Badge
                variant="outline"
                className={`text-xs whitespace-nowrap ${recon.reconciled ? "border-green-400 text-green-700 dark:text-green-400" : "border-amber-400 text-amber-700 dark:text-amber-400"}`}
                data-testid={`badge-reconciliation-${imp.id}`}
              >
                {recon.reconciled
                  ? `All ${plural(recon.dbRowCount,"line")} saved`
                  : `${recon.dbRowCount} of ${plural(recon.csvRowCount,"line")} saved`}
              </Badge>
            )}
          </div>
        </TableCell>
        <TableCell className="text-sm text-muted-foreground">{imp.importedBy || "—"}</TableCell>
        <TableCell>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-9 text-xs gap-1"
            onClick={e => { e.stopPropagation(); onReimport(imp.month); }}
            data-testid={`button-reimport-${imp.id}`}
          >
            <RefreshCw className="w-3 h-3" /> Re-import
          </Button>
        </TableCell>
      </TableRow>

      {expanded && (
        <TableRow data-testid={`row-history-detail-${imp.id}`}>
          <TableCell colSpan={10} className="p-0 border-b bg-muted/10">
            <div className="px-6 py-4 space-y-4">
              {detailError ? <CrmDataState state="unavailable" message="The lines in this import could not be loaded." onRetry={()=>void retryDetail()}/> : detailLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : (
                <>
                  {/* Matched merchants */}
                  {matchedDetailRows.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3 text-green-600" />
                        Matched merchants ({matchedDetailRows.length})
                      </p>
                      <div className="rounded border overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/50">
                              <TableHead className="text-xs h-8">Merchant</TableHead>
                              <TableHead className="text-xs h-8">MID</TableHead>
                              <TableHead className="text-xs h-8 text-right">Gross</TableHead>
                              <TableHead className="text-xs h-8 text-right">Net</TableHead>
                              <TableHead className="text-xs h-8">Agent</TableHead>
                              <TableHead className="text-xs h-8">Variance</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {matchedDetailRows.map(row => (
                              <TableRow key={row.id} className="h-8">
                                <TableCell className="text-xs py-1">{row.merchantName || "—"}</TableCell>
                                <TableCell className="text-xs py-1 font-mono">{row.mid}</TableCell>
                                <TableCell className="text-xs py-1 text-right">{recordedAmount(row.grossResidual)}</TableCell>
                                <TableCell className="text-xs py-1 text-right">{recordedAmount(row.netResidual)}</TableCell>
                                <TableCell className="text-xs py-1">{row.agentName || "—"}</TableCell>
                                <TableCell className="text-xs py-1"><VarianceBadge status={row.varianceStatus} /></TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  )}

                  {/* Unmatched / error rows */}
                  {unmatchedDetailRows.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-2 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        Lines that need a match ({unmatchedDetailRows.length})
                      </p>
                      <div className="rounded border border-red-200 dark:border-red-800 overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-red-50 dark:bg-red-950/30">
                              <TableHead className="text-xs h-8">MID</TableHead>
                              <TableHead className="text-xs h-8">Name in file</TableHead>
                              <TableHead className="text-xs h-8 text-right">Gross</TableHead>
                              <TableHead className="text-xs h-8 text-right">Net</TableHead>
                              <TableHead className="text-xs h-8">Reason</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {unmatchedDetailRows.map(row => (
                              <TableRow key={row.id} className="bg-red-50/50 dark:bg-red-950/10 h-8">
                                <TableCell className="text-xs py-1 font-mono text-red-700 dark:text-red-400">{row.mid}</TableCell>
                                <TableCell className="text-xs py-1">{row.merchantName || "—"}</TableCell>
                                <TableCell className="text-xs py-1 text-right">{recordedAmount(row.grossResidual)}</TableCell>
                                <TableCell className="text-xs py-1 text-right">{recordedAmount(row.netResidual)}</TableCell>
                                <TableCell className="text-xs py-1 text-red-600 dark:text-red-400">
                                  {row.agentId ? "No agent assigned" : "This account number is not linked to a merchant"}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  )}

                  {matchedDetailRows.length === 0 && unmatchedDetailRows.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-2">This import has no lines.</p>
                  )}
                </>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

type ResidualScope={observationPartners:ResidualPartnerObservations;observationPayees:ResidualPayeeObservation[];parents:Array<{id:number;companyName:string|null;firstName:string;lastName:string}>;residualIds:number[];observations:MerchantResidual[];observationSeries:Array<{month:string;totalRevenue:number|null}>;observationSummary:{revenue:number|null;netRevenue?:number|null;averageRevenuePerRegisteredMid:number|null;registeredMidCount:number;period:string;currency:string;source:string;nativeExecution:string};asOf:string;completeness:string;snapshotIdentity:string};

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
  const activeTab=view.value;
  const setActiveTab=(next:string)=>{
    if(!revenueViews.includes(next as typeof activeTab))return;
    const params=safeParams(search,[...safeContextKeys,...revenueFilterKeys,...financeContextKeys]);
    preserveRevenueFilters(search,params);
    params.set("tab","financial");params.set("financialTab","revenue");params.set("revenueView",next);
    navigate(financeWorkspaceUrl(params.toString(),window.location.hash,"revenue"));
  };
  const filters=revenueFilterState(search);
  // The page opens on the current business month. "All months" is an explicit choice, kept in the address.
  const selection=new URLSearchParams(search),reviewPeriod=selection.get("reviewPeriod");
  const currentMonth=(businessDayKey(new Date()) ?? new Date().toISOString()).slice(0,7);
  const searchQuery=filters.query,groupFilterParentId=filters.parentContactId;
  const observationPeriod=selection.has("revenuePeriod") ? filters.period
    : reviewPeriod && /^20\d{2}-(0[1-9]|1[0-2])$/.test(reviewPeriod) ? reviewPeriod : currentMonth;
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
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const membership=useQuery<ResidualScope>({
    queryKey:["/api/revenue/residual-group-scope",{parentId:groupFilterParentId,search:searchQuery,period:observationPeriod,issues:filters.issues}],
    enabled:filters.issues.length===0,
    queryFn:({signal})=>readResidualScope({parentId:groupFilterParentId,search:searchQuery,period:observationPeriod},signal),staleTime:0,
  });
  const trend=useQuery<ResidualScope>({
    queryKey:["/api/revenue/residual-group-scope",{parentId:groupFilterParentId,search:searchQuery,period:"all",issues:filters.issues}],
    enabled:filters.issues.length===0&&activeTab==="dashboard",
    queryFn:({signal})=>readResidualScope({parentId:groupFilterParentId,search:searchQuery,period:"all"},signal),staleTime:0,
  });
  const reviewed=useQuery<ReviewTotals>({
    queryKey:["/api/finance-review?period="+observationPeriod],enabled:activeTab==="dashboard"&&observationPeriod!=="all",
  });
  const parentAccountsList=membership.data?.parents ?? [];
  const groupResidualIds=useMemo(()=>groupFilterParentId && membership.data && !membership.isError ?
    new Set(membership.data.residualIds) : null,[groupFilterParentId,membership.data,membership.isError]);

  const merchantResiduals=membership.data?.observations;
  const residualsLoading=membership.isLoading;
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

  const { data: imports, isLoading: importsLoading, isError: importsError, refetch: retryImports } = useQuery<ResidualImport[]>({
    queryKey: ["/api/residuals/imports"],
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
        throw new Error(`${res.status}: ${JSON.stringify(err)}`);
      }
      return res.json() as Promise<ResidualImport>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      setSelectedImportId(data.id);
      toast({ title: "File imported successfully", description: `${data.totalRows} rows parsed. ${data.matchedRows} matched, ${data.unmatchedRows} unmatched.` });
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (err: Error) => toast({ title: "Import failed", description: plainError(err), variant: "destructive" }),
  });

  const confirmMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/residuals/imports/${id}/confirm`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports", selectedImportId] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-residuals"] });
      toast({ title: "Reconciliation confirmed", description: "Revenue is counted for each merchant and agent." });
    },
    onError: (err: Error) => toast({ title: "Confirmation failed", description: plainError(err), variant: "destructive" }),
  });

  const { data: dealsResp } = useQuery<{ data: Array<{ id: number; companyId: number | null; mid: string | null; stage: string; estimatedNetProfitMonthly: string | null }> }>({
    queryKey: ["/api/deals", { limit: 500 }],
    queryFn: async () => {
      const res = await fetch("/api/deals?limit=500", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load deals");
      return res.json();
    },
    enabled: !!linkRow,
  });

  const { data: companies } = useQuery<Array<{ id: number; legalName: string; dba: string | null }>>({
    queryKey: ["/api/companies"],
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
      toast({ title: "MID linked", description: "Row moved to matched and variance recomputed." });
      setLinkRow(null);
      setSelectedDealId(null);
      setDealSearch("");
    },
    onError: (err: Error) => toast({ title: "Link failed", description: plainError(err), variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/residuals/imports/${id}`);
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/residuals/imports"] });
      if (selectedImportId === id) setSelectedImportId(null);
      toast({ title: "Import deleted" });
    },
    onError: (err: Error) => toast({ title: "Delete failed", description: plainError(err), variant: "destructive" }),
  });

  const handleUpload = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return toast({ title: "Please select a file", variant: "destructive" });
    const fd = new FormData();
    fd.append("file", file);
    fd.append("month", uploadMonth);
    fd.append("varianceThresholdPct", thresholdPct);
    fd.append("varianceThresholdAmt", thresholdAmt);
    uploadMutation.mutate(fd);
  };

  const last6Months = trend.data?.observationSeries.slice(-6)??[];
  const maxRevenue = last6Months.reduce((m,r)=>Math.max(m,Math.abs(r.totalRevenue??0)),0);
  const summary = residualsError?undefined:membership.data?.observationSummary;
  const hasData = !!merchantResiduals?.length;
  const periodName = observationPeriod==="all" ? "all months" : monthLabel(observationPeriod);
  const monthImports = importsError ? [] : (imports??[]).filter(i=>i.month===observationPeriod);
  const waitingImports = monthImports.filter(i=>i.status==="pending");
  const latestMonth = trend.data?.observationSeries.map(p=>p.month).filter(m=>m!==observationPeriod).at(-1);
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
  const flaggedMatchedRows = matchedRows.filter(r => r.varianceStatus !== "in_range");

  return (
    <div className="space-y-6" data-testid="page-residual-revenue">
      {view.issues.length>0 && <p role="status" className="border rounded p-3 text-sm">{view.issues[0].reason}</p>}
      {filters.issues.length>0 && <CrmDataState state="unavailable" message="This link has a filter that is not valid. Choose a month or clear the search to continue."/>}

        {/* ── REVENUE ───────────────────────────────────────────────────── */}
        <TabsContent value="dashboard" className="mt-0 space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-4" aria-labelledby="finance-lead-title" data-testid="finance-lead">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="finance-lead-title" className="text-lg font-semibold">Revenue for {periodName}</h2>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label htmlFor="residual-recorded-period" className="sr-only">Month</Label>
                  <Input id="residual-recorded-period" type="month" value={observationPeriod==="all"?"":observationPeriod}
                    onChange={e=>{if(e.target.value)setFilters({period:e.target.value})}} className="min-h-11 w-44"/>
                </div>
                <Button variant="outline" className="min-h-11" aria-pressed={observationPeriod==="all"} data-testid="button-all-months"
                  onClick={()=>setFilters({period:observationPeriod==="all"?currentMonth:"all"})}>{observationPeriod==="all"?"Current month":"All months"}</Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => exportToCSV(filteredMerchants.map(row=>Object.fromEntries(Object.entries({
                      ...row,agent:row.agentId==null?"No agent recorded":row.agent,currency:"Not recorded",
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
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-total-revenue">{recordedAmount(summary.revenue)}</dd>
                  <dd className="text-xs text-muted-foreground">{previousMonth&&observationPeriod!=="all" ? `${recordedAmount(previousMonth.totalRevenue)} in ${monthLabel(previousMonth.month)}` : "Currency not recorded"}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Net revenue</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{recordedAmount(summary.netRevenue)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Merchant accounts</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-active-merchants">{summary.registeredMidCount.toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Average per account</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid="text-avg-revenue">{recordedAmount(summary.averageRevenuePerRegisteredMid)}</dd>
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
                    : monthImports.length ? <Button className="min-h-11" onClick={()=>{if(waitingImports[0])setSelectedImportId(waitingImports[0].id);setActiveTab(waitingImports.length?"reconcile":"history")}}>{waitingImports.length?"Check statement":"Open import history"}</Button>
                    : <Button className="min-h-11" variant="outline" onClick={()=>{if(observationPeriod!=="all")setUploadMonth(observationPeriod);setActiveTab("reconcile")}} data-testid="button-import-month"><Upload className="mr-2 h-4 w-4" aria-hidden="true"/>{observationPeriod==="all"?"Import statement":`Import ${periodName}`}</Button>}
                  {latestMonth&&observationPeriod!=="all"&&<Button className="min-h-11" variant="outline" onClick={()=>setFilters({period:latestMonth})} data-testid="button-latest-month">Show {monthLabel(latestMonth)}</Button>}
                </div>
              </div>
            )}

            {reviewedLines>0&&reviewed.data&&<p className="border-t pt-3 text-sm" data-testid="finance-reviewed-total">
              Reviewed lines for {periodName}: {reviewed.data.reconciled.map(t=>`${centsAmount(t.amountCents,t.currency)} ${t.currency}`).join(", ")||"none matched yet"}
              {reviewed.data.quarantined.length>0&&<> · {reviewed.data.quarantined.map(t=>`${centsAmount(t.amountCents,t.currency)} ${t.currency}`).join(", ")} waiting for a match</>}. <span className="text-muted-foreground">Counted separately from the statement total.</span>
            </p>}
            <details className="text-xs text-muted-foreground"><summary className="min-h-8 cursor-pointer font-medium">How revenue is counted</summary>
              <p className="mt-1">Revenue is the sum of the statement lines that match a merchant account in the CRM, for the month written on the statement. If any line has no amount, the total shows “Not recorded” rather than a partial sum. {CURRENCY_NOTE} Statements show what the processor reported; they are not proof that money arrived.</p>
              {membership.data&&<p className="mt-1">Data as of {formatBusinessDateTime(membership.data.asOf)}.</p>}
            </details>
          </section>

          <FinanceReviewDisclosure open={!!selection.get("reviewLine")}/>

          {!residualsError&&last6Months.length>1&&<Card data-testid="card-revenue-chart">
            <CardHeader className="pb-2"><CardTitle className="text-base">Revenue by month</CardTitle></CardHeader>
            <CardContent>
                <div className="flex h-40 items-end gap-3" data-testid="chart-revenue-bars" aria-hidden="true">
                  {last6Months.map((report) => {
                    const height = maxRevenue > 0 && report.totalRevenue!=null ? (Math.abs(report.totalRevenue) / maxRevenue) * 100 : 0;
                    return (
                      <div key={report.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-xs tabular-nums text-muted-foreground">{recordedAmount(report.totalRevenue)}</span>
                        {report.totalRevenue!=null && <div className={`w-full max-w-24 rounded-t-sm ${report.totalRevenue<0?"bg-destructive":"bg-primary/80 dark:bg-primary/60"}`} style={{ height: `${Math.max(height*0.75, 2)}%` }} />}
                        <span className="text-xs text-muted-foreground">{monthLabel(report.month).replace(/^(\w{3})\w* \d\d/,"$1 ’")}</span>
                      </div>
                    );
                  })}
                </div>
                <details className="mt-3 text-sm"><summary className="min-h-8 cursor-pointer text-muted-foreground">Show as a table</summary>
                <Table aria-label="Recorded period chart data alternative">
                  <TableHeader><TableRow><TableHead>Month</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader>
                  <TableBody>{last6Months.map(row=><TableRow key={row.month}><TableCell>{monthLabel(row.month)}</TableCell><TableCell className="text-right tabular-nums">{recordedAmount(row.totalRevenue)}</TableCell></TableRow>)}</TableBody>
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
                {filteredMerchants.map(m=><li key={m.id} className="space-y-1 py-3 text-sm" data-testid={`card-merchant-${m.id}`}>
                  <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words font-medium">{m.merchantName}</span><span className="shrink-0 font-semibold tabular-nums">{recordedAmount(m.revenue)}</span></div>
                  <p className="text-xs text-muted-foreground">MID {m.mid}{observationPeriod==="all"&&m.month?` · ${monthLabel(m.month)}`:""} · {m.agentId==null?"No agent recorded":m.agent}</p>
                  <p className="text-xs text-muted-foreground">Net {recordedAmount(m.netRevenue)} · Commission {recordedAmount(m.agentCommission)}</p>
                </li>)}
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
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.volume)}<span className="flex justify-end"><ChangeIndicator value={merchant.volumeChange} /></span></TableCell>
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.revenue)}<span className="flex justify-end"><ChangeIndicator value={merchant.revenueChange} /></span></TableCell>
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.cost)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{recordedAmount(merchant.netRevenue)}</TableCell>
                        <TableCell>{merchant.agentId==null?"No agent recorded":merchant.agent}</TableCell>
                        <TableCell className="text-right tabular-nums">{recordedAmount(merchant.agentCommission)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {merchant.flags.length > 0 ? (
                              merchant.flags.map((flag) => (
                                <Badge key={flag} variant={flag === "critical" ? "destructive" : "secondary"} className="text-xs">
                                  {flag === "critical" && <AlertTriangle className="w-3 h-3 mr-1" aria-hidden="true" />}{flag.replaceAll("_"," ")}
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

          {/* ── MID DATA FRESHNESS PANEL ──────────────────────────────── */}
          <Card data-testid="card-mid-stats-freshness">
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
                  </Table>
                </div>
              ) : (
                <div className="py-8 text-center text-muted-foreground" data-testid="text-no-mid-data">
                  <RefreshCw className="w-6 h-6 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No processing activity received yet. It appears here once a merchant has a MID and the processor sends data.</p>
                </div>
              )}
            </CardContent>
          </Card>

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
                        <TableCell className="text-right">{recordedAmount(agent.revenue)}</TableCell>
                        <TableCell className="text-right font-medium">{recordedAmount(agent.agentCommission)}</TableCell>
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
        </TabsContent>

        {/* ── BY PARTNER TAB ──────────────────────────────────────────────── */}
        <ByPartnerTab data={membership.data?.observationPartners} isLoading={membership.isLoading}
          isError={membership.isError||(!membership.isLoading&&!membership.data)}
          onRetry={()=>void membership.refetch()}
          provenance={`${periodName==="all months"?"All months":periodName}${searchQuery?` · search “${searchQuery}”`:""} · Data as of ${formatBusinessDateTime(membership.data?.asOf,{empty:"loading"})}`}/>

        {/* ── PAYOUTS TAB ─────────────────────────────────────────────────── */}
        <PayoutsTab />

        {/* ── IMPORT & RECONCILE TAB ─────────────────────────────────────── */}

        <TabsContent value="reconcile" className="mt-0 space-y-6">
          {missingReview&&<p role="status">That statement is no longer available, or your account cannot open it.</p>}
          {selectedImportError && <CrmDataState state="unavailable" message="This statement could not be loaded." onRetry={()=>void retrySelectedImport()}/>}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Upload Panel */}
            <Card className="lg:col-span-1" data-testid="card-upload">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Upload className="w-4 h-4 text-primary" />
                  Import a statement
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpload} className="space-y-4">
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
                      <div
                        key={imp.id}
                        className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${selectedImportId === imp.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                        onClick={() => setSelectedImportId(imp.id)}
                        data-testid={`card-import-${imp.id}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate">{imp.fileName}</div>
                            <div className="text-xs text-muted-foreground">{imp.month} · {imp.totalRows} rows · {imp.matchedRows} matched · {imp.flaggedRows} flagged</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          <ImportStatusBadge status={imp.status} />
                          <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        </div>
                      </div>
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
                      {monthLabel(selectedImport.month)} · {selectedImport.matchedRows} matched · {selectedImport.unmatchedRows} unmatched · {selectedImport.flaggedRows} flagged
                    </p>
                  )}
                </div>
                {selectedImport && selectedImport.status === "pending" && (
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deleteMutation.mutate(selectedImport.id)}
                      disabled={deleteMutation.isPending}
                      data-testid="button-reject-import"
                    >
                      <Trash2 className="w-4 h-4 mr-1" /> Reject
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => confirmMutation.mutate(selectedImport.id)}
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
                      <div className="font-bold text-lg">{recordedAmount(selectedImport.totalNetResidual)}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Difference from expected</div>
                      <div className={`font-bold text-lg ${parseFloat(selectedImport.totalVariance) < 0 ? "text-red-600" : parseFloat(selectedImport.totalVariance) > 0 ? "text-orange-500" : ""}`}>
                        {recordedAmount(selectedImport.totalVariance)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Matched accounts</div>
                      <div className="font-bold text-lg text-green-600">{selectedImport.matchedRows}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="text-xs text-muted-foreground mb-1">Flagged lines</div>
                      <div className={`font-bold text-lg ${selectedImport.flaggedRows > 0 ? "text-orange-500" : "text-green-600"}`}>{selectedImport.flaggedRows}</div>
                    </div>
                  </div>
                )}

                {/* #residual-variance — Variance alert banner */}
                {flaggedMatchedRows.length > 0 && (
                  <div
                    className="flex items-start gap-3 p-3 rounded-md bg-orange-50 border border-orange-200 dark:bg-orange-900/20 dark:border-orange-800"
                    data-testid="banner-variance-alert"
                  >
                    <AlertTriangle className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-orange-800 dark:text-orange-300">
                        {plural(flaggedMatchedRows.length,"account")} outside the expected range
                      </p>
                      <p className="text-xs text-orange-600 dark:text-orange-400 mt-0.5">
                        Check the flagged lines below. A large shortfall can mean a billing error or a merchant at risk.
                      </p>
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
                      <div className="overflow-x-auto">
                        <Table data-testid="table-matched-rows">
                          <TableHeader>
                            <TableRow>
                              <TableHead>MID</TableHead>
                              <TableHead>Merchant</TableHead>
                              <TableHead className="text-right">Volume</TableHead>
                              <TableHead className="text-right">Transactions</TableHead>
                              <TableHead className="text-right">Processing cost</TableHead>
                              <TableHead className="text-right">Expected</TableHead>
                              <TableHead className="text-right">Actual</TableHead>
                              <TableHead className="text-right">Variance</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Agent</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {matchedRows.map(row => (
                              <TableRow
                                key={row.id}
                                className={row.varianceStatus !== "in_range" ? "bg-orange-50/50 dark:bg-orange-900/10" : ""}
                                data-testid={`row-matched-${row.id}`}
                              >
                                <TableCell className="font-mono text-xs">{row.mid}</TableCell>
                                <TableCell className="font-medium text-sm">{row.merchantName || "—"}</TableCell>
                                <TableCell className="text-right text-sm">{recordedAmount(row.volume)}</TableCell>
                                {/* #1285 — transaction count and processing cost */}
                                <TableCell className="text-right text-sm" data-testid={`cell-transactions-${row.id}`}>
                                  {(row as any).transactions != null ? Number((row as any).transactions).toLocaleString() : "—"}
                                </TableCell>
                                <TableCell className="text-right text-sm" data-testid={`cell-proc-cost-${row.id}`}>
                                  {(row as any).processingCost != null ? recordedAmount((row as any).processingCost) : "—"}
                                </TableCell>
                                <TableCell className="text-right text-sm">{recordedAmount(row.expectedResidual)}</TableCell>
                                <TableCell className="text-right text-sm font-medium">{recordedAmount(row.netResidual)}</TableCell>
                                <TableCell className={`text-right text-sm font-medium ${parseFloat(row.variance) < 0 ? "text-red-600" : parseFloat(row.variance) > 0 ? "text-orange-500" : ""}`}>
                                  {parseFloat(row.variance) >= 0 ? "+" : ""}{recordedAmount(row.variance)}
                                  {row.variancePct !== "0.00" && <span className="text-xs text-muted-foreground ml-1">({parseFloat(row.variancePct).toFixed(1)}%)</span>}
                                </TableCell>
                                <TableCell><VarianceBadge status={row.varianceStatus} /></TableCell>
                                <TableCell className="text-sm">{row.agentName || "—"}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <div className="text-center py-8 text-muted-foreground text-sm">No matched accounts</div>
                    )}
                  </TabsContent>

                  <TabsContent value="unmatched">
                    {selectedImportLoading ? (
                      <Table><TableBody><TableSkeleton rows={4} cols={4} /></TableBody></Table>
                    ) : unmatchedRows.length > 0 ? (
                      <div className="overflow-x-auto">
                        <Table data-testid="table-unmatched-rows">
                          <TableHeader>
                            <TableRow>
                              <TableHead>MID</TableHead>
                              <TableHead>Merchant Name</TableHead>
                              <TableHead className="text-right">Volume</TableHead>
                              <TableHead className="text-right">Net Residual</TableHead>
                              <TableHead className="text-right">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {unmatchedRows.map(row => (
                              <TableRow key={row.id} data-testid={`row-unmatched-${row.id}`}>
                                <TableCell className="font-mono text-xs">{row.mid}</TableCell>
                                <TableCell className="text-sm">{row.merchantName || "—"}</TableCell>
                                <TableCell className="text-right text-sm">{recordedAmount(row.volume)}</TableCell>
                                <TableCell className="text-right text-sm font-medium">{recordedAmount(row.netResidual)}</TableCell>
                                <TableCell className="text-right">
                                  {selectedImport?.status === "pending" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => { setLinkRow(row); setSelectedDealId(null); setDealSearch(row.merchantName || row.mid); }}
                                      data-testid={`button-link-${row.id}`}
                                    >
                                      <Link2 className="w-3 h-3 mr-1" /> Link to Merchant
                                    </Button>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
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
        </TabsContent>

        {/* ── HISTORY TAB ───────────────────────────────────────────────── */}
        <TabsContent value="history" className="mt-0 space-y-4">
          <Card data-testid="card-history">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> Import history
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Every statement uploaded so far. Open a row to see its merchants.
              </p>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
              {importsLoading ? (
                <Table><TableBody><TableSkeleton rows={5} cols={10} /></TableBody></Table>
              ) : imports && imports.length > 0 ? (
                <Table data-testid="table-history">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"></TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>File</TableHead>
                      <TableHead className="text-right">Merchants</TableHead>
                      <TableHead className="text-right">Gross Residual</TableHead>
                      <TableHead className="text-right">Net Residual</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Uploaded by</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {imports.map(imp => (
                      <ImportHistoryRow
                        key={imp.id}
                        imp={imp}
                        onReimport={(month) => { setUploadMonth(month); setActiveTab("reconcile"); }}
                      />
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-center py-12 text-muted-foreground" data-testid="text-no-history">
                  <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No imports yet.</p>
                  <button
                    className="text-sm mt-1 text-primary underline underline-offset-2 hover:opacity-80"
                    onClick={() => setActiveTab("reconcile")}
                    data-testid="link-go-to-reconcile"
                  >
                    Import a statement
                  </button>
                </div>
              )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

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
              placeholder="Search by merchant name, MID, or deal ID…"
              value={dealSearch}
              onChange={(e) => setDealSearch(e.target.value)}
              data-testid="input-deal-search"
            />
            <div className="border rounded-md max-h-72 overflow-y-auto">
              {(() => {
                const allDeals = dealsResp?.data || [];
                const companyMap = new Map((companies || []).map(c => [c.id, c]));
                const q = dealSearch.trim().toLowerCase();
                const results = allDeals
                  .map(d => {
                    const co = d.companyId ? companyMap.get(d.companyId) : undefined;
                    const name = co?.dba || co?.legalName || `Deal #${d.id}`;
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
                          onClick={() => setSelectedDealId(d.id)}
                          className={`w-full text-left px-3 py-2 hover-elevate active-elevate-2 ${selectedDealId === d.id ? "bg-primary/10" : ""}`}
                          data-testid={`option-deal-${d.id}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{d._name}</div>
                              <div className="text-xs text-muted-foreground">
                                Deal #{d.id} · {d.stage}
                                {d.mid ? <> · MID <span className="font-mono">{d.mid}</span></> : ""}
                              </div>
                            </div>
                            {d.estimatedNetProfitMonthly && (
                              <div className="text-xs text-muted-foreground whitespace-nowrap">
                                Est. {recordedAmount(d.estimatedNetProfitMonthly)}/mo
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
              {linkMatchMutation.isPending ? "Linking…" : "Link Merchant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const agentName=(a:{agentId:number|null;agentLabel:string})=>a.agentId===null?"No agent recorded":a.agentLabel==="Captured agent label unavailable"?"Agent name not recorded":a.agentLabel;

/** Line-by-line review stays one click away; a saved link to a line opens it. */
function FinanceReviewDisclosure({open}:{open:boolean}){
  return <details className="rounded-xl border bg-card" open={open||undefined} data-testid="finance-review-disclosure">
    <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Reviewed statement lines and where revenue came from</summary>
    <div className="border-t p-4"><FinanceReviewPanel/></div>
  </details>;
}

export function PayoutsTab() {
  const [selectedMonth,setSelectedMonth]=useUrlParam("payoutMonth",(businessDayKey(new Date())??new Date().toISOString()).slice(0,7),v=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)?v:undefined);
  const [statusFilter,setStatusFilter]=useUrlParam("payoutStatus","all",v=>["all","pending","approved","paid"].includes(v)?v:undefined);
  const { toast } = useToast();

  const { data: payoutRead, isLoading, isError, refetch } = useQuery<{
    rows:AgentPayout[];groups:Array<{period:string;rowIds:number[];totalAgent:string|null;totalGross:string|null}>;
    read:{asOf:string;snapshotIdentity:string;population:string;source:string;completeness:string;filters:{month:string|null;status:string|null}};
  }>({
    queryKey: ["/api/payouts", { month: selectedMonth, status: statusFilter,read:"1" }],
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
        throw new Error("Payout ledger scope/provenance unavailable");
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
      toast({ title: "Payouts created", description: `${plural(data.generated,"agent payout")} for ${monthLabel(selectedMonth)}.` });
      refetch();
    },
    onError: (err: Error) => toast({ title: "Generation failed", description: plainError(err), variant: "destructive" }),
  });

  const approveMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/payouts/${id}/approve`);
      return res.json();
    },
    onSuccess: () => { toast({ title: "Payout approved" }); refetch(); },
    onError: (err: Error) => toast({ title: "Approval failed", description: plainError(err), variant: "destructive" }),
  });

  const markPaidMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/payouts/${id}/mark-paid`);
      return res.json();
    },
    onSuccess: () => { toast({ title: "Marked as paid",description:"This records your decision. It does not send money." }); refetch(); },
    onError: (err: Error) => toast({ title: "Update failed", description: plainError(err), variant: "destructive" }),
  });

  const byPeriod=(payoutRead?.groups??[]).map(group=>[group.period,{
    rows:payouts.filter(row=>group.rowIds.includes(row.id)),totalAgent:group.totalAgent,totalGross:group.totalGross,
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
            Payout ledger
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Period</Label>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-44"
                data-testid="input-payout-month"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-36 h-9" data-testid="select-payout-status">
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
            <Button
              onClick={() => generateMutation.mutate(selectedMonth)}
              disabled={generateMutation.isPending}
              size="sm"
              data-testid="button-generate-payouts"
            >
              {generateMutation.isPending ? "Creating…" : "Create payouts"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Payout table */}
      {isLoading ? (
        <Card><CardContent className="p-6 space-y-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
        </CardContent></Card>
      ) : isError||!payoutRead ? null : payouts.length === 0 ? (
        <Card><CardContent className="py-12 text-center">
          <Banknote className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground" data-testid="text-no-payouts">
            No payouts recorded for {monthLabel(selectedMonth)}{statusFilter==="all"?"":` with status ${statusFilter}`}.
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
                    <span>Gross: <strong className="text-foreground">{recordedAmount(group.totalGross)}</strong></span>
                    <span>Agent share: <strong className="text-green-600">{recordedAmount(group.totalAgent)}</strong></span>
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
                        <TableHead className="text-right">Gross Residual</TableHead>
                        <TableHead className="text-right">Agent Share</TableHead>
                        <TableHead className="text-right">Partner Share</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Paid On</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.rows.map((payout) => (
                        <TableRow key={payout.id} data-testid={`row-payout-${payout.id}`}>
                          <TableCell className="font-medium">{payout.agentName||"Name not recorded"}</TableCell>
                          <TableCell className="text-right">{recordedAmount(payout.grossResidual)}</TableCell>
                          <TableCell className="text-right font-semibold text-green-600 dark:text-green-400">
                            {recordedAmount(payout.agentShare)}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {parseFloat(payout.partnerShare || "0") > 0
                              ? recordedAmount(payout.partnerShare)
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
                              {payout.status === "pending" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => approveMutation.mutate(payout.id)}
                                  disabled={approveMutation.isPending}
                                  data-testid={`button-approve-${payout.id}`}
                                >
                                  Approve
                                </Button>
                              )}
                              {(payout.status === "approved") && (
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => markPaidMutation.mutate(payout.id)}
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
    </TabsContent>
  );
}

function PayoutStatusBadge({ status }: { status: string }) {
  if (status === "paid") return <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0"><Banknote className="w-3 h-3 mr-1" />Paid</Badge>;
  if (status === "approved") return <Badge className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-0"><CheckCircle className="w-3 h-3 mr-1" />Approved</Badge>;
  return <Badge variant="secondary" className="text-xs"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
}
