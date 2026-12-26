import { Link as DashboardLink } from "wouter";
import { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest, queryClient, protectedScope } from "@/lib/queryClient";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { WebsiteRequestsSummary } from "@/components/dashboard/WebsiteRequestsSummary";
import { ListChecks, AlarmClock, ChartNoAxesCombined, UserRoundPlus, Headphones, UsersRound, Wallet } from "lucide-react";
import { PriorityWorkspace, DepartmentHome } from "@/components/crm/DepartmentHome";
import { writtenPauseReason } from "@/lib/pause-reason";
import { TodayWorkQueue } from "@/components/dashboard/TodayWorkQueue";
import { Link,useSearch } from "wouter";
import { OPEN_SALES_LEAD_STAGES } from "@shared/schema";
import { buildIntakeCohortHref, todayDestinations,reportDrilldowns } from "@/lib/crm-destination-state";
import { BUSINESS_TIMEZONE_QUERY, formatBusinessDateTime, isDueBusinessToday } from "@shared/business-time";
import { CrmPage, CrmPageHeader, ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { ProductionScopeNote } from "@/components/crm/RecordClass";
import {
  Users, Ticket, TrendingUp, CheckCircle, AlertTriangle, Clock,
  Target, ArrowUpRight, ArrowDownRight, Loader2, Brain, Sparkles,
  RefreshCw, DollarSign, Banknote, CalendarDays, BarChart3, Globe,
  Mail, Flame, Thermometer, Snowflake, Ban, Activity,
  MessageSquare, Upload, Wifi, WifiOff, Sunrise, Inbox, Star, Trophy, X,
} from "lucide-react";
import type { Contact, Deal } from "@shared/schema";

function formatResolutionTime(hours: number | null | undefined): string {
  if (hours == null) return "—";
  if (hours >= 24) return `${(hours / 24).toFixed(1)}d`;
  return `${hours.toFixed(1)}h`;
}

// ─── Daily Briefing Component ───────────────────────────────────────────────

interface DailyBriefingData {
  tasksDueToday: number | null;
  overdueTaskCount: number | null;
  overdueSlaCount: number | null;
  unreadCount: number | null;
  inboundEventCount: number | null;
  outreachReadyCount: number | null;
  closedWonYesterday: number | null;
  aiSummary: string | null;
  role: string;
  generatedAt: string;
  dateKey: string;
  sectionStatus: Record<string, "ok" | "degraded">;
}

function DailyBriefing({ userId }: { userId: string }) {
  const today = new Date().toISOString().split("T")[0];
  const localKey = `briefing_dismissed_${userId}_${today}`;
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(localKey) === "1");

  // Only fetch if not dismissed for today
  // The briefing's civil day is the business day, never the server default (UTC) or a browser zone.
  const { data, isLoading, isError } = useQuery<DailyBriefingData>({
    queryKey: ["/api/overview/daily-briefing"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/overview/daily-briefing?${BUSINESS_TIMEZONE_QUERY}`, undefined, undefined, signal)).json(),
    enabled: !dismissed,
    staleTime: 3 * 60 * 60 * 1000, // 3 hours — re-fetch only if stale
    retry: 1,
  });
  const refreshBriefing = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", `/api/overview/daily-briefing/refresh?${BUSINESS_TIMEZONE_QUERY}`);
      return response.json() as Promise<DailyBriefingData>;
    },
    onSuccess: (briefing) => queryClient.setQueriesData({ queryKey: ["/api/overview/daily-briefing"] }, () => briefing),
  });

  if (dismissed) return null;
  if (isLoading) {
    return (
      <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-4 flex items-center gap-3"
        data-testid="card-daily-briefing-loading">
        <Loader2 className="w-4 h-4 animate-spin text-sky-500 shrink-0" />
        <span className="text-sm text-sky-700 dark:text-sky-300">Preparing your morning briefing…</span>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Alert variant="destructive" data-testid="card-daily-briefing-error">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>The daily briefing could not be loaded. Refresh to try again.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div
      className="rounded-lg border border-border bg-card p-4"
      data-testid="card-daily-briefing"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 mb-3">
          <Sunrise className="w-4 h-4 text-sky-500 shrink-0" />
          <span className="text-sm font-semibold text-sky-800 dark:text-sky-200">Today's briefing</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-foreground hover:bg-muted px-2"
            disabled={refreshBriefing.isPending}
            onClick={() => refreshBriefing.mutate()}
          >
            <RefreshCw className={`w-2.5 h-2.5 mr-1 ${refreshBriefing.isPending ? "animate-spin" : ""}`} />
            {refreshBriefing.isPending ? "Refreshing…" : refreshBriefing.isError ? "Refresh failed" : "Refresh"}
          </Button>
          <button
            onClick={() => {
              localStorage.setItem(localKey, "1");
              setDismissed(true);
            }}
            className="text-foreground hover:bg-muted p-2 rounded"
            aria-label="Dismiss briefing"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {Object.values(data.sectionStatus).some((status) => status === "degraded") && (
        <p className="mb-3 text-xs text-amber-700 dark:text-amber-300" data-testid="daily-briefing-degraded">
          Part of this briefing could not be loaded, so it may be missing something.
        </p>
      )}
      <p className="mb-3 text-xs text-muted-foreground">Updated {formatBusinessDateTime(data.generatedAt)}. Refresh for the latest.</p>

      {/* Quick-stat chips */}
      <div className="flex flex-wrap gap-2 mb-3">
        <Link href="/dashboard/tasks">
          <Badge className={`cursor-pointer gap-1 text-xs font-medium transition-colors ${(data.tasksDueToday ?? 0) > 0 ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 hover:bg-amber-200" : "bg-muted text-muted-foreground"}`}>
            <Clock className="w-3 h-3" />
            {data.tasksDueToday === null ? "Due-today count unavailable" : `${data.tasksDueToday} task${data.tasksDueToday !== 1 ? "s" : ""} due today`}
          </Badge>
        </Link>

        {data.overdueTaskCount !== null && data.overdueTaskCount > 0 && (
          <Link href={todayDestinations.overdueTasks} className="inline-flex min-h-11 items-center md:min-h-0">
            <Badge className="cursor-pointer gap-1 text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 hover:bg-red-200 transition-colors">
              <AlertTriangle className="w-3 h-3" />
              {data.overdueTaskCount} overdue
            </Badge>
          </Link>
        )}

        {data.overdueSlaCount !== null && data.overdueSlaCount > 0 && (
          <Link href="/dashboard/comms-hub" className="inline-flex min-h-11 items-center md:min-h-0">
            <Badge className="cursor-pointer gap-1 text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 hover:bg-red-200 transition-colors">
              <AlertTriangle className="w-3 h-3" />
              {data.overdueSlaCount} overdue repl{data.overdueSlaCount !== 1 ? "ies" : "y"}
            </Badge>
          </Link>
        )}

        {data.inboundEventCount !== null && data.inboundEventCount > 0 && (
          <Link href="/dashboard/comms-hub" className="inline-flex min-h-11 items-center md:min-h-0">
            <Badge className="cursor-pointer gap-1 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 hover:bg-blue-200 transition-colors">
              <Inbox className="w-3 h-3" />
              {data.inboundEventCount} message{data.inboundEventCount !== 1 ? "s" : ""} logged today
            </Badge>
          </Link>
        )}

        {data.outreachReadyCount !== null && data.outreachReadyCount > 0 && (
          <Link href="/dashboard/outreach-queue" className="inline-flex min-h-11 items-center md:min-h-0">
            <Badge className="cursor-pointer gap-1 text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300 hover:bg-orange-200 transition-colors">
              <Star className="w-3 h-3" />
              {data.outreachReadyCount} ready for outreach
            </Badge>
          </Link>
        )}

        {data.closedWonYesterday !== null && data.closedWonYesterday > 0 && (
          <Badge className="gap-1 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
            <Trophy className="w-3 h-3" />
            {data.closedWonYesterday} won yesterday
          </Badge>
        )}
      </div>

      {/* AI summary */}
      {data.aiSummary && (
        <p className="text-sm text-sky-900 dark:text-sky-100 leading-relaxed italic">
          "{data.aiSummary}"
        </p>
      )}
    </div>
  );
}

// #221 — Animated stat counter (count-up on first viewport entry)
function FactualStat({ value, "data-testid": testId }: { value?: number|null; "data-testid"?: string }) {
  return <div className="text-[28px] leading-8 font-semibold tabular-nums" data-testid={testId}
    role={value==null?"status":undefined}>{value==null?"Unavailable":value}</div>;
}

function formatInsights(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}

interface LeadSource {
  source: string;
  leads: number;
  deals: number;
  won: number;
  conversionRate: number;
}

interface FunnelStep {
  stage: string;
  count: number;
}

interface DailyTrend {
  date: string;
  leads: number;
  deals: number;
}

interface OutboundSettings {
  outboundGlobalPaused: boolean;
  outboundGlobalPausedReason: string | null;
  outboundDailyEmailCap: number | null;
  ghlSyncEnabled: boolean;
}

// #319 — Time-of-day greeting helper
function getGreeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function Overview() {
  const { user } = useAuth();
  const department=new URLSearchParams(useSearch()).get("department")??"Sales";
  const aiCapability=useToolCapability("ai");
  const pause=useOutboundPauseObservation();
  const actorContext=JSON.stringify(protectedScope(user));
  const currentActor=useRef(actorContext);currentActor.current=actorContext;
  const greeting = useMemo(() => getGreeting(new Date().getHours()), []);
  const [insights, setInsights] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [digestSending, setDigestSending] = useState(false);
  const [digestResult, setDigestResult] = useState<{
    period: string;
    newLeads: number;
    newDeals: number;
    proposalsSent: number;
    closedWon: number;
    closedLost: number;
    conversionRate: number;
    weeklyRevenue: number;
    newTickets: number;
    resolvedTickets: number;
    overdueTaskCount: number;
    sourceBreakdown: Record<string, number>;
  } | null>(null);
  useEffect(()=>{
    setInsights(null);setLastUpdated(null);setDigestResult(null);setDigestSending(false);
  },[actorContext]);

  const { data: outboundSettings } = useQuery<OutboundSettings>({
    queryKey: ["/api/system/outbound-settings"],
    refetchInterval: 60000,
    retry: false,
  });

  const insightsMutation = useMutation({
    onMutate:()=>({actorContext}),
    mutationFn: async () => {
      if(aiCapability.blocked)throw new Error(aiCapability.reason);
      const res = await apiRequest("POST", "/api/ai/insights");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return await res.json() as any;
    },
    onSuccess: (data,_variables,submitted) => {
      if(currentActor.current!==submitted?.actorContext)return;
      if (data?.error) {
        setInsights(data.message || "The AI assistant is temporarily unavailable.");
      } else {
        setInsights(data.insights);
      }
      setLastUpdated(new Date());
    },
  });

  const { data: kpi, dataUpdatedAt:kpiUpdated, isLoading: kpiLoading, isError } = useQuery<{
    pipeline: { totalActive: number; totalActiveScope?: "all_owners" | "owned"; closedWon30d: number; closedLost30d: number; conversionRate: number; stagesBreakdown: Record<string, number>; newLeads7d: number };
    leads?: { new7d: number | null };
    onboarding: { active: number; live: number };
    support: { openTickets: number; breachedSla: number; avgResolutionHours: number | null };
    tasks: { pending: number; overdue: number; meta?:{asOf?:string;timezone?:string} };
    contacts: { total: number; blocked:number;new7d:number;new30d: number; noOutreach24h: number }; // #1063 — noOutreach24h is a full-table server aggregate
    revenue: { totalEstVolume: number; totalEstResidual: number | null; totalEstProfit: number; avgDealProfit: number };
    topRepsByPipeline: Array<{ owner: string; openDeals: number }>; // #1144 — full-table server aggregate
  }>({ queryKey: ["/api/kpi/summary"], refetchInterval: 30000 });

  // Recent contacts are read by the authoritative production class, never filtered by name or address patterns.
  const { data: contactsResult, isLoading: contactsLoading } = useQuery<{ data: Contact[]; total: number }>({
    queryKey: ["/api/contacts", { recentScope: "today", recordClass: "production" }],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/contacts?recordClass=production&limit=10", { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}: recent contacts unavailable`);
      return res.json();
    },
    refetchInterval: 30000,
  });
  const contacts = contactsResult?.data;
  const { data: dealsResult, isLoading: dealsLoading } = useQuery<{ data: Deal[]; total: number }>({ queryKey: ["/api/deals"], refetchInterval: 30000 });
  const deals = dealsResult?.data;

  const { data: pipelineStats } = useQuery<{
    contactsByTier: Record<string, number>;
    dealsByStage: Record<string, number>;
    scored: number;
    unscored: number;
    totalDeals: number;
    awaitingOutreach: number;
    pipelineValue: number;
  }>({ queryKey: ["/api/kpi/pipeline-stats"] });

  const { data: comparative } = useQuery<{
    newDeals: { current: number; previous: number; change: number|null;available:boolean };
    newContacts: { current: number; previous: number; change: number|null;available:boolean };
    closedWon: { current: number; previous: number; change: number|null;available:boolean };
    tickets: { current: number; previous: number; change: number|null;available:boolean };
  }>({ queryKey: ["/api/kpi/comparative"], refetchInterval: 60000 });

  const { data: leadSources } = useQuery<{ sources: LeadSource[] }>({
    queryKey: ["/api/analytics/lead-sources"],
    refetchInterval: 60000,
  });

  // #380 — Rep activity today (admin/manager only; gracefully returns null for other roles)
  const { data: repActivity } = useQuery<{ date: string; reps: { actorId: string; name: string; callsLogged: number; emailsSent: number; smsSent: number; contactsCreated: number; dealsCreated: number; total: number }[] }>({
    queryKey: ["/api/admin/rep-activity/today"],
    enabled: user?.role === "admin" || user?.role === "manager",
    refetchInterval: 60000,
    retry: false,
  });

  // #418 — Inactive reps (7 days, admin/manager only)
  const { data: inactiveRepsData } = useQuery<{ days: number; inactiveReps: { agentId: number; name: string; email: string }[] }>({
    queryKey: ["/api/admin/rep-activity/inactive"],
    enabled: user?.role === "admin" || user?.role === "manager",
    refetchInterval: 300000,
    retry: false,
  });

  // #533 — Lifecycle state distribution
  const { data: lifecycleDistData, isError: lifecycleDistError } = useQuery<{
    distribution: Record<string, number>;
    total?: number;
    population?: string;
    sampledAt?: string;
  }>({
    queryKey: ["/api/analytics/lifecycle-distribution"],
    refetchInterval: 120000,
    retry: false,
  });

  // #596 — Weekly outreach count
  const { data: weeklyOutreach } = useQuery<{ weekStart: string; total: number; counts: Record<string, number> }>({
    queryKey: ["/api/analytics/weekly-outreach"],
    refetchInterval: 60000,
    retry: false,
  });

  const { data: funnelData,isLoading:funnelLoading,isError:funnelError } = useQuery<{ totalLeads: number; totalDeals: number; funnel: FunnelStep[] }>({
    queryKey: ["/api/analytics/conversion-funnel"],
    refetchInterval: 60000,
  });

  const { data: dailyData } = useQuery<{ todayLeads: number; todayDeals: number; trend: DailyTrend[] }>({
    queryKey: ["/api/analytics/daily-leads"],
    refetchInterval: 30000,
  });

  if (kpiLoading) {
    return (
      <CrmPage className="space-y-6">
        <DepartmentHome role={user?.role??""} />
        <TodayWorkQueue role={user?.role} />
        <div className="space-y-3" role="status" aria-label="Loading Today workspace">
          <div className="h-24 animate-pulse rounded-lg bg-muted" />
          <div className="h-40 animate-pulse rounded-lg bg-muted" />
          <div className="h-56 animate-pulse rounded-lg bg-muted" />
        </div>
      </CrmPage>
    );
  }

  if (isError) {
    return (
      <CrmPage className="space-y-6">
        <DepartmentHome role={user?.role??""} />
        <TodayWorkQueue role={user?.role} />
        <div className="crm-state-panel" role="alert"><span className="crm-state-kicker">Home could not be loaded</span>
          <p>The counts did not load. Your tasks and other pages still work.</p>
          <Button className="mt-3" variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: ["/api/kpi/summary"] })}>Try again</Button>
        </div>
      </CrmPage>
    );
  }

  const recentContacts = (contacts || []).slice(0, 5);
  const activeDeals = deals?.filter((d: Deal) => d.pipeline === "sales" && (OPEN_SALES_LEAD_STAGES as readonly string[]).includes(d.stage ?? "")).slice(0, 5) || [];

  const handleSendDigest = async () => {
    if(pause.blocked || digestSending)return;
    const submittedActor=actorContext;
    setDigestSending(true);
    try {
      const res = await apiRequest("POST", "/api/analytics/weekly-digest", {});
      const data = await res.json();
      if(currentActor.current===submittedActor)setDigestResult(data);
    } catch {
      if(currentActor.current===submittedActor)setDigestResult(null);
    } finally {
      if(currentActor.current===submittedActor)setDigestSending(false);
    }
  };

  const maxFunnelCount = funnelData?.funnel ? Math.max(...funnelData.funnel.map(f => f.count), 1) : 1;
  const maxTrendLeads = dailyData?.trend ? Math.max(...dailyData.trend.map(t => t.leads), 1) : 1;

  const metrics = {
    pending:{label:"Pending tasks",value:kpi?.tasks?.pending,href:todayDestinations.pendingTasks},
    overdue:{label:"Overdue tasks",value:kpi?.tasks?.overdue,href:todayDestinations.overdueTasks},
    pipeline:{label:"Open sales deals",value:kpi?.pipeline?.totalActive,href:reportDrilldowns.pipeline},
    // Only managers can open the website requests, so a rep keeps the count of their own new deals.
    leads:user?.role==="admin"||user?.role==="manager"
      ?{label:"New leads · 7 days",value:kpi?.leads?.new7d,href:buildIntakeCohortHref("new_leads",7)}
      :{label:"New deals · 7 days",value:kpi?.pipeline?.newLeads7d,href:todayDestinations.newLeads7d},
    tickets:{label:"Open tickets",value:kpi?.support?.openTickets,href:reportDrilldowns.openTickets},
    breached:{label:"Overdue tickets",value:kpi?.support?.breachedSla,href:reportDrilldowns.slaBreaches},
    contacts:{label:"Contacts",value:kpi?.contacts?.total,href:"/dashboard/contacts-leads?tab=people"},
    blocked:{label:"Outreach blocked",value:kpi?.contacts?.blocked,href:"/dashboard/contacts-leads?tab=people&blocked=true"},
    won:{label:"Won · 30 days",value:kpi?.pipeline?.closedWon30d,href:"/dashboard/pipeline?won=30d"},
    volume:{label:"Estimated volume",value:kpi?.revenue?.totalEstVolume,href:"/dashboard/reporting?tab=financial&financialTab=revenue"},
    profit:{label:"Est. monthly gross profit",value:kpi?.revenue?.totalEstProfit,href:"/dashboard/reporting?tab=financial&financialTab=revenue"},
  };
  const preset:Record<string,(keyof typeof metrics)[]>={
    Sales:["pending","overdue","pipeline","leads","tickets"],
    Marketing:["contacts","leads","blocked","pending","overdue"],
    Operations:["tickets","breached","pending","overdue","pipeline"],
    Finance:["volume","profit","won","pending","overdue"],
    Executive:["pipeline","won","volume","tickets"]
  };
  const keys=Object.hasOwn(preset,department)?preset[department]:preset.Sales;
  const icons={pending:ListChecks,overdue:AlarmClock,pipeline:ChartNoAxesCombined,leads:UserRoundPlus,tickets:Headphones,breached:AlarmClock,contacts:UsersRound,blocked:Ban,won:Trophy,volume:Wallet,profit:TrendingUp};
  const hints={pending:"View work",overdue:"Past due",pipeline:"Sales pipeline",leads:"Last seven days",tickets:"Service queue",breached:"Past their deadline",contacts:"People directory",blocked:"Review consent",won:"Closed deals",volume:"Monthly estimate",profit:"Monthly estimate"};
  return (
    <CrmPage className="liberty-home space-y-5">
      <DepartmentHome role={user?.role??""} />
      <ScopedMetricStrip className="crm-today-metrics" availability={kpi?keys.every(key=>Number.isFinite(metrics[key].value))?"available":"partial":"unknown"}
        sourceLabel="CRM" asOf={kpiUpdated?new Date(kpiUpdated).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZoneName:"short",timeZone:"America/New_York"}):undefined}>
        {keys.filter(key=>key!=="overdue"||!keys.includes("pending")).map(key=>{
          const metric=metrics[key];
          const Icon=icons[key];
          return <div className="liberty-stat" key={key}><Link href={metric.href}>
            <span className="mb-2 flex items-center justify-between gap-2 text-sm text-muted-foreground">{metric.label}<Icon size={17} aria-hidden="true"/></span>
            {(key==="volume"||key==="profit")&&metric.value!=null?<strong className="block text-xl tabular-nums break-words">{metric.value.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2})}</strong>:<FactualStat value={metric.value}/>}
          </Link>
          {key==="pending"?<Link className="liberty-overdue" data-late={(metrics.overdue.value??0)>0} href={metrics.overdue.href}>{metrics.overdue.value??"—"} overdue <ArrowUpRight size={14}/></Link>:<small>{hints[key]}</small>}
          </div>;
        })}
      </ScopedMetricStrip>
      <PriorityWorkspace role={user?.role??""} attention={({ department: open, clear }) =>
        <TodayWorkQueue role={user?.role} embedded={{ clear, appointments: open !== "Sales" }} />} />
      {/* ── OUTBOUND PAUSED BANNER ── */}
      {outboundSettings?.outboundGlobalPaused && (
        <div role="status" data-testid="banner-outbound-paused"
          className="flex flex-wrap items-center gap-x-4 rounded-lg border border-orange-400 bg-orange-50 px-4 py-2 text-sm text-orange-900 dark:bg-orange-950 dark:text-orange-100">
          <p className="min-w-0 flex-1 basis-64 py-1" data-testid="text-outbound-paused-copy">
            <strong>Marketing and follow-up messages are paused.</strong> Nothing goes out until an admin turns them back on.
            {writtenPauseReason(outboundSettings.outboundGlobalPausedReason) && <> Reason given: {writtenPauseReason(outboundSettings.outboundGlobalPausedReason)}</>}
          </p>
          <Link
            href="/dashboard/activation"
            className="inline-flex min-h-11 items-center font-semibold text-orange-800 underline underline-offset-2 hover:opacity-80 dark:text-orange-200"
            data-testid="link-outbound-paused-go-live"
          >
            Open sending controls
          </Link>
        </div>
      )}

      <details className="liberty-home-secondary rounded-lg border bg-card" data-testid="home-performance-details">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold">Performance and workspace tools</summary>
        <div className="space-y-5 p-4 pt-0">

      <ProductionScopeNote className="text-xs" />
      {/* ── #1476 — Daily Briefing ── */}
      {/* The briefing is a cached, dated narrative: secondary to the live queue above, so it opens on demand. */}
      {user?.id && (
        <details className="rounded-lg border bg-card" data-testid="section-daily-briefing-disclosure">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">
            Daily briefing
          </summary>
          <div className="p-3 pt-0"><DailyBriefing userId={String(user.id)} /></div>
        </details>
      )}

      {(user?.role === "admin" || user?.role === "manager") && <WebsiteRequestsSummary />}

      <div className="space-y-1 text-sm" data-testid="today-ai-notices">
        <p role="status" data-testid="today-ai-capability-reason">{aiCapability.reason}</p>
        <p role="status" data-testid="today-digest-pause-reason">{pause.reason}</p>
      </div>
      <details data-testid="section-ai-copilot-details">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">AI summary and weekly email</summary>
      <Card className="bg-primary/5 dark:bg-primary/10" data-testid="card-ai-copilot">
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" />
            <CardTitle className="text-base">AI summary</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSendDigest}
              disabled={digestSending || pause.blocked}
              data-testid="button-send-digest"
            >
              {digestSending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Mail className="w-4 h-4 mr-2" />}
              Send weekly summary
            </Button>
            {insights ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => insightsMutation.mutate()}
                disabled={insightsMutation.isPending || aiCapability.blocked}
                data-testid="button-get-insights"
              >
                {insightsMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                Refresh
              </Button>
            ) : (
              <Button
                onClick={() => insightsMutation.mutate()}
                disabled={insightsMutation.isPending || aiCapability.blocked}
                size="sm"
                data-testid="button-get-insights"
              >
                {insightsMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Sparkles className="w-4 h-4 mr-2" />}
                Get AI summary
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {insightsMutation.isPending && !insights && (
            <div className="flex items-center gap-2 text-muted-foreground py-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Writing the summary…</span>
            </div>
          )}
          {insights && (
            <div className="space-y-3">
              <div className="text-sm leading-relaxed whitespace-pre-line" data-testid="text-ai-insights">
                {formatInsights(insights)}
              </div>
              {lastUpdated && (
                <p className="text-xs text-muted-foreground" data-testid="text-insights-timestamp">
                  Updated {formatBusinessDateTime(lastUpdated)}
                </p>
              )}
            </div>
          )}
          {digestResult && !insights && (
            <div className="text-sm text-muted-foreground">
              Weekly summary: {digestResult.newLeads} leads, {digestResult.closedWon} won this week
            </div>
          )}
          {!insights && !insightsMutation.isPending && !digestResult && (
            <p className="text-sm text-muted-foreground">
              A short written summary of your deals, support tickets and onboarding.
            </p>
          )}
          {insightsMutation.isError && (
            <p className="text-sm text-destructive mt-2">
              The summary could not be written. Try again.
            </p>
          )}
        </CardContent>
      </Card>
      </details>

      {/* ── SECTION 1: ACTUAL PERFORMANCE ── */}
      <details data-testid="section-actual-performance">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Additional performance details</summary>
        <div className="flex items-center gap-3 mb-4">
          <h2 className="text-sm font-semibold text-muted-foreground">Results so far</h2>
          <div className="flex-1 h-px bg-border" />
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <Card data-testid="card-kpi-today-leads">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">New contacts today</CardTitle>
                <CalendarDays className="w-4 h-4 text-primary" />
              </CardHeader>
              <CardContent>
                <FactualStat value={dailyData?.todayLeads} data-testid="text-today-leads" />
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-today-deals">{dailyData?.todayDeals==null?"Deal count unavailable":`${dailyData.todayDeals} deals created`}</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-pipeline">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Open sales deals</CardTitle>
                <TrendingUp className="w-4 h-4 text-primary" />
              </CardHeader>
              <CardContent>
                <FactualStat value={kpi?.pipeline.totalActive} data-testid="text-active-pipeline" />
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-new-leads">{kpi?.pipeline.newLeads7d==null?"New-deal count unavailable":<Link className="underline" href={todayDestinations.newLeads7d}>{`${kpi.pipeline.newLeads7d} new in 7 days`}</Link>}</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-conversion">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Win rate, 30 days</CardTitle>
                <Target className="w-4 h-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-[28px] leading-8 font-semibold tabular-nums" data-testid="text-conversion-rate">{kpi?.pipeline.conversionRate==null?"Unavailable":`${kpi.pipeline.conversionRate}%`}</div>
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-won-lost">{kpi?.pipeline.closedWon30d==null || kpi?.pipeline.closedLost30d==null?"Won/lost counts unavailable":`${kpi.pipeline.closedWon30d}W / ${kpi.pipeline.closedLost30d}L`}</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-support">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Open tickets</CardTitle>
                <Ticket className="w-4 h-4 text-orange-500" />
              </CardHeader>
              <CardContent>
                <FactualStat value={kpi?.support.openTickets} data-testid="text-open-tickets" />
                {(kpi?.support.breachedSla || 0) > 0 ? (
                  <p className="text-xs text-destructive mt-1 flex items-center gap-1" data-testid="text-sla-breach">
                    <AlertTriangle className="w-3 h-3" />
                    {kpi?.support.breachedSla} past their due time
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground mt-1" data-testid="text-sla-ok">{kpi?.support.breachedSla==null?"Due times unavailable":"None past their due time"}</p>
                )}
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-avg-resolution">
                  Avg resolution: <span className="font-medium">{formatResolutionTime(kpi?.support.avgResolutionHours)}</span>
                </p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-tasks">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Pending tasks</CardTitle>
                <Clock className="w-4 h-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <FactualStat value={kpi?.tasks.pending} data-testid="text-pending-tasks" />
                {kpi?.tasks.overdue == null ? <p className="text-xs text-muted-foreground mt-1">Overdue count unavailable</p> : kpi.tasks.overdue > 0 ? (
                  <p className="text-xs text-destructive mt-1" data-testid="text-overdue-tasks">{kpi?.tasks.overdue} overdue</p>
                ) : (
                  <p className="text-xs text-muted-foreground mt-1" data-testid="text-tasks-ok">None overdue</p>
                )}
              </CardContent>
            </Card>

            {/* #584 — Stale deals (no updatedAt change in 30 days) */}
            {(() => {
              if (!deals) return null;
              const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
              const stale = deals.filter((d: any) => {
                if (d.archivedAt || d.stage === "Closed Won" || d.stage === "Closed Lost") return false;
                const last = d.updatedAt || d.createdAt;
                return last && new Date(last).getTime() < thirtyDaysAgo;
              }).length;
              if (stale === 0) return null;
              return (
                <Card data-testid="card-kpi-stale-deals">
                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">No update in 30 days</CardTitle>
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  </CardHeader>
                  <CardContent>
                     <FactualStat value={stale} data-testid="text-stale-deals" />
                     <p className="text-xs text-muted-foreground mt-1">Open deals with no recent update</p>
                  </CardContent>
                </Card>
              );
            })()}

            {/* #603 — Follow-ups due today */}
            {(() => {
              if (!deals) return null;
              const dueToday = deals.filter((d: any) => {
                if (!d.nextFollowUp || d.archivedAt || d.stage === "Closed Won" || d.stage === "Closed Lost") return false;
                return isDueBusinessToday(d.nextFollowUp);
              }).length;
              return (
                <Card data-testid="card-kpi-follow-ups-today">
                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Follow-ups today</CardTitle>
                    <CalendarDays className="w-4 h-4 text-amber-500" />
                  </CardHeader>
                  <CardContent>
                     <FactualStat value={dueToday} data-testid="text-follow-ups-today" />
                     <p className="text-xs text-muted-foreground mt-1">Due today among the deals loaded on this page</p>
                  </CardContent>
                </Card>
              );
            })()}
          </div>

          {/* Month-over-month comparisons */}
          {comparative && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" data-testid="section-comparative">
              {[
                { label: "New deals", data: comparative.newDeals, icon: TrendingUp },
                { label: "New contacts", data: comparative.newContacts, icon: Users },
                { label: "Closed won", data: comparative.closedWon, icon: CheckCircle },
                { label: "Support tickets", data: comparative.tickets, icon: Ticket },
              ].map((item) => (
                <Card key={item.label} data-testid={`card-compare-${item.label.toLowerCase().replace(/\s/g, "-")}`}>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">{item.label}</CardTitle>
                    <item.icon className="w-4 h-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{item.data.current}</div>
                    <div className="flex items-center gap-1 text-xs flex-wrap">
                      {item.data.change==null ? null : item.data.change >= 0 ? (
                        <ArrowUpRight className="w-3 h-3 text-green-600" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3 text-red-600" />
                      )}
                      <span className={item.data.change==null?"text-muted-foreground":item.data.change >= 0 ? "text-green-600" : "text-red-600"}>
                        {item.data.change==null?"Nothing to compare yet":`${item.data.change>0?"+":""}${item.data.change}%`}
                      </span>
                      <span className="text-muted-foreground">{item.data.previous} at this point last month</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Contacts, onboarding, pipeline stages, lead sources */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            <Card data-testid="card-lead-sources">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Globe className="w-4 h-4 text-primary" />
                  Top lead sources, 30 days
                </CardTitle>
              </CardHeader>
              <CardContent>
                {/* #799 — visual bar breakdown by source */}
                {leadSources?.sources && leadSources.sources.length > 0 ? (
                  <div className="space-y-3">
                    {(() => {
                      const maxLeads = Math.max(...leadSources.sources.map((s: any) => s.leads || 0), 1);
                      return leadSources.sources.map((src: any) => (
                        <div key={src.source} className="space-y-1" data-testid={`source-row-${src.source}`}>
                          <div className="flex items-center justify-between text-xs">
                            <Badge variant="secondary" className="text-xs shrink-0">{src.source}</Badge>
                            <span className="text-muted-foreground">{src.leads} leads · {src.deals} deals · <span className="font-medium text-foreground">{src.conversionRate}% won</span></span>
                          </div>
                          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full transition-all"
                              style={{ width: `${Math.round((src.leads / maxLeads) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No source data available</p>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-contacts">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  Contacts and onboarding
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">All contacts</span>
                  <span className="text-lg font-bold" data-testid="text-total-contacts">{kpi?.contacts.total ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">New in 30 days</span>
                  <span className="text-lg font-medium">{kpi?.contacts.new30d ?? "—"}</span>
                </div>
                {/* #1063 — New leads in last 24h with no outreach (server-side full-table aggregate) */}
                {kpi?.contacts && kpi.contacts.noOutreach24h > 0 && (
                  <div className="flex items-center justify-between" data-testid="stat-no-outreach-24h">
                    <Link href="/dashboard/contacts?noOutreach=24h" className="text-sm text-amber-600 dark:text-amber-400 flex items-center gap-1 hover:underline">
                      <Clock className="w-3 h-3" /> No contact made in 24 hours
                    </Link>
                    <Link href="/dashboard/contacts?noOutreach=24h" className="text-lg font-medium text-amber-600 dark:text-amber-400 hover:underline" data-testid="text-no-outreach-24h">
                      {kpi.contacts.noOutreach24h}
                    </Link>
                  </div>
                )}
                {/* #673 — Contacts added this week */}
                {kpi?.contacts && (kpi.contacts as any).new7d != null && (
                  <div className="flex items-center justify-between" data-testid="stat-contacts-this-week">
                    <span className="text-sm text-muted-foreground">New in 7 days</span>
                    <span className="text-lg font-medium">{(kpi.contacts as any).new7d}</span>
                  </div>
                )}
                {/* #848 — Blocked contacts count */}
                {kpi?.contacts && (kpi.contacts as any).blocked > 0 && (
                  <div className="flex items-center justify-between" data-testid="stat-blocked-contacts">
                    <span className="text-sm text-muted-foreground text-destructive">Blocked</span>
                    <span className="text-lg font-medium text-destructive">{(kpi.contacts as any).blocked}</span>
                  </div>
                )}
                {/* #1263 — Churn-risk contacts count (server-side aggregate: churn_risk_tier High/Critical) */}
                {kpi?.contacts && (kpi.contacts as any).churnRisk > 0 && (
                  <div className="flex items-center justify-between" data-testid="stat-churn-risk-contacts">
                    <Link href="/dashboard/contacts?churnRisk=high" className="text-sm text-amber-600 hover:underline cursor-pointer">At risk of leaving</Link>
                    <Link href="/dashboard/contacts?churnRisk=high" className="text-lg font-medium text-amber-600 hover:underline" data-testid="text-churn-risk-count">{(kpi.contacts as any).churnRisk}</Link>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">In onboarding</span>
                  <span className="text-lg font-medium" data-testid="text-onboarding-active">{kpi?.onboarding.active ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Live merchants</span>
                  <span className="text-lg font-medium text-green-600">{kpi?.onboarding.live ?? "—"}</span>
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-stages">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-primary" />
                  Deals by stage
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1">
                  {kpi?.pipeline.stagesBreakdown && Object.keys(kpi.pipeline.stagesBreakdown).length > 0 ? (
                    Object.entries(kpi.pipeline.stagesBreakdown).map(([stage, count]) => (
                      <Badge key={stage} variant="secondary" className="text-xs" data-testid={`badge-stage-${stage.toLowerCase().replace(/\s+/g, "-")}`}>
                        {stage}: {count}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No active deals</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Recent activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Card data-testid="card-recent-contacts">
              <CardHeader>
                <CardTitle className="text-base">Recent contacts</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {contactsLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 animate-pulse">
                        <div className="w-9 h-9 rounded-full bg-muted shrink-0" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 bg-muted rounded w-32" />
                          <div className="h-2.5 bg-muted rounded w-48" />
                        </div>
                      </div>
                    ))
                  ) : recentContacts.length > 0 ? (
                    recentContacts.map((contact: Contact) => (
                      <div key={contact.id} className="flex items-center justify-between gap-3 p-3 rounded-md hover-elevate transition-colors" data-testid={`row-contact-${contact.id}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                            {contact.firstName?.[0] ?? '?'}{contact.lastName?.[0] ?? ''}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate" data-testid={`text-contact-name-${contact.id}`}>{contact.firstName} {contact.lastName}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              {contact.companyName || contact.email}
                              {contact.utmSource && <span className="ml-1 text-primary/70">({contact.utmSource})</span>}
                            </div>
                          </div>
                        </div>
                        <Badge variant="secondary" className="shrink-0" data-testid={`badge-contact-status-${contact.id}`}>
                          {contact.status}
                        </Badge>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-muted-foreground py-8" data-testid="text-no-contacts">No recent contacts</div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-active-deals">
              <CardHeader>
                <CardTitle className="text-base">Open deals</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {dealsLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 animate-pulse">
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 bg-muted rounded w-24" />
                          <div className="h-2.5 bg-muted rounded w-40" />
                        </div>
                        <div className="h-5 bg-muted rounded w-20" />
                      </div>
                    ))
                  ) : activeDeals.length > 0 ? (
                    activeDeals.map((deal: Deal) => (
                      <div key={deal.id} className="flex items-center justify-between gap-3 p-3 rounded-md hover-elevate transition-colors" data-testid={`row-deal-${deal.id}`}>
                        <div className="min-w-0">
                          <div className="font-medium text-sm" data-testid={`text-deal-id-${deal.id}`}>{(deal as { name?: string | null }).name || `Deal ${deal.id}`}</div>
                          <div className="text-xs text-muted-foreground">
                            {deal.offerPath || "No offer chosen"}
                            {deal.leadSource && <span className="ml-1 text-primary/70">({deal.leadSource})</span>}
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0" data-testid={`badge-deal-stage-${deal.id}`}>
                          {deal.stage}
                        </Badge>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-muted-foreground py-8" data-testid="text-no-deals">No active deals</div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </details>

      {/* #596 — Weekly outreach count metric */}
      {weeklyOutreach && weeklyOutreach.total > 0 && (
        <Card className="mb-6" data-testid="card-weekly-outreach">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" />
              This week's outreach
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div data-testid="stat-weekly-calls">
                <div className="text-2xl font-bold">{(weeklyOutreach.counts.call_logged || 0).toLocaleString()}</div>
                <div className="text-xs text-muted-foreground">Calls</div>
              </div>
              <div data-testid="stat-weekly-emails">
                <div className="text-2xl font-bold">{((weeklyOutreach.counts.email_sent || 0) + (weeklyOutreach.counts.sequence_email_sent || 0)).toLocaleString()}</div>
                <div className="text-xs text-muted-foreground">Emails</div>
              </div>
              <div data-testid="stat-weekly-sms">
                <div className="text-2xl font-bold">{(weeklyOutreach.counts.sms_sent || 0).toLocaleString()}</div>
                <div className="text-xs text-muted-foreground">Texts</div>
              </div>
              <div data-testid="stat-weekly-total">
                <div className="text-2xl font-bold text-primary">{weeklyOutreach.total.toLocaleString()}</div>
                <div className="text-xs text-muted-foreground">Total</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── SECTION 2: PIPELINE PROJECTIONS ── */}
      <div data-testid="section-pipeline-projections">
        <div className="flex items-center gap-3 mb-4">
          <h2 className="text-sm font-semibold text-muted-foreground">Pipeline estimates</h2>
          <Badge variant="secondary" className="text-xs font-normal">AI estimates, not earned revenue</Badge>
          <div className="flex-1 h-px bg-border" />
        </div>

        <div className="space-y-6">
          {/* Projected financial KPIs */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card data-testid="card-kpi-volume">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Monthly volume, estimated</CardTitle>
                <DollarSign className="w-4 h-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="text-est-volume">{kpi?.revenue.totalEstVolume == null ? "Unavailable" : "$" + kpi.revenue.totalEstVolume.toLocaleString()}</div>
                <p className="text-xs text-muted-foreground mt-1">If every open deal is won</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-residual">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Monthly residual, estimated</CardTitle>
                <Banknote className="w-4 h-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="text-est-residual">{kpi?.revenue.totalEstResidual == null ? "Unavailable" : "$"+kpi.revenue.totalEstResidual.toLocaleString()}</div>
                <p className="text-xs text-muted-foreground mt-1">If every open deal is won</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-profit">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Gross profit, estimated</CardTitle>
                <TrendingUp className="w-4 h-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="text-est-profit">{kpi?.revenue.totalEstProfit == null ? "Unavailable" : "$" + kpi.revenue.totalEstProfit.toLocaleString()}</div>
                <p className="text-xs text-muted-foreground mt-1">Across all open deals</p>
              </CardContent>
            </Card>

            <Card data-testid="card-kpi-avg-deal">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Average profit, estimated</CardTitle>
                <Target className="w-4 h-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="text-avg-deal-profit">{kpi?.revenue.avgDealProfit == null ? "Unavailable" : "$" + kpi.revenue.avgDealProfit.toLocaleString()}</div>
                <p className="text-xs text-muted-foreground mt-1">For each deal</p>
              </CardContent>
            </Card>
          </div>

          {/* Lead scoring tiers */}
          {pipelineStats?.contactsByTier && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6" data-testid="section-pipeline-stats">
              <Card data-testid="card-tier-hot">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Respond now</CardTitle>
                  <MessageSquare className="w-4 h-4 text-red-500" aria-hidden />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600" data-testid="text-hot-count">{pipelineStats.contactsByTier.respond || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">People waiting for an answer</p>
                </CardContent>
              </Card>

              <Card data-testid="card-tier-warm">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Follow up</CardTitle>
                  <Clock className="w-4 h-4 text-orange-500" aria-hidden />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-orange-600" data-testid="text-warm-count">{pipelineStats.contactsByTier.follow_up || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">Open or overdue tasks</p>
                </CardContent>
              </Card>

              <Card data-testid="card-tier-cold">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Scheduled</CardTitle>
                  <AlarmClock className="w-4 h-4 text-blue-500" aria-hidden />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-blue-600" data-testid="text-cold-count">{pipelineStats.contactsByTier.scheduled || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">Tasks due later</p>
                </CardContent>
              </Card>

              <Card data-testid="card-awaiting-outreach">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Ready for review</CardTitle>
                  <Mail className="w-4 h-4 text-purple-500" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-purple-600" data-testid="text-awaiting-outreach">{pipelineStats.awaitingOutreach || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">Business confirmed, with an email or phone</p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Scoring summary + deals by stage */}
          {pipelineStats?.contactsByTier && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6" data-testid="section-scoring-summary">
              <Card data-testid="card-scoring-progress">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Contacts with a next action</CardTitle>
                  <Target className="w-4 h-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold" data-testid="text-scored-count">{pipelineStats.scored.toLocaleString()}</div>
                  <p className="text-xs text-muted-foreground mt-1">{pipelineStats.unscored.toLocaleString()} need research</p>
                  <div className="mt-2 w-full bg-muted rounded-full h-2">
                    <div
                      className="bg-primary h-2 rounded-full transition-all"
                      style={{ width: `${pipelineStats.scored + pipelineStats.unscored > 0 ? Math.round((pipelineStats.scored / (pipelineStats.scored + pipelineStats.unscored)) * 100) : 0}%` }}
                      data-testid="progress-scoring"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-total-deals">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">All deals</CardTitle>
                  <TrendingUp className="w-4 h-4 text-green-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold" data-testid="text-total-deals">{pipelineStats.totalDeals.toLocaleString()}</div>
                  <p className="text-xs text-muted-foreground mt-1">Across all pipelines</p>
                </CardContent>
              </Card>

              <Card data-testid="card-pipeline-value">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Value of open deals</CardTitle>
                  <DollarSign className="w-4 h-4 text-green-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold" data-testid="text-pipeline-value">${Math.round(pipelineStats.pipelineValue).toLocaleString()}</div>
                  <p className="text-xs text-muted-foreground mt-1">Estimated gross profit, open deals only</p>
                </CardContent>
              </Card>
            </div>
          )}

          {pipelineStats && Object.keys(pipelineStats.dealsByStage).length > 0 && (
            <Card data-testid="card-deals-by-stage">
              <CardHeader>
                <CardTitle className="text-base">Deals by stage, all pipelines</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {Object.entries(pipelineStats.dealsByStage).map(([stage, count]) => (
                    <div key={stage} className="flex items-center justify-between gap-2" data-testid={`row-stage-${stage.toLowerCase().replace(/[\s/]+/g, "-")}`}>
                      <span className="text-sm truncate">{stage}</span>
                      <div className="flex items-center gap-2">
                        <div className="w-32 bg-muted rounded-full h-2">
                          <div
                            className="bg-primary h-2 rounded-full"
                            style={{ width: `${Math.min(100, (count / Math.max(...Object.values(pipelineStats.dealsByStage))) * 100)}%` }}
                          />
                        </div>
                        <span className="text-sm font-medium w-12 text-right">{count.toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Trend & funnel charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Card data-testid="card-weekly-trend">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  New leads this week
                </CardTitle>
              </CardHeader>
              <CardContent>
                {dailyData?.trend && dailyData.trend.length > 0 ? (
                  <div className="space-y-2">
                    {dailyData.trend.map((day) => {
                      const dayLabel = new Date(day.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
                      return (
                        <div key={day.date} className="space-y-1" data-testid={`trend-row-${day.date}`}>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground w-28 shrink-0">{dayLabel}</span>
                            <span className="font-medium">{day.leads} leads / {day.deals} deals</span>
                          </div>
                          <div className="flex gap-1 h-3">
                            <div
                              className="bg-primary/70 rounded-sm transition-all"
                              style={{ width: `${(day.leads / maxTrendLeads) * 100}%`, minWidth: day.leads > 0 ? "4px" : "0" }}
                              title={`${day.leads} leads`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No trend data available</p>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-conversion-funnel">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Target className="w-4 h-4 text-green-600" />
                  Website and CRM activity, 30 days
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-3">Counts of each kind of activity, not one group followed from start to finish. <DashboardLink className="underline" href="/dashboard/reporting?tab=growth&growthView=conversion-funnel">Open the business journey funnel</DashboardLink>.</p>
                {funnelLoading?<p role="status">Loading activity…</p>:funnelError?<p role="status">Activity could not be loaded.</p>:funnelData?.funnel && funnelData.funnel.length > 0 ? (
                  <div className="space-y-2">
                    {funnelData.funnel.map((step) => (
                      <div key={step.stage} className="space-y-1" data-testid={`funnel-step-${step.stage.toLowerCase().replace(/\s+/g, "-")}`}>
                        <div className="flex items-center justify-between text-sm">
                          <span>{step.stage}</span>
                          <span className="font-medium text-muted-foreground">{step.count}</span>
                        </div>
                        <Progress label={`${step.stage}, ${step.count}`} value={maxFunnelCount > 0 ? (step.count / maxFunnelCount) * 100 : 0} className="h-2" />
                      </div>
                    ))}
                    <div className="pt-2 flex gap-4 text-xs text-muted-foreground">
                      <span>{funnelData.totalLeads} current contact records</span>
                      <span>{funnelData.totalDeals} current deal records</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No activity recorded yet</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* #380 — Rep activity today (admin/manager only) */}
          {repActivity && repActivity.reps.length > 0 && (
            <Card data-testid="card-rep-activity-today">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  Rep activity today
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-muted-foreground border-b">
                        <th className="text-left pb-2">Rep</th>
                        <th className="text-right pb-2">Calls</th>
                        <th className="text-right pb-2">Emails</th>
                        <th className="text-right pb-2">Texts</th>
                        <th className="text-right pb-2">Contacts</th>
                        <th className="text-right pb-2">Deals</th>
                        <th className="text-right pb-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repActivity.reps.map(rep => (
                        <tr key={rep.actorId} className="border-b last:border-0" data-testid={`rep-activity-row-${rep.actorId}`}>
                          <td className="py-1.5 font-medium">{rep.name}</td>
                          <td className="py-1.5 text-right">{rep.callsLogged || "—"}</td>
                          <td className="py-1.5 text-right">{rep.emailsSent || "—"}</td>
                          <td className="py-1.5 text-right">{rep.smsSent || "—"}</td>
                          <td className="py-1.5 text-right">{rep.contactsCreated || "—"}</td>
                          <td className="py-1.5 text-right">{rep.dealsCreated || "—"}</td>
                          <td className="py-1.5 text-right font-semibold">{rep.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
          {/* #533 — Lifecycle state breakdown */}
          {lifecycleDistError && !lifecycleDistData && (
            <Card data-testid="card-lifecycle-distribution-unavailable">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  Contacts by stage of the relationship
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground" role="status" data-testid="text-lifecycle-unavailable">
                  These counts could not be loaded. Reload to try again.
                </p>
              </CardContent>
            </Card>
          )}
          {lifecycleDistData && Object.keys(lifecycleDistData.distribution).length > 0 && (
            <Card data-testid="card-lifecycle-distribution">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  Contacts by stage of the relationship
                </CardTitle>
                <p className="text-xs text-muted-foreground" data-testid="text-lifecycle-population">
                  {typeof lifecycleDistData.total === "number" ? `${lifecycleDistData.total.toLocaleString()} contacts` : "Contacts"}
                  {", not counting archived ones"}
                  {lifecycleDistData.sampledAt ? ` · as of ${new Date(lifecycleDistData.sampledAt).toLocaleString()}` : ""}
                </p>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5">
                  {Object.entries(lifecycleDistData.distribution).slice(0, 10).map(([state, count]) => (
                    <div key={state} className="flex items-center justify-between text-xs" data-testid={`row-lifecycle-${state}`}>
                      <span className="text-muted-foreground capitalize">{state.replace(/_/g, " ")}</span>
                      <span className="font-semibold tabular-nums">{count.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* #1083 — Recent wins (last 5 Closed Won deals) */}
          {deals && (deals as any[]).filter((d: any) => d.stage === "Closed Won").length > 0 && (
            <Card data-testid="card-recent-wins">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-green-600" aria-hidden="true" />
                  Recent wins
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {(deals as any[])
                    .filter((d: any) => d.stage === "Closed Won")
                    .sort((a: any, b: any) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime())
                    .slice(0, 5)
                    .map((d: any) => (
                      <div key={d.id} className="flex items-center justify-between text-sm" data-testid={`win-${d.id}`}>
                        <span className="font-medium truncate max-w-[60%]">{d.businessName || d.contactName || `Deal #${d.id}`}</span>
                        <span className="text-xs text-muted-foreground">{d.updatedAt ? new Date(d.updatedAt).toLocaleDateString() : "—"}</span>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* #1144 — Top 5 reps by open deals (server-side full-table aggregate via kpi/summary) */}
          {kpi?.topRepsByPipeline && kpi.topRepsByPipeline.length > 0 && (
            <Card data-testid="card-top-reps-pipeline">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  Reps with the most open deals
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {kpi.topRepsByPipeline.map((rep, i) => (
                    <div key={rep.owner} className="flex items-center justify-between text-sm" data-testid={`top-rep-pipeline-${i}`}>
                      <span className="font-medium truncate max-w-[60%]">{rep.owner}</span>
                      <Badge variant="secondary">{rep.openDeals} open</Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* #418 — No activity in 7 days */}
          {inactiveRepsData && inactiveRepsData.inactiveReps.length > 0 && (
            <Card data-testid="card-inactive-reps">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-500" />
                  No activity in 7 days
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {inactiveRepsData.inactiveReps.map(rep => (
                    <span key={rep.agentId} className="text-xs bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded px-2 py-0.5" data-testid={`badge-inactive-rep-${rep.agentId}`}>
                      {rep.name || rep.email}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-2">No activity logged in the past {inactiveRepsData.days} days</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
        </div>
      </details>
    </CrmPage>
  );
}
