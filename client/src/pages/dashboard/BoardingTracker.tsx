import {SearchRecordSelection} from "@/components/crm/SearchRecordSelection";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import {useCrmQuery as useQuery} from "@/hooks/use-crm-query";
import { Helmet } from "react-helmet-async";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterButtons } from "@/components/crm/FilterButtons";
import { ShortId } from "@/components/crm/ShortId";
import { PageHeader, CrmPage } from "@/components/crm/CrmPresentation";
import { DataState } from "@/components/ui/data-state";
import { boardingStatuses, boardingViews } from "@/lib/crm-destination-state";
import MidRegistryView, { type MidStatusFilter } from "@/components/boarding/MidRegistryView";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { formatBusinessDateTime } from "@shared/business-time";
import { boardingAttention, boardingStatusText } from "@shared/boarding-status";
import { plainError } from "@/lib/report-error";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import {
  Search, RefreshCw, Loader2, ExternalLink, Building2,
} from "lucide-react";

type BoardingStatus =
  | "submitted"
  | "under_review"
  | "more_info_needed"
  | "approved"
  | "declined";

interface Submission {
  dealId: number;
  contactId: number | null;
  merchantName: string;
  processorApplicationId: string | null;
  boardingStatus: BoardingStatus | string;
  boardingSubmittedAt: string | null;
  boardingApprovedAt: string | null;
  daysPending: number | null;
  boardingDecidedAt: string | null;
  latestLogMessage: string | null;
  latestLogTimestamp: string | null;
  mid: string | null;
  midMasked?: string | null; // REV-05A: server returns masked value; prefer midMasked when present
  owner: string | null;
  pipeline: string | null;
  stage: string | null;
}

interface AttentionRow extends Submission { failureCode: string | null; failedAt: string | null }

interface SubmissionsResponse {
  submissions: Submission[];
  attention?: AttentionRow[];
  counts: Record<string, number>;
  read:{source:string;asOf:string;timezone:string;consistency:string;completeness:string;ownerScope:string;status:string;meaning:string};
  snapshot:string;
  total: number;
}

const STATUS_TABS: { value: string; label: string }[] = [
  { value: "all", label: "All" },
  { value: "queued", label: "Waiting to send" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "more_info_needed", label: "More information needed" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
];

const getStatusVariant = (status: string) => boardingStatusText(status).tone;
const getStatusLabel = (status: string) => boardingStatusText(status).label;

function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  return formatBusinessDate(date);
}

const IN_FLIGHT_STATUSES: BoardingStatus[] = [
  "submitted",
  "under_review",
  "more_info_needed",
];

function BoardingViewSwitch({ view, setView }: { view: (typeof boardingViews)[number]; setView: (v: (typeof boardingViews)[number]) => void }) {
  return <FilterButtons label="Show" testId="tabs-boarding-view" value={view} onChange={(next) => setView(next as (typeof boardingViews)[number])}
    options={[{ value: "submissions", label: "Submissions", testId: "tab-boarding-view-submissions" }, { value: "mid-registry", label: "Merchant IDs", testId: "tab-boarding-view-mid-registry" }]} />;
}

/** "12 days", "Decided in 3 days", or a dash when the day of the decision was never recorded. */
function waitText(submission: Submission): string {
  if (submission.daysPending === null) return "—";
  return submission.boardingDecidedAt ? `Decided in ${plural(submission.daysPending, "day")}` : plural(submission.daysPending, "day");
}

/** `?view=submissions|mid-registry` (typed, URL-owned). The status selector keeps its own `?status=` URL. */
export default function BoardingTracker() {
  const viewState = useC4RetainedSelection("/dashboard/boarding", "view", boardingViews, "submissions");
  const [midStatus, setMidStatus] = useState<MidStatusFilter>("all");
  const switcher = <BoardingViewSwitch view={viewState.value} setView={viewState.setValue} />;
  if (viewState.value === "mid-registry") {
    return (
      <CrmPage className="space-y-4" data-testid="page-mid-registry">
        <Helmet><title>Boarding & Activation | Liberty Bancard</title></Helmet>
        <PageHeader title="Boarding & Activation" />
        {switcher}
        {viewState.issues.map((issue) => <p key={issue.key} role="status" className="text-sm text-destructive">{issue.reason}</p>)}
        <SearchRecordSelection type="mid"/>
        <MidRegistryView status={midStatus} onStatusChange={setMidStatus} />
      </CrmPage>
    );
  }
  return <BoardingSubmissionsView switcher={switcher} viewIssues={viewState.issues} />;
}

function BoardingSubmissionsView({ switcher, viewIssues }: { switcher: ReactNode; viewIssues: { key: string; reason: string }[] }) {
  const { toast } = useToast();
  const statusState=useC4RetainedSelection("/dashboard/boarding","status",boardingStatuses,"all");
  const statusFilter=statusState.value;
  const setStatusFilter=(value:string)=>{if(boardingStatuses.includes(value as typeof statusFilter))statusState.setValue(value as typeof statusFilter);};
  const [search, setSearch] = useState("");
  const staff=useQuery<Array<{id:string;name:string;email:string|null}>>({queryKey:["/api/records/staff"]});
  const ownerName=(owner:string|null)=>owner?(staff.data?.find(p=>p.email?.toLowerCase()===owner.toLowerCase()||p.name===owner)?.name??owner):"No owner";

  const { data, isLoading,isError,error,refetch,dataUpdatedAt } = useQuery<SubmissionsResponse>({
    queryKey: ["/api/boarding/submissions", statusFilter],
    queryFn: async ({signal}) => {
      const url =
        statusFilter === "all"
          ? "/api/boarding/submissions"
          : `/api/boarding/submissions?status=${encodeURIComponent(statusFilter)}`;
      const res = await fetch(url, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Boarding submissions unavailable`);
      const read=await res.json();
      if(!Array.isArray(read?.submissions)||read.submissions.some((row:any)=>!Number.isInteger(row?.dealId)||typeof row?.merchantName!=="string")||
        !read?.counts||typeof read.counts!=="object"||Array.isArray(read.counts)||
        read.read?.completeness!=="complete_authorized_recorded_cohort"||typeof read.read?.asOf!=="string"||
        typeof read.snapshot!=="string"||
        Object.values(read.counts).some(n=>!Number.isInteger(n)||Number(n)<0))
        throw new Error("Boarding submissions/counts shape unavailable");
      return read;
    },
  });

  const submissions = isLoading||isError?[]:data?.submissions || [];
  const counts = isLoading||isError?{}:data?.counts || {};

  /** Null while loading, after a failed read, and for "All", which has no recorded total of its own. */
  const tabTotal = (status: string) => isLoading || isError || status === "all" ? null : counts[status] ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter((s) => {
      return (
        s.merchantName.toLowerCase().includes(q) ||
        (s.processorApplicationId?.toLowerCase().includes(q) ?? false) ||
        ((s.midMasked ?? s.mid)?.toLowerCase().includes(q) ?? false) ||
        String(s.dealId).includes(q)
      );
    });
  }, [submissions, search]);

  interface BulkRefreshResult {
    resultState: "success" | "partial_success" | "failed" | "no_op_with_reason";
    reason?: string;
    attempted: number;
    succeeded: number;
    failed: number;
    skipped: number;
    results: Array<{
      dealId: number;
      outcome: "success" | "failed" | "skipped";
      status?: string;
      error?: string;
    }>;
  }

  const refreshAllMutation = useMutation({
    mutationFn: async () => {
      const inFlight = submissions.filter((s) =>
        IN_FLIGHT_STATUSES.includes(s.boardingStatus as BoardingStatus)
      );
      const res = await apiRequest("POST", "/api/boarding/refresh-all", {
        dealIds: inFlight.map((s) => s.dealId),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Refresh failed" }));
        throw new Error(err.message || "The statuses could not be refreshed. Try again later.");
      }
      return res.json() as Promise<BulkRefreshResult>;
    },
    onSuccess: (result) => {
      if (result.resultState === "no_op_with_reason") {
        toast({ title: "Nothing to refresh", description: "No submission is waiting for a decision." });
      } else if (result.resultState === "success") {
        toast({
          title: "Statuses refreshed",
          description: `${result.succeeded} of ${result.attempted} updated.`,
        });
      } else if (result.resultState === "partial_success") {
        toast({
          title: "Some statuses were not refreshed",
          description: `${result.succeeded} of ${result.attempted} updated. ${plural(result.failed + result.skipped, "submission")} could not be checked. Try again later.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Statuses not refreshed",
          description: `None of the ${plural(result.attempted, "submission")} could be checked. Nothing was changed.`,
          variant: "destructive",
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/boarding/submissions"] });
    },
    onError: (err: any) => {
      toast({
        title: "Statuses not refreshed",
        description: plainError(err),
        variant: "destructive",
      });
    },
  });

  const inFlightCount = submissions.filter((s) =>
    IN_FLIGHT_STATUSES.includes(s.boardingStatus as BoardingStatus)
  ).length;

  return (
    <CrmPage className="space-y-4" data-testid="page-boarding-tracker">
      <Helmet>
        <title>Boarding | Liberty Bancard</title>
      </Helmet>

      <PageHeader
        title="Boarding submissions"
        actions={
          <Button
            variant="outline"
            onClick={() => refreshAllMutation.mutate()}
            disabled={refreshAllMutation.isPending || inFlightCount === 0}
            data-testid="button-refresh-all"
          >
            {refreshAllMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-2" />
            )}
            Refresh statuses{inFlightCount > 0 ? ` (${inFlightCount})` : ""}
          </Button>
        }
      />

      {switcher}
      {!isLoading && !isError && !!data?.attention?.length && (
        <section aria-labelledby="boarding-attention-title" className="rounded-lg border border-destructive/40 bg-card" data-testid="section-boarding-attention">
          <h2 id="boarding-attention-title" className="border-b px-4 py-3 text-base font-semibold">Needs attention ({data.attention.length})</h2>
          <ul className="divide-y">
            {data.attention.map((row) => {
              const { reason, next } = boardingAttention(row.boardingStatus, row.failureCode);
              return (
                <li key={row.dealId} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid={`attention-boarding-${row.dealId}`}>
                  <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2"><span className="break-words font-medium">{row.merchantName}</span><Badge className="whitespace-normal" variant={getStatusVariant(row.boardingStatus)}>{getStatusLabel(row.boardingStatus)}</Badge></p>
                    <p>{reason} {next}</p>
                    <p className="text-muted-foreground">{row.failedAt ? formatBusinessDateTime(row.failedAt) : "Time not recorded"}</p>
                  </div>
                  {row.contactId && <Button variant="outline" className="min-h-11" asChild><Link href={`/dashboard/contacts/${row.contactId}?area=sales-work&section=deals&dealId=${row.dealId}`} aria-label={`Open the deal for ${row.merchantName}`} data-testid={`button-attention-open-${row.dealId}`}>Open the deal</Link></Button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {viewIssues.map((issue) => <p key={issue.key} role="status" className="text-sm text-destructive">{issue.reason}</p>)}

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search by merchant or reference"
            aria-label="Search by merchant, processor reference or merchant ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-search-boarding"
          />
        </div>
      </div>

      <FilterButtons label="Boarding status" testId="tabs-boarding-status" value={statusFilter} onChange={setStatusFilter}
        options={STATUS_TABS.map((tab) => ({ ...tab, count: tabTotal(tab.value), testId: `tab-boarding-${tab.value}` }))} />
      {statusState.issues.map(issue=><p key={issue.key} role="status" className="text-sm text-destructive">{issue.reason}</p>)}

      {!isLoading&&!isError&&data&&<p className="text-sm text-muted-foreground">Checked {formatBusinessDateTime(data.read.asOf)}. Refresh statuses to ask the processor again.</p>}
      <DataState
        query={{ isLoading,isError,error,refetch,dataUpdatedAt, data: filtered }}
        errorTitle="Boarding submissions could not be loaded"
        source="Boarding submissions"
        scope={statusFilter === "all" ? "All statuses" : getStatusLabel(statusFilter)}
        emptyTitle="No boarding submissions"
        emptyMessage={
          search || statusFilter !== "all"
            ? "Change the search or status to see more."
            : "A deal appears here once it is sent to a processor. Send one from its page in the Pipeline."
        }
        testId="boarding"
      >
      <Card>
        <CardContent className="p-0">
          <ResponsiveTable
            data={filtered}
            keyExtractor={(s) => s.dealId}
            testId="boarding"
            columns={[
              {
                header: "Merchant",
                cell: (s) => (
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate" data-testid={`text-merchant-${s.dealId}`}>
                        {s.merchantName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ownerName(s.owner)}
                      </p>
                    </div>
                  </div>
                ),
              },
              {
                header: "Processor reference",
                cell: (s) => (
                  <ShortId value={s.processorApplicationId} label="processor reference" testId={`text-app-id-${s.dealId}`} />
                ),
              },
              {
                header: "Status",
                cell: (s) => (
                  <Badge className="whitespace-normal" variant={getStatusVariant(s.boardingStatus)} data-testid={`badge-status-${s.dealId}`}>
                    {getStatusLabel(s.boardingStatus)}
                  </Badge>
                ),
              },
              {
                header: "Submitted",
                cell: (s) => (
                  <span className="whitespace-nowrap text-sm text-muted-foreground" data-testid={`text-submitted-${s.dealId}`}>
                    {formatDate(s.boardingSubmittedAt)}
                  </span>
                ),
              },
              {
                header: "Waiting",
                cell: (s) => (
                  <span className="whitespace-nowrap text-sm font-medium" data-testid={`text-days-${s.dealId}`}>
                    {waitText(s)}
                  </span>
                ),
              },
              {
                header: "Latest update",
                className: "w-full min-w-[10rem] max-w-0",
                cell: (s) => (
                  <div>
                    <p className="text-xs text-muted-foreground truncate" title={s.latestLogMessage || ""} data-testid={`text-log-${s.dealId}`}>
                      {s.latestLogMessage || "—"}
                    </p>
                    {s.latestLogTimestamp && (
                      <p className="text-xs text-muted-foreground">{formatDate(s.latestLogTimestamp)}</p>
                    )}
                  </div>
                ),
              },
              {
                header: "Merchant ID",
                cell: (s) => (
                  <span className="font-mono text-xs" data-testid={`text-mid-${s.dealId}`}>
                    {(s.midMasked ?? s.mid) || "—"}
                  </span>
                ),
              },
              {
                header: "Actions",
                className: "sticky right-0 z-[1] w-px whitespace-nowrap bg-card text-right",
                cell: (s) =>
                  s.contactId ? (
                    <Link href={`/dashboard/contacts/${s.contactId}`}>
                      <Button variant="ghost" size="sm" aria-label={`Open ${s.merchantName}`} data-testid={`button-open-${s.dealId}`}>
                        <ExternalLink className="w-4 h-4 mr-1" />
                        Open
                      </Button>
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  ),
              },
            ]}
            mobileCard={(s) => (
              <Card className="rounded-none border-0 shadow-none" data-testid={`card-boarding-${s.dealId}`}>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-foreground break-words" data-testid={`text-merchant-${s.dealId}`}>
                          {s.merchantName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {ownerName(s.owner)}
                        </p>
                      </div>
                    </div>
                    <Badge variant={getStatusVariant(s.boardingStatus)} data-testid={`badge-status-${s.dealId}`}>
                      {getStatusLabel(s.boardingStatus)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">Reference: </span>
                      <ShortId value={s.processorApplicationId} label="processor reference" />
                    </div>
                    <div>
                      <span className="text-muted-foreground">Merchant ID: </span>
                      <span className="font-mono">{(s.midMasked ?? s.mid) || "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Submitted: </span>
                      <span>{formatDate(s.boardingSubmittedAt)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Waiting: </span>
                      <span className="font-medium">{waitText(s)}</span>
                    </div>
                  </div>
                  {s.latestLogMessage && (
                    <p className="text-xs text-muted-foreground">{s.latestLogMessage}</p>
                  )}
                  {s.contactId && (
                    <Link href={`/dashboard/contacts/${s.contactId}`}>
                      <Button variant="outline" size="sm" className="min-h-11 w-full gap-1" aria-label={`Open ${s.merchantName}`} data-testid={`button-open-${s.dealId}`}>
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </Button>
                    </Link>
                  )}
                </CardContent>
              </Card>
            )}
          />
        </CardContent>
      </Card>
      </DataState>
    </CrmPage>
  );
}
