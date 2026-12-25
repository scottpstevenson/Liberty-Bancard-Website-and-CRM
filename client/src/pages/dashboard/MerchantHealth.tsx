import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useLocation, useSearch } from "wouter";
import { c4WorkspaceSelection, merchantHealthUrl, merchantHealthViews } from "@/lib/crm-destination-state";
import { readNpsStats, readNpsRecords } from "@/lib/nps-observation-reader";
import { isScoredNpsRecord } from "@shared/nps-observation";
import {readChurnObservations,churnSummarySchema,churnWeightsSchema,churnScoresSchema,type ChurnRead} from "@/lib/churn-observation-reader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertTriangle,
  TrendingDown,
  XCircle,
  Shield,
  Wifi,
  Ban,
  Loader2,
  CheckCircle,
  Activity,
  Heart,
  Clock,
  WifiOff,
  DollarSign,
  BarChart3,
  Brain,
  Info,
  ExternalLink,
  RefreshCw,
  Filter,
  Settings,
} from "lucide-react";
import type { HealthAlert, MerchantHealthScore, Agent } from "@shared/schema";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { formatBusinessDateTime } from "@shared/business-time";
import { easternDate } from "@shared/conversion-funnel";
import { plainError } from "@/lib/report-error";
import { ViewSelect } from "@/components/crm/ViewSelect";

const ALERT_TYPE_CONFIG: Record<string, { label: string; icon: typeof AlertTriangle }> = {
  volume_decline: { label: "Volume decline", icon: TrendingDown },
  chargeback_spike: { label: "Chargeback", icon: AlertTriangle },
  no_processing: { label: "No processing", icon: XCircle },
  high_refund_rate: { label: "High refunds", icon: Ban },
  compliance_issue: { label: "Compliance", icon: Shield },
  terminal_offline: { label: "Terminal offline", icon: WifiOff },
  funding_hold: { label: "Funding hold", icon: DollarSign },
};

const SEVERITY_STYLES: Record<string, { badge: "destructive" | "outline" | "secondary"; textClass: string }> = {
  critical: { badge: "destructive", textClass: "text-red-600 dark:text-red-400" },
  warning: { badge: "outline", textClass: "text-amber-600 dark:text-amber-400" },
  info: { badge: "secondary", textClass: "text-blue-600 dark:text-blue-400" },
};

const SEVERITY_ORDER: Record<string, number> = { critical: 0, urgent: 0, warning: 1, info: 2 };

const FILTER_OPTIONS = [
  { key: "all", label: "All" },
  { key: "volume_decline", label: "Volume decline" },
  { key: "chargeback_spike", label: "Chargeback" },
  { key: "no_processing", label: "No processing" },
  { key: "high_refund_rate", label: "High refunds" },
  { key: "compliance_issue", label: "Compliance" },
  { key: "terminal_offline", label: "Terminal offline" },
  { key: "funding_hold", label: "Funding hold" },
];

const CHURN_TIER_FILTERS = ["all", "Critical", "High", "Medium", "Low"] as const;

const TIER_CONFIG: Record<string, { badge: "destructive" | "outline" | "secondary" | "default"; bgClass: string; textClass: string; label: string }> = {
  Critical: { badge: "destructive", bgClass: "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800", textClass: "text-red-700 dark:text-red-400", label: "Critical risk" },
  High: { badge: "destructive", bgClass: "bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800", textClass: "text-orange-600 dark:text-orange-400", label: "High risk" },
  Medium: { badge: "outline", bgClass: "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800", textClass: "text-amber-600 dark:text-amber-400", label: "Medium risk" },
  Low: { badge: "secondary", bgClass: "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800", textClass: "text-green-700 dark:text-green-400", label: "Low risk" },
};

/** Some alert titles are written by the nightly checks in shorthand. */
const alertTitle = (title: string) => title
  .replace(/^\[Churn Risk - (\w+)\] /, "$1 risk of leaving: ")
  .replace(/^Churn Signal: /, "Signs of leaving: ")
  .replace(/^NPS Detractor: Day (\d+) Score (\d+)\/10/, "Low survey score: $2 out of 10 (day $1 survey)");

function getAlertIcon(alertType: string) {
  return ALERT_TYPE_CONFIG[alertType]?.icon ?? AlertTriangle;
}

function getSeverityStyle(severity: string | null) {
  return SEVERITY_STYLES[severity || "info"] || SEVERITY_STYLES.info;
}

type EnrichedChurnScore = MerchantHealthScore & {
  contact: {
    id: number;
    firstName: string | null;
    lastName: string | null;
    companyName: string | null;
    vertical: string | null;
    email: string | null;
  } | null;
};

const SIGNAL_WEIGHT_KEYS: Record<string, string> = {
  "Volume trend": "volume_trend",
  "Chargeback trend": "chargeback_trend",
  "Ticket velocity": "ticket_velocity",
  "Survey score": "nps_score",
  "Portal activity": "portal_activity",
  "Outreach response": "outreach_response",
};

function ChurnScoreBreakdownTooltip({
  score,
  weightsMap,
}: {
  score: EnrichedChurnScore;
  weightsMap: Record<string, number>;
}) {
  const effective = score.overrideScore !== null ? score.overrideScore : score.churnScore;
  const components = [
    { label: "Volume trend", value: score.volumeTrendScore },
    { label: "Chargeback trend", value: score.chargebackTrendScore },
    { label: "Ticket velocity", value: score.ticketVelocityScore },
    { label: "Survey score", value: score.npsScore },
    { label: "Portal activity", value: score.portalActivityScore },
    { label: "Outreach response", value: score.outreachResponseScore },
  ];
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2"><span className="text-lg font-semibold tabular-nums">{Math.round(effective)}</span><span className="text-muted-foreground">of 100, saved {formatBusinessDate(score.computedAt)}</span></summary>
      <div className="space-y-1 pb-2">
        {score.overrideScore !== null && <p>Set by hand{score.overriddenAt ? ` on ${formatBusinessDate(score.overriddenAt)}` : ""}. The calculated score was {Math.round(score.churnScore)}.</p>}
        <dl className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
          {components.map(c => {
            const weight = weightsMap[SIGNAL_WEIGHT_KEYS[c.label]];
            return <div key={c.label} className="contents"><dt className="text-muted-foreground">{c.label}</dt>
              <dd className="text-right tabular-nums">{typeof c.value === "number" && Number.isFinite(c.value) ? Math.round(c.value) : "Not recorded"}</dd>
              <dd className="text-right text-muted-foreground tabular-nums">{typeof weight === "number" && Number.isFinite(weight) ? `weight ${weight}` : "weight not recorded"}</dd></div>;
          })}
        </dl>
      </div>
    </details>
  );
}

/** When the scores on screen were saved: one date, or the oldest and newest. */
function scoreDates(scores: Array<{ computedAt: Date | string | null }>): string {
  const times = scores.map(s => s.computedAt ? new Date(s.computedAt).getTime() : NaN).filter(Number.isFinite);
  if (!times.length) return "The date these scores were saved is not recorded.";
  const [from, to] = [formatBusinessDate(new Date(Math.min(...times))), formatBusinessDate(new Date(Math.max(...times)))];
  return from === to ? `Scores saved ${from}.` : `Scores saved between ${from} and ${to}.`;
}

export default function MerchantHealth() {
  const [, setLocation] = useLocation();
  const [activeFilter, setActiveFilter] = useState("all");
  const {user}=useAuth();
  const search = useSearch();
  const healthSelection = c4WorkspaceSelection(search, "healthView", merchantHealthViews, "alerts");
  const activeTab = healthSelection.value;
  const setActiveTab = (value: string) => {
    if ((merchantHealthViews as readonly string[]).includes(value))
      setLocation(merchantHealthUrl(search, window.location.hash, value as typeof merchantHealthViews[number]));
  };
  const [churnTierFilter, setChurnTierFilter] = useState<string>("all");
  const [churnVerticalFilter, setChurnVerticalFilter] = useState<string>("all");
  const [churnAgentFilter, setChurnAgentFilter] = useState<string>("all");

  const { data: alerts = [], isLoading: alertsLoading, isError:alertsError, refetch:retryAlerts } = useQuery<HealthAlert[]>({
    queryKey: ["/api/health-alerts"],
  });

  const { data: agentsList = [], isLoading:agentsLoading, isError:agentsError, refetch:retryAgents } = useQuery<Agent[]>({
    queryKey: ["/api/agents"],
  });

  const { data: churnRead, isLoading: churnLoading, isError:churnError, refetch: refetchChurn } = useQuery<ChurnRead<EnrichedChurnScore>>({
    queryKey: ["/api/churn-scores", churnTierFilter, churnVerticalFilter, churnAgentFilter],
    queryFn: async ({signal}) => {
      const params = new URLSearchParams();
      if (churnTierFilter !== "all") params.set("riskTier", churnTierFilter);
      if (churnVerticalFilter !== "all") params.set("vertical", churnVerticalFilter);
      if (churnAgentFilter !== "all") params.set("agentOwner", churnAgentFilter);
      const qs = params.toString();
      const url = qs ? `/api/churn-scores?${qs}` : "/api/churn-scores";
      return readChurnObservations<EnrichedChurnScore>(url,signal,churnScoresSchema);
    },
  });

  const churnScores=churnRead?.rows??[];
  const { data: summaryRead, isLoading: summaryLoading, isError: summaryError, refetch:retrySummary } = useQuery<ChurnRead<{tier:string;count:number}>>({
    queryKey: ["/api/churn-scores/summary"],
    queryFn:({signal})=>readChurnObservations("/api/churn-scores/summary",signal,churnSummarySchema),
  });
  const churnSummary=summaryRead?.rows??[];
  const summaryUnavailable=summaryError||summaryLoading||!summaryRead;

  const { data: weightsRead, isLoading:weightsLoading, isError:weightsError, refetch:retryWeights } = useQuery<ChurnRead<{signalKey:string;weight:number}>>({
    queryKey: ["/api/churn-score-weights"],
    queryFn:({signal})=>readChurnObservations("/api/churn-score-weights",signal,churnWeightsSchema),
  });
  const churnWeights=weightsRead?.rows??[];
  const weightsMap = Object.fromEntries(churnWeights.map(w => [w.signalKey, w.weight]));

  const { toast } = useToast();

  const { data: attritionThresholds, isLoading:thresholdLoading, isError:thresholdError, refetch:retryThresholds } = useQuery<{ volumeDropPct: number; cbRatioPct: number }>({
    queryKey: ["/api/admin/settings/attrition-thresholds"],
  });

  const [volDraft, setVolDraft] = useState<string>("");
  const [cbDraft, setCbDraft] = useState<string>("");
  const [thresholdInitialized, setThresholdInitialized] = useState(false);

  useEffect(()=>{
    setThresholdInitialized(false);setVolDraft("");setCbDraft("");
  },[user?.id,user?.accountVersion]);
  useEffect(()=>{
    if(!thresholdInitialized && attritionThresholds && !thresholdError){
      setVolDraft(String(attritionThresholds.volumeDropPct));
      setCbDraft(String(attritionThresholds.cbRatioPct));setThresholdInitialized(true);
    }
  },[attritionThresholds,thresholdInitialized,thresholdError]);

  const saveThresholdsMutation = useMutation({
    mutationFn: async () => {
      const volumeDropPct = parseFloat(volDraft);
      const cbRatioPct = parseFloat(cbDraft);
      if (!isFinite(volumeDropPct) || volumeDropPct <= 0 || volumeDropPct > 100)
        throw new Error("Enter a volume drop from 1 to 100 percent.");
      if (!isFinite(cbRatioPct) || cbRatioPct <= 0 || cbRatioPct > 100)
        throw new Error("Enter a chargeback ratio from 0.01 to 100 percent.");
      await apiRequest("PUT", "/api/admin/settings/attrition-thresholds", { volumeDropPct, cbRatioPct });
    },
    onSuccess: () => {
      toast({ title: "Alert limits saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings/attrition-thresholds"] });
    },
    onError: (err: any) => toast({ title: "The limits were not saved", description: plainError(err), variant: "destructive" }),
  });

  const acknowledgeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/health-alerts/${id}`, {
        status: "acknowledged",
        acknowledgedAt: new Date().toISOString(),
      });
    },
    onSuccess: () => { toast({ title: "Alert acknowledged" }); return queryClient.invalidateQueries({ queryKey: ["/api/health-alerts"] }); },
    onError: (err: unknown) => toast({ title: "The alert was not updated", description: plainError(err), variant: "destructive" }),
  });

  const resolveMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/health-alerts/${id}`, {
        status: "resolved",
        resolvedAt: new Date().toISOString(),
      });
    },
    onSuccess: () => { toast({ title: "Alert resolved" }); return queryClient.invalidateQueries({ queryKey: ["/api/health-alerts"] }); },
    onError: (err: unknown) => toast({ title: "The alert was not updated", description: plainError(err), variant: "destructive" }),
  });

  const criticalCount = alertsError || alertsLoading ? "—" : alerts.filter(a => a.severity === "critical" || a.severity === "urgent").length;
  const warningCount = alertsError || alertsLoading ? "—" : alerts.filter(a => a.severity === "warning").length;
  const filteredAlerts = (activeFilter === "all" ? alerts : alerts.filter(a => a.alertType === activeFilter))
    .sort((a, b) => (SEVERITY_ORDER[a.severity || "info"] ?? 2) - (SEVERITY_ORDER[b.severity || "info"] ?? 2));

  const churnCriticalCount = churnSummary.find(s => s.tier === "Critical")?.count ?? 0;
  const churnHighCount = churnSummary.find(s => s.tier === "High")?.count ?? 0;
  const churnMediumCount = churnSummary.find(s => s.tier === "Medium")?.count ?? 0;
  const churnLowCount = churnSummary.find(s => s.tier === "Low")?.count ?? 0;

  // The reader owns persisted tier selection. A presentation recomputation
  // can silently discard an authorized observation using competing thresholds.
  const filteredChurnScores = churnScores;

  return (
    <div className="space-y-4" data-testid="page-merchant-health">
      <PageHeader
        title="Merchant health"
        testId="text-page-title"
      />
      <MerchantStatLine label="Merchant health totals" items={[
        { label: criticalCount === 1 ? "critical alert" : "critical alerts", value: criticalCount, testId: "text-critical-count", tone: Number(criticalCount) > 0 ? "danger" : undefined },
        { label: warningCount === 1 ? "warning" : "warnings", value: warningCount, testId: "text-warning-count" },
        { label: "at high or critical risk of leaving", value: summaryUnavailable ? "—" : churnCriticalCount + churnHighCount, testId: "text-churn-risk-count" },
      ]} />

      <Tabs value={activeTab} onValueChange={setActiveTab} data-testid="merchant-health-tabs">
        {healthSelection.issues.length > 0 && <p role="status">That view does not exist, so alerts are shown.</p>}
        <ViewSelect label="View" value={activeTab} onChange={setActiveTab} options={[{value:"alerts",label:"Alerts"},{value:"churn-risk",label:"Risk of leaving"},{value:"nps",label:"Survey scores"},{value:"signal-settings",label:"Alert limits"}]} />
        <div className="hidden md:block"><TabsList data-testid="merchant-health-tabs-list">
          <TabsTrigger value="alerts" data-testid="tab-alerts">Alerts</TabsTrigger>
          <TabsTrigger value="churn-risk" data-testid="tab-churn-risk">Risk of leaving</TabsTrigger>
          <TabsTrigger value="nps" data-testid="tab-nps">Survey scores</TabsTrigger>
          <TabsTrigger value="signal-settings" data-testid="tab-signal-settings">Alert limits</TabsTrigger>
        </TabsList></div>

        {/* ─── Alerts Tab ─── */}
        <TabsContent value="alerts" data-testid="tab-content-alerts" className="mt-4 space-y-4">
          {alertsError && <CrmDataState state="unavailable" message="Alerts could not be loaded." onRetry={()=>void retryAlerts()}/>}
          <Select value={activeFilter} onValueChange={setActiveFilter}><SelectTrigger className="min-h-11 w-full sm:w-56" aria-label="Alert type" data-testid="filter-alert-types"><SelectValue /></SelectTrigger>
            <SelectContent>{FILTER_OPTIONS.map(opt => <SelectItem key={opt.key} value={opt.key}>{opt.key === "all" ? "All alert types" : opt.label}</SelectItem>)}</SelectContent></Select>

          <Card data-testid="card-active-alerts">
            <CardHeader><CardTitle className="text-base">Open alerts{alertsError || alertsLoading ? "" : ` (${filteredAlerts.length})`}</CardTitle></CardHeader>
            <CardContent>
              {alertsError ? null : alertsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="text-no-alerts">{alerts.length ? "No alerts of this type." : "No open alerts. An alert appears when processing data shows a problem, so a merchant with no processing data gets none."}</p>
              ) : (
                <div className="space-y-3">
                  {filteredAlerts.map(alert => {
                    const IconComponent = getAlertIcon(alert.alertType);
                    const severityStyle = getSeverityStyle(alert.severity);
                    const typeConfig = ALERT_TYPE_CONFIG[alert.alertType];
                    return (
                      <div
                        key={alert.id}
                        className="flex flex-wrap items-start justify-between gap-3 p-4 rounded-md border"
                        data-testid={`card-alert-${alert.id}`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className={`mt-0.5 shrink-0 ${severityStyle.textClass}`}>
                            <IconComponent className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm" data-testid={`text-alert-title-${alert.id}`}>{alertTitle(alert.title)}</span>
                              <Badge variant={severityStyle.badge} data-testid={`badge-severity-${alert.id}`}>{alert.severity === "warning" ? "Warning" : alert.severity === "info" ? "For information" : "Critical"}</Badge>
                              {typeConfig && <Badge variant="secondary" data-testid={`badge-type-${alert.id}`}>{typeConfig.label}</Badge>}
                            </div>
                            {alert.description && (
                              <p className="text-sm text-muted-foreground" data-testid={`text-alert-desc-${alert.id}`}>{alert.description}</p>
                            )}
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                              {alert.currentValue && <span>Current: {alert.currentValue}</span>}
                              {alert.threshold && <span>Limit: {alert.threshold}</span>}
                              {alert.createdAt && <span>{formatBusinessDate(alert.createdAt)}</span>}
                            </div>
                            {alert.status === "acknowledged" && alert.acknowledgedAt && (
                              <p className="text-sm text-muted-foreground">
                                Acknowledged {formatBusinessDate(alert.acknowledgedAt)}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {alert.contactId && <Button variant="ghost" className="min-h-11" onClick={() => setLocation(`/dashboard/contacts/${alert.contactId}`)} data-testid={`button-open-merchant-${alert.id}`}>Open merchant</Button>}
                          {alert.status === "active" && (
                            <Button
                              variant="outline"
                              className="min-h-11"
                              onClick={() => acknowledgeMutation.mutate(alert.id)}
                              disabled={acknowledgeMutation.isPending}
                              data-testid={`button-acknowledge-${alert.id}`}
                            >
                              Acknowledge
                            </Button>
                          )}
                          <Button
                            variant="default"
                            className="min-h-11"
                            onClick={() => resolveMutation.mutate(alert.id)}
                            disabled={resolveMutation.isPending}
                            data-testid={`button-resolve-${alert.id}`}
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── Churn Risk Tab ─── */}
        <TabsContent value="churn-risk" data-testid="tab-content-churn-risk" className="mt-4 space-y-4">
          {churnError && <CrmDataState state="unavailable" message="Saved risk scores could not be loaded." onRetry={()=>void refetchChurn()}/>}
          {summaryError && <CrmDataState state="unavailable" message="The risk totals could not be loaded." onRetry={()=>void retrySummary()}/>}
          {agentsError && <CrmDataState state="unavailable" message="The agent list could not be loaded." onRetry={()=>void retryAgents()}/>}
          {weightsError && <CrmDataState state="unavailable" message="The score weights could not be loaded." onRetry={()=>void retryWeights()}/>}
          {!weightsError&&!weightsLoading&&weightsRead&&churnWeights.length===0&&<p className="text-sm text-muted-foreground">No custom score weights are saved, so new scores use the built-in ones.</p>}
          {!churnError&&churnRead&&churnScores.length>0&&<p className="text-sm text-muted-foreground" data-testid="churn-record-provenance">
            {scoreDates(churnScores)} Scores from 0 to 100 use card volume, chargebacks, tickets, surveys, portal use and replies to outreach. Higher means more likely to leave. A merchant without a saved score is not listed.
          </p>}
          {/* Tier summary strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(["Critical", "High", "Medium", "Low"] as const).map(tier => {
              const cfg = TIER_CONFIG[tier];
              const cnt = summaryUnavailable ? "—" : churnSummary.find(s => s.tier === tier)?.count ?? 0;
              return (
                <Card
                  key={tier}
                  className={`cursor-pointer border-2 transition-all ${churnTierFilter === tier ? cfg.bgClass + " border-primary" : "border-transparent"}`}
                  role="button" tabIndex={0} aria-pressed={churnTierFilter === tier}
                  onClick={() => setChurnTierFilter(churnTierFilter === tier ? "all" : tier)}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChurnTierFilter(churnTierFilter === tier ? "all" : tier); } }}
                  data-testid={`card-churn-tier-${tier.toLowerCase()}`}
                >
                  <CardContent className="pt-4 pb-3">
                    <div className={`text-2xl font-bold ${cfg.textClass}`}>{cnt}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">{cfg.label}</div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Filters row */}
          <div className="flex flex-wrap items-center gap-2" data-testid="filter-churn-controls">
            {/* Vertical filter */}
            <Select value={churnVerticalFilter} onValueChange={setChurnVerticalFilter}>
              <SelectTrigger className="min-h-11 w-full sm:w-44" aria-label="Industry" data-testid="select-churn-vertical">

                <SelectValue placeholder="All industries" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All industries</SelectItem>
                <SelectItem value="Restaurant">Restaurant</SelectItem>
                <SelectItem value="Retail">Retail</SelectItem>
                <SelectItem value="Healthcare">Healthcare</SelectItem>
                <SelectItem value="E-commerce">E-commerce</SelectItem>
                <SelectItem value="Services">Services</SelectItem>
                <SelectItem value="Hospitality">Hospitality</SelectItem>
                <SelectItem value="Automotive">Automotive</SelectItem>
                <SelectItem value="Professional Services">Professional services</SelectItem>
                <SelectItem value="Beauty & Wellness">Beauty and wellness</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>

            {/* Agent filter */}
            <Select value={churnAgentFilter} onValueChange={setChurnAgentFilter} disabled={agentsLoading||agentsError}>
              <SelectTrigger className="min-h-11 w-full sm:w-44" aria-label="Agent" data-testid="select-churn-agent">
                <SelectValue placeholder="All agents" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All agents</SelectItem>
                {agentsList.map(agent => (
                  <SelectItem
                    key={agent.id}
                    value={`${agent.firstName} ${agent.lastName}`}
                  >
                    {agent.firstName} {agent.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="ghost"
              onClick={() => refetchChurn()}
              className="ml-auto min-h-11"
              data-testid="button-refresh-churn"
            >
              <RefreshCw className="h-4 w-4 mr-1" />
              Refresh
            </Button>
          </div>

          {/* Merchant list */}
          <Card data-testid="card-churn-risk-list">
            <CardHeader><CardTitle className="text-base">Highest risk first{churnRead && !churnError ? ` (${filteredChurnScores.length})` : ""}</CardTitle></CardHeader>
            <CardContent>
              {churnError||(!churnLoading&&!churnRead) ? null : churnLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredChurnScores.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="text-no-churn-scores">No saved scores match. That does not mean these merchants are safe: they may not have been scored yet.</p>
              ) : (
                <div className="space-y-2">
                  {filteredChurnScores.map((score) => {
                    const tier = score.riskTier; // the saved level, so the list agrees with the totals above
                    const cfg = TIER_CONFIG[tier];
                    const merchantName = score.contact?.companyName
                      || [score.contact?.firstName, score.contact?.lastName].filter(Boolean).join(" ")
                      || "Name not recorded";

                    return (
                      <div
                        key={score.id}
                        className={`flex flex-col gap-2 rounded-md border p-3 md:flex-row md:items-center md:justify-between ${cfg.bgClass}`}
                        data-testid={`row-churn-score-${score.id}`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm truncate" data-testid={`text-churn-merchant-${score.id}`}>
                                {merchantName}
                              </span>
                              <Badge variant={cfg.badge} className="text-xs shrink-0" data-testid={`badge-churn-tier-${score.id}`}>
                                {tier}
                              </Badge>
                              {score.overrideScore !== null && (
                                <Badge variant="outline" className="text-xs shrink-0 border-amber-400 text-amber-600">
                                  Set by hand
                                </Badge>
                              )}
                              {/* #136 — chargeback ratio warning when trend is elevated */}
                              {(score.chargebackTrendScore ?? 0) >= 70 && (
                                <Badge variant="outline" className="text-xs shrink-0 border-red-300 bg-red-50 text-red-700">
                                  Chargebacks rising
                                </Badge>
                              )}
                            </div>
                            {score.contact?.vertical && (
                              <span className="text-xs text-muted-foreground">{score.contact.vertical}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start justify-between gap-3 md:shrink-0">
                          <div>
                            <ChurnScoreBreakdownTooltip score={score} weightsMap={weightsMap} />
                          </div>
                          {score.contact?.id && (
                            <Button
                              variant="ghost"
                              className="min-h-11" aria-label={`Open ${merchantName}`}
                              onClick={() => setLocation(`/dashboard/contacts/${score.contact!.id}`)}
                              data-testid={`button-view-contact-${score.id}`}
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── Signal Settings Tab (#1336) ─── */}
        <TabsContent value="signal-settings" data-testid="tab-content-signal-settings" className="mt-4">
          {thresholdError && <CrmDataState state="unavailable" message="The alert limits could not be loaded." onRetry={()=>void retryThresholds()}/>}
          {user?.role!=="admin" && <p className="text-sm text-muted-foreground">Only an administrator can change these limits.</p>}
          <Card data-testid="card-churn-signal-settings">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Settings className="w-4 h-4" />
                Alert limits
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Decide when a merchant alert is raised. Changes apply from the next nightly check.
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label htmlFor="limit-volume-drop" className="text-sm font-medium">
                    Card volume falls by
                    <span className="text-muted-foreground font-normal ml-2">(compared with the month before)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      id="limit-volume-drop"
                      inputMode="decimal"
                      value={volDraft}
                      onChange={e => setVolDraft(e.target.value)}
                      className="w-32"
                      data-testid="input-vol-drop-threshold"
                      disabled={thresholdLoading||thresholdError}
                      readOnly={user?.role!=="admin"}
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Default 20%. Saved now: <strong>{attritionThresholds?.volumeDropPct ?? "…"}%</strong>
                  </p>
                </div>

                <div className="space-y-2">
                  <label htmlFor="limit-chargebacks" className="text-sm font-medium">
                    Chargebacks reach
                    <span className="text-muted-foreground font-normal ml-2">(% of transactions)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0.01}
                      max={100}
                      step={0.01}
                      id="limit-chargebacks"
                      inputMode="decimal"
                      value={cbDraft}
                      onChange={e => setCbDraft(e.target.value)}
                      className="w-32"
                      data-testid="input-cb-ratio-threshold"
                      disabled={thresholdLoading||thresholdError}
                      readOnly={user?.role!=="admin"}
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Default 0.75%. Saved now: <strong>{attritionThresholds?.cbRatioPct ?? "…"}%</strong>
                  </p>
                </div>
              </div>

              {user?.role==="admin" && <div className="flex flex-wrap items-center gap-3 border-t pt-4 [&_button]:min-h-11">
                <Button
                  onClick={() => saveThresholdsMutation.mutate()}
                  disabled={saveThresholdsMutation.isPending||thresholdLoading||thresholdError||!thresholdInitialized}
                  data-testid="btn-save-attrition-thresholds"
                >
                  {saveThresholdsMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Save limits
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setVolDraft("20");
                    setCbDraft("0.75");
                  }}
                  data-testid="btn-reset-attrition-thresholds"
                  disabled={thresholdLoading||thresholdError}
                >
                  Fill in the defaults
                </Button>
              </div>}

              <p className="text-sm text-muted-foreground">The same alert is raised at most once every 30 days for each merchant.</p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── NPS Tab (#147) ─── */}
        <NpsStatsTab />

      </Tabs>
    </div>
  );
}

// ── NPS Stats Tab (#147) ──────────────────────────────────────────────────────
function NpsStatsTab() {
  const { data: stats, isLoading, isError:statsError, refetch:retryStats } = useQuery({
    queryKey: ["/api/nps/stats"],
    queryFn: ({signal}) => readNpsStats(signal),
  });

  const { data: responses = [], isLoading:responsesLoading, isError:responsesError, refetch:retryResponses } = useQuery({
    queryKey: ["/api/nps"],
    queryFn: ({signal}) => readNpsRecords(signal),
    staleTime: 300_000,
  });

  // Build monthly NPS trend from raw responses
  const monthlyTrend = (() => {
    const submitted = responses.filter(r => isScoredNpsRecord(r) && r.createdAt);
    const buckets: Record<string, { promoters: number; detractors: number; total: number }> = {};
    submitted.forEach(r => {
      const d = new Date(r.createdAt!);
      if(!Number.isFinite(d.getTime()) || !Number.isFinite(r.score) || r.score!<0 || r.score!>10)return;
      const key = easternDate(d).slice(0, 7);
      if (!buckets[key]) buckets[key] = { promoters: 0, detractors: 0, total: 0 };
      buckets[key].total++;
      if (r.score! >= 9) buckets[key].promoters++;
      else if (r.score! <= 6) buckets[key].detractors++;
    });
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, b]) => ({
        month,
        nps: b.total > 0 ? Math.round(((b.promoters - b.detractors) / b.total) * 100) : 0,
        count: b.total,
      }));
  })();

  return (
    <TabsContent value="nps" data-testid="tab-content-nps" className="mt-4">
      {responsesError && <CrmDataState state="unavailable" message="Survey responses could not be loaded, so there is no monthly trend." onRetry={()=>void retryResponses()}/>}
      {responsesLoading && null}
      {statsError ? <CrmDataState state="unavailable" message="Survey scores could not be loaded." onRetry={()=>void retryStats()}/> : isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : !stats ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground text-sm">
            No survey responses yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">All survey responses recorded up to {formatBusinessDateTime(stats.metadata.asOf)}.{stats.submitted > stats.scored ? ` ${plural(stats.submitted - stats.scored, "response has", "responses have")} no valid score and ${stats.submitted - stats.scored === 1 ? "is" : "are"} left out of the scores.` : ""}</p>
          {/* KPI cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Net promoter score", value: stats.npsScore !== null ? `${stats.npsScore > 0 ? "+" : ""}${stats.npsScore}` : "—", sub: `from ${plural(stats.scored, "scored response")}`, color: stats.npsScore === null ? "text-muted-foreground" : stats.npsScore >= 50 ? "text-green-600" : stats.npsScore >= 0 ? "text-amber-600" : "text-red-600" },
              { label: "Average score", value: stats.avgScore !== null ? stats.avgScore.toFixed(1) : "—", sub: "out of 10", color: "text-foreground" },
              { label: "Submitted", value: stats.submitted, sub: `of ${plural(stats.total, "survey")} on record`, color: "text-foreground" },
              { label: "Answered", value: stats.total > 0 ? `${Math.round((stats.submitted / stats.total) * 100)}%` : "—", sub: "of surveys on record", color: "text-foreground" },
            ].map(kpi => (
              <Card key={kpi.label} data-testid={`card-nps-${kpi.label.toLowerCase().replace(/ /g, "-")}`}>
                <CardContent className="pt-4 pb-4">
                  <p className="text-xs text-muted-foreground">{kpi.label}</p>
                  <p className={`text-2xl font-bold mt-1 ${kpi.color}`}>{kpi.value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Promoter / Passive / Detractor breakdown */}
          <Card data-testid="card-nps-breakdown">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Responses</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-2xl font-bold text-green-600">{stats.promoters}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Happy (9 or 10)</p>
                  <p className="text-xs text-muted-foreground font-medium">
                    {stats.scored > 0 ? `${Math.round((stats.promoters / stats.scored) * 100)}%` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-amber-500">{stats.passives}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Neutral (7 or 8)</p>
                  <p className="text-xs text-muted-foreground font-medium">
                    {stats.scored > 0 ? `${Math.round((stats.passives / stats.scored) * 100)}%` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-red-600">{stats.detractors}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Unhappy (0 to 6)</p>
                  <p className="text-xs text-muted-foreground font-medium">
                    {stats.scored > 0 ? `${Math.round((stats.detractors / stats.scored) * 100)}%` : "—"}
                  </p>
                </div>
              </div>
              {stats.scored > 0 && (
                <div className="mt-4 h-3 rounded-full overflow-hidden flex">
                  <div className="bg-green-500 transition-all" style={{ width: `${(stats.promoters / stats.scored) * 100}%` }} />
                  <div className="bg-amber-400 transition-all" style={{ width: `${(stats.passives / stats.scored) * 100}%` }} />
                  <div className="bg-red-500 transition-all" style={{ width: `${(stats.detractors / stats.scored) * 100}%` }} />
                </div>
              )}
            </CardContent>
          </Card>

        </div>
      )}
          {/* Independent record trend remains available when the aggregate fails. */}
          {!responsesError && !responsesLoading && monthlyTrend.length > 0 && (
            <Card data-testid="card-nps-trend">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Net promoter score by month (last 6 months with responses)</CardTitle>
              </CardHeader>
              <CardContent>
                <table className="sr-only"><caption>Net promoter score by month</caption><thead><tr><th>Month</th><th>Score</th><th>Responses</th></tr></thead><tbody>{monthlyTrend.map(m=><tr key={m.month}><td>{m.month}</td><td>{m.nps}</td><td>{m.count}</td></tr>)}</tbody></table>
                <div className="flex items-end gap-2 h-24">
                  {monthlyTrend.map(m => {
                    const pct = (Math.max(-100, Math.min(100, m.nps)) + 100) / 2;
                    return (
                      <div key={m.month} className="flex flex-col items-center gap-1 flex-1">
                        <span className="text-xs font-medium">
                          {m.nps > 0 ? "+" : ""}{m.nps}
                        </span>
                        <div className="w-full flex items-end justify-center">
                          <div
                            className={`w-full rounded-t ${m.nps >= 50 ? "bg-green-500" : m.nps >= 0 ? "bg-amber-400" : "bg-red-500"}`}
                            aria-hidden="true"
                            style={{ height: `${Math.max(4, pct * 0.64)}px`, maxHeight: "64px", minHeight: "4px" }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground">{new Date(`${m.month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short" })}</span>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
    </TabsContent>
  );
}
