import { Link as DashboardLink } from "wouter";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { readCompleteCrmCollection, readExactCrmContacts } from "@/lib/crm-complete-read";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { getDealCardIdentity } from "@/lib/deal-identity";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar, Sparkles, Loader2, Package, CheckCircle2, Circle, Clock, AlertTriangle, FileText, Users, ArrowRight, Timer, Mail, ShieldCheck, ShieldAlert, Rocket } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import type { Deal, Contact } from "@shared/schema";
import { ONBOARDING_STAGES } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";

interface OnboardingStatus {
  dealId: number;
  contactId: number | null;
  stage: string;
  progress: number;
  milestones: Array<{ name: string; done: boolean }>;
  pendingTasks: number;
  nextStep: string;
  daysSinceSignup: number;
  docReadiness: {
    statement: boolean;
    voidedCheck: boolean;
    id: boolean;
    appCompleted: boolean;
    score: number;
  };
  goLiveDate: string | null;
  updatedAt: string | null;
  createdAt: string | null;
}

interface GoLiveCheck {
  key: string;
  label: string;
  passed: boolean;
  detail?: string;
}
const STAGE_COLORS: Record<string, string> = {
  "Contract Sent": "bg-blue-300 dark:bg-blue-700",
  "Application Started": "bg-blue-400 dark:bg-blue-600",
  "Underwriting Submitted": "bg-cyan-500 dark:bg-cyan-600",
  "Approved": "bg-teal-500 dark:bg-teal-600",
  "Terminal Ordered": "bg-emerald-400 dark:bg-emerald-600",
  "Go-Live Scheduled": "bg-emerald-500 dark:bg-emerald-500",
  "Live (First Batch)": "bg-green-500 dark:bg-green-600",
  "Active (7 Days)": "bg-green-600 dark:bg-green-500",
  "Active (30 Days)": "bg-green-700 dark:bg-green-400",
};

function getDaysLabel(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "1 day";
  return `${days} days`;
}

function getDaysColor(days: number): string {
  if (days <= 3) return "text-green-600 dark:text-green-400";
  if (days <= 7) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function ResendInviteButton({ dealId }: { dealId: number }) {
  const { toast } = useToast();
  const path = `/api/deals/${dealId}/portal-invitation`;
  const status = useQuery<{ lastSentAt: string | null; activated: boolean }>({
    queryKey: [path],
    queryFn: async ({ signal }) => {
      const res = await fetch(path, { credentials: "include", signal });
      if (!res.ok) throw new Error("Could not read portal invitation status");
      return res.json();
    },
  });

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/resend-portal-invite`, {});
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [path] });
      toast({ title: "Portal invitation sent", description: "The activation link expires in 72 hours." });
    },
    onError: (err: Error) => {
      toast({ title: "Could not send invitation", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-sm font-medium">Merchant portal access</p>
      <p className="text-sm text-muted-foreground" role="status">
        {status.isPending ? "Checking invitation status…" :
          status.isError ? "Invitation status is unavailable." :
          status.data?.activated ? "The merchant has set up their Liberty login." :
          status.data?.lastSentAt ? "Waiting for the merchant to activate their account." :
          "No portal invitation is recorded."}
      </p>
      {status.data?.lastSentAt && (
        <p className="text-xs text-muted-foreground">Last sent{" "}
          <time dateTime={status.data.lastSentAt}>{new Date(status.data.lastSentAt).toLocaleString()}</time>
        </p>
      )}
      {!status.data?.activated && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => mutation.mutate()}
          disabled={status.isPending || status.isError || mutation.isPending}
          data-testid="button-resend-portal-invite"
        >
          {mutation.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Mail className="size-4" aria-hidden="true" />}
          {status.data?.lastSentAt ? "Resend portal invitation" : "Send portal invitation"}
        </Button>
      )}
    </div>
  );
}

function StaffMerchantPortalTest() {
  const { toast } = useToast();
  const path = "/api/admin/merchant-portal-test";
  const [activationPath, setActivationPath] = useState<string | null>(null);
  const status = useQuery<{
    state: "idle" | "pending" | "expired" | "activated" | "closed";
    activatedAt: string | null;
    expiresAt: string | null;
  }>({
    queryKey: [path],
    refetchOnWindowFocus: true,
    refetchInterval: query => query.state.data?.state === "pending" ? 5000 : false,
  });
  const action = useMutation({
    mutationFn: async (operation: "issue" | "close") => {
      const res = await apiRequest("POST", operation === "close" ? `${path}/close` : path, {});
      if (operation === "close") {
        setActivationPath(null);
      } else {
        const invite = await res.json();
        setActivationPath(invite.activationPath);
      }
    },
    onSuccess: () => { void status.refetch(); },
    onError: (err: Error) => toast({ title: "Could not update the portal test", description: err.message, variant: "destructive" }),
  });
  async function copyActivationLink() {
    if (!activationPath) return;
    try {
      await navigator.clipboard.writeText(new URL(activationPath, window.location.origin).href);
      toast({ title: "Private activation link copied" });
    } catch {
      toast({ title: "Could not copy the activation link", variant: "destructive" });
    }
  }
  const state = status.data?.state;
  const testOpen = state === "pending" || state === "activated" || state === "expired";
  return (
    <Card data-testid="staff-merchant-portal-test">
      <CardContent className="space-y-3 p-4">
        <div className="space-y-1">
          <h3 className="font-semibold">Staff-only merchant portal test</h3>
          <p className="text-sm text-muted-foreground">
            Create a private activation link for an isolated test login. Open it in a private browser window.
          </p>
        </div>
        <p className="text-sm" role="status">
          {status.isPending ? "Checking test status…" : status.isError ? "Test status is unavailable." :
            state === "activated" ? "Test login activated." :
            state === "pending" ? "Waiting for activation. The link is valid for 30 minutes." :
            state === "expired" ? "The test invitation expired." :
            state === "closed" ? "Test access closed." : "No portal test is open."}
        </p>
        <div className="flex flex-wrap gap-2">
          {status.isError && <Button variant="outline" size="sm" onClick={() => void status.refetch()}>Retry status</Button>}
          {state !== "activated" && <Button variant="outline" size="sm" disabled={status.isPending || status.isError || action.isPending}
            onClick={() => action.mutate("issue")}>
            {state === "pending" ? "Replace test invitation" : "Create test invitation"}
          </Button>}
          {activationPath && state === "pending" && <Button size="sm" onClick={() => void copyActivationLink()}>
            Copy activation link
          </Button>}
          {testOpen && <Button variant="outline" size="sm" disabled={action.isPending} onClick={() => action.mutate("close")}>
            Close test access
          </Button>}
        </div>
      </CardContent>
    </Card>
  );
}

type MerchantStep = { state: string; owner: string | null; due: string | null };
const merchantDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
});
function MerchantMilestones({ dealId }: { dealId: number }) {
  const milestones = useQuery<{
    approval: MerchantStep; equipment: MerchantStep; firstBatch: MerchantStep;
    owner: string | null; merchantIdAssigned: boolean; firstObservedTransactionDate: string | null;
  }>({ queryKey: [`/api/deals/${dealId}/merchant-milestones`] });
  const record = milestones.data;
  const status: Record<string, string> = { complete: "Recorded in CRM", pending: "Pending", in_progress: "In progress", blocked: "Needs attention" };
  const rows = record ? [
    { label: "Underwriting approval", step: record.approval, evidence: status[record.approval.state] },
    { label: "Merchant ID", evidence: record.merchantIdAssigned ? "Assigned in CRM" : "Awaiting assignment" },
    { label: "Equipment and setup", step: record.equipment, evidence: status[record.equipment.state] },
    { label: "First observed transaction", evidence: record.firstObservedTransactionDate
      ? merchantDate.format(new Date(`${record.firstObservedTransactionDate}T12:00:00Z`)) : "Awaiting processor reporting" },
    { label: "First batch", step: record.firstBatch, evidence: status[record.firstBatch.state] },
    { label: "First funding", evidence: "Requires settlement confirmation" },
  ] : [];
  return <section aria-label="Merchant milestones" className="overflow-hidden rounded-xl border bg-card">
    <h4 className="bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground">Merchant milestones</h4>
    {milestones.isPending && <p className="p-4 text-sm" role="status">Reading milestones…</p>}
    {milestones.isError && <p className="flex flex-wrap items-center gap-2 p-4 text-sm" role="alert">Milestones unavailable. <Button size="sm" variant="outline" onClick={() => void milestones.refetch()}>Retry</Button></p>}
    {record && <dl className="divide-y px-4">
      {rows.map(row => <div key={row.label} className="grid gap-1 py-2.5 text-sm sm:grid-cols-2">
        <dt className="font-medium">{row.label}</dt>
        <dd>
          <p className={row.step?.state === "blocked" ? "font-semibold text-destructive" : ""}>{row.evidence ?? "Status unavailable"}</p>
          <p className="break-all text-xs text-muted-foreground">{row.step?.owner ?? record.owner ?? "Unassigned"}{row.step?.due && ` · Due ${merchantDate.format(new Date(row.step.due))}`}</p>
        </dd>
      </div>)}
    </dl>}
  </section>;
}

export default function Onboarding() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === "admin" || user?.role === "manager";

  const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [editStage, setEditStage] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editGoLiveDate, setEditGoLiveDate] = useState("");
  const [editTerminalRec, setEditTerminalRec] = useState("");
  const [editTerminalStatus, setEditTerminalStatus] = useState("");

  // Pre-flight gate state
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [preflightData, setPreflightData] = useState<GoLiveReadiness | null>(null);
  const [preflightError, setPreflightError] = useState(false);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [pendingStage, setPendingStage] = useState<string | null>(null);

  const { data: dealsResult, isLoading: dealsLoading, isError: dealsError, refetch: retryDeals } = useQuery<{ data: Deal[]; total: number }>({
    queryKey: ["/api/deals", { pipeline: "onboarding" }],
    queryFn: ({signal})=>readCompleteCrmCollection<Deal>("/api/deals",{pipeline:"onboarding"},signal),
  });
  const deals = dealsResult?.data;

  const { data: onboardingStatuses, isError: statusError, refetch: retryStatuses } = useQuery<OnboardingStatus[]>({
    queryKey: ["/api/ai/onboarding-status"],
    queryFn: async ({signal}) => {
      const res = await fetch("/api/ai/onboarding-status", { credentials: "include",signal });
      if (!res.ok) throw new Error("Onboarding status unavailable");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Invalid onboarding status collection");
      return rows;
    },
  });

  const contactIds=(deals ?? []).flatMap(deal=>deal.contactId ? [deal.contactId] : []).sort((a,b)=>a-b);
  const { data: contactsResult, isError: contactsError, isLoading: contactsLoading, refetch: retryContacts } = useQuery<{ data: Contact[] }>({
    queryKey: ["/api/contacts", { exactIds:contactIds }],
    queryFn:({signal})=>readExactCrmContacts<Contact>(contactIds,signal),
    enabled:!!dealsResult,
  });
  const contacts = contactsResult?.data;

  const updateDealMutation = useMutation({
    mutationFn: async ({ id, ...data }: { id: number; expectedStage?: string } & Record<string, unknown>) => {
      const res = await apiRequest("PUT", `/api/deals/${id}`, data);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to update deal");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ai/onboarding-status"] });
      setDetailOpen(false);
      setSelectedDeal(null);
      setPreflightOpen(false);
      setPreflightData(null);
      setOverrideReason("");
      setPendingStage(null);
      toast({ title: "Deal updated successfully" });
    },
    onError: async (err: Error, variables) => {
      let readbackMessage = "";
      if (typeof variables.stage === "string") {
        try {
          const response = await apiRequest("GET", `/api/deals/${variables.id}`);
          const authoritativeDeal = await response.json() as Deal;
          setSelectedDeal(current => current?.id === authoritativeDeal.id ? authoritativeDeal : current);
          setEditStage(authoritativeDeal.stage);
          queryClient.setQueriesData({ queryKey: ["/api/deals"] }, (old: any) => old && Array.isArray(old.data)
            ? { ...old, data: old.data.map((deal: Deal) => deal.id === authoritativeDeal.id ? authoritativeDeal : deal) }
            : old);
          readbackMessage = ` Server read-back confirms the current stage is “${authoritativeDeal.stage}”.`;
        } catch {
          readbackMessage = " Server read-back was unavailable; current stage remains unconfirmed.";
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Deal update not confirmed", description: `${err.message}${readbackMessage}`, variant: "destructive" });
    },
  });

  const contactsMap = new Map<number, Contact>();
  contacts?.forEach((c) => contactsMap.set(c.id, c));

  const isGoLiveStage = (stage: string) => (GO_LIVE_GATE_STAGES as readonly string[]).includes(stage);

  const fetchPreflight = async (deal: Deal): Promise<{ data: GoLiveReadiness | null; error: boolean }> => {
    try {
      const res = await fetch(`/api/deals/${deal.id}/go-live-readiness`, { credentials: "include" });
      if (!res.ok) return { data: null, error: true };
      return { data: await res.json(), error: false };
    } catch {
      return { data: null, error: true };
    }
  };

  const buildUpdatePayload = (overrideReasonStr?: string): Record<string, unknown> | null => {
    if (!selectedDeal) return null;
    const updates: Record<string, unknown> = {};
    if (editStage && editStage !== selectedDeal.stage) updates.stage = editStage;
    if (editNotes !== (selectedDeal.notes || "")) updates.notes = editNotes;
    if (editGoLiveDate) updates.goLiveDate = new Date(editGoLiveDate).toISOString();
    if (editTerminalRec !== (selectedDeal.terminalRecommendation || "")) updates.terminalRecommendation = editTerminalRec;
    if (editTerminalStatus !== (selectedDeal.terminalStatus || "")) updates.terminalStatus = editTerminalStatus;
    if (overrideReasonStr) updates.overrideReason = overrideReasonStr;
    return updates;
  };

  const handleUpdateDeal = async () => {
    if (!selectedDeal) return;

    // Validate go-live date if one was entered
    if (editGoLiveDate) {
      const goLive = new Date(editGoLiveDate);
      if (isNaN(goLive.getTime()) || goLive <= new Date()) {
        toast({ title: "Invalid go-live date", description: "Go-live date must be in the future.", variant: "destructive" });
        return;
      }
    }

    const updates = buildUpdatePayload();
    if (!updates || Object.keys(updates).length === 0) {
      setDetailOpen(false);
      return;
    }

    // Gate: if moving to a go-live stage and it's actually changing, run the pre-flight
    const stageIsChanging = editStage !== selectedDeal.stage;
    if (stageIsChanging && isGoLiveStage(editStage) && selectedDeal.pipeline === "onboarding") {
      setPreflightLoading(true);
      setPreflightError(false);
      const { data: readiness, error: fetchErr } = await fetchPreflight(selectedDeal);
      setPreflightLoading(false);
      setPreflightData(readiness);
      setPreflightError(fetchErr);
      setPendingStage(editStage);
      setOverrideReason("");
      setPreflightOpen(true);
      return; // wait for user to confirm in the preflight dialog
    }

    updateDealMutation.mutate({
      id: selectedDeal.id,
      ...updates,
      ...(stageIsChanging ? { expectedStage: selectedDeal.stage } : {}),
    });
  };

  const handlePreflightConfirm = () => {
    if (!selectedDeal) return;
    const hasBlocking = preflightData && !preflightData.ready;
    if (hasBlocking && (!isManagerOrAdmin || !overrideReason.trim())) return;

    const updates = buildUpdatePayload(hasBlocking && isManagerOrAdmin ? overrideReason.trim() : undefined);
    if (!updates) return;
    updateDealMutation.mutate({
      id: selectedDeal.id,
      ...updates,
      ...(editStage !== selectedDeal.stage ? { expectedStage: selectedDeal.stage } : {}),
    });
  };

  const handlePreflightCancel = () => {
    // Revert stage selection
    if (selectedDeal) setEditStage(selectedDeal.stage);
    setPendingStage(null);
    setPreflightData(null);
    setOverrideReason("");
    setPreflightOpen(false);
  };

  const openDealDetail = (deal: Deal) => {
    setSelectedDeal(deal);
    setEditStage(deal.stage);
    setEditNotes(deal.notes || "");
    setEditGoLiveDate(deal.goLiveDate ? new Date(deal.goLiveDate).toISOString().slice(0, 16) : "");
    setEditTerminalRec(deal.terminalRecommendation || "");
    setEditTerminalStatus(deal.terminalStatus || "");
    setDetailOpen(true);
  };

  const getDealsByStage = (stage: string) => {
    return deals?.filter((d) => d.stage === stage) || [];
  };

  const totalDeals = deals?.length || 0;
  const dealIds=new Set((deals ?? []).map(deal=>deal.id));
  const scopedStatuses=onboardingStatuses?.filter(status=>dealIds.has(status.dealId));
  const statusComplete=!statusError && !!scopedStatuses && scopedStatuses.length===dealIds.size;
  const avgProgress = statusComplete && scopedStatuses.length>0
    ? Math.round(scopedStatuses.reduce((sum, s) => sum + s.progress, 0) / scopedStatuses.length)
    : null;
  const atRiskDeals = statusComplete ? scopedStatuses.filter(s => s.daysSinceSignup > 7 && s.progress < 50).length : "Unavailable";
  const pendingDocsCount = statusComplete ? scopedStatuses.filter(s => s.docReadiness && s.docReadiness.score < 100).length : "Unavailable";

  if (dealsLoading) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="onboarding-loading">
        <div className="text-muted-foreground">Loading onboarding pipeline...</div>
      </div>
    );
  }
  if (dealsError) return <CrmDataState state="unavailable" message="Onboarding deal population unavailable; no empty pipeline conclusion." onRetry={()=>void retryDeals()}/>;

  return (
    <div className="space-y-6" data-testid="onboarding-page">
      {statusError && <CrmDataState state="unavailable" message="Onboarding status unavailable; deal population remains independently readable." onRetry={()=>void retryStatuses()}/>}
      {contactsError && <CrmDataState state="unavailable" message="Exact contact relationships unavailable. Names and assignments are not confirmed." onRetry={()=>void retryContacts()}/>}
      {contactsLoading && <CrmDataState state="loading" message="Reading exact onboarding contact relationships…"/>}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold" data-testid="text-onboarding-title">Onboarding Pipeline</h2>
          <p className="text-sm text-muted-foreground mt-1" data-testid="text-onboarding-stages-note">
            Stages: Contract Sent &rarr; Application &rarr; Underwriting &rarr; Approved &rarr; Terminal &rarr; Go-Live &rarr; Active
          </p>
        </div>
        <DashboardLink
          href="/dashboard/onboarding-kickoff"
          className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm hover:bg-accent hover:text-accent-foreground transition-colors shrink-0"
          data-testid="link-onboarding-kickoff"
        >
          <Rocket className="w-4 h-4" />
          Onboarding Kickoff
        </DashboardLink>
      </div>

      {user?.role === "admin" && <StaffMerchantPortalTest key={user.id} />}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="onboarding-summary-stats">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-total-onboarding">{totalDeals}</p>
              <p className="text-xs text-muted-foreground">Total Onboarding</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900 flex items-center justify-center shrink-0">
              <ArrowRight className="w-5 h-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-avg-progress">{avgProgress===null ? "Unavailable" : `${avgProgress}%`}</p>
              <p className="text-xs text-muted-foreground">Avg Progress</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-at-risk">{atRiskDeals}</p>
              <p className="text-xs text-muted-foreground">At Risk ({">"}7d, {"<"}50%)</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-pending-docs">{pendingDocsCount}</p>
              <p className="text-xs text-muted-foreground">Pending Docs</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <ScrollArea className="w-full" data-testid="onboarding-board">
        <div className="flex gap-4 pb-4" style={{ minWidth: `${ONBOARDING_STAGES.length * 280}px` }}>
          {ONBOARDING_STAGES.map((stage) => {
            const stageDeals = getDealsByStage(stage);
            const colorClass = STAGE_COLORS[stage] || "bg-gray-500";

            return (
              <div key={stage} className="w-[270px] flex-shrink-0" data-testid={`stage-column-${stage.replace(/[\s()\/]+/g, "-").toLowerCase()}`}>
                <div className={`${colorClass} text-white px-3 py-2 rounded-md mb-3 flex items-center justify-between gap-2`}>
                  <span className="text-sm font-semibold truncate">{stage}</span>
                  <Badge variant="secondary" className="text-xs no-default-hover-elevate no-default-active-elevate" data-testid={`badge-count-${stage.replace(/[\s()\/]+/g, "-").toLowerCase()}`}>
                    {stageDeals.length}
                  </Badge>
                </div>
                <div className="space-y-3 min-h-[200px]">
                  {stageDeals.map((deal) => {
                    const status = onboardingStatuses?.find(s => s.dealId === deal.id);
                    const cardContact = contactsMap.get(deal.contactId ?? 0);
                    const cardIdentity = getDealCardIdentity(deal, cardContact);
                    return (
                      <Card
                        key={deal.id}
                        className="cursor-pointer hover-elevate"
                        onClick={() => openDealDetail(deal)}
                        data-testid={`card-onboarding-deal-${deal.id}`}
                      >
                        <CardContent className="p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium text-sm" data-testid={`text-onboarding-contact-${deal.id}`}>
                              {cardIdentity.primary}
                            </div>
                            {status && (
                              <div className={`text-xs font-medium flex items-center gap-1 shrink-0 ${getDaysColor(status.daysSinceSignup)}`} data-testid={`text-days-since-${deal.id}`}>
                                <Timer className="w-3 h-3" />
                                {getDaysLabel(status.daysSinceSignup)}
                              </div>
                            )}
                          </div>
                          {cardIdentity.secondary && (
                            <div className="text-xs text-muted-foreground" data-testid={`text-onboarding-company-${deal.id}`}>
                              {cardIdentity.secondary}
                            </div>
                          )}
                          {deal.goLiveDate && (
                            <div className="text-xs text-muted-foreground" data-testid={`text-onboarding-golive-${deal.id}`}>
                              <Calendar className="w-3 h-3 inline-block mr-1" />
                              Go-Live: {new Date(deal.goLiveDate).toLocaleDateString()}
                            </div>
                          )}
                          {deal.offerPath && (
                            <Badge variant="outline" className="text-xs no-default-hover-elevate no-default-active-elevate" data-testid={`badge-onboarding-offer-${deal.id}`}>
                              {deal.offerPath}
                            </Badge>
                          )}
                          {status ? (
                            <div className="space-y-1.5 pt-1 border-t mt-2" data-testid={`onboarding-progress-${deal.id}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs text-muted-foreground">{status.progress}%</span>
                                {status.pendingTasks > 0 && (
                                  <Badge variant="outline" className="text-xs no-default-hover-elevate no-default-active-elevate">
                                    {status.pendingTasks} tasks
                                  </Badge>
                                )}
                              </div>
                              <Progress value={status.progress} className="h-1.5" />
                              <div className="text-xs text-muted-foreground flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                Next: {status.nextStep}
                              </div>
                              {status.docReadiness && status.docReadiness.score < 100 && (
                                <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400" data-testid={`doc-readiness-${deal.id}`}>
                                  <FileText className="w-3 h-3" />
                                  Docs: {status.docReadiness.score}%
                                  {!status.docReadiness.statement && <span className="text-[10px]">(stmt)</span>}
                                  {!status.docReadiness.voidedCheck && <span className="text-[10px]">(check)</span>}
                                  {!status.docReadiness.id && <span className="text-[10px]">(ID)</span>}
                                </div>
                              )}
                            </div>
                          ) : null}
                          <div className="flex items-center gap-1 flex-wrap mt-1">
                            {deal.mid ? (
                              <Badge
                                variant="outline"
                                className="text-xs font-mono text-green-700 dark:text-green-400 border-green-300 no-default-hover-elevate no-default-active-elevate"
                                data-testid={`badge-mid-${deal.id}`}
                              >
                                MID: {deal.mid}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-xs text-muted-foreground no-default-hover-elevate no-default-active-elevate"
                                data-testid={`badge-mid-pending-${deal.id}`}
                              >
                                MID Pending
                              </Badge>
                            )}
                            {deal.terminalStatus && (
                              <Badge
                                variant="outline"
                                className="text-xs no-default-hover-elevate no-default-active-elevate"
                                data-testid={`badge-terminal-${deal.id}`}
                              >
                                <Package className="w-3 h-3 mr-1" />
                                {deal.terminalStatus}
                              </Badge>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                  {stageDeals.length === 0 && (
                    <div className="text-xs text-muted-foreground text-center py-8">No deals</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {/* ── Detail edit dialog ─────────────────────────────────────────────── */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-md" data-testid="dialog-onboarding-detail">
          <DialogHeader>
            <DialogTitle>Onboarding Deal Details</DialogTitle>
          </DialogHeader>
          {selectedDeal && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Contact</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-contact">{getDealCardIdentity(selectedDeal, contactsMap.get(selectedDeal.contactId ?? 0)).primary}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Company</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-company">{contactsMap.get(selectedDeal.contactId ?? 0)?.companyName || "N/A"}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Pipeline</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-pipeline">{selectedDeal.pipeline}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Offer Path</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-offer">{selectedDeal.offerPath || "N/A"}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Created</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-created">
                    {selectedDeal.createdAt ? new Date(selectedDeal.createdAt).toLocaleDateString() : "N/A"}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground">Go-Live Date</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-golive">
                    {selectedDeal.goLiveDate ? new Date(selectedDeal.goLiveDate).toLocaleDateString() : "Not set"}
                  </div>
                </div>
              </div>

              {(() => {
                const status = onboardingStatuses?.find(s => s.dealId === selectedDeal.id);
                return status ? (
                  <>
                    <div className="border-t pt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-medium">Onboarding Progress</h4>
                        <span className={`text-xs font-medium ${getDaysColor(status.daysSinceSignup)}`}>
                          {getDaysLabel(status.daysSinceSignup)} since signup
                        </span>
                      </div>
                      <Progress value={status.progress} className="h-2" />
                      <div className="space-y-1">
                        {status.milestones.map((m, i) => (
                          <div key={i} className="flex items-center gap-2 text-sm" data-testid={`milestone-${i}`}>
                            {m.done ? (
                              <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                            ) : (
                              <Circle className="w-4 h-4 text-muted-foreground shrink-0" />
                            )}
                            <span className={m.done ? "text-muted-foreground line-through" : ""}>{m.name}</span>
                          </div>
                        ))}
                      </div>
                      <div className="text-sm bg-muted/50 p-2 rounded-md flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-primary shrink-0" />
                        <span>Next: {status.nextStep}</span>
                      </div>
                    </div>

                    {status.docReadiness && (
                      <div className="border-t pt-3 space-y-2">
                        <h4 className="text-sm font-medium">Document Readiness ({status.docReadiness.score}%)</h4>
                        <Progress value={status.docReadiness.score} className="h-1.5" />
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div className="flex items-center gap-2" data-testid="doc-statement-status">
                            {status.docReadiness.statement ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.statement ? "text-muted-foreground" : ""}>Statement</span>
                          </div>
                          <div className="flex items-center gap-2" data-testid="doc-check-status">
                            {status.docReadiness.voidedCheck ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.voidedCheck ? "text-muted-foreground" : ""}>Voided Check</span>
                          </div>
                          <div className="flex items-center gap-2" data-testid="doc-id-status">
                            {status.docReadiness.id ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.id ? "text-muted-foreground" : ""}>Government ID</span>
                          </div>
                          <div className="flex items-center gap-2" data-testid="doc-app-status">
                            {status.docReadiness.appCompleted ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.appCompleted ? "text-muted-foreground" : ""}>Application</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : null;
              })()}

              {selectedDeal.pipeline === "onboarding" && (
                <div className="border-t pt-3 space-y-3">
                  {detailOpen && <MerchantMilestones dealId={selectedDeal.id} />}
                  <h4 className="text-sm font-medium">Terminal & Shipping</h4>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-muted-foreground">Terminal</span>
                      <div className="font-medium" data-testid="text-terminal-recommendation">
                        {selectedDeal.terminalRecommendation || "Not set"}
                      </div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Status</span>
                      <div className="font-medium" data-testid="text-terminal-status">
                        {selectedDeal.terminalStatus || "Not ordered"}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Terminal Recommendation</Label>
                    <Select value={editTerminalRec} onValueChange={setEditTerminalRec}>
                      <SelectTrigger data-testid="select-terminal-recommendation">
                        <SelectValue placeholder="Select terminal" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Clover Flex">Clover Flex</SelectItem>
                        <SelectItem value="Clover Mini">Clover Mini</SelectItem>
                        <SelectItem value="Clover Station">Clover Station</SelectItem>
                        <SelectItem value="Dejavoo Z11">Dejavoo Z11</SelectItem>
                        <SelectItem value="PAX A920">PAX A920</SelectItem>
                        <SelectItem value="Virtual Terminal">Virtual Terminal</SelectItem>
                        <SelectItem value="Gateway Only">Gateway Only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Shipping Status</Label>
                    <Select value={editTerminalStatus} onValueChange={setEditTerminalStatus}>
                      <SelectTrigger data-testid="select-terminal-status">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Not Ordered">Not Ordered</SelectItem>
                        <SelectItem value="Ordered">Ordered</SelectItem>
                        <SelectItem value="Shipped">Shipped</SelectItem>
                        <SelectItem value="In Transit">In Transit</SelectItem>
                        <SelectItem value="Delivered">Delivered</SelectItem>
                        <SelectItem value="Installed">Installed</SelectItem>
                        <SelectItem value="N/A - Virtual">N/A - Virtual</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Stage</Label>
                <Select value={editStage} onValueChange={setEditStage}>
                  <SelectTrigger data-testid="select-onboarding-edit-stage">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ONBOARDING_STAGES.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isGoLiveStage(editStage) && editStage !== selectedDeal.stage && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-1">
                    <ShieldAlert className="w-3 h-3 shrink-0" />
                    A pre-flight check will run before saving this stage change.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Go-Live Date</Label>
                <Input
                  type="datetime-local"
                  value={editGoLiveDate}
                  onChange={(e) => setEditGoLiveDate(e.target.value)}
                  data-testid="input-onboarding-edit-golive"
                />
              </div>

              <div className="space-y-2">
                <Label>Notes</Label>
                <Textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add notes..."
                  data-testid="input-onboarding-edit-notes"
                />
              </div>

              {/* Resend portal invitation */}
              {(user?.role === "admin" || user?.role === "manager") && <ResendInviteButton key={selectedDeal.id} dealId={selectedDeal.id} />}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDetailOpen(false)} data-testid="button-onboarding-cancel-edit">
                  Cancel
                </Button>
                <Button
                  onClick={handleUpdateDeal}
                  disabled={updateDealMutation.isPending || preflightLoading}
                  data-testid="button-onboarding-save-deal"
                >
                  {preflightLoading ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Checking…</>
                  ) : updateDealMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Go-Live Pre-flight Dialog ──────────────────────────────────────── */}
      <Dialog open={preflightOpen} onOpenChange={(open) => { if (!open) handlePreflightCancel(); }}>
        <DialogContent className="max-w-md" data-testid="dialog-golive-preflight">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {preflightData?.ready ? (
                <ShieldCheck className="w-5 h-5 text-green-500" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-amber-500" />
              )}
              Go-Live Pre-flight Check
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              Moving to <strong>{pendingStage}</strong> requires all prerequisites to be satisfied.
            </p>

            {preflightError ? (
              <div className="space-y-3" data-testid="preflight-fetch-error">
                <div className="flex items-start gap-2 text-sm p-3 rounded-md bg-red-50 dark:bg-red-950/30">
                  <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-red-700 dark:text-red-300 font-medium">Unable to load readiness data</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The server could not be reached. Check your connection and try again.
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={preflightLoading}
                  data-testid="button-preflight-retry"
                  onClick={async () => {
                    if (!selectedDeal) return;
                    setPreflightLoading(true);
                    setPreflightError(false);
                    const { data, error } = await fetchPreflight(selectedDeal);
                    setPreflightLoading(false);
                    setPreflightData(data);
                    setPreflightError(error);
                  }}
                >
                  {preflightLoading ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />Retrying…</> : "Retry"}
                </Button>
              </div>
            ) : preflightData ? (
              <div className="space-y-2" data-testid="preflight-checklist">
                {preflightData.checks.map((check) => (
                  <div
                    key={check.key}
                    className={`flex items-start gap-2 text-sm p-2 rounded-md ${
                      check.passed
                        ? "bg-green-50 dark:bg-green-950/30"
                        : "bg-red-50 dark:bg-red-950/30"
                    }`}
                    data-testid={`preflight-check-${check.key}`}
                  >
                    {check.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className={check.passed ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300 font-medium"}>
                        {check.label}
                      </span>
                      {check.detail && (
                        <span className="text-xs text-muted-foreground ml-2">({check.detail})</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Running checks…
              </div>
            )}

            {/* Override section — admin/manager only, only when there are failures */}
            {preflightData && !preflightData.ready && isManagerOrAdmin && (
              <div className="border-t pt-3 space-y-2" data-testid="preflight-override-section">
                <Label className="text-amber-600 dark:text-amber-400 text-xs font-semibold uppercase tracking-wide">
                  Admin Override
                </Label>
                <p className="text-xs text-muted-foreground">
                  As an admin/manager you can override this gate. A reason is required and will be recorded in the audit log.
                </p>
                <Textarea
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Reason for override (required)…"
                  className="text-sm"
                  rows={3}
                  data-testid="input-override-reason"
                />
              </div>
            )}

            {preflightData && !preflightData.ready && !isManagerOrAdmin && (
              <p className="text-sm text-red-600 dark:text-red-400 font-medium" data-testid="preflight-blocked-message">
                This transition is blocked. Contact an admin or manager to proceed.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={handlePreflightCancel} data-testid="button-preflight-cancel">
                Cancel
              </Button>
              {preflightData && (preflightData.ready || isManagerOrAdmin) && (
                <Button
                  onClick={handlePreflightConfirm}
                  disabled={
                    updateDealMutation.isPending ||
                    (!preflightData.ready && isManagerOrAdmin && !overrideReason.trim())
                  }
                  variant={preflightData.ready ? "default" : "destructive"}
                  data-testid="button-preflight-confirm"
                >
                  {updateDealMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</>
                  ) : preflightData.ready ? (
                    "Confirm Go-Live"
                  ) : (
                    "Override & Save"
                  )}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface GoLiveReadiness {
  ready: boolean;
  checks: GoLiveCheck[];
  missing: string[];
}

const GO_LIVE_GATE_STAGES = [
  "Go-Live Scheduled",
  "Live (First Batch)",
  "Active (7 Days)",
  "Active (30 Days)",
] as const;
