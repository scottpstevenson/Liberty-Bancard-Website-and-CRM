import { LEAD_SCORES, leadNextStep } from "@/lib/lead-next-step";
import { contentWorkspaceState } from "@/lib/crm-destination-state";
import { useSearch } from "wouter";
import { ApiRequestError, humanErrorMessage, toReadableText } from "@/lib/api-error";
import { Link as DashboardLink } from "wouter";
import {RecordChangeActions} from "@/components/crm/RecordChangeActions";
import {useReviewTarget} from "@/hooks/use-review-target";
import { useState, useEffect } from "react";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { channelLabel } from "@/lib/outreach-labels";
import { ContentWorkspaceEntrance } from "@/components/dashboard/ContentWorkspace";
import { useAuth } from "@/hooks/use-auth";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useCatalogReadiness } from "@/hooks/use-catalog-readiness";
import { EmailLaneStates } from "@/components/crm/EmailLaneStates";
import { campaignLaneStates, campaignNextStep } from "@/lib/email-lane-states";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Send, Plus, Play, Pause, Trash2, Mail, Clock, Pencil, Eye, Users, List, AlertTriangle, X } from "lucide-react";
import { CampaignDraftSettings } from "@/components/communications/CampaignDraftSettings";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { countText, plainLabel } from "@/lib/plain-label";
import { formatAge, plural } from "@shared/crm-format";
import EmailPreviewModal, { EmailPreviewContent } from "@/components/EmailPreviewModal";
import ReadinessIntelligencePanel from "@/components/ReadinessIntelligencePanel";
import type { Campaign, CampaignStep, ProspectList } from "@shared/schema";
import { SFP_CONTACT_VERTICAL_IDS } from "@shared/contact-vertical-taxonomy";

// Current approved taxonomy from its existing owner (stable IDs). Legacy labels already saved on a
// campaign stay visible read-only and are never rewritten in bulk.
const CANONICAL_VERTICALS: readonly string[] = SFP_CONTACT_VERTICAL_IDS;

const campaignFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  targetListId: z.coerce.number<string | number>().optional(),
  targetVerticals: z.array(z.string()).optional(),
  targetScores: z.array(z.string()).optional(),
  aiPersonalization: z.boolean().optional(),
  dailySendLimit: z.coerce.number<string | number>().min(1).optional(),
  readinessThreshold: z.coerce.number<string | number>().min(0).max(100).optional().nullable(),
});

type CampaignFormData = z.infer<typeof campaignFormSchema>;

const stepFormSchema = z.object({
  stepOrder: z.coerce.number<string | number>().min(1, "Step order is required"),
  stepType: z.string().min(1, "Step type is required"),
  delayDays: z.coerce.number<string | number>().min(0).optional(),
  subject: z.string().optional(),
  bodyTemplate: z.string().optional(),
  channel: z.string().optional(),
});

type StepFormData = z.infer<typeof stepFormSchema>;

function isMeaningfulBody(html: string): boolean {
  if (!html) return false;
  const normalised = html
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalised) return false;
  const EMPTY_SHELLS = /^(\s*<p(\s[^>]*)?>(\s|<br\s*\/?>)*<\/p>\s*)*$/i;
  return !EMPTY_SHELLS.test(normalised);
}

function getStatusBadgeClass(status: string | null | undefined) {
  switch (status) {
    case "active":
      return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800";
    case "paused":
      return "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:border-yellow-800";
    case "completed":
      return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800";
    case "draft":
    default:
      return "bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-900/30 dark:text-gray-300 dark:border-gray-800";
  }
}

type AudiencePreviewResult = {
  eligibleCount: number;
  sampleContacts: Array<{ id: number; name: string; email: string; vertical: string | null }>;
  totalInVerticals: number;
  blockedCount: number;
  blockReasons: Record<string, unknown>;
  // Phase 2: 4-category breakdown
  excludedByReadiness?: number;
  readinessSubReasons?: { null_score: number; stale_score: number; below_threshold: number };
  blockedByContactability?: number;
  alreadyQueued?: number;
  queueable?: number;
  readinessThreshold?: number | null;
  readinessModelVersionUsed?: number;
};

type PreviewPollResponse = {
  status: "idle" | "running" | "done" | "error" | "interrupted";
  previewId?: number;
  result?: AudiencePreviewResult;
  error?: string;
};

/** canEdit is false for a manager looking at a campaign someone else made: they read it and change nothing. */
type ListedCampaign = Campaign & { canEdit?: boolean };

function CampaignDetail({ campaign, currentPackage = false }: { campaign: ListedCampaign; currentPackage?: boolean }) {
  const { toast } = useToast();
  const [showStepForm, setShowStepForm] = useState(false);
  const [editingStep, setEditingStep] = useState<CampaignStep | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editBodyTemplate, setEditBodyTemplate] = useState("");
  const [editDelayDays, setEditDelayDays] = useState(0);
  const [editBodyTab, setEditBodyTab] = useState<"write" | "preview">("write");
  const [previewStep, setPreviewStep] = useState<CampaignStep | null>(null);
  const [showQueueConfirm, setShowQueueConfirm] = useState(false);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const viewOnly = campaign.canEdit === false;
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [trashStep, setTrashStep] = useState<CampaignStep | null>(null);
  const stepsLocked = currentPackage || campaign.status !== "draft";
  const stepsLockedReason = currentPackage ? "Edit this in the content workspace above" : "Only a draft campaign can be edited";
  const [approveConfirmText, setApproveConfirmText] = useState("");
  const REQUIRED_APPROVE_CONFIRM = "APPROVE CAMPAIGN LAUNCH";

  useEffect(() => {
    if (!editingStep) return;
    setEditBodyTab(isMeaningfulBody(editingStep.bodyTemplate ?? "") ? "preview" : "write");
  }, [editingStep?.id]);

  const { data: steps, isLoading: stepsLoading, isError: stepsFailed, error: stepsError, refetch: retrySteps, isFetching: stepsFetching } = useCrmQuery<CampaignStep[]>({
    queryKey: ["/api/campaigns", campaign.id, "steps"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/campaigns/${campaign.id}/steps`, { credentials: "include", signal });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
  });

  const { data: approvalStatus } = useCrmQuery<{ approved: boolean; contentRevision: number; approvedRevision: number | null }>({
    queryKey: ["/api/campaigns", campaign.id, "approval"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/campaigns/${campaign.id}/approval`, { credentials: "include", signal });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
    enabled: campaign.status === "draft" || campaign.status === "paused",
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/campaigns/${campaign.id}/approve`, { confirm: approveConfirmText });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "approval"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      setShowApproveDialog(false);
      setApproveConfirmText("");
      toast({ title: "Campaign approved for launch" });
    },
    onError: (err: Error) => {
      toast({ title: "Campaign not approved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const stepForm = useForm<z.input<typeof stepFormSchema>, unknown, StepFormData>({
    resolver: zodResolver(stepFormSchema),
    defaultValues: {
      stepOrder: (steps?.length || 0) + 1,
      stepType: "initial_outreach",
      delayDays: 0,
      subject: "",
      bodyTemplate: "",
      channel: "email",
    },
  });

  const addStepMutation = useMutation({
    mutationFn: async (data: StepFormData) => {
      await apiRequest("POST", `/api/campaigns/${campaign.id}/steps`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "steps"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "approval"] });
      toast({ title: "Step added" });
      setShowStepForm(false);
      stepForm.reset({ stepOrder: (steps?.length || 0) + 2, stepType: "initial_outreach", delayDays: 0, subject: "", bodyTemplate: "", channel: "email" });
    },
    onError: (err: Error) => {
      toast({ title: "Step not added", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const deleteStepMutation = useMutation({
    mutationFn: async (stepId: number) => {
      await apiRequest("DELETE", `/api/campaign-steps/${stepId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "steps"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "approval"] });
      setTrashStep(null);
      toast({ title: "Step moved to Trash" });
    },
    onError: (err: Error) => {
      toast({ title: "Step not deleted", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const updateStepMutation = useMutation({
    mutationFn: async ({ stepId, subject, bodyTemplate, delayDays }: { stepId: number; subject: string; bodyTemplate: string; delayDays: number }) => {
      await apiRequest("PUT", `/api/campaign-steps/${stepId}`, { subject, bodyTemplate, delayDays });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "steps"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "approval"] });
      toast({ title: "Step saved" });
      setEditingStep(null);
    },
    onError: (err: Error) => {
      toast({ title: "Step not saved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const isCrmMode = !campaign.targetListId && (campaign.targetVerticals?.length ?? 0) > 0;

  // Async audience preview — POST to start, GET to poll.
  // Polling runs every 2s while status === "running"; stops when done or error.
  const { data: previewPoll } = useCrmQuery<PreviewPollResponse>({
    queryKey: ["/api/campaigns", campaign.id, "audience-preview"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/campaigns/${campaign.id}/audience-preview`, { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
    enabled: isCrmMode && !viewOnly,
    refetchInterval: (query) => {
      const status = (query.state.data as PreviewPollResponse | undefined)?.status;
      return status === "running" ? 2000 : false;
    },
    staleTime: Infinity,
  });

  const startPreviewMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/campaigns/${campaign.id}/audience-preview`);
      return res.json() as Promise<PreviewPollResponse>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns", campaign.id, "audience-preview"] });
    },
    onError: (err: Error) => {
      toast({ title: "Audience not counted", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  // Convenience aliases for readability in JSX below.
  const previewStatus = previewPoll?.status ?? "idle";
  const audiencePreview = previewStatus === "done" ? previewPoll?.result : undefined;
  const previewRunning = previewStatus === "running" || startPreviewMutation.isPending;

  // previewId is captured when startPreviewMutation succeeds or when the polling
  // query returns a completed preview. It is required by the queue endpoint.
  const latestPreviewId = previewPoll?.previewId;

  const queueMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {};
      if (isCrmMode && latestPreviewId) body.previewId = latestPreviewId;
      const res = await apiRequest("POST", `/api/campaigns/${campaign.id}/queue`, body);
      return res.json() as Promise<{ queued: number; mode: string }>;
    },
    onSuccess: (data: { queued: number; mode: string; previewEligibleCount?: number; countDifference?: number } | void) => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      const d = data as any;
      const queued = d?.queued ?? 0;
      const mode = d?.mode === "contacts" ? " from CRM contacts" : "";
      const diff = d?.countDifference;
      const diffNote = diff !== undefined && diff !== 0
        ? ` (preview showed ${d.previewEligibleCount} eligible — ${Math.abs(diff)} ${diff < 0 ? "fewer" : "more"} than preview due to live contactability check)`
        : "";
      toast({ title: "Messages queued", description: `${plural(queued, "message")} queued${mode}.${diffNote}` });
    },
    onError: (err: Error) => {
      toast({ title: "Messages not queued", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PUT", `/api/campaigns/${campaign.id}/toggle-status`, {});
      return res.json();
    },
    onSuccess: (updated: Campaign) => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      setConfirmActivate(false);
      toast({ title: updated?.status === "active" ? "Campaign activated" : "Campaign paused" });
    },
    onError: (err: Error) => {
      toast({ title: "Campaign not changed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 pt-4 border-t">
      {viewOnly ? <p className="text-sm text-muted-foreground" data-testid={`text-campaign-view-only-${campaign.id}`}>You can view this campaign but not change it, because an administrator or another manager made it.</p>
        : <RecordChangeActions kind="campaign" ids={[campaign.id]}/>}
      {!viewOnly && campaign.status === "draft" && !currentPackage && <CampaignDraftSettings campaign={campaign} />}
      {isCrmMode && !viewOnly && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium">Audience from CRM contacts</p>
              <p className="text-xs text-muted-foreground">
                Industries: {campaign.targetVerticals?.map((v) => plainLabel(v)).join(", ") || "all"}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="max-md:min-h-11"
              onClick={() => startPreviewMutation.mutate()}
              disabled={previewRunning}
              data-testid={`button-audience-preview-${campaign.id}`}
            >
              <Eye className="w-3 h-3 mr-1" />
              {previewRunning ? "Counting…" : previewStatus === "done" ? "Count again" : "Count audience"}
            </Button>
          </div>
          {previewRunning && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="alert-preview-running">
              <Skeleton className="h-3 w-3 rounded-full" />
              <span>Counting who can be contacted. This may take a moment.</span>
            </div>
          )}
          {previewStatus === "error" && (
            <p className="text-xs text-destructive" data-testid="text-preview-error">
              The audience could not be counted. {toReadableText(previewPoll?.error ?? "", { fallback: "Please try again." })}
            </p>
          )}
          {audiencePreview && (
            <div className="space-y-3">
              {/* Summary row */}
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-medium text-green-700 dark:text-green-400" data-testid="text-eligible-count">
                  {audiencePreview.eligibleCount.toLocaleString()} can be contacted
                </span>
                <span className="text-muted-foreground">
                  of {plural(audiencePreview.totalInVerticals, "contact")} in {(campaign.targetVerticals?.length ?? 0) === 1 ? "this industry" : "these industries"}
                </span>
                {audiencePreview.blockedCount > 0 && (
                  <span className="text-orange-600 dark:text-orange-400 text-xs">
                    {audiencePreview.blockedCount} blocked
                  </span>
                )}
              </div>

              {/* Phase 2: 4-category breakdown */}
              {(audiencePreview.excludedByReadiness !== undefined || audiencePreview.blockedByContactability !== undefined) && (
                <div className="rounded border bg-background/60 divide-y text-xs" data-testid="panel-readiness-breakdown">
                  {/* 1. Excluded by readiness */}
                  {(audiencePreview.excludedByReadiness ?? 0) > 0 && (
                    <div className="p-2 space-y-1">
                      <div className="flex justify-between font-medium text-red-700 dark:text-red-400">
                        <span>Left out by readiness score</span>
                        <span data-testid="text-excluded-by-readiness">{audiencePreview.excludedByReadiness}</span>
                      </div>
                      {audiencePreview.readinessSubReasons && (
                        <div className="pl-3 space-y-0.5 text-muted-foreground">
                          {audiencePreview.readinessSubReasons.null_score > 0 && (
                            <div className="flex justify-between">
                              <span>No score yet</span>
                              <span>{audiencePreview.readinessSubReasons.null_score}</span>
                            </div>
                          )}
                          {audiencePreview.readinessSubReasons.stale_score > 0 && (
                            <div className="flex justify-between">
                              <span>Score is out of date</span>
                              <span>{audiencePreview.readinessSubReasons.stale_score}</span>
                            </div>
                          )}
                          {audiencePreview.readinessSubReasons.below_threshold > 0 && (
                            <div className="flex justify-between">
                              <span>Score below {audiencePreview.readinessThreshold ?? 0}</span>
                              <span>{audiencePreview.readinessSubReasons.below_threshold}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {/* 2. Blocked by contactability */}
                  {(audiencePreview.blockedByContactability ?? 0) > 0 && (
                    <div className="p-2 flex justify-between font-medium text-orange-700 dark:text-orange-400">
                      <span>Cannot be contacted</span>
                      <span data-testid="text-blocked-by-contactability">{audiencePreview.blockedByContactability}</span>
                    </div>
                  )}
                  {/* 3. Already queued */}
                  {(audiencePreview.alreadyQueued ?? 0) > 0 && (
                    <div className="p-2 flex justify-between text-muted-foreground">
                      <span>Already waiting to send</span>
                      <span data-testid="text-already-queued">{audiencePreview.alreadyQueued}</span>
                    </div>
                  )}
                  {/* 4. Queueable */}
                  <div className="p-2 flex justify-between font-semibold text-green-700 dark:text-green-400">
                    <span>Can be added</span>
                    <span data-testid="text-queueable">{audiencePreview.queueable ?? audiencePreview.eligibleCount}</span>
                  </div>
                  {audiencePreview.readinessModelVersionUsed !== undefined && (
                    <div className="p-2 flex justify-between text-muted-foreground text-xs">
                      <span>Scores from version {audiencePreview.readinessModelVersionUsed}</span>
                      {audiencePreview.readinessThreshold != null && (
                        <span>Lowest score: {audiencePreview.readinessThreshold}</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Sample contacts */}
              {audiencePreview.sampleContacts.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground font-medium">Sample contacts</p>
                  {audiencePreview.sampleContacts.map((c) => (
                    <div key={c.id} className="flex items-center justify-between text-xs gap-2 p-1 rounded bg-background/80">
                      <span className="font-medium truncate">{c.name}</span>
                      <span className="text-muted-foreground truncate">{c.vertical ?? "—"}</span>
                      <span className="text-muted-foreground shrink-0 text-xs">{c.email}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {currentPackage && <p className="text-sm text-muted-foreground" data-testid="current-package-release-guidance">This campaign belongs to the current South Florida package. Edit it in the content workspace, and release it from <DashboardLink className="underline underline-offset-2" href="/dashboard/canonical-enrichment?view=backlog">Canonical Enrichment release</DashboardLink> for recipients. Generic campaign approval, activation and queueing are unavailable.</p>}
      {!viewOnly && <div className="flex flex-wrap items-center gap-2">
        {!currentPackage && (campaign.status === "draft" || campaign.status === "paused") && isAdmin && !approvalStatus?.approved && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowApproveDialog(true)}
            data-testid={`button-approve-launch-${campaign.id}`}
          >
            Approve for launch
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => campaign.status === "active" ? toggleStatusMutation.mutate() : setConfirmActivate(true)}
          disabled={
            (currentPackage && campaign.status !== "active") || toggleStatusMutation.isPending ||
            (campaign.status !== "active" && campaign.status !== "paused" && campaign.status !== "draft") ||
            ((campaign.status === "draft" || campaign.status === "paused") && !approvalStatus?.approved)
          }
          title={
            campaign.status === "active" ? "Pause this campaign" :
            currentPackage ? "Release this from Enrichment" :
            (campaign.status === "draft" || campaign.status === "paused") && !approvalStatus?.approved ? "An admin must approve this campaign for launch before it can be activated" :
            "Activate this campaign"
          }
          data-testid={`button-toggle-status-${campaign.id}`}
        >
          {campaign.status === "active" ? (
            <><Pause className="w-4 h-4 mr-1" /> Pause</>
          ) : (
            <><Play className="w-4 h-4 mr-1" /> Activate</>
          )}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (isCrmMode) {
              setShowQueueConfirm(true);
            } else {
              queueMutation.mutate();
            }
          }}
          disabled
          title="Messages are not queued from this page"
          data-testid={`button-queue-messages-${campaign.id}`}
        >
          <Send className="w-4 h-4 mr-1" />
          {queueMutation.isPending ? "Adding…" : isCrmMode && audiencePreview ? `Queue messages for ${plural(audiencePreview.eligibleCount, "contact")}` : "Queue messages"}
        </Button>
        {!currentPackage && (campaign.status === "draft" || campaign.status === "paused") && approvalStatus && !approvalStatus.approved && (
          <p className="basis-full text-sm text-muted-foreground" data-testid={`text-approval-needed-${campaign.id}`}>{isAdmin ? "Approve it before you activate it." : "An administrator must approve it before you can activate it."}</p>
        )}
        <p className="basis-full text-sm text-muted-foreground" data-testid={`text-queue-blocked-${campaign.id}`}>
          Messages are not queued from here, and outreach stays paused until an administrator turns it on. People are released from <DashboardLink href="/dashboard/canonical-enrichment" className="underline">Enrichment</DashboardLink>.
        </p>
        {isCrmMode && previewStatus === "idle" && (
          <p className="text-xs text-muted-foreground self-center" data-testid="text-preview-required-hint">
            Count the audience to see who could be contacted. Counting sends nothing.
          </p>
        )}
        {isCrmMode && previewRunning && (
          <p className="text-xs text-muted-foreground self-center" data-testid="text-preview-computing-hint">
            Counting the audience…
          </p>
        )}
      </div>}

      <ConfirmDialog open={confirmActivate} title={`Activate ${campaign.name}?`} description="The campaign becomes active. This does not send anything: outreach stays paused until an administrator turns it on, and people are released separately."
        confirmLabel="Activate campaign" busy={toggleStatusMutation.isPending} onConfirm={() => toggleStatusMutation.mutate()} onClose={() => setConfirmActivate(false)} testId={`dialog-activate-campaign-${campaign.id}`} />
      <ConfirmDialog open={trashStep !== null} title={`Move step ${trashStep?.stepOrder ?? ""} to Trash?`} description="It is taken out of this campaign. You can restore it from Trash while the campaign is a draft. The campaign will need approval again."
        confirmLabel="Move to Trash" destructive busy={deleteStepMutation.isPending} onConfirm={() => trashStep && deleteStepMutation.mutate(trashStep.id)} onClose={() => setTrashStep(null)} testId={`dialog-trash-step-${campaign.id}`} />
      <AlertDialog open={showQueueConfirm} onOpenChange={setShowQueueConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Queue messages for {campaign.name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  This will queue email messages for CRM contacts in{" "}
                  <strong>{campaign.targetVerticals?.join(", ") || "all industries"}</strong>.
                </p>
                {audiencePreview ? (
                  <div className="rounded-md border bg-muted/40 p-3 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span>Contacts who can get it</span>
                      <span className="font-medium">{audiencePreview.eligibleCount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Contacts in these industries</span>
                      <span>{audiencePreview.totalInVerticals.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Daily limit for this campaign</span>
                      <span>{campaign.dailySendLimit ?? 200}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    Count the audience first to see who would get a message.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Each contact is checked against the contact rules first. Anyone blocked is skipped and recorded.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid={`button-queue-cancel-${campaign.id}`}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => queueMutation.mutate()}
              disabled={previewStatus !== "done" || !audiencePreview || audiencePreview.eligibleCount === 0}
              data-testid={`button-queue-confirm-${campaign.id}`}
            >
              {previewStatus !== "done" || !audiencePreview
                ? "Count the audience first"
                : audiencePreview.eligibleCount > 0
                  ? `Queue ${plural(audiencePreview.eligibleCount, "message")}`
                  : "Nobody to message"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={showApproveDialog} onOpenChange={(open) => { setShowApproveDialog(open); if (!open) setApproveConfirmText(""); }}>
        <DialogContent data-testid={`dialog-approve-launch-${campaign.id}`}>
          <DialogHeader>
            <DialogTitle>Approve {campaign.name} for launch?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              You are approving the messages as they are now. If anyone
              edits the campaign or its steps, it needs approval again. Approving does not send anything.
            </p>
            <div className="space-y-1">
              <label htmlFor={`approve-confirm-${campaign.id}`} className="text-sm font-medium">
                Type <strong>{REQUIRED_APPROVE_CONFIRM}</strong> to confirm
              </label>
              <Input
                id={`approve-confirm-${campaign.id}`}
                value={approveConfirmText}
                onChange={(e) => setApproveConfirmText(e.target.value)}
                placeholder={REQUIRED_APPROVE_CONFIRM}
                data-testid={`input-approve-confirm-${campaign.id}`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowApproveDialog(false)} data-testid={`button-approve-cancel-${campaign.id}`}>
                Cancel
              </Button>
              <Button
                onClick={() => approveMutation.mutate()}
                disabled={approveConfirmText !== REQUIRED_APPROVE_CONFIRM || approveMutation.isPending}
                data-testid={`button-approve-confirm-${campaign.id}`}
              >
                {approveMutation.isPending ? "Approving…" : "Approve for launch"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 className="font-medium text-sm">Steps</h4>
          {!viewOnly && <Button
            variant="outline"
            size="sm"
            onClick={() => setShowStepForm(!showStepForm)}
            disabled={stepsLocked}
            title={stepsLocked ? stepsLockedReason : undefined}
            data-testid={`button-add-step-${campaign.id}`}
          >
            <Plus className="w-4 h-4 mr-1" /> Add step
          </Button>}
        </div>

        {stepsLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : stepsFailed && !steps ? (
          <ReadProblem error={stepsError} subject="The campaign steps" onRetry={() => void retrySteps()} retrying={stepsFetching} testId={`campaign-steps-problem-${campaign.id}`} />
        ) : steps && steps.length > 0 ? (
          <div className="space-y-2">
            {steps.map((step) => (
              <div key={step.id}>
              <div
                className="flex flex-wrap items-center gap-3 p-3 rounded-md border bg-muted/30"
                data-testid={`step-item-${step.id}`}
              >
                <Badge variant="outline" className="no-default-hover-elevate no-default-active-elevate">
                  #{step.stepOrder}
                </Badge>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Mail className="w-3 h-3" />
                  <span>{channelLabel(step.channel || "email")}</span>
                </div>
                <span className="text-sm font-medium">{plainLabel(step.stepType)}</span>
                {step.delayDays ? (
                  <div className="flex items-center gap-1 text-sm text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    <span>wait {plural(step.delayDays, "day")}</span>
                  </div>
                ) : null}
                {step.subject ? (
                  <span className="min-w-0 break-words text-sm text-muted-foreground">{step.subject}</span>
                ) : null}
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Preview step ${step.stepOrder}`}
                    className="max-md:h-11 max-md:w-11"
                    onClick={() => setPreviewStep(step)}
                    data-testid={`button-preview-step-${step.id}`}
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                  {!viewOnly && <><Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit step ${step.stepOrder}`}
                    className="max-md:h-11 max-md:w-11"
                    disabled={stepsLocked}
                    title={stepsLocked ? stepsLockedReason : undefined}
                    onClick={() => {
                      if (editingStep?.id === step.id) {
                        setEditingStep(null);
                      } else {
                        setEditingStep(step);
                        setEditSubject(step.subject ?? "");
                        setEditBodyTemplate(step.bodyTemplate ?? "");
                        setEditDelayDays(step.delayDays ?? 0);
                      }
                    }}
                    data-testid={`button-edit-step-${step.id}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move step ${step.stepOrder} to Trash`}
                    onClick={() => setTrashStep(step)}
                    className="max-md:h-11 max-md:w-11"
                    title={stepsLocked ? stepsLockedReason : "Move this step to Trash"}
                    disabled={stepsLocked || deleteStepMutation.isPending}
                    data-testid={`button-delete-step-${step.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button></>}
                </div>
              </div>
              {editingStep?.id === step.id && (
                <div className="mt-2 p-3 rounded-md border bg-background space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground" htmlFor={`edit-subject-${step.id}`}>
                      Subject
                    </label>
                    <Input
                      id={`edit-subject-${step.id}`}
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      data-testid={`input-edit-subject-${step.id}`}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-muted-foreground">
                        Message
                      </label>
                      <div className="flex rounded border overflow-hidden text-xs">
                        <button
                          type="button"
                          onClick={() => setEditBodyTab("write")}
                          className={`px-3 py-1 ${editBodyTab === "write" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
                          data-testid={`button-body-tab-write-${step.id}`}
                        >
                          Write
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditBodyTab("preview")}
                          className={`px-3 py-1 ${editBodyTab === "preview" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
                          data-testid={`button-body-tab-preview-${step.id}`}
                        >
                          Preview
                        </button>
                      </div>
                    </div>
                    {editBodyTab === "write" ? (
                      <Textarea
                        id={`edit-body-${step.id}`}
                        value={editBodyTemplate}
                        onChange={(e) => setEditBodyTemplate(e.target.value)}
                        rows={5}
                        data-testid={`textarea-edit-body-${step.id}`}
                      />
                    ) : (
                      <div className="rounded border bg-background p-2 min-h-[120px]" data-testid={`preview-body-content-${step.id}`}>
                        <EmailPreviewContent
                          subject={editSubject}
                          body={editBodyTemplate}
                          showComplianceNotice={false}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground" htmlFor={`edit-delay-${step.id}`}>
                      Wait, days
                    </label>
                    <Input
                      id={`edit-delay-${step.id}`}
                      type="number"
                      min={0}
                      value={editDelayDays}
                      onChange={(e) => setEditDelayDays(Number(e.target.value))}
                      data-testid={`input-edit-delay-${step.id}`}
                    />
                  </div>
                  <div className="flex gap-2 justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingStep(null)}
                      data-testid={`button-cancel-edit-step-${step.id}`}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      disabled={updateStepMutation.isPending}
                      onClick={() => updateStepMutation.mutate({ stepId: step.id, subject: editSubject, bodyTemplate: editBodyTemplate, delayDays: editDelayDays })}
                      data-testid={`button-save-edit-step-${step.id}`}
                    >
                      {updateStepMutation.isPending ? "Saving…" : "Save step"}
                    </Button>
                  </div>
                </div>
              )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" data-testid={`text-no-steps-${campaign.id}`}>
            No steps yet. {stepsLocked ? "Only a draft campaign can get new steps." : "Add the first email."}
          </p>
        )}

        {showStepForm && (
          <Card className="mt-3">
            <CardContent className="p-4">
              <Form {...stepForm}>
                <form onSubmit={stepForm.handleSubmit((d) => addStepMutation.mutate(d))} className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <FormField
                      control={stepForm.control}
                      name="stepOrder"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Position</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              {...field}
                              onChange={(e) => field.onChange(Number(e.target.value))}
                              data-testid={`input-step-order-${campaign.id}`}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={stepForm.control}
                      name="stepType"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Type</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid={`select-step-type-${campaign.id}`}>
                                <SelectValue placeholder="Select type" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="initial_outreach">First email</SelectItem>
                              <SelectItem value="follow_up">Follow-up</SelectItem>
                              <SelectItem value="break_up">Last email</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={stepForm.control}
                      name="delayDays"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Wait, days</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              {...field}
                              onChange={(e) => field.onChange(Number(e.target.value))}
                              data-testid={`input-delay-days-${campaign.id}`}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={stepForm.control}
                    name="subject"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Subject</FormLabel>
                        <FormControl>
                          <Input {...field} data-testid={`input-step-subject-${campaign.id}`} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={stepForm.control}
                    name="bodyTemplate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Message</FormLabel>
                        <FormControl>
                          <Textarea
                            {...field}
                            rows={4}
                            data-testid={`textarea-step-body-${campaign.id}`}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={stepForm.control}
                    name="channel"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Channel</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value || "email"}>
                          <FormControl>
                            <SelectTrigger data-testid={`select-step-channel-${campaign.id}`}>
                              <SelectValue placeholder="Select channel" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="email">Email</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowStepForm(false)} data-testid={`button-cancel-step-${campaign.id}`}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={addStepMutation.isPending} data-testid={`button-save-step-${campaign.id}`}>
                      {addStepMutation.isPending ? "Saving..." : "Add step"}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}
      </div>

      <EmailPreviewModal
        open={!!previewStep}
        onOpenChange={(o) => { if (!o) setPreviewStep(null); }}
        subject={previewStep?.subject ?? ""}
        body={previewStep?.bodyTemplate ?? ""}
        asset={previewStep && (previewStep.channel ?? "email") === "email" ? { assetType: "campaign", assetId: campaign.id, stepId: previewStep.id } : undefined}
      />
    </div>
  );
}

type StuckSendingMessage = {
  id: number;
  campaignId: number | null;
  toEmail: string | null;
  toPhone: string | null;
  subject: string | null;
  status: string | null;
  sendingAt: string | null;
  error: string | null;
};

type StuckSendingResponse = {
  count: number;
  messages: StuckSendingMessage[];
};

function StuckSendingBanner({ onDismiss }: { onDismiss: () => void }) {
  const [showDetail, setShowDetail] = useState(false);
  const { data } = useCrmQuery<StuckSendingResponse>({
    queryKey: ["/api/outbound-messages/stuck-sending"],
    refetchInterval: 30_000,
  });

  const count = data?.count ?? 0;
  if (count === 0) return null;

  return (
    <>
      <div
        className="flex items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30 px-4 py-2.5"
        data-testid="banner-stuck-sending"
        role="alert"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-sm font-medium text-amber-800 dark:text-amber-300">
            {plural(count, "message")} still sending after a minute
          </span>
          <span className="text-xs text-amber-600 dark:text-amber-400 hidden sm:inline">
            They are marked failed after 5 minutes if nothing changes.
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            className="text-xs font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2 hover:no-underline"
            onClick={() => setShowDetail(true)}
            data-testid="button-view-stuck-sending"
          >
            View
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={onDismiss}
              title="Hide this until you reload"
            className="text-amber-500 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-200"
            data-testid="button-dismiss-stuck-banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <Dialog open={showDetail} onOpenChange={setShowDetail}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Messages still sending ({count})
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            These have been sending for more than a minute. They are marked failed after 5 minutes if nothing changes. If this
            number keeps growing, tell an administrator.
          </p>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-xs" data-testid="table-stuck-sending">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="px-3 py-2 text-left font-medium">Message</th>
                  <th className="px-3 py-2 text-left font-medium">Campaign</th>
                  <th className="px-3 py-2 text-left font-medium">To</th>
                  <th className="px-3 py-2 text-left font-medium">Subject</th>
                  <th className="px-3 py-2 text-left font-medium">Started</th>
                  <th className="px-3 py-2 text-left font-medium">Error</th>
                </tr>
              </thead>
              <tbody>
                {data?.messages.map((msg) => {
                  return (
                    <tr key={msg.id} className="border-b last:border-b-0 hover:bg-muted/30" data-testid={`row-stuck-${msg.id}`}>
                      <td className="px-3 py-2 font-mono">{msg.id}</td>
                      <td className="px-3 py-2">{msg.campaignId ?? "—"}</td>
                      <td className="px-3 py-2 truncate max-w-[140px]">{msg.toEmail ?? msg.toPhone ?? "—"}</td>
                      <td className="px-3 py-2 truncate max-w-[160px]">{msg.subject ?? "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-amber-700 dark:text-amber-400">
                        {msg.sendingAt ? `${formatAge(new Date(msg.sendingAt))} ago` : "—"}
                      </td>
                      <td className="px-3 py-2 truncate max-w-[140px] text-destructive">{msg.error ? toReadableText(msg.error, { fallback: "The send failed." }) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function Campaigns({embedded=false}:{embedded?:boolean}={}) {
  const { toast } = useToast();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [audienceSource, setAudienceSource] = useState<"prospect" | "crm">("prospect");
  const [campaignView, setCampaignView] = useState("campaigns");
  const [stuckBannerDismissed, setStuckBannerDismissed] = useState(false);

  const { data: campaigns, isLoading, isError, error, isFetching, dataUpdatedAt, refetch } = useCrmQuery<ListedCampaign[]>({
    queryKey: ["/api/campaigns", "all"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/campaigns?scope=all", { credentials: "include", signal });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
  });

  const [search, setSearch] = useState("");
  const { data: prospectLists } = useCrmQuery<ProspectList[]>({
    queryKey: ["/api/prospect-lists"],
  });

  // Package-ownership class of each campaign (current / historical / template / unresolved) from the catalog authority.
  // It is a label only: it never changes what a campaign can do, and when it cannot be read no class is shown (never a guess).
  const catalogRead = useCatalogReadiness();
  const catalogClassByCampaign = catalogRead.status === "ready" && catalogRead.catalog
    ? new Map(catalogRead.catalog.campaigns.map(c => [c.id, { catalogClass: c.catalogClass, reason: c.reason }] as const))
    : undefined;

  const form = useForm<z.input<typeof campaignFormSchema>, unknown, CampaignFormData>({
    resolver: zodResolver(campaignFormSchema),
    defaultValues: {
      name: "",
      description: "",
      targetVerticals: [],
      targetScores: [],
      aiPersonalization: true,
      dailySendLimit: 200,
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: CampaignFormData) => {
      await apiRequest("POST", "/api/campaigns", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({ title: "Campaign created", description: "It is a draft. Nothing is sent." });
      setIsCreateOpen(false);
      form.reset({ name: "", description: "", targetVerticals: [], targetScores: [], aiPersonalization: true, dailySendLimit: 200 });
    },
    onError: (err: Error) => {
      toast({ title: "Campaign not created", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const listMap = new Map<number, ProspectList>();
  prospectLists?.forEach((l) => listMap.set(l.id, l));

  // Ownership grouping comes only from the catalog authority. When it is unavailable the filter is not offered and no
  // campaign is hidden or relabeled; "Other" is everything the authority did not mark current or historical.
  const createDirty = form.formState.isDirty;
  const [ownershipChoice, setOwnershipFilter] = useState<"all" | "current" | "historical" | "other" | null>(null);
  const ownershipOf = (id: number): "current" | "historical" | "other" => {
    const cls = catalogClassByCampaign?.get(id)?.catalogClass;
    return cls === "current" || cls === "historical" ? cls : "other";
  };
  const ownershipCounts = { current: 0, historical: 0, other: 0 };
  if (catalogClassByCampaign) campaigns?.forEach((c) => { ownershipCounts[ownershipOf(c.id)]++; });
  // Start on the current package, but never on an empty group while other campaigns exist.
  const ownershipFilter = ownershipChoice ?? (ownershipCounts.current > 0 ? "current" : "all");
  const missingReview=useReviewTarget("reviewCampaign",isError?undefined:campaigns,id=>{
    setOwnershipFilter("all");
    setExpandedId(id);
  },id=>`[data-testid="card-campaign-${id}"]`);
  const shownCampaigns = !catalogClassByCampaign || ownershipFilter === "all"
    ? (campaigns ?? [])
    : (campaigns ?? []).filter((c) => ownershipOf(c.id) === ownershipFilter);
  const wanted = search.trim().toLowerCase();
  const listedCampaigns = wanted ? shownCampaigns.filter((c) => `${c.name} ${c.description ?? ""}`.toLowerCase().includes(wanted)) : shownCampaigns;

  // A link that asks for the content workspace opens it at the top; otherwise it waits below the list.
  const workspaceAsked = contentWorkspaceState(useSearch()).requested;
  // Counted only while the package list is loaded; the rows say it themselves when it is not known.
  const outsidePackage = catalogClassByCampaign ? listedCampaigns.filter(c => ownershipOf(c.id) !== "current").length : 0;

  return (
    <div className="space-y-4">
      {!stuckBannerDismissed && (
        <StuckSendingBanner onDismiss={() => setStuckBannerDismissed(true)} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!embedded && <div className="basis-full">
          <h2 className="text-2xl font-bold" data-testid="text-campaigns-title">Campaigns</h2>
          <p className="text-sm text-muted-foreground">Email campaigns, their steps and results</p>
        </div>}

        {campaignView === "campaigns" && campaigns && campaigns.length > 0 && (
          <Input type="search" aria-label="Search campaigns" placeholder="Search campaigns" className="h-11 min-w-0 flex-1 basis-0 text-base sm:max-w-xs md:h-9 md:text-sm" value={search} onChange={(event) => setSearch(event.target.value)} data-testid="input-search-campaigns" />
        )}
        {campaignView === "readiness" && <Button variant="outline" className="min-h-11" onClick={() => setCampaignView("campaigns")} data-testid="button-back-campaign-list">Back to campaigns</Button>}
        {workspaceAsked && <div className="order-last basis-full"><ContentWorkspaceEntrance /></div>}
        <Dialog open={isCreateOpen} onOpenChange={(open) => { if (!open && createDirty) setConfirmDiscard(true); else setIsCreateOpen(open); }}>
          <DialogTrigger asChild>
            <Button className="ml-auto min-h-11 gap-2" data-testid="button-create-campaign">
              <Plus className="w-4 h-4" /> New campaign
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>New campaign</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Campaign name</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Spring restaurant outreach" data-testid="input-campaign-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea {...field} rows={2} placeholder="What this campaign is for" data-testid="input-campaign-description" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* Audience Source toggle */}
                <FormItem>
                  <FormLabel>Audience</FormLabel>
                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={audienceSource === "prospect" ? "default" : "outline"}
                      className="gap-1.5"
                      onClick={() => {
                        setAudienceSource("prospect");
                        form.setValue("targetVerticals", []);
                      }}
                      data-testid="button-source-prospect"
                    >
                      <List className="w-3.5 h-3.5" /> Prospect list
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={audienceSource === "crm" ? "default" : "outline"}
                      className="gap-1.5"
                      onClick={() => {
                        setAudienceSource("crm");
                        form.setValue("targetListId", undefined);
                      }}
                      data-testid="button-source-crm"
                    >
                      <Users className="w-3.5 h-3.5" /> CRM contacts by industry
                    </Button>
                  </div>
                </FormItem>

                {audienceSource === "prospect" && (
                  <FormField
                    control={form.control}
                    name="targetListId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Prospect list</FormLabel>
                        <Select
                          onValueChange={(val) => field.onChange(val ? Number(val) : undefined)}
                          value={field.value ? String(field.value) : ""}
                        >
                          <FormControl>
                            <SelectTrigger data-testid="select-target-list">
                              <SelectValue placeholder="Choose a prospect list" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {prospectLists?.map((list) => (
                              <SelectItem key={list.id} value={String(list.id)} data-testid={`select-item-list-${list.id}`}>
                                {list.name} ({list.totalRecords} records)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {audienceSource === "crm" && (
                  <FormField
                    control={form.control}
                    name="targetVerticals"
                    render={() => (
                      <FormItem>
                        <FormLabel>Industries</FormLabel>
                        <p className="text-xs text-muted-foreground">
                          Choosing an industry only sets the draft audience. It does not add anyone or send anything.
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {CANONICAL_VERTICALS.map((v) => (
                            <FormField
                              key={v}
                              control={form.control}
                              name="targetVerticals"
                              render={({ field }) => (
                                <FormItem className="flex items-center gap-1.5">
                                  <FormControl>
                                    <Checkbox
                                      checked={field.value?.includes(v)}
                                      onCheckedChange={(checked) => {
                                        const current = field.value || [];
                                        field.onChange(checked ? [...current, v] : current.filter((x) => x !== v));
                                      }}
                                      data-testid={`checkbox-vertical-${v.toLowerCase().replace(/\s+/g, "-")}`}
                                    />
                                  </FormControl>
                                  <FormLabel className="font-normal text-sm cursor-pointer">{v}</FormLabel>
                                </FormItem>
                              )}
                            />
                          ))}
                        </div>
                        {(form.watch("targetVerticals") ?? []).filter((v) => !CANONICAL_VERTICALS.includes(v)).length > 0 && (
                          <p className="text-xs text-muted-foreground pt-1" data-testid="legacy-vertical-labels">
                            Older industries kept as saved: {(form.watch("targetVerticals") ?? []).filter((v) => !CANONICAL_VERTICALS.includes(v)).join(", ")}
                          </p>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="targetScores"
                  render={() => (
                    <FormItem>
                      <FormLabel>Next step</FormLabel>
                      <div className="flex flex-wrap gap-4">
                        {LEAD_SCORES.map((score) => (
                          <FormField
                            key={score}
                            control={form.control}
                            name="targetScores"
                            render={({ field }) => (
                              <FormItem className="flex items-center gap-2">
                                <FormControl>
                                  <Checkbox
                                    checked={field.value?.includes(score)}
                                    onCheckedChange={(checked) => {
                                      const current = field.value || [];
                                      if (checked) {
                                        field.onChange([...current, score]);
                                      } else {
                                        field.onChange(current.filter((v) => v !== score));
                                      }
                                    }}
                                    data-testid={`checkbox-score-${score}`}
                                  />
                                </FormControl>
                                <FormLabel className="font-normal cursor-pointer">{leadNextStep(score)}</FormLabel>
                              </FormItem>
                            )}
                          />
                        ))}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="aiPersonalization"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between gap-2">
                      <FormLabel>AI personalization</FormLabel>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="switch-ai-personalization"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="dailySendLimit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Daily limit for this campaign</FormLabel>
                      <p className="text-xs text-muted-foreground">
                        The most this campaign may send in a day. Sender limits and the outreach pause still apply. Saving never sends anything.
                      </p>
                      <FormControl>
                        <Input
                          type="number"
                          {...field}
                          onChange={(e) => field.onChange(Number(e.target.value))}
                          data-testid="input-daily-send-limit"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {audienceSource === "crm" && (
                  <FormField
                    control={form.control}
                    name="readinessThreshold"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Lowest readiness score, 0 to 100</FormLabel>
                        <p className="text-xs text-muted-foreground">
                          Contacts below this score are left out. Leave blank for no minimum. 60 or more is a good start.
                        </p>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            placeholder="e.g. 60"
                            {...field}
                            value={field.value ?? ""}
                            onChange={(e) => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                            data-testid="input-readiness-threshold"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={createMutation.isPending} data-testid="button-submit-campaign">
                    {createMutation.isPending ? "Creating" : "Create campaign"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <ConfirmDialog open={confirmDiscard} title="Discard this new campaign?" description="What you typed has not been saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive
        onConfirm={() => { form.reset(); setConfirmDiscard(false); setIsCreateOpen(false); }} onClose={() => setConfirmDiscard(false)} testId="dialog-discard-campaign" />
      {campaignView === "readiness" ? <ReadinessIntelligencePanel /> : (
        <>
      {campaigns && <ReadAge asOf={dataUpdatedAt} refreshing={isFetching} failed={isError} onRefresh={() => void refetch()} testId="campaigns-age" />}
      {isError && !campaigns ? (
        <ReadProblem error={error} subject="The campaign list" onRetry={() => void refetch()} retrying={isFetching} testId="campaigns-problem" />
      ) : isLoading ? (
        <div className="space-y-2" role="status" aria-label="Loading campaigns">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      ) : campaigns && campaigns.length > 0 ? (
        <>
        {/* Only worth a row of buttons when there is more than one group to choose between. */}
        {catalogClassByCampaign && Object.values(ownershipCounts).filter(Boolean).length > 1 && (
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Campaign ownership" data-testid="campaign-ownership-filter">
            {([["all", `All (${campaigns.length})`], ["current", `Current (${ownershipCounts.current})`], ["historical", `Past (${ownershipCounts.historical})`], ["other", `Other (${ownershipCounts.other})`]] as const).map(([value, label]) => (
              <Button key={value} type="button" size="sm" className="min-h-11" variant={ownershipFilter === value ? "default" : "outline"}
                aria-pressed={ownershipFilter === value} onClick={() => setOwnershipFilter(value)} data-testid={`button-ownership-${value}`}>
                {label}
              </Button>
            ))}
          </div>
        )}
        {outsidePackage > 0 && (
          <p className="mb-3 text-sm text-muted-foreground" data-testid="text-outside-package">
            {outsidePackage === listedCampaigns.length ? (outsidePackage === 1 ? "This campaign is" : "These campaigns are") : `${outsidePackage} of these are`} not in the package in use now, so nothing in {outsidePackage === 1 ? "it" : "them"} can send.
          </p>
        )}
        {listedCampaigns.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="text-ownership-empty">{wanted ? "No campaigns match your search." : "No campaigns in this group. Choose All to see the rest."}</p>
        )}
        {missingReview&&<p role="status">That campaign is unavailable in this account.</p>}
        <ul className="divide-y rounded-lg border bg-card" aria-label="Campaigns">
          {listedCampaigns.map((campaign) => {
            const targetList = campaign.targetListId ? listMap.get(campaign.targetListId) : null;
            const isExpanded = expandedId === campaign.id;
            const assetClass = catalogClassByCampaign?.get(campaign.id);
            const lanes = campaignLaneStates({
              campaign: { id: campaign.id, status: campaign.status, totalSteps: campaign.totalSteps ?? null, totalSent: campaign.totalSent ?? null },
              catalog: catalogRead,
            });
            const audience = targetList ? `${targetList.name}, ${plural(targetList.totalRecords ?? 0, "record")}`
              : campaign.targetVerticals?.length ? campaign.targetVerticals.map((v) => plainLabel(v)).join(", ") : "Audience not chosen";
            const nextStep = campaignNextStep({ status: campaign.status, totalSteps: campaign.totalSteps ?? null, hasAudience: Boolean(campaign.targetListId || campaign.targetVerticals?.length) }, lanes);
            return (
              <li key={campaign.id} className="p-3 md:px-4" data-testid={`card-campaign-${campaign.id}`}>
                <div className="grid items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1fr)_auto_auto]">
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="min-w-0 break-words font-medium md:truncate" title={campaign.name} data-testid={`text-campaign-name-${campaign.id}`}>{campaign.name}</h3>
                      <Badge variant="outline" className={getStatusBadgeClass(campaign.status)} data-testid={`badge-campaign-status-${campaign.id}`}>{plainLabel(campaign.status, "Draft")}</Badge>
                      {campaign.canEdit === false && <Badge variant="outline" data-testid={`badge-view-only-${campaign.id}`}>View only</Badge>}
                      {campaign.name.startsWith("SDR-") && <Badge variant="secondary" data-testid={`badge-template-${campaign.id}`}>Template</Badge>}
                      {(assetClass?.catalogClass === "current" || assetClass?.catalogClass === "historical") && (
                        <span className="text-xs text-muted-foreground" title={assetClass.catalogClass === "current" ? "Part of the package in use now" : "From an older package"} data-testid={`badge-catalog-class-${campaign.id}`}>{assetClass.catalogClass === "current" ? "Current" : "Past"}</span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground md:truncate" data-testid={targetList ? `text-target-list-${campaign.id}` : `badge-crm-mode-${campaign.id}`}>{audience}{campaign.totalSteps ? `. ${plural(campaign.totalSteps, "step")}` : ""}</p>
                    {nextStep && <p className="mt-0.5 text-sm font-medium" data-testid={`text-campaign-next-${campaign.id}`}>{nextStep}</p>}
                  </div>
                  {campaign.totalSent === 0 ? <p className="text-sm text-muted-foreground" data-testid={`text-total-sent-${campaign.id}`}>Nothing sent yet</p>
                  : <dl className="grid grid-cols-4 gap-x-4 text-sm">
                    {([["Sent", campaign.totalSent, "sent"], ["Opened", campaign.totalOpened, "opened"], ["Replied", campaign.totalReplied, "replied"], ["Bounced", campaign.totalBounced, "bounced"]] as const).map(([label, value, key]) => (
                      <div key={key}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums" data-testid={`text-total-${key}-${campaign.id}`}>{countText(value)}</dd></div>
                    ))}
                  </dl>}
                  <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" aria-expanded={isExpanded} onClick={() => setExpandedId(isExpanded ? null : campaign.id)} data-testid={`button-expand-campaign-${campaign.id}`}>
                    {isExpanded ? "Close" : "Open"}
                  </Button>
                </div>
                {isExpanded && (
                  <div className="mt-3 space-y-3" data-testid={`campaign-lanes-${campaign.id}`}>
                    {campaign.description && <p className="text-sm text-muted-foreground" data-testid={`text-campaign-desc-${campaign.id}`}>{campaign.description}</p>}
                    <EmailLaneStates states={lanes} testId={`campaign-lane-states-${campaign.id}`} />
                    <CampaignDetail campaign={campaign} currentPackage={ownershipOf(campaign.id) === "current"} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        </>
      ) : (
        <Card>
          <CardContent className="p-8 text-center">
            <Mail className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground" data-testid="text-no-campaigns">
              No campaigns yet. A new campaign is saved as a draft, and nothing is sent until an admin approves it.
            </p>
          </CardContent>
        </Card>
      )}
      <div className="flex flex-wrap items-start gap-2" data-testid="campaign-more-tools">
        <Button variant="outline" className="min-h-11" onClick={() => setCampaignView("readiness")} data-testid="button-delivery-readiness">See delivery readiness</Button>
        {!workspaceAsked && <div className="[&:has([aria-expanded=true])]:basis-full"><ContentWorkspaceEntrance /></div>}
      </div>
        </>
      )}
    </div>
  );
}
