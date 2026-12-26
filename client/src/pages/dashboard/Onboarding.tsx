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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar, Sparkles, Loader2, Package, CheckCircle2, Circle, Clock, AlertTriangle, FileText, Users, ArrowRight, Timer, Mail, ShieldCheck, ShieldAlert, Rocket } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { MerchantHandoffReview } from "@/components/crm/MerchantHandoffReview";
import { useToast } from "@/hooks/use-toast";
import { plainError } from "@/lib/report-error";
import { businessInputToInstant, instantToBusinessInput } from "@shared/business-time";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import type { Deal, Contact } from "@shared/schema";
import { ONBOARDING_STAGES } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { mayDiscard } from "@/lib/discard-changes";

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
      toast({ title: "Invitation not sent", description: plainError(err), variant: "destructive" });
    },
  });

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-sm font-medium">Merchant portal access</p>
      <p className="text-sm text-muted-foreground" role="status">
        {status.isPending ? "Checking invitation status…" :
          status.isError ? "The invitation could not be checked." :
          status.data?.activated ? "The merchant has set up their Liberty login." :
          status.data?.lastSentAt ? "Waiting for the merchant to activate their account." :
          "No invitation has been sent."}
      </p>
      {status.data?.lastSentAt && (
        <p className="text-xs text-muted-foreground">Last sent{" "}
          <time dateTime={status.data.lastSentAt}>{formatBusinessDateTime(status.data.lastSentAt)}</time>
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
          {status.data?.lastSentAt ? "Send the invitation again" : "Send portal invitation"}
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
    onError: (err: Error) => toast({ title: "The test login was not changed", description: plainError(err), variant: "destructive" }),
  });
  async function copyActivationLink() {
    if (!activationPath) return;
    try {
      await navigator.clipboard.writeText(new URL(activationPath, window.location.origin).href);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "The link was not copied. Try again.", variant: "destructive" });
    }
  }
  const state = status.data?.state;
  const testOpen = state === "pending" || state === "activated" || state === "expired";
  return (
    <details className="rounded-lg border bg-card px-4" data-testid="staff-merchant-portal-test">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Try the merchant portal yourself (admin only)</summary>
      <div className="space-y-3 pb-4">
        <p className="text-sm text-muted-foreground">
          Makes a private link to a test login that no merchant can see. Open it in a private browser window.
        </p>
        <p className="text-sm" role="status">
          {status.isPending ? "Checking…" : status.isError ? "The test login could not be checked." :
            state === "activated" ? "The test login is in use." :
            state === "pending" ? "Waiting for you to open the link. It works for 30 minutes." :
            state === "expired" ? "The link has expired." :
            state === "closed" ? "The test login is closed." : "There is no test login yet."}
        </p>
        <div className="flex flex-wrap gap-2">
          {status.isError && <Button variant="outline" className="min-h-11" onClick={() => void status.refetch()}>Try again</Button>}
          {state !== "activated" && <Button variant="outline" className="min-h-11" disabled={status.isPending || status.isError || action.isPending}
            onClick={() => action.mutate("issue")}>
            {state === "pending" ? "Make a new link" : "Make a test link"}
          </Button>}
          {activationPath && state === "pending" && <Button className="min-h-11" onClick={() => void copyActivationLink()}>
            Copy the link
          </Button>}
          {testOpen && <Button variant="outline" className="min-h-11" disabled={action.isPending} onClick={() => action.mutate("close")}>
            Close the test login
          </Button>}
        </div>
      </div>
    </details>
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
  const status: Record<string, string> = { complete: "Done", pending: "Not started", in_progress: "In progress", blocked: "Needs attention" };
  const rows = record ? [
    { label: "Underwriting approval", step: record.approval, evidence: status[record.approval.state] },
    { label: "Merchant ID", evidence: record.merchantIdAssigned ? "Assigned" : "Not assigned yet" },
    { label: "Equipment and setup", step: record.equipment, evidence: status[record.equipment.state] },
    { label: "First sale", evidence: record.firstObservedTransactionDate
      ? merchantDate.format(new Date(`${record.firstObservedTransactionDate}T12:00:00Z`)) : "Not reported by the processor yet" },
    { label: "First batch", step: record.firstBatch, evidence: status[record.firstBatch.state] },
    { label: "First funding", evidence: "Not tracked here. Confirm it with the processor." },
  ] : [];
  return <section aria-label="Merchant milestones" className="overflow-hidden rounded-lg border bg-card">
    <h4 className="border-b px-4 py-3 text-sm font-semibold">Merchant milestones</h4>
    {milestones.isPending && <p className="p-4 text-sm" role="status">Loading milestones…</p>}
    {milestones.isError && <p className="flex flex-wrap items-center gap-2 p-4 text-sm" role="alert">Milestones could not be loaded. <Button size="sm" variant="outline" onClick={() => void milestones.refetch()}>Retry</Button></p>}
    {record && <dl className="divide-y px-4">
      {rows.map(row => <div key={row.label} className="grid gap-1 py-2.5 text-sm sm:grid-cols-2">
        <dt className="font-medium">{row.label}</dt>
        <dd>
          <p className={row.step?.state === "blocked" ? "font-semibold text-destructive" : ""}>{row.evidence ?? "Not recorded"}</p>
          <p className="break-all text-xs text-muted-foreground">{row.step?.owner ?? record.owner ?? "No owner"}{row.step?.due && `, due ${merchantDate.format(new Date(row.step.due))}`}</p>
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
      toast({ title: "Changes saved" });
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
          readbackMessage = ` The stage is still ${authoritativeDeal.stage}.`;
        } catch {
          readbackMessage = " Refresh the page to check the current stage.";
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Changes not saved", description: `${plainError(err)}${readbackMessage}`, variant: "destructive" });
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

  // The field shows and takes Eastern time. An untouched date is not sent back.
  const goLiveChanged = !!selectedDeal && !!editGoLiveDate && editGoLiveDate !== instantToBusinessInput(selectedDeal.goLiveDate);
  const goLiveInstant = editGoLiveDate ? businessInputToInstant(editGoLiveDate) : null;

  const buildUpdatePayload = (overrideReasonStr?: string): Record<string, unknown> | null => {
    if (!selectedDeal) return null;
    const updates: Record<string, unknown> = {};
    if (editStage && editStage !== selectedDeal.stage) updates.stage = editStage;
    if (editNotes !== (selectedDeal.notes || "")) updates.notes = editNotes;
    if (goLiveChanged && goLiveInstant) updates.goLiveDate = goLiveInstant.toISOString();
    if (editTerminalRec !== (selectedDeal.terminalRecommendation || "")) updates.terminalRecommendation = editTerminalRec;
    if (editTerminalStatus !== (selectedDeal.terminalStatus || "")) updates.terminalStatus = editTerminalStatus;
    if (overrideReasonStr) updates.overrideReason = overrideReasonStr;
    return updates;
  };

  const hasEdits = () => goLiveChanged || Object.keys(buildUpdatePayload() ?? {}).length > 0;

  const handleUpdateDeal = async () => {
    if (!selectedDeal) return;

    // Validate go-live date if one was entered
    if (goLiveChanged) {
      if (!goLiveInstant || goLiveInstant <= new Date()) {
        toast({ title: "Check the go-live date", description: "Choose a date and time in the future.", variant: "destructive" });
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
    setEditGoLiveDate(instantToBusinessInput(deal.goLiveDate));
    setEditTerminalRec(deal.terminalRecommendation || "");
    setEditTerminalStatus(deal.terminalStatus || "");
    setDetailOpen(true);
  };

  const getDealsByStage = (stage: string) => deals?.filter((d) => (d.stage || "No stage") === stage) || [];
  // A deal in a stage outside the standard list still gets its own column, so none drops out of view.
  const columns: string[] = [...new Set((deals ?? []).map(d => d.stage || "No stage"))].filter(s => !(ONBOARDING_STAGES as readonly string[]).includes(s)).concat(ONBOARDING_STAGES);

  const totalDeals = deals?.length || 0;
  const dealIds=new Set((deals ?? []).map(deal=>deal.id));
  const scopedStatuses=onboardingStatuses?.filter(status=>dealIds.has(status.dealId));
  const statusComplete=!statusError && !!scopedStatuses && scopedStatuses.length===dealIds.size;
  const avgProgress = statusComplete && scopedStatuses.length>0
    ? Math.round(scopedStatuses.reduce((sum, s) => sum + s.progress, 0) / scopedStatuses.length)
    : null;
  const atRiskDeals = statusComplete ? scopedStatuses.filter(s => s.daysSinceSignup > 7 && s.progress < 50).length : "—";
  const pendingDocsCount = statusComplete ? scopedStatuses.filter(s => s.docReadiness && s.docReadiness.score < 100).length : "—";

  if (dealsLoading) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="onboarding-loading">
        <div className="text-muted-foreground">Loading onboarding…</div>
      </div>
    );
  }
  if (dealsError) return <CrmDataState state="unavailable" message="Onboarding could not be loaded." onRetry={()=>void retryDeals()}/>;

  return (
    <div className="space-y-4" data-testid="onboarding-page">
      <MerchantHandoffReview />
      {statusError && <CrmDataState state="unavailable" message="Progress could not be loaded. The merchants below are still correct." onRetry={()=>void retryStatuses()}/>}
      {contactsError && <CrmDataState state="unavailable" message="Contact names could not be loaded." onRetry={()=>void retryContacts()}/>}
      {contactsLoading && <CrmDataState state="loading" message="Loading contact names…"/>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold" data-testid="text-onboarding-title">Merchants in onboarding</h2>
        <DashboardLink
          href="/dashboard/onboarding-kickoff"
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm hover:bg-accent hover:text-accent-foreground transition-colors shrink-0"
          data-testid="link-onboarding-kickoff"
        >
          <Rocket className="w-4 h-4" />
          New onboarding
        </DashboardLink>
      </div>

      <MerchantStatLine label="Onboarding totals" testId="onboarding-summary-stats" items={[
        { label: "in onboarding", value: totalDeals, testId: "text-total-onboarding" },
        { label: "average progress", value: avgProgress === null ? "—" : `${avgProgress}%`, testId: "text-avg-progress" },
        { label: "over a week and under half done", value: atRiskDeals, testId: "text-at-risk" },
        { label: "missing documents", value: pendingDocsCount, testId: "text-pending-docs" },
      ]} />

      <div className="md:overflow-x-auto" data-testid="onboarding-board" role="region" aria-label="Onboarding stages" tabIndex={0}>
        <div className="flex flex-col gap-4 md:w-max md:flex-row md:pb-4">
          {columns.map((stage) => {
            const stageDeals = getDealsByStage(stage);
            return (
              <section key={stage} aria-label={stage} className={`md:w-[270px] md:flex-shrink-0 ${stageDeals.length ? "" : "hidden md:block"}`} data-testid={`stage-column-${stage.replace(/[\s()\/]+/g, "-").toLowerCase()}`}>
                <h3 className="mb-3 flex items-center justify-between gap-2 border-b-2 border-primary pb-2 text-sm font-semibold">
                  <span className="truncate" title={stage}>{stage}</span>
                  <Badge variant="secondary" data-testid={`badge-count-${stage.replace(/[\s()\/]+/g, "-").toLowerCase()}`}>{stageDeals.length}</Badge>
                </h3>
                <div className="space-y-3">
                  {stageDeals.map((deal) => {
                    const status = onboardingStatuses?.find(s => s.dealId === deal.id);
                    const cardIdentity = getDealCardIdentity(deal, contactsMap.get(deal.contactId ?? 0));
                    const docs = status?.docReadiness;
                    const missing = docs ? [!docs.statement && "statement", !docs.voidedCheck && "voided check", !docs.id && "ID", !docs.appCompleted && "application"].filter(Boolean) : [];
                    return (
                      <button type="button" key={deal.id} onClick={() => openDealDetail(deal)} data-testid={`card-onboarding-deal-${deal.id}`}
                        className="block w-full space-y-1.5 rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/40">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 font-medium" data-testid={`text-onboarding-contact-${deal.id}`}>{cardIdentity.primary}</span>
                          {status && <span className="shrink-0 text-xs text-muted-foreground" data-testid={`text-days-since-${deal.id}`}>{getDaysLabel(status.daysSinceSignup)}</span>}
                        </span>
                        {cardIdentity.secondary && <span className="block truncate text-xs text-muted-foreground" data-testid={`text-onboarding-company-${deal.id}`}>{cardIdentity.secondary}</span>}
                        {deal.goLiveDate && <span className="block text-xs text-muted-foreground" data-testid={`text-onboarding-golive-${deal.id}`}>Go-live {formatBusinessDate(deal.goLiveDate)}</span>}
                        {status && <span className="block space-y-1.5" data-testid={`onboarding-progress-${deal.id}`}>
                          <Progress value={status.progress} className="h-1.5" aria-label={`${status.progress}% done`} />
                          <span className="block text-xs">{status.progress}% done. Next: {status.nextStep}</span>
                          {missing.length > 0 && <span className="block text-xs text-amber-600 dark:text-amber-400" data-testid={`doc-readiness-${deal.id}`}>Missing {missing.join(", ")}</span>}
                          {status.pendingTasks > 0 && <span className="block text-xs text-muted-foreground">{plural(status.pendingTasks, "open task")}</span>}
                        </span>}
                        <span className="block text-xs text-muted-foreground" data-testid={deal.mid ? `badge-mid-${deal.id}` : `badge-mid-pending-${deal.id}`}>{deal.mid ? `Merchant ID ${deal.mid}` : "No merchant ID yet"}{deal.terminalStatus ? `, terminal ${deal.terminalStatus.toLowerCase()}` : ""}</span>
                      </button>
                    );
                  })}
                  {stageDeals.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">None</p>}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      {totalDeals === 0 && <p className="text-sm text-muted-foreground">No merchants are in onboarding. Use New onboarding to start one from a won deal.</p>}
      {user?.role === "admin" && <StaffMerchantPortalTest key={user.id} />}

      {/* ── Detail edit dialog ─────────────────────────────────────────────── */}
      <Dialog open={detailOpen && !preflightOpen} onOpenChange={(open) => { if (open || mayDiscard(hasEdits())) setDetailOpen(open); }}>
        <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0" data-testid="dialog-onboarding-detail">
          <DialogHeader className="border-b p-4 pr-12">
            <DialogTitle>{selectedDeal ? getDealCardIdentity(selectedDeal, contactsMap.get(selectedDeal.contactId ?? 0)).primary : "Onboarding"}</DialogTitle>
          </DialogHeader>
          {selectedDeal && (<>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Contact</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-contact">{[contactsMap.get(selectedDeal.contactId ?? 0)?.firstName, contactsMap.get(selectedDeal.contactId ?? 0)?.lastName].filter(Boolean).join(" ") || getDealCardIdentity(selectedDeal, contactsMap.get(selectedDeal.contactId ?? 0)).primary}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Company</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-company">{contactsMap.get(selectedDeal.contactId ?? 0)?.companyName || "Not recorded"}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Offer</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-offer">{selectedDeal.offerPath || "Not recorded"}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Created</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-created">
                    {formatBusinessDate(selectedDeal.createdAt)}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground">Go-live date</span>
                  <div className="font-medium" data-testid="text-onboarding-detail-golive">
                    {formatBusinessDate(selectedDeal.goLiveDate, "Not set")}
                  </div>
                </div>
              </div>

              {(() => {
                const status = onboardingStatuses?.find(s => s.dealId === selectedDeal.id);
                return status ? (
                  <>
                    <div className="border-t pt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-medium">Progress</h4>
                        <span className={`text-xs font-medium ${getDaysColor(status.daysSinceSignup)}`}>
                          {getDaysLabel(status.daysSinceSignup)} since signup
                        </span>
                      </div>
                      <Progress label="Onboarding done" value={status.progress} className="h-2" />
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
                        <h4 className="text-sm font-medium">Documents ({status.docReadiness.score}%)</h4>
                        <Progress label="Documents received" value={status.docReadiness.score} className="h-1.5" />
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div className="flex items-center gap-2" data-testid="doc-statement-status">
                            {status.docReadiness.statement ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.statement ? "text-muted-foreground" : ""}>Statement</span>
                          </div>
                          <div className="flex items-center gap-2" data-testid="doc-check-status">
                            {status.docReadiness.voidedCheck ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                            <span className={status.docReadiness.voidedCheck ? "text-muted-foreground" : ""}>Voided check</span>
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
                  <h4 className="text-sm font-medium">Terminal and shipping</h4>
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
                    <Label htmlFor="onboarding-terminal">Recommended terminal</Label>
                    <Select value={editTerminalRec} onValueChange={setEditTerminalRec}>
                      <SelectTrigger id="onboarding-terminal" data-testid="select-terminal-recommendation">
                        <SelectValue placeholder="Choose a terminal" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Clover Flex">Clover Flex</SelectItem>
                        <SelectItem value="Clover Mini">Clover Mini</SelectItem>
                        <SelectItem value="Clover Station">Clover Station</SelectItem>
                        <SelectItem value="Dejavoo Z11">Dejavoo Z11</SelectItem>
                        <SelectItem value="PAX A920">PAX A920</SelectItem>
                        <SelectItem value="Virtual Terminal">Virtual terminal</SelectItem>
                        <SelectItem value="Gateway Only">Gateway only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="onboarding-shipping">Shipping status</Label>
                    <Select value={editTerminalStatus} onValueChange={setEditTerminalStatus}>
                      <SelectTrigger id="onboarding-shipping" data-testid="select-terminal-status">
                        <SelectValue placeholder="Choose a status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Not Ordered">Not ordered</SelectItem>
                        <SelectItem value="Ordered">Ordered</SelectItem>
                        <SelectItem value="Shipped">Shipped</SelectItem>
                        <SelectItem value="In Transit">In transit</SelectItem>
                        <SelectItem value="Delivered">Delivered</SelectItem>
                        <SelectItem value="Installed">Installed</SelectItem>
                        <SelectItem value="N/A - Virtual">Not needed (virtual)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="onboarding-stage">Stage</Label>
                <Select value={editStage} onValueChange={setEditStage}>
                  <SelectTrigger id="onboarding-stage" data-testid="select-onboarding-edit-stage">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {columns.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isGoLiveStage(editStage) && editStage !== selectedDeal.stage && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-1">
                    <ShieldAlert className="w-3 h-3 shrink-0" />
                    Liberty checks that everything is ready before this stage is saved.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="onboarding-golive">Go-live date (Eastern time)</Label>
                <Input
                  id="onboarding-golive"
                  type="datetime-local"
                  value={editGoLiveDate}
                  onChange={(e) => setEditGoLiveDate(e.target.value)}
                  data-testid="input-onboarding-edit-golive"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="onboarding-notes">Notes</Label>
                <Textarea
                  id="onboarding-notes"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  data-testid="input-onboarding-edit-notes"
                />
              </div>

              {/* Resend portal invitation */}
              {(user?.role === "admin" || user?.role === "manager") && <ResendInviteButton key={selectedDeal.id} dealId={selectedDeal.id} />}

            </div>
              <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Button variant="outline" onClick={() => { if (mayDiscard(hasEdits())) setDetailOpen(false); }} data-testid="button-onboarding-cancel-edit">
                  Cancel
                </Button>
                <Button
                  onClick={handleUpdateDeal}
                  disabled={updateDealMutation.isPending || preflightLoading}
                  data-testid="button-onboarding-save-deal"
                >
                  {preflightLoading ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Checking…</>
                  ) : updateDealMutation.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
          </>)}
        </DialogContent>
      </Dialog>

      {/* ── Go-Live Pre-flight Dialog ──────────────────────────────────────── */}
      <Dialog open={preflightOpen} onOpenChange={(open) => { if (!open) handlePreflightCancel(); }}>
        <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-0 p-0" data-testid="dialog-golive-preflight">
          <DialogHeader className="border-b p-4 pr-12">
            <DialogTitle className="flex items-center gap-2">
              {preflightData?.ready ? (
                <ShieldCheck className="w-5 h-5 text-green-500" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-amber-500" />
              )}
              Ready to go live?
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-sm text-muted-foreground">
              Every item below should be done before moving to <strong>{pendingStage}</strong>.
            </p>

            {preflightError ? (
              <div className="space-y-3" data-testid="preflight-fetch-error">
                <div className="flex items-start gap-2 text-sm p-3 rounded-md bg-red-50 dark:bg-red-950/30">
                  <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-red-700 dark:text-red-300 font-medium">The checks could not be loaded</p>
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
                Checking…
              </div>
            )}

            {/* Override section — admin/manager only, only when there are failures */}
            {preflightData && !preflightData.ready && isManagerOrAdmin && (
              <div className="border-t pt-3 space-y-2" data-testid="preflight-override-section">
                <Label htmlFor="override-reason">
                  Reason for saving anyway
                </Label>
                <p className="text-xs text-muted-foreground">
                  You can still save this stage with items missing. The reason is kept with the deal.
                </p>
                <Textarea
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  id="override-reason"
                  rows={3}
                  data-testid="input-override-reason"
                />
              </div>
            )}

            {preflightData && !preflightData.ready && !isManagerOrAdmin && (
              <p className="text-sm text-red-600 dark:text-red-400 font-medium" data-testid="preflight-blocked-message">
                Finish the missing items first, or ask a manager to approve the change.
              </p>
            )}

          </div>
            <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
                    "Save stage"
                  ) : (
                    "Save anyway"
                  )}
                </Button>
              )}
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
