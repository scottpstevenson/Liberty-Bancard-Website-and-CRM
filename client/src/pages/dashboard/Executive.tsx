import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { ReportsHeader } from "@/components/crm/ReportsHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBusinessDateTime, formatMoney, formatRate, plural } from "@shared/crm-format";
import { RefreshCw, Target } from "lucide-react";

type GoalStatus = "green" | "yellow" | "red" | "none";
interface RepBreakdown { agentId: number; name: string; dealsClosed: number; revenue: number; prevDealsClosed: number; goalStatus: GoalStatus }
interface CoachingCard { agentId: number; name: string; coaching: string }
interface GoalVsActual { key: string; label: string; goal: number; actual: number; pct: number; status: GoalStatus }
interface Snapshot {
  weekStart: string; weekEnd: string;
  closedWonRevenue: number; prevClosedWonRevenue: number; grossProfit: number; netProfit: number; prevGrossMarginPct: number;
  pipelineValue: number; pipelineByStageSummary: Array<{ stage: string; count: number; value: number }>;
  newDealsClosed: number; prevDealsClosed: number; proposalsSent: number; statementsReceived: number; meetingsBooked: number;
  perRepBreakdown: RepBreakdown[]; goalsVsActuals: GoalVsActual[];
  basis: { wonDeals: number; wonVolumeMissing: number; wonGrossMissing: number; wonNetMissing: number; prevWonDeals: number; prevWonVolumeMissing: number; prevWonGrossMissing: number; openDeals: number; openValueMissing: number; activityDays: number };
  gptBriefing?: string | null; claudeCoaching?: CoachingCard[] | null; generatedAt?: string | null; briefingWeekStart?: string;
}
interface ExecutiveGoal { id: number; key: string; value: string; periodType: string }

const day = (value: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
const week = (start: string, end?: string) => end ? `${day(start)} to ${day(end, { month: "short", day: "numeric", year: "numeric" })}` : day(start, { month: "short", day: "numeric", year: "numeric" });
const GOAL_LABEL: Record<GoalStatus, string> = { green: "On track", yellow: "Behind", red: "Well behind", none: "No goal" };

const GOAL_FIELDS = [
  { key: "weekly_revenue", label: "Monthly volume won, per week ($)", placeholder: "50000" },
  { key: "weekly_deals", label: "Deals won per week", placeholder: "10" },
  { key: "weekly_proposals", label: "Proposals sent per week", placeholder: "25" },
  { key: "weekly_statements", label: "Statements received per week", placeholder: "30" },
  { key: "gross_margin_pct", label: "Gross margin (% of monthly volume)", placeholder: "0.75", step: "0.01" },
  { key: "rep_deals_closed", label: "Deals won per rep, per week", placeholder: "3" },
];

function GoalModal({ onClose, currentGoals }: { onClose: () => void; currentGoals: ExecutiveGoal[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(GOAL_FIELDS.map(f => [f.key, Number(currentGoals.find(g => g.key === f.key)?.value) ? String(Number(currentGoals.find(g => g.key === f.key)!.value)) : ""])));
  const mutation = useMutation({
    mutationFn: async () => {
      const wrong = GOAL_FIELDS.find(f => { const text = values[f.key]?.trim(), n = Number(text); return !!text && !(Number.isFinite(n) && n >= 0 && ("step" in f || Number.isInteger(n))); });
      if (wrong) throw new Error(`${wrong.label}: enter ${"step" in wrong ? "a number" : "a whole number"} of 0 or more.`);
      // A goal that was set and is now blank is saved as 0, which every report reads as no goal.
      const goals = GOAL_FIELDS.filter(f => values[f.key]?.trim() || currentGoals.some(g => g.key === f.key && Number(g.value)))
        .map(f => ({ key: f.key, value: Number(values[f.key]) || 0, periodType: "weekly" }));
      await apiRequest("PUT", "/api/executive/goals", goals);
    },
    onSuccess: () => {
      toast({ title: "Goals saved" });
      qc.invalidateQueries({ queryKey: ["/api/executive/goals"] });
      qc.invalidateQueries({ queryKey: ["/api/executive/snapshot"] });
      onClose();
    },
    onError: (e) => toast({ title: "Goals were not saved", description: plainError(e), variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Weekly goals</DialogTitle><DialogDescription>Leave a goal blank to stop tracking it.</DialogDescription></DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {GOAL_FIELDS.map(f => (
            <div key={f.key} className="space-y-1">
              <Label htmlFor={`goal-${f.key}`}>{f.label}</Label>
              <Input id={`goal-${f.key}`} type="number" min={0} step={"step" in f ? f.step : 1} placeholder={f.placeholder} value={values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} />
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
          <Button className="min-h-11" onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save goals"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Executive() {
  return <CrmPage className="space-y-5"><ReportsHeader current="executive" /><ThisWeek /></CrmPage>;
}

function ThisWeek() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const isAdmin = user?.role === "admin";
  const [goalsOpen, setGoalsOpen] = useState(false);

  const snapshot = useQuery<{ asOf: string; snapshot: Snapshot }>({ queryKey: ["/api/executive/snapshot"], staleTime: 60_000 });
  const { data: goals = [] } = useQuery<ExecutiveGoal[]>({ queryKey: ["/api/executive/goals"], staleTime: 60_000 });
  const refresh = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/executive/refresh")).json() as Promise<{ snapshot?: { gptBriefing?: string | null } }>,
    onSuccess: (r) => {
      toast(r.snapshot?.gptBriefing ? { title: "Briefing updated" } : { title: "No briefing was written", description: "The writing assistant did not answer. The figures on this page are up to date.", variant: "destructive" });
      qc.invalidateQueries({ queryKey: ["/api/executive/snapshot"] });
    },
    onError: (e) => toast({ title: "The briefing was not updated", description: plainError(e), variant: "destructive" }),
  });

  if (snapshot.isError) return <div className="space-y-4"><h2 className="text-lg font-semibold">This week</h2><CrmDataState state="unavailable" message="The weekly summary could not be loaded." onRetry={() => void snapshot.refetch()} /></div>;
  if (!snapshot.data) return <div className="space-y-4" role="status" aria-label="Loading weekly summary"><h2 className="text-lg font-semibold">This week</h2><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /></div>;

  const s = snapshot.data.snapshot, b = s.basis;
  const volume = !b.wonDeals ? "—" : b.wonVolumeMissing === b.wonDeals ? "Not recorded" : formatMoney(Math.round(s.closedWonRevenue));
  const previousVolume = !b.prevWonDeals ? "no deals won the week before" : b.prevWonVolumeMissing === b.prevWonDeals ? "not recorded the week before" : `${formatMoney(Math.round(s.prevClosedWonRevenue))} the week before`;
  const marginKnown = b.wonDeals > 0 && !b.wonVolumeMissing && !b.wonGrossMissing && s.closedWonRevenue > 0;
  const activity = (n: number) => b.activityDays ? n.toLocaleString("en-US") : "Not recorded";
  const trackedGoals = s.goalsVsActuals.filter(g => g.goal > 0);
  const otherWins = s.newDealsClosed - s.perRepBreakdown.reduce((sum, r) => sum + r.dealsClosed, 0);
  const coaching = s.claudeCoaching ?? [];
  const writeButton = isAdmin && <Button variant="outline" className="min-h-11" onClick={() => refresh.mutate()} disabled={refresh.isPending} data-testid="button-executive-refresh"><RefreshCw className={`mr-2 h-4 w-4 ${refresh.isPending ? "animate-spin" : ""}`} aria-hidden="true" />{refresh.isPending ? "Writing…" : s.gptBriefing ? "Write a new briefing" : "Write briefing"}</Button>;

  return (
    <div className="space-y-6" data-testid="executive-dashboard">
      <section className="space-y-4 rounded-xl border bg-card p-4" aria-labelledby="executive-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="executive-title" className="text-lg font-semibold">This week <span className="text-sm font-normal text-muted-foreground">{week(s.weekStart, s.weekEnd)}</span></h2>
          {isAdmin && <Button variant="outline" className="min-h-11" onClick={() => setGoalsOpen(true)}><Target className="mr-2 h-4 w-4" aria-hidden="true" />Set goals</Button>}
        </div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-sm text-muted-foreground">Deals won</dt><dd className="text-2xl font-semibold tabular-nums">{s.newDealsClosed}</dd><dd className="text-xs text-muted-foreground">{s.prevDealsClosed} the week before</dd></div>
          <div><dt className="text-sm text-muted-foreground">Monthly volume won</dt><dd className="text-2xl font-semibold tabular-nums" data-testid="text-revenue">{volume}</dd><dd className="text-xs text-muted-foreground">{b.wonVolumeMissing > 0 && b.wonVolumeMissing < b.wonDeals ? `${plural(b.wonVolumeMissing, "deal")} with no volume left out · ` : ""}{previousVolume}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Estimated gross margin</dt><dd className="text-2xl font-semibold tabular-nums">{!b.wonDeals ? "—" : marginKnown ? formatRate(s.grossProfit, s.closedWonRevenue, 2) : "Not recorded"}</dd><dd className="text-xs text-muted-foreground">{!b.wonDeals ? "No deals won this week" : marginKnown ? `Net ${b.wonNetMissing ? "not recorded" : formatRate(s.netProfit, s.closedWonRevenue, 2)} · of monthly volume` : "Needs volume and profit on every won deal"}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Open pipeline, monthly revenue</dt><dd className="text-2xl font-semibold tabular-nums">{!b.openDeals ? "—" : b.openValueMissing === b.openDeals ? "Not recorded" : formatMoney(Math.round(s.pipelineValue))}</dd><dd className="text-xs text-muted-foreground">{plural(b.openDeals, "open deal")}{b.openValueMissing > 0 ? `, ${b.openValueMissing} without an estimate` : ""}</dd></div>
        </dl>
        <dl className="grid grid-cols-3 gap-4 border-t pt-3 text-sm">
          {([["Proposals sent", s.proposalsSent], ["Statements received", s.statementsReceived], ["Meetings booked", s.meetingsBooked]] as const).map(([label, n]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{activity(n)}</dd></div>)}
        </dl>
        <p className="text-xs text-muted-foreground">Volume and margin are the estimates written on each deal, not money received. As of {formatBusinessDateTime(snapshot.data.asOf)}.</p>
      </section>

      {trackedGoals.length > 0 && <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Goals this week</CardTitle></CardHeader>
        <CardContent><ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{trackedGoals.map(g => {
          const show = (n: number) => g.key === "weekly_revenue" ? formatMoney(Math.round(n)) : g.key === "gross_margin_pct" ? `${n}%` : n.toLocaleString("en-US");
          const unknown = g.key === "gross_margin_pct" ? !marginKnown : g.key === "weekly_revenue" ? b.wonDeals > 0 && b.wonVolumeMissing === b.wonDeals : ["weekly_proposals", "weekly_statements"].includes(g.key) && !b.activityDays;
          return <li key={g.key} className="space-y-1 text-sm"><p className="flex justify-between gap-2"><span>{g.label}</span><span className="tabular-nums">{unknown ? `Not recorded, goal ${show(g.goal)}` : `${show(g.actual)} of ${show(g.goal)}`}</span></p>{!unknown && <><Progress value={Math.min(g.pct, 100)} className="h-2" aria-label={`${g.label}: ${g.pct}% of goal`} /><p className="text-xs text-muted-foreground">{g.pct}% · {GOAL_LABEL[g.status]}</p></>}</li>;
        })}</ul></CardContent>
      </Card>}

      {s.perRepBreakdown.length > 0 && <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Deals won by rep</CardTitle></CardHeader>
        <CardContent><ul className="divide-y">{s.perRepBreakdown.map(r => (
          <li key={r.agentId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
            <span className="min-w-0 flex-1 basis-40 font-medium">{r.name}</span>
            <span className="tabular-nums">{plural(r.dealsClosed, "deal")} <span className="text-muted-foreground">({r.prevDealsClosed} the week before)</span></span>
            <span className="tabular-nums">{r.dealsClosed ? r.revenue ? formatMoney(Math.round(r.revenue)) : "Volume not recorded" : "—"}</span>
            {r.goalStatus !== "none" && <Badge variant={r.goalStatus === "red" ? "destructive" : "secondary"}>{GOAL_LABEL[r.goalStatus]}</Badge>}
          </li>))}
          {otherWins > 0 && <li className="flex justify-between gap-4 py-3 text-sm"><span className="font-medium">Not assigned to a sales rep</span><span className="tabular-nums">{plural(otherWins, "deal")}</span></li>}</ul></CardContent>
      </Card>}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3"><CardTitle className="text-base">Written briefing</CardTitle>{writeButton}</CardHeader>
        <CardContent className="space-y-3 text-sm">
          {s.gptBriefing ? <>
            <p className="text-xs text-muted-foreground">Written by AI on {formatBusinessDateTime(s.generatedAt)}{s.briefingWeekStart && s.briefingWeekStart !== s.weekStart ? `, for the week of ${week(s.briefingWeekStart)}` : ""}. Check it against the figures above.</p>
            <div className="max-w-prose whitespace-pre-wrap leading-relaxed">{s.gptBriefing}</div>
          </> : <p className="text-muted-foreground">No briefing has been written yet.{isAdmin ? "" : " An admin can write one."}</p>}
        </CardContent>
      </Card>

      {coaching.length > 0 && <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Coaching notes by rep</CardTitle></CardHeader>
        <CardContent><ul className="divide-y">{coaching.map(c => <li key={c.agentId || c.name} className="py-2 text-sm"><details><summary className="min-h-11 cursor-pointer py-2 font-medium">{c.name}</summary><p className="max-w-prose pb-2 leading-relaxed text-muted-foreground">{c.coaching}</p></details></li>)}</ul></CardContent>
      </Card>}

      {goalsOpen && <GoalModal onClose={() => setGoalsOpen(false)} currentGoals={goals} />}
    </div>
  );
}
