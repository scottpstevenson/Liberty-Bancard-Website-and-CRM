import {OperationsTaskContext} from "@/components/crm/OperationsTaskContext";
import { PageTitle } from "@/components/ui/page-header";
import { useState, useEffect, type ReactNode } from "react";
import { useSearch, useLocation } from "wouter";
import { selectValue, safeParams, safeContextKeys, destinationUrl, underwritingViews } from "@/lib/crm-destination-state";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { NOT_RECORDED, formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, RefreshCw } from "lucide-react";
import { Link } from "wouter";
import { ConditionsPanel } from "@/components/underwriting/ConditionsPanel";

interface QueueRow {
  id: number;
  deal_id: number | null;
  decision: string;
  score: number;
  reasons: string[] | null;
  decided_at: string;
  override_action: string | null;
  overridden_at: string | null;
  override_note: string | null;
  /** Revision of the exact decision + rules a reviewer must present to override it. */
  decision_revision?: string;
  deal_stage: string | null;
  deal_contact_id: number | null;
  total_volume: string | null;
  effective_rate: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
}

interface StatsData {
  /** Deals waiting NOW (latest decision per deal, not overridden) — the same cohort as the queue list. */
  current: { pendingReview: number; pendingHold: number };
  /** Decision EVENTS since midnight in the business timezone (see `window`). */
  today: { approvedEvents: number; overridesRecorded: number };
  /** Decision EVENTS over all time. */
  history: { total: number; approved: number; review: number; hold: number; overridden: number };
  window?: { since: string; asOf: string; timezone: string };
}

interface PagedRows<T> { rows: T[]; total: number; limit: number; offset: number; hasMore: boolean; unit?: string; asOf?: string; timezone?: string; since?: string }
const PAGE_SIZE = 50;

async function fetchPaged<T>(path: string, page: number): Promise<PagedRows<T>> {
  const res = await fetch(`${path}?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`, { credentials: "include" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

function Pager({ page, total, onPage, testId }: { page: number; total: number; onPage: (p: number) => void; testId: string }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (total <= PAGE_SIZE) return null;
  return (
    <div className="flex items-center justify-between gap-2 pt-2" data-testid={testId}>
      <span className="text-xs text-muted-foreground">Page {page + 1} of {pages} · {total} total</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="min-h-11" disabled={page <= 0} onClick={() => onPage(page - 1)} data-testid={`${testId}-prev`}>Previous</Button>
        <Button variant="outline" size="sm" className="min-h-11" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)} data-testid={`${testId}-next`}>Next</Button>
      </div>
    </div>
  );
}

interface RulesConfig {
  id: number;
  minMonthlyVolume: string;
  maxMonthlyVolume: string;
  effectiveRateCeiling: string;
  chargebackRateLimit: string;
  chargebackRateHardLimit: string;
  volumeHardDeviationPct: string;
  blockedProcessors: string[] | null;
  allowedProcessors: string[] | null;
  autoApproveEnabled: boolean;
}

function decisionBadge(decision: string, overrideAction?: string | null) {
  if (overrideAction === "approve") {
    return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">Approved by a person</Badge>;
  }
  if (overrideAction === "reject") {
    return <Badge variant="destructive">Returned to review</Badge>;
  }
  if (decision === "approve") return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">Approved by the rules</Badge>;
  if (decision === "hold") return <Badge variant="destructive">On hold</Badge>;
  return <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-400">Needs review</Badge>;
}

function scoreBadge(score: number) {
  const color = score >= 80 ? "text-green-700 dark:text-green-400" : score >= 50 ? "text-amber-700 dark:text-amber-400" : "text-[hsl(var(--crm-danger-text))]";
  return <span className={`font-semibold text-sm ${color}`} data-testid="text-underwriting-score">{score}</span>;
}

function merchantName(row: QueueRow) {
  if (row.company_name) return row.company_name;
  const name = `${row.first_name || ""} ${row.last_name || ""}`.trim();
  return name || row.email || `Deal #${row.deal_id}`;
}

const formatDate = (d: string | null | undefined) => formatBusinessDateTime(d) || NOT_RECORDED;

type RuleNumber = "minMonthlyVolume" | "maxMonthlyVolume" | "effectiveRateCeiling" | "chargebackRateLimit" | "chargebackRateHardLimit" | "volumeHardDeviationPct";
const RULE_FIELDS: Array<{ key: RuleNumber; id: string; testId: string; label: string; help: string; step?: string }> = [
  { key: "minMonthlyVolume", id: "minVol", testId: "input-min-volume", label: "Lowest monthly card sales ($)", help: "Below this, a person reviews the deal" },
  { key: "maxMonthlyVolume", id: "maxVol", testId: "input-max-volume", label: "Highest monthly card sales ($)", help: "Above this, a person reviews the deal" },
  { key: "effectiveRateCeiling", id: "rateCeil", testId: "input-rate-ceiling", label: "Highest effective rate (%)", help: "Above this, a person reviews the deal", step: "0.1" },
  { key: "volumeHardDeviationPct", id: "volDev", testId: "input-volume-deviation", label: "Hold when sales are outside the range by (%)", help: "Applies to the lowest and highest sales above" },
  { key: "chargebackRateLimit", id: "cbLimit", testId: "input-chargeback-limit", label: "Chargeback rate for review (%)", help: "Above this, a person reviews the deal", step: "0.1" },
  { key: "chargebackRateHardLimit", id: "cbHard", testId: "input-chargeback-hard-limit", label: "Chargeback rate for hold (%)", help: "Above this, the deal goes on hold", step: "0.1" },
];

/** What is wrong with the rules as typed, in words, or null when they can be saved. An empty box is never saved as zero. */
function rulesProblem(form: Partial<RulesConfig>): { key: RuleNumber; message: string } | null {
  for (const field of RULE_FIELDS) {
    const raw = String(form[field.key] ?? "").trim();
    if (raw === "" || !Number.isFinite(Number(raw)) || Number(raw) < 0) return { key: field.key, message: `Enter a number for “${field.label}”.` };
    if (field.label.endsWith("(%)") && Number(raw) > 100) return { key: field.key, message: `“${field.label}” cannot be more than 100.` };
  }
  if (Number(form.minMonthlyVolume) > Number(form.maxMonthlyVolume)) return { key: "maxMonthlyVolume", message: "The highest monthly card sales must be more than the lowest." };
  if (Number(form.chargebackRateLimit) > Number(form.chargebackRateHardLimit)) return { key: "chargebackRateHardLimit", message: "The chargeback rate for hold must be at least the rate for review." };
  return null;
}
export default function UnderwritingPage() {
  const { toast } = useToast();
  const search=useSearch();
  const [,navigate]=useLocation();
  const view=selectValue(new URLSearchParams(search),"underwritingView",underwritingViews,"queue");
  const tab=view.value;
  const opsParams=new URLSearchParams(search),operationsTask=opsParams.get("operationsTask"),operationsCompany=opsParams.get("operationsCompany");
  const setTab=(next:string)=>{
    if(!underwritingViews.includes(next as typeof tab))return;
    const params=safeParams(search,safeContextKeys);
    params.set("underwritingView",next);
    navigate(destinationUrl("/dashboard/underwriting",params,window.location.hash));
  };
  // The dialog pins the decision + revision the reviewer saw and a command id that stays the same across retries.
  const [overrideDialog, setOverrideDialog] = useState<{
    dealId: number;
    action: "approve" | "reject";
    decisionId: number;
    revision: string;
    commandId: string;
  } | null>(null);
  const openOverride = (row: QueueRow, action: "approve" | "reject") => {
    if (!row.deal_id || !row.decision_revision) {
      toast({ title: "Refresh this page first", description: "This decision may have changed since the page opened.", variant: "destructive" });
      return;
    }
    setOverrideNote("");
    setOverrideDialog({ dealId: row.deal_id, action, decisionId: row.id, revision: row.decision_revision, commandId: crypto.randomUUID() });
  };
  const [overrideNote, setOverrideNote] = useState("");
  const [rulesForm, setRulesForm] = useState<Partial<RulesConfig>>({});
  const [blockedInput, setBlockedInput] = useState<string | null>(null);
  const [ruleProblem, setRuleProblem] = useState<{ key: RuleNumber; message: string } | null>(null);

  const { data: stats, isLoading: statsLoading, isError: statsError, refetch: retryStats } = useQuery<StatsData>({
    queryKey: ["/api/underwriting/stats"],
    refetchInterval: 60000,
  });

  const [queuePage, setQueuePage] = useState(0);
  const [approvedPage, setApprovedPage] = useState(0);

  const { data: queueData, isLoading: queueLoading, isError: queueError, refetch: refetchQueue } = useQuery<PagedRows<QueueRow>>({
    queryKey: ["/api/underwriting/queue", queuePage],
    queryFn: () => fetchPaged<QueueRow>("/api/underwriting/queue", queuePage),
    refetchInterval: 60000,
  });
  const queue = queueData?.rows ?? [];
  const queueTotal = queueData?.total ?? 0;

  const { data: approvedData, isLoading: approvedLoading, isError: approvedError, refetch: retryApproved } = useQuery<PagedRows<QueueRow>>({
    queryKey: ["/api/underwriting/approved-today", approvedPage],
    queryFn: () => fetchPaged<QueueRow>("/api/underwriting/approved-today", approvedPage),
    refetchInterval: 60000,
  });
  const approvedToday = approvedData?.rows ?? [];
  const approvedTotal = approvedData?.total ?? 0;

  // A page that no longer exists (items were actioned elsewhere) falls back to the last real page.
  useEffect(() => {
    if (queueData && queueData.rows.length === 0 && queueData.total > 0 && queuePage > 0) setQueuePage(Math.max(0, Math.ceil(queueData.total / PAGE_SIZE) - 1));
  }, [queueData, queuePage]);
  useEffect(() => {
    if (approvedData && approvedData.rows.length === 0 && approvedData.total > 0 && approvedPage > 0) setApprovedPage(Math.max(0, Math.ceil(approvedData.total / PAGE_SIZE) - 1));
  }, [approvedData, approvedPage]);

  const { data: rules, isLoading: rulesLoading, isError: rulesError, refetch: retryRules } = useQuery<RulesConfig | null>({
    queryKey: ["/api/underwriting/rules"],
    // 404 is the server's answer for "nobody has saved rules yet", which is a starting point and not a failure.
    queryFn: async () => {
      const res = await fetch("/api/underwriting/rules", { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
  });
  const rulesNotSet = rules === null && !rulesError;

  const overrideMutation = useMutation({
    mutationFn: async (d: NonNullable<typeof overrideDialog> & { reason: string }) => {
      const res = await apiRequest("POST", `/api/underwriting/deals/${d.dealId}/${d.action}`, {
        expectedDecisionId: d.decisionId, expectedRevision: d.revision, reason: d.reason, commandId: d.commandId,
      });
      return (await res.json()) as { replayed?: boolean; stageMoved?: boolean; followOns?: { state: string } };
    },
    onSuccess: (r, d) => {
      const queued = r.followOns?.state === "queued" ? " Follow-up messages wait until sending is allowed." : "";
      toast(d.action === "approve"
        ? { title: r.replayed ? "Already approved" : "Deal approved", description: `The deal moved to “Proposal sent”.${queued}` }
        : { title: r.replayed ? "Already returned" : "Deal returned to review", description: `The deal moved to “Review in progress”.${queued}` });
      queryClient.invalidateQueries({ queryKey: ["/api/underwriting/queue"] });
      queryClient.invalidateQueries({ queryKey: ["/api/underwriting/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/underwriting/approved-today"] });
      setOverrideDialog(null);
      setOverrideNote("");
    },
    onError: (err: any) => {
      // A stale review (or any 409) means nothing changed: reload so the reviewer sees the current decision.
      if (/^409/.test(String(err?.message))) {
        queryClient.invalidateQueries({ queryKey: ["/api/underwriting/queue"] });
        queryClient.invalidateQueries({ queryKey: ["/api/underwriting/approved-today"] });
      }
      toast({ title: "Not changed", description: err?.message || "The decision was not saved. Try again.", variant: "destructive" });
    },
  });
  useEffect(()=>{if(rules && !rulesError)setRulesForm(rules);},[rules,rulesError]);

  const rulesMutation = useMutation({
    mutationFn: (body: Partial<RulesConfig>) =>
      apiRequest("PUT", "/api/underwriting/rules", body),
    onSuccess: () => {
      toast({ title: "Rules saved", description: "New statement reviews will use them." });
      setBlockedInput(null);
      queryClient.invalidateQueries({ queryKey: ["/api/underwriting/rules"] });
    },
    onError: () => toast({ title: "Rules not saved", description: "Your changes are still on the page. Try again.", variant: "destructive" }),
  });

  function handleOverrideSubmit() {
    if (!overrideDialog) return;
    if (overrideNote.trim().length < 3) return;
    overrideMutation.mutate({ ...overrideDialog, reason: overrideNote.trim() });
  }

  function handleRulesSave() {
    const problem = rulesProblem(rulesForm);
    setRuleProblem(problem);
    if (problem) {
      document.getElementById(RULE_FIELDS.find(f => f.key === problem.key)!.id)?.focus();
      return;
    }
    const blocked = blockedInput === null
      ? rules?.blockedProcessors ?? []
      : blockedInput.split(",").map(s => s.trim()).filter(Boolean);
    // Send only what this form edits: the saved row also carries fields the server refuses when they are empty.
    const numbers = Object.fromEntries(RULE_FIELDS.map(f => [f.key, rulesForm[f.key]]));
    rulesMutation.mutate({ ...numbers, autoApproveEnabled: rulesForm.autoApproveEnabled ?? false, blockedProcessors: blocked });
  }

  const holdRows = queue.filter(r => r.decision === "hold");
  const reviewRows = queue.filter(r => r.decision === "review");

  return (
    <>
    {view.issues.length>0 && <p role="status" className="text-sm border rounded p-3">{view.issues[0].reason}</p>}
    <div className="space-y-4" data-testid="page-underwriting">
      {operationsTask&&/^[1-9]\d{0,9}$/.test(operationsTask)&&<OperationsTaskContext key={operationsTask} taskId={Number(operationsTask)} companyId={operationsCompany&&/^[1-9]\d{0,9}$/.test(operationsCompany)?Number(operationsCompany):undefined} underwriting/>}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <PageTitle className="text-2xl font-semibold tracking-tight" data-testid="heading-underwriting">Underwriting</PageTitle>
          <p className="text-muted-foreground text-sm mt-0.5">
            Deals the rules sent to a person, and the rules themselves
          </p>
        </div>
        <Button variant="outline" size="sm" className="min-h-11" onClick={() => { void Promise.all([refetchQueue(), retryStats(), retryApproved(), retryRules()]); }} data-testid="button-refresh-queue">
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </Button>
      </div>

      {statsError ? <CrmDataState state="unavailable" message="The totals could not be loaded." onRetry={()=>void retryStats()}/> : statsLoading || !stats ? <Skeleton className="h-11 w-full" /> : (
        <MerchantStatLine label="Underwriting totals" items={[
          { label: "to review", value: stats.current.pendingReview, testId: "text-pending-review", itemTestId: "card-pending-review" },
          { label: "on hold", value: stats.current.pendingHold, testId: "text-pending-hold", itemTestId: "card-pending-hold", tone: stats.current.pendingHold > 0 ? "danger" : "default" },
          { label: "approved today", value: stats.today.approvedEvents, testId: "text-approved-today", itemTestId: "card-approved-today" },
          { label: "changed by a person today", value: stats.today.overridesRecorded, testId: "text-overridden", itemTestId: "card-overridden" },
        ]}/>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start" data-testid="tabs-underwriting">
          <TabsTrigger value="queue" data-testid="tab-needs-review">
            Needs review
            {queueTotal > 0 && (
              <span className="ml-1.5 rounded-full bg-destructive text-destructive-foreground text-xs px-1.5 py-0.5 font-semibold" data-testid="badge-queue-total">
                {queueTotal}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="approved" data-testid="tab-auto-approved">Approved today</TabsTrigger>
          <TabsTrigger value="config" data-testid="tab-rules-config">Rules</TabsTrigger>
        </TabsList>

        {/* ── Needs Review Tab ─────────────────────────────────────────── */}
        <TabsContent value="queue" className="mt-4 space-y-4">
          {queueError ? <CrmDataState state="unavailable" message="The review list could not be loaded, so there may be deals waiting." onRetry={()=>void refetchQueue()}/> : queueLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
            </div>
          ) : queue.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                                <p className="font-medium text-lg" data-testid="text-queue-empty">No deals need a decision</p>
                <p className="text-muted-foreground text-sm">Deals appear here when a statement review breaks one of the rules. Deals without a statement review are not listed.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {holdRows.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    On hold ({holdRows.length}{queueTotal > PAGE_SIZE ? " on this page" : ""})
                  </h3>
                  {holdRows.map(row => (
                    <QueueCard
                      key={row.id}
                      row={row}
                      onApprove={() => openOverride(row, "approve")}
                      onReject={() => openOverride(row, "reject")}
                    />
                  ))}
                </div>
              )}
              {reviewRows.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    Needs review ({reviewRows.length}{queueTotal > PAGE_SIZE ? " on this page" : ""})
                  </h3>
                  {reviewRows.map(row => (
                    <QueueCard
                      key={row.id}
                      row={row}
                      onApprove={() => openOverride(row, "approve")}
                      onReject={() => openOverride(row, "reject")}
                    />
                  ))}
                </div>
              )}
              <Pager page={queuePage} total={queueTotal} onPage={setQueuePage} testId="pager-queue" />
            </>
          )}
        </TabsContent>

        {/* ── Auto-Approved Today Tab ───────────────────────────────────── */}
        <TabsContent value="approved" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Approved today <span className="font-normal text-muted-foreground" data-testid="text-approved-total">({approvedTotal} since midnight Eastern{approvedData?.asOf ? `, checked ${formatDate(approvedData.asOf)}` : ""})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
          {approvedError ? <CrmDataState state="unavailable" message="Today’s approvals could not be loaded." onRetry={()=>void retryApproved()}/> : approvedLoading ? (
                <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : approvedToday.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-8">The rules have not approved a deal today.</p>
              ) : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="text-left pb-2 font-medium">Merchant</th>
                        <th className="text-left pb-2 font-medium">Score</th>
                        <th className="text-left pb-2 font-medium">Monthly card sales</th>
                        <th className="text-left pb-2 font-medium">Effective rate</th>
                        <th className="text-left pb-2 font-medium">Decided</th>
                        <th className="text-left pb-2 font-medium">Deal</th>
                        <th className="text-left pb-2 font-medium"><span className="sr-only">Action</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {approvedToday.map(row => (
                        <tr key={row.id} className="border-b hover:bg-muted/40 transition-colors" data-testid={`row-approved-${row.id}`}>
                          <td className="py-2 font-medium">{merchantName(row)}</td>
                          <td className="py-2">{scoreBadge(row.score)}</td>
                          <td className="py-2 text-muted-foreground">{formatMoney(row.total_volume)}</td>
                          <td className="py-2 text-muted-foreground">{row.effective_rate ? `${row.effective_rate}%` : NOT_RECORDED}</td>
                          <td className="py-2 text-muted-foreground">{formatDate(row.decided_at)}</td>
                          <td className="py-2">
                            {row.deal_id && (
                              <Link href={`/dashboard/pipeline?id=${row.deal_id}`} className="inline-flex min-h-11 items-center underline underline-offset-4" aria-label={`Open the deal for ${merchantName(row)}`}>
                                Open deal
                              </Link>
                            )}
                          </td>
                          <td className="py-2">
                            {row.deal_id && !row.override_action && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-11"
                                onClick={() => openOverride(row, "reject")}
                                data-testid={`button-rescind-${row.id}`}
                              >
                                Return to review
                              </Button>
                            )}
                            {row.override_action && (
                              <span className="text-xs text-muted-foreground">
                                {row.override_action === "reject" ? "Returned to review" : "Approved by a person"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager page={approvedPage} total={approvedTotal} onPage={setApprovedPage} testId="pager-approved" />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Rules Config Tab ─────────────────────────────────────────── */}
        <TabsContent value="config" className="mt-4">
          {rulesError ? <CrmDataState state="unavailable" message="The rules could not be loaded, so they cannot be changed yet." onRetry={()=>void retryRules()}/> : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rules for approving a deal</CardTitle>
              <p className="text-sm text-muted-foreground" data-testid="text-rules-status">
                {rulesNotSet ? "No rules are saved yet, so every deal goes to a person. Fill in the numbers below and save to start using rules." : "A statement review is checked against these numbers."}
              </p>
            </CardHeader>
            <CardContent>
              {rulesLoading ? (
                <div className="space-y-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : (
                <form className="space-y-5 max-w-2xl" noValidate onSubmit={e => { e.preventDefault(); handleRulesSave(); }}>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Label id="label-auto-approve" className="font-medium">Let the rules approve deals</Label>
                      <p id="help-auto-approve" className="text-sm text-muted-foreground">When off, every deal goes to a person</p>
                    </div>
                    <Switch
                      aria-labelledby="label-auto-approve"
                      aria-describedby="help-auto-approve"
                      checked={rulesForm.autoApproveEnabled ?? false}
                      onCheckedChange={v => setRulesForm(f => ({ ...f, autoApproveEnabled: v }))}
                      data-testid="switch-auto-approve"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {RULE_FIELDS.map(field => {
                      const invalid = ruleProblem?.key === field.key;
                      return (
                        <div key={field.key} className="flex flex-col gap-1.5">
                          <Label htmlFor={field.id}>{field.label}</Label>
                          <Input
                            id={field.id}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step={field.step ?? "any"}
                            className="min-h-11"
                            aria-invalid={invalid}
                            aria-describedby={`${field.id}-help`}
                            data-testid={field.testId}
                            value={rulesForm[field.key] ?? ""}
                            onChange={e => { setRuleProblem(null); setRulesForm(f => ({ ...f, [field.key]: e.target.value })); }}
                          />
                          <p id={`${field.id}-help`} className={invalid ? "text-sm text-[hsl(var(--crm-danger-text))]" : "text-sm text-muted-foreground"} role={invalid ? "alert" : undefined}>{invalid ? ruleProblem.message : field.help}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="blocked">Processors that put a deal on hold</Label>
                    <Input
                      id="blocked"
                      className="min-h-11"
                      placeholder="Example Processor, Another Processor"
                      aria-describedby="blocked-help"
                      data-testid="input-blocked-processors"
                      value={blockedInput ?? (rules?.blockedProcessors ?? []).join(", ")}
                      onChange={e => setBlockedInput(e.target.value)}
                    />
                    <p id="blocked-help" className="text-sm text-muted-foreground">Separate names with commas. Leave empty for none.</p>
                  </div>

                  <Button type="submit" className="min-h-11" disabled={rulesMutation.isPending} data-testid="button-save-rules">
                    {rulesMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Save rules
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Override Dialog */}
      <Dialog open={!!overrideDialog} onOpenChange={(open) => { if (!open && !overrideMutation.isPending) { setOverrideDialog(null); setOverrideNote(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {overrideDialog?.action === "approve" ? "Approve this deal?" : "Return this deal to review?"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              {overrideDialog?.action === "approve"
                ? "The deal moves to “Proposal sent”. Your name and reason are kept in the deal history."
                : "The deal moves to “Review in progress”. Your name and reason are kept in the deal history, and the team is told once sending is allowed."}
            </p>
            <div className="space-y-1">
              <Label htmlFor="override-note">Reason</Label>
              <Textarea
                id="override-note"
                placeholder="At least 3 characters"
                value={overrideNote}
                onChange={e => setOverrideNote(e.target.value)}
                rows={3}
                data-testid="input-override-note"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" className="min-h-11" disabled={overrideMutation.isPending} onClick={() => { setOverrideDialog(null); setOverrideNote(""); }}>
                Cancel
              </Button>
              <Button
                variant={overrideDialog?.action === "approve" ? "default" : "destructive"}
                className="min-h-11"
                onClick={handleOverrideSubmit}
                disabled={overrideMutation.isPending || overrideNote.trim().length < 3}
                data-testid="button-override-confirm"
              >
                {overrideMutation.isPending && (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                )}
                {overrideDialog?.action === "approve" ? "Approve deal" : "Return to review"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
}

/** Older decisions carry a "REVIEW:" or "HOLD:" prefix; the badge already says that. */
const reasonText = (reason: string): ReactNode => reason.replace(/^[A-Z ]+:\s*/, "");

interface QueueCardProps {
  row: QueueRow;
  onApprove: () => void;
  onReject: () => void;
}

function QueueCard({ row, onApprove, onReject }: QueueCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showConditions, setShowConditions] = useState(false);
  const isHold = row.decision === "hold";
  const reasons = row.reasons ?? [];

  return (
    <Card
className={isHold ? "border-l-4 !border-l-[hsl(var(--brand-red))]" : undefined}
      data-testid={`card-queue-${row.id}`}
    >
      <CardContent className="py-3 px-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1 basis-72 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="min-w-0 break-words text-base font-semibold" data-testid={`text-merchant-name-${row.id}`}>
                {merchantName(row)}
              </span>
              {decisionBadge(row.decision, row.override_action)}
              <span className="text-sm text-muted-foreground">Score {scoreBadge(row.score)} of 100</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Monthly card sales: {formatMoney(row.total_volume, { empty: "not recorded" })}. Effective rate: {row.effective_rate ? `${row.effective_rate}%` : "not recorded"}. Checked {formatDate(row.decided_at)}.
            </p>
            {reasons.length > 0 && (
              <ul className="space-y-0.5 text-sm list-disc pl-5" data-testid={`list-reasons-${row.id}`}>
                {(expanded ? reasons : reasons.slice(0, 2)).map((r, i) => <li key={i}>{reasonText(r)}</li>)}
              </ul>
            )}
            {reasons.length > 2 && (
              <button
                type="button"
                onClick={() => setExpanded(e => !e)}
                aria-expanded={expanded}
                className="min-h-11 text-sm underline underline-offset-4"
                data-testid={`button-expand-reasons-${row.id}`}
              >
                {expanded ? "Show fewer reasons" : `Show ${plural(reasons.length - 2, "more reason")}`}
              </button>
            )}
          </div>
          {!row.override_action && row.deal_id && (
            <div className="flex shrink-0 gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={onReject}
                data-testid={`button-reject-${row.id}`}
              >
                Return to review
              </Button>
              <Button
                className="min-h-11"
                onClick={onApprove}
                data-testid={`button-approve-${row.id}`}
              >
                Approve
              </Button>
            </div>
          )}
        </div>
        {row.deal_id && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2">
            <Link href={`/dashboard/pipeline?id=${row.deal_id}`} className="inline-flex min-h-11 items-center px-2 text-sm underline underline-offset-4">Open deal</Link>
            <Button size="sm" variant="ghost" className="min-h-[44px] px-2" aria-expanded={showConditions}
              onClick={() => setShowConditions((v) => !v)} data-testid={`button-conditions-${row.id}`}>
              {showConditions ? "Hide what the merchant owes" : "What the merchant still owes"}
            </Button>
            {showConditions && <div className="min-w-0 basis-full"><ConditionsPanel dealId={row.deal_id} /></div>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
