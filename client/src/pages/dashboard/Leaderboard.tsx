import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { ReportsHeader } from "@/components/crm/ReportsHeader";
import { AgentReportsNavigation } from "@/components/crm/AgentReportsNavigation";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { PageHeader, ProvenanceNote } from "@/components/crm/CrmPresentation";
import { useAuth } from "@/hooks/use-auth";
import { leaderboardPeriods, leaderboardMetrics } from "@/lib/crm-destination-state";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { MIN_CLOSED_FOR_WIN_RATE, winRateDisplay } from "@shared/win-rate";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Crown,
  Medal,
  Award,
  Settings,
  Target,
  Users,
} from "lucide-react";

type TimePeriod = "week" | "month" | "quarter" | "all";
type MetricKey = "deals" | "revenue" | "proposals" | "calls" | "responseRate" | "closeRate" | "contacts";
type BooleanSettingKey = "showDeals" | "showRevenue" | "showProposals" | "showCallsMade" | "showResponseRate" | "visibleToAgents";

interface LeaderboardEntry {
  agentId: number;
  name: string;
  initials: string;
  rank: number;
  dealsClosed: number;
  revenueManaged: number | null;
  proposalsSent: number;
  callsMade: number | null;
  responseRate: number | null;
  closeRate: number | null;   // #530
  dealsDecided?: number;
  contactsCreated: number | null; // #910
  prevDealsClosed: number;
  prevRevenueManaged: number | null;
  prevProposalsSent: number;
  prevCallsMade: number | null;
  prevResponseRate: number | null;
  prevCloseRate: number | null; // #530
  prevContactsCreated: number | null; // #910
  isCurrentUser: boolean;
  goalProgress?: number;
}

interface LeaderboardData {
  entries: LeaderboardEntry[];
  period: TimePeriod;
  visibility: "visible" | "disabled_by_configuration";
  read: {
    source:string; asOf:string; timezone:string; currentStart:string; currentEnd:string;
    completeness:"complete_returned_deal_population"|"incomplete_deal_population";
    loadedDealCount:number; totalDealCount:number; consistency:string; attribution:string;
    sources:{callLogs:"loaded"|"failed";creatorEvents:"loaded"|"failed"};
    attributionCompleteness:"ambiguous_legacy_aliases"|"unique_legacy_aliases";
    callAttribution:string;
  };
  settings: {
    showDeals: boolean;
    showRevenue: boolean;
    showProposals: boolean;
    showCallsMade: boolean;
    showResponseRate: boolean;
    visibleToAgents: boolean;
    monthlyDealGoal: number;
    monthlyRevenueGoal: string;
  };
}

const PERIOD_LABELS: Record<TimePeriod, string> = {
  week: "Last 7 days",
  month: "This month",
  quarter: "This quarter",
  all: "All time",
};

function TrendIndicator({ current, prev }: { current: number | null; prev: number | null }) {
  if(current==null||prev==null)return <span className="text-muted-foreground" aria-label="No earlier period to compare">—</span>;
  if (prev === 0 && current === 0) return <Minus className="w-3 h-3 text-muted-foreground" />;
  if (current > prev) return <TrendingUp className="w-3 h-3 text-green-600" />;
  if (current < prev) return <TrendingDown className="w-3 h-3 text-destructive" />;
  return <Minus className="w-3 h-3 text-muted-foreground" />;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <Crown className="w-5 h-5 text-yellow-500" data-testid="icon-rank-1" />;
  if (rank === 2) return <Medal className="w-5 h-5 text-gray-400" data-testid={`icon-rank-${rank}`} />;
  if (rank === 3) return <Award className="w-5 h-5 text-amber-600" data-testid={`icon-rank-${rank}`} />;
  return <span className="text-sm font-bold text-muted-foreground w-5 text-center" data-testid={`text-rank-${rank}`}>{rank}</span>;
}

/** A passed goal reads as passed, with how far past. Below the goal the share still says how close. */
export function goalNote(metric: string, done: number, goal: number) {
  if (done < goal) return `${Math.floor((done / goal) * 100)}% of goal`;
  const over = done - goal;
  return over ? `Goal passed by ${metric === "revenue" ? formatMoney(over) : plural(over, "deal")}` : "Goal reached";
}

function formatRevenue(val: number | null) {
  return formatMoney(val);
}

export default function Leaderboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const periodState=useC4RetainedSelection("/dashboard/leaderboard","period",leaderboardPeriods,"month");
  const metricState=useC4RetainedSelection("/dashboard/leaderboard","metric",leaderboardMetrics,"deals");
  const period=periodState.value,setPeriod=periodState.setValue;
  const setActiveMetric=metricState.setValue;
  const [editingSettings, setEditingSettings] = useState(false);
  const [localSettings, setLocalSettings] = useState<LeaderboardData["settings"] | null>(null);

  const role = (user?.role as string) || "merchant";
  const isAdmin = role === "admin" || role === "manager";

  const { data, isLoading, isError, refetch } = useQuery<LeaderboardData>({
    queryKey: ["/api/leaderboard", period],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/leaderboard?period=${period}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Failed to load leaderboard");
      const data=await res.json();
      if(!Array.isArray(data?.entries)||!data.read?.asOf||!data.read?.timezone||
        !["complete_returned_deal_population","incomplete_deal_population"].includes(data.read?.completeness)||
        !["loaded","failed"].includes(data.read?.sources?.callLogs)||!["loaded","failed"].includes(data.read?.sources?.creatorEvents)||
        !["ambiguous_legacy_aliases","unique_legacy_aliases"].includes(data.read?.attributionCompleteness))
        throw new Error("Leaderboard population response incomplete");
      return data;
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async (settings: Partial<LeaderboardData["settings"]>) =>
      apiRequest("PUT", "/api/leaderboard/settings", settings),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leaderboard"] });
      toast({ title: "Leaderboard settings saved" });
      setEditingSettings(false);
    },
    onError: (err: any) => toast({ title: "Settings were not saved", description: plainError(err), variant: "destructive" }),
  });

  const settings = data?.settings;
  // A saved link can ask for a measure that has since been switched off in settings.
  const off = settings && ((metricState.value === "deals" && settings.showDeals === false) || (metricState.value === "revenue" && settings.showRevenue === false)
    || (metricState.value === "proposals" && settings.showProposals === false) || (metricState.value === "calls" && settings.showCallsMade === false)
    || (metricState.value === "responseRate" && !settings.showResponseRate));
  const activeMetric = off ? (settings.showDeals !== false ? "deals" : "closeRate") : metricState.value;
  const complete=data?.read.completeness==="complete_returned_deal_population"&&data.read.attributionCompleteness==="unique_legacy_aliases";
  const entries = complete ? data?.entries || [] : [];

  const metricKey: Record<string, keyof LeaderboardEntry> = {
    deals: "dealsClosed",
    revenue: "revenueManaged",
    proposals: "proposalsSent",
    calls: "callsMade",
    responseRate: "responseRate",
    closeRate: "closeRate", // #530
    contacts: "contactsCreated", // #910
  };

  const prevMetricKey: Record<string, keyof LeaderboardEntry> = {
    deals: "prevDealsClosed",
    revenue: "prevRevenueManaged",
    proposals: "prevProposalsSent",
    calls: "prevCallsMade",
    responseRate: "prevResponseRate",
    closeRate: "prevCloseRate", // #530
    contacts: "prevContactsCreated", // #910
  };

  // The figure a person is ranked on. Too few closed deals for a win rate, or no figure at all, means no rank.
  const rankValue = (e: LeaderboardEntry) => activeMetric === "closeRate" && (e.dealsDecided ?? 0) < MIN_CLOSED_FOR_WIN_RATE
    ? null : e[metricKey[activeMetric]] as number | null;
  const ordered = [...entries].sort((a, b) =>
    ((rankValue(b) ?? -Infinity) - (rankValue(a) ?? -Infinity) || 0) || a.name.localeCompare(b.name));
  // The same figure gets the same place.
  const sortedEntries = ordered.map(e => ({ ...e, rank: 1 + ordered.filter(o => (rankValue(o) ?? -Infinity) > (rankValue(e) ?? -Infinity)).length }));

  const currentUserEntry = sortedEntries.find(e => e.isCurrentUser);
  const monthlyGoal = (key: string) => period !== "month" ? 0 : key === "deals" ? settings?.monthlyDealGoal || 0 : key === "revenue" ? Number(settings?.monthlyRevenueGoal) || 0 : 0;
  const top10 = sortedEntries.slice(0, 10);
  const needsSeparator = currentUserEntry && !top10.includes(currentUserEntry);

  const showMetric = (entry: LeaderboardEntry, metric: string): string => {
    if (metric === "closeRate") return winRateDisplay(entry.dealsClosed, entry.dealsDecided ?? 0).value;
    const value = entry[metricKey[metric]] as number | null;
    if (metric === "revenue") return entry.dealsClosed === 0 ? "—" : formatRevenue(value);
    if (value == null) return "—";
    return metric === "responseRate" ? `${value}%` : value.toLocaleString("en-US");
  };

  type MetricTab = { key: string; label: string };
  const tabs = [
    settings?.showDeals !== false && { key: "deals", label: "Deals" },
    settings?.showRevenue !== false && { key: "revenue", label: "Volume won" },
    settings?.showProposals !== false && { key: "proposals", label: "Proposals" },
    settings?.showCallsMade !== false && { key: "calls", label: "Calls" },
    settings?.showResponseRate && { key: "responseRate", label: "Proposals per deal" },
    { key: "closeRate", label: "Win rate" }, // #530
    { key: "contacts", label: "Contacts added" }, // #910
  ].filter(Boolean) as MetricTab[];

  function openSettings() {
    if (settings) setLocalSettings({ ...settings });
    setEditingSettings(true);
  }

  return (
    <CrmPage className="space-y-6" data-testid="leaderboard-page">
      {role==="agent"?<AgentReportsNavigation />:<ReportsHeader current="leaderboard" />}
      <PageHeader
        title="Team leaderboard"
        headingLevel={role==="agent"?1:2}
        subtitle={data ? period === "all" ? "All dates" : `${formatBusinessDate(data.read.currentStart)} to ${formatBusinessDate(data.read.currentEnd)}` : undefined}
        testId="text-leaderboard-title"
        actions={
          <>
            <Select value={period} onValueChange={(v) => setPeriod(v as TimePeriod)}>
              <SelectTrigger className="min-h-11 w-40" aria-label="Period" data-testid="select-time-period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(PERIOD_LABELS) as [TimePeriod, string][]).map(([val, label]) => (
                  <SelectItem key={val} value={val}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isAdmin && (
              <Button variant="outline" size="icon" disabled={isError||isLoading||!settings} aria-label="Leaderboard settings" onClick={openSettings} data-testid="button-leaderboard-settings">
                <Settings className="w-4 h-4" />
              </Button>
            )}
          </>
        }
      />

      {editingSettings && localSettings && (
        <Card data-testid="card-leaderboard-settings">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Settings className="w-4 h-4" />
              Leaderboard settings
            </CardTitle>
            <CardDescription>Choose what appears and set each rep’s monthly goal. Leave a goal blank for none.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  { key: "showDeals" as BooleanSettingKey, label: "Show deals won" },
                  { key: "showRevenue" as BooleanSettingKey, label: "Show volume won" },
                  { key: "showProposals" as BooleanSettingKey, label: "Show proposals sent" },
                  { key: "showCallsMade" as BooleanSettingKey, label: "Show calls made" },
                  { key: "showResponseRate" as BooleanSettingKey, label: "Show proposals per deal" },
                  { key: "visibleToAgents" as BooleanSettingKey, label: "Reps can see the leaderboard" },
                ] as { key: BooleanSettingKey; label: string }[]
              ).map(({ key, label }) => (
                <div key={key} className="flex items-center gap-3">
                  <Switch
                    id={`switch-${key}`}
                    checked={localSettings[key]}
                    onCheckedChange={(val) => setLocalSettings(s => s ? { ...s, [key]: val } : s)}
                    data-testid={`switch-${key}`}
                  />
                  <Label htmlFor={`switch-${key}`} className="text-sm">{label}</Label>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-4 pt-2 border-t">
              <div className="space-y-1.5">
                <Label htmlFor="monthly-deal-goal" className="text-sm">Deals won, per rep each month</Label>
                <Input
                  id="monthly-deal-goal"
                  type="number"
                  min={0}
                  placeholder="No goal"
                  value={localSettings.monthlyDealGoal || ""}
                  onChange={(e) => setLocalSettings(s => s ? { ...s, monthlyDealGoal: Number(e.target.value) } : s)}
                  data-testid="input-monthly-deal-goal"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="monthly-volume-goal" className="text-sm">Monthly volume won, per rep ($)</Label>
                <Input
                  id="monthly-volume-goal"
                  type="number"
                  min={0}
                  placeholder="No goal"
                  value={Number(localSettings.monthlyRevenueGoal) ? localSettings.monthlyRevenueGoal : ""}
                  onChange={(e) => setLocalSettings(s => s ? { ...s, monthlyRevenueGoal: e.target.value || "0" } : s)}
                  data-testid="input-monthly-revenue-goal"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setEditingSettings(false)} data-testid="button-cancel-settings">Cancel</Button>
              <Button onClick={() => localSettings && saveSettingsMutation.mutate(localSettings)} disabled={saveSettingsMutation.isPending} data-testid="button-save-settings">
                {saveSettingsMutation.isPending ? "Saving…" : "Save settings"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {[...periodState.issues,...metricState.issues].map(issue=><p key={issue.key} role="status" className="text-sm text-destructive">{issue.reason}</p>)}
      <Tabs value={activeMetric} onValueChange={(v) => setActiveMetric(v as MetricKey)}>
        <PageTabsRow label="Measure" value={activeMetric} onChange={v => setActiveMetric(v as MetricKey)} testId="tabs-leaderboard-metrics" selectTestId="select-leaderboard-metric"
          tabs={tabs.map(({ key, label }) => ({ value: key, label, testId: `tab-metric-${key}` }))} />

        {tabs.map(({ key }) => (
          <TabsContent key={key} value={key} className="mt-4">
            {isError||(!isLoading&&!complete) ? <CrmDataState state="unavailable" message="The leaderboard could not be loaded in full, so no ranking is shown." onRetry={()=>void refetch()}/>
            : data?.visibility==="disabled_by_configuration" ? <CrmDataState state="unavailable" message="Your manager has turned the leaderboard off for reps."/>
            : entries.length>0&&entries.every(e=>e[metricKey[key]]==null) ? <CrmDataState state="unavailable" message="Nothing has been recorded for this measure in this period, so there is nothing to rank."/>
            : isLoading ? (
              <Card>
                <CardContent className="pt-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-4 py-3 border-b last:border-0">
                      <Skeleton className="w-6 h-6 rounded-full" />
                      <Skeleton className="w-8 h-8 rounded-full" />
                      <Skeleton className="h-4 flex-1" />
                      <Skeleton className="h-4 w-24" />
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : entries.length === 0 ? (
              <Card data-testid="card-empty-leaderboard">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                  <Users className="w-12 h-12 text-muted-foreground mb-3" />
                  <p className="font-medium">No active reps</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Add reps under Settings to see them ranked here.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card data-testid="card-leaderboard-rankings">
                <CardContent className="p-0">
                  <div className="divide-y">
                    {top10.map((entry) => {
                      const metricVal = entry[metricKey[activeMetric]] as number | null;
                      const prevVal = entry[prevMetricKey[activeMetric]] as number | null;
                      const goal = monthlyGoal(key), done = key === "deals" ? entry.dealsClosed : entry.dealsClosed ? entry.revenueManaged : 0;
                      const goalPct = goal && done !== null ? Math.round((done / goal) * 100) : null;
                      return (
                        <div
                          key={entry.agentId}
                          className={`flex items-center gap-3 px-4 py-3 transition-colors ${entry.isCurrentUser ? "bg-primary/5 border-l-2 border-l-primary" : "hover:bg-muted/30"}`}
                          data-testid={`row-agent-${entry.agentId}`}
                        >
                          <div className="w-6 flex justify-center shrink-0">
                            {!rankValue(entry) ? <span className="text-muted-foreground" aria-label="Not ranked">—</span> : <RankBadge rank={entry.rank} />}
                          </div>
                          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                            {entry.initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm truncate" data-testid={`text-agent-name-${entry.agentId}`}>
                                {entry.name}
                              </span>
                              {entry.isCurrentUser && (
                                <Badge variant="secondary" className="text-xs shrink-0" data-testid="badge-you">You</Badge>
                              )}
                            </div>
                            {goalPct !== null && (
                              <div className="mt-1 flex items-center gap-2">
                                <Progress value={Math.min(100, goalPct)} className="h-1.5 max-w-48 flex-1" aria-label={`${entry.name}: ${goalNote(key, done ?? 0, goal)}`} />
                                <span className="text-xs text-muted-foreground shrink-0">{goalNote(key, done ?? 0, goal)}</span>
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="flex items-center gap-1 justify-end">
                              <span className="font-semibold text-sm" data-testid={`text-metric-${entry.agentId}`}>
                                {showMetric(entry, key)}
                              </span>
                              <TrendIndicator current={metricVal} prev={prevVal} />
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {key === "deals" ? "deals won" : key === "revenue" ? "monthly volume won" : key === "proposals" ? "proposals sent" : key === "responseRate" ? "proposals per deal" : key === "closeRate" ? "won" : key === "contacts" ? "contacts added" : "calls"}
                            </span>
                            {/* #1001 — Avg deal size when sorting by deals or revenue */}
                            {(key === "deals" || key === "revenue") && entry.dealsClosed > 0 && entry.revenueManaged!=null && (
                              <span className="text-xs text-muted-foreground block" data-testid={`text-avg-deal-${entry.agentId}`}>
                                avg {formatRevenue(Math.round(entry.revenueManaged / entry.dealsClosed))}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {needsSeparator && currentUserEntry && (
                      <>
                        <div className="px-4 py-2 text-xs text-muted-foreground text-center bg-muted/30">
                          · · ·
                        </div>
                        <div
                          className="flex items-center gap-3 px-4 py-3 bg-primary/5 border-l-2 border-l-primary"
                          data-testid={`row-agent-${currentUserEntry.agentId}-pinned`}
                        >
                          <div className="w-6 flex justify-center shrink-0">
                            {!rankValue(currentUserEntry) ? <span className="text-muted-foreground" aria-label="Not ranked">—</span> : <RankBadge rank={currentUserEntry.rank} />}
                          </div>
                          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                            {currentUserEntry.initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm truncate">{currentUserEntry.name}</span>
                              <Badge variant="secondary" className="text-xs shrink-0">You</Badge>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="flex items-center gap-1 justify-end">
                              <span className="font-semibold text-sm">
                                {showMetric(currentUserEntry, key)}
                              </span>
                              <TrendIndicator
                                current={currentUserEntry[metricKey[activeMetric]] as number}
                                prev={currentUserEntry[prevMetricKey[activeMetric]] as number}
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {!!monthlyGoal(key) && !isLoading && complete && entries.length > 0 && (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" data-testid="card-goal-summary">
                <Target className="w-4 h-4" aria-hidden="true" />
                Goal for {key === "deals" ? plural(monthlyGoal(key), "deal") : `${formatMoney(monthlyGoal(key))} monthly volume`} won per rep this month.
              </p>
            )}
          </TabsContent>
        ))}
      </Tabs>
      <ProvenanceNote testId="leaderboard-provenance"
        summary={<>{data ? <>As of {formatBusinessDateTime(data.read.asOf)} · {data.read.loadedDealCount.toLocaleString("en-US")} of {data.read.totalDealCount.toLocaleString("en-US")} deals loaded. Volume is the merchant’s estimated monthly processing, not money received by Liberty.</> : "Loading…"}</>}>
        <p>Deals count for the rep who owns them now. Win rate is won deals divided by won plus lost; it needs at least {MIN_CLOSED_FOR_WIN_RATE} closed deals before a percentage is shown.</p>
        <p>Contacts added count for the person who created them. Proposals per deal compares proposals sent with deals created in the period.</p>
        <p>Calls are not shown per person because stored calls do not record who made them.</p>
      </ProvenanceNote>
    </CrmPage>
  );
}
