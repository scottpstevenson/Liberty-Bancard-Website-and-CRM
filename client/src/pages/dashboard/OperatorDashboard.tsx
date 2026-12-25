import { Link as DashboardLink } from "wouter";
import { systemState, systemUrl, operatorViews } from "@/lib/crm-destination-state";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ContentOrganicKpiPanel } from "@/components/ContentOrganicKpiPanel";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { StatusSummary, TechnicalSection, type StatusItem, type StatusTone } from "@/components/operator/StatusSummary";
import { countText, plainLabel } from "@/lib/plain-label";
import { requestProblem } from "@/lib/request-problem";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { StaffTable } from "@/components/crm/StaffTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Activity, AlertTriangle, BarChart3, CheckCircle2, Clock, Loader2, Mail, Send, Shield, TrendingUp, Users, XCircle, Zap, Eye, ChevronRight, ChevronDown, GitMerge, Bot, Hash, Play, Flag, Database, Target, Server, ShieldCheck, Upload, LayoutDashboard, Menu, GitBranch, Megaphone, Sparkles, Settings, Link2, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSearch, useLocation } from "wouter";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger,
} from "@/components/ui/sheet";
import { ALeadQueue } from "./sdr/ALeadQueue";
import { LeadQueuePanel } from "@/components/dashboard/LeadQueuePanel";
import LaunchReadinessPage from "./LaunchReadiness";
import AiLearningCenter from "./AiLearningCenter";
import type { OperatorSdrStatsResponse } from "@shared/operator-dashboard-types";
import { AiActivityPanel, AiHealthPanel, ConversionPanel, DeploymentReadinessCard, GhlDeferredQueuePanel, LifecycleCommandCenter, NewLeadEnrollPanel, RegistryImportPanel, SaveCasesPanel, ScoreAllPanel, SdrCommandCenter, SerperControlPanel, StageHealthPanel, StatementUploadFailuresPanel, VerticalCoveragePanel } from "@/components/operator/InsightPanels";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Heading, Loaded, BounceFailurePanel, CommHealthPanel, DeletedRecordsPanel, GhlConnectionPanel, GhlInvalidContactsPanel, JobHealthPanel, LowConfidencePanel, OperatorKpiPanel, PipelineSilenceThresholdsPanel, ReadinessChecklistWidget, RecentSendsWidget, SendMonitoringPanel, SilentSequencesWidget, StuckLeadsPanel, SubjectAuditPanel, SyncConflictsPanel, WebhookEventViewer, WorkerHeartbeatPanel, WorkerIntervalsPanel } from "@/components/operator/MonitorPanels";

interface QueueMetric {
  name: string; waiting: number; active: number; failed: number; paused: boolean;
  lastCompletedAt: string | null; lastRetainedRedisCompletedAt?: string | null; workerSelected?: boolean; workerActive?: boolean;
}
interface DlqItem { id: string; queue: string; failedReason: string | null; attemptsMade: number; failedAt: string | number | null }
interface QueueMetricsData { status?: "ok" | "not_initialized" | "degraded"; queues: QueueMetric[]; queueMode?: string }
interface QueueHistoryResponse { status: "ok" | "not_initialized"; history: Record<string, Array<{ label: string; completed: number; failed: number }>> }
interface DlqResponse { status: "ok" | "not_initialized" | "degraded"; items: DlqItem[]; complete: boolean }
type QueueQuestion = { kind: "pause" | "resume" | "retry" | "discard"; id: string; job: string };
const QUEUE_QUESTIONS: Record<QueueQuestion["kind"], { title: (job: string) => string; text: string; confirm: string; done: string; method: "POST" | "DELETE"; url: (id: string) => string; destructive?: boolean }> = {
  pause: { title: (job) => `Pause "${job}"?`, text: "Its work waits until someone starts it again.", confirm: "Pause job", done: "Job paused", method: "POST", url: (id) => `/api/operator/queue/${id}/pause` },
  resume: { title: (job) => `Start "${job}" again?`, text: "Work that has been waiting will run now. The outreach pause still applies.", confirm: "Start job", done: "Job started", method: "POST", url: (id) => `/api/operator/queue/${id}/resume` },
  retry: { title: () => "Start this work again?", text: "The CRM repeats the work that failed.", confirm: "Start again", done: "Started again", method: "POST", url: (id) => `/api/operator/queue-dlq/${encodeURIComponent(id)}/retry` },
  discard: { title: () => "Delete this failed work?", text: "It will not run, and this cannot be undone.", confirm: "Delete", done: "Deleted", method: "DELETE", url: (id) => `/api/operator/queue-dlq/${encodeURIComponent(id)}`, destructive: true },
};

function QueueMetricsPanel() {
  const { toast } = useToast();
  const [question, setQuestion] = useState<QueueQuestion | null>(null);
  const [problem, setProblem] = useState("");
  const { data: metrics, isLoading: metricsLoading, isError: metricsError, refetch: refetchMetrics } = useQuery<QueueMetricsData>({ queryKey: ["/api/operator/queue-metrics"], refetchInterval: 15000 });
  const { data: historyData } = useQuery<QueueHistoryResponse>({ queryKey: ["/api/operator/queue-history"], refetchInterval: 60000 });
  const { data: dlqData, isLoading: dlqLoading, isError: dlqError, refetch: refetchDlq } = useQuery<DlqResponse>({ queryKey: ["/api/operator/queue-dlq"], refetchInterval: 30000 });
  const act = useMutation({
    mutationFn: (q: QueueQuestion) => apiRequest(QUEUE_QUESTIONS[q.kind].method, QUEUE_QUESTIONS[q.kind].url(q.id)),
    onSuccess: (_data, q) => {
      setQuestion(null);
      toast({ title: QUEUE_QUESTIONS[q.kind].done });
      void queryClient.invalidateQueries({ queryKey: ["/api/operator/queue-dlq"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/operator/queue-metrics"] });
    },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  const ask = (next: QueueQuestion) => { setProblem(""); setQuestion(next); };

  const queueList = Array.isArray(metrics?.queues) ? metrics.queues : [];
  const dlqList = Array.isArray(dlqData?.items) ? dlqData.items : [];
  const queueUnavailable = metricsError || metrics?.status === "not_initialized" || (metrics?.status === "degraded" && queueList.length === 0);
  const dlqUnavailable = dlqError || dlqData?.status === "not_initialized" || dlqData?.status === "degraded";
  const total = (key: "active" | "waiting" | "failed") => (metricsLoading || queueUnavailable ? "–" : countText(queueList.reduce((sum, q) => sum + q[key], 0)));
  const state = (q: QueueMetric) => (q.workerSelected === false ? "Off" : q.paused ? "Paused" : q.workerActive === false ? "Not started" : q.lastCompletedAt ? "Running" : "Ready, has not run yet");
  const when = (value: string | number | null | undefined, empty: string) => (value ? formatBusinessDateTime(new Date(value)) : empty);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold">Background work</h2><p className="text-sm text-muted-foreground">Jobs the CRM does by itself, such as reminders and updates.</p></div>
          <Button variant="outline" className="min-h-11" onClick={() => void refetchMetrics()} data-testid="btn-refresh-queues">Check again</Button>
        </div>
        {!metricsLoading && queueUnavailable && <div data-testid="queue-unavailable-state"><StatusSummary label="Background work" headline="Background work is not running here" items={[{ id: "queue", label: "What this means", tone: "unknown", status: "nothing could be counted", text: "The CRM could not reach the service that runs these jobs. If this lasts, ask your developer to check it." }]} /></div>}
        {!queueUnavailable && metrics?.status === "degraded" && <p className="text-sm" data-testid="queue-degraded-state">Some jobs could not be read, so these numbers may be incomplete.</p>}
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border">
          {([["active", "Working now"], ["waiting", "Waiting"], ["failed", "Failed"]] as const).map(([key, label]) => <div key={key} className="bg-card px-4 py-3" data-testid={`card-queue-${key}`}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{total(key)}</dd></div>)}
        </dl>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="text-lg font-semibold">Failed work{dlqList.length > 0 && <span data-testid="badge-dlq-count">: {dlqList.length}</span>}</h2><Button variant="outline" className="min-h-11" onClick={() => void refetchDlq()} aria-label="Check failed work again" data-testid="btn-refresh-dlq">Check again</Button></div>
        {dlqLoading ? <CrmDataState state="loading" message="Reading failed work…" />
          : dlqUnavailable ? <p className="rounded-lg border bg-card px-4 py-6 text-sm text-muted-foreground" data-testid="dlq-unavailable-state">Failed work could not be read. There may be some.</p>
          : dlqList.length === 0 ? <p className="rounded-lg border bg-card px-4 py-6 text-sm text-muted-foreground" data-testid="no-dlq-message">No failed work was found.</p>
          : <ul className="divide-y rounded-lg border bg-card text-sm">{dlqList.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid={`dlq-item-${item.id}`}>
            <div className="min-w-0"><p className="font-medium">{plainLabel(item.queue)}</p><p className="text-muted-foreground">Tried {plural(item.attemptsMade, "time")}. Failed {when(item.failedAt, "at an unknown time")}.</p></div>
            <div className="flex gap-2"><Button variant="outline" className="min-h-11" onClick={() => ask({ kind: "retry", id: item.id, job: plainLabel(item.queue) })} data-testid={`btn-retry-dlq-${item.id}`}>Start again</Button><Button variant="ghost" className="min-h-11" onClick={() => ask({ kind: "discard", id: item.id, job: plainLabel(item.queue) })} data-testid={`btn-discard-dlq-${item.id}`}>Delete</Button></div>
          </li>)}</ul>}
      </section>

      {!queueUnavailable && queueList.length > 0 && <TechnicalSection title={`Every job (${queueList.length})`} defaultOpen>
        <StaffTable aria-label="Background jobs" singleAction><TableHeader><TableRow><TableHead>Job</TableHead><TableHead>State</TableHead><TableHead>Working</TableHead><TableHead>Waiting</TableHead><TableHead>Failed</TableHead><TableHead>Last run</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
          <TableBody>{queueList.map((q) => <TableRow key={q.name} data-testid={`row-queue-${q.name}`}><TableCell>{plainLabel(q.name)}</TableCell><TableCell>{state(q)}</TableCell><TableCell>{q.active}</TableCell><TableCell>{q.waiting}</TableCell><TableCell>{q.failed}</TableCell><TableCell>{when(q.lastCompletedAt ?? q.lastRetainedRedisCompletedAt, "Not since the last restart")}</TableCell>
            <TableCell><Button variant="outline" className="min-h-11" onClick={() => ask({ kind: q.paused ? "resume" : "pause", id: q.name, job: plainLabel(q.name) })} aria-label={`${q.paused ? "Start" : "Pause"} ${plainLabel(q.name)}`} data-testid={q.paused ? `btn-resume-queue-${q.name}` : `btn-pause-queue-${q.name}`}>{q.paused ? "Start" : "Pause"}</Button></TableCell></TableRow>)}</TableBody></StaffTable>
      </TechnicalSection>}
      {(dlqList.length > 0 || historyData?.status === "ok" || metrics?.queueMode) && <TechnicalSection><div className="space-y-2 text-sm text-muted-foreground">
        {metrics?.queueMode && <p>Queue mode: {metrics.queueMode}.{queueUnavailable && " Background work needs REDIS_URL."}</p>}
        {historyData?.status === "ok" && Object.entries(historyData.history).map(([name, hours]) => { const done = hours.reduce((n, h) => n + h.completed, 0), failed = hours.reduce((n, h) => n + h.failed, 0); return done + failed > 0 ? <p key={name}>{name}: {done} done and {failed} failed in 24 hours, since the last restart.</p> : null; })}
        {dlqList.map((item) => <p key={item.id} className="break-words">{item.id}: {item.failedReason ?? "no reason recorded"}</p>)}
      </div></TechnicalSection>}

      {question && <ConfirmDialog open title={QUEUE_QUESTIONS[question.kind].title(question.job)} description={QUEUE_QUESTIONS[question.kind].text} confirmLabel={QUEUE_QUESTIONS[question.kind].confirm} destructive={QUEUE_QUESTIONS[question.kind].destructive} busy={act.isPending} problem={problem} onClose={() => setQuestion(null)} onConfirm={() => act.mutate(question)} testId="dialog-queue" />}
    </div>
  );
}

// ─── IA Rebuild (#625): Grouped Navigation ─────────────────────────────────────

interface OperatorNavItem {
  value: string;
  label: string;
  icon?: any;
}

interface OperatorNavGroup {
  id: string;
  label: string;
  icon: any;
  items: OperatorNavItem[];
}

const OPERATOR_NAV_GROUPS: OperatorNavGroup[] = [
  {
    id: "pipeline",
    label: "Leads and deals",
    icon: GitBranch,
    items: [
      { value: "lifecycle", label: "Contacts by stage", icon: Users },
      { value: "conversion", label: "Conversion", icon: TrendingUp },
      { value: "stuck-leads", label: "Leads waiting too long", icon: AlertTriangle },
      { value: "lead-queue-health", label: "Speed to lead", icon: Clock },
      { value: "stage-health", label: "Deals by stage", icon: Activity },
      { value: "vertical-coverage", label: "Industries", icon: BarChart3 },
      { value: "statement-upload", label: "Statement uploads", icon: Upload },
    ],
  },
  {
    id: "sdr",
    label: "Outreach",
    icon: Megaphone,
    items: [
      { value: "a-lead-queue", label: "Best leads to review", icon: ListChecks },
      { value: "sdr", label: "Outreach activity", icon: Bot },
      { value: "recent-sends", label: "Recent messages", icon: Send },
      { value: "send-monitoring", label: "Sending today", icon: Activity },
      { value: "silent-sequences", label: "Sequences not sending", icon: Flag },
      { value: "pipeline-silence-thresholds", label: "Quiet sequence alerts", icon: Settings },
      { value: "bounce-failure", label: "Bounces and failures", icon: XCircle },
      { value: "comm-health", label: "Email health", icon: Mail },
    ],
  },
  {
    id: "ai",
    label: "AI and content",
    icon: Sparkles,
    items: [
      { value: "ai-health", label: "AI health", icon: ShieldCheck },
      { value: "ai-activity", label: "AI activity", icon: Activity },
      { value: "ai-learning-center", label: "AI suggestions to approve", icon: Sparkles },
      { value: "low-confidence", label: "Replies AI was unsure about", icon: Eye },
      { value: "subject-audit", label: "Email subject lines", icon: Mail },
      { value: "content-organic", label: "Website content", icon: BarChart3 },
    ],
  },
  {
    id: "integrations",
    label: "Connections",
    icon: Link2,
    items: [
      { value: "ghl-connection", label: "GoHighLevel connection", icon: Zap },
      { value: "sync-conflicts", label: "Details that do not match", icon: GitMerge },
      { value: "ghl-invalid-contacts", label: "Contacts GoHighLevel refused", icon: XCircle },
      { value: "serper-control", label: "Business search", icon: Shield },
      { value: "webhook-events", label: "Incoming events", icon: Hash },
      { value: "registry-import", label: "State registry import", icon: Database },
      { value: "ghl-deferred-queue", label: "Contacts waiting to join", icon: Clock },
      { value: "save-cases", label: "Merchants at risk", icon: ShieldCheck },
    ],
  },
  {
    id: "lead-scoring",
    label: "Lead scores",
    icon: Target,
    items: [
      { value: "score-all", label: "Score all contacts", icon: BarChart3 },
      { value: "new-lead-enroll", label: "New lead sequences", icon: ListChecks },
    ],
  },
  {
    id: "system",
    label: "System",
    icon: Settings,
    items: [
      { value: "kpis", label: "Key numbers", icon: BarChart3 },
      { value: "readiness", label: "Setup checks", icon: CheckCircle2 },
      { value: "job-health", label: "Scheduled jobs", icon: Server },
      { value: "queue-metrics", label: "Background work", icon: Zap },
      { value: "worker-intervals", label: "How often jobs run", icon: Clock },
      { value: "worker-heartbeats", label: "Job activity", icon: Activity },
      { value: "deleted-records", label: "Deleted in GoHighLevel", icon: XCircle },
      { value: "outbound-preflight", label: "Before sending", icon: CheckCircle2 },
      { value: "queue-holds", label: "Held work", icon: Server },
      { value: "data-health", label: "Data health", icon: Database },
      { value: "system-audit", label: "Weekly system check", icon: Shield },
      { value: "launch-readiness", label: "Launch checks", icon: CheckCircle2 },
      { value: "data-quality", label: "Email checks", icon: Database },
      { value: "deliverability-settings", label: "Email sending limits", icon: Activity },
    ],
  },
];

const ALL_OPERATOR_VIEWS = new Set<string>([
  "command-center",
  ...OPERATOR_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.value)),
]);

function getOperatorViewLabel(view: string): string {
  if (view === "command-center") return "Overview";
  for (const g of OPERATOR_NAV_GROUPS) {
    const item = g.items.find((i) => i.value === view);
    if (item) return item.label;
  }
  return "Overview";
}

/** A view whose work happens on its own page. */
function OtherPage({ title, href, link, children }: { title: string; href: string; link: string; children: string }) {
  return <div className="space-y-4"><Heading title={title}>{children}</Heading><Button asChild className="min-h-11"><DashboardLink href={href}>{link}</DashboardLink></Button></div>;
}

function renderOperatorView(view: string) {
  switch (view) {
    case "command-center":
      return <CommandCenter />;
    case "lifecycle":
      return <LifecycleCommandCenter />;
    case "conversion":
      return <ConversionPanel />;
    case "stuck-leads":
      return <StuckLeadsPanel />;
    case "vertical-coverage":
      return <VerticalCoveragePanel />;
    case "statement-upload":
      return <StatementUploadFailuresPanel />;
    case "lead-queue-health":
      return <LeadQueuePanel />;
    case "a-lead-queue":
      return <ALeadQueue />;
    case "sdr":
      return <SdrCommandCenter />;
    case "recent-sends":
      return <RecentSendsWidget />;
    case "send-monitoring":
      return <SendMonitoringPanel />;
    case "silent-sequences":
      return <SilentSequencesWidget />;
    case "pipeline-silence-thresholds":
      return <PipelineSilenceThresholdsPanel />;
    case "bounce-failure":
      return <BounceFailurePanel />;
    case "comm-health":
      return <CommHealthPanel />;
    case "ai-learning-center":
      return <AiLearningCenter />;
    case "ai-health":
      return <AiHealthPanel />;
    case "ai-activity":
      return <AiActivityPanel />;
    case "low-confidence":
      return <LowConfidencePanel />;
    case "subject-audit":
      return <SubjectAuditPanel />;
    case "content-organic":
      return <ContentOrganicKpiPanel />;
    case "ghl-deferred-queue":
      return <GhlDeferredQueuePanel />;
    case "save-cases":
      return <SaveCasesPanel />;
    case "ghl-connection":
      return <GhlConnectionPanel />;
    case "sync-conflicts":
      return <SyncConflictsPanel />;
    case "ghl-invalid-contacts":
      return <GhlInvalidContactsPanel />;
    case "serper-control":
      return <SerperControlPanel />;
    case "webhook-events":
      return <WebhookEventViewer />;
    case "registry-import":
      return <RegistryImportPanel />;
    case "kpis":
      return <OperatorKpiPanel />;
    case "readiness":
      return (
        <div className="space-y-4">
          <ReadinessChecklistWidget />
          <DeploymentReadinessCard />
        </div>
      );
    case "job-health":
      return <JobHealthPanel />;
    case "queue-metrics":
      return <QueueMetricsPanel />;
    case "worker-intervals":
      return <WorkerIntervalsPanel />;
    case "worker-heartbeats":
      return <WorkerHeartbeatPanel />;
    case "deleted-records":
      return <DeletedRecordsPanel />;
    case "launch-readiness":
      return <LaunchReadinessPage />;
    case "deliverability-settings":
      return <OtherPage title="Email sending limits" href="/dashboard/deliverability-settings" link="Open email sending limits">How many emails can go out each day, and when sending stops by itself.</OtherPage>;
    case "outbound-preflight":
      return <OtherPage title="Checks before outreach" href="/dashboard/outbound-preflight" link="Open the checks">What must be in place before any outreach can be sent.</OtherPage>;
    case "queue-holds":
      return <OtherPage title="Work on hold" href="/dashboard/queue-holds" link="Open work on hold">Work that is waiting because someone paused it, and what would happen if it started again.</OtherPage>;
    case "data-health":
      return <OtherPage title="Data health" href="/dashboard/data-health" link="Open data health">Records with missing or broken links, and how to repair them.</OtherPage>;
    case "system-audit":
      return <OtherPage title="Weekly check" href="/dashboard/system-audit" link="Open the weekly check">The result of the weekly check of the whole CRM.</OtherPage>;
    case "data-quality":
      return <ZbBacklogPanel />;

    case "score-all":
      return <ScoreAllPanel />;
    case "bulk-enroll":
      return <BulkEnrollPanel />;
    case "stage-health":
      return <StageHealthPanel />;
    case "new-lead-enroll":
      return <NewLeadEnrollPanel />;
    default:
      return <CommandCenter />;
  }
}

function OperatorNavRail({
  view,
  onSelect,
  collapsedGroups,
  toggleGroup,
}: {
  view: string;
  onSelect: (v: string) => void;
  collapsedGroups: Record<string, boolean>;
  toggleGroup: (id: string, collapsed: boolean) => void;
}) {
  return (
    <nav className="space-y-1" data-testid="operator-nav-rail">
      <button
        type="button"
        onClick={() => onSelect("command-center")}
        className={cn(
          "flex items-center gap-2 w-full rounded-md px-3 py-2 text-sm font-medium transition-colors",
          view === "command-center"
            ? "bg-primary text-primary-foreground"
            : "hover-elevate text-foreground/80",
        )}
        data-testid="nav-command-center"
      >
        <LayoutDashboard className="w-4 h-4 shrink-0" />
        Overview
      </button>

      {OPERATOR_NAV_GROUPS.map((group) => {
        const collapsed = collapsedGroups[group.id] ?? !group.items.some((item) => item.value === view);
        const GroupIcon = group.icon;
        return (
          <div key={group.id} className="pt-2">
            <button
              type="button"
              onClick={() => toggleGroup(group.id, !collapsed)}
              className="flex min-h-9 items-center gap-2 w-full px-3 py-1.5 text-sm font-medium text-muted-foreground max-lg:min-h-11 hover:text-foreground transition-colors"
              data-testid={`nav-group-${group.id}`}
              aria-expanded={!collapsed}
            >
              <GroupIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1 text-left">{group.label}</span>
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
            {!collapsed && (
              <div className="space-y-0.5 mt-0.5">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const active = item.value === view;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onSelect(item.value)}
                      className={cn(
                        "flex min-h-9 items-center gap-2 w-full rounded-md pl-8 pr-3 py-1.5 text-left text-sm transition-colors max-lg:min-h-11",
                        active
                          ? "bg-primary/10 text-primary font-medium"
                          : "hover-elevate text-foreground/80",
                      )}
                      data-testid={`nav-item-${item.value}`}
                    >
                      {ItemIcon && <ItemIcon className="w-3.5 h-3.5 shrink-0" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function OperatorNavShell() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const view = systemState(search, true).view;

  const setView = (v: string) => {
    if (!(operatorViews as readonly string[]).includes(v)) return;
    navigate(systemUrl(search, window.location.hash, "monitor", v as typeof operatorViews[number]));
    setDrawerOpen(false);
  };

  const toggleGroup = (id: string, collapsed: boolean) =>
    setCollapsedGroups((prev) => ({ ...prev, [id]: collapsed }));

  const railProps = { view, onSelect: setView, collapsedGroups, toggleGroup };

  return (
    <div className="flex gap-6 items-start">
      <aside
        className="hidden lg:block w-60 shrink-0 sticky top-4 self-start max-h-[calc(100vh-2rem)] overflow-y-auto pr-1"
        data-testid="operator-rail-desktop"
      >
        <OperatorNavRail {...railProps} />
      </aside>

      <div className="flex-1 min-w-0">
        <div className="lg:hidden mb-4">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" className="min-h-11 w-full justify-start" aria-label={`Change view. Showing ${getOperatorViewLabel(view)}`} data-testid="button-operator-nav-toggle">
                <Menu className="w-4 h-4 mr-2" />
                {getOperatorViewLabel(view)}
                <ChevronDown className="ml-auto h-4 w-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 overflow-y-auto">
              <SheetHeader>
                <SheetTitle>Choose a view</SheetTitle>
              </SheetHeader>
              <div className="mt-4">
                <OperatorNavRail {...railProps} />
              </div>
            </SheetContent>
          </Sheet>
        </div>

        <div data-testid={`operator-view-${view}`}>
          {renderOperatorView(view)}
        </div>
      </div>
    </div>
  );
}

// ─── IA Rebuild (#625): Command Center landing ─────────────────────────────────

function CommandCenter() {
  const readiness = useQuery<{
    ready: boolean;
    passCount: number;
    totalChecks: number;
    checks: { id: string; label: string; ok: boolean; detail: string }[];
  }>({ queryKey: ["/api/operator/readiness-checks"], refetchInterval: 60000, retry: false });

  const queue = useQuery<QueueMetricsData>({
    queryKey: ["/api/operator/queue-metrics"],
    refetchInterval: 30000,
    retry: false,
  });

  const dlq = useQuery<DlqResponse>({
    queryKey: ["/api/operator/queue-dlq"],
    refetchInterval: 30000,
    retry: false,
  });

  const circuit = useQuery<{
    circuitOpen: boolean;
    consecutiveFailures: number;
    threshold: number;
    lastTripReason?: string | null;
  }>({ queryKey: ["/api/ghl/circuit-status"], refetchInterval: 60000, retry: false });

  const sdr = useQuery<OperatorSdrStatsResponse>({
    queryKey: ["/api/operator/sdr-stats"],
    refetchInterval: 60000,
    retry: false,
  });

  const funnel = useQuery<{
    funnel: { stage: string; eventName: string; count: number }[];
    byEvent: Record<string, number>;
    days: number;
  }>({
    queryKey: ["/api/analytics/conversion-funnel", "command-center"],
    queryFn: () => fetch(`/api/analytics/conversion-funnel?days=30`).then((r) => r.json()),
    refetchInterval: 120000,
    retry: false,
  });

  const blocks = useQuery<{
    rows: { channel: string | null; blockReason: string | null; cnt: number }[];
    days: number;
  }>({
    queryKey: ["/api/analytics/channel-block-summary", "command-center"],
    queryFn: () => fetch(`/api/analytics/channel-block-summary?days=30`).then((r) => r.json()),
    refetchInterval: 120000,
    retry: false,
  });

  // Safe, array-guarded query data (never trust query data shape at runtime)
  const dlqList = Array.isArray(dlq.data?.items) ? dlq.data.items : [];
  const queueList = Array.isArray(queue.data?.queues) ? queue.data.queues : [];
  const readinessChecks = Array.isArray(readiness.data?.checks) ? readiness.data.checks : [];
  const senderUtilization = Array.isArray(sdr.data?.senderUtilization) ? sdr.data.senderUtilization : [];
  const sentTodayByChannel = Array.isArray(sdr.data?.sentTodayByChannel) ? sdr.data.sentTodayByChannel : [];
  const funnelRows = Array.isArray(funnel.data?.funnel) ? funnel.data.funnel : [];
  const blockRows = Array.isArray(blocks.data?.rows) ? blocks.data.rows : [];

  // Derived metrics
  const dlqCount = dlqList.length;
  const dlqTruthUnknown = dlq.isError || dlq.data?.status !== "ok" || dlq.data?.complete !== true;
  const totalFailed = queueList.reduce((s, q) => s + (q.failed || 0), 0);
  const anyPaused = queueList.some((q) => q.paused);
  const failedChecks = readinessChecks.filter((c) => !c.ok);
  const stuckCheck = readinessChecks.find((c) => c.id === "no_stuck_leads");
  const circuitOpen = !!circuit.data?.circuitOpen;
  const sendersOver = senderUtilization.filter(
    (s) => s.utilizationPct >= 95 || (s.status && s.status !== "active"),
  );
  const sdrWarnings = Array.isArray(sdr.data?.warnings) ? sdr.data.warnings : [];
  const totalSentToday = sentTodayByChannel.reduce((s, c) => s + c.count, 0);
  const totalBlocked = blockRows
    .filter((r) => r.blockReason)
    .reduce((s, r) => s + Number(r.cnt || 0), 0);
  const topBlock = blockRows
    .filter((r) => r.blockReason)
    .sort((a, b) => Number(b.cnt) - Number(a.cnt))[0];
  const funnelTop = funnelRows[0];
  const funnelTopCount = funnelTop?.count ?? 0;

  const viewLink = (view: string, linkLabel: string) => ({ href: systemUrl("", "", "monitor", view as typeof operatorViews[number]), linkLabel });
  const items: StatusItem[] = [];
  const add = (id: string, label: string, tone: StatusTone, status: string, view: string, linkLabel: string, text?: string) =>
    items.push({ id, testId: `tile-${id}`, label, tone, status, text, ...viewLink(view, linkLabel) });

  if (readiness.data) {
    if (stuckCheck && !stuckCheck.ok) add("stuck", "Leads", "attention", "some have waited more than a day", "stuck-leads", "See waiting leads", stuckCheck.detail);
    if (readiness.data.ready) add("readiness", "Setup", "ok", "complete", "readiness", "See setup checks");
    else add("readiness", "Setup", "off", `${readiness.data.passCount} of ${readiness.data.totalChecks} checks passed`, "readiness", "See setup checks", "Open the checks to see what is missing.");
  } else add("readiness", "Setup", "unknown", "could not be read", "readiness", "See setup checks");

  if (dlqCount > 0) add("queue", "Background work", "attention", `${plural(dlqCount, "failed job")} found`, "queue-metrics", "See failed jobs");
  else if (queue.isError) add("queue", "Background work", "off", "not running here", "queue-metrics", "See background work", "Imports, sequences and reminders do not run by themselves.");
  else if (dlqTruthUnknown) add("queue", "Background work", "unknown", "unknown", "queue-metrics", "See background work", "Failed jobs could not be fully checked, so there may be some that are not shown.");
  else if (anyPaused || totalFailed > 0) add("queue", "Background work", "attention", anyPaused ? "some of it is paused" : `${plural(totalFailed, "job")} failed`, "queue-metrics", "See background work");
  else add("queue", "Background work", "ok", "running", "queue-metrics", "See background work");

  if (!circuit.data) add("ghl", "Updates to GoHighLevel", "unknown", "could not be read", "ghl-connection", "See the connection");
  else if (circuitOpen) add("ghl", "Updates to GoHighLevel", "attention", "stopped after repeated failures", "ghl-connection", "See the connection");
  else if (circuit.data.consecutiveFailures > 0) add("ghl", "Updates to GoHighLevel", "attention", `${plural(circuit.data.consecutiveFailures, "failure")} in a row`, "ghl-connection", "See the connection");
  else add("ghl", "Updates to GoHighLevel", "ok", "not stopped by failures", "ghl-connection", "See the connection", "This does not check that GoHighLevel is connected.");

  if (!sdr.data) add("sdr", "Outreach", "unknown", "could not be read", "sdr", "See outreach activity");
  else if (sendersOver.length > 0) add("sdr", "Outreach", "attention", `${plural(sendersOver.length, "sender address", "sender addresses")} at the limit or switched off`, "sdr", "See outreach activity");
  else if (sdrWarnings.some((w) => /failed/.test(w))) add("sdr", "Outreach", "unknown", "some numbers could not be read", "sdr", "See outreach activity");
  else add("sdr", "Outreach", "ok", totalSentToday ? `${plural(totalSentToday, "message")} sent today` : "nothing sent today", "sdr", "See outreach activity");

  if (!blocks.data) add("blocks", "Messages held back", "unknown", "could not be read", "comm-health", "See why");
  else add("blocks", "Messages held back", totalBlocked > 50 ? "attention" : "ok", totalBlocked ? `${totalBlocked.toLocaleString()} in the last 30 days` : "none in the last 30 days", "comm-health", totalBlocked ? "See why" : "See email health", topBlock?.blockReason ? `Most common reason: ${plainLabel(topBlock.blockReason).toLowerCase()}.` : undefined);

  if (!funnel.data) add("conversion", "Lead activity", "unknown", "could not be read", "conversion", "See conversion");
  else add("conversion", "Lead activity", funnelTopCount > 0 ? "ok" : "off", funnelTopCount > 0 ? "recorded in the last 30 days" : "none recorded in the last 30 days", "conversion", "See conversion");

  const anyLoading = [readiness, queue, dlq, circuit, sdr, funnel, blocks].some((q) => q.isLoading);
  if (anyLoading) return <CrmDataState state="loading" message="Checking what needs you…" />;

  return (
    <div className="space-y-6" data-testid="command-center">
      <StatusSummary items={items} testId="attention-queue" label="What needs attention" note="Checked just now. This updates by itself." />

      <div className="grid gap-6 md:grid-cols-2" data-testid="command-center-snapshots">
        <section aria-labelledby="sent-today" data-testid="snapshot-sends">
          <h2 id="sent-today" className="text-lg font-semibold">Messages sent today</h2>
          {!sdr.data ? <p className="mt-1 text-sm text-muted-foreground">Could not be read.</p> : sentTodayByChannel.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None yet today.</p>
            : <dl className="mt-1 divide-y text-sm">{sentTodayByChannel.map((c) => <div key={c.channel} className="flex justify-between py-2"><dt>{plainLabel(c.channel)}</dt><dd className="font-medium tabular-nums">{c.count.toLocaleString()}</dd></div>)}</dl>}
        </section>
        <section aria-labelledby="lead-steps" data-testid="snapshot-funnel">
          <h2 id="lead-steps" className="text-lg font-semibold">Lead activity, last 30 days</h2>
          {!funnel.data ? <p className="mt-1 text-sm text-muted-foreground">Could not be read.</p> : funnelTopCount === 0 ? <p className="mt-1 text-sm text-muted-foreground">Nothing recorded yet.</p>
            : <dl className="mt-1 divide-y text-sm">{funnelRows.slice(0, 5).map((row) => <div key={row.eventName} className="flex justify-between gap-4 py-2"><dt>{plainLabel(row.stage)}</dt><dd className="font-medium tabular-nums">{row.count.toLocaleString()}</dd></div>)}</dl>}
        </section>
      </div>
    </div>
  );
}

export default function OperatorDashboard() {
  const { toast } = useToast();
  const view = systemState(useSearch(), true).view;
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");

  const digestMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/sdr/operator/send-daily-digest")).json(),
    onSuccess: () => { setAsking(false); toast({ title: "Daily summary emailed" }); },
    onError: (err: Error) => setProblem(requestProblem(err, "The daily summary was not emailed. Try again.")),
  });

  return (
    <div className="space-y-6">
      <CrmPageHeader title="Operations" titleTestId="text-operator-title" description="What is working and what needs you."
        secondaryActions={view === "command-center" ? <Button variant="outline" onClick={() => { setProblem(""); setAsking(true); }} data-testid="button-send-digest">Email today's summary</Button> : undefined} />
      <OperatorNavShell />
      <ConfirmDialog open={asking} title="Email today's summary?" description="The outreach summary for today goes to the person set up to receive it. No customer receives anything."
        confirmLabel="Email summary" busy={digestMutation.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => digestMutation.mutate()} testId="dialog-send-digest" />
    </div>
  );
}

// ── ZeroBounce Backlog Panel ──────────────────────────────────────────────────
function ZbBacklogPanel() {
  const query = useCrmQuery<{ unvalidated_email: number }>({ queryKey: ["/api/contacts/quality-summary"] });
  return <div className="space-y-4"><Heading title="Email checks">An address must be checked before outreach can use it.</Heading>
    <Loaded query={query} what="the email checks">{(d) => <StatusSummary label="Email checks" items={[{ id: "emails", label: "Emails not checked yet", tone: d.unvalidated_email > 0 ? "attention" : "ok", status: d.unvalidated_email > 0 ? d.unvalidated_email.toLocaleString() : "none", href: "/dashboard/data-quality", linkLabel: "Open data quality" }]} />}</Loaded></div>;
}

// ─── Bulk Enroll Panel ─────────────────────────────────────────────────────────

interface BulkEnrollStatus {
  status: "idle" | "running" | "complete" | "cancelled" | "failed";
  sequenceId: number;
  vertical: string;
  minScore: number;
  total: number;
  processed: number;
  enrolled: number;
  alreadyEnrolled: number;
  dncBlocked: number;
  optOutBlocked: number;
  contactabilityBlocked: number;
  pewcBlocked: number;
  missingContactMethod: number;
  eligibilityBlocked: number;
  errors: number;
  startedAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
  error?: string | null;
  jobRunning?: boolean;
}

interface BulkEnrollPreview {
  total: number;
  eligible: number;
  alreadyEnrolled: number;
  dncBlocked: number;
  optOutBlocked: number;
  contactabilityBlocked: number;
  pewcBlocked: number;
  missingContactMethod: number;
  eligibilityBlocked: number;
  sequenceChannelLabel: string;
  requiresTypedConfirmation: boolean;
}

interface SequenceOption {
  id: number;
  name: string;
  status: string;
  vertical?: string | null;
  sequenceFamily?: string | null;
}

function BulkEnrollPanel() {
  const { toast } = useToast();
  const [vertical, setVertical] = useState("");
  const [minScore, setMinScore] = useState(70);
  const [sequenceId, setSequenceId] = useState<number | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [preview, setPreview] = useState<BulkEnrollPreview | null>(null);

  const { data: status, refetch: refetchStatus } = useQuery<BulkEnrollStatus>({
    queryKey: ["/api/admin/contacts/bulk-enroll/status"],
    refetchInterval: (data) => (data?.state?.data?.jobRunning ? 3000 : false),
  });

  const { data: sequences } = useQuery<SequenceOption[]>({
    queryKey: ["/api/sequences"],
  });

  const activeSequences = (sequences ?? []).filter(s => s.status === "active");

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!vertical.trim()) throw new Error("Vertical is required.");
      if (!sequenceId) throw new Error("Select a sequence.");
      const res = await apiRequest("POST", "/api/admin/contacts/bulk-enroll/preview", {
        vertical: vertical.trim(),
        minScore,
        sequenceId,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Preview failed");
      return body as BulkEnrollPreview;
    },
    onSuccess: (data) => setPreview(data),
    onError: (err: any) => toast({ title: "Preview failed", description: err.message, variant: "destructive" }),
  });

  const enrollMutation = useMutation({
    mutationFn: async () => {
      if (!vertical.trim()) throw new Error("Vertical is required.");
      if (!sequenceId) throw new Error("Select a sequence.");
      const res = await apiRequest("POST", "/api/admin/contacts/bulk-enroll", {
        vertical: vertical.trim(),
        minScore,
        sequenceId,
        confirmed: true,
        confirmationText: confirmText || undefined,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Enrollment failed");
      return body;
    },
    onSuccess: (data) => {
      toast({ title: "Bulk enrollment started", description: `Enrolling ${data.eligible ?? ""} contacts` });
      setConfirmText("");
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/contacts/bulk-enroll/status"] });
    },
    onError: (err: any) => toast({ title: "Enrollment failed", description: err.message, variant: "destructive" }),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/contacts/bulk-enroll/cancel");
      if (!res.ok) { const b = await res.json(); throw new Error(b.message); }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Cancel requested" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/contacts/bulk-enroll/status"] });
    },
    onError: (err: any) => toast({ title: "Cancel failed", description: err.message, variant: "destructive" }),
  });

  const isRunning = status?.jobRunning || status?.status === "running";
  const pct = status && status.total > 0 ? Math.round((status.processed / status.total) * 100) : 0;
  const needsTypedConfirm = preview?.requiresTypedConfirmation ?? false;
  const canEnroll = !!(vertical.trim() && sequenceId && (!needsTypedConfirm || confirmText === "ENROLL") && !isRunning);

  return (
    <div className="space-y-4" data-testid="panel-bulk-enroll">
      <div>
        <h3 className="text-lg font-semibold">Bulk Enroll Hot/Warm Contacts</h3>
        <p className="text-xs text-muted-foreground">
          Enroll scored contacts into a sequence by vertical. DNC, opt-out, PEWC, and contactability gates are enforced. No deals created. No outbound sends triggered directly.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Filters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium">Vertical</p>
              <Input
                value={vertical}
                onChange={e => { setVertical(e.target.value); setPreview(null); }}
                placeholder="e.g. restaurant, dental, retail"
                data-testid="input-bulk-enroll-vertical"
              />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">Min Lead Score</p>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={minScore}
                  onChange={e => { setMinScore(Number(e.target.value)); setPreview(null); }}
                  className="w-24"
                  data-testid="input-bulk-enroll-minscore"
                />
                <span className="text-xs text-muted-foreground">0–100 (default 70 = Hot+Warm)</span>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium">Sequence</p>
            {activeSequences.length === 0 ? (
              <p className="text-xs text-muted-foreground">No active sequences found. Activate a sequence first.</p>
            ) : (
              <Select value={sequenceId?.toString() ?? ""} onValueChange={v => { setSequenceId(Number(v)); setPreview(null); }}>
                <SelectTrigger data-testid="select-bulk-enroll-sequence">
                  <SelectValue placeholder="Select sequence…" />
                </SelectTrigger>
                <SelectContent>
                  {activeSequences.map(s => (
                    <SelectItem key={s.id} value={s.id.toString()} data-testid={`option-sequence-${s.id}`}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <p className="text-xs text-muted-foreground">Campaign enrollment is not supported. Sequences only.</p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => previewMutation.mutate()}
            disabled={previewMutation.isPending || !vertical.trim() || !sequenceId}
            data-testid="button-bulk-enroll-preview"
          >
            {previewMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Eye className="w-4 h-4 mr-2" />}
            Preview Enrollment
          </Button>
        </CardContent>
      </Card>

      {preview && (
        <Card data-testid="card-bulk-enroll-preview">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              Preview
              <Badge variant="secondary" className="ml-auto text-xs">{preview.sequenceChannelLabel}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-green-50 dark:bg-green-950/20 rounded p-2">
                <p className="text-muted-foreground">Eligible</p>
                <p className="font-semibold text-base text-green-700 dark:text-green-400">{preview.eligible.toLocaleString()}</p>
              </div>
              <div className="bg-muted/40 rounded p-2">
                <p className="text-muted-foreground">Total Found</p>
                <p className="font-semibold text-base">{preview.total.toLocaleString()}</p>
              </div>
              <div className="bg-yellow-50 dark:bg-yellow-950/20 rounded p-2">
                <p className="text-muted-foreground">Already Enrolled</p>
                <p className="font-semibold text-base">{preview.alreadyEnrolled.toLocaleString()}</p>
              </div>
              <div className="bg-red-50 dark:bg-red-950/20 rounded p-2">
                <p className="text-muted-foreground">DNC Blocked</p>
                <p className="font-semibold text-base">{preview.dncBlocked.toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-muted/40">
                <p className="text-muted-foreground">Opt-Out</p>
                <p className="font-semibold text-base">{preview.optOutBlocked.toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-muted/40">
                <p className="text-muted-foreground">Contactability</p>
                <p className="font-semibold text-base">{preview.contactabilityBlocked.toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-muted/40">
                <p className="text-muted-foreground">PEWC Required</p>
                <p className="font-semibold text-base">{preview.pewcBlocked.toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-muted/40">
                <p className="text-muted-foreground">No Email</p>
                <p className="font-semibold text-base">{preview.missingContactMethod.toLocaleString()}</p>
              </div>
            </div>

            {preview.sequenceChannelLabel === "SMS/Voice/Ringless requires PEWC" && (
              <div className="flex items-start gap-2 p-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded text-xs text-amber-800 dark:text-amber-300" data-testid="alert-pewc-required">
                <Shield className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>This sequence contains SMS/Voice/Ringless steps. Only contacts with PEWC full automation will be enrolled.</span>
              </div>
            )}

            {needsTypedConfirm && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  {preview.eligible.toLocaleString()} contacts will be enrolled. Type <code>ENROLL</code> to confirm.
                </p>
                <Input
                  value={confirmText}
                  onChange={e => setConfirmText(e.target.value)}
                  placeholder="ENROLL"
                  data-testid="input-bulk-enroll-confirm"
                  className="max-w-xs text-sm"
                />
              </div>
            )}

            <Button
              size="sm"
              onClick={() => enrollMutation.mutate()}
              disabled={enrollMutation.isPending || !canEnroll || preview.eligible === 0}
              data-testid="button-bulk-enroll-start"
            >
              {enrollMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Play className="w-4 h-4 mr-2" />}
              Confirm & Enroll {preview.eligible > 0 ? `${preview.eligible.toLocaleString()} Contacts` : "(none eligible)"}
            </Button>
          </CardContent>
        </Card>
      )}

      {isRunning && (
        <Button
          variant="destructive"
          size="sm"
          onClick={() => cancelMutation.mutate()}
          disabled={cancelMutation.isPending}
          data-testid="button-bulk-enroll-cancel"
        >
          {cancelMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <XCircle className="w-4 h-4 mr-2" />}
          Cancel Job
        </Button>
      )}

      {status && status.status !== "idle" && (
        <Card data-testid="card-bulk-enroll-progress">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              Progress
              {status.status === "running" && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
              {status.status === "complete" && <CheckCircle2 className="w-4 h-4 text-green-600" />}
              {status.status === "cancelled" && <XCircle className="w-4 h-4 text-orange-600" />}
              {status.status === "failed" && <AlertTriangle className="w-4 h-4 text-red-600" />}
              <Badge variant={status.status === "complete" ? "default" : status.status === "failed" ? "destructive" : "secondary"} className="ml-auto text-xs">
                {status.status}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{status.processed.toLocaleString()} / {status.total.toLocaleString()}</span>
                <span>{pct}%</span>
              </div>
              <Progress value={pct} className="h-2" data-testid="progress-bulk-enroll" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-green-50 dark:bg-green-950/20 rounded p-2">
                <p className="text-muted-foreground">Enrolled</p>
                <p className="font-semibold text-base text-green-700 dark:text-green-400">{status.enrolled.toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-muted/40">
                <p className="text-muted-foreground">Skipped</p>
                <p className="font-semibold text-base">{(status.alreadyEnrolled + status.dncBlocked + status.optOutBlocked + status.contactabilityBlocked + status.pewcBlocked + status.missingContactMethod + status.eligibilityBlocked).toLocaleString()}</p>
              </div>
              <div className="rounded p-2 bg-red-50 dark:bg-red-950/20">
                <p className="text-muted-foreground">Errors</p>
                <p className="font-semibold text-base">{status.errors.toLocaleString()}</p>
              </div>
            </div>
            {status.error && (
              <p className="text-xs text-red-600 dark:text-red-400" data-testid="text-bulk-enroll-error">Error: {status.error}</p>
            )}
            {status.completedAt && (
              <p className="text-xs text-muted-foreground">Completed: {new Date(status.completedAt).toLocaleString()}</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
