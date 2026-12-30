import { LeadScorecard } from "@/components/crm/LeadScorecard";
import {ClosedOutcomeReview} from '@/components/crm/ClosedOutcomeReview';
import {formatBusinessDateTime} from "@shared/business-time";
import type {MetricContract} from "@shared/metric-contract";
import {MetricDefinition} from "@/components/crm/MetricDefinition";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { winRateDisplay } from "@shared/win-rate";
import { formatDurationMinutes, plural } from "@shared/crm-format";
import { SALES_STAGES } from "@shared/schema";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { buildPipelineStageHref, reportDrilldowns } from "@/lib/crm-destination-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart3,
  TrendingUp,
  Ticket,
  ClipboardList,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from "lucide-react";

interface PipelineData {
  contract?:MetricContract;
  sales: {
    total: number;
    active: number;
    closedWon: number;
    closedLost: number;
    nurture?: number;
    unclassifiedStage?: number;
    winRate: number | null;
    winRateBasis?: { numerator: number; denominator: number; available: boolean };
    stageDistribution: Record<string, number>;
    newLast30Days: number;
    wonLast30Days: number;
    stallingDeals: number;
  };
  onboarding: {
    total: number;
    active: number;
    completed: number;
  };
}

interface SupportData {
  contract?:MetricContract;
  total: number;
  open: number;
  resolved: number;
  slaBreaches: number;
  avgResolutionHours: number | null;
  avgResolutionBasis?:{sampleSize:number;available:boolean};
  categoryBreakdown: Record<string, number>;
  priorityBreakdown: Record<string, number>;
  meta: { exact: boolean; asOf: string; scope: string };
}

interface TaskData {
  contract?:MetricContract;
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  priorityBreakdown: Record<string, number>;
  meta: { exact: boolean; asOf: string; scope: string };
}

function LoadingSkeleton() {
  return (
    <div className="space-y-8" data-testid="reporting-loading">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-4 rounded-full" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-16 mb-2" />
              <Skeleton className="h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-40" />
            </CardHeader>
            <CardContent className="space-y-4">
              {Array.from({ length: 4 }).map((_, j) => (
                <Skeleton key={j} className="h-6 w-full" />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

const sentence = (value: string) => value.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const PRIORITY = ["urgent", "critical", "high", "medium", "normal", "low"];
const byPriority = (counts: Record<string, number>) => Object.entries(counts).sort(([a], [b]) => PRIORITY.indexOf(a.toLowerCase()) - PRIORITY.indexOf(b.toLowerCase()));
const stageOrder = (stage: string) => { const i = (SALES_STAGES as readonly string[]).indexOf(stage); return i < 0 ? 999 : i; };

export default function Reporting() {
  const { data: pipeline, isLoading: pipelineLoading, isError: pipelineError, refetch: refetchPipeline } = useQuery<PipelineData>({
    queryKey: ["/api/analytics/pipeline"],
  });

  const { data: support, isLoading: supportLoading, isError: supportError, refetch: refetchSupport } = useQuery<SupportData>({
    queryKey: ["/api/analytics/support"],
  });

  const { data: tasks, isLoading: tasksLoading, isError: tasksError, refetch: refetchTasks } = useQuery<TaskData>({
    queryKey: ["/api/analytics/tasks"],
  });

  const isLoading = pipelineLoading || supportLoading || tasksLoading;

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (pipelineError || supportError || tasksError || !pipeline?.sales || !pipeline.onboarding || !support || !tasks || !support.meta?.exact || !tasks.meta?.exact) {
    return (
      <div data-testid="reporting-unavailable">
        <CrmDataState state="unavailable" message="The figures could not all be confirmed, so none are shown." onRetry={() => { void refetchPipeline(); void refetchSupport(); void refetchTasks(); }} />
      </div>
    );
  }

  const sales = pipeline.sales;
  const onboarding = pipeline.onboarding;
  const winRate = winRateDisplay(sales.closedWon, sales.closedWon + sales.closedLost);
  const stageMax = sales.stageDistribution
    ? Math.max(...Object.values(sales.stageDistribution), 1)
    : 1;
  const categoryMax = support.categoryBreakdown
    ? Math.max(...Object.values(support.categoryBreakdown), 1)
    : 1;
  const taskTotal = tasks.pending + tasks.inProgress + tasks.completed;

  return (
    <div className="space-y-5" data-testid="reporting-page">
      <LeadScorecard />
      <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
        <Card data-testid="card-kpi-winrate">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Win rate</CardTitle>
            <TrendingUp className="w-4 h-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold" data-testid="text-win-rate">{winRate.value}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1" data-testid="text-win-rate-basis">{winRate.note}</p>
            <ClosedOutcomeReview/>
          </CardContent>
        </Card>


        <Link href={reportDrilldowns.pipeline} className="block h-full rounded-lg [&>*]:h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label="Open the Pipeline for active deals" data-testid="link-card-kpi-active-pipeline">
        <Card data-testid="card-kpi-active-pipeline">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Active pipeline</CardTitle>
            <BarChart3 className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-active-pipeline">
               {sales.active}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
               open sales opportunities · {sales.total} total sales deals
               {(sales.nurture ?? 0) > 0 ? ` · ${sales.nurture} nurture` : ""}
               {(sales.unclassifiedStage ?? 0) > 0 ? ` · ${sales.unclassifiedStage} in a stage the CRM does not recognize` : ""}
            </p>
          </CardContent>
        </Card>
        </Link>

        <Link href={reportDrilldowns.openTickets} className="block h-full rounded-lg [&>*]:h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label="Open the list of open tickets" data-testid="link-card-kpi-open-tickets">
        <Card data-testid="card-kpi-open-tickets">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Open tickets</CardTitle>
            <Ticket className="w-4 h-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-open-tickets">
               {support.open}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
               {support.total} total tickets
            </p>
          </CardContent>
        </Card>
        </Link>

        <Link href={reportDrilldowns.overdueTasks} className="block h-full rounded-lg [&>*]:h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label="Open the list of overdue tasks" data-testid="link-card-kpi-overdue-tasks">
        <Card data-testid="card-kpi-overdue-tasks">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Overdue tasks</CardTitle>
             <ClipboardList className={`w-4 h-4 ${tasks.overdue > 0 ? "text-destructive" : "text-muted-foreground"}`} />
          </CardHeader>
          <CardContent>
            <div
               className={`text-2xl font-bold ${tasks.overdue > 0 ? "text-destructive" : ""}`}
              data-testid="text-overdue-tasks"
            >
               {tasks.overdue}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
               {tasks.total} total tasks
            </p>
          </CardContent>
        </Card>
        </Link>
      </div>

      <Card data-testid="card-pipeline-performance">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            Sales pipeline
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3" data-testid="pipeline-stage-distribution">
            <p className="text-sm font-medium text-muted-foreground">Deals by stage</p>
             {Object.keys(sales.stageDistribution).length > 0 ? (
              Object.entries(sales.stageDistribution).sort(([a], [b]) => stageOrder(a) - stageOrder(b)).map(([stage, count]) => (
                <div key={stage} className="space-y-1" data-testid={`stage-row-${stage.toLowerCase().replace(/\s+/g, "-")}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm">{stage}</span>
                    <Link href={buildPipelineStageHref(stage)} className="inline-flex min-h-11 min-w-11 items-center justify-end text-sm font-medium underline underline-offset-2" aria-label={`Open ${count} deals in ${stage}`} data-testid={`link-stage-${stage.toLowerCase().replace(/\s+/g, "-")}`}>{count}</Link>
                  </div>
                  <Progress
                    label={`${stage}, ${count}`}
                    value={(count / stageMax) * 100}
                    className="h-2"
                    data-testid={`progress-stage-${stage.toLowerCase().replace(/\s+/g, "-")}`}
                  />
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No sales deals yet</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" data-testid="pipeline-key-stats">
            <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
              <TrendingUp className="w-4 h-4 text-primary shrink-0" />
              <div>
                 <p className="text-sm font-medium" data-testid="text-new-deals-30d">{sales.newLast30Days}</p>
                <p className="text-xs text-muted-foreground">New deals, last 30 days</p>
              </div>
            </div>
            <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
              <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
              <div>
                 <p className="text-sm font-medium" data-testid="text-won-deals-30d">{sales.wonLast30Days}</p>
                <p className="text-xs text-muted-foreground">Deals won, last 30 days</p>
              </div>
            </div>
            <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                 <p className="text-sm font-medium" data-testid="text-stalling-deals">{sales.stallingDeals}</p>
                <p className="text-xs text-muted-foreground">Open deals not updated lately</p>
              </div>
            </div>
          </div>

          <div data-testid="pipeline-onboarding-summary">
            <p className="text-sm font-medium text-muted-foreground mb-2">Onboarding</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary" data-testid="badge-onboarding-active">
                 Active: {onboarding.active}
              </Badge>
              <Badge variant="secondary" className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" data-testid="badge-onboarding-completed">
                 Completed: {onboarding.completed}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card data-testid="card-support-performance">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Ticket className="w-4 h-4 text-orange-500" />
              Support
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-3" data-testid="support-category-breakdown">
              <p className="text-sm font-medium text-muted-foreground">Tickets by category</p>
               {Object.keys(support.categoryBreakdown).length > 0 ? (
                Object.entries(support.categoryBreakdown).map(([category, count]) => (
                  <div key={category} className="space-y-1" data-testid={`category-row-${category.toLowerCase().replace(/[\s\/&]+/g, "-")}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm">{sentence(category)}</span>
                      <span className="text-sm font-medium text-muted-foreground">{count}</span>
                    </div>
                    <Progress
                      label={`${sentence(category)}, ${count}`}
                      value={(count / categoryMax) * 100}
                      className="h-2"
                    />
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No tickets yet</p>
              )}
            </div>

            <div data-testid="support-priority-breakdown">
              <p className="text-sm font-medium text-muted-foreground mb-2">Tickets by priority</p>
              <div className="flex flex-wrap gap-2">
                 {byPriority(support.priorityBreakdown).map(([priority, count]) => (
                  <Badge
                    key={priority}
                    variant={priority.toLowerCase() === "urgent" ? "destructive" : "secondary"}
                    data-testid={`badge-priority-${priority.toLowerCase()}`}
                  >
                    {sentence(priority)}: {count}
                  </Badge>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4" data-testid="support-metrics">
              <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
                <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                <div>
                  <p className="text-sm font-medium" data-testid="text-avg-resolution">{support.avgResolutionHours == null ? "—" : formatDurationMinutes(Math.round(support.avgResolutionHours * 60))}</p>
                  <p className="text-xs text-muted-foreground">Average time to resolve{support.avgResolutionBasis?.sampleSize ? `, from ${plural(support.avgResolutionBasis.sampleSize, "ticket")}` : ""}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
                <AlertTriangle className={`w-4 h-4 shrink-0 ${support.slaBreaches > 0 ? "text-destructive" : "text-green-600"}`} />
                <div>
                  <Link href={reportDrilldowns.slaBreaches} className="inline-flex min-h-11 items-center" aria-label={`Open the list of ${support.slaBreaches} open tickets past their deadline`} data-testid="link-sla-breaches">
                    <Badge
                      variant={support.slaBreaches > 0 ? "destructive" : "secondary"}
                      data-testid="badge-sla-breaches"
                    >
                      {support.slaBreaches} past their deadline
                    </Badge>
                  </Link>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card data-testid="card-task-performance">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-primary" />
              Tasks
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div data-testid="task-status-breakdown">
              <p className="text-sm font-medium text-muted-foreground mb-3">Tasks by status</p>
              {taskTotal > 0 ? (
                <>
                  <div className="flex rounded-full overflow-hidden h-4 bg-muted" data-testid="task-status-bar">
                    <div
                      className="bg-amber-500 transition-all"
                      style={{ width: `${(tasks!.pending / taskTotal) * 100}%` }}
                      title={`Pending: ${tasks!.pending}`}
                    />
                    <div
                      className="bg-blue-500 transition-all"
                      style={{ width: `${(tasks!.inProgress / taskTotal) * 100}%` }}
                      title={`In progress: ${tasks!.inProgress}`}
                    />
                    <div
                      className="bg-green-600 transition-all"
                      style={{ width: `${(tasks!.completed / taskTotal) * 100}%` }}
                      title={`Completed: ${tasks!.completed}`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 mt-3 text-xs">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded-full bg-amber-500" />
                      <span data-testid="text-task-pending">Pending: {tasks!.pending}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      <span data-testid="text-task-in-progress">In progress: {tasks!.inProgress}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded-full bg-green-600" />
                      <span data-testid="text-task-completed">Completed: {tasks!.completed}</span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No tasks yet</p>
              )}
            </div>

            <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50" data-testid="task-overdue-warning">
               {tasks.overdue > 0 ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
                  <Link href={reportDrilldowns.overdueTasks} className="inline-flex min-h-11 items-center text-sm text-destructive font-medium underline underline-offset-2" data-testid="text-task-overdue-count">
                    {plural(tasks!.overdue, "overdue task")}
                  </Link>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                  <span className="text-sm text-green-600 font-medium" data-testid="text-task-overdue-count">
                    No overdue tasks
                  </span>
                </>
              )}
            </div>

            <div data-testid="task-priority-breakdown">
              <p className="text-sm font-medium text-muted-foreground mb-2">Tasks by priority</p>
              <div className="flex flex-wrap gap-2">
                 {byPriority(tasks.priorityBreakdown).map(([priority, count]) => (
                  <Badge
                    key={priority}
                    variant={priority === "urgent" ? "destructive" : "secondary"}
                    data-testid={`badge-task-priority-${priority.toLowerCase()}`}
                  >
                    {sentence(priority)}: {count}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      <section aria-label="Report scope" data-testid="reporting-scope">
        <p className="mb-2 text-sm text-muted-foreground" data-testid="text-reporting-scope">Read {formatBusinessDateTime(support.meta.asOf)}.</p>
        <details className="rounded-md border bg-card text-sm" data-testid="details-report-caveats">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">What these figures include and leave out</summary>
        <p className="px-3 pb-3 text-sm text-muted-foreground" data-testid="reporting-read-times">
          Active sales deals, tickets and tasks you can see. Archived and test records are left out.
        </p>
          <ul className="list-disc space-y-1 px-8 pb-3 text-muted-foreground">
            <li>Win rate counts only deals already won or lost, and shows a percentage once enough have closed.</li>
            <li>Active pipeline counts open sales stages. Nurture deals are listed separately.</li>
            <li>This page does not estimate a conversion funnel or tie revenue to sources; each has its own report.</li>
          </ul>
        <div className="space-y-2 px-3 pb-3"><MetricDefinition contract={pipeline.contract}/><MetricDefinition contract={support.contract}/><MetricDefinition contract={tasks.contract}/></div></details>
      </section>
    </div>
  );
}
