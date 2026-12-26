import { recordedEmail } from "@/lib/record-text";
import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import QRCode from "qrcode";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { BUSINESS_TIMEZONE, BUSINESS_TIMEZONE_QUERY, formatBusinessDateTime } from "@shared/business-time";
import { buildTaskCohortHref, taskSelectionHref } from "@/lib/crm-destination-state";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import {
  Phone, Mail, User, Clock, TrendingUp, Target, CheckCircle2, AlertTriangle,
  Loader2, CalendarDays, PhoneCall, Link2, Copy, ChevronRight, Star,
  BookOpen, LayoutDashboard, Users, ClipboardList, Calendar, FileText,
  ChevronDown, ExternalLink, XCircle, Activity, MessageSquare, Voicemail, Video,
  Trophy, TrendingDown, Minus, Crown, Medal, Award, Smartphone, QrCode, Calculator,
} from "lucide-react";
import { mayDiscard } from "@/lib/discard-changes";
import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { taskDueText, taskPriorityLabel } from "@/lib/task-presentation";
import { formatMoney, formatPhone, plural } from "@shared/crm-format";
import { winRateDisplay } from "@shared/win-rate";
import { SALES_STAGES } from "@shared/schema";
import { trackPhoneCallClick } from "@/lib/analytics";
import { CrmPage, CrmPageHeader, ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { TodayWorkQueue } from "@/components/dashboard/TodayWorkQueue";
import { stopped } from "@/components/crm/ReachLinks";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";

interface Appointment {
  id: string;
  title: string;
  contactName: string;
  contactId: string | null;
  startTime: string | number | null;
  endTime: string | number | null;
  status: string;
  calendarType: string;
  ghlLink: string | null;
  noShow: boolean;
  locationName: string | null;
}

interface AppointmentResponse {
  appointments: Appointment[];
  configured: boolean;
  status?: string;
  source?: string;
  completeness?: string;
  exact?: boolean;
  queueLimit?: number;
  scope?: string;
  asOf?: string;
  sourceStatus?: Array<{ source: string; status: string; fetched?: number; truncated?: boolean }>;
}

function UpcomingMeetingsWidget() {
  const { data, isLoading, isError, refetch } = useQuery<AppointmentResponse>({
    queryKey: ["/api/appointments"],
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", "/api/appointments", undefined, undefined, signal);
      return response.json();
    },
    refetchInterval: 5 * 60 * 1000,
  });

  const appointments = data?.appointments ?? [];
  const partial = Boolean(data && (
    (typeof data.exact !== "boolean" && !data.completeness) ||
    data.exact === false ||
    Boolean(data.completeness && !["complete", "all_sources_exhausted"].includes(data.completeness)) ||
    Boolean(data.status && ["failed", "error", "unavailable", "partial"].includes(data.status.toLowerCase())) ||
    data.sourceStatus?.some(source => source.status === "failed" || source.truncated)
  ));

  function formatApptTime(ts: string | number | null): string {
    if (ts === null || ts === undefined || ts === "") return "—";
    const ms = typeof ts === "number" ? ts : Date.parse(ts);
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "Time not recorded";
    return d.toLocaleString("en-US", { timeZone: BUSINESS_TIMEZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  }

  return (
    <Card data-testid="card-upcoming-meetings">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Calendar className="w-4 h-4 text-primary" />
          Upcoming meetings
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2" role="status">
            <span className="sr-only">Loading your meetings</span>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : isError ? (
          <div className="py-4 text-center text-xs text-destructive" role="alert">
            Your meetings could not be loaded.
            <Button size="sm" variant="outline" className="mt-2 block mx-auto" onClick={() => void refetch()}>Try again</Button>
          </div>
        ) : !data?.configured ? (
          <p className="text-sm text-muted-foreground">
            The calendar is not connected, so meetings do not show here. An administrator can connect it.
          </p>
        ) : appointments.length === 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            {partial ? "No meetings found, but some calendars did not load." : "No meetings coming up."}
          </p>
        ) : (
          <div className="space-y-2">
            {appointments.slice(0, 5).map((appt) => (
              <div
                key={appt.id}
                className={`flex items-start gap-3 p-2.5 rounded-lg border ${appt.noShow ? "bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800" : "bg-muted/40 border-transparent"}`}
                data-testid={`appt-row-${appt.id}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-medium truncate">{appt.contactName}</span>
                    {appt.noShow && (
                      <Badge variant="destructive" className="text-xs">No-show</Badge>
                    )}
                    {appt.status && appt.status !== "booked" && !appt.noShow && (
                      <Badge variant="secondary" className="text-xs">{plainLabel(appt.status)}</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">{formatApptTime(appt.startTime)}</span>
                  </div>
                  {appt.locationName && (
                    <p className="text-xs text-muted-foreground mt-0.5">{appt.locationName}</p>
                  )}
                </div>
                {appt.ghlLink && (
                  <a
                    href={appt.ghlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-primary underline underline-offset-4 lg:min-h-0"
                    data-testid={`appt-join-${appt.id}`}
                  >
                    Join <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
        {data?.configured && (data.asOf || partial) && <p className="pt-2 text-xs text-muted-foreground" data-testid="text-appointments-source">
          {[data.asOf ? `Last checked ${formatBusinessDateTime(data.asOf)}` : "", partial ? "This list may be incomplete" : ""].filter(Boolean).join(". ")}
        </p>}
      </CardContent>
    </Card>
  );
}

interface LeaderboardEntry {
  agentId: number;
  name: string;
  initials: string;
  rank: number;
  dealsClosed: number;
  revenueManaged: number | null;
  dealsDecided?: number;
  proposalsSent: number;
  callsMade: number;
  responseRate: number;
  prevDealsClosed: number;
  prevRevenueManaged: number;
  prevProposalsSent: number;
  prevCallsMade: number;
  prevResponseRate: number;
  isCurrentUser: boolean;
}

interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  period: string;
  settings: {
    showDeals: boolean;
    showRevenue: boolean;
    visibleToAgents: boolean;
    monthlyDealGoal: number;
    monthlyRevenueGoal: string;
  };
}

function formatRevenueShort(val: number | null): string {
  if (val === null) return "Not recorded";
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${Math.round(val)}`;
}

function YourRankCard() {
  const { data, isLoading, isError, refetch } = useQuery<LeaderboardResponse>({
    queryKey: ["/api/leaderboard", "month"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/leaderboard?period=month", { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to load leaderboard");
      return res.json();
    },
    refetchInterval: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <Card data-testid="card-your-rank">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Trophy className="w-4 h-4 text-yellow-500" />
            Your rank
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3" role="status">
          <span className="sr-only">Loading your rank</span>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card data-testid="card-your-rank">
        <CardHeader className="pb-3"><CardTitle className="text-base">Your rank</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm" role="alert">
          <p>Your rank could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }

  const entries = data?.entries ?? [];
  const settings = data?.settings;

  const sortedByDeals = [...entries].sort((a, b) => b.dealsClosed - a.dealsClosed);
  const me = sortedByDeals.find((e) => e.isCurrentUser);
  const myRank = me ? sortedByDeals.indexOf(me) + 1 : null;
  const totalAgents = sortedByDeals.length;

  // Compute previous-month rank for movement indicator
  const sortedByPrevDeals = [...entries].sort((a, b) => b.prevDealsClosed - a.prevDealsClosed);
  const prevRank = me ? sortedByPrevDeals.findIndex((e) => e.agentId === me.agentId) + 1 : 0;

  if (!me || totalAgents === 0) {
    return (
      <Card data-testid="card-your-rank">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Trophy className="w-4 h-4 text-yellow-500" />
            Your rank
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground" data-testid="text-no-rank">
            {settings && !settings.visibleToAgents
              ? "An administrator has hidden the leaderboard."
              : "You are not on the leaderboard yet. Ask your manager to add you."}
          </p>
        </CardContent>
      </Card>
    );
  }

  const dealGoal = settings?.monthlyDealGoal ?? 0;
  const revenueGoal = settings ? parseFloat(settings.monthlyRevenueGoal) || 0 : 0;
  const dealPct = dealGoal > 0 ? Math.min(100, Math.round((me.dealsClosed / dealGoal) * 100)) : null;
  const revenuePct = revenueGoal > 0 ? Math.min(100, Math.round(((me.revenueManaged ?? 0) / revenueGoal) * 100)) : null;

  const rankDelta = prevRank > 0 ? prevRank - myRank! : 0; // positive = moved up
  const RankIcon = myRank === 1 ? Crown : myRank === 2 ? Medal : myRank === 3 ? Award : Trophy;
  const rankColor = myRank === 1 ? "text-yellow-500" : myRank === 2 ? "text-gray-400" : myRank === 3 ? "text-amber-600" : "text-primary";

  return (
    <Card data-testid="card-your-rank">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-yellow-500" />
            Your rank
          </div>
          <Button variant="ghost" size="sm" asChild data-testid="link-leaderboard">
            <Link href="/dashboard/leaderboard">
              View <ChevronRight className="w-3 h-3 ml-0.5" />
            </Link>
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <div className={`w-12 h-12 rounded-full bg-muted flex items-center justify-center ${rankColor}`}>
            <RankIcon className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-bold" data-testid="text-your-rank">#{myRank}</span>
              <span className="text-xs text-muted-foreground">of {totalAgents}</span>
            </div>
            <div className="flex items-center gap-1 text-xs mt-0.5" data-testid="text-rank-trend">
              {prevRank === 0 ? (
                <span className="text-muted-foreground flex items-center gap-1">
                  <Minus className="w-3 h-3" /> No data last month
                </span>
              ) : rankDelta > 0 ? (
                <span className="text-green-600 dark:text-green-500 flex items-center gap-1 font-medium">
                  <TrendingUp className="w-3 h-3" /> Up {rankDelta} from last month
                </span>
              ) : rankDelta < 0 ? (
                <span className="text-destructive flex items-center gap-1 font-medium">
                  <TrendingDown className="w-3 h-3" /> Down {Math.abs(rankDelta)} from last month
                </span>
              ) : (
                <span className="text-muted-foreground flex items-center gap-1">
                  <Minus className="w-3 h-3" /> Same as last month
                </span>
              )}
            </div>
          </div>
        </div>

        {dealPct !== null && (
          <div className="space-y-1.5" data-testid="rank-deals-progress">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium flex items-center gap-1.5">
                <Target className="w-3 h-3 text-primary" />
                Deals won
              </span>
              <span className="text-muted-foreground" data-testid="text-rank-deals-value">
                {me.dealsClosed} / {dealGoal}
              </span>
            </div>
            <Progress label="Deals won against goal" value={dealPct} className="h-1.5" />
          </div>
        )}

        {revenuePct !== null && (
          <div className="space-y-1.5" data-testid="rank-revenue-progress">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium flex items-center gap-1.5">
                <TrendingUp className="w-3 h-3 text-green-600" />
                Volume won
              </span>
              <span className="text-muted-foreground" data-testid="text-rank-revenue-value">
                {formatRevenueShort(me.revenueManaged)} / {formatRevenueShort(revenueGoal)}
              </span>
            </div>
            <Progress label="Revenue against goal" value={revenuePct} className="h-1.5" />
          </div>
        )}

        {(me.dealsDecided ?? 0) > 0 && (
          <div className="flex items-center justify-between border-t pt-2 text-xs" data-testid="rank-close-rate">
            <span className="font-medium text-muted-foreground">Win rate</span>
            <span className="font-semibold" data-testid="text-rank-close-rate">{winRateDisplay(me.dealsClosed, me.dealsDecided ?? 0).value}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface MyDayData {
  agent: {
    id: number;
    firstName: string;
    lastName: string;
    commissionSplitPercent: number;
  } | null;
  contacts: Array<{
    id: number;
    firstName: string;
    lastName: string;
    companyName: string | null;
    phone: string;
    email: string;
    lastContactedAt: string | null;
    leadScore: number;
    status: string | null;
    dealStage: string | null;
    dealId: number | null;
    // Every column that can stop a call or an email comes with the row.
    doNotContact?: boolean | null; optOutStatus?: string | null; optOutChannel?: string | null; optedOutEmail?: boolean | null; emailStatus?: string | null;
  }>;
  dealsByStage: Record<string, Array<{
    id: number;
    name: string | null;
    contactId: number | null;
    stage: string;
    pipeline?: string | null;
    estimatedGrossProfitMonthly: string | null;
    estMonthlyRevenue: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
    nextFollowUp: string | null; // #518
  }>>;
  openDeals: any[];
  quota: {
    period: string;
    targetDeals: number;
    actualDeals: number;
    targetRevenue: string;
    actualRevenue: string;
  } | null;
  closedWonThisMonth: number;
  tasksToday: Array<{
    id: number;
    title: string;
    description: string | null;
    dueDate: string | null;
    status: string | null;
    priority: string | null;
  }>;
  taskQueue?: {limit:number;returned:number;total:number;othersTotal?:number;timezone?:string;asOf?:string;availability:string};
  recentActivity: Array<{
    id: number;
    contactId: number | null;
    outcome: string | null;
    summary: string | null;
    createdAt: string | null;
    contactFirstName: string | null;
    contactLastName: string | null;
    contactCompanyName: string | null;
  }>;
  // #979 / #1107 — added by server
  closedDealsHistory: Array<{ id: number; stage: string; updatedAt: string | null; closedAt: string | null }>;
  totalAssignedContacts: number;
  contactedCount: number;
}

type DayDeal = MyDayData["dealsByStage"][string][number];

const STAGE_COLORS: Record<string, string> = {
  "New Lead": "bg-blue-500",
  "Statement Received": "bg-indigo-500",
  "Review In Progress": "bg-violet-500",
  "Call Booked": "bg-cyan-500",
  "Proposal Sent": "bg-amber-500",
  "Negotiation / Follow-Up": "bg-orange-500",
  "Verbal Commit": "bg-purple-500",
  "Nurture / Not Now": "bg-slate-500",
  "Closed Won": "bg-green-600",
  "Closed Lost": "bg-red-500",
};

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "Never";
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

type Toast = ReturnType<typeof useToast>["toast"];
async function copyLink(url: string, toast: Toast, description: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast({ title: "Link copied", description });
  } catch {
    toast({ title: "The link was not copied", description: "Select the link and copy it yourself.", variant: "destructive" });
  }
}

function LogActivityDialog({
  contactId,
  contactName,
  open,
  onClose,
}: {
  contactId: number;
  contactName: string;
  open: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [type, setType] = useState("call");
  const [notes, setNotes] = useState("");

  const logMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/my-day/log-activity", { contactId, type, notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/my-day"] });
      toast({ title: "Activity logged" });
      onClose();
      setNotes("");
    },
    onError: (err: Error) => toast({ title: "The activity was not logged", description: humanErrorMessage(err, "Your note is still here. Try again."), variant: "destructive" }),
  });
  const requestClose = () => { if (!logMutation.isPending && mayDiscard(!!notes.trim())) onClose(); };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
      <DialogContent data-testid="dialog-log-activity">
        <DialogHeader>
          <DialogTitle>Log activity with {contactName}</DialogTitle>
          <DialogDescription>Adds to their history and updates when you last spoke. Nothing is sent to them.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!logMutation.isPending) logMutation.mutate(); }}>
          <div className="space-y-2">
            <Label htmlFor="log-activity-type">What did you do?</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger id="log-activity-type" data-testid="select-activity-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="call">Phone call</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="sms">Text message</SelectItem>
                <SelectItem value="meeting">Meeting</SelectItem>
                <SelectItem value="voicemail">Voicemail</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="log-activity-notes">Notes (optional)</Label>
            <Input
              id="log-activity-notes"
              value={notes}
              maxLength={1000}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What happened?"
              data-testid="input-activity-notes"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={logMutation.isPending} onClick={requestClose} data-testid="button-cancel-log">Cancel</Button>
            <Button type="submit" disabled={logMutation.isPending} data-testid="button-submit-log">
              {logMutation.isPending ? "Saving…" : "Log activity"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Moves a deal the same way the Pipeline does: only to a stage the server allows. Winning or losing asks for a reason, so that happens on the deal. */
function MoveStageDialog({ deal, title, onClose }: { deal: { id: number; stage: string }; title: string; onClose: () => void }) {
  const { toast } = useToast();
  const [stage, setStage] = useState("");
  const options = useQuery<{ stages: string[] }>({
    queryKey: ["/api/deals", deal.id, "transition-options"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/deals/${deal.id}/transition-options`, undefined, undefined, signal)).json(),
    staleTime: 0,
  });
  const stages = SALES_STAGES.filter((item) => options.data?.stages.includes(item) && item !== "Closed Won" && item !== "Closed Lost");

  const moveMutation = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/deals/${deal.id}`, { stage, expectedStage: deal.stage }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/my-day"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: `Deal moved to ${stage}` });
      onClose();
    },
    onError: (err: Error) => toast({ title: "The deal was not moved", description: humanErrorMessage(err, "Reload the page, then try again."), variant: "destructive" }),
  });

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !moveMutation.isPending) onClose(); }}>
      <DialogContent data-testid="dialog-move-stage">
        <DialogHeader>
          <DialogTitle>Move {title}</DialogTitle>
          <DialogDescription>Now in {deal.stage}. To mark it won or lost, <Link className="underline underline-offset-4" href={`/dashboard/pipeline?id=${deal.id}`}>open the deal</Link>.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="move-stage">Move to</Label>
          <Select value={stage} onValueChange={setStage} disabled={!stages.length}>
            <SelectTrigger id="move-stage" data-testid="select-new-stage">
              <SelectValue placeholder={options.isLoading ? "Loading stages" : "Choose a stage"} />
            </SelectTrigger>
            <SelectContent>
              {stages.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          {options.isError && <p role="alert" className="text-sm">The stages could not be loaded. <Button type="button" size="sm" variant="outline" onClick={() => void options.refetch()}>Try again</Button></p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={moveMutation.isPending} onClick={onClose} data-testid="button-cancel-stage">Cancel</Button>
          <Button onClick={() => moveMutation.mutate()} disabled={moveMutation.isPending || !stage} data-testid="button-confirm-stage">
            {moveMutation.isPending ? "Moving…" : "Move deal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OnePagerDialog({ open, onClose, agentName }: { open: boolean; onClose: () => void; agentName: string }) {
  const { toast } = useToast();
  const [selectedVertical, setSelectedVertical] = useState("restaurant");
  const [prospectName, setProspectName] = useState("");

  const VERTICALS = [
    { value: "restaurant", label: "Restaurant" },
    { value: "retail", label: "Retail" },
    { value: "healthcare", label: "Healthcare" },
    { value: "home-services", label: "Home services" },
    { value: "ecommerce", label: "Online store" },
    { value: "cash-discount", label: "Cash discount" },
    { value: "compare-rates", label: "Compare rates" },
  ];

  const slug = selectedVertical;
  const utmParams = new URLSearchParams({
    utm_source: "rep",
    utm_medium: "direct",
    utm_campaign: "agent-share",
    utm_content: agentName.toLowerCase().replace(/\s+/g, "_"),
    ...(prospectName ? { utm_term: prospectName.toLowerCase().replace(/\s+/g, "_") } : {}),
  });

  const baseUrl = window.location.origin;
  const generatedUrl = `${baseUrl}/sales/${slug}?${utmParams.toString()}`;

  const handleCopy = () => void copyLink(generatedUrl, toast, "Paste it into your message.");

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg" data-testid="dialog-one-pager">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="w-4 h-4" />
            Share a one-pager
          </DialogTitle>
          <DialogDescription>A web page about Liberty for one type of business. The link shows us it came from you.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="one-pager-industry">Industry</Label>
            <Select value={selectedVertical} onValueChange={setSelectedVertical}>
              <SelectTrigger id="one-pager-industry" data-testid="select-vertical">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VERTICALS.map((v) => (
                  <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="one-pager-prospect">Business name (optional)</Label>
            <Input
              id="one-pager-prospect"
              value={prospectName}
              onChange={(e) => setProspectName(e.target.value)}
              placeholder="For example, Joe's Pizza"
              data-testid="input-prospect-name"
            />
          </div>
          <div className="rounded-md border bg-muted/50 p-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Your link</p>
            <p className="text-xs break-all" data-testid="text-generated-url">{generatedUrl}</p>
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={handleCopy} data-testid="button-copy-link">
              <Copy className="w-4 h-4 mr-2" />
              Copy link
            </Button>
            <Button
              variant="outline"
              onClick={() => window.open(generatedUrl, "_blank")}
              data-testid="button-preview-link"
            >
              Preview
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MobileAppCard() {
  const { toast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [showInstructions, setShowInstructions] = useState(false);
  const mobileUrl = typeof window !== "undefined" ? `${window.location.origin}/mobile` : "/mobile";

  useEffect(() => {
    QRCode.toDataURL(mobileUrl, { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [mobileUrl]);

  const handleCopy = () => void copyLink(mobileUrl, toast, "Open it on your phone.");

  return (
    <Card data-testid="card-mobile-app">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-primary" />
          Use the CRM on your phone
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Scan this with your phone's camera to open the phone version.
        </p>
        <div className="flex items-start gap-3">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Mobile app QR code"
              className="w-24 h-24 rounded-md border bg-white p-1 shrink-0"
              data-testid="img-mobile-qr"
            />
          ) : (
            <div className="w-24 h-24 rounded-md border bg-muted flex items-center justify-center shrink-0">
              <QrCode className="w-8 h-8 text-muted-foreground" />
            </div>
          )}
          <div className="flex-1 min-w-0 space-y-1.5">
            <Button size="sm" variant="outline" className="min-h-11 w-full text-xs lg:min-h-9" asChild data-testid="link-open-mobile">
              <a href="/mobile" target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-3 h-3 mr-1.5" />
                Open phone version
              </a>
            </Button>
            <Button size="sm" variant="outline" className="w-full h-8 text-xs" onClick={handleCopy} data-testid="button-copy-mobile-url">
              <Copy className="w-3 h-3 mr-1.5" />
              Copy link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="w-full h-7 text-xs text-muted-foreground"
              onClick={() => setShowInstructions((v) => !v)}
              data-testid="button-toggle-install-instructions"
            >
              {showInstructions ? "Hide steps" : "Add to home screen"}
              <ChevronRight className={`w-3 h-3 ml-1 transition-transform ${showInstructions ? "rotate-90" : ""}`} />
            </Button>
          </div>
        </div>
        {showInstructions && (
          <div className="rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3 space-y-1.5" data-testid="install-instructions">
            <p className="text-xs text-blue-800 dark:text-blue-300">
              <strong>iOS (Safari):</strong> Tap Share, then "Add to Home Screen".
            </p>
            <p className="text-xs text-blue-800 dark:text-blue-300">
              <strong>Android (Chrome):</strong> Tap the menu, then "Add to Home Screen".
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SalesRepHome() {
  const outbound=useOutboundPauseObservation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [logActivityContact, setLogActivityContact] = useState<{ id: number; name: string } | null>(null);
  const [moveStageDeal, setMoveStageDeal] = useState<DayDeal | null>(null);
  const [shownContacts, setShownContacts] = useState(8);
  const [onePagerOpen, setOnePagerOpen] = useState(false);

  // "Today" is the business day, requested explicitly rather than inherited from a server default.
  const { data, isLoading, isError, refetch } = useQuery<MyDayData>({
    queryKey: ["/api/my-day"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/my-day?${BUSINESS_TIMEZONE_QUERY}`, undefined, undefined, signal)).json(),
    refetchInterval: 60000,
  });

  // #598 — Deals closing this month
  const { data: closingThisMonth } = useQuery<{ count: number; deals: any[] }>({
    queryKey: ["/api/analytics/deals-closing-this-month"],
    staleTime: 5 * 60 * 1000,
  });

  // #1445 — Save Cases assigned to this rep
  const { data: saveCasesRes } = useQuery<{
    cases: Array<{
      id: number;
      contactId: number;
      riskTier: string;
      churnScore: number;
      playbookDay: number | null;
      contact?: { firstName: string | null; lastName: string | null; email: string | null };
    }>;
  }>({
    queryKey: ["/api/save-cases/my"],
    refetchInterval: 120000,
  });
  const openSaveCases = saveCasesRes?.cases ?? [];

  const today = new Date().toLocaleDateString("en-US", { timeZone: BUSINESS_TIMEZONE, weekday: "long", month: "long", day: "numeric" });
  const agentName = data?.agent
    ? `${data.agent.firstName} ${data.agent.lastName}`
    : `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();

  if (isLoading) {
    return (
      <div className="space-y-6" data-testid="my-day-loading" role="status">
        <span className="sr-only">Loading your day</span>
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4" data-testid="my-day-error">
        <AlertTriangle className="w-10 h-10 text-muted-foreground" />
        <p className="text-muted-foreground">My day could not be loaded. This does not mean you have nothing to do.</p>
        <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }

  const { contacts = [], dealsByStage = {}, quota, closedWonThisMonth = 0, tasksToday = [], recentActivity = [], closedDealsHistory = [], totalAssignedContacts = 0, contactedCount = 0 } = data ?? {};

  const dealTitle = (deal: { name?: string | null; contactId?: number | null }) => {
    const contact = contacts.find((item) => item.id === deal.contactId);
    return deal.name?.trim() || contact?.companyName?.trim() || `${contact?.firstName ?? ""} ${contact?.lastName ?? ""}`.trim() || "Unnamed deal";
  };

  const stagesWithDeals = SALES_STAGES.filter(
    (s) => s !== "Closed Won" && s !== "Closed Lost" && (dealsByStage[s]?.length ?? 0) > 0
  );

  const overdueTasks = tasksToday.filter(
    (t) => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== "completed"
  );

  const quotaDealsPercent = quota && quota.targetDeals > 0
    ? Math.min(Math.round((quota.actualDeals / quota.targetDeals) * 100), 100)
    : null;

  const quotaRevenueTarget = parseFloat(quota?.targetRevenue ?? "0");
  const quotaRevenueActual = parseFloat(quota?.actualRevenue ?? "0");
  const quotaRevenuePercent = quotaRevenueTarget > 0
    ? Math.min(Math.round((quotaRevenueActual / quotaRevenueTarget) * 100), 100)
    : null;

  return (
    <CrmPage className="space-y-6" data-testid="my-day-page">
      {/* Header */}
      <div data-testid="text-my-day-title"><CrmPageHeader
        title="My day"
        description={`${new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening"}, ${user?.firstName || "there"} · ${today}`}
        secondaryActions={
          <>
            <Button variant="outline" size="sm" onClick={() => setOnePagerOpen(true)} data-testid="button-generate-link">
              <Link2 className="w-4 h-4 mr-2" />
              Share one-pager
            </Button>
            <Button variant="outline" size="sm" className="min-h-11" asChild>
              <Link href="/dashboard/collateral" data-testid="link-collateral">
                <BookOpen className="w-4 h-4 mr-2" />
                Collateral
              </Link>
            </Button>
          </>
        }
      /></div>

      {/* Quick Stats */}
      <ScopedMetricStrip className="md:grid-cols-4 xl:grid-cols-4" scopeId="owned-my-day" sourceLabel="Only your own records are counted.">
        <Card data-testid="stat-contacts-today">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <Users className="w-3.5 h-3.5" />
              My contacts
            </div>
            <div className="text-2xl font-bold" data-testid="text-contacts-count">{totalAssignedContacts}</div>
          </CardContent>
        </Card>
        <Card data-testid="stat-open-deals">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <TrendingUp className="w-3.5 h-3.5" />
              Open deals
            </div>
            <div className="text-2xl font-bold" data-testid="text-open-deals-count">
              {Object.values(dealsByStage).flat().length}
            </div>
            {Object.values(dealsByStage).flat().some(deal => deal.pipeline === "onboarding") && <p className="text-xs text-muted-foreground">
              {Object.values(dealsByStage).flat().filter(deal => deal.pipeline === "onboarding").length} in onboarding
            </p>}
          </CardContent>
        </Card>
        <Card data-testid="stat-tasks-due">
          <CardContent className="pt-4 pb-3">
            <div className="text-xs text-muted-foreground">Tasks due</div>
            <div className="text-2xl font-semibold tabular-nums" data-testid="text-tasks-count">{data?.taskQueue?.total ?? "—"}</div>
            <p className="text-xs text-muted-foreground">
              {(data?.taskQueue?.total ?? 0) > tasksToday.length ? `${overdueTasks.length} of the first ${tasksToday.length} are overdue` : `${overdueTasks.length} overdue`}
            </p>
          </CardContent>
        </Card>
        <Card data-testid="stat-closed-won">
          <CardContent className="pt-4 pb-3">
            <div className="text-xs text-muted-foreground">Won this month</div>
            <div className="text-2xl font-semibold tabular-nums" data-testid="text-closed-won-count">{closedWonThisMonth}</div>
          </CardContent>
        </Card>
      </ScopedMetricStrip>
      {/* #1445 — Save Cases priority card: open retention cases assigned to this rep */}
      {openSaveCases.length > 0 && (
        <Card className="border-red-200 dark:border-red-800 bg-red-50/30 dark:bg-red-950/10" data-testid="card-save-cases">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Merchants at risk of leaving
              <Badge variant="destructive" className="ml-auto text-xs">{openSaveCases.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-red-100 dark:divide-red-900">
              {openSaveCases.slice(0, 5).map((sc) => (
                <div
                  key={sc.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                  data-testid={`save-case-row-${sc.id}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">
                      {sc.contact?.firstName || sc.contact?.lastName
                        ? `${sc.contact.firstName ?? ""} ${sc.contact.lastName ?? ""}`.trim()
                        : "Name not recorded"}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                      <Badge variant="destructive" className="text-xs py-0 px-1.5">{plainLabel(sc.riskTier)} risk</Badge>
                      <span>Risk score {sc.churnScore}</span>
                      {sc.playbookDay != null && <span>Day {sc.playbookDay} of the plan</span>}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11 flex-shrink-0 text-xs lg:min-h-9"
                    asChild
                  >
                    <Link href={`/dashboard/contacts/${sc.contactId}`} data-testid={`link-save-case-${sc.id}`}>
                      View <ChevronRight className="w-3 h-3 ml-1" />
                    </Link>
                  </Button>
                </div>
              ))}
              {openSaveCases.length > 5 && (
                <div className="px-4 py-2 text-xs text-muted-foreground">
                  {openSaveCases.length - 5} more
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">

        <div className="min-w-0 space-y-4 xl:col-span-2">
          {/* Tasks Due Today */}
          <Card data-testid="card-tasks-today">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-primary" />
                  Tasks due
                </CardTitle>
                <Button variant="ghost" size="sm" asChild data-testid="link-all-tasks">
                  <Link href="/dashboard/tasks">
                    All tasks <ChevronRight className="w-3 h-3 ml-1" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {tasksToday.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground" data-testid="text-no-tasks">
                  Nothing is due today or overdue.
                </div>
              ) : (
                <div className="divide-y" data-testid="tasks-list">
                  {tasksToday.slice(0, 8).map((task) => {
                    const isOverdue = task.dueDate && new Date(task.dueDate) < new Date() && task.status !== "completed";
                    return (
                      <div
                        key={task.id}
                        className="relative flex min-h-11 items-start gap-2 px-4 py-2.5 hover:bg-muted/40"
                        data-testid={`task-row-${task.id}`}
                      >
                        <div className="flex-1 min-w-0">
                          <Link href={taskSelectionHref(task.id)} className="flex min-h-11 items-center break-words text-sm font-medium after:absolute after:inset-0 after:content-[''] hover:underline lg:min-h-0" data-testid={`text-task-title-${task.id}`}
                            title={task.title}>
                            {task.title}
                          </Link>
                          {task.dueDate && (
                            <div className={`text-xs mt-0.5 ${isOverdue ? "text-destructive" : "text-muted-foreground"}`} data-testid={`text-task-due-${task.id}`}>
                              {(({ when, late }) => late ? `${late}, due ${when}` : `Due ${when}`)(taskDueText(task.dueDate, !!isOverdue))}
                              {["high", "urgent"].includes(task.priority ?? "") && ` · ${taskPriorityLabel(task.priority)} priority`}
                            </div>
                          )}
                        </div>
                        {task.status === "completed" && (
                          <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                  {(data?.taskQueue?.total ?? tasksToday.length) > 8 && (
                    <Link href={buildTaskCohortHref("/dashboard/tasks-appointments", { status: "open", due: "all", owner: "mine" })} className="flex min-h-11 items-center px-4 text-sm font-medium text-primary underline underline-offset-4">
                      See all {data?.taskQueue?.total ?? tasksToday.length} tasks due
                    </Link>
                  )}
                </div>
              )}
              {(data?.taskQueue?.othersTotal ?? 0) > 0 && (
                <Link href={buildTaskCohortHref("/dashboard/tasks-appointments", { status: "open", due: "all" })} className="flex min-h-11 items-center border-t px-4 text-sm text-muted-foreground underline underline-offset-4" data-testid="link-others-tasks">
                  {plural(data!.taskQueue!.othersTotal!, "more task")} due on your contacts, not assigned to you
                </Link>
              )}
            </CardContent>
          </Card>


          {/* Contacts to call */}
          <Card data-testid="card-contacts-today">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Phone className="w-4 h-4 text-primary" />
                  Contacts to call
                </CardTitle>
                <Button variant="ghost" size="sm" asChild data-testid="link-all-contacts">
                  <Link href="/dashboard/contacts">
                    All contacts <ChevronRight className="w-3 h-3 ml-1" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {contacts.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-muted-foreground" data-testid="text-no-contacts">
                  No contacts are assigned to you yet. Your manager assigns them.
                </div>
              ) : (
                <div className="divide-y" data-testid="contacts-list">
                  {contacts.slice(0, shownContacts).map((contact) => (
                    <div
                      key={contact.id}
                      className="px-4 py-3 hover:bg-muted/30 transition-colors"
                      data-testid={`contact-row-${contact.id}`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm" data-testid={`text-contact-name-${contact.id}`}>
                              {contact.firstName} {contact.lastName}
                            </span>
                            {contact.dealStage && (
                              <Badge
                                variant="outline"
                                className="text-xs"
                                data-testid={`badge-contact-stage-${contact.id}`}
                              >
                                {contact.dealStage}
                              </Badge>
                            )}
                          </div>
                          {contact.companyName && (
                            <div className="text-xs text-muted-foreground mt-0.5" data-testid={`text-contact-company-${contact.id}`}>
                              {contact.companyName}
                            </div>
                          )}
                          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                            <a
                              href={stopped(contact, outbound).call.blocked ? undefined : `tel:${contact.phone}`}
                              aria-disabled={stopped(contact, outbound).call.blocked}
                              title={stopped(contact, outbound).call.reason}
                              className="flex items-center gap-1 max-sm:min-h-11 max-sm:text-sm hover:text-primary"
                              data-testid={`link-call-${contact.id}`}
                              onClick={event=>{if(stopped(contact, outbound).call.blocked){event.preventDefault();return;}trackPhoneCallClick({ contactId: contact.id, sourcePage: "/dashboard/sales-rep" });}}
                            >
                              <Phone className="w-3 h-3" />
                              {formatPhone(contact.phone)}
                            </a>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {contact.lastContactedAt ? `Last contact ${formatRelative(contact.lastContactedAt).toLowerCase()}` : "Not contacted yet"}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs px-2"
                            onClick={() => setLogActivityContact({ id: contact.id, name: `${contact.firstName} ${contact.lastName}` })}
                            data-testid={`button-log-activity-${contact.id}`}
                          >
                            <PhoneCall className="w-3 h-3 mr-1" />
                            Log
                            <span className="sr-only"> activity with {contact.firstName} {contact.lastName}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs px-2"
                            asChild
                          >
                            <Link href={`/dashboard/contacts/${contact.id}`} data-testid={`link-view-contact-${contact.id}`}>
                              <User className="w-3 h-3 mr-1" />
                              View
                              <span className="sr-only"> {contact.firstName} {contact.lastName}</span>
                            </Link>
                          </Button>
                          {recordedEmail(contact.email) && <a href={stopped(contact, outbound).email.blocked ? undefined : `mailto:${contact.email}`} aria-disabled={stopped(contact, outbound).email.blocked} title={stopped(contact, outbound).email.reason} data-testid={`link-email-${contact.id}`}
                            aria-label={`Email ${contact.firstName} ${contact.lastName}`}
                            className={`inline-flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${stopped(contact, outbound).email.blocked ? "cursor-not-allowed opacity-50" : "hover:bg-muted"}`}>
                            <Mail className="h-4 w-4" aria-hidden="true" />
                          </a>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {contacts.length > shownContacts && (
                    <Button variant="ghost" className="min-h-11 w-full rounded-none" onClick={() => setShownContacts(contacts.length)} data-testid="button-more-contacts">
                      Show {contacts.length - shownContacts} more
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* My Pipeline Strip */}
          <Card data-testid="card-pipeline">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  My open deals
                </CardTitle>
                <Button variant="ghost" size="sm" asChild data-testid="link-full-pipeline">
                  <Link href="/dashboard/pipeline">
                    Open pipeline <ChevronRight className="w-3 h-3 ml-1" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {stagesWithDeals.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-pipeline">
                  You have no open deals. Deals you own appear here.
                </div>
              ) : (
                <div className="space-y-3" data-testid="pipeline-stages">
                  {stagesWithDeals.map((stage) => {
                    const stageDeals = dealsByStage[stage] ?? [];
                    const colorClass = STAGE_COLORS[stage] ?? "bg-slate-500";
                    return (
                      <div key={stage} data-testid={`stage-section-${stage.replace(/\s+/g, "-").toLowerCase()}`}>
                        <div className="flex items-center gap-2 mb-2">
                          <div className={`w-2 h-2 rounded-full ${colorClass}`} />
                          <span className="text-sm font-medium">{stage}</span>
                          <Badge variant="secondary" className="text-xs ml-auto">
                            {stageDeals.length} deal{stageDeals.length !== 1 ? "s" : ""}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 ml-4">
                          {stageDeals.slice(0, 4).map((deal) => {
                            const profit = deal.estimatedGrossProfitMonthly
                              ? `Est. profit ${formatMoney(deal.estimatedGrossProfitMonthly)} a month`
                              : deal.estMonthlyRevenue
                              ? `Est. revenue ${formatMoney(deal.estMonthlyRevenue)} a month`
                              : null;

                            return (
                              <div
                                key={deal.id}
                                className="border rounded-md p-2.5 bg-card text-sm flex items-center justify-between gap-2"
                                data-testid={`deal-card-${deal.id}`}
                              >
                                <div className="min-w-0 flex-1">
                                  <Link href={`/dashboard/pipeline?id=${deal.id}`} className="block break-words font-medium hover:underline" data-testid={`text-deal-contact-${deal.id}`}>
                                    {dealTitle(deal)}
                                  </Link>
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5 flex-wrap">
                                    {profit && <span data-testid={`text-deal-value-${deal.id}`}>{profit}</span>}
                                    <span className="flex items-center gap-0.5">
                                      <CalendarDays className="w-3 h-3" />
                                      Created {formatRelative(deal.createdAt).toLowerCase()}
                                    </span>
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs px-2 shrink-0"
                                  onClick={() => setMoveStageDeal(deal)}
                                  data-testid={`button-move-stage-${deal.id}`}
                                >
                                  Move
                                  <span className="sr-only"> {dealTitle(deal)} to another stage</span>
                                </Button>
                              </div>
                            );
                          })}
                          {stageDeals.length > 4 && (
                            <div className="text-xs text-muted-foreground py-1 ml-1">
                              +{stageDeals.length - 4} more in this stage
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
          {/* #518 — Upcoming Deal Follow-ups (inside left column) */}
          {(() => {
          const now = Date.now();
          const weekAhead = now + 7 * 24 * 60 * 60 * 1000;
          const upcoming = Object.values(dealsByStage).flat().filter(d => {
            if (!d.nextFollowUp) return false;
            const t = new Date(d.nextFollowUp).getTime();
            return t <= weekAhead;
          }).sort((a, b) => new Date(a.nextFollowUp!).getTime() - new Date(b.nextFollowUp!).getTime());
          if (upcoming.length === 0) return null;
          return (
            <Card data-testid="card-upcoming-follow-ups">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-amber-500" />
                  Deal follow-ups
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {upcoming.slice(0, 5).map(deal => {
                  const at = taskDueText(deal.nextFollowUp, new Date(deal.nextFollowUp!).getTime() < now);
                  return (
                    <div key={deal.id} className="flex items-center justify-between text-sm border rounded-md px-3 py-2" data-testid={`follow-up-${deal.id}`}>
                      <div>
                        <Link href={`/dashboard/pipeline?id=${deal.id}`} className="inline-flex min-h-11 items-center font-medium hover:underline">{dealTitle(deal)}</Link>
                        <div className="text-xs text-muted-foreground">{deal.stage}</div>
                      </div>
                      <div className={`shrink-0 pl-3 text-right text-xs font-medium ${at.late ? "text-destructive" : "text-muted-foreground"}`}>
                        {at.late ?? at.when}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
          })()}
        </div>

        {/* Right Column */}
        <div className="min-w-0 space-y-4">
      <TodayWorkQueue role={user?.role} />
        {/* #972 — At-risk deals: no follow-up set + no activity for 10+ days */}
        {(() => {
          const atRisk = Object.values(dealsByStage).flat().filter((d: any) => {
            if (d.archivedAt || d.stage === "Closed Won" || d.stage === "Closed Lost") return false;
            if (d.nextFollowUp) return false; // has follow-up scheduled — OK
            const lastActivity = d.updatedAt ? new Date(d.updatedAt).getTime() : 0;
            const daysStale = Math.floor((Date.now() - lastActivity) / 86400000);
            return daysStale >= 10;
          });
          if (atRisk.length === 0) return null;
          return (
            <Card className="border-orange-200 dark:border-orange-800" data-testid="card-at-risk-deals">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-orange-500" aria-hidden="true" />
                  Deals going quiet ({atRisk.length})
                </CardTitle>
                <p className="text-xs text-muted-foreground">No follow-up date, and nothing changed for 10 days or more</p>
              </CardHeader>
              <CardContent className="space-y-2">
                {atRisk.slice(0, 5).map((deal: any) => {
                  const daysStale = Math.floor((Date.now() - new Date(deal.updatedAt).getTime()) / 86400000);
                  return (
                    <div key={deal.id} className="flex items-center justify-between text-sm border border-orange-100 rounded-md px-3 py-2 dark:border-orange-900" data-testid={`at-risk-deal-${deal.id}`}>
                      <div>
                        <Link href={`/dashboard/pipeline?id=${deal.id}`} className="inline-flex min-h-11 items-center font-medium hover:underline">{dealTitle(deal)}</Link>
                        <div className="text-xs text-muted-foreground">{deal.stage}</div>
                      </div>
                      <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">{plural(daysStale, "day")}</span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })()}

          {/* Your Rank */}
          <YourRankCard />

          {/* Upcoming Meetings */}
          <UpcomingMeetingsWidget />

          {/* Quota Progress */}
          <Card data-testid="card-quota">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Target className="w-4 h-4 text-green-600" />
                Quota
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!quota ? (
                <div className="text-sm text-muted-foreground" data-testid="text-no-quota">
                  You have no quota for this month. Your manager sets it.
                </div>
              ) : (
                <>
                  <div className="text-xs text-muted-foreground font-medium mb-1" data-testid="text-quota-period">
                    {quota.period}
                  </div>
                  <div className="space-y-2" data-testid="quota-deals-progress">
                    <div className="flex items-center justify-between text-sm">
                      <span>Deals won</span>
                      <span className="font-medium">
                        {quota.actualDeals ?? 0} / {quota.targetDeals ?? 0}
                      </span>
                    </div>
                    <Progress
                      label="Deals won against goal"
                      value={quotaDealsPercent ?? 0}
                      className="h-2"
                    />
                    <div className="text-xs text-right text-muted-foreground">{quotaDealsPercent ?? 0}%</div>
                  </div>
                  {quotaRevenueTarget > 0 && (
                    <div className="space-y-2" data-testid="quota-revenue-progress">
                      <div className="flex items-center justify-between text-sm">
                        <span>Revenue</span>
                        <span className="font-medium">
                          ${quotaRevenueActual.toLocaleString()} / ${quotaRevenueTarget.toLocaleString()}
                        </span>
                      </div>
                      <Progress label="Revenue against goal" value={quotaRevenuePercent ?? 0} className="h-2" />
                      <div className="text-xs text-right text-muted-foreground">{quotaRevenuePercent ?? 0}%</div>
                    </div>
                  )}
                  {closedWonThisMonth > 0 && (
                    <div className="rounded-md bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 p-2 text-xs text-green-700 dark:text-green-400 flex items-center gap-2" data-testid="text-closed-won-banner">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {closedWonThisMonth} deal{closedWonThisMonth !== 1 ? "s" : ""} won this month
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card data-testid="card-recent-activity">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" />
                Recent activity
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {recentActivity.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground" data-testid="text-no-recent-activity">
                  Nothing logged yet. Use Log next to a contact after a call, email or meeting.
                </div>
              ) : (
                <div className="divide-y" data-testid="recent-activity-list">
                  {recentActivity.map((entry) => {
                    const contactName = entry.contactFirstName
                      ? `${entry.contactFirstName} ${entry.contactLastName ?? ""}`.trim()
                      : entry.contactCompanyName ?? "Name not recorded";
                    const activityType = entry.outcome ?? "activity";
                    const typeLabel = plainLabel(activityType);
                    const icon = activityType === "call" ? Phone
                      : activityType === "email" ? Mail
                      : activityType === "sms" ? MessageSquare
                      : activityType === "voicemail" ? Voicemail
                      : activityType === "meeting" ? Video
                      : Activity;
                    const IconComponent = icon;
                    return (
                      <div
                        key={entry.id}
                        className="px-4 py-2.5 flex items-start gap-2.5"
                        data-testid={`activity-row-${entry.id}`}
                      >
                        <div className="mt-0.5 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <IconComponent className="w-3 h-3 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-medium truncate" data-testid={`text-activity-contact-${entry.id}`}>
                              {contactName}
                            </span>
                            <Badge variant="secondary" className="text-xs" data-testid={`badge-activity-type-${entry.id}`}>
                              {typeLabel}
                            </Badge>
                          </div>
                          {entry.summary && (
                            <p className="text-xs text-muted-foreground mt-0.5 truncate" data-testid={`text-activity-notes-${entry.id}`}>
                              {entry.summary}
                            </p>
                          )}
                          <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1" data-testid={`text-activity-time-${entry.id}`}>
                            <Clock className="w-2.5 h-2.5" />
                            {formatRelative(entry.createdAt)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

      <details className="group rounded-xl border bg-card px-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">More numbers<ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" /></summary>
        <div className="grid gap-3 pb-4 sm:grid-cols-2">
        {(() => {
          // closedDealsHistory is pre-sorted by close date desc by the server
          let streak = 0;
          for (const d of closedDealsHistory) {
            if (d.stage === "Closed Won") streak++;
            else break;
          }
          if (streak === 0) return null;
          return (
            <div data-testid="stat-win-streak">
              <div>
                <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                  Wins in a row
                </div>
                <div className="text-2xl font-bold text-amber-500" data-testid="text-win-streak">{streak}</div>
                              </div>
            </div>
          );
        })()}
        {/* #1107 — Rep first-contact rate: server supplies both numerator and denominator across full population */}
        {totalAssignedContacts > 0 && (() => {
          const rate = Math.round((contactedCount / totalAssignedContacts) * 100);
          return (
            <div data-testid="stat-contact-rate">
              <div>
                <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Contacts reached
                </div>
                <div className="text-2xl font-bold" data-testid="text-contact-rate">{rate}%</div>
                <div className="text-xs text-muted-foreground">{contactedCount} of {totalAssignedContacts}</div>
              </div>
            </div>
          );
        })()}
        {/* #1027 — Pending proposals awaiting response */}
        {(() => {
          const awaitingProposals = Object.values(dealsByStage).flat().filter((d: any) =>
            !d.archivedAt && d.proposalSentAt && d.proposalStatus !== "viewed" && d.proposalStatus !== "accepted" && d.proposalStatus !== "declined"
          );
          if (awaitingProposals.length === 0) return null;
          return (
            <div data-testid="stat-pending-proposals">
              <div>
                <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                  <FileText className="w-3.5 h-3.5 text-purple-500" />
                  Proposals waiting for an answer
                </div>
                <div className="text-2xl font-bold text-purple-600" data-testid="text-pending-proposal-count">
                  {awaitingProposals.length}
                </div>
              </div>
            </div>
          );
        })()}
        {/* #944 — Deals in Underwriting */}
        {(() => {
          const underwritingCount = Object.entries(dealsByStage)
            .filter(([stage]) => stage.toLowerCase().includes("underwriting"))
            .reduce((sum, [, stageDeals]) => sum + stageDeals.length, 0);
          if (underwritingCount === 0) return null;
          return (
            <div data-testid="stat-underwriting-deals">
              <div>
                <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                  <Activity className="w-3.5 h-3.5 text-blue-500" />
                  In underwriting
                </div>
                <div className="text-2xl font-bold text-blue-600" data-testid="text-underwriting-count">
                  {underwritingCount}
                </div>
              </div>
            </div>
          );
        })()}
        {/* #598 — Deals closing this month */}
        {closingThisMonth != null && closingThisMonth.count > 0 && (
          <div data-testid="stat-closing-this-month">
            <div>
              <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                <CalendarDays className="w-3.5 h-3.5 text-violet-500" />
                Closing this month
              </div>
              <div className="text-2xl font-bold text-violet-600" data-testid="text-closing-count">
                {closingThisMonth.count}
              </div>
            </div>
          </div>
        )}
        </div>
      </details>

          {/* Quick Links */}
          <Card data-testid="card-quick-links">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <LayoutDashboard className="w-4 h-4 text-primary" />
                Shortcuts
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {[
                { href: "/dashboard/contacts", icon: Users, label: "Contacts" },
                { href: "/dashboard/pipeline", icon: TrendingUp, label: "Pipeline" },
                { href: "/dashboard/tasks", icon: ClipboardList, label: "Tasks" },
                { href: "/dashboard/calendar", icon: Calendar, label: "Calendar" },
                { href: "/dashboard/call-outcome", icon: PhoneCall, label: "Log call" },
                { href: "/dashboard/collateral", icon: FileText, label: "Collateral" },
                { href: "/sales/agent-calculator", icon: Calculator, label: "Earnings calculator" },
              ].map((item) => (
                <Button
                  key={item.href}
                  variant="outline"
                  size="sm"
                  className="min-h-11 justify-start text-xs lg:min-h-9"
                  asChild
                >
                  <Link href={item.href} data-testid={`quick-link-${item.label.toLowerCase().replace(/\s/g, "-")}`}>
                    <item.icon className="w-3.5 h-3.5 mr-2" />
                    {item.label}
                  </Link>
                </Button>
              ))}
            </CardContent>
          </Card>
          {/* Mobile Field App */}
          <MobileAppCard />

        </div>
      </div>

      {/* Dialogs */}
      {logActivityContact && (
        <LogActivityDialog
          contactId={logActivityContact.id}
          contactName={logActivityContact.name}
          open={!!logActivityContact}
          onClose={() => setLogActivityContact(null)}
        />
      )}
      {moveStageDeal && (
        <MoveStageDialog
          key={moveStageDeal.id}
          deal={moveStageDeal}
          title={dealTitle(moveStageDeal)}
          onClose={() => setMoveStageDeal(null)}
        />
      )}
      <OnePagerDialog
        open={onePagerOpen}
        onClose={() => setOnePagerOpen(false)}
        agentName={agentName}
      />
    </CrmPage>
  );
}
