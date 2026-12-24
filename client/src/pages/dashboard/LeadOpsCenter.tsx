import { formatBusinessDate, formatBusinessDateTime, formatDurationMinutes, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import { ApiRequestError, humanErrorMessage, toReadableText } from "@/lib/api-error";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { countText, plainLabel } from "@/lib/plain-label";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Link as DashboardLink } from "wouter";
import { readDeadline } from "@/lib/read-deadline";
import {isPreparingLeadHealth,type PreparingLeadHealth} from '@shared/lead-health-read';
import {ReadStatus} from "@/components/ui/data-state";
import ScheduledDiscoveryPanel from "@/components/discovery/ScheduledDiscoveryPanel";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { PageTitle } from "@/components/ui/page-header";
import { useState, useCallback, useRef, useEffect } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { CrmAreaNav } from "@/components/crm/CrmPresentation";
import CanonicalEnrichment from "./CanonicalEnrichment";
import { prospectingAreas, prospectingAreaTabs, prospectingAreaForTab, typedTabUrl } from "@/lib/crm-destination-state";
import { useLocation, useSearch, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, parseApiRequestError } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sparkles, RefreshCw, Trash2, Search, ChevronLeft, ChevronRight,
  AlertTriangle, CheckCircle, Clock, Zap, Users, Mail, Phone,
  TrendingUp, Brain, Target, ArrowRight, Download, Activity,
  X, ShieldAlert, Cpu, RotateCcw, ListTodo, XCircle, RotateCw,
  Building2, GitBranch, BarChart3, Layers, HeartPulse, MapPin,
  ArrowRightLeft, Loader2, ExternalLink,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { InboundOperationsPanel } from "@/components/lead-ops/InboundOperationsPanel";
import StatementChainPanel from "@/components/operator/StatementChainPanel";
import { useAuth } from "@/hooks/use-auth";
import { rememberReturnUrl } from "@/lib/crm-return-context";
import { SouthFloridaQualificationPanel } from "@/components/lead-ops/SouthFloridaQualificationPanel";
import { SouthFloridaProspectingPanel } from "@/components/lead-ops/SouthFloridaProspectingPanel";
import { SourceRegistryPanel } from "@/pages/dashboard/SourceRegistryPanel";
import { ProgramHealthPanel } from "@/pages/dashboard/LeadOps/ProgramHealthPanel";
import { PilotHistoryPanel } from "@/pages/dashboard/LeadOps/PilotHistoryPanel";
import { BusinessDetailPanel } from "@/pages/dashboard/LeadOps/BusinessDetailPanel";
import { BusinessAdminContext } from "@/pages/dashboard/LeadOps/BusinessAdminContext";
import { businessEmailStatus, businessIndustry, MobileBusinessCard, type BusinessListItem } from "@/pages/dashboard/LeadOps/MobileBusinessCard";
import MasterLeadDatabase, { PipelineReviewTab } from "@/pages/dashboard/MasterLeadDatabase";
import Prospects from "@/pages/dashboard/Prospects";
import LeadImports from "@/pages/dashboard/LeadImports";
import LeadIntelligence from "@/pages/dashboard/LeadIntelligence";
import DataQuality from "@/pages/dashboard/DataQuality";
import { usdFromMicros } from "@/lib/usd-from-micros";

const CONTACT_RECONCILIATION_PATH = "/api/admin/contact-business-reconciliation";
const CONTACT_SUGGESTIONS_PATH = "/api/admin/contact-business-suggestions";

type ContactBusinessReconciliationProgress = {
  jobId: string | null;
  status: "idle" | "running" | "ready" | "paused" | "completed" | "error";
  serverProcessing: boolean;
  cursorContactId: number;
  scannedContacts: number;
  suggestionsRecorded: number;
  ambiguousContacts: number;
  unmatchedContacts: number;
  batchSize: number;
  startedAt: string | null;
  updatedAt: string | null;
  lastError: string | null;
};

type ContactBusinessSuggestion = {
  candidateId: string;
  contactId: number;
  businessId: number;
  confidence: number;
  source: string;
  sourceVersion: string;
  createdAt: string;
  contactCompanyName: string | null;
  contactEmail: string | null;
  projectedBusinessId: number | null;
  safetyFlags: string[];
  businessName: string | null;
  businessDomain: string | null;
  contactCandidateCount: number;
  domainBusinessCount: number;
  currentDecisionId: number | null;
  currentDecision: string | null;
  currentRevision: number;
  ambiguous: boolean;
  reviewBlocked: boolean;
  isVerified: boolean;
};

type ContactBusinessSuggestionPage = {
  candidates: ContactBusinessSuggestion[];
  nextCursor: { createdAt: string; id: string } | null;
  limit: number;
};

type ContactBusinessReviewInput = {
  decision: string;
  evidenceEventId: string;
  decisionKey: string;
};

function maskContactEmail(email: string | null): string {
  if (!email) return "Email unavailable";
  const [local, domain] = email.split("@");
  if (!domain) return "Email unavailable";
  return `${local.slice(0, 1)}***@${domain}`;
}

function ContactBusinessReconciliationPanel({ contactId }: { contactId?: number } = {}) {
  const { toast } = useToast();
  const [previewLimit, setPreviewLimit] = useState(25);
  const [showPreview, setShowPreview] = useState(false);
  const [pageCursor, setPageCursor] = useState<{ createdAt: string; id: string } | null>(null);
  const [cursorHistory, setCursorHistory] = useState<Array<{ createdAt: string; id: string } | null>>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [reviewInputs, setReviewInputs] = useState<Record<string, ContactBusinessReviewInput>>({});

  const progressQuery = useQuery<ContactBusinessReconciliationProgress>({
    queryKey: ["/api/admin/contact-business-reconciliation/progress"],
    queryFn: async () => (await apiRequest("GET", `${CONTACT_RECONCILIATION_PATH}/progress`)).json(),
    refetchInterval: 10_000,
    enabled: contactId === undefined,
    retry: false,
  });

  const previewQuery = useQuery({
    queryKey: ["/api/admin/contact-business-reconciliation/preview", previewLimit],
    queryFn: async () => (await apiRequest("GET", `${CONTACT_RECONCILIATION_PATH}/preview?limit=${previewLimit}`)).json() as Promise<{
      mode: string;
      sampleLimit: number;
      sampledContacts: number;
      sampleSuggestions: number;
      sampleAmbiguousContacts: number;
      sampleUnmatchedContacts: number;
      eligibleUnlinkedContacts: number | null;
      totalCountStatus: string;
      paidProviderCalls: number;
      writes: number;
      note: string;
    }>,
    enabled: showPreview,
    retry: false,
  });

  const suggestionQueryKey = [CONTACT_SUGGESTIONS_PATH, contactId ?? null, pageCursor?.createdAt ?? null, pageCursor?.id ?? null] as const;
  const suggestionsQuery = useQuery<ContactBusinessSuggestionPage>({
    queryKey: suggestionQueryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "50" });
      if (contactId !== undefined) params.set("contactId", String(contactId));
      if (pageCursor) {
        params.set("afterCreatedAt", pageCursor.createdAt);
        params.set("afterId", pageCursor.id);
      }
      return (await apiRequest("GET", `${CONTACT_SUGGESTIONS_PATH}?${params.toString()}`)).json();
    },
    retry: false,
  });

  const invalidateWorkflowReads = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin/contact-business-reconciliation/progress"] });
    queryClient.invalidateQueries({ queryKey: [CONTACT_SUGGESTIONS_PATH] });
  };

  const runControlMutation = useMutation({
    mutationFn: async (action: "start" | "pause" | "resume") => {
      const body = action === "start" ? { batchSize: 50 } : {};
      return (await apiRequest("POST", `${CONTACT_RECONCILIATION_PATH}/${action}`, body)).json();
    },
    onSuccess: (_result, action) => {
      toast({ title: `Contact reconciliation ${action === "start" ? "batch started" : action === "pause" ? "paused" : "resumed"}` });
      invalidateWorkflowReads();
    },
    onError: (error: Error) => toast({ title: "Matching could not be changed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const selectedRows = (suggestionsQuery.data?.candidates ?? [])
    .filter((candidate) => selectedCandidateIds.includes(candidate.candidateId));
  const reviewReadinessIssue = selectedRows.find((candidate) => {
    const review = reviewInputs[candidate.candidateId];
    if (!review?.decision) return true;
    if (review.decision !== "verified") return false;
    const evidenceEventId = Number(review.evidenceEventId);
    const projectedToDifferentBusiness = candidate.projectedBusinessId != null
      && candidate.projectedBusinessId !== candidate.businessId;
    return candidate.ambiguous || candidate.reviewBlocked || candidate.isVerified
      || projectedToDifferentBusiness || !Number.isInteger(evidenceEventId) || evidenceEventId < 1;
  });

  const reviewBatchMutation = useMutation({
    mutationFn: async () => {
      if (selectedRows.length === 0) throw new Error("Select at least one candidate to review.");
      if (reviewReadinessIssue) {
        const candidate = reviewReadinessIssue;
        const review = reviewInputs[candidate.candidateId];
        if (!review?.decision) throw new Error(`Choose a decision for contact #${candidate.contactId}.`);
        if (review.decision === "verified" && candidate.ambiguous) throw new Error(`Contact #${candidate.contactId} is ambiguous; it cannot be verified from this candidate row.`);
        if (review.decision === "verified" && candidate.reviewBlocked) throw new Error(`Contact #${candidate.contactId} has safety flags and cannot be verified.`);
        if (review.decision === "verified" && candidate.projectedBusinessId != null && candidate.projectedBusinessId !== candidate.businessId) {
          throw new Error(`Contact #${candidate.contactId} projects to a different business; resolve the conflicting link decision first.`);
        }
        if (review.decision === "verified" && (!Number.isInteger(Number(review.evidenceEventId)) || Number(review.evidenceEventId) < 1)) {
          throw new Error(`Enter a pre-existing source evidence event ID to verify contact #${candidate.contactId}.`);
        }
      }
      const decisions = selectedRows.map((candidate) => {
        const review = reviewInputs[candidate.candidateId];
        if (!review) throw new Error(`Choose a decision for contact #${candidate.contactId}.`);
        const evidenceId = review.evidenceEventId.trim() ? Number(review.evidenceEventId) : null;
        return {
          candidateId: candidate.candidateId,
          contactId: candidate.contactId,
          businessId: candidate.businessId,
          decision: review.decision,
          decisionKey: review.decisionKey,
          evidenceSourceEventId: evidenceId,
          expectedRevision: candidate.currentRevision,
        };
      });
      return (await apiRequest("POST", `${CONTACT_SUGGESTIONS_PATH}/review-batch`, { decisions })).json() as Promise<{
        outcomes: Array<{ candidateId: string; status: string; code?: string }>;
        applied: number;
        rejected: number;
      }>;
    },
    onSuccess: (result) => {
      toast({
        title: "Batch review recorded",
        description: `${result.applied} applied · ${result.rejected} rejected. Verified links require the existing independent decision authority.`,
      });
      setSelectedCandidateIds([]);
      invalidateWorkflowReads();
    },
    onError: (error: Error) => toast({ title: "Batch review failed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const setCandidateReview = (candidateId: string, patch: Partial<ContactBusinessReviewInput>) => {
    setReviewInputs((current) => {
      const prior = current[candidateId] ?? {
        decision: "",
        evidenceEventId: "",
        decisionKey: crypto.randomUUID(),
      };
      return {
        ...current,
        [candidateId]: {
          ...prior,
          ...patch,
          // A changed payload must use a fresh decision key. A retry without
          // edits retains the same key for server-side idempotent replay.
          decisionKey: patch.decision !== undefined || patch.evidenceEventId !== undefined
            ? crypto.randomUUID()
            : prior.decisionKey,
        },
      };
    });
  };

  const progress = progressQuery.data;
  const canStart = progress?.status === "idle" || progress?.status === "completed";
  const canResume = Boolean(progress && !progress.serverProcessing
    && ["ready", "paused", "running", "error"].includes(progress.status));
  const canPause = Boolean(progress?.serverProcessing);

  return (
    <Card data-testid="contact-business-reconciliation">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <GitBranch className="h-4 w-4" />
          Match contacts to businesses
          <Badge variant="outline" className="text-xs">Admin review</Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          Suggests which business each contact belongs to. A person decides; a suggestion never links records by itself, and nothing here contacts anyone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        {contactId !== undefined ? null : progressQuery.isLoading ? (
          <div className="text-xs text-muted-foreground" role="status">Loading progress</div>
        ) : progressQuery.isError ? (
          <div className="text-xs text-red-700" role="alert">Progress could not be loaded. {humanErrorMessage(progressQuery.error)}</div>
        ) : progress ? (
          <div className="rounded border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={progress.status === "error" ? "destructive" : progress.status === "completed" ? "default" : "secondary"}>
                {plainLabel(progress.status)}
              </Badge>
              <Badge variant={progress.serverProcessing ? "default" : "outline"}>
                {progress.serverProcessing ? "Running on the server" : "Paused"}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {progress.jobId ? "Run recorded" : "Not run yet"}
                {progress.updatedAt ? `. Updated ${formatBusinessDateTime(progress.updatedAt)}` : ""}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                ["Contacts scanned", progress.scannedContacts],
                ["Suggestions recorded", progress.suggestionsRecorded],
                ["More than one match", progress.ambiguousContacts],
                ["No match", progress.unmatchedContacts],
              ].map(([label, count]) => (
                <div key={String(label)} className="rounded bg-muted/40 px-2 py-1.5">
                  <div className="font-semibold">{count}</div>
                  <div className="text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            {progress.lastError && <div className="text-xs text-red-700" role="alert">Last problem: {toReadableText(progress.lastError, { fallback: "The last run stopped. The server log has the details." })}</div>}
            {runControlMutation.isError && (
              <div className="text-xs text-red-700" role="alert">
                That did not work. {humanErrorMessage(runControlMutation.error)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {canStart && (
                <Button size="sm" onClick={() => runControlMutation.mutate("start")}
                  disabled={runControlMutation.isPending || progressQuery.isError}>
                  {runControlMutation.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
                  Start matching
                </Button>
              )}
                  {canResume && (
                <Button size="sm" onClick={() => runControlMutation.mutate("resume")}
                  disabled={runControlMutation.isPending || progressQuery.isError}>
                  {runControlMutation.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
                      Resume
                </Button>
              )}
              {canPause && (
                <Button size="sm" variant="outline" onClick={() => runControlMutation.mutate("pause")}
                  disabled={runControlMutation.isPending || progressQuery.isError}>
                  Pause
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => progressQuery.refetch()} disabled={progressQuery.isFetching}>
                <RefreshCw className={`h-3 w-3 mr-1 ${progressQuery.isFetching ? "animate-spin" : ""}`} />
                Refresh progress
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Matching continues on the server after you leave this page, and remembers where it stopped.
            </p>
          </div>
        ) : null}

        {contactId === undefined && <div className="rounded border p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold">Read-only preview</h3>
            <label className="text-xs" htmlFor="contact-reconciliation-preview-limit">Sample contacts</label>
            <Input
              id="contact-reconciliation-preview-limit"
              type="number"
              min={1}
              max={100}
              className="h-8 w-20"
              value={previewLimit}
              onChange={(event) => setPreviewLimit(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
            />
            <Button size="sm" variant="outline"
              onClick={() => showPreview ? previewQuery.refetch() : setShowPreview(true)}
              disabled={previewQuery.isFetching}>
              {previewQuery.isFetching ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Preview matches
            </Button>
          </div>
          {showPreview && previewQuery.isLoading && <p className="text-xs text-muted-foreground" role="status">Loading preview…</p>}
          {showPreview && previewQuery.isError && (
            <p className="text-xs text-red-700" role="alert">The preview could not be loaded. {humanErrorMessage(previewQuery.error)}</p>
          )}
          {showPreview && previewQuery.data && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                {[
                  ["Sampled contacts", previewQuery.data.sampledContacts],
                  ["Candidate matches", previewQuery.data.sampleSuggestions],
                  ["Ambiguous contacts", previewQuery.data.sampleAmbiguousContacts],
                  ["No match in sample", previewQuery.data.sampleUnmatchedContacts],
                  ["Unlinked total", previewQuery.data.eligibleUnlinkedContacts ?? "Not counted"],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded bg-muted/40 px-2 py-1.5">
                    <div className="font-semibold">{value}</div>
                    <div className="text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">A preview only. No records were changed and no paid lookups were made.</p>
            </>
          )}
        </div>}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold">Candidate suggestions</h3>
              <p className="text-xs text-muted-foreground">Emails are partly hidden. A suggestion is not a confirmed match.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => suggestionsQuery.refetch()} disabled={suggestionsQuery.isFetching}>
              <RefreshCw className={`h-3 w-3 mr-1 ${suggestionsQuery.isFetching ? "animate-spin" : ""}`} />
              Refresh suggestions
            </Button>
          </div>
          {suggestionsQuery.isLoading ? (
            <div className="text-xs text-muted-foreground" role="status">Loading suggestions</div>
          ) : suggestionsQuery.isError ? (
            <div className="text-xs text-red-700" role="alert">Suggestions could not be loaded. {humanErrorMessage(suggestionsQuery.error)}</div>
          ) : suggestionsQuery.data ? (
            <>
              <div className="overflow-x-auto rounded border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">Review</TableHead>
                      <TableHead>Contact / candidate</TableHead>
                      <TableHead>Evidence / ambiguity</TableHead>
                      <TableHead>Safety</TableHead>
                      <TableHead>Current identity state</TableHead>
                      <TableHead>Independent decision</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {suggestionsQuery.data.candidates.map((candidate) => {
                      const review = reviewInputs[candidate.candidateId];
                      const selected = selectedCandidateIds.includes(candidate.candidateId);
                      const projectionConflict = candidate.projectedBusinessId != null
                        && candidate.projectedBusinessId !== candidate.businessId;
                      const canVerifyCandidate = !candidate.ambiguous && !candidate.reviewBlocked
                        && !candidate.isVerified && !projectionConflict;
                      return (
                        <TableRow key={candidate.candidateId}>
                          <TableCell>
                            <Checkbox
                              checked={selected}
                              disabled={candidate.isVerified}
                              aria-label={`Select candidate for contact ${candidate.contactId}`}
                              onCheckedChange={(checked) => setSelectedCandidateIds((current) =>
                                checked
                                  ? current.includes(candidate.candidateId) ? current : [...current, candidate.candidateId]
                                  : current.filter((id) => id !== candidate.candidateId))}
                            />
                          </TableCell>
                          <TableCell className="min-w-[220px]">
                            <DashboardLink href={`/dashboard/contacts/${candidate.contactId}`} className="font-medium text-blue-700 hover:underline">
                              Contact #{candidate.contactId}
                            </DashboardLink>
                            <div className="text-xs text-muted-foreground">{candidate.contactCompanyName ?? "Company name unavailable"}</div>
                            <div className="font-mono text-xs">{maskContactEmail(candidate.contactEmail)}</div>
                            <div className="mt-1 text-xs">Candidate: <DashboardLink href={`/dashboard/lead-ops/business/${candidate.businessId}`} className="text-blue-700 hover:underline">
                              {candidate.businessName ?? `Business #${candidate.businessId}`}
                            </DashboardLink></div>
                            <div className="text-xs text-muted-foreground">{candidate.businessDomain ?? "Domain unavailable"}</div>
                          </TableCell>
                          <TableCell className="min-w-[180px] text-xs">
                            <div>{candidate.source} · {candidate.sourceVersion}</div>
                            <div>Confidence {candidate.confidence}</div>
                            <div>Observed {candidate.createdAt ? formatBusinessDateTime(candidate.createdAt) : "time unavailable"}</div>
                            <div>{candidate.contactCandidateCount} contact candidate(s) · {candidate.domainBusinessCount} businesses on domain</div>
                            {candidate.ambiguous && <Badge variant="destructive" className="mt-1">Ambiguous — do not verify</Badge>}
                          </TableCell>
                          <TableCell className="min-w-[150px]">
                            {candidate.safetyFlags.length ? (
                              <div className="space-y-1">
                                {candidate.safetyFlags.map((flag) => <Badge key={flag} variant="destructive" className="mr-1">{flag.replace(/_/g, " ")}</Badge>)}
                                <div className="text-xs text-red-700">Verification blocked by safety evidence.</div>
                              </div>
                            ) : <span className="text-xs text-muted-foreground">No safety flags returned</span>}
                          </TableCell>
                          <TableCell className="min-w-[170px]">
                            {candidate.isVerified ? (
                              <Badge variant="default">Verified link (decision + projection)</Badge>
                            ) : (
                              <Badge variant="outline">Suggestion only · not verified</Badge>
                            )}
                            <div className="text-xs text-muted-foreground mt-1">
                              Decision: {candidate.currentDecision ?? "none"} · revision {candidate.currentRevision}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Projected business: {candidate.projectedBusinessId ?? "none"}
                            </div>
                            {projectionConflict && <Badge variant="destructive" className="mt-1">Existing projection conflicts</Badge>}
                          </TableCell>
                          <TableCell className="min-w-[220px]">
                            <div className="space-y-1.5">
                              <select
                                className="h-8 w-full rounded border bg-background px-2 text-xs"
                                aria-label={`Decision for contact ${candidate.contactId}`}
                                value={review?.decision ?? ""}
                                disabled={!selected || candidate.isVerified}
                                onChange={(event) => setCandidateReview(candidate.candidateId, { decision: event.target.value })}
                              >
                                <option value="">Choose independent decision…</option>
                                <option value="verified" disabled={!canVerifyCandidate}>Verify link (requires evidence)</option>
                                <option value="conflicted">Mark conflicted</option>
                                <option value="rejected">Reject candidate</option>
                                <option value="missing">Mark missing</option>
                                <option value="legacy_unknown">Legacy unknown</option>
                              </select>
                              <Input
                                type="number"
                                min={1}
                                className="h-8"
                                placeholder="Pre-existing source event ID"
                                aria-label={`Evidence event ID for contact ${candidate.contactId}`}
                                value={review?.evidenceEventId ?? ""}
                                disabled={!selected || review?.decision !== "verified"}
                                onChange={(event) => setCandidateReview(candidate.candidateId, { evidenceEventId: event.target.value })}
                              />
                              {review?.decision === "verified" && (
                                <div className="text-xs text-amber-800">
                                  Verification requires an existing source event, safe unambiguous evidence, and expected revision {candidate.currentRevision}.
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {suggestionsQuery.data.candidates.length === 0 && (
                      <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground">
                        {contactId !== undefined
                          ? "No stored candidate for this contact. Inspect its record and generate candidate evidence with Match contacts to businesses first. A missing candidate cannot be verified here."
                          : "No suggestions on this page. This is not a count of all contacts or a verified-link result."}
                      </TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  {suggestionsQuery.data.candidates.length} suggestion(s) on this page
                  {selectedCandidateIds.length ? ` · ${selectedCandidateIds.length} selected` : ""}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline"
                    disabled={cursorHistory.length === 0 || suggestionsQuery.isFetching}
                    onClick={() => {
                      const previous = cursorHistory[cursorHistory.length - 1];
                      setCursorHistory((history) => history.slice(0, -1));
                      setPageCursor(previous ?? null);
                      setSelectedCandidateIds([]);
                    }}>
                    Previous page
                  </Button>
                  <Button size="sm" variant="outline"
                    disabled={!suggestionsQuery.data.nextCursor || suggestionsQuery.isFetching}
                    onClick={() => {
                      if (!suggestionsQuery.data?.nextCursor) return;
                      setCursorHistory((history) => [...history, pageCursor]);
                      setPageCursor(suggestionsQuery.data.nextCursor);
                      setSelectedCandidateIds([]);
                    }}>
                    Next page
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => reviewBatchMutation.mutate()}
                  disabled={!selectedCandidateIds.length || Boolean(reviewReadinessIssue) || reviewBatchMutation.isPending}>
                  {reviewBatchMutation.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
                  Submit independent review batch (max 50)
                </Button>
                {reviewReadinessIssue && selectedCandidateIds.length > 0 && (
                  <span className="text-xs text-amber-800">
                    Choose a decision for each selected suggestion. Verification additionally requires a pre-existing evidence event and non-ambiguous, safe evidence.
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">Suggestion page has not loaded.</div>
          )}
          {reviewBatchMutation.isError && (
            <div className="text-xs text-red-700" role="alert">Review batch failed; selections are retained for correction/retry: {humanErrorMessage(reviewBatchMutation.error)}</div>
          )}
          {reviewBatchMutation.data && (
            <div className="rounded border p-2 text-xs" role="status">
              Last batch: {reviewBatchMutation.data.applied} applied · {reviewBatchMutation.data.rejected} rejected
              {reviewBatchMutation.data.outcomes.filter((outcome) => outcome.status === "rejected").length > 0 && (
                <ul className="mt-1 list-disc pl-4">
                  {reviewBatchMutation.data.outcomes.filter((outcome) => outcome.status === "rejected").map((outcome) => (
                    <li key={outcome.candidateId}>{outcome.candidateId}: {outcome.code ?? "review rejected"}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface LeadOpsStats {
  total: number;
  processing_completed: number;
  pending_processing: number;
  processing: number;
  failed: number;
  hot: number; warm: number; cold: number;
  current_email_inventory: number;
  current_phone_inventory: number;
  contactable: number;
  has_owner_name: number;
  verticals: Array<{ vertical: string; count: number; hot_count: number }>;
}

interface LeadOpsHealth {
  enrichedToday: HealthMetric;
  emailsToday: HealthMetric;
  phonesToday: HealthMetric;
  queueDepth: HealthMetric;
  totalEnriched: HealthMetric;
  totalFailed: HealthMetric;
  successRate: HealthMetric;
  lastEnrichedAt: string | null;
  minutesSinceLastJob: number | null;
  workerActive: boolean;
  // Worker-authority truth fields (MI-01)
  intakeAuthority: "scheduled-sunbiz-pipeline" | "legacy-outreach-cycle" | "both" | "none";
  enrichmentProgressStatus: "idle" | "running" | "interrupted" | "failed";
  sunbizEnrichmentEnabled: boolean;
  freeEnrichmentPendingJobs: number;
  lastScheduledEnrichmentAt: string | null;
  legacyRouteAttemptsSinceStartup: number;
  canonicalFreeEnrichmentQueueDepth?: number;
  sourceRegistryCounts?: {
    canonicalBusinesses: HealthMetric;
    sourceLinks: HealthMetric;
    adapters: HealthMetric;
  };
}

interface HealthMetric {
  value: number | string | null;
  available: boolean;
  stale?: boolean;
  error?: string;
}

interface LeadOpsConfig {
  serperConfigured: boolean;
  openaiConfigured: boolean;
}

interface LeadEntity {
  id: number; entity_name: string; principal_city: string; principal_state: string;
  vertical: string | null; score: string | null; enrichment_status: string;
  enriched_at: string | null; owner_name: string | null;
  owner_email: string | null; owner_phone: string | null;
  email: string | null; phone: string | null; website: string | null;
  prospect_id: number | null; ai_summary: string | null; tags: string[] | null;
}

interface AiSegment {
  name: string; vertical: string; score: string; estimatedCount: number;
  channel: string; angle: string; priority: number;
}

interface AiAnalysis {
  summary: string;
  segments: AiSegment[];
  recommendations: string[];
  outreachPriority: Array<{ vertical: string; estimatedCloseRate: string; whyNow: string }>;
  quickWins: string[];
  pool: any;
  verticals: any[];
}



// ─── Helpers ──────────────────────────────────────────────────────────────────
function scoreBadge(score: string | null) {
  if (score === "hot")  return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300";
  if (score === "warm") return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300";
  if (score === "cold") return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300";
  return "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300";
}

function statusBadge(status: string) {
  if (status === "enriched")   return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300";
  if (status === "pending")    return "bg-yellow-100 text-yellow-800 border-yellow-200";
  if (status === "processing") return "bg-blue-100 text-blue-800 border-blue-200";
  if (status === "failed")     return "bg-red-100 text-red-800 border-red-200";
  return "bg-gray-100 text-gray-700 border-gray-200";
}

// ─── MI-04: Canonical Business Free Enrichment Panel ─────────────────────────

interface CanonicalBusiness {
  id: number;
  canonical_name: string | null;
  website_domain: string | null;
  city: string | null;
  state: string | null;
  vertical: string | null;
  free_enrichment_status: string | null;
  free_enrichment_attempt_count: number;
  free_enrichment_last_attempt_at: string | null;
  free_enrichment_completed_at: string | null;
  free_enrichment_evidence: Record<string, unknown> | null;
  // MI-06: email discovery pipeline
  email_discovery_status: string | null;
  email_validation_updated_at: string | null;
  email_selected_candidate_hash: string | null;
  email_outreach_catch_all_approved_at: string | null;
  email_outreach_approved_by: string | null;
  main_email: string | null;
}

interface WinnerSelection {
  id: string;
  source: string;
  subject_type: string;
  confidence: number;
  state: string;
  normalized_value_hash: string;
  masked_value: string | null;
}

interface BusinessPendingIntent {
  id: string;
  state: string;
  approval_required: boolean;
  apollo_match_confidence: string | null;
  disposition: string | null;
  attempt_count: number;
  created_at: string;
}

type BusinessQueryResponse = {
  business: CanonicalBusiness;
  processorSignals: ProcessorSignal[];
  emailDiscoveryStatus: string | null;
  emailValidationUpdatedAt: string | null;
  isStale: boolean;
  winnerSelection: WinnerSelection | null;
  pendingIntent: BusinessPendingIntent | null;
};

interface ProcessorSignal {
  id: number;
  signal_type: string;
  vendor_name: string;
  detection_method: string;
  confidence_score: number;
  evidence: string | null;
  detected_at: string | null;
}

function freeEnrichStatusBadge(status: string | null) {
  if (!status) return "bg-gray-100 text-gray-600 border-gray-200";
  if (status === "enriched")   return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300";
  if (status === "processing") return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300";
  if (status === "failed")     return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300";
  if (status === "skipped")    return "bg-gray-100 text-gray-600 border-gray-200";
  return "bg-yellow-100 text-yellow-800 border-yellow-200"; // queued / null
}

// MI-06: email_discovery_status color coding
function emailDiscoveryBadge(status: string | null): string {
  if (!status) return "bg-gray-100 text-gray-600 border-gray-200";
  if (status === "provider_valid")    return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300";
  if (status === "provider_invalid")  return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300";
  if (status === "provider_catch_all") return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300";
  if (status === "discovered")        return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300";
  if (status === "no_valid_candidate") return "bg-gray-100 text-gray-600 border-gray-200";
  if (status === "stale")             return "bg-amber-100 text-amber-800 border-amber-200";
  if (status === "provider_unknown" || status === "provider_spamtrap") {
    return "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300";
  }
  if (status === "dns_indeterminate" || status === "no_mx") {
    return "bg-yellow-100 text-yellow-800 border-yellow-200";
  }
  return "bg-gray-100 text-gray-600 border-gray-200";
}

type NamedEmailEligibilityReview = {
  eligibility_id: string;
  cohort_run_id: string;
  business_id: number;
  business_name: string;
  source_kind: string;
  contact_id: number | null;
  contact_email: string | null;
  contact_first_name: string | null;
  contact_last_name: string | null;
  business_website: string | null;
  masked_email: string | null;
  decision_reason: string;
  validation_at: string | null;
  validation_expires_at: string | null;
  updated_at: string;
  latest_review_decision: string | null;
  latest_reviewer_id: string | null;
  latest_reason: string | null;
};

function NamedEmailEligibilityReviewPanel() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [selectedReviewIds, setSelectedReviewIds] = useState<string[]>([]);
  const [bulkReason, setBulkReason] = useState("");
  const [bulkReviewResult, setBulkReviewResult] = useState<Array<{ eligibilityId: string; ok: boolean; message?: string }> | null>(null);
  const query = useQuery<{ reviews: NamedEmailEligibilityReview[] }>({
    queryKey: ["/api/lead-ops/sfp/named-email-eligibility-reviews"],
    queryFn: async () => (await apiRequest("GET", "/api/lead-ops/sfp/named-email-eligibility-reviews?limit=50")).json(),
    retry: false,
  });
  const reviewMutation = useMutation({
    mutationFn: async ({ row, decision }: { row: NamedEmailEligibilityReview; decision: "approved" | "rejected" }) => {
      const reason = (reasons[row.eligibility_id] ?? "").trim();
      if (reason.length < 8) throw new Error("Enter a review reason of at least 8 characters.");
      return (await apiRequest("POST", `/api/lead-ops/sfp/named-email-eligibility-reviews/${row.eligibility_id}`, {
        decision,
        reason,
        expectedUpdatedAt: row.updated_at,
        idempotencyKey: crypto.randomUUID(),
      })).json();
    },
    onSuccess: (_data, variables) => {
      toast({ title: "Eligibility decision recorded", description: "This decision affects policy eligibility only; it does not authorize enrollment or sending." });
      setReasons((current) => ({ ...current, [variables.row.eligibility_id]: "" }));
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/named-email-eligibility-reviews"] });
    },
    onError: (error: Error) => toast({ title: "Eligibility review failed", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const bulkReviewMutation = useMutation({
    mutationFn: async (decision: "approved" | "rejected") => {
      const selectedRows = (query.data?.reviews ?? [])
        .filter((row) => selectedReviewIds.includes(row.eligibility_id))
        .slice(0, 50);
      const results: Array<{ eligibilityId: string; ok: boolean; message?: string }> = [];
      // Keep the original per-item endpoint as the authority. Every item gets
      // a fresh server-side source/receipt/policy/suppression/CAS and
      // independent-reviewer check; one conflict does not stop later rows.
      for (const row of selectedRows) {
        try {
          await apiRequest("POST", `/api/lead-ops/sfp/named-email-eligibility-reviews/${row.eligibility_id}`, {
            decision,
            reason: bulkReason.trim(),
            expectedUpdatedAt: row.updated_at,
            idempotencyKey: crypto.randomUUID(),
          });
          results.push({ eligibilityId: row.eligibility_id, ok: true });
        } catch (error) {
          results.push({
            eligibilityId: row.eligibility_id,
            ok: false,
            message: humanErrorMessage(error),
          });
        }
      }
      return results;
    },
    onSuccess: (results) => {
      setBulkReviewResult(results);
      setSelectedReviewIds([]);
      toast({
        title: "Bounded named-email review finished",
        description: `${results.filter((result) => result.ok).length} decisions recorded; ${results.filter((result) => !result.ok).length} held for review.`,
        variant: results.some((result) => !result.ok) ? "destructive" : undefined,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/named-email-eligibility-reviews"] });
    },
    onError: (error: Error) => toast({ title: "Bulk review failed", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const toggleReviewSelection = (eligibilityId: string, checked: boolean) => {
    setSelectedReviewIds((current) => checked
      ? current.includes(eligibilityId) ? current : [...current, eligibilityId].slice(0, 50)
      : current.filter((id) => id !== eligibilityId));
  };
  if (user?.role !== "admin") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Named-email eligibility review</CardTitle>
        <CardDescription>
          Independently review fresh ZeroBounce-valid named addresses held by the active policy. Approval is not held-intent review, enrollment, or send authority.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Up to 50 at a time. Approving sends nothing.</span>
          <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}Refresh
          </Button>
        </div>
        {query.isError && <p className="text-sm text-red-700" role="alert">The review list could not be loaded. {humanErrorMessage(query.error)}</p>}
        {query.isLoading && <p className="text-sm text-muted-foreground">Loading eligibility reviews…</p>}
        {query.data?.reviews.length === 0 && <p className="text-sm text-muted-foreground">No current named-email eligibility reviews are awaiting decision.</p>}
        {query.data?.reviews.length ? (
          <div className="space-y-2 rounded-md border border-dashed p-3">
            <div className="text-xs text-muted-foreground">
              Select up to 50 current rows for sequential bulk review. Every decision is submitted to the existing independently-attributed per-item route; a self-review or stale item remains held without stopping other items.
            </div>
            <select className="w-full rounded-md border bg-background p-2 text-sm"
              aria-label="Bulk named-email review reason"
              value={bulkReason}
              onChange={(event) => setBulkReason(event.target.value)}
            >
              <option value="">Choose a reason for the selected records</option>
              <option value="Reviewed business recipient and company association">Business recipient — company association reviewed</option>
              <option value="Recipient is not associated with this company">Wrong company or recipient</option>
              <option value="Insufficient information to establish business recipient affiliation">Insufficient information to approve</option>
            </select>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={bulkReviewMutation.isPending || selectedReviewIds.length === 0 || selectedReviewIds.length > 50 || bulkReason.trim().length < 8}
                onClick={() => bulkReviewMutation.mutate("approved")}
              >
                {bulkReviewMutation.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                Approve selected ({selectedReviewIds.length})
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={bulkReviewMutation.isPending || selectedReviewIds.length === 0 || selectedReviewIds.length > 50 || bulkReason.trim().length < 8}
                onClick={() => bulkReviewMutation.mutate("rejected")}
              >
                Reject selected ({selectedReviewIds.length})
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedReviewIds([])} disabled={selectedReviewIds.length === 0 || bulkReviewMutation.isPending}>
                Clear selection
              </Button>
            </div>
            {bulkReviewResult && (
              <div className="space-y-1 text-xs" role="status">
                <div>Last batch: {bulkReviewResult.filter((result) => result.ok).length} recorded, {bulkReviewResult.filter((result) => !result.ok).length} not recorded.</div>
                {bulkReviewResult.filter((result) => !result.ok).map((result) => (
                  <div key={result.eligibilityId} className="text-destructive">
                    {result.eligibilityId}: {result.message ?? "review did not commit; row remains held"}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {query.data?.reviews.map((row) => (
          <div key={row.eligibility_id} className="rounded-md border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Checkbox
                aria-label={`Select named-email eligibility ${row.eligibility_id} for bulk review`}
                checked={selectedReviewIds.includes(row.eligibility_id)}
                onCheckedChange={(checked) => toggleReviewSelection(row.eligibility_id, checked === true)}
                disabled={bulkReviewMutation.isPending || (!selectedReviewIds.includes(row.eligibility_id) && selectedReviewIds.length >= 50)}
              />
              <Link href={`/dashboard/lead-ops/business/${row.business_id}`} className="text-sm font-semibold underline">
                {row.business_name || `Business #${row.business_id}`}
              </Link>
              <Badge variant="outline">{row.contact_email || row.masked_email || "Email masked"}</Badge>
              <Badge variant="secondary">ZeroBounce valid · {row.source_kind}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {row.contact_id && <Link className="underline" href={`/dashboard/contacts/${row.contact_id}`}>
                Open contact{row.contact_first_name ? ` · ${[row.contact_first_name, row.contact_last_name].filter(Boolean).join(" ")}` : ""}
              </Link>}
              <Link className="underline" href={`/dashboard/lead-ops/business/${row.business_id}`}>Open company record</Link>
              {row.business_website && <span>{row.business_website}</span>}
              <span>Validated {row.validation_at ? formatBusinessDateTime(row.validation_at) : "timestamp unavailable"}</span>
            </div>
            <p className="text-xs">
              ZeroBounce passed. The active outreach policy separately holds named addresses until a business-recipient decision is recorded.
              Choose a reason below; no typed explanation is required.
            </p>
            <p className="text-xs text-muted-foreground">
              Eligibility {row.eligibility_id} · validation expires {row.validation_expires_at ? formatBusinessDateTime(row.validation_expires_at) : "unknown"} · {row.decision_reason}
            </p>
            {row.latest_review_decision && <p className="text-xs">Latest separate decision: {row.latest_review_decision} by {row.latest_reviewer_id} — {row.latest_reason}</p>}
            <select className="w-full rounded-md border bg-background p-2 text-sm"
              aria-label={`Eligibility review reason for ${row.eligibility_id}`}
              value={reasons[row.eligibility_id] ?? ""}
              onChange={(event) => setReasons((current) => ({ ...current, [row.eligibility_id]: event.target.value }))}
            >
              <option value="">Choose the reason for your decision</option>
              <option value="Reviewed business recipient and company association">Business recipient — company association reviewed</option>
              <option value="Recipient is not associated with this company">Wrong company or recipient</option>
              <option value="Insufficient information to establish business recipient affiliation">Insufficient information to approve</option>
            </select>
            <div className="flex gap-2">
              <Button size="sm" disabled={reviewMutation.isPending || (reasons[row.eligibility_id] ?? "").trim().length < 8}
                onClick={() => reviewMutation.mutate({ row, decision: "approved" })}>Approve eligibility</Button>
              <Button size="sm" variant="outline" disabled={reviewMutation.isPending || (reasons[row.eligibility_id] ?? "").trim().length < 8}
                onClick={() => reviewMutation.mutate({ row, decision: "rejected" })}>Reject eligibility</Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function CanonicalBusinessPanel({ healthQueueDepth }: { healthQueueDepth: number | null }) {
  const { toast } = useToast();
  const [lookupId, setLookupId] = useState("");
  const [businessId, setBusinessId] = useState<number | null>(null);
  const businessQuery = useQuery<BusinessQueryResponse>({
    queryKey: [`/api/lead-ops/businesses/${businessId}`],
    queryFn: async () => {
      const res = await fetch(`/api/lead-ops/businesses/${businessId}`, { credentials: "include" });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
    enabled: businessId !== null,
  });

  const enrichMutation = useMutation({
    mutationFn: async (id: number) => {
      // Use apiRequest so the CSRF token is attached — raw fetch would return 403
      const res = await apiRequest("POST", `/api/lead-ops/businesses/${id}/enrich-free`);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Enrichment queued", description: "Free enrichment job enqueued for this business." });
      businessQuery.refetch();
    },
    onError: (e: Error) => toast({ title: "Failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const approveCatchAllMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/lead-ops/businesses/${id}/approve-catch-all`);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Catch-all approved", description: "Business approved for outreach. email_discovery_status unchanged." });
      businessQuery.refetch();
    },
    onError: (e: Error) => toast({ title: "Approval failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const approveMediumConfidenceMutation = useMutation({
    mutationFn: async ({ id, intentId }: { id: number; intentId: string }) => {
      const res = await apiRequest("POST", `/api/lead-ops/businesses/${id}/approve-medium-confidence-validation`, { intentId });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Medium-confidence approved", description: "Intent enabled for ZeroBounce validation." });
      businessQuery.refetch();
    },
    onError: (e: Error) => toast({ title: "Approval failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const biz = businessQuery.data?.business;
  const signals = businessQuery.data?.processorSignals ?? [];
  const winnerSelection = businessQuery.data?.winnerSelection ?? null;
  const pendingIntent = businessQuery.data?.pendingIntent ?? null;
  const isStale = businessQuery.data?.isStale ?? false;

  const signalTypeLabel = (t: string) => {
    if (t === "processor") return "💳";
    if (t === "pos") return "🖥️";
    if (t === "booking_platform") return "📅";
    if (t === "ecommerce_platform") return "🛒";
    return "📦";
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <CardTitle className="text-base">Check one business</CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Free lookups read a business’s own website and its public domain record.
              {healthQueueDepth !== null && (
                <span className="ml-2 font-medium text-foreground">
                  {healthQueueDepth.toLocaleString()} pending in queue.
                </span>
              )}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-4">
        <div className="flex items-center gap-2">
          <Input
            placeholder="Enter business ID…"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            className="h-8 text-sm w-40"
            onKeyDown={(e) => { if (e.key === "Enter") setBusinessId(Number(lookupId) || null); }}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5"
            onClick={() => setBusinessId(Number(lookupId) || null)}
            disabled={!lookupId || isNaN(Number(lookupId))}
          >
            Look up
          </Button>
        </div>

        {businessQuery.isLoading && (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-3/4" />
          </div>
        )}

        {businessQuery.isError && (
          <p className="text-sm text-destructive">
            {humanErrorMessage(businessQuery.error, "Failed to load business")}
          </p>
        )}

        {biz && (
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/10 p-3 space-y-2">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-medium text-sm">{biz.canonical_name ?? `Business #${biz.id}`}</div>
                  {biz.website_domain && (
                    <a
                      href={`https://${biz.website_domain}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-500 hover:underline"
                    >
                      {biz.website_domain}
                    </a>
                  )}
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {[biz.city, biz.state].filter(Boolean).join(", ")}
                    {biz.vertical && <> · {biz.vertical}</>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <Badge
                    variant="outline"
                    className={`text-xs px-1.5 py-0 h-5 ${freeEnrichStatusBadge(biz.free_enrichment_status)}`}
                  >
                    {biz.free_enrichment_status ?? "unprocessed"}
                  </Badge>
                  {biz.free_enrichment_completed_at && (
                    <div className="text-xs text-muted-foreground">
                      Enriched {formatBusinessDate(biz.free_enrichment_completed_at)}
                    </div>
                  )}
                </div>
              </div>

              {/* Processor/POS/booking/ecommerce signals as tags */}
              {signals.length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Detected signals</div>
                  <div className="flex flex-wrap gap-1">
                    {signals.map((s) => (
                      <Badge
                        key={s.id}
                        variant="outline"
                        className="text-xs px-1.5 py-0 h-5"
                        title={`${s.detection_method} · confidence ${Math.round(s.confidence_score * 100)}%`}
                      >
                        {signalTypeLabel(s.signal_type)} {s.vendor_name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Email count evidence (not raw emails) */}
              {biz.free_enrichment_evidence && (
                <div className="text-xs text-muted-foreground">
                  {typeof (biz.free_enrichment_evidence as any).jsonldEmailCount === "number" && (
                    <span className="mr-3">JSON-LD emails: {(biz.free_enrichment_evidence as any).jsonldEmailCount}</span>
                  )}
                  {typeof (biz.free_enrichment_evidence as any).contactPageEmailCount === "number" && (
                    <span>Contact-page emails: {(biz.free_enrichment_evidence as any).contactPageEmailCount}</span>
                  )}
                </div>
              )}

              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5 mt-1"
                onClick={() => enrichMutation.mutate(biz.id)}
                disabled={enrichMutation.isPending}
              >
                <RefreshCw className={`h-3 w-3 ${enrichMutation.isPending ? "animate-spin" : ""}`} />
                Enrich now
              </Button>
            </div>

            {/* ── MI-06: Email Discovery Status ──────────────────────────── */}
            <div className="rounded-lg border bg-muted/10 p-3 space-y-2">
              <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Email address</div>

              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className={`text-xs px-1.5 py-0 h-5 ${emailDiscoveryBadge(biz.email_discovery_status)}`}
                >
                  {biz.email_discovery_status ?? "not started"}
                </Badge>
                {isStale && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 h-5 bg-amber-100 text-amber-800 border-amber-200">
                    stale (90d+)
                  </Badge>
                )}
                {biz.email_validation_updated_at && (
                  <span className="text-xs text-muted-foreground">
                    Validated {formatBusinessDate(biz.email_validation_updated_at)}
                  </span>
                )}
              </div>

              {/* Winner candidate (masked — no raw email displayed) */}
              {winnerSelection && (
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <div>Winner: <span className="font-mono">{winnerSelection.masked_value ?? "***"}</span></div>
                  <div>Source: {winnerSelection.source} · Type: {winnerSelection.subject_type}</div>
                </div>
              )}

              {/* Catch-all approval banner */}
              {biz.email_discovery_status === "provider_catch_all" && !biz.email_outreach_catch_all_approved_at && (
                <div className="rounded border border-amber-200 bg-amber-50 dark:bg-amber-900/20 p-2 space-y-1.5">
                  <div className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    ⚠ Catch-all mail server — individual delivery unverifiable. Approve for outreach?
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-400">
                    This will not change the validation result. Outreach eligibility only.
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-xs gap-1"
                    onClick={() => {
                      if (confirm("Approve this catch-all address for outreach? This will not change the validation result.")) {
                        approveCatchAllMutation.mutate(biz.id);
                      }
                    }}
                    disabled={approveCatchAllMutation.isPending}
                  >
                    Approve for outreach
                  </Button>
                </div>
              )}

              {/* Catch-all already approved */}
              {biz.email_discovery_status === "provider_catch_all" && biz.email_outreach_catch_all_approved_at && (
                <div className="text-xs text-green-700 dark:text-green-400">
                  ✓ Catch-all approved for outreach by {biz.email_outreach_approved_by ?? "admin"} on{" "}
                  {formatBusinessDate(biz.email_outreach_catch_all_approved_at)}
                </div>
              )}

              {/* Medium-confidence approval banner — explicit operator approval
                  is required before attempting ZeroBounce validation. */}
              {pendingIntent && pendingIntent.approval_required && (
                <div className="rounded border border-blue-200 bg-blue-50 dark:bg-blue-900/20 p-2 space-y-1.5">
                  <div className="text-xs font-medium text-blue-800 dark:text-blue-300">
                    🔵 Apollo returned medium-confidence match. Approve to attempt ZeroBounce validation?
                  </div>
                  <div className="text-xs text-blue-700 dark:text-blue-400">
                    This does NOT approve for outreach — ZeroBounce must confirm validity first.
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-xs gap-1 border-amber-300 text-amber-700 hover:bg-amber-50"
                    onClick={() => {
                      if (confirm("Approve this medium-confidence match for ZeroBounce validation? This does not approve the result for outreach.")) {
                        approveMediumConfidenceMutation.mutate({ id: biz.id, intentId: pendingIntent.id });
                      }
                    }}
                    disabled={approveMediumConfidenceMutation.isPending}
                  >
                    Approve for validation
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Enrichment Queue Panel ───────────────────────────────────────────────────
interface EnrichmentJob {
  id: number;
  prospectId: number | null;
  listId: number | null;
  jobType: string;
  status: string | null;
  totalCount: number | null;
  processedCount: number | null;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string | null;
}

function jobStatusBadge(status: string | null) {
  if (status === "completed") return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300";
  if (status === "processing") return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300";
  if (status === "failed")     return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300";
  if (status === "cancelled")  return "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400";
  return "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300"; // pending
}

// TASK-1830: enrichment job controls are governed (503) until Gen-2 authorization.
// The panel renders job status read-only; retry/cancel buttons are hidden and replaced
// with a static notice until the governed state machine is promoted.
const ENRICHMENT_CONTROLS_GOVERNED = true;

function EnrichmentQueuePanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: jobs = [], isLoading, refetch } = useQuery<EnrichmentJob[]>({
    queryKey: ["/api/enrichment-jobs"],
    queryFn: async () => {
      const r = await fetch("/api/enrichment-jobs", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30000,
  });

  // patchJobMutation retained for future use when ENRICHMENT_CONTROLS_GOVERNED is lifted.
  const patchJobMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "pending" | "cancelled" }) => {
      const res = await apiRequest("PATCH", `/api/enrichment-jobs/${id}`, { status });
      return res.json();
    },
    onSuccess: (_data, vars) => {
      toast({
        title: vars.status === "cancelled" ? "Job cancelled" : "Job reset to pending",
        description: vars.status === "cancelled" ? "The job has been cancelled." : "The job will be retried on the next worker tick.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/enrichment-jobs"] });
    },
    onError: (e: Error) => toast({ title: "Failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const filtered = statusFilter === "all" ? jobs : jobs.filter(j => j.status === statusFilter);
  const counts = {
    total: jobs.length,
    pending: jobs.filter(j => j.status === "pending").length,
    processing: jobs.filter(j => j.status === "processing").length,
    completed: jobs.filter(j => j.status === "completed").length,
    failed: jobs.filter(j => j.status === "failed").length,
    cancelled: jobs.filter(j => j.status === "cancelled").length,
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-2">
            <ListTodo className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-base">Enrichment Queue</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {ENRICHMENT_CONTROLS_GOVERNED
                  ? "A list of enrichment work. Jobs cannot be changed here."
                  : "View, retry, or cancel individual enrichment jobs. Auto-refreshes every 30s."}
              </CardDescription>
            </div>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => refetch()} disabled={isLoading}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {/* Summary chips */}
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            { label: "All", value: "all", count: counts.total },
            { label: "Pending", value: "pending", count: counts.pending },
            { label: "Processing", value: "processing", count: counts.processing },
            { label: "Completed", value: "completed", count: counts.completed },
            { label: "Failed", value: "failed", count: counts.failed },
            { label: "Cancelled", value: "cancelled", count: counts.cancelled },
          ].map(({ label, value, count }) => (
            <button
              key={value}
              onClick={() => setStatusFilter(value)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                statusFilter === value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border hover:bg-muted"
              }`}
            >
              {label}
              <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-bold ${
                statusFilter === value ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}>{count}</span>
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div className="px-6 py-8 text-sm text-muted-foreground">Loading enrichment jobs…</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-8 text-sm text-muted-foreground text-center">
            {statusFilter === "all" ? "No enrichment work found." : `No ${statusFilter} jobs.`}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">ID</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Prospect / List</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Completed</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(0, 200).map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">#{job.id}</TableCell>
                    <TableCell className="text-xs">{job.jobType}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {job.prospectId ? `Prospect #${job.prospectId}` : job.listId ? `List #${job.listId}` : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-xs ${jobStatusBadge(job.status)}`}>
                        {job.status ?? "unknown"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {(job.totalCount ?? 0) > 0
                        ? `${job.processedCount ?? 0} / ${job.totalCount}`
                        : "—"}
                      {job.error && (
                        <span className="ml-1 text-red-500" title={job.error}>⚠</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {job.createdAt ? formatBusinessDateTime(job.createdAt) : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {job.completedAt ? formatBusinessDateTime(job.completedAt) : "—"}
                    </TableCell>
                    <TableCell>
                      {ENRICHMENT_CONTROLS_GOVERNED ? (
                        <span className="text-xs text-muted-foreground" title="Job controls require activation authorization — available in a future release">
                          Governed
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          {(job.status === "failed" || job.status === "cancelled") && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              title="Retry (reset to pending)"
                              disabled={patchJobMutation.isPending}
                              onClick={() => patchJobMutation.mutate({ id: job.id, status: "pending" })}
                            >
                              <RotateCw className="h-3.5 w-3.5 text-blue-600" />
                            </Button>
                          )}
                          {(job.status === "pending" || job.status === "processing") && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              title="Cancel job"
                              disabled={patchJobMutation.isPending}
                              onClick={() => patchJobMutation.mutate({ id: job.id, status: "cancelled" })}
                            >
                              <XCircle className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
// ─── MI-08: Businesses Tab ────────────────────────────────────────────────────
export function BusinessesTab({ userRole }: { userRole: string }) {
  const inventoryActorId = useAuth().user?.id;
  // List context lives in the address (replace, not push) so Back from a business restores the same page.
  const initialList = new URLSearchParams(window.location.search);
  const listParam = (key: string) => { const all = initialList.getAll(key); return all.length === 1 ? all[0] : ""; };
  const [search, setSearch] = useState(() => listParam("bq").slice(0, 200));
  const [verticalFilter, setVerticalFilter] = useState(() => listParam("bvertical").slice(0, 120));
  const [emailStatusFilter, setEmailStatusFilter] = useState(() => listParam("bemail").slice(0, 60));
  const [offset, setOffset] = useState(() => { const v = Number(listParam("boffset")); return Number.isInteger(v) && v >= 0 && v % 50 === 0 ? v : 0; });
  useEffect(() => {
    const url = new URL(window.location.href);
    const write = (key: string, value: string) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    write("bq", search); write("bvertical", verticalFilter); write("bemail", emailStatusFilter);
    write("boffset", offset ? String(offset) : "");
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", next);
    }
    // A business opened from this inventory returns to the same search, filters and page (validated per actor on read).
    const remembered = new URL("/dashboard/lead-ops", window.location.origin);
    remembered.searchParams.set("tab", "businesses");
    for (const key of ["bq", "bvertical", "bemail", "boffset"]) { const v = url.searchParams.get(key); if (v) remembered.searchParams.set(key, v); }
    rememberReturnUrl("inventory", inventoryActorId, `${remembered.pathname}${remembered.search}`);
  }, [search, verticalFilter, emailStatusFilter, offset, inventoryActorId]);
  const [selectedBusiness, setSelectedBusiness] = useState<BusinessListItem | null>(null);
  const [, navigateTo] = useLocation();
  const [bootstrapConfirmation, setBootstrapConfirmation] = useState("");
  const [bootstrapLimit, setBootstrapLimit] = useState("10");
  const [recordClassRepairConfirmation, setRecordClassRepairConfirmation] = useState("");
  // Preview and progress reads for the repair tools are heavy, so they start only when an admin opens that section.
  const [toolsOpen, setToolsOpen] = useState(false);
  const debouncedSearch = useDebouncedValue(search.trim());
  const LIMIT = 50;
  // Source vertical options from canonical businesses table, not legacy sunbiz_entities.
  const verticalsQuery = useQuery<{ verticals: Array<{ vertical: string; count: number }> }>({
    queryKey: ["/api/lead-ops/business-verticals"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/business-verticals", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    staleTime: 60_000,
  });
  const verticals = verticalsQuery.data?.verticals ?? [];

  const bootstrapPreviewQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/preview", bootstrapLimit],
    queryFn: async () => {
      const r = await fetch(`/api/lead-ops/sunbiz-bootstrap/preview?limit=${encodeURIComponent(bootstrapLimit)}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: userRole === "admin" && toolsOpen,
    staleTime: 10_000,
  });
  const bootstrapStatusQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/status"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sunbiz-bootstrap/status", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: userRole === "admin" && toolsOpen,
    refetchInterval: 15_000,
  });

  // Task #2002 completion: truthful corpus-level backfill run status, driven
  // by the recurring worker in server/services/sunbiz-full-backfill.ts.
  // Distinct from bootstrapStatusQuery above (which reports claim totals,
  // not run/cursor state).
  const backfillStatusQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/backfill-status"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sunbiz-bootstrap/backfill-status", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: userRole === "admin" && toolsOpen,
    refetchInterval: 10_000,
  });
  const backfillResumeMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/lead-ops/sunbiz-bootstrap/backfill/resume", {})).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/backfill-status"] }),
  });
  const backfillPauseMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/lead-ops/sunbiz-bootstrap/backfill/pause", {})).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/backfill-status"] }),
  });

  // One-time correction: businesses the Sunbiz bootstrap created before the
  // create.recordClass fix was published landed with record_class='unknown'
  // instead of 'canonical', making them invisible to this page, the
  // free-enrichment cohort, and MI-09 eligibility. Preview is read-only;
  // execution is guarded by a typed confirmation phrase bound to a
  // short-lived, single-use preview token, mirroring the bootstrap pattern
  // above. Safe to leave running indefinitely — once the cohort is empty,
  // preview always reports 0 and there is nothing left to run.
  const recordClassRepairPreviewQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/record-class-repair/preview"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sunbiz-bootstrap/record-class-repair/preview", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: userRole === "admin" && toolsOpen,
    staleTime: 10_000,
  });
  const recordClassRepairRunMutation = useMutation({
    mutationFn: async () => {
      const previewToken = recordClassRepairPreviewQuery.data?.previewToken;
      if (!previewToken) {
        const err: Error & { code?: string } = new Error("No active preview token — re-checking preview before you can run.");
        err.code = "no_active_preview_token";
        throw err;
      }
      try {
        const r = await apiRequest("POST", "/api/lead-ops/sunbiz-bootstrap/record-class-repair/run", {
          confirmation: recordClassRepairConfirmation,
          previewToken,
        });
        return await r.json();
      } catch (e) {
        const { code, reason } = parseApiRequestError(e instanceof Error ? e.message : String(e));
        const err: Error & { code?: string } = new Error(reason || (e instanceof Error ? e.message : String(e)));
        err.code = code;
        throw err;
      }
    },
    onSuccess: () => {
      setRecordClassRepairConfirmation("");
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/record-class-repair/preview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/businesses"] });
    },
    onError: (err: Error & { code?: string }) => {
      // Same rationale as the bootstrap mutation above: only force a fresh
      // preview/token when this one is actually dead, never on a typed
      // confirmation typo (which leaves the server-side token untouched).
      if (err?.code && err.code !== "typed_confirmation_required") {
        queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/record-class-repair/preview"] });
      }
    },
  });
  const bootstrapRunMutation = useMutation({
    mutationFn: async () => {
      // previewToken binds this run to the exact preview response the admin
      // is looking at (candidateCount + confirmationPhrase). It's single-use
      // and short-lived — if it's missing (preview hasn't loaded, or a prior
      // attempt already consumed it), re-fetch preview instead of running.
      const previewToken = bootstrapPreviewQuery.data?.previewToken;
      if (!previewToken) {
        const err: Error & { code?: string } = new Error("No active preview token — re-checking preview before you can run.");
        err.code = "no_active_preview_token";
        throw err;
      }
      try {
        const r = await apiRequest("POST", "/api/lead-ops/sunbiz-bootstrap/run", {
          limit: Number(bootstrapLimit),
          confirmation: bootstrapConfirmation,
          previewToken,
        });
        return await r.json();
      } catch (e) {
        // apiRequest() itself throws `Error(\`${status}: ${text}\`)` on any
        // non-OK response — it never returns the Response for us to inspect,
        // so the server's structured error code has to be recovered from the
        // thrown message via parseApiRequestError. The server only DELETES
        // the previewToken once limit+confirmation both validate (see
        // peekSunbizBootstrapPreviewToken in sunbiz-bootstrap.ts), so a
        // typed_confirmation_required rejection means the token is still
        // alive and reusable — onError uses this code to tell that apart
        // from a rejection that means the token is actually dead.
        const { code, reason } = parseApiRequestError(e instanceof Error ? e.message : String(e));
        const err: Error & { code?: string } = new Error(reason || (e instanceof Error ? e.message : String(e)));
        err.code = code;
        throw err;
      }
    },
    onSuccess: () => {
      setBootstrapConfirmation("");
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/preview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/status"] });
    },
    onError: (err: Error & { code?: string }) => {
      // Only force a fresh preview/token when THIS token is actually dead
      // (missing, expired, already consumed/reused, or minted for a
      // different limit) — never on typed_confirmation_required. A
      // confirmation typo leaves the server-side token untouched, so
      // refetching here would throw away a still-valid token and risk
      // showing the operator a changed candidate count just for correcting
      // a typo.
      if (err?.code && err.code !== "typed_confirmation_required") {
        queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sunbiz-bootstrap/preview"] });
      }
    },
  });

  const params = new URLSearchParams({
    limit: String(LIMIT),
    offset: String(offset),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(verticalFilter ? { vertical: verticalFilter } : {}),
    ...(emailStatusFilter ? { emailStatus: emailStatusFilter } : {}),
  });

  const { data, isLoading, isError, error,refetch,dataUpdatedAt,isFetching } = useQuery<{ businesses: BusinessListItem[]; total: number | null }>({
    queryKey: ["/api/lead-ops/businesses", debouncedSearch, verticalFilter, emailStatusFilter, offset],
    queryFn: async ({signal}) => {
      const r = await fetch(`/api/lead-ops/businesses?${params}`, { credentials: "include",signal:readDeadline(signal, 10000) });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    placeholderData: undefined,
    retry:false,
  });

  const businesses = data?.businesses ?? [];
  const total = data?.total ?? null;
  const totalPages = total === null ? null : Math.ceil(total / LIMIT);
  const page = Math.floor(offset / LIMIT);
  const failed = isError && !data;
  const lastPage = total === null ? businesses.length < LIMIT : offset + LIMIT >= total;
  const emptyText = debouncedSearch || verticalFilter || emailStatusFilter
    ? "No businesses match your current filters." : "No businesses yet. They appear here once registry or imported records are matched.";

  return (
    <div className="space-y-4">
      <ReadStatus query={{data,isLoading,isError,refetch,dataUpdatedAt,isFetching}} source="Business inventory" scope="Current business filters"/>
      {/* Detail panel removed — clicking a row navigates to /dashboard/lead-ops/business/:id */}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative min-w-[180px] basis-full sm:max-w-sm sm:flex-1 sm:basis-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Search company or website"
            className="h-11 pl-9 text-base md:h-9 md:text-sm"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }}
            aria-label="Search businesses"
          />
        </div>
        <Select value={verticalFilter || "all"} onValueChange={(v) => { setVerticalFilter(v === "all" ? "" : v); setOffset(0); }}>
          <SelectTrigger className="h-11 w-44 md:h-9" aria-label="Filter by industry">
            <SelectValue placeholder="All industries" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {verticals.map((v) => (
              <SelectItem key={v.vertical} value={v.vertical}>{plainLabel(v.vertical)} ({v.count.toLocaleString()})</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={emailStatusFilter || "all"} onValueChange={(v) => { setEmailStatusFilter(v === "all" ? "" : v); setOffset(0); }}>
          <SelectTrigger className="h-11 w-48 md:h-9" aria-label="Filter by email status">
            <SelectValue placeholder="All email statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All email statuses</SelectItem>
            <SelectItem value="provider_valid">Valid</SelectItem>
            <SelectItem value="provider_catch_all">Accepts all mail</SelectItem>
            <SelectItem value="provider_invalid">Invalid</SelectItem>
            <SelectItem value="discovered">Found, not checked</SelectItem>
            <SelectItem value="no_valid_candidate">No address found</SelectItem>
          </SelectContent>
        </Select>
        <div className="text-sm text-muted-foreground ml-auto">
          {total !== null ? plural(total, "business", "businesses") : failed ? "Business count unavailable" : "Counting businesses"}
        </div>
      </div>

      {failed && <ReadProblem error={error} subject="The business list" onRetry={() => void refetch()} retrying={isFetching} testId="business-list-problem" />}

      {/* Mobile card list (≤768px) */}
      <div className="md:hidden space-y-3">
        {isLoading
          ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-lg" />)
          : failed ? null : businesses.length === 0
            ? <p className="text-sm text-muted-foreground py-8 text-center">{emptyText}</p>
            : businesses.map((b) => (
                <MobileBusinessCard key={b.id} business={b} onTap={(biz) => navigateTo(`/dashboard/lead-ops/business/${biz.id}`)} />
              ))
        }
      </div>

      {/* Desktop table (>768px) */}
      <Card className={failed ? "hidden" : "hidden md:block shadow-sm"}>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Enrichment</TableHead>
                  <TableHead>Fit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading
                  ? Array.from({ length: 8 }).map((_, i) => (
                      <TableRow key={i}>
                        {Array.from({ length: 6 }).map((_, j) => (
                          <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                        ))}
                      </TableRow>
                    ))
                  : businesses.length === 0
                    ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">{emptyText}</TableCell>
                      </TableRow>
                    )
                    : businesses.map((b) => (
                        <TableRow key={b.id} className="h-14 cursor-pointer hover:bg-muted/30" onClick={() => navigateTo(`/dashboard/lead-ops/business/${b.id}`)}>
                          <TableCell className="py-1.5 font-medium">
                            <div className="w-56 max-w-full">
                            <Link href={`/dashboard/lead-ops/business/${b.id}`} onClick={(e) => e.stopPropagation()}
                              className="block truncate underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                              title={b.canonical_name ?? undefined}
                              aria-label={`Open business ${b.canonical_name ?? b.id}`}>{b.canonical_name ?? `Business #${b.id}`}</Link>
                            {b.website_domain && (
                              <a
                                href={b.website_domain.startsWith("http") ? b.website_domain : `https://${b.website_domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-0.5 truncate text-xs font-normal text-blue-600 hover:underline dark:text-blue-400"
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Open ${b.website_domain}`}
                              >
                                <span className="truncate">{b.website_domain}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                              </a>
                            )}
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-sm text-muted-foreground">
                            <div className="max-w-40 truncate">{[b.city, b.state].filter(Boolean).join(", ") || NOT_RECORDED}</div>
                          </TableCell>
                          <TableCell className="py-1.5 text-sm">
                            <div className="max-w-44 truncate">{businessIndustry(b)}</div>
                            {b.sfpClassification && <div className="max-w-44 truncate text-xs text-muted-foreground">South Florida review: {plainLabel(b.sfpClassification.outcome)}</div>}
                          </TableCell>
                          <TableCell className="py-1.5 text-sm">
                            <div className="max-w-52 truncate">{businessEmailStatus(b)}</div>
                            {(b.emailEvidenceDisplay?.candidateCount ?? 0) > 0 && (
                              <div className="max-w-52 truncate text-xs text-muted-foreground" title="Found addresses cannot be used for sending until they are checked.">
                                {b.emailEvidenceDisplay!.maskedCandidateEmailPreview ?? plural(b.emailEvidenceDisplay!.candidateCount, "address", "addresses")}, not checked
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="py-1.5 text-sm">
                            {plainLabel(b.free_enrichment_status, "Not started")}
                            {b.field_claim_status === "claimed" && <div className="text-xs text-amber-700 dark:text-amber-400">Field visit claimed</div>}
                          </TableCell>
                          <TableCell className="py-1.5 text-sm font-medium">{b.fit_tier ?? "—"}</TableCell>
                        </TableRow>
                      ))
                }
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Pagination */}
      {(offset > 0 || !lastPage) && (
        <div className="flex items-center justify-between">
          <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - LIMIT))} className="min-h-11 gap-1.5 md:min-h-9">
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-sm text-muted-foreground">Page {page + 1}{totalPages === null ? "" : ` of ${totalPages}`}</span>
          <Button variant="outline" size="sm" disabled={lastPage} onClick={() => setOffset(offset + LIMIT)} className="min-h-11 gap-1.5 md:min-h-9">
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
      {userRole === "admin" && (
        <details className="space-y-4 border-t pt-6" data-testid="business-privileged-tools" onToggle={(event) => setToolsOpen(event.currentTarget.open)}>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Admin repair tools</summary>
          <div>
            <h2 id="business-tools-heading" className="text-lg font-semibold">Repair tools</h2>
            <p className="text-sm text-muted-foreground">Admins only. Opening this section changes nothing.</p>
          </div>
      {userRole === "admin" && (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Add businesses from the Florida registry</CardTitle>
            <CardDescription className="text-xs">
              Up to 25 at a time, and only when you run it. A filing that was already added is never added twice.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs">Batch size
                <Input className="h-8 w-20 mt-1" type="number" min={1} max={25} value={bootstrapLimit}
                  onChange={(e) => setBootstrapLimit(String(Math.min(25, Math.max(1, Math.floor(Number(e.target.value) || 1)))))} />
              </label>
              <div className="text-xs text-muted-foreground">
                {bootstrapPreviewQuery.isLoading ? "Checking what this batch would do" : <>
                This batch has <strong>{countText(bootstrapPreviewQuery.data?.candidateCount)}</strong> filings:
                {" "}{countText(bootstrapPreviewQuery.data?.wouldCreate)} new, {countText(bootstrapPreviewQuery.data?.wouldMatchExisting)} already
                known, {countText(bootstrapPreviewQuery.data?.wouldDefer)} left for later.</>}
              </div>
            </div>
            {bootstrapPreviewQuery.data?.candidates?.length > 0 && (
              <div className="text-xs text-muted-foreground">
                For example: {bootstrapPreviewQuery.data.candidates.slice(0, 5).map((c: any) => `${c.entityName} (${plainLabel(c.outcome).toLowerCase()})`).join(", ")}
              </div>
            )}
            <div className="flex flex-wrap gap-2 items-end">
              <label className="text-xs flex-1 min-w-[240px]">Type confirmation
                <Input className="h-8 mt-1 font-mono" placeholder={`RUN SUNBIZ BOOTSTRAP ${bootstrapPreviewQuery.data?.candidateCount ?? "N"}`}
                  value={bootstrapConfirmation} onChange={(e) => setBootstrapConfirmation(e.target.value)} />
              </label>
              <Button size="sm" variant="outline"
                disabled={bootstrapRunMutation.isPending || !bootstrapPreviewQuery.data?.candidateCount || !bootstrapPreviewQuery.data?.previewToken}
                onClick={() => bootstrapRunMutation.mutate()}>
                {bootstrapRunMutation.isPending ? "Running" : "Run this batch"}
              </Button>
            </div>
            {bootstrapRunMutation.error && <p className="text-xs text-red-600">{humanErrorMessage(bootstrapRunMutation.error)}</p>}
            {bootstrapStatusQuery.data && (
              <>
                <div className="text-xs text-muted-foreground">
                  So far: {countText(bootstrapStatusQuery.data.claimed)} picked up, {countText(bootstrapStatusQuery.data.created)} added, {countText(bootstrapStatusQuery.data.failed)} failed.
                  Last finished {bootstrapStatusQuery.data.last_completed_at ? formatBusinessDateTime(bootstrapStatusQuery.data.last_completed_at) : "—"}.
                </div>
                <div className="text-xs text-muted-foreground">
                  Failed filings can be tried again in a later batch.
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
      {userRole === "admin" && (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Add the whole Florida registry</CardTitle>
            <CardDescription className="text-xs">
              Works through the hot and warm registry records in small batches, about once a minute. It is off until you
              resume it. Pausing lets the current batch finish and starts no more.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                backfillStatusQuery.data?.status === "running" ? "bg-green-100 text-green-800" :
                backfillStatusQuery.data?.status === "paused" ? "bg-amber-100 text-amber-800" :
                backfillStatusQuery.data?.status === "completed" ? "bg-blue-100 text-blue-800" :
                backfillStatusQuery.data?.status === "failed" ? "bg-red-100 text-red-800" :
                "bg-muted text-muted-foreground"
              }`}>
                {backfillStatusQuery.data ? plainLabel(backfillStatusQuery.data.status, "Not started") : "Status unavailable"}
              </span>
              {backfillStatusQuery.data?.status === "running" && backfillStatusQuery.data?.workerCapability?.active === false && (
                <span className="text-xs font-medium px-2 py-0.5 rounded bg-red-100 text-red-800" data-testid="badge-worker-capability-not-active">
                  Not advancing
                </span>
              )}
              {backfillStatusQuery.data?.status === "running" ? (
                <Button size="sm" variant="outline" disabled={backfillPauseMutation.isPending}
                  onClick={() => backfillPauseMutation.mutate()}>
                  {backfillPauseMutation.isPending ? "Pausing…" : "Pause"}
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={backfillResumeMutation.isPending}
                  onClick={() => backfillResumeMutation.mutate()}>
                  {backfillResumeMutation.isPending ? "Resuming…" : "Resume"}
                </Button>
              )}
            </div>
            {backfillStatusQuery.data?.status === "running" && backfillStatusQuery.data?.workerCapability?.active === false && (
              <div className="text-xs text-red-600">
                This is switched on, but the background process that does the work is not running, so nothing is being added.
                A developer needs to enable the registry job on the server.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                backfillStatusQuery.data?.phase === "south_florida" ? "bg-sky-100 text-sky-800" :
                backfillStatusQuery.data?.phase === "remaining" ? "bg-indigo-100 text-indigo-800" :
                "bg-blue-100 text-blue-800"
              }`} data-testid="badge-backfill-phase">
                {backfillStatusQuery.data?.phase === "south_florida" ? "Step 1 of 2: South Florida" :
                 backfillStatusQuery.data?.phase === "remaining" ? "Step 2 of 2: the rest of Florida" :
                 "Both steps complete"}
              </span>
            </div>
            <div className="text-xs text-muted-foreground" data-testid="text-backfill-soflo-lane">
              South Florida: {countText(backfillStatusQuery.data?.southFlorida?.processedCount)} done,
              {" "}{countText(backfillStatusQuery.data?.southFlorida?.deadLetterCount)} could not be added,
              {" "}about {countText(backfillStatusQuery.data?.southFlorida?.remainingEligible)} left.
            </div>
            <div className="text-xs text-muted-foreground" data-testid="text-backfill-remaining-lane">
              Rest of Florida: {countText(backfillStatusQuery.data?.remainingUniverse?.processedCount)} done,
              {" "}{countText(backfillStatusQuery.data?.remainingUniverse?.deadLetterCount)} could not be added,
              {" "}about {countText(backfillStatusQuery.data?.remainingUniverse?.remainingEligible)} left.
            </div>
            <div className="text-xs text-muted-foreground">
              Total: {countText(backfillStatusQuery.data?.processedCount)} done, {countText(backfillStatusQuery.data?.deadLetterCount)} could not be added.
              Last batch {backfillStatusQuery.data?.lastBatchAt ? formatBusinessDateTime(backfillStatusQuery.data.lastBatchAt) : "not run yet"}.
            </div>
            {backfillStatusQuery.data?.lastError && (
              <div className="text-xs text-red-600">Last problem: {toReadableText(backfillStatusQuery.data.lastError, { strict: true, fallback: "The last batch failed. The server log has the details." })}</div>
            )}
          </CardContent>
        </Card>
      )}
      {userRole === "admin" && (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Show registry businesses that were hidden by mistake</CardTitle>
            <CardDescription className="text-xs">
              Some businesses added from the registry were saved without a type, which hides them from this list and
              from enrichment. This sets the type. Once none are left it has nothing to do.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <div className="text-xs text-muted-foreground">
              Hidden businesses found: <strong>{countText(recordClassRepairPreviewQuery.data?.cohortCount)}</strong>
              {recordClassRepairPreviewQuery.isFetching && " (checking)"}
            </div>
            {recordClassRepairPreviewQuery.data?.rows?.length > 0 && (
              <div className="text-xs text-muted-foreground">
                For example: {recordClassRepairPreviewQuery.data.rows.slice(0, 5).map((r: any) => r.canonicalName).join(", ")}
              </div>
            )}
            {recordClassRepairPreviewQuery.data?.cohortCount === 0 && (
              <div className="text-xs text-muted-foreground">Nothing to repair right now.</div>
            )}
            <div className="flex flex-wrap gap-2 items-end">
              <label className="text-xs flex-1 min-w-[240px]">Type confirmation
                <Input
                  className="h-8 mt-1 font-mono"
                  placeholder={recordClassRepairPreviewQuery.data?.confirmationPhrase ?? "REPAIR SUNBIZ RECORD CLASS N"}
                  value={recordClassRepairConfirmation}
                  onChange={(e) => setRecordClassRepairConfirmation(e.target.value)}
                />
              </label>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  recordClassRepairRunMutation.isPending ||
                  !recordClassRepairPreviewQuery.data?.cohortCount ||
                  !recordClassRepairPreviewQuery.data?.previewToken
                }
                onClick={() => recordClassRepairRunMutation.mutate()}
              >
                {recordClassRepairRunMutation.isPending ? "Running" : "Run repair"}
              </Button>
            </div>
            {recordClassRepairRunMutation.error && (
              <p className="text-xs text-red-600">{humanErrorMessage(recordClassRepairRunMutation.error)}</p>
            )}
            {recordClassRepairRunMutation.data && (
              <div className="text-xs text-muted-foreground">
                Fixed {recordClassRepairRunMutation.data.repairedCount} of {recordClassRepairRunMutation.data.attemptedCount}.
              </div>
            )}
          </CardContent>
        </Card>
      )}
        </details>
      )}
    </div>
  );
}

const AREA_LABEL = {
  inventory: "Inventory", "sources-imports": "Sources & Imports", enrichment: "Enrichment",
  "qualification-staging": "Qualification & Staging", "program-health": "Program Health",
} as const;
/** First leaf opened by an area link. Canonical keeps its own view parameter. */
const AREA_ENTRY = {
  inventory: "businesses", "sources-imports": "prospects", enrichment: "canonical&canonicalView=pipeline",
  "qualification-staging": "staging", "program-health": "health",
} as const;

export default function LeadOpsCenter() {
  const { user } = useAuth();
  const { toast } = useToast();

  // ── Tab state (MI-08 + #1957 consolidation) ─────────────────────────────────
  const urlSearch = useSearch();
  const [, navigate] = useLocation();
  const VALID_TABS = ["businesses", "prospects", "imports", "staging", "sources", "census", "intelligence", "quality", "pipeline", "pilot", "health", "sfp", "provider-results", "canonical"] as const;
  const STAGING_SUBTABS = ["master-leads", "promotion-review"] as const;
  const tabFromUrl = (() => {
    const t = new URLSearchParams(urlSearch).get("tab");
    return t && (VALID_TABS as readonly string[]).includes(t) ? t : "businesses";
  })();
  const [activeTab, setActiveTabState] = useState(tabFromUrl);
  const areaTabs = prospectingAreaTabs[prospectingAreaForTab(activeTab)] as readonly string[];
  const inArea = (tab: string) => areaTabs.includes(tab);
  const stagingTabFromUrl = (() => {
    const t = new URLSearchParams(urlSearch).get("stagingTab");
    return t && (STAGING_SUBTABS as readonly string[]).includes(t) ? t : "master-leads";
  })();
  const [stagingTab, setStagingTab] = useState(stagingTabFromUrl);

  useEffect(() => {
    setActiveTabState(tabFromUrl);
    setStagingTab(stagingTabFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearch]);

  // Typed context (contact/business/deal/source IDs, `from`) survives a tab change; stale list or paging state does not.
  // Each user choice is a pushed entry so Back/Forward restore the previous tab.
  const setActiveTab = (value: string) => {
    setActiveTabState(value);
    navigate(typedTabUrl("/dashboard/lead-ops", urlSearch, window.location.hash, { tab: value }));
  };

  const handleStagingTabChange = (value: string) => {
    setStagingTab(value);
    navigate(typedTabUrl("/dashboard/lead-ops", urlSearch, window.location.hash, { tab: "staging", stagingTab: value }));
  };

  // ── Filter / pagination state ──────────────────────────────────────────────
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim());
  const [filterStatus,    setFilterStatus]    = useState("all");
  const [filterScore,     setFilterScore]     = useState("all");
  const [filterVertical,  setFilterVertical]  = useState("all");
  const [filterContactable, setFilterContactable] = useState(false);
  const [filterNoContact,   setFilterNoContact]   = useState(false);
  const [filterTag,         setFilterTag]         = useState("all");
  const LIMIT = 50;
  // ── Selection state ────────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // ── AI analysis ───────────────────────────────────────────────────────────
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysis | null>(null);
  const [showAI, setShowAI] = useState(false);

  // ── Queries ────────────────────────────────────────────────────────────────
  // Heavy readers belong to the selected child only: they load on entry, refresh on explicit action,
  // carry the cancellation signal and are keyed by actor. No background polling.
  const onPipeline = activeTab === "pipeline";
  const crmFetch = async (url: string, signal?: AbortSignal) => {
    const r = await fetch(url, { credentials: "include", signal });
    if (!r.ok) throw new ApiRequestError(r.status, await r.text());
    return r.json();
  };
  const statsQuery = useCrmQuery<LeadOpsStats>({
    queryKey: ["/api/lead-ops/stats"],
    queryFn: ({ signal }) => crmFetch("/api/lead-ops/stats", signal),
    enabled: onPipeline,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const healthQuery = useCrmQuery<LeadOpsHealth|PreparingLeadHealth>({
    queryKey: ["/api/lead-ops/health"],
    queryFn: ({ signal }) => crmFetch("/api/lead-ops/health", signal),
    enabled: onPipeline,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry:false,
  });

  const freeLaneHealthQuery = useCrmQuery<any>({
    queryKey: ["/api/lead-ops/enrichment-program-health"],
    queryFn: ({ signal }) => crmFetch("/api/lead-ops/enrichment-program-health", signal),
    enabled: onPipeline,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const configQuery = useQuery<LeadOpsConfig>({
    queryKey: ["/api/lead-ops/config"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/config", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const entitiesParams = new URLSearchParams({
    page: String(page), limit: String(LIMIT),
    ...(filterStatus   !== "all" ? { status:  filterStatus   } : {}),
    ...(filterScore    !== "all" ? { score:   filterScore    } : {}),
    ...(filterVertical !== "all" ? { vertical: filterVertical } : {}),
    ...(filterContactable ? { contactable: "true" } : {}),
    ...(filterNoContact   ? { noContact:   "true" } : {}),
    ...(filterTag !== "all" ? { tag: filterTag } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
  });

  const entitiesQuery = useCrmQuery<{ data: LeadEntity[]; total: number | null; page: number; limit: number }>({
    queryKey: ["/api/lead-ops/entities", page, filterStatus, filterScore, filterVertical, filterContactable, filterNoContact, filterTag, debouncedSearch],
    queryFn: ({ signal }) => crmFetch(`/api/lead-ops/entities?${entitiesParams}`, signal),
    enabled: onPipeline,
  });

  const entities = entitiesQuery.data?.data || [];
  const total    = entitiesQuery.data?.total ?? null;
  const totalPages = total === null ? null : Math.ceil(total / LIMIT);
  const lastPage = totalPages === null ? entities.length < LIMIT : page >= totalPages - 1;

  const stagingCountsQuery = useCrmQuery<Record<string, number>>({
    queryKey: ["/api/lead-ops/staging-counts"],
    queryFn: ({ signal }) => crmFetch("/api/lead-ops/staging-counts", signal),
    enabled: activeTab === "staging",
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // ── Mutations ──────────────────────────────────────────────────────────────
  // NOTE: legacy bulk/single-row enrichment mutation removed — CRO-03 provider
  // transport is disabled, so it always threw. Both entry points (the bulk
  // "Enrich Selected" action and the per-row re-enrich button) are now
  // unconditionally disabled instead (#1957).

  const aiSegmentMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/ai-segment", { sampleSize: 150 });
      return r.json();
    },
    onSuccess: (data: AiAnalysis) => {
      setAiAnalysis(data);
      setShowAI(true);
    },
    onError: (e: Error) => toast({ title: "AI analysis failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const writebackMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/run-writeback", { limit: 2000 });
      return r.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Owner data synced", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/stats"] });
    },
    onError: (e: Error) => toast({ title: "Sync failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const clearSlaMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/clear-sla-tasks", {});
      return r.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "SLA tasks cleared", description: data.message });
    },
    onError: (e: Error) => toast({ title: "Failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const resetJobsMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/reset-stuck-jobs", {});
      return r.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Queue reset", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/health"] });
    },
    onError: (e: Error) => toast({ title: "Reset failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const convertToProspectsMutation = useMutation({
    mutationFn: async (entityIds: number[]) => {
      const r = await apiRequest("POST", "/api/sunbiz/convert-batch", { entityIds });
      return r.json();
    },
    onSuccess: (data: { converted: number }) => {
      toast({ title: "Converted", description: `${data.converted} entities pushed to Source Prospects.` });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/entities"] });
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      setSelectedIds(new Set());
    },
    onError: (e: Error) => toast({ title: "Conversion failed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  // ── Selection helpers ──────────────────────────────────────────────────────
  const allPageSelected = entities.length > 0 && entities.every(e => selectedIds.has(e.id));
  const someSelected    = selectedIds.size > 0;

  const toggleAll = useCallback(() => {
    if (allPageSelected) {
      setSelectedIds(prev => { const next = new Set(prev); entities.forEach(e => next.delete(e.id)); return next; });
    } else {
      setSelectedIds(prev => { const next = new Set(prev); entities.forEach(e => next.add(e.id)); return next; });
    }
  }, [entities, allPageSelected]);

  const toggleOne = useCallback((id: number) => {
    setSelectedIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  }, []);

  const stats = statsQuery.data;

  // ── Stat cards ─────────────────────────────────────────────────────────────
  const statCards = [
    { label: "Total leads",        value: countText(stats?.total), icon: Users,       color: "text-gray-700 dark:text-gray-300" },
    { label: "Processed",    value: countText(stats?.processing_completed), icon: CheckCircle,  color: "text-green-600 dark:text-green-400" },
    { label: "Waiting",value: countText(stats?.pending_processing), icon: Clock,        color: "text-yellow-600 dark:text-yellow-400" },
    { label: "With email",    value: countText(stats?.current_email_inventory), icon: Mail,         color: "text-blue-600 dark:text-blue-400" },
    { label: "With phone",    value: countText(stats?.current_phone_inventory), icon: Phone,        color: "text-indigo-600 dark:text-indigo-400" },
    { label: "Hot leads",          value: countText(stats?.hot), icon: TrendingUp,   color: "text-red-600 dark:text-red-400" },
  ];

  const healthPending=isPreparingLeadHealth(healthQuery.data);
  const health=healthPending?undefined:healthQuery.data as LeadOpsHealth|undefined;
  const config = configQuery.data;

  return (
    <div className="space-y-6 pb-12">

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageTitle className="text-2xl font-bold tracking-tight">Lead Operations Center</PageTitle>
          <p className="text-muted-foreground text-sm mt-0.5">
            Businesses, sources and enrichment before outreach.
          </p>
        </div>
        {/* Occasional repair actions live behind a named disclosure so the first screen is for prospecting work. The actions,
            their role checks and their server routes are unchanged; only where they are offered moved. */}
        <details className="rounded-md border bg-card text-card-foreground px-3 text-sm sm:max-w-sm" data-testid="lead-ops-maintenance">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-medium" data-testid="lead-ops-maintenance-summary">
            Maintenance tools
          </summary>
          <div className="space-y-2 pb-3">
            <p className="text-xs text-muted-foreground">Occasional repair actions. They change records, so they are kept out of the daily view.</p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline" size="sm"
            onClick={() => writebackMutation.mutate()}
            disabled={writebackMutation.isPending}
            className="gap-1.5 bg-card text-card-foreground"
          >
            {writebackMutation.isPending ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Sync Owner Data
          </Button>

          {user?.role === "admin" && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 border-red-200 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950">
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear SLA Flood
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear stuck SLA tasks?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will resolve all pending "SLA Alert" tasks for leads that have no email and no phone — contacts that can't be reached yet. They'll be re-created automatically once enrichment adds contact data.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-red-600 hover:bg-red-700"
                    onClick={() => clearSlaMutation.mutate()}
                  >
                    Clear Tasks
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
          </div>
        </details>
      </div>

      {/* ── Five Prospecting areas; the leaf tabs below are the secondary selector for the current area ── */}
      <CrmAreaNav
        current={`/dashboard/lead-ops?tab=${AREA_ENTRY[prospectingAreaForTab(activeTab)]}`}
        entries={prospectingAreas.map(area => ({
          label: AREA_LABEL[area],
          href: `/dashboard/lead-ops?tab=${AREA_ENTRY[area]}`,
          allowed: true,
        }))}
      />

      {/* ── MI-08: Unified Lead Ops Workspace Tabs ───────────────────────────── */}
      <PageHeadingLevel level={2}>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        {/* inArea: leaf tabs shown for the active area. Hidden tabs stay valid compatibility URLs. */}
        <TabsList className={areaTabs.length > 1 ? "flex-wrap h-auto gap-1" : "sr-only"} aria-label="Lead Ops workspace tabs">
          <TabsTrigger value="businesses" className={inArea("businesses") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <Building2 className="h-4 w-4" aria-hidden /> Businesses
          </TabsTrigger>
          <TabsTrigger value="prospects" className={inArea("prospects") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <Layers className="h-4 w-4" aria-hidden /> Source Prospects
          </TabsTrigger>
          <TabsTrigger value="imports" className={inArea("imports") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <GitBranch className="h-4 w-4" aria-hidden /> Imports
          </TabsTrigger>
          <TabsTrigger value="staging" className={inArea("staging") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <GitBranch className="h-4 w-4" aria-hidden /> Staging &amp; Promotion
          </TabsTrigger>
          <TabsTrigger value="sources" className={inArea("sources") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <Layers className="h-4 w-4" aria-hidden /> Sources
          </TabsTrigger>
          <TabsTrigger value="census" className={inArea("census") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <BarChart3 className="h-4 w-4" aria-hidden /> Census
          </TabsTrigger>
          <TabsTrigger value="intelligence" className={inArea("intelligence") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <BarChart3 className="h-4 w-4" aria-hidden /> Intelligence
          </TabsTrigger>
          <TabsTrigger value="quality" className={inArea("quality") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <HeartPulse className="h-4 w-4" aria-hidden /> Data Quality
          </TabsTrigger>
          <TabsTrigger value="pipeline" className={inArea("pipeline") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <TrendingUp className="h-4 w-4" aria-hidden /> Inbound Operations
          </TabsTrigger>
          <TabsTrigger value="sfp" className={inArea("sfp") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <MapPin className="h-4 w-4" aria-hidden /> South Florida Prospecting
          </TabsTrigger>
          <TabsTrigger value="provider-results" className={inArea("provider-results") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <Activity className="h-4 w-4" aria-hidden /> Provider Results
          </TabsTrigger>
          <TabsTrigger value="pilot" className={inArea("pilot") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            Pilot history (read-only)
          </TabsTrigger>
          <TabsTrigger value="health" className={inArea("health") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <HeartPulse className="h-4 w-4" aria-hidden /> Enrichment Program Health
          </TabsTrigger>
          <TabsTrigger value="canonical" className={inArea("canonical") ? "gap-1.5 min-h-[44px] text-sm" : "hidden"}>
            <GitBranch className="h-4 w-4" aria-hidden /> Canonical Enrichment
          </TabsTrigger>
        </TabsList>

        <TabsContent value="canonical" className="space-y-4">
          <CanonicalEnrichment embedded />
        </TabsContent>

        <TabsContent value="prospects" className="space-y-4">
          <Prospects />
        </TabsContent>

        <TabsContent value="imports" className="space-y-4">
          <ScheduledDiscoveryPanel />
          <LeadImports />
        </TabsContent>

        {/* ── Businesses tab ─────────────────────────────────────────────── */}
        <TabsContent value="businesses" className="space-y-4">
          <BusinessesTab userRole={user?.role ?? "agent"} />
          {user?.role === "admin" && <BusinessAdminContext renderReconciliation={(contactId) => <ContactBusinessReconciliationPanel contactId={contactId} />} />}
        </TabsContent>

        {/* ── Staging & Promotion tab: Master Leads (all-origin inventory) vs
             Promotion Review (MI-07 controlled-cohort pipeline), split per #1957 ── */}
        <TabsContent value="staging" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Pipeline staging inventory</CardTitle>
              <CardDescription className="text-xs">
                Where imported records are now. Moving them forward is a separate admin action.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {[
                  ["Pending", "pending"],
                  ["Staged", "staged"],
                  ["Duplicate", "duplicate"],
                  ["Suppressed", "suppressed"],
                  ["Failed", "failed"],
                  ["Promoted", "promoted"],
                ].map(([label, key]) => (
                  <div key={key} className="rounded border px-3 py-2">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="text-lg font-semibold">{stagingCountsQuery.data?.[key] ?? "—"}</div>
                  </div>
                ))}
              </div>
              {stagingCountsQuery.isError && (
                <div className="text-xs text-red-600 mt-2">The staging counts could not be loaded. {humanErrorMessage(stagingCountsQuery.error)}</div>
              )}
            </CardContent>
          </Card>
          <Tabs
            value={user?.role === "admin" ? stagingTab : "promotion-review"}
            onValueChange={handleStagingTabChange}
          >
            <TabsList>
              {/* Master Leads (the raw master_leads inventory, including CSV export and
                  Backfill Existing Contacts) was admin-only at its old standalone route
                  (/dashboard/master-lead-database). Lead Ops itself is reachable by
                  managers too, so this subtab stays admin-only here to avoid handing
                  managers a client UI for admin-gated server routes (#1957). */}
              {user?.role === "admin" && (
                <TabsTrigger value="master-leads" data-testid="tab-master-leads">Master Leads</TabsTrigger>
              )}
              <TabsTrigger value="promotion-review" data-testid="tab-promotion-review">Promotion Review</TabsTrigger>
            </TabsList>
            {user?.role === "admin" && (
              <TabsContent value="master-leads" className="space-y-4 mt-4">
                <MasterLeadDatabase />
              </TabsContent>
            )}
            <TabsContent value="promotion-review" className="space-y-4 mt-4">
              <PipelineReviewTab />
            </TabsContent>
          </Tabs>
        </TabsContent>

        {/* ── Sources tab ────────────────────────────────────────────────── */}
        <TabsContent value="sources" className="space-y-4">
          {user?.role === "admin" ? (
            /* Admin: full import controls + registry panel */
            <SourceRegistryPanel />
          ) : (
            /* Manager: read-only counts. SourceRegistryPanel hits /api/admin/source-registry
               which is admin-only and returns 403 for managers. Show a safe summary instead. */
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" aria-hidden />
                  <CardTitle className="text-sm">Sources (view only)</CardTitle>
                  <Badge variant="outline" className="text-xs px-1.5 py-0 h-5">Manager view</Badge>
                </div>
                <CardDescription className="text-xs">
                  Import controls are restricted to admins. You can view pipeline counts in the Health tab.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                  {[
                    ["Businesses", health?.sourceRegistryCounts?.canonicalBusinesses],
                    ["Source links", health?.sourceRegistryCounts?.sourceLinks],
                    ["Import types", health?.sourceRegistryCounts?.adapters],
                  ].map(([label, metric]) => (
                    <div key={label as string} className="rounded-md border bg-muted/10 px-3 py-2">
                      <div className="text-xs text-muted-foreground">{label as string}</div>
                      <div className="text-lg font-semibold">
                        {(metric as HealthMetric | undefined)?.available
                          ? Number((metric as HealthMetric).value ?? 0).toLocaleString()
                          : "—"}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                  Contact an admin to import or configure data sources.
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ── Census tab ─────────────────────────────────────────────────── */}
        <TabsContent value="census" className="space-y-4">
          <SouthFloridaQualificationPanel />
        </TabsContent>

        {/* ── Intelligence tab ──────────────────────────────────────────── */}
        <TabsContent value="intelligence" className="space-y-4">
          <LeadIntelligence />
        </TabsContent>

        {/* ── Data Quality tab ──────────────────────────────────────────── */}
        <TabsContent value="quality" className="space-y-4">
          <DataQuality />
        </TabsContent>

        {/* ── Pipeline tab (enrichment queue + AI + entity table) ─────────── */}
        <TabsContent value="pipeline" className="space-y-6">
          {/* Inbound request operations */}
          {/* ── Inbound request operations ─────────────────────────────── */}
      {onPipeline && <InboundOperationsPanel />}

      {(user?.role === "admin" || user?.role === "manager") && <StatementChainPanel />}

      {/* Privileged maintenance (queue health, admin controls, enrichment queue, lead-pool tools) lives behind a named disclosure so the request list above stays the ordinary work surface. */}
      <details className="rounded-lg border bg-card" data-testid="details-pipeline-maintenance">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold" data-testid="summary-pipeline-maintenance">
          Pipeline health and maintenance
        </summary>
        <div className="space-y-6 p-4">
      {/* ── Stats row ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((s) => (
          <Card key={s.label} className="border shadow-sm">
            <CardContent className="p-3.5">
              <div className="flex items-center gap-2 mb-1">
                <s.icon className={`h-3.5 w-3.5 ${s.color}`} />
                <span className="text-xs text-muted-foreground">{s.label}</span>
              </div>
              {statsQuery.isLoading || (statsQuery.data && stats?.total == null && !statsQuery.isError)
                ? <Skeleton className="h-7 w-16" />
                : <div className="text-xl font-bold">{s.value}</div>
              }
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── Pipeline Health widget ───────────────────────────────────────── */}
      <Card id="pipeline-health-card" className="border shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <CardTitle className="text-sm">Pipeline Health</CardTitle>
              {healthQuery.isLoading
                ? <Skeleton className="h-4 w-20" />
                : health
                  ? health.workerActive
                    ? (
                      <span className="flex items-center gap-1 text-xs font-medium text-green-600 dark:text-green-400">
                        <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                        Live
                      </span>
                    )
                    : (
                      <span className="flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                        <span className="h-2 w-2 rounded-full bg-amber-500" />
                        {health.minutesSinceLastJob !== null
                          ? `Idle for ${formatDurationMinutes(health.minutesSinceLastJob)}`
                          : "No activity yet"}
                      </span>
                    )
                  : null
              }
            </div>
            <span className="text-xs text-muted-foreground">
              Loads when you open this section
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {healthPending&&!healthQuery.isError&&<p role="status" data-testid="health-snapshot-preparing" className="mb-3 text-sm text-muted-foreground">Counting for the first time. This can take a moment. <Button variant="outline" disabled={healthQuery.isFetching} onClick={()=>void healthQuery.refetch()}>Check again</Button></p>}
          {healthQuery.isError&&<p role="alert" className="mb-3 text-sm">Pipeline health could not be loaded. <Button variant="outline" onClick={()=>void healthQuery.refetch()}>Try again</Button></p>}
          {healthQuery.isLoading||(healthPending&&!healthQuery.isError) ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          ) : health ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                { label: "Registry records enriched today",    metric: health.enrichedToday,    icon: CheckCircle, color: "text-green-600 dark:text-green-400" },
                { label: "Email lookups today", metric: health.emailsToday,     icon: Mail,        color: "text-blue-600 dark:text-blue-400" },
                { label: "Phone lookups today", metric: health.phonesToday,     icon: Phone,       color: "text-indigo-600 dark:text-indigo-400" },
                { label: "Waiting in queue",        metric: health.queueDepth,      icon: Clock,       color: "text-yellow-600 dark:text-yellow-400" },
                { label: "Success rate",       metric: health.successRate,      icon: TrendingUp,  color: "text-emerald-600 dark:text-emerald-400" },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border bg-muted/20 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <s.icon className={`h-3.5 w-3.5 ${s.color}`} />
                    <span className="text-xs text-muted-foreground">{s.label}</span>
                  </div>
                  <div className="text-lg font-bold">
                    {s.metric.available && s.metric.value !== null
                      ? `${countText(Number(s.metric.value))}${s.label === "Success rate" ? "%" : ""}`
                      : "—"}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-destructive" role="alert">Pipeline health could not be loaded.</p>
          )}
          {config && !config.serperConfigured && (
            <p className="mt-3 text-sm text-muted-foreground" data-testid="web-search-off">Web search for missing email addresses is off, so few new addresses will be found. A developer can turn it on in the server settings.</p>
          )}
          {/* ── Worker-authority truth fields (MI-01) ───────────────────── */}
          {health && (
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-md border bg-muted/10 px-3 py-2">
                <div className="text-muted-foreground mb-0.5">New records come from</div>
                <div className={`font-medium truncate ${
                  health.intakeAuthority === "none"
                    ? "text-muted-foreground"
                    : health.intakeAuthority === "both"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-green-700 dark:text-green-400"
                }`}>
                  {health.intakeAuthority === "scheduled-sunbiz-pipeline" ? "Scheduled pipeline"
                   : health.intakeAuthority === "legacy-outreach-cycle" ? "Older outreach cycle"
                   : health.intakeAuthority === "both" ? "Both schedules"
                   : "None"}
                </div>
              </div>
              <div className="rounded-md border bg-muted/10 px-3 py-2">
                <div className="text-muted-foreground mb-0.5">Enrichment</div>
                <div className={`font-medium truncate ${
                  health.enrichmentProgressStatus === "interrupted" || health.enrichmentProgressStatus === "failed"
                    ? "text-amber-600 dark:text-amber-400"
                    : health.enrichmentProgressStatus === "running"
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-green-700 dark:text-green-400"
                }`}>
                  {plainLabel(health.enrichmentProgressStatus)}
                </div>
              </div>
              <div className="rounded-md border bg-muted/10 px-3 py-2">
                <div className="text-muted-foreground mb-0.5">Florida registry enrichment</div>
                <div className={`font-medium ${health.sunbizEnrichmentEnabled ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}`}>
                  {health.sunbizEnrichmentEnabled ? "On" : "Off"}
                </div>
              </div>
              <div className="rounded-md border bg-muted/10 px-3 py-2">
                <div className="text-muted-foreground mb-0.5">Waiting for free enrichment</div>
                <div className="font-medium">{health.freeEnrichmentPendingJobs.toLocaleString()}</div>
              </div>
              <div className="rounded-md border bg-muted/10 px-3 py-2">
                <div className="text-muted-foreground mb-0.5">Last scheduled run</div>
                <div className="font-medium truncate">
                  {health.lastScheduledEnrichmentAt
                    ? formatBusinessDateTime(health.lastScheduledEnrichmentAt)
                    : "Never"}
                </div>
              </div>
              {/* MI-04: Canonical free enrichment queue depth */}
              {typeof health.canonicalFreeEnrichmentQueueDepth === "number" && (
                <div className="rounded-md border bg-muted/10 px-3 py-2">
                  <div className="text-muted-foreground mb-0.5">Businesses waiting</div>
                  <div className="font-medium">
                    {health.canonicalFreeEnrichmentQueueDepth.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          )}
          {freeLaneHealthQuery.data && (
            <div className="mt-3 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 px-3 py-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Free enrichment</span>
                <Badge variant="outline" className="text-xs">{plainLabel(freeLaneHealthQuery.data.status)}</Badge>
              </div>
              <div className="text-muted-foreground mt-1">
                {freeLaneHealthQuery.data.running ? "Running now" : freeLaneHealthQuery.data.configured ? "Not running" : "Not set up"}.
                {" "}{countText(freeLaneHealthQuery.data.examined)} checked, {countText(freeLaneHealthQuery.data.enriched)} enriched, {countText(freeLaneHealthQuery.data.skipped)} skipped,
                {" "}{countText(freeLaneHealthQuery.data.failed)} failed, {countText(freeLaneHealthQuery.data.pending)} waiting.
              </div>
              <div className="text-muted-foreground">Last run: {freeLaneHealthQuery.data.lastRunAt ? formatBusinessDateTime(freeLaneHealthQuery.data.lastRunAt) : "not run yet"}. The next run starts only when someone starts it.</div>
            </div>
          )}
          {health && !health.workerActive && health.minutesSinceLastJob !== null && health.minutesSinceLastJob >= 15 && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 px-3 py-2">
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700 dark:text-amber-400">
                No enrichment work has finished in the last {formatDurationMinutes(health.minutesSinceLastJob)}.
                If this continues, use "Reset stuck jobs" below.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Admin Controls card ───────────────────────────────────────────── */}
      {user?.role === "admin" && (
        <Card className="border border-dashed border-muted-foreground/30">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-muted-foreground" />
              <CardTitle className="text-sm text-muted-foreground">Admin controls</CardTitle>
            </div>
            <CardDescription className="text-xs">
              These change records or the queue.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 flex flex-wrap gap-3">

            {/* Reset stuck queue jobs */}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={resetJobsMutation.isPending}
                >
                  {resetJobsMutation.isPending
                    ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    : <RotateCcw className="h-3.5 w-3.5" />
                  }
                  Reset stuck jobs
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset stuck enrichment jobs?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Records that have been processing for more than 30 minutes go back to waiting, so they are tried again.
                    Nothing else in the queue changes.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => resetJobsMutation.mutate()}>
                    Reset jobs
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            {/* Download enrichment report */}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const a = document.createElement("a");
                a.href = "/api/lead-ops/export-enriched";
                a.download = `enriched-leads-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                toast({ title: "Download started", description: "The CSV file is being prepared." });
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Download enrichment report
            </Button>

          </CardContent>
        </Card>
      )}

      {/* ── MI-04: Canonical Business Free Enrichment ────────────────────── */}
      <CanonicalBusinessPanel healthQueueDepth={typeof health?.canonicalFreeEnrichmentQueueDepth === "number" ? health.canonicalFreeEnrichmentQueueDepth : null} />

      {/* ── Enrichment Queue Management ──────────────────────────────────── */}
      <EnrichmentQueuePanel />

      {/* ── AI Intelligence Panel ─────────────────────────────────────────── */}
      <Card className="border">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-muted-foreground" />
              <div>
                <CardTitle className="text-base">AI lead review</CardTitle>
                <CardDescription className="text-xs">
                  A written review of 150 random leads. It changes no records.
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Button
                size="sm"
                onClick={() => aiSegmentMutation.mutate()}
                disabled={aiSegmentMutation.isPending}
                className="gap-2 "

              >
                {aiSegmentMutation.isPending
                  ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  : <Sparkles className="h-3.5 w-3.5" />
                }
                {aiAnalysis ? "Review again" : "Review leads"}
              </Button>
            </div>
          </div>
        </CardHeader>

        {showAI && aiAnalysis && (
          <CardContent className="pt-0 space-y-5">
            {/* Executive summary */}
            <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border ">
              <p className="text-sm leading-relaxed">{aiAnalysis.summary}</p>
            </div>

            {/* Segments + recommendations grid */}
            <div className="grid md:grid-cols-2 gap-4">
              {/* Priority segments */}
              {aiAnalysis.segments.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                    <Target className="h-4 w-4 text-muted-foreground" />
                    Groups to focus on
                  </h3>
                  <div className="space-y-2">
                    {aiAnalysis.segments.slice(0, 5).map((seg, i) => (
                      <div key={i} className="bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 flex items-start gap-2.5">
                        <div className="text-xs font-bold text-muted-foreground mt-0.5 w-4 shrink-0">#{i + 1}</div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-medium truncate">{seg.name}</span>
                            {seg.score && <Badge variant="outline" className={`text-xs px-1 py-0 h-4 ${scoreBadge(seg.score)}`}>{seg.score}</Badge>}
                            <Badge variant="outline" className="text-xs px-1 py-0 h-4">
                              {seg.channel}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{seg.angle}</p>
                          {seg.estimatedCount > 0 && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              ~{seg.estimatedCount.toLocaleString()} leads
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              <div className="space-y-4">
                {aiAnalysis.recommendations.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                      <Zap className="h-4 w-4 text-amber-500" />
                      Do today
                    </h3>
                    <div className="space-y-1.5">
                      {aiAnalysis.recommendations.map((rec, i) => (
                        <div key={i} className="bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 flex items-start gap-2">
                          <ArrowRight className="h-3.5 w-3.5 text-amber-500 mt-0.5 shrink-0" />
                          <p className="text-xs leading-relaxed">{rec}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {aiAnalysis.quickWins.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold mb-2">Under 30 minutes</h3>
                    <div className="space-y-1.5">
                      {aiAnalysis.quickWins.map((win, i) => (
                        <div key={i} className="text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 rounded px-3 py-2 border border-amber-200 dark:border-amber-800">
                          {win}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Outreach priority */}
            {aiAnalysis.outreachPriority.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold mb-2">By industry</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {aiAnalysis.outreachPriority.map((op, i) => (
                    <div key={i} className="bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
                      <div className="font-medium text-sm">{op.vertical}</div>
                      <div className="text-lg font-bold text-green-600 dark:text-green-400">{op.estimatedCloseRate}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{op.whyNow}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>
        </div>
      </details>

      {/* ── Filters + bulk actions toolbar ───────────────────────────────── */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative min-w-[200px] basis-full sm:max-w-sm sm:flex-1 sm:basis-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search company, owner or email"
            aria-label="Search leads"
            className="h-11 pl-9 text-base md:h-9 md:text-sm"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          />
        </div>

        <Select value={filterStatus} onValueChange={(v) => { setFilterStatus(v); setPage(0); }}>
          <SelectTrigger className="h-11 w-36 md:h-9" aria-label="Filter by status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Waiting</SelectItem>
            <SelectItem value="enriched">Enriched</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filterScore} onValueChange={(v) => { setFilterScore(v); setPage(0); }}>
          <SelectTrigger className="h-11 w-32 md:h-9" aria-label="Filter by score">
            <SelectValue placeholder="All scores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All scores</SelectItem>
            <SelectItem value="hot">Hot</SelectItem>
            <SelectItem value="warm">Warm</SelectItem>
            <SelectItem value="cold">Cold</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filterVertical} onValueChange={(v) => { setFilterVertical(v); setPage(0); }}>
          <SelectTrigger className="h-11 w-40 md:h-9" aria-label="Filter by industry">
            <SelectValue placeholder="All industries" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {(stats?.verticals || []).slice(0, 20).map((v: any) => (
              <SelectItem key={v.vertical} value={v.vertical}>{plainLabel(v.vertical)} ({Number(v.count).toLocaleString()})</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterContactable ? "yes" : filterNoContact ? "no" : "all"}
          onValueChange={(v) => { setFilterContactable(v === "yes"); setFilterNoContact(v === "no"); setPage(0); }}>
          <SelectTrigger className="h-11 w-44 md:h-9" aria-label="Filter by contact details">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any contact details</SelectItem>
            <SelectItem value="yes">Has email or phone</SelectItem>
            <SelectItem value="no">No email or phone</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filterTag} onValueChange={(v) => { setFilterTag(v); setPage(0); }}>
          <SelectTrigger className="h-11 w-36 md:h-9" aria-label="Filter by lead type">
            <SelectValue placeholder="All leads" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All leads</SelectItem>
            <SelectItem value="quiz_lead">Quiz leads</SelectItem>
          </SelectContent>
        </Select>

        {/* Bulk action buttons */}
        {someSelected && (
          <div className="flex items-center gap-2 ml-2 pl-2 border-l">
            <span className="text-sm font-medium text-muted-foreground">
              {selectedIds.size} selected
            </span>
            <Button
              size="sm" variant="outline" className="h-9 gap-1.5"
              onClick={() => convertToProspectsMutation.mutate(Array.from(selectedIds))}
              disabled={convertToProspectsMutation.isPending}
            >
              {convertToProspectsMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="h-3.5 w-3.5" />}
              Convert to prospects
            </Button>
            <Button variant="ghost" size="sm" className="h-9" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
          </div>
        )}

      </div>

      {/* ── Results count ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{entitiesQuery.isLoading ? "Loading leads" : total !== null ? `${plural(total, "lead")} found` : entitiesQuery.data ? "Counting leads" : "Lead count unavailable"}</span>
        {entitiesQuery.data && <ReadAge asOf={entitiesQuery.dataUpdatedAt} refreshing={entitiesQuery.isFetching} failed={entitiesQuery.isError} onRefresh={() => void entitiesQuery.refetch()} testId="lead-pool-age" />}
      </div>
      {entitiesQuery.isError && !entitiesQuery.data && <ReadProblem error={entitiesQuery.error} subject="The lead list" onRetry={() => void entitiesQuery.refetch()} retrying={entitiesQuery.isFetching} testId="lead-pool-problem" />}

      {/* ── Table ────────────────────────────────────────────────────────── */}
      {entities.length > 0 && (
        <ul className="space-y-2 md:hidden" aria-label="Leads">
          {entities.map((entity) => {
            const email = entity.owner_email || entity.email;
            const phone = entity.owner_phone || entity.phone;
            return (
              <li key={entity.id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex items-start gap-2">
                  <span className="flex h-11 w-8 shrink-0 items-center"><Checkbox checked={selectedIds.has(entity.id)} onCheckedChange={() => toggleOne(entity.id)} aria-label={`Select ${entity.entity_name}`} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{entity.entity_name}</p>
                    <p className="text-muted-foreground">{[entity.principal_city, plainLabel(entity.vertical, "")].filter(Boolean).join(", ") || NOT_RECORDED}</p>
                    <p className="text-muted-foreground">{entity.owner_name || "No owner recorded"}. {plainLabel(entity.enrichment_status, "Not started")}{entity.score ? `, ${entity.score}` : ""}</p>
                    {email && <a href={`mailto:${email}`} className="flex min-h-11 items-center break-all text-blue-600 dark:text-blue-400">{email}</a>}
                    {phone && <a href={`tel:${phone}`} className="flex min-h-11 items-center text-blue-600 dark:text-blue-400">{formatPhone(phone)}</a>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {entitiesQuery.data && entities.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground md:hidden">No leads match your current filters.</p>}
      <Card className={entitiesQuery.isError && !entitiesQuery.data ? "hidden" : "hidden shadow-sm md:block"}>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allPageSelected}
                    onCheckedChange={toggleAll}
                    aria-label="Select all on page"
                  />
                </TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Industry</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Enrichment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entitiesQuery.isLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 7 }).map((_, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                : entities.length === 0
                  ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                        No leads match your current filters.
                      </TableCell>
                    </TableRow>
                  )
                  : entities.map((entity) => {
                      const email = entity.owner_email || entity.email;
                      const phone = entity.owner_phone || entity.phone;
                      return (
                        <TableRow
                          key={entity.id}
                          className={`h-14 ${selectedIds.has(entity.id) ? "bg-blue-50/60 dark:bg-blue-950/20" : ""}`}
                        >
                          <TableCell className="py-1.5">
                            <Checkbox
                              checked={selectedIds.has(entity.id)}
                              onCheckedChange={() => toggleOne(entity.id)}
                              aria-label={`Select ${entity.entity_name}`}
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <div className="w-60 max-w-full">
                              <div className="truncate font-medium" title={entity.entity_name}>{entity.entity_name}</div>
                              <div className="flex gap-2 text-xs text-muted-foreground">
                                <span className="truncate">{entity.principal_city || "City not recorded"}</span>
                                {entity.website && (
                                  <a href={entity.website.startsWith("http") ? entity.website : `https://${entity.website}`}
                                     target="_blank" rel="noopener noreferrer"
                                     className="truncate text-blue-600 hover:underline dark:text-blue-400">
                                    {entity.website}
                                  </a>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-sm"><div className="max-w-40 truncate" title={entity.owner_name ?? undefined}>{entity.owner_name || NOT_RECORDED}</div></TableCell>
                          <TableCell className="py-1.5 text-sm">
                            <div className="max-w-56">
                              {email && <a href={`mailto:${email}`} title={email} className="block truncate text-blue-600 hover:underline dark:text-blue-400">{email}</a>}
                              {phone && <a href={`tel:${phone}`} className="block text-blue-600 hover:underline dark:text-blue-400">{formatPhone(phone)}</a>}
                              {!email && !phone && NOT_RECORDED}
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-sm"><div className="max-w-36 truncate">{plainLabel(entity.vertical)}</div></TableCell>
                          <TableCell className="py-1.5">
                            {entity.score
                              ? <Badge variant="outline" className={`text-xs ${scoreBadge(entity.score)}`}>{plainLabel(entity.score)}</Badge>
                              : <span className="text-sm text-muted-foreground">Not scored</span>
                            }
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Badge variant="outline" className={`text-xs ${statusBadge(entity.enrichment_status)}`}>
                              {plainLabel(entity.enrichment_status, "Not started")}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })
              }
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* ── Pagination ───────────────────────────────────────────────────── */}
      {(page > 0 || (entitiesQuery.data && !lastPage)) && (
        <div className="flex items-center justify-between">
          <Button
            variant="outline" size="sm" disabled={page === 0}
            onClick={() => setPage(p => Math.max(0, p - 1))}
            className="min-h-11 gap-1.5 md:min-h-9"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page + 1}{totalPages === null ? "" : ` of ${Math.max(1, totalPages)}`}
          </span>
          <Button
            variant="outline" size="sm" disabled={lastPage}
            onClick={() => setPage(p => p + 1)}
            className="min-h-11 gap-1.5 md:min-h-9"
          >
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
        </TabsContent>

        {/* ── South Florida Prospecting tab ──────────────────────────────── */}
        <TabsContent value="sfp" className="space-y-4">
          {/* Current program pipeline first; the review queue that unblocks it next; cohort tools stay available but secondary. */}
          <SfpEnrichmentControlCenter />
          <NamedEmailEligibilityReviewPanel />
          <details className="rounded-md border" data-testid="sfp-cohort-tools">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium min-h-[44px] flex items-center">
              Group tools and past records
            </summary>
            <div className="space-y-4 p-4 pt-0">
              <SouthFloridaProspectingPanel />
            </div>
          </details>
        </TabsContent>

        {/* ── Provider Results tab: per-call evidence log ─────────────────── */}
        <TabsContent value="provider-results" className="space-y-4">
          <SfpProviderResultsPanel />
        </TabsContent>

        {/* ── MI-09: Pilot Status tab (legacy) ────────────────────────── */}
        <TabsContent value="pilot" className="space-y-4">
          <p role="note" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="pilot-history-notice">
            History of the paid pilot, which has ended. Nothing here can be changed. The emergency stop for paid providers is under Program Health, and current work is in the Enrichment area.
          </p>
          <PilotHistoryPanel />
        </TabsContent>

        {/* ── Health tab ─────────────────────────────────────────────────── */}
        <TabsContent value="health" className="space-y-4">
          <ProgramHealthPanel />
        </TabsContent>
      </Tabs>
      </PageHeadingLevel>
    </div>
  );
}

// ── Enrichment Control Center — single-glance health for the SFP
// source-to-paused-enrollment pipeline (discovery → validation →
// ready-held → paused sequence enrollment). Every number here is read
// straight from existing server authorities (pilot status-overview,
// promotion-state, the new validation-promotion override route) — this
// panel adds no new server-side state of its own beyond the override.
function SfpEnrichmentControlCenter() {
  const { toast } = useToast();

  const overviewQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/pilot/status-overview"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/pilot/status-overview", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const promotionStateQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/candidates/promotion-state"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/candidates/promotion-state", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const overrideQuery = useQuery<{ override: boolean | null; envVarEnabled: boolean; effective: boolean }>({
    queryKey: ["/api/lead-ops/sfp/settings/validation-promotion-override"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sfp/settings/validation-promotion-override", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const stagingHoldsQuery = useQuery<{
    available: boolean;
    activeProgramCount: number;
    reasons: Array<{ code: string; eligibilities: number; businesses: number }>;
    totalEligibilities: number;
  }>({
    queryKey: ["/api/lead-ops/sfp/staging-holds"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sfp/staging-holds", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 60_000,
  });

  const setOverrideMutation = useMutation({
    mutationFn: async (value: boolean | null) => {
      return apiRequest("PUT", "/api/lead-ops/sfp/settings/validation-promotion-override", { override: value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/settings/validation-promotion-override"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/candidates/promotion-state"] });
      toast({ title: "Validation promotion setting updated" });
    },
    onError: (err: any) => toast({ title: "Failed to update setting", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const overview = overviewQuery.data;
  const providerControls: Array<{ provider: string; enabled: boolean; circuitState: string }> =
    overview?.providerControls ?? [];
  const serper = providerControls.find((p) => p.provider === "serper");
  const zerobounce = providerControls.find((p) => p.provider === "zerobounce");
  const override = overrideQuery.data?.override ?? null;

  return (
    <Card data-testid="card-sfp-enrichment-control-center">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5" /> South Florida pipeline
        </CardTitle>
        <CardDescription>
          From source record to a checked email address that is ready to use. Sending stays paused whatever is shown here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {overview && <ReadAge asOf={overviewQuery.dataUpdatedAt} refreshing={overviewQuery.isFetching} failed={overviewQuery.isError} onRefresh={() => void overviewQuery.refetch()} testId="sfp-overview-age" />}
        {(overviewQuery.isLoading || promotionStateQuery.isLoading) ? (
          <Skeleton className="h-24 w-full" />
        ) : (overviewQuery.isError && !overview) ? (
          <ReadProblem error={overviewQuery.error} subject="The pipeline status" onRetry={() => void overviewQuery.refetch()} retrying={overviewQuery.isFetching} />
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="rounded-md border p-3" data-testid="stat-serper-status">
                <div className="text-xs text-muted-foreground">Email search (Serper)</div>
                <div className="text-lg font-semibold">{serper ? (serper.enabled ? "On" : "Off") : "—"}</div>
                <div className="text-xs text-muted-foreground">{serper?.circuitState === "closed" ? "Failure protection: healthy" : serper?.circuitState === "open" ? "Failure protection: blocking calls" : serper?.circuitState === "half-open" || serper?.circuitState === "half_open" ? "Failure protection: testing recovery" : "Failure protection: unavailable"}</div>
              </div>
              <div className="rounded-md border p-3" data-testid="stat-zerobounce-status">
                <div className="text-xs text-muted-foreground">Email checking (ZeroBounce)</div>
                <div className="text-lg font-semibold">{zerobounce ? (zerobounce.enabled ? "On" : "Off") : "—"}</div>
                <div className="text-xs text-muted-foreground">{zerobounce?.circuitState === "closed" ? "Failure protection: healthy" : zerobounce?.circuitState === "open" ? "Failure protection: blocking calls" : zerobounce?.circuitState === "half-open" || zerobounce?.circuitState === "half_open" ? "Failure protection: testing recovery" : "Failure protection: unavailable"}</div>
              </div>
              <div className="rounded-md border p-3" data-testid="stat-ready-held">
                <div className="text-xs text-muted-foreground">Businesses ready to use</div>
                <div className="text-lg font-semibold">{overview?.funnel?.current?.readyHeldBusinesses ?? "—"}</div>
                <div className="text-xs text-muted-foreground">{overview?.funnel?.current?.readyHeldContacts ?? "—"} contacts · {overview?.funnel?.current?.readyHeldUniqueAddresses ?? "—"} unique addresses · {overview?.funnel?.current?.readyHeldPausedContacts ?? "—"} paused contacts ({overview?.funnel?.current?.readyHeldPausedEnrollments ?? "—"} paused enrollments). Historical frozen counters: {overview?.funnel?.ready_held_enrollments ?? "—"} ready-held, {overview?.funnel?.policy_eligible ?? "—"} eligible decisions.</div>
              </div>
            </div>

            <div className="rounded-md border p-3 space-y-2" data-testid="sfp-actual-throughput">
              <div className="text-sm font-medium">Last 24 hours</div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <div className="rounded bg-muted/40 p-2"><div className="text-muted-foreground">CRM contacts with email</div><div className="text-base font-semibold">{overview?.sourcePool?.active_contacts_with_email ?? "Unavailable"}</div></div>
                <div className="rounded bg-muted/40 p-2"><div className="text-muted-foreground">Linked to a business</div><div className="text-base font-semibold">{overview?.sourcePool?.verified_canonical_linked_contacts_with_email ?? "Unavailable"}</div></div>
                <div className="rounded bg-muted/40 p-2"><div className="text-muted-foreground">In South Florida groups</div><div className="text-base font-semibold">{overview?.sourcePool?.v2_sfp_cohort_linked_contacts_with_email ?? "Unavailable"}</div></div>
                <div className="rounded bg-muted/40 p-2"><div className="text-muted-foreground">Businesses</div><div className="text-base font-semibold">{overview?.eligibleCounts?.canonical_businesses ?? "Unavailable"}</div></div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                <div className="rounded border p-2"><div className="text-muted-foreground">Lookups run</div><div className="font-semibold">{overview?.throughput24h?.provider_attempts ?? "Unavailable"}</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Businesses looked up</div><div className="font-semibold">{overview?.throughput24h?.distinct_provider_targets ?? "Unavailable"}</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Paid results saved</div><div className="font-semibold">{overview?.throughput24h?.paid_evidence_rows ?? "Unavailable"} · {overview?.throughput24h?.businesses_with_paid_evidence ?? "Unavailable"} businesses</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Addresses checked</div><div className="font-semibold">{overview?.throughput24h?.validation_decisions ?? "Unavailable"} · {overview?.throughput24h?.validation_eligible ?? "Unavailable"} eligible</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Newly ready</div><div className="font-semibold">{overview?.throughput24h?.ready_held_created ?? "Unavailable"} · {overview?.throughput24h?.contact_source_ready_held ?? "Unavailable"} from contacts</div></div>
              </div>
              <div className="text-xs text-muted-foreground">
                  Contact totals cover the whole CRM. The table below covers only the South Florida groups.
              </div>
              {overview?.enrichmentTelemetry?.unavailableReason && (
                <div className="text-xs text-amber-700">
                  Some SFP throughput blocks are unavailable ({overview.enrichmentTelemetry.unavailableReason}). A block marked Unavailable is not zero; the other blocks above are unaffected.
                </div>
              )}
              {overview?.v2VerticalFunnel24h?.length > 0 && (
                <div className="overflow-x-auto rounded border" data-testid="sfp-v2-vertical-funnel">
                  <table className="w-full text-xs min-w-[900px]">
                    <thead className="bg-muted/50 text-left">
                      <tr>
                        <th className="p-2">Industry</th><th className="p-2">Businesses</th>
                        <th className="p-2">Emails from contacts</th><th className="p-2">Emails found free</th>
                        <th className="p-2">Emails found by paid search</th><th className="p-2">Passed / checked, 24 hr</th>
                        <th className="p-2">Held or rejected, 24 hr</th><th className="p-2">Ready, 24 hr</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.v2VerticalFunnel24h.map((row: any) => (
                        <tr key={row.vertical} className="border-t">
                          <td className="p-2 font-medium">{row.vertical === "__unclassified__" ? "Not classified" : plainLabel(row.vertical)}</td>
                          <td className="p-2">{row.frozen_businesses}</td>
                          <td className="p-2">{row.verified_contact_candidates}</td>
                          <td className="p-2">{row.free_email_candidates} · {row.businesses_with_free_email_candidate} businesses</td>
                          <td className="p-2">{row.paid_email_candidates} · {row.businesses_with_paid_email_candidate} businesses</td>
                          <td className="p-2">{row.validation_eligible_24h} / {row.validation_decisions_24h}</td>
                          <td className="p-2">{row.validation_held_or_rejected_24h}</td>
                          <td className="p-2">{row.ready_held_created_24h}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {overview?.paidEvidenceByProvider24h?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {overview.paidEvidenceByProvider24h.map((row: any) => <span key={`${row.provider}:${row.field}`} className="rounded bg-muted px-2 py-1 text-xs">{plainLabel(row.provider)}, {plainLabel(row.field).toLowerCase()}: {row.evidence_rows} results for {plural(Number(row.businesses), "business", "businesses")}</span>)}
                </div>
              )}
              {overview?.validationBySourceStatus24h?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {overview.validationBySourceStatus24h.map((row: any) => <span key={`${row.source_kind}:${row.status}`} className="rounded bg-muted px-2 py-1 text-xs">{plainLabel(row.source_kind)}, {plainLabel(row.status).toLowerCase()}: {row.rows}</span>)}
                </div>
              )}
            </div>

            <div className="rounded-md border p-3 space-y-2" data-testid="sfp-staging-holds">
              <div className="text-sm font-medium">People held back, by reason</div>
              {stagingHoldsQuery.isLoading ? (
                <Skeleton className="h-10 w-full" />
              ) : stagingHoldsQuery.isError || !stagingHoldsQuery.data?.available ? (
                <div className="text-xs text-amber-700" role="status" data-testid="sfp-staging-holds-unavailable">
                  These counts could not be loaded. Try again in a moment.
                </div>
              ) : stagingHoldsQuery.data.reasons.length === 0 ? (
                <div className="text-xs text-muted-foreground" data-testid="sfp-staging-holds-empty">
                  No one is held back right now.
                </div>
              ) : (
                <div className="overflow-x-auto rounded border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left">
                      <tr><th className="p-2">Reason</th><th className="p-2">People</th><th className="p-2">Businesses</th></tr>
                    </thead>
                    <tbody>
                      {stagingHoldsQuery.data.reasons.map((row) => (
                        <tr key={row.code} className="border-t" data-testid={`sfp-staging-hold-${row.code}`}>
                          <td className="p-2">{plainLabel(row.code)}</td>
                          <td className="p-2">{row.eligibilities}</td>
                          <td className="p-2">{row.businesses}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                Someone held back is checked again when their email check, business, industry, rules or campaign package changes. Opt-outs and other blocks are checked again after 12 hours.
              </div>
            </div>

            <div className="rounded-md border p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Move checked emails forward</div>
                <div className="text-xs text-muted-foreground">
                  Server default: {overrideQuery.data ? overrideQuery.data.envVarEnabled ? "on" : "off" : "—"}. Your setting: {!overrideQuery.data ? "—" : override === null ? "use the server default" : override ? "always on" : "always off"}.
                </div>
                <div className="text-xs mt-1" role="status" data-testid="sfp-effective-promotion-gate">
                  Right now: <strong>{!promotionStateQuery.data ? "could not be checked" : promotionStateQuery.data.gateOpen ? "on" : "off"}</strong>
                  {promotionStateQuery.data?.note && <p className="text-muted-foreground">{promotionStateQuery.data.note}</p>}
                  {promotionStateQuery.data?.runtimeOwnerReady === false && <p className="text-destructive">Blocked: {toReadableText(promotionStateQuery.data.runtimeOwnerReason ?? "", { fallback: "another copy of the server is in charge of this work." })}</p>}
                  <p className="text-muted-foreground">This only moves checked emails to the next step. It does not send anything.</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant={override === true ? "default" : "outline"} disabled={setOverrideMutation.isPending}
                  onClick={() => setOverrideMutation.mutate(true)} data-testid="button-promotion-override-on">
                  Always on
                </Button>
                <Button size="sm" variant={override === false ? "default" : "outline"} disabled={setOverrideMutation.isPending}
                  onClick={() => setOverrideMutation.mutate(false)} data-testid="button-promotion-override-off">
                  Always off
                </Button>
                <Button size="sm" variant={override === null ? "default" : "outline"} disabled={setOverrideMutation.isPending}
                  onClick={() => setOverrideMutation.mutate(null)} data-testid="button-promotion-override-clear">
                  Server default
                </Button>
              </div>
            </div>

            <div className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3" /> Updates every 30 seconds.
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Provider Results Panel: per-call evidence log ──────────────────────────
//
// Complements the Enrichment Control Center's aggregate spend/counts with
// the actual per-call output: which business a discovery call resolved to
// which masked candidate value, and which classification call reached which
// verdict. Never fetches or renders decrypted contact values — the server
// route excludes envelope ciphertext entirely; maskedValue is already
// redacted at write time.
function SfpProviderResultsPanel() {
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [validationOutcome, setValidationOutcome] = useState("all");
  const [classificationOutcome, setClassificationOutcome] = useState("all");

  const resultsQuery = useQuery<{ candidateResults: any[]; classificationResults: any[]; validationResults: any[]; validationSummary: any }>({
    queryKey: ["/api/lead-ops/sfp/provider-results", providerFilter, validationOutcome, classificationOutcome],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "200" });
      if (providerFilter !== "all") params.set("provider", providerFilter);
      params.set("validationOutcome", validationOutcome);
      params.set("classificationOutcome", classificationOutcome);
      const r = await fetch(`/api/lead-ops/sfp/provider-results?${params}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const candidateResults = resultsQuery.data?.candidateResults ?? [];
  const classificationResults = resultsQuery.data?.classificationResults ?? [];
  const validationResults = resultsQuery.data?.validationResults ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Provider result filters">
        {["all", "serper", "outscraper", "apollo", "openai", "zerobounce"].map((p) => (
          <Button key={p} size="sm" variant={providerFilter === p ? "default" : "outline"} onClick={() => setProviderFilter(p)} data-testid={`button-filter-${p}`}>
            {p === "all" ? "All" : p}
          </Button>
        ))}
      </div>
      {(providerFilter === "all" || ["serper", "outscraper", "apollo"].includes(providerFilter)) && <Card data-testid="card-sfp-candidate-results">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" /> Discovery &amp; Candidate Results
          </CardTitle>
          <CardDescription>
            What each paid discovery call (Serper, Outscraper, Apollo) actually returned, one row per candidate value. Values are masked — this is a results log, not a data export. Cost fields are application-ledger metadata, not provider invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {resultsQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : resultsQuery.isError ? (
            <div className="text-sm text-destructive">Failed to load provider results.</div>
          ) : candidateResults.length === 0 ? (
            <div className="text-sm text-muted-foreground">No candidate results yet for this filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-1.5 pr-3">Time</th>
                    <th className="py-1.5 pr-3">Provider</th>
                    <th className="py-1.5 pr-3">Business</th>
                    <th className="py-1.5 pr-3">Field</th>
                    <th className="py-1.5 pr-3">Value</th>
                    <th className="py-1.5 pr-3">Confidence</th>
                    <th className="py-1.5 pr-3">Disposition</th>
                    <th className="py-1.5 pr-3">Unit price</th>
                    <th className="py-1.5 pr-3">Recorded cost</th>
                  </tr>
                </thead>
                <tbody>
                  {candidateResults.map((r: any) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{formatBusinessDateTime(r.created_at)}</td>
                      <td className="py-1.5 pr-3 font-mono">{r.provider}</td>
                      <td className="py-1.5 pr-3">{r.business_name ?? `#${r.business_id}`}</td>
                      <td className="py-1.5 pr-3">{r.field}</td>
                      <td className="py-1.5 pr-3 font-mono">{r.masked_value}</td>
                      <td className="py-1.5 pr-3">{r.confidence}</td>
                      <td className="py-1.5 pr-3">
                        <span className="px-1.5 py-0.5 rounded bg-muted">{r.disposition}</span>
                      </td>
                      <td className="py-1.5 pr-3">{r.unit_price_micros == null ? "Unpriced" : usdFromMicros(r.unit_price_micros)}</td>
                      <td className="py-1.5 pr-3">{r.settled_cost_micros == null ? (r.billing_state === "ambiguous" ? "Reserved / unresolved" : "Unpriced") : usdFromMicros(r.settled_cost_micros)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>}

      {(providerFilter === "all" || providerFilter === "openai") && <Card data-testid="card-sfp-classification-results">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" /> Classification Results
          </CardTitle>
          <CardDescription>
            Classification ledger, including deterministic and free-only decisions, AI results and blocked attempts.
            A provisional review row is not a successful OpenAI call. SFP classifications do not overwrite the legacy business vertical.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2 mb-3" aria-label="Classification outcome filters">
            {["all", "target", "non_target", "review_required"].map((outcome) => <Button key={outcome} size="sm"
              variant={classificationOutcome === outcome ? "default" : "outline"} onClick={() => setClassificationOutcome(outcome)}
              data-testid={`filter-classification-${outcome}`}>{outcome === "all" ? "All decisions" : outcome === "target" ? "Target classifications" : outcome === "non_target" ? "Non-target" : "Needs review"}</Button>)}
          </div>
          {resultsQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : resultsQuery.isError ? <p role="alert" className="text-destructive">Classification results unavailable — not an empty result.</p> : classificationResults.length === 0 ? (
            <div className="text-sm text-muted-foreground">No classification results yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-1.5 pr-3">Time</th>
                    <th className="py-1.5 pr-3">Business</th>
                    <th className="py-1.5 pr-3">Outcome</th>
                    <th className="py-1.5 pr-3">Vertical</th>
                    <th className="py-1.5 pr-3">Admission tier</th>
                    <th className="py-1.5 pr-3">Confidence</th>
                    <th className="py-1.5 pr-3">Source / state</th>
                    <th className="py-1.5 pr-3">Reason</th>
                    <th className="py-1.5 pr-3">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {classificationResults.map((r: any) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{formatBusinessDateTime(r.created_at)}</td>
                      <td className="py-1.5 pr-3">{r.business_name ?? `#${r.business_id}`}</td>
                      <td className="py-1.5 pr-3">
                        <span className={`px-1.5 py-0.5 rounded ${r.outcome === "target" ? "bg-green-100 text-green-800" : r.outcome === "review_required" ? "bg-amber-100 text-amber-800" : "bg-muted"}`}>
                          {r.outcome}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3">{r.resolved_vertical_id ?? "—"}</td>
                      <td className="py-1.5 pr-3">{r.admission_tier ?? "—"}</td>
                      <td className="py-1.5 pr-3">{r.confidence ?? "—"}</td>
                      <td className="py-1.5 pr-3">
                        {r.model_version ? `AI: ${r.model_version}` : r.reason_codes?.includes("OPENAI_ESCALATION_NOT_CONFIGURED") ? "AI escalation blocked"
                          : r.reason_codes?.includes("OPENAI_UNAVAILABLE") ? "AI unavailable / failed"
                          : r.reason_codes?.includes("FREE_ONLY_NO_ESCALATION") ? "Free-only; AI not attempted" : "Deterministic"}
                        {" · "}{r.terminal_state} · taxonomy {r.taxonomy_version}
                      </td>
                      <td className="py-1.5 pr-3 max-w-sm break-words">{Array.isArray(r.reason_codes) ? r.reason_codes.join(", ") : "Reason unavailable"}</td>
                      <td className="py-1.5 pr-3">{usdFromMicros(r.cost_micros)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>}

      {(providerFilter === "all" || providerFilter === "zerobounce") && <Card data-testid="card-sfp-validation-results">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5" /> ZeroBounce Validation Results</CardTitle>
          <CardDescription>
            Actual recorded ZeroBounce outcomes, including reused results. Discovery-required rows are backlog, not validations.
            A valid email is not necessarily policy eligible or approved to send. Addresses remain masked; costs are not provider invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {resultsQuery.data?.validationSummary && <div className="rounded border p-3 text-xs mb-3" data-testid="sfp-validation-summary">
            {resultsQuery.data.validationSummary.distinct_valid_emails} distinct emails with a stored valid result ·{" "}
            {resultsQuery.data.validationSummary.distinct_policy_eligible_emails} distinct policy-eligible emails ·{" "}
            {resultsQuery.data.validationSummary.result_rows} result records.
            <p className="text-muted-foreground">
              Discovery backlog: {resultsQuery.data.validationSummary.discovery_backlog_rows} records / {resultsQuery.data.validationSummary.discovery_backlog_businesses} businesses.
              Totals cover historical SFP eligibility records, not current freshness or the 5,000-recipient certification target.
            </p>
          </div>}
          <div className="flex flex-wrap gap-2 mb-3" aria-label="Validation outcome filters">
            {["all", "valid", "invalid", "review"].map((outcome) => <Button key={outcome} size="sm"
              variant={validationOutcome === outcome ? "default" : "outline"} onClick={() => setValidationOutcome(outcome)}
              data-testid={`filter-validation-${outcome}`}>{outcome === "all" ? "All outcomes" : outcome === "valid" ? "Valid emails" : outcome === "invalid" ? "Invalid / do not mail" : "Held for review"}</Button>)}
          </div>
          {resultsQuery.isLoading ? <Skeleton className="h-32 w-full" /> : resultsQuery.isError ? (
            <p role="alert" className="text-destructive">Validation results unavailable — not zero validations.</p>
          ) : validationResults.length === 0 ? (
            <div className="text-sm text-muted-foreground">No recorded ZeroBounce outcomes for this filter.</div>
          ) : <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-muted-foreground border-b">
                <th className="py-1.5 pr-3">Validated</th><th className="py-1.5 pr-3">Business</th>
                <th className="py-1.5 pr-3">Source</th><th className="py-1.5 pr-3">Email (masked)</th>
                <th className="py-1.5 pr-3">Status</th><th className="py-1.5 pr-3">Outcome</th>
                <th className="py-1.5 pr-3">Recorded cost</th>
              </tr></thead>
              <tbody>{validationResults.map((r: any) => <tr key={r.id} className="border-b last:border-0">
                <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{r.validation_at ? formatBusinessDateTime(r.validation_at) : "—"}</td>
                <td className="py-1.5 pr-3">{r.business_name ?? `#${r.business_id}`}</td>
                <td className="py-1.5 pr-3">{r.source_kind ?? r.discovery_source ?? "—"}</td>
                <td className="py-1.5 pr-3 font-mono">{r.masked_email ?? "—"}</td>
                <td className="py-1.5 pr-3">{r.status}</td><td className="py-1.5 pr-3">{r.zb_outcome ?? "—"}</td>
                <td className="py-1.5 pr-3">{r.settled_cost_micros == null ? (r.reused_from_operation_id ? "Reused; no new charge" : r.billing_state === "ambiguous" ? "Reserved / unresolved" : "Unpriced") : usdFromMicros(r.settled_cost_micros)}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </CardContent>
      </Card>}
    </div>
  );
}
