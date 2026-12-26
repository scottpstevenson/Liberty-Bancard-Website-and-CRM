import { NOT_RECORDED } from "@shared/crm-format";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { humanErrorMessage, toReadableText } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { Link as DashboardLink } from "wouter";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshCw, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";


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

/** "0.92" and "92" both as "92%". */
const confidenceText = (value: unknown) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? NOT_RECORDED : `${Math.round(Number(value) <= 1 ? Number(value) * 100 : Number(value))}%`;

export function ContactBusinessReconciliationPanel({ contactId }: { contactId?: number } = {}) {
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
      toast({ title: `Matching ${action === "start" ? "started" : action === "pause" ? "paused" : "resumed"}` });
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
      if (selectedRows.length === 0) throw new Error("Choose at least one suggestion.");
      if (reviewReadinessIssue) {
        const candidate = reviewReadinessIssue;
        const review = reviewInputs[candidate.candidateId];
        if (!review?.decision) throw new Error(`Choose a decision for ${candidate.contactCompanyName ?? "each contact"}.`);
        if (review.decision === "verified" && candidate.ambiguous) throw new Error(`${candidate.contactCompanyName ?? "This contact"} matches more than one business, so it cannot be confirmed here.`);
        if (review.decision === "verified" && candidate.reviewBlocked) throw new Error(`${candidate.contactCompanyName ?? "This contact"} has a safety warning, so it cannot be confirmed here.`);
        if (review.decision === "verified" && candidate.projectedBusinessId != null && candidate.projectedBusinessId !== candidate.businessId) {
          throw new Error(`${candidate.contactCompanyName ?? "This contact"} is already linked to a different business. Sort that out first.`);
        }
        if (review.decision === "verified" && (!Number.isInteger(Number(review.evidenceEventId)) || Number(review.evidenceEventId) < 1)) {
          throw new Error(`Enter the evidence number to confirm ${candidate.contactCompanyName ?? "this contact"}.`);
        }
      }
      const decisions = selectedRows.map((candidate) => {
        const review = reviewInputs[candidate.candidateId];
        if (!review) throw new Error(`Choose a decision for ${candidate.contactCompanyName ?? "each contact"}.`);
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
        title: "Decisions saved",
        description: `${result.applied} saved, ${result.rejected} not saved.`,
      });
      setSelectedCandidateIds([]);
      invalidateWorkflowReads();
    },
    onError: (error: Error) => toast({ title: "The decisions were not saved", description: humanErrorMessage(error), variant: "destructive" }),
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
        <CardTitle className="text-base">Match contacts to businesses</CardTitle>
        <CardDescription>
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
                ["Contacts checked", progress.scannedContacts],
                ["Suggestions made", progress.suggestionsRecorded],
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
            <h3 className="text-xs font-semibold">Try it on a few contacts</h3>
            <label className="text-xs" htmlFor="contact-reconciliation-preview-limit">How many</label>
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
                  ["Contacts looked at", previewQuery.data.sampledContacts],
                  ["Possible matches", previewQuery.data.sampleSuggestions],
                  ["More than one match", previewQuery.data.sampleAmbiguousContacts],
                  ["No match", previewQuery.data.sampleUnmatchedContacts],
                  ["Contacts without a business", previewQuery.data.eligibleUnlinkedContacts ?? "Not counted"],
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
              <h3 className="text-xs font-semibold">Suggestions to review</h3>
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
                      <TableHead className="w-10"><span className="sr-only">Choose</span></TableHead>
                      <TableHead>Contact and business</TableHead>
                      <TableHead>Why it was suggested</TableHead>
                      <TableHead>Warnings</TableHead>
                      <TableHead>Now</TableHead>
                      <TableHead>Your decision</TableHead>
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
                              aria-label={`Choose the suggestion for ${candidate.contactCompanyName ?? "this contact"}`}
                              onCheckedChange={(checked) => setSelectedCandidateIds((current) =>
                                checked
                                  ? current.includes(candidate.candidateId) ? current : [...current, candidate.candidateId]
                                  : current.filter((id) => id !== candidate.candidateId))}
                            />
                          </TableCell>
                          <TableCell className="min-w-[220px]">
                            <DashboardLink href={`/dashboard/contacts/${candidate.contactId}`} className="font-medium text-blue-700 hover:underline">
                              {candidate.contactCompanyName ?? "Contact with no company name"}
                            </DashboardLink>
                            <div className="text-xs">{maskContactEmail(candidate.contactEmail)}</div>
                            <div className="mt-1 text-xs">Suggested: <DashboardLink href={`/dashboard/lead-ops/business/${candidate.businessId}`} className="text-blue-700 hover:underline">
                              {candidate.businessName ?? "Business with no name"}
                            </DashboardLink></div>
                            <div className="text-xs text-muted-foreground">{candidate.businessDomain ?? "Website not recorded"}</div>
                          </TableCell>
                          <TableCell className="min-w-[180px] text-xs">
                            <div>{plainLabel(candidate.source)}, {confidenceText(candidate.confidence)} sure</div>
                            <div>Suggested {formatBusinessDateTime(candidate.createdAt)}</div>
                            <div>{plural(candidate.contactCandidateCount, "suggestion")} for this contact, {plural(candidate.domainBusinessCount, "business", "businesses")} using this website</div>
                            {candidate.ambiguous && <Badge variant="destructive" className="mt-1">More than one match</Badge>}
                          </TableCell>
                          <TableCell className="min-w-[150px]">
                            {candidate.safetyFlags.length ? (
                              <div className="space-y-1">
                                {candidate.safetyFlags.map((flag) => <Badge key={flag} variant="destructive" className="mr-1">{plainLabel(flag)}</Badge>)}
                                <div className="text-xs text-red-700">It cannot be confirmed until these are cleared.</div>
                              </div>
                            ) : <span className="text-xs text-muted-foreground">None</span>}
                          </TableCell>
                          <TableCell className="min-w-[170px]">
                            {candidate.isVerified ? (
                              <Badge variant="default">Linked</Badge>
                            ) : (
                              <Badge variant="outline">Not linked</Badge>
                            )}
                            {candidate.currentDecision && <div className="mt-1 text-xs text-muted-foreground">Earlier decision: {plainLabel(candidate.currentDecision).toLowerCase()}</div>}
                            {projectionConflict && <Badge variant="destructive" className="mt-1">Linked to a different business</Badge>}
                          </TableCell>
                          <TableCell className="min-w-[220px]">
                            <div className="space-y-1.5">
                              <select
                                className="min-h-11 w-full rounded border bg-background px-2 text-sm lg:min-h-9"
                                aria-label={`Decision for ${candidate.contactCompanyName ?? "this contact"}`}
                                value={review?.decision ?? ""}
                                disabled={!selected || candidate.isVerified}
                                onChange={(event) => setCandidateReview(candidate.candidateId, { decision: event.target.value })}
                              >
                                <option value="">Choose a decision</option>
                                <option value="verified" disabled={!canVerifyCandidate}>Same business</option>
                                <option value="conflicted">Conflicting information</option>
                                <option value="rejected">Different business</option>
                                <option value="missing">Business is missing from the CRM</option>
                                <option value="legacy_unknown">Cannot tell</option>
                              </select>
                              <Input
                                type="number"
                                min={1}
                                className="min-h-11 lg:min-h-9"
                                placeholder="Evidence number"
                                aria-label={`Evidence number for ${candidate.contactCompanyName ?? "this contact"}`}
                                value={review?.evidenceEventId ?? ""}
                                disabled={!selected || review?.decision !== "verified"}
                                onChange={(event) => setCandidateReview(candidate.candidateId, { evidenceEventId: event.target.value })}
                              />
                              {review?.decision === "verified" && (
                                <div className="text-xs text-amber-800">
                                  Enter the number of the saved record that shows they are the same business.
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
                          ? "No suggestion for this contact yet. Run Match contacts to businesses first."
                          : "No suggestions to review."}
                      </TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  {plural(suggestionsQuery.data.candidates.length, "suggestion")} on this page{selectedCandidateIds.length ? `, ${selectedCandidateIds.length} chosen` : ""}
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
                  Save decisions
                </Button>
                {reviewReadinessIssue && selectedCandidateIds.length > 0 && (
                  <span className="text-xs text-amber-800">
                    Choose a decision for each one. Same business also needs an evidence number and no warnings.
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">Suggestions have not loaded yet.</div>
          )}
          {reviewBatchMutation.isError && (
            <div className="text-xs text-red-700" role="alert">The decisions were not saved. Your choices are still here. {humanErrorMessage(reviewBatchMutation.error)}</div>
          )}
          {reviewBatchMutation.data && (
            <div className="rounded border p-2 text-xs" role="status">
              Last time: {reviewBatchMutation.data.applied} saved, {reviewBatchMutation.data.rejected} not saved
              {reviewBatchMutation.data.outcomes.filter((outcome) => outcome.status === "rejected").length > 0 && (
                <ul className="mt-1 list-disc pl-4">
                  {reviewBatchMutation.data.outcomes.filter((outcome) => outcome.status === "rejected").map((outcome) => (
                    <li key={outcome.candidateId}>{plainLabel(outcome.code, "Not saved")}</li>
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

