import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDateTime } from "@shared/crm-format";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { humanErrorMessage } from "@/lib/api-error";
import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const PATH = "/api/admin/contact-link-coverage";
const CENSUS_CATEGORIES = [
  "STRICT_AUTO_ELIGIBLE",
  "ALREADY_VERIFIED",
  "RECOVERABLE_IDENTITY",
  "NEEDS_BUSINESS_DISCOVERY",
  "REVIEW",
  "OUT_OF_SCOPE",
  "SUPPRESSED",
  "UNUSABLE",
] as const;
type CensusCategory = (typeof CENSUS_CATEGORIES)[number];
type CoverageStatus = {
  runId: string | null;
  status: string;
  watermark: string | number | null;
  cursor: string | number | null;
  total: number;
  processed: number;
  counts: Record<CensusCategory, number>;
  reasonCounts: Record<string, number>;
  complete: boolean;
  serverProcessing: boolean;
};
type AutomaticLinkProgram = {
  enabled: boolean;
  rule: string;
  runId: string | null;
  cursor: string | number | null;
  scanned: number;
  committed: number;
  replayed: number;
  held: number;
  reasons: Record<string, number>;
  complete: boolean;
  updatedAt: string | null;
  lastError: string | null;
};
type AutomaticLinkStatus = { program: AutomaticLinkProgram | null };
type ContactLinkCandidate = {
  candidateId: string;
  contactId: number;
  businessId: number;
  name?: string | null;
  evidenceSourceEventIds: Array<string | number>;
  evidence: unknown;
  conflicts: unknown;
  reasons: string[];
  expectedRevision: number;
  snapshotHash: string;
  category?: string;
  classification?: string;
  isVerified?: boolean;
};
type RawSunbizCandidate = {
  sourceEntityId: number;
  filingNumber: string;
  entityName: string;
  dba?: string | null;
  canonicalSourceLinkMaterialized?: boolean;
};
type SourceRecoveryIdentity = {
  candidateId: string;
  contactId: number;
  businessId: number;
  sourceEntityId: number;
  filingNumber: string;
};
type SourceRecoveryPreview = {
  identity: SourceRecoveryIdentity;
  status: "READY" | "ALREADY_MATERIALIZED" | "HOLD";
  reasonCodes: string[];
  snapshotHash: string | null;
  source: { entityName: string; dba: string | null } | null;
  canonicalBusiness: { businessId: number; canonicalName: string } | null;
};
type SourceRecoveryOutcome = {
  identity: SourceRecoveryIdentity;
  status: string;
  reasonCodes: string[];
  sourceLinkId: string | null;
  snapshotHash: string | null;
};
type CandidateCursor = { createdAt: string; id: string };
type CandidatePage = {
  candidates: ContactLinkCandidate[];
  nextCursor: CandidateCursor | null;
  limit?: number;
};
type ReviewDraft = {
  decision: "" | "verified" | "rejected";
  evidenceEventId: string;
};
type ReviewOutcome = {
  candidateId?: string;
  contactId: number;
  businessId: number | null;
  status: string;
  code?: string;
  decisionId?: string;
  revision?: number;
};
type ReviewBatchResult = {
  outcomes: ReviewOutcome[];
  applied?: number;
  replayed?: number;
  rejected?: number;
};

const REFERENCE_KEYS = new Set([
  "type", "label", "name", "source", "sourcetype", "sourceversion", "sourceeventid",
  "evidencesourceeventid", "eventid", "eventtype", "sourcerecordid", "recordid",
  "sourceeventids", "evidencesourceeventids", "sourceeventname", "entityid", "event",
  "sourceevents", "sourcecategory", "sourcesystem", "sourcelinkid", "sourceentityid",
  "sourcelinks", "stablekey", "filings", "addresses", "phones", "sites", "filing", "filingid",
  "sourcefilingid", "sunbizfilingid", "filingnumber", "filenumber",
  "documentnumber", "documentno", "registrationid", "dba", "dbaname", "dbanames",
  "doingbusinessas", "doingbusinessasname", "aliases", "legalname", "entityname", "county",
  "filingstatus", "filedat", "fileddate", "filingdate", "observedat", "status", "address",
  "registeredaddress", "principaladdress", "businessaddress", "registeredagentaddress",
  "city", "state",
  "street", "street1", "street2", "addressline1", "addressline2", "unit", "suite",
  "zip", "zipcode", "postalcode", "phone", "phonenumber", "telephone", "phonetype",
  "businessphone", "officialphone", "website", "websiteurl", "officialsite",
  "officialwebsite", "officialwebsiteurl", "domain", "domainname", "url",
  "reference", "referenceid", "confidence", "field", "value", "detail", "summary",
  "contactcompanyname", "contactwebsitedomain", "contactphonelast4", "contactaddressmatched",
  "rawsunbizcandidates",
  "business", "canonicalname", "websitedomain", "recordclass", "sunbizname", "sunbizdba",
  "sunbizfilingnumber", "sunbizwebsitedomain", "sunbizaddress", "sunbizcity", "sunbizstate",
  "sunbizentitysource", "sourcecategory", "eventid", "matchedsignals", "kind", "matched",
  "code", "projectedbusinessid", "retainednamecount", "filingnumbers", "retainedaddresscount",
]);

function formatReferenceLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function redactText(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, (email) => {
      const [local = "", domain = ""] = email.split("@");
      return `${local.slice(0, 1)}***@${domain}`;
    })
    .replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, (phone) => {
      const digits = phone.replace(/\D/g, "");
      return `•••-•••-${digits.slice(-4)}`;
    });
}

function safeReferenceEntries(value: unknown, parentKey = "", depth = 0): Array<[string, string]> {
  if (depth > 3 || value == null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => safeReferenceEntries(item, parentKey || `Reference ${index + 1}`, depth + 1));
  }
  if (typeof value !== "object") {
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return [];
    const text = redactText(String(value));
    if (!text.trim()) return [];
    if (/phone/i.test(parentKey)) {
      const digits = text.replace(/\D/g, "");
      return [[parentKey || "Phone", digits.length >= 4 ? `•••-•••-${digits.slice(-4)}` : "•••"]];
    }
    return [[parentKey || "Reference", text]];
  }

  const entries: Array<[string, string]> = [];
  for (const [key, nestedValue] of Object.entries(value)) {
    const normalizedKey = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
    if (!REFERENCE_KEYS.has(normalizedKey)) continue;
    if (nestedValue && typeof nestedValue === "object") {
      entries.push(...safeReferenceEntries(nestedValue, key, depth + 1));
    } else {
      entries.push(...safeReferenceEntries(nestedValue, key, depth + 1));
    }
  }
  return entries;
}

function EvidenceReferences({ label, value }: { label: string; value: unknown }) {
  const entries = safeReferenceEntries(value);
  return (
    <div className="rounded-md border bg-background/70 p-2">
      <div className="mb-1 text-xs font-semibold text-muted-foreground">{label}</div>
      {entries.length ? (
        <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
          {entries.map(([key, text], index) => (
            <div key={`${key}-${index}`} className="min-w-0">
              <dt className="inline text-muted-foreground">{formatReferenceLabel(key)}: </dt>
              <dd className="inline break-words">{text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-muted-foreground">None recorded.</p>
      )}
    </div>
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  STRICT_AUTO_ELIGIBLE: "Clear match", ALREADY_VERIFIED: "Already linked", RECOVERABLE_IDENTITY: "Match possible from state records",
  NEEDS_BUSINESS_DISCOVERY: "No business found yet", REVIEW: "Needs review", OUT_OF_SCOPE: "Not a business we work with",
  SUPPRESSED: "Do not contact", UNUSABLE: "Not enough details",
};
const categoryLabel = (value: unknown) => CATEGORY_LABELS[String(value)] ?? plainLabel(String(value ?? ""));

function getReviewBlockReason(candidate: ContactLinkCandidate): string | null {
  const category = candidate.category ?? candidate.classification;
  if (candidate.isVerified || category === "ALREADY_VERIFIED") return "This contact is already verified.";
  if (category === "STRICT_AUTO_ELIGIBLE") {
    return "This is a clear match, so it does not need a review.";
  }
  if (["OUT_OF_SCOPE", "SUPPRESSED", "UNUSABLE"].includes(String(category))) {
    return `This contact cannot be reviewed here: ${categoryLabel(category).toLowerCase()}.`;
  }
  return null;
}

function getEligibleEvidenceId(candidate: ContactLinkCandidate): string {
  return candidate.evidenceSourceEventIds?.map(String)
    .find((value) => /^\d+$/.test(value) && Number(value) > 0) ?? "";
}

function getRawSunbizCandidates(candidate: ContactLinkCandidate): RawSunbizCandidate[] {
  const evidence = candidate.evidence as { rawSunbizCandidates?: unknown } | null;
  if (!Array.isArray(evidence?.rawSunbizCandidates)) return [];
  return evidence.rawSunbizCandidates.filter((source): source is RawSunbizCandidate =>
    Boolean(source)
      && Number.isInteger((source as RawSunbizCandidate).sourceEntityId)
      && (source as RawSunbizCandidate).sourceEntityId > 0
      && typeof (source as RawSunbizCandidate).filingNumber === "string"
      && (source as RawSunbizCandidate).filingNumber.trim().length > 0,
  );
}

function sourceRecoveryKey(identity: SourceRecoveryIdentity): string {
  return `${identity.candidateId}:${identity.sourceEntityId}:${identity.filingNumber}`;
}

/** One card per recovery identity. Repeated raw candidates must not render
 * twice or share a React key. */
export function dedupeSourceRecoveryOptions<T extends { key: string }>(options: T[]): T[] {
  const seen = new Set<string>();
  return options.filter((option) => {
    if (seen.has(option.key)) return false;
    seen.add(option.key);
    return true;
  });
}

export function ContactLinkCoveragePanel() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <Card><CardContent className="p-4 text-sm text-muted-foreground">Checking contact-link coverage access…</CardContent></Card>;
  }
  if (user?.role !== "admin") {
    return <Card><CardContent className="p-4 text-sm text-muted-foreground" role="note">Contact-link coverage census and review are available to admins only.</CardContent></Card>;
  }
  return <ContactLinkCoveragePanelAdmin />;
}

function ContactLinkCoveragePanelAdmin() {
  const { toast } = useToast();
  const [cursor, setCursor] = useState<CandidateCursor | null>(null);
  const [cursorHistory, setCursorHistory] = useState<Array<CandidateCursor | null>>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>({});
  const [reviewOutcomes, setReviewOutcomes] = useState<Record<string, ReviewOutcome>>({});
  const [sourceRecoverySelectedKeys, setSourceRecoverySelectedKeys] = useState<string[]>([]);
  const [sourceRecoveryPreviews, setSourceRecoveryPreviews] = useState<Record<string, SourceRecoveryPreview>>({});
  const [sourceRecoveryOutcomes, setSourceRecoveryOutcomes] = useState<Record<string, SourceRecoveryOutcome>>({});
  const [operatorMessage, setOperatorMessage] = useState<string | null>(null);

  const statusQueryKey = [PATH, "status"] as const;
  const statusQuery = useQuery<CoverageStatus>({
    queryKey: statusQueryKey,
    queryFn: async () => (await apiRequest("GET", `${PATH}/status`)).json(),
    refetchInterval: 10_000,
    retry: false,
  });
  const automationQueryKey = [PATH, "automation"] as const;
  const automationQuery = useQuery<AutomaticLinkStatus>({
    queryKey: automationQueryKey,
    queryFn: async () => (await apiRequest("GET", `${PATH}/automation`)).json(),
    refetchInterval: 10_000,
    retry: false,
  });
  const automationMutation = useMutation({
    mutationFn: async (enabled: boolean) => (await apiRequest("POST", `${PATH}/automation`, enabled
      ? { enabled: true, automaticCommitsAuthorized: true }
      : { enabled: false })).json(),
    onSuccess: async (_result, enabled) => {
      await queryClient.invalidateQueries({ queryKey: automationQueryKey });
      toast({ title: enabled ? "Automatic linking turned on" : "Automatic linking turned off" });
    },
    onError: (error: Error) => toast({
      title: "Automatic linking not changed",
      description: humanErrorMessage(error),
      variant: "destructive",
    }),
  });
  const runId = statusQuery.data?.runId ?? null;
  useEffect(() => {
    setCursor(null);
    setCursorHistory([]);
    setSelectedCandidateIds([]);
    setSourceRecoverySelectedKeys([]);
  }, [runId]);
  const candidatesQueryKey = [PATH, "candidates", runId, cursor] as const;
  const candidatesQuery = useQuery<CandidatePage>({
    queryKey: candidatesQueryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "25" });
      if (cursor) {
        params.set("afterCreatedAt", cursor.createdAt);
        params.set("afterId", cursor.id);
      }
      return (await apiRequest("GET", `${PATH}/candidates?${params.toString()}`)).json();
    },
    enabled: Boolean(runId),
    retry: false,
  });

  const refreshStatus = async () => {
    const fresh = await (await apiRequest("GET", `${PATH}/status`)).json() as CoverageStatus;
    queryClient.setQueryData(statusQueryKey, fresh);
    return fresh;
  };
  const invalidateCoverage = () => {
    queryClient.invalidateQueries({ queryKey: [PATH] });
  };

  const controlMutation = useMutation({
    mutationFn: async (action: "start" | "pause" | "resume") => {
      const result = await (await apiRequest("POST", `${PATH}/${action}`, {})).json();
      await refreshStatus();
      return result;
    },
    onSuccess: (_result, action) => {
      setOperatorMessage(null);
      toast({ title: action === "start" ? "Counting started" : action === "pause" ? "Counting stopped" : "Counting continued" });
      invalidateCoverage();
    },
    onError: (error: Error) => {
      setOperatorMessage(`The count was not changed. ${humanErrorMessage(error)}`);
      toast({ title: "Count not changed", description: humanErrorMessage(error), variant: "destructive" });
    },
  });

  const setDraft = (candidateId: string, patch: Partial<ReviewDraft>) => {
    setReviewDrafts((current) => {
      const previous = current[candidateId] ?? {
        decision: "",
        evidenceEventId: "",
      };
      return {
        ...current,
        [candidateId]: {
          ...previous,
          ...patch,
        },
      };
    });
    setReviewOutcomes((current) => {
      if (!current[candidateId]) return current;
      const next = { ...current };
      delete next[candidateId];
      return next;
    });
  };

  const visibleCandidates = candidatesQuery.data?.candidates ?? [];
  const nextCandidatesCursor = candidatesQuery.data?.nextCursor ?? null;
  const selectedRows = visibleCandidates.filter((candidate) =>
    selectedCandidateIds.includes(candidate.candidateId) && !getReviewBlockReason(candidate));
  const sourceRecoveryOptions = dedupeSourceRecoveryOptions(visibleCandidates.flatMap((candidate) =>
    getRawSunbizCandidates(candidate).map((source) => {
      const identity: SourceRecoveryIdentity = {
        candidateId: candidate.candidateId,
        contactId: candidate.contactId,
        businessId: candidate.businessId,
        sourceEntityId: source.sourceEntityId,
        filingNumber: source.filingNumber,
      };
      return { key: sourceRecoveryKey(identity), identity, source };
    })));
  const selectedSourceRecoveryOptions = sourceRecoveryOptions.filter((option) =>
    sourceRecoverySelectedKeys.includes(option.key));
  const readySourceRecoveryOptions = selectedSourceRecoveryOptions.filter((option) =>
    sourceRecoveryPreviews[option.key]?.status === "READY"
      && Boolean(sourceRecoveryPreviews[option.key]?.snapshotHash));
  const sourceRecoveryPreviewMutation = useMutation({
    mutationFn: async () => {
      if (selectedSourceRecoveryOptions.length < 1 || selectedSourceRecoveryOptions.length > 25) {
        throw new Error("Choose between 1 and 25 Sunbiz records from this page.");
      }
      return await (await apiRequest("POST", `${PATH}/source-recovery/preview`, {
        items: selectedSourceRecoveryOptions.map((option) => option.identity),
      })).json() as { denominator: number; results: SourceRecoveryPreview[] };
    },
    onSuccess: (result) => {
      setSourceRecoveryPreviews((current) => ({
        ...current,
        ...Object.fromEntries(result.results.map((preview) => [sourceRecoveryKey(preview.identity), preview])),
      }));
      setSourceRecoveryOutcomes((current) => {
        const next = { ...current };
        for (const option of selectedSourceRecoveryOptions) delete next[option.key];
        return next;
      });
      toast({
        title: "Records checked",
        description: `${result.results.filter((item) => item.status === "READY").length} of ${result.denominator} can be linked.`,
      });
    },
    onError: (error: Error) => toast({ title: "Records not checked", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const sourceRecoveryApplyMutation = useMutation({
    mutationFn: async () => {
      if (readySourceRecoveryOptions.length < 1 || readySourceRecoveryOptions.length > 25) {
        throw new Error("Check the records first. You can link up to 25 at a time.");
      }
      return await (await apiRequest("POST", `${PATH}/source-recovery/apply`, {
        items: readySourceRecoveryOptions.map((option) => ({
          ...option.identity,
          expectedSnapshotHash: sourceRecoveryPreviews[option.key]!.snapshotHash!,
        })),
      })).json() as { denominator: number; results: SourceRecoveryOutcome[] };
    },
    onSuccess: (result) => {
      const materialized = result.results.filter((item) => item.status === "MATERIALIZED").length;
      setSourceRecoveryOutcomes((current) => ({
        ...current,
        ...Object.fromEntries(result.results.map((outcome) => [sourceRecoveryKey(outcome.identity), outcome])),
      }));
      toast({
        title: "Source links checked",
        description: `${result.results.filter((item) => item.status === "MATERIALIZED" || item.status === "ALREADY_MATERIALIZED").length} added or already there, ${result.results.filter((item) => item.status === "HOLD" || item.status === "STALE_PREVIEW").length} left for review.${materialized ? " The contact link is checked separately; this did not approve it." : ""}`,
      });
      invalidateCoverage();
      queryClient.invalidateQueries({ queryKey: candidatesQueryKey });
    },
    onError: (error: Error) => toast({ title: "Source links were not added", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const reviewBatchMutation = useMutation({
    mutationFn: async () => {
      if (selectedRows.length === 0) throw new Error("Choose at least one record on this page.");
      if (selectedRows.length > 25) throw new Error("You can review up to 25 records at a time.");
      const decisions = selectedRows.map((candidate) => {
        const draft = reviewDrafts[candidate.candidateId];
        if (!draft?.decision) throw new Error(`Choose confirm or reject for contact ${candidate.contactId}.`);
        if (draft.decision === "verified") {
          const permittedEvidenceIds = candidate.evidenceSourceEventIds.map(String);
          const parsedEvidenceId = Number(draft.evidenceEventId);
          if (!draft.evidenceEventId || !permittedEvidenceIds.includes(draft.evidenceEventId)
            || !Number.isInteger(parsedEvidenceId) || parsedEvidenceId < 1) {
            throw new Error(`There is no proof on file for contact ${candidate.contactId}. Reconnect its Sunbiz record first.`);
          }
        }
        return {
          candidateId: candidate.candidateId,
          contactId: candidate.contactId,
          businessId: candidate.businessId,
          decision: draft.decision,
          ...(draft.decision === "verified" && draft.evidenceEventId
            ? { evidenceSourceEventId: Number(draft.evidenceEventId) }
            : {}),
          expectedRevision: candidate.expectedRevision,
          snapshotHash: candidate.snapshotHash,
        };
      });
      return await (await apiRequest("POST", `${PATH}/review-batch`, { items: decisions })).json() as ReviewBatchResult;
    },
    onSuccess: (result) => {
      const outcomes = (result.outcomes ?? []).map((outcome, index) => ({
        ...outcome,
        candidateId: outcome.candidateId ?? selectedRows[index]?.candidateId,
      })).filter((outcome): outcome is ReviewOutcome & { candidateId: string } => Boolean(outcome.candidateId));
      setReviewOutcomes((current) => ({
        ...current,
        ...Object.fromEntries(outcomes.map((outcome) => [outcome.candidateId, outcome])),
      }));
      const applied = outcomes.filter((outcome) => outcome.status === "applied" || outcome.status === "replayed").length;
      toast({
        title: "Reviews saved",
        description: `${applied} saved, ${outcomes.filter((outcome) => outcome.status === "rejected").length} not saved. The result for each one is shown below.`,
      });
      invalidateCoverage();
      queryClient.invalidateQueries({ queryKey: candidatesQueryKey });
    },
    onError: (error: Error) => toast({ title: "Reviews not saved", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const canStart = !statusQuery.data?.runId || statusQuery.data.complete;
  const canPause = Boolean(statusQuery.data?.runId && !statusQuery.data.complete && statusQuery.data.serverProcessing);
  const canResume = Boolean(statusQuery.data?.runId && !statusQuery.data.complete
    && !statusQuery.data.serverProcessing
    && (statusQuery.data.status === "paused" || statusQuery.data.status === "ready" || statusQuery.data.status === "running"));
  const status = statusQuery.data;
  const exclusiveTotal = status
    ? CENSUS_CATEGORIES.reduce((sum, category) => sum + (Number(status.counts?.[category]) || 0), 0)
    : null;
  const progressPercent = status && status.total > 0
    ? Math.min(100, Math.round((status.processed / status.total) * 100))
    : status?.complete ? 100 : 0;
  const anyDraftMissing = selectedRows.some((candidate) => !reviewDrafts[candidate.candidateId]?.decision);
  const selectedNeedsEvidence = selectedRows.some((candidate) => {
    const draft = reviewDrafts[candidate.candidateId];
    const evidenceId = Number(draft?.evidenceEventId);
    return draft?.decision === "verified" && (!draft.evidenceEventId
      || !candidate.evidenceSourceEventIds.map(String).includes(draft.evidenceEventId)
        || !Number.isInteger(evidenceId) || evidenceId < 1);
  });

  return (
    <Card data-testid="contact-link-coverage">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
          Contacts linked to a business
          <Badge variant="outline" className="text-xs">Administrators only</Badge>
        </CardTitle>
        <CardDescription>
          Counts how many contacts are linked to the right business, and lets you review the unclear ones. Counting changes nothing and contacts nobody.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 pt-0">
        {statusQuery.isLoading ? (
          <p className="text-sm text-muted-foreground" role="status">Loading the count…</p>
        ) : statusQuery.isError ? (
          <p className="text-sm text-destructive" role="alert">
            The count could not be loaded. {humanErrorMessage(statusQuery.error)}
          </p>
        ) : status ? (
          <section aria-label="Counting progress" className="space-y-3 rounded-lg border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={status.status === "error" ? "destructive" : status.complete ? "default" : "secondary"}>
                {plainLabel(status.status)}
              </Badge>
              <Badge variant={status.serverProcessing ? "default" : "outline"}>
                {status.serverProcessing ? "Counting is on" : "Counting is off"}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {status.runId ? "" : "Nothing has been counted yet"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground" data-testid="census-frozen-history-note">
              <strong>A count from one moment:</strong> it covers the contacts that existed when it ran. It does not change as contacts are
              imported or linked afterwards.
            </p>
            <div className="space-y-1" aria-label={`${progressPercent}% counted`}>
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar"
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}
                aria-label="Counting progress">
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progressPercent}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                {status.processed.toLocaleString()} of {status.total.toLocaleString()} contacts counted, {progressPercent}%
                {status.complete ? ". Finished." : status.serverProcessing
                  ? ". It keeps going if you leave this page."
                  : ". Off. Choose Continue counting to carry on."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {CENSUS_CATEGORIES.map((category) => (
                <div key={category} className="min-w-0 rounded-md border bg-background px-2.5 py-2" data-testid={`coverage-bucket-${category}`}>
                  <div className="text-lg font-semibold tabular-nums">{Number(status.counts?.[category] ?? 0).toLocaleString()}</div>
                  <div className="text-xs leading-tight text-muted-foreground">{categoryLabel(category)}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              These groups cover the {status.processed.toLocaleString()} contacts counted so far, of {status.total.toLocaleString()} in total. Each contact is in one group.
              {exclusiveTotal !== status.processed ? ` The groups add up to ${exclusiveTotal?.toLocaleString() ?? "an unknown number"}, which does not match, so treat them with care.` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              A contact with no matching business is not treated as a bad contact. Being linked does not mean the email works or that they can be emailed.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(status.reasonCounts ?? {}).map(([reason, count]) => (
                <div key={reason} className="rounded border bg-background px-2 py-1.5 text-xs">
                  <span className="font-semibold tabular-nums">{Number(count).toLocaleString()}</span>
                  <span className="ml-1.5 text-muted-foreground">{plainLabel(reason)}</span>
                </div>
              ))}
              {Object.keys(status.reasonCounts ?? {}).length === 0 && (
                <p className="col-span-full text-xs text-muted-foreground">No reasons recorded.</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">One contact can have more than one reason, so these can add up to more than the total.</p>
            {operatorMessage && <p className="text-xs" role="status">{operatorMessage}</p>}
            {controlMutation.isError && (
              <p className="text-xs text-destructive" role="alert">That did not work. {humanErrorMessage(controlMutation.error)}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {canStart && (
                <Button size="sm" onClick={() => controlMutation.mutate("start")}
                  disabled={controlMutation.isPending || statusQuery.isError}>
                  Start counting
                </Button>
              )}
              {canResume && (
                <Button size="sm" variant="outline" onClick={() => controlMutation.mutate("resume")}
                  disabled={controlMutation.isPending}>
                  Continue counting
                </Button>
              )}
              {canPause && (
                <Button size="sm" variant="outline" onClick={() => controlMutation.mutate("pause")}
                  disabled={controlMutation.isPending}>
                  Stop counting
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => statusQuery.refetch()} disabled={statusQuery.isFetching}>
                Refresh the count
              </Button>
            </div>
            {status.status === "error" && (
              <p className="text-xs text-destructive" role="alert">
                The count stopped because of a problem and cannot continue. Find out why before you start a new one.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              The count keeps running if you close this page. Counting never links anyone.
            </p>
          </section>
        ) : null}

        <section aria-label="Automatic contact link program" className="space-y-3 rounded-lg border p-3">
          <div>
            <h3 className="text-sm font-semibold">Link clear matches automatically</h3>
            <p className="text-xs text-muted-foreground">
              When this is on, contacts are linked to a business only when more than one detail agrees. Matches on name alone wait for a person. It is free and contacts nobody.
            </p>
          </div>
          {automationQuery.isLoading ? (
            <p className="text-xs text-muted-foreground" role="status">Loading automatic linking…</p>
          ) : automationQuery.isError ? (
            <p className="text-xs text-destructive" role="alert">
              Automatic linking could not be loaded. {humanErrorMessage(automationQuery.error)}
            </p>
          ) : automationQuery.data?.program ? (
            <div className="space-y-3 rounded-md border bg-background/80 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={automationQuery.data.program.lastError ? "destructive" : automationQuery.data.program.enabled ? "default" : "secondary"}>
                  {automationQuery.data.program.lastError ? "Problem" : automationQuery.data.program.enabled ? "On" : "Off"}
                </Badge>
                <Badge variant={automationQuery.data.program.complete ? "outline" : "secondary"} className="whitespace-normal">
                  {automationQuery.data.program.complete
                    ? automationQuery.data.program.enabled
                      ? "All contacts checked. New ones are checked as they arrive."
                      : "All contacts checked. New ones are not being checked."
                    : "Still checking"}
                </Badge>
                <span className="break-all text-xs text-muted-foreground">
                  {automationQuery.data.program.updatedAt
                    ? `Updated ${formatBusinessDateTime(automationQuery.data.program.updatedAt)}`
                    : ""}
                </span>
              </div>
            <TechnicalDetails testId="automatic-link-technical" label="Technical details" text={[`Rule: ${automationQuery.data.program.rule}`, `Run ${automationQuery.data.program.runId ?? "not recorded"}`, `Position ${automationQuery.data.program.cursor ?? "not recorded"}`].join("\n")} />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Contacts checked", automationQuery.data.program.scanned],
                  ["Linked", automationQuery.data.program.committed],
                  ["Already linked", automationQuery.data.program.replayed],
                  ["Waiting for a person", automationQuery.data.program.held],
                ].map(([label, count]) => (
                  <div key={String(label)} className="min-w-0 rounded border bg-background px-2.5 py-2">
                    <div className="text-lg font-semibold tabular-nums">{Number(count ?? 0).toLocaleString()}</div>
                    <div className="text-xs text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(automationQuery.data.program.reasons ?? {}).map(([reason, count]) => (
                  <div key={reason} className="rounded border bg-background px-2 py-1.5 text-xs">
                    <span className="font-semibold tabular-nums">{Number(count).toLocaleString()}</span>
                    <span className="ml-1.5 text-muted-foreground">{plainLabel(reason)}</span>
                  </div>
                ))}
                {Object.keys(automationQuery.data.program.reasons ?? {}).length === 0 && (
                  <p className="col-span-full text-xs text-muted-foreground">Nobody is waiting.</p>
                )}
              </div>
              {automationQuery.data.program.lastError && (
                <><p className="text-xs text-destructive" role="alert">The last run had a problem.</p><TechnicalDetails testId="automatic-link-error" text={automationQuery.data.program.lastError} /></>
              )}
              {automationMutation.isError && (
                <p className="text-xs text-destructive" role="alert">That did not work. {humanErrorMessage(automationMutation.error)}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {automationQuery.data.program.enabled ? (
                  <Button size="sm" variant="outline" onClick={() => automationMutation.mutate(false)} disabled={automationMutation.isPending}>
                    Turn off automatic linking
                  </Button>
                ) : (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" disabled={automationMutation.isPending || automationQuery.isError}>
                        Turn on automatic linking
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Turn on automatic linking?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Contacts are linked to a business only when more than one detail agrees. Unclear matches wait for a person. It is free and contacts nobody.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => automationMutation.mutate(true)}>
                          Turn on automatic linking
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                <Button size="sm" variant="ghost" onClick={() => automationQuery.refetch()} disabled={automationQuery.isFetching}>
                  Refresh
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-dashed bg-background/70 p-3">
              <p className="text-xs text-muted-foreground" role="status">Automatic linking has never been turned on.</p>
              {automationMutation.isError && (
                <p className="mt-2 text-xs text-destructive" role="alert">That did not work. {humanErrorMessage(automationMutation.error)}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" disabled={automationMutation.isPending || automationQuery.isError}>
                      Turn on automatic linking
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Turn on automatic linking?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Contacts are linked to a business only when more than one detail agrees. Unclear matches wait for a person. It is free and contacts nobody.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => automationMutation.mutate(true)}>
                        Turn on automatic linking
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <Button size="sm" variant="ghost" onClick={() => automationQuery.refetch()} disabled={automationQuery.isFetching}>
                  Refresh
                </Button>
              </div>
            </div>
          )}
        </section>

        <section aria-label="Bounded Sunbiz source recovery" className="space-y-3 rounded-lg border p-3">
          <div>
            <h3 className="text-sm font-semibold">Reconnect Sunbiz records</h3>
            <p className="text-xs text-muted-foreground">
              Preview, then link a stored Sunbiz record to its business when exactly one business matches.
              This does not create or reassign a business, change a contact link, approve a match, check an email or start outreach.
              Each record is checked again before it is linked, and every result is logged under your name.
            </p>
            <p className="mt-1 text-xs font-medium text-amber-900 dark:text-amber-100">
              Contact links are then checked automatically. Counts update the next time the count runs.
              Only a person can approve or reject an unclear match, in the review list below.
            </p>
          </div>
          {sourceRecoveryOptions.length ? (
            <>
              <div className="space-y-2">
                {sourceRecoveryOptions.map(({ key, identity, source }) => {
                  const preview = sourceRecoveryPreviews[key];
                  const outcome = sourceRecoveryOutcomes[key];
                  const selected = sourceRecoverySelectedKeys.includes(key);
                  return (
                    <article key={key} className="space-y-1 rounded border bg-background p-2 text-xs">
                      <div className="flex flex-wrap items-start gap-2">
                        <Checkbox
                          checked={selected}
                          disabled={sourceRecoveryPreviewMutation.isPending || sourceRecoveryApplyMutation.isPending}
                          aria-label={`Choose Sunbiz record ${source.filingNumber}`}
                          onCheckedChange={(checked) => {
                            setSourceRecoverySelectedKeys((current) => checked === true
                              ? current.includes(key) ? current : [...current, key]
                              : current.filter((entry) => entry !== key));
                            setSourceRecoveryPreviews((current) => {
                              if (!current[key]) return current;
                              const next = { ...current };
                              delete next[key];
                              return next;
                            });
                            setSourceRecoveryOutcomes((current) => {
                              if (!current[key]) return current;
                              const next = { ...current };
                              delete next[key];
                              return next;
                            });
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{source.entityName || "Name not recorded"}</div>
                          <div className="text-xs text-muted-foreground">
                            Sunbiz record {source.filingNumber}, for contact {identity.contactId}
                          </div>
                          {source.dba && <div>Trades as {source.dba}</div>}
                        </div>
                        {preview && (
                          <Badge variant={preview.status === "READY" ? "outline" : "secondary"}>{preview.status === "READY" ? "Can be linked" : "Cannot be linked"}</Badge>
                        )}
                      </div>
                      {preview && (
                        <div className="ml-8 space-y-1 rounded bg-muted/40 p-2 text-xs" data-testid={`source-recovery-preview-${key}`}>
                          <p>
                            Business: {preview.canonicalBusiness
                              ? `${preview.canonicalBusiness.canonicalName} `
                              : "no single matching business"}
                          </p>
                          <p>Reasons: {preview.reasonCodes.map((code) => plainLabel(code)).join(", ") || "none given"}</p>
                        </div>
                      )}
                      {outcome && (
                        <p className="ml-8 text-xs" role="status">
                          Result: <strong>{outcome.status === "MATERIALIZED" ? "Linked" : outcome.status === "ALREADY_MATERIALIZED" ? "Already linked" : "Left for review"}</strong>
                          {outcome.reasonCodes.length ? `, ${outcome.reasonCodes.map((code) => plainLabel(code)).join(", ")}` : ""}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline"
                  onClick={() => sourceRecoveryPreviewMutation.mutate()}
                  disabled={selectedSourceRecoveryOptions.length === 0 || selectedSourceRecoveryOptions.length > 25
                    || sourceRecoveryPreviewMutation.isPending || sourceRecoveryApplyMutation.isPending}>
                  {sourceRecoveryPreviewMutation.isPending ? "Checking…" : `Check ${selectedSourceRecoveryOptions.length} chosen`}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="secondary"
                      disabled={readySourceRecoveryOptions.length === 0 || sourceRecoveryApplyMutation.isPending}>
                      Link {readySourceRecoveryOptions.length} checked record{readySourceRecoveryOptions.length === 1 ? "" : "s"}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Link these Sunbiz records?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Each record is checked again first. Only an exact match to one business is linked; anything unclear or changed is left for review.
                        No contact link, email check, enrollment or outreach is done.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => sourceRecoveryApplyMutation.mutate()}>
                        Link {readySourceRecoveryOptions.length} Sunbiz record{readySourceRecoveryOptions.length === 1 ? "" : "s"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </>
          ) : (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              There are no Sunbiz records to reconnect for the contacts on this page.
            </p>
          )}
        </section>

        <section aria-label="Contact link candidate review" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Review unclear matches</h3>
              <p className="text-xs text-muted-foreground">
                Choose contacts, then confirm or reject the match. You can confirm only when there is proof on file. Nothing is sent.
              </p>
            </div>
            {runId && (
              <Button size="sm" variant="outline" onClick={() => candidatesQuery.refetch()} disabled={candidatesQuery.isFetching}>
                Refresh the list
              </Button>
            )}
          </div>
          {!runId ? (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              Start counting first. The matches that need a person then appear here.
            </p>
          ) : candidatesQuery.isLoading ? (
            <p role="status" className="text-xs text-muted-foreground">Loading matches…</p>
          ) : candidatesQuery.isError ? (
            <p role="alert" className="text-xs text-destructive">
              The matches could not be loaded. {humanErrorMessage(candidatesQuery.error)}
            </p>
          ) : candidatesQuery.data ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {visibleCandidates.length} on this page, {selectedRows.length} chosen
                </span>
                <Button size="sm" variant="ghost" onClick={() => setSelectedCandidateIds(
                  visibleCandidates.filter((candidate) => !getReviewBlockReason(candidate)).map((candidate) => candidate.candidateId),
                )} disabled={visibleCandidates.length === 0 || reviewBatchMutation.isPending}>
                  Choose all on this page
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedCandidateIds([])}
                  disabled={selectedCandidateIds.length === 0 || reviewBatchMutation.isPending}>
                  Clear selection
                </Button>
              </div>
              <div className="space-y-3">
                {visibleCandidates.map((candidate) => {
                  const blocked = getReviewBlockReason(candidate);
                  const selected = selectedCandidateIds.includes(candidate.candidateId);
                  const draft = reviewDrafts[candidate.candidateId];
                  const outcome = reviewOutcomes[candidate.candidateId];
                  const reasonText = (candidate.reasons ?? []).map((reason) => plainLabel(redactText(reason)));
                  return (
                    <article key={candidate.candidateId} className="space-y-3 rounded-lg border p-3">
                      <div className="flex flex-wrap items-start gap-3">
                        <Checkbox
                          checked={selected}
                          disabled={Boolean(blocked) || reviewBatchMutation.isPending}
                          aria-label={`Select contact ${candidate.contactId} for review`}
                          onCheckedChange={(checked) => setSelectedCandidateIds((current) =>
                            checked === true
                              ? current.includes(candidate.candidateId) ? current : [...current, candidate.candidateId]
                              : current.filter((id) => id !== candidate.candidateId))}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {candidate.name
                                || safeReferenceEntries(candidate.evidence).find(([key]) => key === "contactCompanyName")?.[1]
                                || `Contact ${candidate.contactId}`}
                            </span>
                            <Badge variant="outline">Contact {candidate.contactId}</Badge>
                            <Badge variant="outline">Business {candidate.businessId}</Badge>
                            {(candidate.category || candidate.classification) && (
                              <Badge variant={blocked ? "secondary" : "outline"}>
                                {categoryLabel(candidate.category ?? candidate.classification)}
                              </Badge>
                            )}
                          </div>
                          <TechnicalDetails testId={`match-technical-${candidate.candidateId}`} label="Technical details" text={[`Match ${candidate.candidateId}`, `Version ${candidate.expectedRevision}`, `Snapshot ${candidate.snapshotHash}`].join("\n")} />
                          {blocked && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300" role="note">{blocked}</p>}
                        </div>
                        <div className="flex w-full flex-col sm:w-auto sm:min-w-[180px] gap-1.5">
                          <label className="text-xs font-medium" htmlFor={`decision-${candidate.candidateId}`}>Your decision</label>
                          <select
                            id={`decision-${candidate.candidateId}`}
                            className="h-11 w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-xs"
                            aria-label={`Review decision for contact ${candidate.contactId}`}
                            value={draft?.decision ?? ""}
                            disabled={!selected || Boolean(blocked) || reviewBatchMutation.isPending}
                            onChange={(event) => setDraft(candidate.candidateId, {
                              decision: event.target.value as ReviewDraft["decision"],
                              evidenceEventId: event.target.value === "verified" ? getEligibleEvidenceId(candidate) : "",
                            })}
                          >
                            <option value="">Choose…</option>
                            <option value="verified" disabled={!getEligibleEvidenceId(candidate)}>Confirm match</option>
                            <option value="rejected">Reject match</option>
                          </select>
                          {getEligibleEvidenceId(candidate) ? (
                            <p className="text-xs text-muted-foreground" role="status">
                              {draft?.decision === "verified" ? "The proof on file is attached for you." : "There is proof on file."}
                            </p>
                          ) : (
                            <p className="rounded border p-2 text-xs" role="note">
                              This match cannot be confirmed because there is no proof on file. Reconnect its Sunbiz record above, then refresh the list.
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                        <EvidenceReferences label="Why they may match" value={candidate.evidence} />
                        <EvidenceReferences label="What does not agree" value={candidate.conflicts} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-muted-foreground">Reasons:</span>
                        {reasonText.length ? reasonText.map((reason, index) => (
                          <Badge key={`${candidate.candidateId}-reason-${index}`} variant="secondary" className="text-xs">{reason}</Badge>
                        )) : <span className="text-xs text-muted-foreground">None recorded</span>}
                      </div>
                      {outcome && (
                        <div className={`rounded-md border p-2 text-xs ${outcome.status === "applied" || outcome.status === "replayed"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"
                          : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"}`}
                          role="status">
                          Result: <strong>{outcome.status === "applied" ? "Saved" : outcome.status === "replayed" ? "Already saved" : "Not saved"}</strong>
                          {/stale|revision|conflict/i.test(`${outcome.status} ${outcome.code ?? ""}`) && (
                            <span>. It changed while you were working. Refresh the list and try again.</span>
                          )}
                          {outcome.code === "CONTACT_LINK_RETAINED_EVIDENCE_UNAVAILABLE" && (
                            <span>. There is no proof on file. Reconnect its Sunbiz record above, then refresh the list.</span>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                {visibleCandidates.length === 0 && (
                  <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                    No matches to review on this page. Try the next page.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={cursorHistory.length === 0 || candidatesQuery.isFetching || reviewBatchMutation.isPending}
                    onClick={() => {
                      const previous = cursorHistory[cursorHistory.length - 1];
                      setCursorHistory((history) => history.slice(0, -1));
                      setCursor(previous);
                      setSelectedCandidateIds([]);
                    }}>
                    Previous page
                  </Button>
                  <Button size="sm" variant="outline" disabled={nextCandidatesCursor == null || candidatesQuery.isFetching || reviewBatchMutation.isPending}
                    onClick={() => {
                      if (nextCandidatesCursor == null) return;
                      setCursorHistory((history) => [...history, cursor]);
                      setCursor(nextCandidatesCursor);
                      setSelectedCandidateIds([]);
                    }}>
                    Next page
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline"
                    disabled={selectedRows.length === 0 || selectedRows.some((candidate) => !getEligibleEvidenceId(candidate)) || reviewBatchMutation.isPending}
                    onClick={() => setReviewDrafts((current) => {
                      const next = { ...current };
                      for (const candidate of selectedRows) {
                        const previous = next[candidate.candidateId] ?? {
                          decision: "",
                          evidenceEventId: "",
                        };
                        next[candidate.candidateId] = {
                          ...previous,
                          decision: "verified",
                          evidenceEventId: getEligibleEvidenceId(candidate),
                        };
                      }
                      return next;
                    })}>
                    Confirm all chosen
                  </Button>
                  <Button size="sm" variant="outline" disabled={selectedRows.length === 0 || reviewBatchMutation.isPending}
                    onClick={() => setReviewDrafts((current) => {
                      const next = { ...current };
                      for (const candidate of selectedRows) {
                        const previous = next[candidate.candidateId] ?? {
                          decision: "",
                          evidenceEventId: "",
                        };
                        next[candidate.candidateId] = {
                          ...previous,
                          decision: "rejected",
                          evidenceEventId: "",
                        };
                      }
                      return next;
                    })}>
                    Reject all chosen
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" disabled={selectedRows.length === 0 || anyDraftMissing || selectedNeedsEvidence || reviewBatchMutation.isPending}>
                        {reviewBatchMutation.isPending ? "Saving…" : `Save ${selectedRows.length} review${selectedRows.length === 1 ? "" : "s"}`}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Save these reviews?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Each match is checked again before it is saved. Any that changed are left alone and shown to you. Nobody is contacted.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => reviewBatchMutation.mutate()}>
                          Save {selectedRows.length === 1 ? "review" : `${selectedRows.length} reviews`} now
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
              {(anyDraftMissing || selectedNeedsEvidence) && selectedRows.length > 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-300" role="status">
                  Choose a decision for each contact{selectedNeedsEvidence ? ", and reconnect the Sunbiz record of any you want to confirm" : ""} before you save.
                </p>
              )}
              {reviewBatchMutation.isError && (
                <p className="text-xs text-destructive" role="alert">The reviews were not saved. {humanErrorMessage(reviewBatchMutation.error)}</p>
              )}
              {reviewBatchMutation.data?.outcomes?.some((outcome) => outcome.status === "stale" || /revision/i.test(outcome.code ?? "")) && (
                <p className="text-xs text-amber-800 dark:text-amber-300" role="status">Some matches changed while you were working. Refresh the list before you decide again.</p>
              )}
            </>
          ) : null}
        </section>
      </CardContent>
    </Card>
  );
}