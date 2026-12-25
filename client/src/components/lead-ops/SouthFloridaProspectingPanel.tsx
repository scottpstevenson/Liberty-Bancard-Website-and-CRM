/**
 * SouthFloridaProspectingPanel.tsx
 *
 * 15-step operator workflow for the South Florida Prospecting program.
 * Every button is wired to a real route and service.
 * Every mutation requires explicit operator confirmation.
 * No outreach is sent automatically.
 */

import { ApiRequestError, humanErrorMessage, toReadableText } from "@/lib/api-error";
import { Link as DashboardLink } from "wouter";
import React, { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { consentTierLabel, countyName } from "@/lib/outreach-labels";
import { countText, plainLabel } from "@/lib/plain-label";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Building2, MapPin, CheckCircle, Clock, Loader2,
  ShieldCheck, Eye, Play, RefreshCw, Mail, Users, Target,
  TrendingUp, BarChart3, ChevronDown, ChevronRight, Lock,
} from "lucide-react";
// Freeze idempotency keys use crypto.randomUUID(), generated once per
// logical freeze attempt and retained across retry/reload so a retried
// request replays the same stored result instead of minting a fresh run.

// ── Types ──────────────────────────────────────────────────────────────────────

type SfpProgram = {
  id: string;
  name: string;
  countyFips: string[];
  verticalIds: string[];
  maxCohortSize: number;
  isActive: boolean;
  recurringEnabled: boolean;
  campaignStagingBatchSize: number;
  activatedAt: string | null;
  policyVersion?: number;
  taxonomyVersion: 1 | 2;
};

type SfpFunnel = {
  funnel: {
    totalScanned: number;
    southFlorida: number;
    outsideGeography: number;
    geographyUnresolved: number;
    inTargetVertical: number;
    /** Sum of noVerticalEvidence + explicitNonTarget + reviewRequired + verticalConflict below — never render this alone as "needs review". */
    verticalUnresolved: number;
    noVerticalEvidence: number;
    explicitNonTarget: number;
    reviewRequired: number;
    verticalConflict: number;
    staleEvidence: number;
    dbprExcluded: number;
    existingCustomer: number;
    testDemoInternal: number;
    suppressed: number;
    bouncedInvalidOnly: number;
    inactiveEntity: number;
    eligibleAfterExclusions: number;
  };
  topCandidates: Array<{
    businessId: number;
    roiScore: number;
    geographyClass: string;
    geographySource: string;
    eligible: boolean;
    dispositionReason: string;
  }>;
  verticalIds: string[];
  countyFips: string[];
  capturedAt: string;
};

type SfpCohortRun = {
  id: string;
  status: string;
  cohortState: "freezing" | "frozen" | "failed" | "voided" | "superseded";
  cohortSize: number;
  cohortHash: string | null;
  frozenAt: string | null;
  actorId: string;
  createdAt: string;
  requestHash: string | null;
  configHash: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  supersededAt: string | null;
  supersededByRunId: string | null;
};

type SfpEvidenceReport = {
  cohortRunId: string;
  cohortSize: number;
  businessesWithCandidates: number;
  businessesWithoutCandidates: number;
  totalCandidates: number;
  perBusiness: Array<{
    businessId: number;
    candidateCount: number;
    bestCandidateMasked: string | null;
    bestCandidateConfidence: number | null;
    disposition: string;
  }>;
  capturedAt: string;
};

type SfpValidationPreview = {
  cohortRunId: string;
  cohortSize: number;
  addressesForValidation: number;
  maxValidations: number;
  gateOpen: boolean;
  selectedCandidates: Array<{
    businessId: number;
    candidateId: string;
    maskedValue: string;
    confidence: number;
  }>;
};

type SfpValidationResult = {
  addressesValidated: number;
  validCount: number;
  catchAllCount: number;
  invalidCount: number;
  failedCount: number;
  eligibilityRowsCreated: number;
  zeroOutreachConfirmed: true;
  completedAt: string;
};

type SfpProspects = {
  prospects: Array<{
    eligibilityId: string | null;
    businessId: number;
    businessName: string | null;
    normalizedVertical: string | null;
    county: string | null;
    roiScore: number;
    maskedEmail: string | null;
    namedContact: boolean;
    roleInbox: boolean;
    validationStatus: string;
    validationAt: string | null;
    validationAgeDays: number | null;
    zbOutcome: string | null;
    outreachPolicyStatus: string;
    campaignStagedAt: string | null;
    exclusionReason: string | null;
    policyVersion: number;
    sourceKind: string | null;
    consentTier: string | null;
    reasonCodes: string[];
  }>;
  total: number;
  byCohort: Record<string, number>;
};

type CampaignStagingPreview = {
  eligibleCount: number;
  alreadyStagedCount: number;
  willStageCount: number;
  ineligibleCount: number;
  ineligibleReasons: Record<string, number>;
};

type SfpCampaignStagingTelemetry = {
  capability: { profile: string; selectiveGroups: string[]; active: boolean };
  program: { name: string; isActive: boolean; recurringEnabled: boolean; campaignStagingBatchSize: number } | null;
  effectiveEnablement: boolean;
  outbound: { globalState: string; globalPaused: boolean; pauseEpoch: string; stateSource: string };
  packageControls: { ok: boolean; issues: string[] };
  lastRun: { id: string; state: string; selected: number; processed: number; succeeded: number; failed: number; terminalReason: string | null; createdAt: string; startedAt: string | null; completedAt: string | null } | null;
  lastCompletedRun: { id: string; state: string; completedAt: string | null } | null;
  currentlyRunning: { id: string; leaseExpiresAt: string | null; lastHeartbeatAt: string | null } | null;
  cancellableRun: { id: string; state: string; leaseExpiresAt: string | null } | null;
  backlog: { eligibleAwaitingStaging: number; freshAwaitingStaging: number; meaning: string; configuredBatchSize: number };
  readyHeldConsumer: {
    unqueuedReadyHeld: number; pending: number; claimed: number; staleClaims: number; retrying: number; held: number;
    completed: number; deadLettered: number; completedLast24h: number; lastProgressAt: string | null;
    batchLimit: number; scheduleActive: boolean;
    heldSample: Array<{
      id: string; stagingIntentId: string; businessId: number; packageKey: string | null;
      state: string; attemptCount: number; reason: string | null; updatedAt: string;
    }>;
  };
  throughput: { completedLast24h: number; deadLetteredLast24h: number };
  retries: { currentlyRetrying: number; staleLeases: number };
  deadLetters: { total: number; sample: Array<{ id: string; businessId: number; outcomeCode: string | null; attemptCount: number; completedAt: string | null }> };
  cost: { reportedCostMicros: number; note: string };
  workerHealth: { queueManagerReady: boolean; repeatableJobRegistered: boolean; nextRunEstimateAt: string | null; intervalMs: number | null };
  capturedAt: string;
};

type SfpRuntimeReleaseSelectionStatus = {
  selectedRelease: {
    artifactSha: string; deploymentIdentity: string; environmentIdentity: string; queueTopologyHash: string;
    selectedBy: string; selectedAt: string; selectionVersion: number; selectionEventId: string;
    publisherVerifiedArtifactSha: string;
    publisherVerifiedDeploymentIdentity: string; verificationReference: string;
  } | null;
  currentRelease: {
    artifactSha: string; deploymentIdentity: string; environmentIdentity: string; queueTopologyHash: string;
  } | null;
  currentReleaseSelected: boolean;
  ownerLeaseExpiresAt: string | null;
  ownerLive: boolean;
  ready: boolean;
  reason: string | null;
};

type PaidWaterfallPreview = {
  businessesNeedingPaidDiscovery: number;
  serperEligibleNow: number;
  providers: Array<{provider:string;credentialPresent:boolean;enabled:boolean;circuitState:string;executableForSfp:boolean;unitPriceMicros:number|null;role:string}>;
  note: string;
};
type SfpPaidGapVector = {
  businessId: number;
  before: Array<{ dimension: string; open: boolean }>;
  after: Array<{ dimension: string; open: boolean }>;
};
type SfpPhaseAPreview = {
  snapshotHash: string;
  candidateCount: number;
  currentPolicyEvidenceCounts: { target: number; nonTarget: number; reviewRequired: number };
};

// ── Helper ─────────────────────────────────────────────────────────────────────

const PROVIDER_NAME: Record<string, string> = { serper: "Serper", outscraper: "Outscraper", openai: "OpenAI", apollo: "Apollo", zerobounce: "ZeroBounce" };
const PROVIDER_ROLE: Record<string, string> = {
  serper: "Finds the business website", outscraper: "Finds business details", openai: "Sorts businesses by industry",
  apollo: "Finds decision makers", zerobounce: "Checks that emails work",
};
const SFP_STATUS: Record<string, string> = {
  frozen: "Saved", freezing: "Saving", enriching: "Finding details", validating: "Checking emails", staged: "Prepared",
  validated_outreach_eligible: "Email checked, can be used", validated_review_required: "Needs review", validated_suppressed: "Do not contact",
  catch_all_review: "Email uncertain, needs review", discovery_required: "No email found yet", validation_pending: "Email not checked yet",
};
function statusBadge(status: string) {
  const map: Record<string, string> = {
    draft: "secondary",
    freezing: "default",
    frozen: "default",
    enriching: "default",
    validating: "default",
    staged: "success",
    error: "destructive",
    validated_outreach_eligible: "success",
    validated_review_required: "warning",
    validated_suppressed: "destructive",
    catch_all_review: "warning",
    invalid: "destructive",
    discovery_required: "secondary",
    validation_pending: "secondary",
  };
  const variant = (map[status] ?? "secondary") as any;
  return <Badge variant={variant}>{SFP_STATUS[status] ?? plainLabel(status)}</Badge>;
}

function QueryFailure({ label, error }: { label: string; error: unknown }) {
  return (
    <div className="rounded border border-destructive/40 px-3 py-2 text-xs" role="alert">
      <p>{label} could not be loaded. {humanErrorMessage(error)}</p>
      <TechnicalDetails testId={`sfp-problem-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`} text={error instanceof Error ? error.message : null} />
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function SouthFloridaProspectingPanel() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [showProspects, setShowProspects] = useState(false);
  const [stagingResult, setStagingResult] = useState<{ created: number; skipped: number; rejected: number; reasons: Record<string, number> } | null>(null);
  const [serperBatchSize, setSerperBatchSize] = useState(10);
  const [lastPaidResult, setLastPaidResult] = useState<{ gapVectors: SfpPaidGapVector[] } | null>(null);
  const [selectedEligibilityIds, setSelectedEligibilityIds] = useState<string[]>([]);
  const [showFunnel, setShowFunnel] = useState(false);
  const [ask, setAsk] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null);
  const [maxCohort, setMaxCohort] = useState(25);
  const [freeBatchSize, setFreeBatchSize] = useState(100);
  // Generated once per logical freeze attempt and retained across
  // retry/reload via localStorage (VFC-06) — a plain useState initializer
  // resets on every page reload, which silently turned every post-reload
  // freeze click into a NEW idempotency key instead of a retry of the
  // pending one. Only an explicit "start new cohort" action rotates it.
  const SFP_IDEMPOTENCY_STORAGE_KEY = "sfp:freeze-idempotency-key";
  const [freezeIdempotencyKey, setFreezeIdempotencyKey] = useState<string>(() => {
    try {
      const stored = window.localStorage.getItem(SFP_IDEMPOTENCY_STORAGE_KEY);
      if (stored) return stored;
    } catch { /* localStorage unavailable — fall through to a fresh key */ }
    const fresh = crypto.randomUUID();
    try { window.localStorage.setItem(SFP_IDEMPOTENCY_STORAGE_KEY, fresh); } catch { /* best-effort */ }
    return fresh;
  });
  const SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY = "sfp:discovery-idempotency-key";
  const [discoveryIdempotencyKey, setDiscoveryIdempotencyKey] = useState<string>(() => {
    try {
      const stored = window.localStorage.getItem(SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY);
      if (stored) return stored;
    } catch { /* localStorage unavailable — fall through to a fresh key */ }
    const fresh = crypto.randomUUID();
    try { window.localStorage.setItem(SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY, fresh); } catch { /* best-effort */ }
    return fresh;
  });
  const [voidReason, setVoidReason] = useState("");
  const [confirmingVoid, setConfirmingVoid] = useState(false);
  const [candidateIdOverride, setCandidateIdOverride] = useState("");
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<number[]>([]);
  const [freeOnlySnapshotId, setFreeOnlySnapshotId] = useState<string | null>(null);
  const [freeOnlyFreezeResult, setFreeOnlyFreezeResult] = useState<{ businessIds: number[]; rejectedAtFreeze: Array<{ businessId: number; reason: string }> } | null>(null);
  const [freeOnlyRunResult, setFreeOnlyRunResult] = useState<{ processed: number; targetCount: number; nonTargetCount: number; reviewRequiredCount: number; costMicros: number } | null>(null);
  const [stagingBatchDraft, setStagingBatchDraft] = useState("25");
  const [publisherVerifiedArtifactSha, setPublisherVerifiedArtifactSha] = useState("");
  const [publisherVerifiedDeploymentIdentity, setPublisherVerifiedDeploymentIdentity] = useState("");
  const [runtimeVerificationReference, setRuntimeVerificationReference] = useState("");
  const [runtimePublisherEvidenceConfirmed, setRuntimePublisherEvidenceConfirmed] = useState(false);

  useEffect(() => {
    setSelectedEligibilityIds([]);
  }, [activeRunId]);

  // ── Queries ────────────────────────────────────────────────────────────────

  const programQuery = useQuery<SfpProgram>({
    queryKey: ["/api/lead-ops/sfp/program"],
    retry: false,
  });
  useEffect(() => {
    if (programQuery.data) setStagingBatchDraft(String(programQuery.data.campaignStagingBatchSize || 25));
  }, [programQuery.data?.id, programQuery.data?.campaignStagingBatchSize]);

  const runsQuery = useQuery<{ runs: SfpCohortRun[] }>({
    queryKey: ["/api/lead-ops/sfp/runs"],
    retry: false,
  });

  const funnelQuery = useQuery<SfpFunnel>({
    queryKey: ["/api/lead-ops/sfp/funnel"],
    enabled: showFunnel,
    retry: false,
  });

  // A group that failed to save has no businesses, so its lookup and check steps are not offered.
  const activeRunSaved = !!activeRunId && !["failed", "freezing"].includes((runsQuery.data?.runs ?? []).find((r) => r.id === activeRunId)?.cohortState ?? "");
  const evidenceQuery = useQuery<SfpEvidenceReport>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/free-evidence`],
    enabled: activeRunSaved,
    retry: false,
  });

  // Terminal decision-ledger reconciliation — kept structurally and visually
  // separate from downstream stage-progress metrics (validation/staging).
  const reconciliationQuery = useQuery<{
    byDisposition: Array<{ disposition: string; count: number }>;
    totalDecisions: number;
    totalScannedCanonical: number;
    reconciles: boolean;
  }>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/reconciliation`],
    enabled: activeRunSaved,
    retry: false,
  });

  const validationPreviewQuery = useQuery<SfpValidationPreview>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/validation-preview`],
    enabled: activeRunSaved,
    retry: false,
  });

  const prospectsQuery = useQuery<SfpProspects>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/prospects`],
    enabled: activeRunSaved && showProspects,
    retry: false,
  });

  const stagingPreviewQuery = useQuery<CampaignStagingPreview>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/campaign-staging-preview`],
    enabled: activeRunSaved,
    retry: false,
  });

  const packageVerificationQuery = useQuery<{ ok: boolean; issues: string[] }>({
    queryKey: ["/api/lead-ops/sfp/campaign-packages-v2/verify"],
    retry: false,
  });

  const stagingTelemetryQuery = useQuery<SfpCampaignStagingTelemetry>({
    queryKey: ["/api/lead-ops/sfp/campaign-staging/telemetry"],
    refetchInterval: 30_000,
    retry: false,
  });

  const runtimeReleaseSelectionQuery = useQuery<SfpRuntimeReleaseSelectionStatus>({
    queryKey: ["/api/lead-ops/sfp/runtime-release-selection"],
    enabled: user?.role === "admin",
    refetchInterval: 30_000,
    retry: false,
  });

  const selectRuntimeReleaseMutation = useMutation({
    mutationFn: async () => {
      const status = runtimeReleaseSelectionQuery.data;
      if (!status?.currentRelease) throw new Error("This worker has no verified runtime release identity to select.");
      return await (await apiRequest("POST", "/api/lead-ops/sfp/runtime-release-selection/select", {
        expectedPreviousSelectionVersion: status.selectedRelease?.selectionVersion ?? null,
        expectedPreviousArtifactSha: status.selectedRelease?.artifactSha ?? null,
        publisherVerifiedArtifactSha: publisherVerifiedArtifactSha.trim(),
        publisherVerifiedDeploymentIdentity: publisherVerifiedDeploymentIdentity.trim(),
        verificationReference: runtimeVerificationReference.trim(),
      })).json() as {
        selection: { action: "bootstrap" | "transfer"; eventId: string };
        status: SfpRuntimeReleaseSelectionStatus;
      };
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["/api/lead-ops/sfp/runtime-release-selection"], result.status);
      setRuntimePublisherEvidenceConfirmed(false);
      toast({
        title: result.selection.action === "bootstrap" ? "Published SFP runtime selected" : "SFP runtime release transferred",
        description: `Audited event ${result.selection.eventId}. Readiness: ${result.status.ready ? "ready" : result.status.reason ?? "held"}. No paid permission or outbound state changed.`,
      });
    },
    onError: (error: Error) => {
      runtimeReleaseSelectionQuery.refetch();
      toast({ title: "Runtime release selection failed", description: humanErrorMessage(error), variant: "destructive" });
    },
  });

  const stagingScheduleMutation = useMutation({
    mutationFn: async ({ recurringEnabled, batchSize }: { recurringEnabled: boolean; batchSize: number }) =>
      (await apiRequest("POST", "/api/lead-ops/sfp/program/campaign-staging-schedule", { recurringEnabled, batchSize })).json(),
    onSuccess: (result: any) => {
      queryClient.setQueryData(["/api/lead-ops/sfp/program"], result.program);
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/campaign-staging/telemetry"] });
      toast({
        title: result.program.recurringEnabled ? "SFP recurrence enabled" : "SFP recurrence disabled",
        description: "Only bounded campaign preparation and paused bridge work are scheduled. Outbound remains paused.",
      });
    },
    onError: (error: Error) => toast({ title: "Schedule update failed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const readyHeldConsumerMutation = useMutation({
    mutationFn: async () =>
      (await apiRequest("POST", "/api/lead-ops/sfp/ready-held-consumer/run", { limit: 25 })).json(),
    onSuccess: (result: any) => {
      stagingTelemetryQuery.refetch();
      toast({
        title: "Paused enrollment batch finished",
        description: result.enabled === false
          ? `No work was claimed. Queue held: ${result.stopReason ?? "runtime readiness unavailable"}. No activation or sends.`
          : `Attempted ${result.attempted}; paused bridge receipts ${result.completed}; held ${result.held}; retrying ${result.retrying}. No activation or sends.`,
      });
    },
    onError: (error: Error) => toast({ title: "Paused enrollment batch failed", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const retryReadyHeldConsumerItem = useMutation({
    mutationFn: async (id: string) =>
      (await apiRequest("POST", `/api/lead-ops/sfp/ready-held-consumer/items/${id}/retry`, {})).json(),
    onSuccess: () => {
      stagingTelemetryQuery.refetch();
      toast({ title: "Held item requeued", description: "It will be rechecked by the canonical paused bridge before any new local side effect." });
    },
    onError: (error: Error) => toast({ title: "Consumer item retry failed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const paidPreviewQuery = useQuery<PaidWaterfallPreview>({
    queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/paid-waterfall-preview`],
    enabled: activeRunSaved,
    retry: false,
  });
  const phaseAPreviewQuery = useQuery<SfpPhaseAPreview>({
    queryKey: [`/api/lead-ops/sfp/programs/${programQuery.data?.id}/classification-preview`],
    enabled: !!programQuery.data?.id,
    retry: false,
  });
  const continuationPath = `/api/lead-ops/sfp/programs/${programQuery.data?.id}/free-classification-continuation`;
  const continuationQuery = useQuery<{ continuation: {
    state: string; high_water_business_id: number; stop_business_id: number;
    scanned_count: string; processed_count: string; target_count: string;
    rejected_count: string; last_error: string | null; last_tick_at: string | null;
  } | null }>({
    queryKey: [continuationPath],
    enabled: !!programQuery.data?.id,
    refetchInterval: 30_000,
    retry: false,
  });
  const continuationControl = useMutation({
    mutationFn: async (action: "start" | "pause") =>
      (await apiRequest("POST", `${continuationPath}/${action}`, {})).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [continuationPath] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/funnel"] });
    },
    onError: (e: any) => toast({ title: "Free sorting not changed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  type SfpHighConfidenceCandidate = {
    businessId: number;
    canonicalName: string;
    countyFips: string | null;
    geographySource: string;
    proposedVerticalId: string;
    confidence: number;
    reasonCodes: string[];
    source: "structured_vertical_field" | "name_derived_signal";
    exclusionStatus: string | null;
  };

  const highConfidenceCandidatesQuery = useQuery<{ candidates: SfpHighConfidenceCandidate[] }>({
    queryKey: [
      `/api/lead-ops/sfp/programs/${programQuery.data?.id}/high-confidence-candidates`,
      candidateIdOverride.trim(),
    ],
    queryFn: async () => {
      const idFilter = candidateIdOverride.split(",").map((s) => s.trim()).filter(Boolean).join(",");
      const basePath = `/api/lead-ops/sfp/programs/${programQuery.data?.id}/high-confidence-candidates`;
      const query = idFilter ? `?businessIds=${encodeURIComponent(idFilter)}` : "";
      const res = await apiRequest("GET", basePath + query);
      return res.json();
    },
    enabled: false,
    retry: false,
  });

  // Selections must never survive a change to the underlying candidate set
  // (a fresh preview load or a new explicit ID override) — otherwise a
  // stale businessId, or one that a new preview reclassified as excluded,
  // could ride along into a freeze request unnoticed.
  useEffect(() => {
    setSelectedCandidateIds([]);
  }, [highConfidenceCandidatesQuery.data, candidateIdOverride]);

  const freezeFreeOnlySnapshot = useMutation({
    mutationFn: async () => {
      const currentProgram = programQuery.data;
      if (!currentProgram?.id) throw new Error("No active program");
      const res = await apiRequest("POST", "/api/lead-ops/sfp/classification/snapshot/freeze", {
        programId: currentProgram.id,
        businessIds: selectedCandidateIds,
        targetIds: currentProgram.verticalIds,
        policyVersion: currentProgram.policyVersion ?? 1,
        taxonomyVersion: currentProgram.taxonomyVersion,
        freeOnly: true,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      setFreeOnlySnapshotId(data?.snapshotId ?? null);
      setFreeOnlyFreezeResult({
        businessIds: Array.isArray(data?.businessIds) ? data.businessIds : [],
        rejectedAtFreeze: Array.isArray(data?.rejectedAtFreeze) ? data.rejectedAtFreeze : [],
      });
      setFreeOnlyRunResult(null);
      const frozenCount = Array.isArray(data?.businessIds) ? data.businessIds.length : 0;
      const rejectedCount = Array.isArray(data?.rejectedAtFreeze) ? data.rejectedAtFreeze.length : 0;
      toast({ title: "Free group saved", description: `${plural(frozenCount, "business", "businesses")} saved${rejectedCount ? `, ${rejectedCount} left out` : ""}. Paid lookups are off for this group.` });
    },
    onError: (e: any) => toast({ title: "Group not saved", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const runFreeOnlySnapshot = useMutation({
    mutationFn: async () => {
      if (!freeOnlySnapshotId) throw new Error("Save a free group first.");
      const res = await apiRequest("POST", `/api/lead-ops/sfp/classification/snapshot/${freeOnlySnapshotId}/run`, {});
      return res.json();
    },
    onSuccess: (data: any) => {
      setFreeOnlyRunResult(data);
      toast({ title: "Free check finished", description: `${plural(data.processed, "business", "businesses")} checked. Nothing was spent.` });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/funnel"] });
    },
    onError: (e: any) => toast({ title: "Free check not finished", description: humanErrorMessage(e), variant: "destructive" }),
  });

  // ── Mutations ──────────────────────────────────────────────────────────────

  const ensureProgram = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/lead-ops/sfp/program/ensure")).json(),
    onSuccess: () => {
      toast({ title: "South Florida program set up" });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/program"] });
    },
    onError: (e: any) => toast({ title: "Program not set up", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const setActivation = useMutation({
    mutationFn: async (input: { active: boolean; recurringEnabled: boolean }) => (await apiRequest("POST", "/api/lead-ops/sfp/program/activation", {
      active: input.active, recurringEnabled: input.recurringEnabled,
    })).json(),
    onSuccess: () => {
      toast({ title: "South Florida program updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/campaign-staging/telemetry"] });
    },
    onError: (e: any) => toast({ title: "Program not changed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const freezeCohort = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/lead-ops/sfp/runs/freeze", {
      idempotencyKey: freezeIdempotencyKey,
      maxCohortSize: maxCohort,
    })).json(),
    onSuccess: (data: any) => {
      toast({ title: "Group saved", description: `${plural(data?.run?.cohortSize ?? 0, "business", "businesses")} chosen.` });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/runs"] });
      if (data?.run?.id) setActiveRunId(data.run.id);
    },
    onError: (e: any) => {
      const msg = String(e?.message ?? "").includes("COHORT_CENSUS_INSUFFICIENT")
        ? "No businesses in our industries were found yet. Sort businesses by industry first, then save the group."
        : humanErrorMessage(e);
      toast({ title: "Group not saved", description: msg, variant: "destructive" });
    },
  });

  // Explicit "start new cohort" action — rotates the idempotency key so the
  // next freeze attempt is a genuinely new logical request rather than a
  // retry of the previous one. Must also persist the rotated key to
  // localStorage immediately (VFC-06) — updating only React state here
  // would leave the OLD key in storage, so a page reload right after
  // "start new cohort" (before any freeze click) would silently revert to
  // retrying the previous attempt instead of starting a new one.
  const startNewCohortAttempt = () => {
    const fresh = crypto.randomUUID();
    try { window.localStorage.setItem(SFP_IDEMPOTENCY_STORAGE_KEY, fresh); } catch { /* best-effort */ }
    setFreezeIdempotencyKey(fresh);
    try { window.localStorage.setItem(SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY, fresh); } catch { /* best-effort */ }
    setDiscoveryIdempotencyKey(fresh);
  };

  const voidRun = useMutation({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      return (await apiRequest("POST", `/api/lead-ops/sfp/runs/${activeRunId}/void`, { reason: voidReason })).json();
    },
    onSuccess: () => {
      toast({ title: "Group closed" });
      setConfirmingVoid(false);
      setVoidReason("");
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/runs"] });
    },
    onError: (e: any) => toast({ title: "Group not closed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const validateCohort = useMutation<SfpValidationResult>({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      const res = await apiRequest("POST", `/api/lead-ops/sfp/runs/${activeRunId}/validate`, {
        // A new operator click is a new bounded attempt. Provider operations
        // inside that attempt remain idempotent per candidate.
        idempotencyKey: `sfp-validate-${activeRunId}-${Date.now()}`,
        maxValidations: 25,
      });
      return res.json();
    },
    onSuccess: (data: SfpValidationResult) => {
      toast({
        title: "Email check finished",
        description: `${data.validCount} good, ${data.catchAllCount} uncertain, ${data.invalidCount} bad.`,
      });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/prospects`] });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/campaign-staging-preview`] });
    },
    onError: (e: any) => toast({ title: "Emails not checked", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const runFreeDiscovery = useMutation({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      const res = await apiRequest("POST", `/api/lead-ops/sfp/runs/${activeRunId}/free-discovery`, {
        idempotencyKey: `sfp-free-${activeRunId}-${Date.now()}`,
        maxBusinesses: freeBatchSize,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({
        title: "Free search finished",
        description: data.selected === 0
          ? "None of these businesses has a known website, so there was nothing to search."
          : `${data.selected} searched, ${data.enriched} improved, ${data.failed} failed, ${data.skipped} skipped.`,
      });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/free-evidence`] });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/validation-preview`] });
    },
    onError: (e: any) => toast({ title: "Free search not finished", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const armSerperPilot = useMutation({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      const res = await apiRequest("POST", `/api/lead-ops/sfp/runs/${activeRunId}/serper/arm-pilot`, {
        maxBusinesses: serperBatchSize,
        reason: "Bounded SFP domain-discovery pilot for frozen cohort",
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Web search allowed", description: "Nothing was looked up or spent." });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/paid-waterfall-preview`] });
    },
    onError: (e: any) => toast({ title: "Web search not allowed", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const runSerperDiscovery = useMutation({
    mutationFn: async () => {
      if(!activeRunId) throw new Error("Choose a group first.");
      const res=await apiRequest("POST",`/api/lead-ops/sfp/runs/${activeRunId}/paid-waterfall/serper`,{
        idempotencyKey:`sfp-serper-${discoveryIdempotencyKey}`,maxBusinesses:serperBatchSize,
      });
      return res.json();
    },
    onSuccess:(data:any)=>{
      toast({title:"Web search finished",description:`${data.succeeded} found, ${data.noResult} not found, ${data.failed} failed.`});
      const nextKey = crypto.randomUUID();
      try { window.localStorage.setItem(SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY, nextKey); } catch { /* best-effort */ }
      setDiscoveryIdempotencyKey(nextKey);
      queryClient.invalidateQueries({queryKey:[`/api/lead-ops/sfp/runs/${activeRunId}/free-evidence`]});
      queryClient.invalidateQueries({queryKey:[`/api/lead-ops/sfp/runs/${activeRunId}/paid-waterfall-preview`]});
    },
    onError:(e:any)=>toast({title:"Web search blocked",description:humanErrorMessage(e),variant:"destructive"}),
  });
  const runPaidWaterfall = useMutation({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      const res = await apiRequest("POST", `/api/lead-ops/sfp/runs/${activeRunId}/paid-waterfall/person-identity`, {
        idempotencyKey: `sfp-paid-${discoveryIdempotencyKey}`, maxBusinesses: 10,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      setLastPaidResult(data);
      toast({ title: "Paid lookup finished", description: `${data.succeeded} found, ${data.failed} failed, ${data.skipped} skipped.` });
      const nextKey = crypto.randomUUID();
      try { window.localStorage.setItem(SFP_DISCOVERY_IDEMPOTENCY_STORAGE_KEY, nextKey); } catch { /* best-effort */ }
      setDiscoveryIdempotencyKey(nextKey);
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/candidates`] });
    },
    onError: (e: any) => toast({ title: "Paid lookup blocked", description: humanErrorMessage(e), variant: "destructive" }),
  });
  const runPhaseAClassification = useMutation({
    mutationFn: async () => {
      const currentProgram = programQuery.data;
      if (!currentProgram?.id || !phaseAPreviewQuery.data?.snapshotHash) throw new Error("The counts have not loaded yet. Try again in a moment.");
      const response = await apiRequest("POST", "/api/lead-ops/sfp/classification/run", {
        programId: currentProgram.id,
        idempotencyKey: `sfp-classification-${discoveryIdempotencyKey}`,
        maxBusinesses: 25,
        targetIds: currentProgram.verticalIds,
        policyVersion: currentProgram.policyVersion ?? 1,
        allowGovernedSerperDomainDiscovery: false,
        previewSnapshotHash: phaseAPreviewQuery.data.snapshotHash,
      });
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Sorting finished", description: `${data.targetCount} in our industries, ${data.nonTargetCount} not, ${data.reviewRequiredCount} to review.` });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/programs/${programQuery.data?.id}/classification-preview`] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/funnel"] });
    },
    onError: (e: any) => toast({ title: "Sorting blocked", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const stageForCampaign = useMutation({
    mutationFn: async () => {
      if (!activeRunId) throw new Error("Choose a group first.");
      if (selectedEligibilityIds.length === 0) throw new Error("Choose at least one prospect.");
      const previewResponse = await apiRequest("POST", "/api/lead-ops/sfp/campaign-staging-v2/preview", {
        cohortRunId: activeRunId,
        eligibilityIds: selectedEligibilityIds,
      });
      const preview = await previewResponse.json();
      const packageCounts = preview.rows
        .filter((row: any) => row.disposition === "eligible")
        .reduce((counts: Record<string, number>, row: any) => {
          const key = row.packageKey ?? "unassigned";
          counts[key] = (counts[key] ?? 0) + 1;
          return counts;
        }, {});
      const distribution = Object.entries(packageCounts).map(([key, count]) => `${key}: ${count}`).join("\n") || "None";
      // Corrective-patch: previewStagingV2() already returns row-level
      // packageVersionId/packageContentHash/policyId/policyVersion/
      // policyDocumentHash/validationExpiresAt/validationAgeSeconds per
      // row — this was previously computed into the dialog but only
      // surfaced as an aggregate count. An operator confirming a batch must
      // be able to see EXACTLY which business/masked-address/source/
      // package/validation-freshness each row is pinning, not just how
      // many rows fall into each package bucket.
      const rowDetailLines = preview.rows.map((row: any) => {
        const label = row.disposition === "eligible"
          ? `${plainLabel(row.packageKey, "no package")}; email check good until ${row.validationExpiresAt ? formatBusinessDate(row.validationExpiresAt) : "a date that was not recorded"}${row.validationAgeSeconds != null ? `, checked ${plural(Math.round(row.validationAgeSeconds / 86400), "day")} ago` : ""}`
          : `cannot be prepared: ${plainLabel(row.blockedReason, "reason not recorded").toLowerCase()}`;
        return `  • ${row.businessName ?? `Business ${row.businessId}`}, ${row.maskedEmail ?? "no email on file"}: ${label}`;
      }).join("\n");
      // PM-12: surface the exact policy version/hash and package-content
      // hash this confirmation is pinning to, plus the READY_HELD boundary
      // label the server returned — an operator confirming this dialog is
      // confirming these specific pins, not just a row count.
      const confirmed = window.confirm(
        `Prepare ${plural(selectedEligibilityIds.length, "prospect")} for a campaign?\n\n` +
        `Message packages:\n${distribution}\n\n` +
        `Who:\n${rowDetailLines}\n\n` +
        `${preview.blockedCount > 0 ? `${plural(preview.blockedCount, "prospect")} cannot be prepared and will be left out.\n\n` : ""}` +
        `They are put on hold for review. No message will be sent.`
      );
      if (!confirmed) return { cancelled: true };
      const executeResponse = await apiRequest("POST", "/api/lead-ops/sfp/campaign-staging-v2/execute", {
        cohortRunId: activeRunId,
        eligibilityIds: selectedEligibilityIds,
        commandKey: preview.commandKey,
        snapshotHash: preview.snapshotHash,
        // The server requires this exact payloadHash back — it re-derives a
        // fresh preview and rejects (409) if it no longer matches, so the
        // confirmation above can never be replayed against changed content.
        confirmPayloadHash: preview.payloadHash,
      });
      return executeResponse.json();
    },
    onSuccess: (data: any) => {
      if (data?.cancelled) return;
      setStagingResult(data);
      toast({
        title: "Prospects prepared",
        description: `${data.readyHeld} on hold for review, ${data.rejected} left out. Nothing was sent.`,
      });
      setSelectedEligibilityIds([]);
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/prospects`] });
      queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/campaign-staging-preview`] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/campaign-packages-v2/verify"] });
    },
    onError: (e: any) => {
      const rawMessage = String(e?.message ?? "Unable to stage selected prospects");
      const jsonStart = rawMessage.indexOf("{");
      let detail = rawMessage;
      if (jsonStart >= 0) {
        try {
          const body = JSON.parse(rawMessage.slice(jsonStart));
          if (body?.message) detail = String(body.message);
        } catch { /* preserve the API error text */ }
      }
      toast({ title: "Prospects not prepared", description: toReadableText(detail, { fallback: "Please try again." }), variant: "destructive" });
    },
  });

  // PM-13 correction: operator UI controls for the governed retry/cancel
  // routes — these existed server-side (requireRole admin) but had no
  // Lead Ops UI surface.
  const retryStageItem = useMutation({
    mutationFn: async (itemId: string) => {
      const res = await apiRequest("POST", `/api/lead-ops/sfp/campaign-staging/items/${itemId}/retry`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Item will be tried again" });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/campaign-staging/telemetry"] });
    },
    onError: (e: any) => toast({ title: "Item not retried", description: humanErrorMessage(e), variant: "destructive" }),
  });
  const cancelStageRun = useMutation({
    mutationFn: async (runId: string) => {
      const res = await apiRequest("POST", `/api/lead-ops/sfp/campaign-staging/runs/${runId}/cancel`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Run cancelled" });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/campaign-staging/telemetry"] });
    },
    onError: (e: any) => toast({ title: "Run not cancelled", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const program = programQuery.data;
  // 404 is the server saying the program does not exist yet, so offer to set it up instead of showing a failure.
  const programMissing = programQuery.error instanceof ApiRequestError && programQuery.error.status === 404;
  const runs = runsQuery.data?.runs ?? [];
  const activeRun = runs.find((r) => r.id === activeRunId);
  const paidLookupOn = (paidPreviewQuery.data?.providers ?? []).some((p) => p.provider !== "serper" && p.executableForSfp && p.enabled && p.credentialPresent && p.circuitState === "closed");
  const funnel = funnelQuery.data?.funnel;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Header */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                South Florida program
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Finds and checks restaurants and other businesses in three counties. Nothing here sends a message.
              </CardDescription>
            </div>
            {!program && programQuery.isLoading ? (
              <span className="text-xs text-muted-foreground" role="status">Loading program status…</span>
            ) : !program && programQuery.isError && !programMissing ? (
              <span className="text-xs text-amber-700 dark:text-amber-300">Program status unavailable</span>
            ) : !program ? (
              <Button size="sm" onClick={() => ensureProgram.mutate()} disabled={ensureProgram.isPending}>
                {ensureProgram.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                Set up program
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={program.isActive ? "default" : "secondary"} className="text-xs">
                  {program.isActive ? "Active" : "Inactive"}
                </Badge>
                <Button size="sm" variant={program.isActive ? "outline" : "default"}
                  onClick={() => setActivation.mutate({ active: !program.isActive, recurringEnabled: false })} disabled={setActivation.isPending}>
                  {program.isActive ? "Pause program" : "Activate program"}
                </Button>
                {program.isActive && (
                  <Button size="sm" variant={program.recurringEnabled ? "outline" : "default"}
                    onClick={() => program.recurringEnabled ? setActivation.mutate({ active: true, recurringEnabled: false }) : setAsk({ title: "Run the program automatically?", description: "It prepares prospects in small groups in the background and puts them on hold for review. Nothing is sent and outreach stays paused.", label: "Run automatically", run: () => setActivation.mutate({ active: true, recurringEnabled: true }) })}
                    disabled={setActivation.isPending}>
                    {program.recurringEnabled ? "Stop automatic runs" : "Run automatically"}
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardHeader>

        {programQuery.isError && !programMissing && (
          <CardContent className="pt-0">
            <QueryFailure label="The South Florida program" error={programQuery.error} />
          </CardContent>
        )}

        {program && (
          <CardContent className="pt-0">
            <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
              <span className="font-medium">Industries:</span>
              {program.verticalIds.map((v) => <Badge key={v} variant="secondary" className="text-xs">{plainLabel(v)}</Badge>)}
            </div>
            <div className="flex flex-wrap gap-1 text-xs text-muted-foreground mt-1">
              <span className="font-medium">Counties:</span>
              {program.countyFips.map((f) => (
                <Badge key={f} variant="outline" className="text-xs">
                  {countyName(f)}
                </Badge>
              ))}
            </div>
            <div className="text-xs mt-2">
              Automatic runs: <span className={program.recurringEnabled ? "text-green-700 font-medium" : "text-muted-foreground"}>{program.recurringEnabled ? "on" : "off"}</span>
              {program.recurringEnabled && `. Prepares up to ${program.campaignStagingBatchSize || 25} prospects at a time.`}
            </div>
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="h-3 w-3" />
              Provider status below is live. A paid lookup always needs its own approval.
            </p>
          </CardContent>
        )}
      </Card>

      {runsQuery.isError && <QueryFailure label="The list of groups" error={runsQuery.error} />}

      {/* Step 1-2: Funnel preview */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">1–2</span>
              Who fits
            </CardTitle>
            <Button
              size="sm" variant="outline"
              onClick={() => { setShowFunnel(!showFunnel); queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/sfp/funnel"] }); }}
              disabled={!program}
            >
              {funnelQuery.isFetching ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Eye className="h-3 w-3 mr-1" />}
              {showFunnel ? "Hide counts" : "Show counts"}
            </Button>
          </div>
        </CardHeader>
        {showFunnel && funnel && (
          <CardContent className="pt-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                ["Businesses checked", funnel.totalScanned, ""],
                ["In South Florida", funnel.southFlorida, "text-blue-600"],
                ["Outside the area", funnel.outsideGeography, "text-orange-500"],
                ["Location not known", funnel.geographyUnresolved, ""],
                ["In our industries", funnel.inTargetVertical, "text-green-600"],
                ["Industry not known", funnel.noVerticalEvidence, ""],
                ["Not our industry", funnel.explicitNonTarget, "text-gray-500"],
                ["Needs review", funnel.reviewRequired, ""],
                ["Industry unclear", funnel.verticalConflict, "text-orange-500"],
                ["Details out of date", funnel.staleEvidence, ""],
                ["License record only", funnel.dbprExcluded, ""],
                ["Already a customer", funnel.existingCustomer, ""],
                ["Do not contact", funnel.suppressed, ""],
                ["Only bad emails", funnel.bouncedInvalidOnly, ""],
                ["No longer in business", funnel.inactiveEntity, ""],
                ["Test records", funnel.testDemoInternal, "text-gray-500"],
                ["Can be used", funnel.eligibleAfterExclusions, "text-green-700 font-bold"],
              ].map(([label, count, cls]) => (
                <div key={String(label)} className="bg-muted/50 rounded p-2">
                  <div className={`text-base font-bold tabular-nums ${cls}`}>{countText(count as number)}</div>
                  <div className="text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
          </CardContent>
        )}
        {showFunnel && funnelQuery.isError && (
          <CardContent className="pt-0">
            <QueryFailure label="These counts" error={funnelQuery.error} />
          </CardContent>
        )}
      </Card>

      {program && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Sort businesses by industry</CardTitle>
            <CardDescription className="text-xs">Works out which businesses are in our industries, from what we already know. It is free.</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>{phaseAPreviewQuery.data?.candidateCount ?? "—"} ready to sort now</span>
              <span>{phaseAPreviewQuery.data?.currentPolicyEvidenceCounts.target ?? "—"} in our industries</span>
              <span>{phaseAPreviewQuery.data?.currentPolicyEvidenceCounts.nonTarget ?? "—"} not in our industries</span>
              <span>{phaseAPreviewQuery.data?.currentPolicyEvidenceCounts.reviewRequired ?? "—"} still to sort</span>
              <Button size="sm" onClick={() => runPhaseAClassification.mutate()}
                disabled={!phaseAPreviewQuery.data?.snapshotHash || runPhaseAClassification.isPending}>
                {runPhaseAClassification.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                Sort up to 25
              </Button>
            </div>
            {phaseAPreviewQuery.isError && <QueryFailure label="These counts" error={phaseAPreviewQuery.error} />}
            <div className="border rounded p-3 space-y-2 text-xs">
              <div className="font-semibold">
                Sort the rest automatically: {continuationQuery.isError ? "status not available" : continuationQuery.isLoading ? "loading" : plainLabel(continuationQuery.data?.continuation?.state, "not started").toLowerCase()}
              </div>
              {continuationQuery.isError && <QueryFailure label="Automatic sorting" error={continuationQuery.error} />}
              <div className="text-muted-foreground">
                {continuationQuery.isError || continuationQuery.isLoading ? "Progress could not be loaded. " : <>
                  {continuationQuery.data?.continuation ? `${countText(Number(continuationQuery.data.continuation.processed_count))} sorted, ${countText(Number(continuationQuery.data.continuation.target_count))} in our industries. ` : ""}
                </>}
                It is free, sorts up to 25 at a time, and sends nothing.
              </div>
              {continuationQuery.data?.continuation?.state === "running" &&
                <div className="text-amber-700 dark:text-amber-300">
                  Last run: {continuationQuery.data.continuation.last_tick_at
                    ? formatBusinessDateTime(continuationQuery.data.continuation.last_tick_at)
                    : "none yet. If this does not change in an hour, tell an administrator."}
                </div>}
              {continuationQuery.data?.continuation?.last_error &&
                <><div className="text-destructive">The last run had a problem.</div><TechnicalDetails testId="sfp-sorting-error" text={continuationQuery.data.continuation.last_error} /></>}
              {continuationQuery.data?.continuation?.state === "running" ?
                <Button size="sm" variant="outline" onClick={() => continuationControl.mutate("pause")}
                  disabled={continuationControl.isPending || continuationQuery.isError}>Pause sorting</Button> :
                <Button size="sm" variant="outline" onClick={() => continuationControl.mutate("start")}
                  disabled={!program.isActive || program.taxonomyVersion !== 2 || continuationControl.isPending || continuationQuery.isError}>
                  {continuationQuery.data?.continuation?.state === "paused" ? "Resume" : "Start"} automatic sorting
                </Button>}
            </div>
          </CardContent>
        </Card>
      )}

      {program && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Best matches, free check</CardTitle>
            <CardDescription className="text-xs">
              Pick up to 25 businesses that clearly match, then check them for free. Paid lookups cannot run on this group.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => highConfidenceCandidatesQuery.refetch()} disabled={highConfidenceCandidatesQuery.isFetching}>
                {highConfidenceCandidatesQuery.isFetching ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <RefreshCw className="h-3 w-3 mr-1" />}
                Find matches
              </Button>
              <input
                type="text"
                placeholder="Business numbers, separated by commas"
                value={candidateIdOverride}
                onChange={(e) => setCandidateIdOverride(e.target.value)}
                className="h-11 w-full min-w-0 flex-1 rounded border bg-background px-2 text-base md:h-8 md:text-xs"
                aria-label="Only these business numbers"
              />
            </div>
            {highConfidenceCandidatesQuery.data && (
              <div className="max-h-64 overflow-auto rounded border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 sticky top-0">
                    <tr>
                      <th className="p-1 text-left w-8"></th>
                      <th className="p-1 text-left">Number</th>
                      <th className="p-1 text-left">Business</th>
                      <th className="p-1 text-left">Industry</th>
                      <th className="p-1 text-left">How we know</th>
                      <th className="p-1 text-left">County</th>
                      <th className="p-1 text-left">How sure</th>
                      <th className="p-1 text-left">Left out because</th>
                    </tr>
                  </thead>
                  <tbody>
                    {highConfidenceCandidatesQuery.data.candidates.map((c) => {
                      const excluded = c.exclusionStatus != null;
                      return (
                        <tr key={c.businessId} className={`border-t ${excluded ? "opacity-50" : ""}`}>
                          <td className="p-1">
                            <input
                              type="checkbox"
                              checked={selectedCandidateIds.includes(c.businessId)}
                              disabled={excluded}
                              onChange={(e) => setSelectedCandidateIds((prev) =>
                                e.target.checked ? [...prev, c.businessId] : prev.filter((id) => id !== c.businessId))}
                              aria-label={`Select ${c.canonicalName}`}
                            />
                          </td>
                          <td className="p-1 font-mono">{c.businessId}</td>
                          <td className="p-1">
                            <DashboardLink className="text-blue-700 hover:underline" href={`/dashboard/lead-ops/business/${c.businessId}`}>
                              {c.canonicalName}
                            </DashboardLink>
                          </td>
                          <td className="p-1">{plainLabel(c.proposedVerticalId)}</td>
                          <td className="p-1">{c.source === "structured_vertical_field" ? "Industry on record" : "Business name"}</td>
                          <td className="p-1">{countyName(c.countyFips)}</td>
                          <td className="p-1">{Math.round(Number(c.confidence) * 100)}%</td>
                          <td className="p-1">
                            {excluded ? <Badge variant="destructive" className="text-xs">{plainLabel(c.exclusionStatus)}</Badge> : <span className="text-muted-foreground">Not left out</span>}
                          </td>
                        </tr>
                      );
                    })}
                    {highConfidenceCandidatesQuery.data.candidates.length === 0 && (
                      <tr><td colSpan={8} className="p-2 text-center text-muted-foreground">No matches found</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {highConfidenceCandidatesQuery.isError && (
              <QueryFailure label="The matches" error={highConfidenceCandidatesQuery.error} />
            )}
            {highConfidenceCandidatesQuery.isFetching && !highConfidenceCandidatesQuery.data && (
              <div className="text-xs text-muted-foreground" role="status">Finding matches…</div>
            )}
            <div className="flex items-center gap-3 text-xs">
              <span>{selectedCandidateIds.length} selected (max 25)</span>
              <Button
                size="sm"
                onClick={() => freezeFreeOnlySnapshot.mutate()}
                disabled={
                  freezeFreeOnlySnapshot.isPending ||
                  selectedCandidateIds.length === 0 ||
                  selectedCandidateIds.length > 25
                }
              >
                {freezeFreeOnlySnapshot.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Lock className="h-3 w-3 mr-1" />}
                Save as a free group
              </Button>
              {freeOnlySnapshotId && (
                <Button size="sm" variant="outline" onClick={() => runFreeOnlySnapshot.mutate()} disabled={runFreeOnlySnapshot.isPending}>
                  {runFreeOnlySnapshot.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                  Check this group for free
                </Button>
              )}
            </div>
            {freeOnlyFreezeResult && (
              <div className="text-xs text-muted-foreground">
                Saved: {plural(freeOnlyFreezeResult.businessIds.length, "business", "businesses")}
                {freeOnlyFreezeResult.rejectedAtFreeze.length > 0 && (
                  <div className="mt-1 text-amber-700 dark:text-amber-300">
                    Left out: {freeOnlyFreezeResult.rejectedAtFreeze.map((r) => `business ${r.businessId} (${plainLabel(r.reason).toLowerCase()})`).join(", ")}
                  </div>
                )}
              </div>
            )}
            {freeOnlyRunResult && (
              <div className="text-xs text-muted-foreground">
                {freeOnlyRunResult.processed} checked: {freeOnlyRunResult.targetCount} in our industries, {freeOnlyRunResult.nonTargetCount} not, {freeOnlyRunResult.reviewRequiredCount} to review.
                Cost ${(freeOnlyRunResult.costMicros / 1_000_000).toFixed(2)}.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 3-4: Configure and freeze cohort */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">3–4</span>
            Make a group
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          <div className="flex items-center gap-2">
            <label htmlFor="sfp-group-size" className="text-xs whitespace-nowrap">Businesses in the group</label>
            <input
              id="sfp-group-size"
              type="number" min={1} max={100} value={maxCohort}
              onChange={(e) => setMaxCohort(Math.max(1, Math.min(100, Number(e.target.value))))}
              className="border rounded px-2 py-1 text-xs w-20"
            />
            <span className="text-xs text-muted-foreground">(100 at most)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => freezeCohort.mutate()}
              disabled={!program?.isActive || freezeCohort.isPending}
            >
              {freezeCohort.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Target className="h-3 w-3 mr-1" />}
              Save a group of the best {maxCohort}
            </Button>
            <Button size="sm" variant="ghost" onClick={startNewCohortAttempt} title="Start over with a new group">
              <RefreshCw className="h-3 w-3 mr-1" /> Start a new group
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Pressing Save again returns the same group. To make a different one, choose "Start a new group" first. The best scoring businesses are picked.
          </p>
        </CardContent>
      </Card>

      {/* Existing runs */}
      {runs.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Saved groups</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-1">
              {runs.slice(0, 10).map((run) => (
                <button
                  type="button"
                  key={run.id}
                  data-testid={`sfp-run-${run.id}`}
                  aria-label={`Open the group of ${run.cohortSize} businesses${run.frozenAt ? ` saved ${formatBusinessDate(run.frozenAt)}` : ""}`}
                  className={`flex w-full items-center justify-between p-2 min-h-11 rounded cursor-pointer text-xs border text-left ${run.id === activeRunId ? "border-primary bg-muted" : "bg-muted/30 border-transparent hover:border-muted"}`}
                  onClick={() => setActiveRunId(run.id)}
                >
                  <div className="flex items-center gap-2">
                    {statusBadge((run as any).cohortState ?? run.status)}
                    <span>{run.cohortSize} businesses</span>
                    {run.frozenAt && <span className="text-muted-foreground">{formatBusinessDate(run.frozenAt)}</span>}
                    {(run as any).voidedAt && <Badge variant="destructive">Closed</Badge>}
                    {(run as any).supersededAt && <Badge variant="secondary">Replaced</Badge>}
                  </div>
                  {run.id === activeRunId && <Badge variant="outline">Open now</Badge>}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {activeRun && !activeRunSaved && (
        <p className="rounded border p-3 text-sm" role="status">This group was not saved, so it has no businesses. Open another group or make a new one.</p>
      )}
      {/* Active run: request/config fingerprint + terminal reconciliation.
          Deliberately a separate card from any stage-progress metrics
          (validation/staging counts below) so the two are never conflated. */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">What was decided for each business</CardTitle>
            <CardDescription className="text-xs">
              Recorded when the group was saved. The steps below do not change it.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 space-y-2 text-xs">
            <TechnicalDetails testId="sfp-run-technical" label="Technical details" text={[`Group ${activeRun.id}`, `Members ${activeRun.cohortHash ?? "not recorded"}`, `Request ${activeRun.requestHash ?? "not recorded"}`, `Settings ${activeRun.configHash ?? "not recorded"}`].join("\n")} />
            {reconciliationQuery.isError && <QueryFailure label="The decisions for this group" error={reconciliationQuery.error} />}
            {reconciliationQuery.data && (
              <div className="border-t pt-2 mt-2">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-medium">Every business accounted for</span>
                  {reconciliationQuery.data.reconciles ? (
                    <Badge variant="outline" className="text-green-700 border-green-300">Yes</Badge>
                  ) : (
                    <Badge variant="destructive">No, tell an administrator</Badge>
                  )}
                </div>
                <p className="text-muted-foreground mb-1">
                  {reconciliationQuery.data.totalDecisions} decisions for {plural(reconciliationQuery.data.totalScannedCanonical, "business", "businesses")} checked
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                  {reconciliationQuery.data.byDisposition.map((d) => (
                    <span key={d.disposition} className="flex justify-between">
                      <span className="text-muted-foreground">{plainLabel(d.disposition)}</span>
                      <span className="tabular-nums">{d.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Active run: lifecycle controls (void/supersede) */}
      {activeRun && (activeRun as any).cohortState === "frozen" && !(activeRun as any).voidedAt && !(activeRun as any).supersededAt && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Close this group</CardTitle>
            <CardDescription className="text-xs">
              A closed group cannot be used again. Its history is kept.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {!confirmingVoid ? (
              <Button size="sm" variant="destructive" onClick={() => setConfirmingVoid(true)}>
                Close this group
              </Button>
            ) : (
              <div className="space-y-2 border rounded p-2">
                <label htmlFor="sfp-close-reason" className="block text-xs font-medium">Why are you closing it? This cannot be undone.</label>
                <input
                  id="sfp-close-reason"
                  type="text" value={voidReason} onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Reason"
                  className="border rounded px-2 py-1 text-xs w-full"
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" disabled={!voidReason.trim() || voidRun.isPending} onClick={() => voidRun.mutate()}>
                    {voidRun.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                    Close group
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setConfirmingVoid(false); setVoidReason(""); }}>Cancel</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Steps 5-6: Free discovery */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">5–6</span>
              Emails found for free
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {evidenceQuery.isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : evidenceQuery.data ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-muted/50 rounded p-2">
                    <div className="text-base font-bold">{evidenceQuery.data.cohortSize}</div>
                    <div className="text-muted-foreground">In the group</div>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <div className="text-base font-bold text-green-700 dark:text-green-400">{evidenceQuery.data.businessesWithCandidates}</div>
                    <div className="text-muted-foreground">Email found</div>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <div className="text-base font-bold text-amber-700 dark:text-amber-300">{evidenceQuery.data.businessesWithoutCandidates}</div>
                    <div className="text-muted-foreground">No email yet</div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {plural(evidenceQuery.data.totalCandidates, "possible email")} found.
                  Search the websites of these businesses for more, free.
                </p>
                <div className="rounded border">
                  <div className="border-b bg-muted/40 px-2 py-1.5 text-xs font-medium">
                    Possible emails, partly hidden
                  </div>
                  {evidenceQuery.data.perBusiness.length > 0 ? (
                    <div className="max-h-48 overflow-y-auto divide-y">
                      {evidenceQuery.data.perBusiness.map((candidate) => (
                        <div key={candidate.businessId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2 py-1.5 text-xs">
                          <DashboardLink className="underline" href={`/dashboard/lead-ops/business/${candidate.businessId}`}>Business {candidate.businessId}</DashboardLink>
                          <span>{candidate.bestCandidateMasked ?? "No email found"}</span>
                          <span className="text-muted-foreground">
                            {candidate.bestCandidateConfidence == null
                              ? "Not rated"
                              : `${Math.round(Number(candidate.bestCandidateConfidence) * 100)}% sure`}
                            {", "}{plainLabel(candidate.disposition).toLowerCase()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="px-2 py-2 text-xs text-muted-foreground">No emails found yet.</p>
                  )}
                  <p className="border-t px-2 py-1.5 text-xs text-muted-foreground">
                                        These emails have not been checked, so they cannot be used yet.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label htmlFor="sfp-free-batch" className="text-xs">Businesses to search</label>
                  <input id="sfp-free-batch" type="number" min={1} max={500} value={freeBatchSize}
                    onChange={(e) => setFreeBatchSize(Math.max(1, Math.min(500, Number(e.target.value))))}
                    className="border rounded px-2 py-1 text-xs w-20" />
                  <Button size="sm" onClick={() => runFreeDiscovery.mutate()}
                    disabled={!program?.isActive || runFreeDiscovery.isPending}>
                    {runFreeDiscovery.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                    Search websites for free
                  </Button>
                </div>
              </div>
            ) : evidenceQuery.isError ? (
              <QueryFailure label="The emails found" error={evidenceQuery.error} />
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Steps 7-8: governed paid escalation */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">7–8</span>
              Paid lookups
              <Badge variant="secondary" className="text-xs">Needs approval</Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              These cost money. Order: web search (Serper), business details (Outscraper), then decision makers (Apollo).
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {paidPreviewQuery.isError && <QueryFailure label="Paid lookup status" error={paidPreviewQuery.error} />}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(paidPreviewQuery.data?.providers ?? []).map((p) => (
                <div key={p.provider} className={`border rounded p-2 ${p.executableForSfp ? "" : "opacity-60"}`}>
                  <div className="font-medium">{PROVIDER_NAME[p.provider] ?? plainLabel(p.provider)}</div>
                  <div className="text-muted-foreground">{PROVIDER_ROLE[p.provider] ?? ""}</div>
                  <Badge variant={p.enabled && p.credentialPresent && p.circuitState === "closed" ? "default" : "outline"} className="text-xs mt-1">
                    {!p.credentialPresent ? "Not set up" : !p.enabled ? "Off" : p.circuitState === "closed" ? "On" : "Stopped after errors"}
                  </Badge>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs font-medium">
                {countText(paidPreviewQuery.data?.businessesNeedingPaidDiscovery)} without an email. {countText(paidPreviewQuery.data?.serperEligibleNow)} can be searched now.
              </span>
              <label className="text-xs" htmlFor="sfp-serper-batch-size">Businesses to search</label>
              <input id="sfp-serper-batch-size" type="number" min={1} max={10} value={serperBatchSize}
                onChange={(e) => setSerperBatchSize(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                className="border rounded px-2 py-1 text-xs w-16" />
              <Button size="sm" variant="outline" onClick={() => setAsk({ title: "Allow paid web search for this group?", description: "This turns on Serper web search. It does not change its configured limit, and nothing is looked up or spent yet.", label: "Allow web search", run: () => armSerperPilot.mutate() })}
                disabled={armSerperPilot.isPending || paidPreviewQuery.isError || !activeRunId || !paidPreviewQuery.data?.serperEligibleNow}>
                Allow web search for this group
              </Button>
              <Button size="sm" onClick={() => setAsk({ title: "Run a paid web search?", description: `This searches the web for up to ${plural(serperBatchSize, "business", "businesses")} and uses the paid Serper account. The spending limits still apply.`, label: "Run paid search", run: () => runSerperDiscovery.mutate() })}
                disabled={runSerperDiscovery.isPending || paidPreviewQuery.isError || !paidPreviewQuery.data?.serperEligibleNow || !(paidPreviewQuery.data?.providers.find(p=>p.provider==='serper')?.enabled)}>
                {runSerperDiscovery.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1"/> : <Play className="h-3 w-3 mr-1"/>}
                Run paid web search
              </Button>
              {paidPreviewQuery.data?.serperEligibleNow === 0 && (paidPreviewQuery.data?.businessesNeedingPaidDiscovery ?? 0) > 0 && (
                <span className="text-muted-foreground">Nothing can be searched right now. Businesses with no result can be tried again after a waiting time.</span>
              )}
              <Button size="sm" variant="outline" onClick={() => setAsk({ title: "Run a paid lookup?", description: "This looks up business details and decision makers for up to 10 businesses with Outscraper and Apollo, which cost money. The spending limits still apply.", label: "Run paid lookup", run: () => runPaidWaterfall.mutate() })}
                disabled={runPaidWaterfall.isPending || paidPreviewQuery.isError || !paidLookupOn}>
                {runPaidWaterfall.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                Look up details and people (10 at most)
              </Button>
            </div>
            {lastPaidResult !== null && lastPaidResult.gapVectors.length > 0 && (
              <div className="mt-2 text-xs">
                <div className="font-medium">What was missing before and after</div>
                {lastPaidResult.gapVectors.map((vector: any) => (
                  <div key={vector.businessId}>Business {vector.businessId}: missing {vector.before.filter((g: any) => g.open).map((g: any) => plainLabel(g.dimension).toLowerCase()).join(", ") || "nothing"} before, {vector.after.filter((g: any) => g.open).map((g: any) => plainLabel(g.dimension).toLowerCase()).join(", ") || "nothing"} after</div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-2">
              {paidPreviewQuery.isError ? "Paid lookups are blocked because their status could not be loaded." : !paidPreviewQuery.data ? "Loading paid lookup status…" : !paidLookupOn ? "Paid lookups are blocked: no paid service is set up and turned on." : "Paid lookups are on. Each run asks you first."}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Businesses that were already looked up are skipped next time.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Steps 9-11: ZeroBounce validation */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">9–11</span>
              Check emails (paid)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {validationPreviewQuery.data && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-muted/50 rounded p-2">
                  <div className="text-base font-bold">{validationPreviewQuery.data.addressesForValidation}</div>
                  <div className="text-muted-foreground">Emails to check</div>
                </div>
                <div className="bg-muted/50 rounded p-2">
                  <div className="text-base font-bold">{validationPreviewQuery.data.maxValidations}</div>
                  <div className="text-muted-foreground">Most per run</div>
                </div>
              </div>
            )}
            {validationPreviewQuery.isError && <QueryFailure label="The email check" error={validationPreviewQuery.error} />}
            <div className="flex gap-2">
              <Button
                size="sm" variant="outline"
                onClick={() => queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/validation-preview`] })}
              >
                <RefreshCw className="h-3 w-3 mr-1" /> Refresh counts
              </Button>
              <Button
                size="sm"
                onClick={() => setAsk({ title: "Check emails now?", description: "This checks up to 25 email addresses with ZeroBounce, which costs money. The spending limits still apply. Nobody is contacted.", label: "Check emails", run: () => validateCohort.mutate() })}
                disabled={validateCohort.isPending || validationPreviewQuery.isError || !validationPreviewQuery.data?.addressesForValidation}
              >
                {validateCohort.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                Check up to 25 emails
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {validationPreviewQuery.data?.addressesForValidation === 0 ? "There are no emails to check in this group yet." : "Each email is checked once. ZeroBounce sees the address only; nobody is contacted."}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Steps 12-13: Validated prospects */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm flex items-center gap-2">
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">12–13</span>
                Prospects with a checked email
              </CardTitle>
              <Button size="sm" variant="outline" onClick={() => setShowProspects(!showProspects)}>
                <Users className="h-3 w-3 mr-1" />
                {showProspects ? "Hide list" : "Show list"}
              </Button>
            </div>
          </CardHeader>
          {showProspects && (
            <CardContent className="pt-0 space-y-2">
              {prospectsQuery.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : prospectsQuery.data ? (
                <>
                  <div className="flex flex-wrap gap-1 text-xs">
                    {Object.entries(prospectsQuery.data.byCohort).map(([status, cnt]) => (
                      <Badge key={status} variant="outline">{SFP_STATUS[status] ?? plainLabel(status)}: {cnt}</Badge>
                    ))}
                  </div>
                  <div className="space-y-1 max-h-64 overflow-y-auto">
                    {prospectsQuery.data.prospects.map((p) => (
                      <div key={p.businessId} className="flex flex-col gap-1 p-2 bg-muted/30 rounded text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            aria-label={`Choose ${p.businessName ?? `business ${p.businessId}`} for a campaign`}
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
                            checked={Boolean(p.eligibilityId && selectedEligibilityIds.includes(p.eligibilityId))}
                            disabled={!p.eligibilityId || p.validationStatus !== "validated_outreach_eligible" || Boolean(p.campaignStagedAt) || (selectedEligibilityIds.length >= 25 && !selectedEligibilityIds.includes(p.eligibilityId ?? ""))}
                            onChange={(event) => {
                              if (!p.eligibilityId) return;
                              setSelectedEligibilityIds((current) => event.target.checked
                                ? [...new Set([...current, p.eligibilityId!])]
                                : current.filter((id) => id !== p.eligibilityId));
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <DashboardLink
                              className="font-medium truncate text-blue-700 hover:underline"
                              href={`/dashboard/lead-ops/business/${p.businessId}`}
                            >
                              {p.businessName ?? `Business ${p.businessId}`}
                            </DashboardLink>
                            {p.normalizedVertical && <span className="text-muted-foreground ml-1">{plainLabel(p.normalizedVertical)}</span>}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {p.maskedEmail && <span className="text-muted-foreground">{p.maskedEmail}</span>}
                            {statusBadge(p.validationStatus)}
                            {p.campaignStagedAt && <Badge variant="default" className="text-xs">Prepared</Badge>}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                          {p.sourceKind && <Badge variant="outline" className="text-xs">Found by: {p.sourceKind === "paid" ? "paid lookup" : plainLabel(p.sourceKind).toLowerCase()}</Badge>}
                          {p.consentTier && <Badge variant="outline" className="text-xs">{consentTierLabel(p.consentTier)}</Badge>}
                          {p.validationAgeDays != null && (
                            <Badge variant="outline" className="text-xs">Checked {plural(Math.round(p.validationAgeDays), "day")} ago</Badge>
                          )}
                          {p.sourceKind === "paid" && !p.campaignStagedAt && (
                            <Badge variant="secondary" className="text-xs">Cannot be prepared: found by a paid lookup</Badge>
                          )}
                          {p.reasonCodes?.length > 0 && (
                            <span className="min-w-0 break-words">
                              {p.reasonCodes.map((code) => plainLabel(code)).join(", ")}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {plural(prospectsQuery.data.total, "prospect")}. Only those with a checked email that can be used can be prepared for a campaign.
                  </p>
                </>
              ) : prospectsQuery.isError ? (
                <QueryFailure label="The prospect list" error={prospectsQuery.error} />
              ) : <p className="text-xs text-muted-foreground">The list has not loaded yet.</p>}
            </CardContent>
          )}
        </Card>
      )}

      {/* Steps 14-15: Campaign staging */}
      {activeRun && activeRunSaved && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">14–15</span>
              Prepare for a campaign
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {stagingPreviewQuery.isError && <QueryFailure label="These counts" error={stagingPreviewQuery.error} />}
            {stagingPreviewQuery.data && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded bg-muted/50 p-2">
                  <div className="text-base font-bold text-green-700 dark:text-green-400">{stagingPreviewQuery.data.eligibleCount}</div>
                  <div className="text-muted-foreground">Can be prepared</div>
                </div>
                <div className="bg-muted/50 rounded p-2">
                  <div className="text-base font-bold">{stagingPreviewQuery.data.alreadyStagedCount}</div>
                  <div className="text-muted-foreground">Already prepared</div>
                </div>
                <div className="rounded bg-muted/50 p-2">
                  <div className="text-base font-bold">{stagingPreviewQuery.data.willStageCount}</div>
                  <div className="text-muted-foreground">Will be prepared</div>
                </div>
                <div className="bg-muted/50 rounded p-2">
                  <div className="text-base font-bold">{stagingPreviewQuery.data.ineligibleCount}</div>
                  <div className="text-muted-foreground">Cannot be used</div>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <Button
                size="sm" variant="outline"
                onClick={() => queryClient.invalidateQueries({ queryKey: [`/api/lead-ops/sfp/runs/${activeRunId}/campaign-staging-preview`] })}
              >
                <RefreshCw className="h-3 w-3 mr-1" /> Refresh counts
              </Button>
              <Button
                size="sm"
                onClick={() => stageForCampaign.mutate()}
                disabled={stageForCampaign.isPending || selectedEligibilityIds.length === 0 || selectedEligibilityIds.length > 25}
              >
                {stageForCampaign.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <ShieldCheck className="h-3 w-3 mr-1" />}
                Prepare chosen prospects ({selectedEligibilityIds.length})
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {selectedEligibilityIds.length === 0
                ? "Choose prospects in the list above first."
                : selectedEligibilityIds.length > 25
                  ? "You can prepare 25 at a time."
                : `${selectedEligibilityIds.length} chosen, 25 at most.`}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded border p-2 text-xs">
                <div className="font-medium">Message packages</div>
                {packageVerificationQuery.isLoading ? (
                  <span className="text-muted-foreground">Checking the message packages…</span>
                ) : packageVerificationQuery.data?.ok ? (
                  <span className="text-green-700">Ready. All current campaigns are drafts and all sequences are paused.</span>
                ) : packageVerificationQuery.data ? (
                  <><div className="text-destructive">The message packages are not ready. An administrator needs to fix them.</div><TechnicalDetails testId="sfp-package-issues" text={packageVerificationQuery.data.issues.join("\n")} /></>
                ) : (
                  <span className="text-muted-foreground">The message packages could not be checked.</span>
                )}
              </div>
              <details className="rounded border p-2 text-xs [&>*+*]:mt-1">
                <summary className="min-h-11 cursor-pointer content-center font-medium md:min-h-8">Technical details</summary>
                <div className="font-medium">SFP staging worker telemetry</div>
                {user?.role === "admin" && (
                  <div className="rounded border border-amber-500/50 bg-amber-50/50 p-2 dark:bg-amber-950/20">
                    <div className="font-medium">Published runtime-release ownership</div>
                    <div className="text-muted-foreground">
                      Routine publishes automatically select the new build and transfer ownership.
                      Manual selection below is for recovery or an explicit override; provider budgets and outbound approvals remain separate.
                    </div>
                    {runtimeReleaseSelectionQuery.isLoading ? (
                      <div className="text-muted-foreground">Reading durable release selection…</div>
                    ) : runtimeReleaseSelectionQuery.data ? (
                      <>
                        <div className={runtimeReleaseSelectionQuery.data.ready ? "text-green-700" : "font-medium text-amber-800 dark:text-amber-200"}>
                          {runtimeReleaseSelectionQuery.data.ready
                            ? "Selected published release has a live runtime owner."
                            : `Queue work held · ${runtimeReleaseSelectionQuery.data.reason ?? "runtime readiness unavailable"}`}
                        </div>
                        {runtimeReleaseSelectionQuery.data.ownerLeaseExpiresAt && (
                          <div className="text-muted-foreground">
                            Owner lease expires {new Date(runtimeReleaseSelectionQuery.data.ownerLeaseExpiresAt).toLocaleString()} · live {runtimeReleaseSelectionQuery.data.ownerLive ? "yes" : "no"}
                          </div>
                        )}
                        {runtimeReleaseSelectionQuery.data.currentRelease ? (
                          <div className="break-all text-muted-foreground">
                            This worker: {runtimeReleaseSelectionQuery.data.currentRelease.artifactSha} · deployment {runtimeReleaseSelectionQuery.data.currentRelease.deploymentIdentity}
                            {runtimeReleaseSelectionQuery.data.currentReleaseSelected ? " (selected)" : " (not selected)"}
                          </div>
                        ) : (
                          <div className="text-muted-foreground">This process has no verified runtime release identity.</div>
                        )}
                        {runtimeReleaseSelectionQuery.data.selectedRelease ? (
                          <div className="break-all text-muted-foreground">
                            Selected: {runtimeReleaseSelectionQuery.data.selectedRelease.artifactSha} · deployment {runtimeReleaseSelectionQuery.data.selectedRelease.deploymentIdentity}
                            {" · "}selection version {runtimeReleaseSelectionQuery.data.selectedRelease.selectionVersion}
                            {" · "}audited event {runtimeReleaseSelectionQuery.data.selectedRelease.selectionEventId}
                            {" · "}{runtimeReleaseSelectionQuery.data.selectedRelease.selectedBy === "system:sfp-publish-handoff"
                              ? "publish handoff evidence" : "publisher evidence"}{" "}
                            {/^https:\/\//i.test(runtimeReleaseSelectionQuery.data.selectedRelease.verificationReference) ? (
                              <a
                                className="underline"
                                href={runtimeReleaseSelectionQuery.data.selectedRelease.verificationReference}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {runtimeReleaseSelectionQuery.data.selectedRelease.verificationReference}
                              </a>
                            ) : runtimeReleaseSelectionQuery.data.selectedRelease.verificationReference}
                            {" · "}selected by {runtimeReleaseSelectionQuery.data.selectedRelease.selectedBy}
                          </div>
                        ) : (
                          <div className="text-muted-foreground">No published release selection is recorded; scheduled SFP work is held.</div>
                        )}
                        {runtimeReleaseSelectionQuery.data.currentRelease &&
                          !runtimeReleaseSelectionQuery.data.currentReleaseSelected && (
                            <div className="mt-2 space-y-2 border-t pt-2">
                              <div className="font-medium">
                                {runtimeReleaseSelectionQuery.data.selectedRelease
                                  ? `Manual recovery: transfer selection from version ${runtimeReleaseSelectionQuery.data.selectedRelease.selectionVersion} using compare-and-set.`
                                  : "Manual recovery: bootstrap a published-release selection."}
                              </div>
                              <div className="text-muted-foreground">
                                Enter publisher-verified values from the live deployment record and its HTTPS evidence URL. The service checks the values against this worker’s release/deployment identity; do not use its displayed RELEASE_SHA alone as proof. The selection is audited and does not change paid-provider permissions, outreach, or global outbound state.
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <label className="space-y-1">
                                  <span className="block font-medium">Publisher-verified artifact SHA</span>
                                  <input
                                    aria-label="Publisher-verified artifact SHA"
                                    autoComplete="off"
                                    maxLength={40}
                                    value={publisherVerifiedArtifactSha}
                                    onChange={(event) => setPublisherVerifiedArtifactSha(event.target.value)}
                                    className="h-8 w-full rounded-md border bg-background px-2 font-mono text-xs"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="block font-medium">Publisher-verified deployment identity</span>
                                  <input
                                    aria-label="Publisher-verified deployment identity"
                                    autoComplete="off"
                                    maxLength={240}
                                    value={publisherVerifiedDeploymentIdentity}
                                    onChange={(event) => setPublisherVerifiedDeploymentIdentity(event.target.value)}
                                    className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                                  />
                                </label>
                                <label className="space-y-1 sm:col-span-2">
                                  <span className="block font-medium">HTTPS publisher verification evidence URL</span>
                                  <input
                                    aria-label="HTTPS publisher verification evidence URL"
                                    type="url"
                                    autoComplete="url"
                                    maxLength={500}
                                    value={runtimeVerificationReference}
                                    onChange={(event) => setRuntimeVerificationReference(event.target.value)}
                                    className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                                  />
                                </label>
                              </div>
                              <label className="flex items-start gap-2 text-muted-foreground">
                                <input
                                  aria-label="Confirm independently verified published release evidence"
                                  type="checkbox"
                                  checked={runtimePublisherEvidenceConfirmed}
                                  onChange={(event) => setRuntimePublisherEvidenceConfirmed(event.target.checked)}
                                  className="mt-0.5"
                                />
                                <span>I independently verified these SHA/deployment values against the publisher evidence above.</span>
                              </label>
                              <Button
                                size="sm"
                                disabled={
                                  selectRuntimeReleaseMutation.isPending ||
                                  !/^[0-9a-f]{40}$/i.test(publisherVerifiedArtifactSha.trim()) ||
                                  !publisherVerifiedDeploymentIdentity.trim() ||
                                  !/^https:\/\/\S+$/i.test(runtimeVerificationReference.trim()) ||
                                  !runtimePublisherEvidenceConfirmed
                                }
                                onClick={() => selectRuntimeReleaseMutation.mutate()}
                              >
                                {selectRuntimeReleaseMutation.isPending
                                  ? "Recording audited selection…"
                                  : runtimeReleaseSelectionQuery.data.selectedRelease
                                    ? "Transfer selection to this published release"
                                    : "Bootstrap current published release selection"}
                              </Button>
                            </div>
                          )}
                        {runtimeReleaseSelectionQuery.data.currentReleaseSelected && (
                          <div className="text-muted-foreground">
                            This release is selected. Owner lease state is shown above; heartbeat/consumer acquisition is separate from release selection.
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-destructive">
                        Runtime selection status unavailable; do not infer readiness.
                        {" "}{humanErrorMessage(runtimeReleaseSelectionQuery.error)}
                      </div>
                    )}
                  </div>
                )}
                {stagingTelemetryQuery.isLoading ? (
                  <span className="text-muted-foreground">Loading worker telemetry…</span>
                ) : stagingTelemetryQuery.data ? (
                  <>
                    <div className="flex items-center gap-1">
                      <span className={stagingTelemetryQuery.data.effectiveEnablement ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}>
                        {stagingTelemetryQuery.data.effectiveEnablement ? "Recurring worker enabled" : "Recurring worker disabled"}
                      </span>
                      <span className="text-muted-foreground">
                        (capability {stagingTelemetryQuery.data.capability.active ? "running" : "not running"}
                        {stagingTelemetryQuery.data.program ? `, batch=${stagingTelemetryQuery.data.program.campaignStagingBatchSize}` : ", no program"})
                      </span>
                    </div>
                    <div className={`text-xs font-medium ${stagingTelemetryQuery.data.outbound.globalPaused ? "text-green-700" : "text-destructive"}`}>
                      Global outbound: {stagingTelemetryQuery.data.outbound.globalState.toUpperCase()}
                      {" · "}epoch {stagingTelemetryQuery.data.outbound.pauseEpoch}
                      {" · "}source {stagingTelemetryQuery.data.outbound.stateSource}
                    </div>
                    <div className={`text-xs ${stagingTelemetryQuery.data.packageControls.ok ? "text-green-700" : "text-destructive"}`}>
                      Current v2 package controls: {stagingTelemetryQuery.data.packageControls.ok ? "draft campaigns + paused sequences verified" : "not ready"}
                    </div>
                    {!stagingTelemetryQuery.data.packageControls.ok && (
                      <ul className="list-disc pl-5 text-xs text-destructive">
                        {stagingTelemetryQuery.data.packageControls.issues.map((issue) => <li key={issue}>{issue}</li>)}
                      </ul>
                    )}
                    {user?.role === "admin" && (
                      <div className="flex flex-wrap items-end gap-2 rounded border p-2">
                        <label className="space-y-1 text-xs">
                          <span className="block font-medium">Campaign staging batch (1–25, configured capacity)</span>
                          <input
                            aria-label="Campaign staging batch size"
                            type="number"
                            min={1}
                            max={25}
                            step={1}
                            value={stagingBatchDraft}
                            onChange={(event) => setStagingBatchDraft(event.target.value)}
                            className="h-8 w-24 rounded-md border bg-background px-2 text-sm"
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={stagingScheduleMutation.isPending || !program?.isActive || !Number.isInteger(Number(stagingBatchDraft)) || Number(stagingBatchDraft) < 1 || Number(stagingBatchDraft) > 25}
                          onClick={() => stagingScheduleMutation.mutate({
                            recurringEnabled: program?.recurringEnabled === true,
                            batchSize: Number(stagingBatchDraft),
                          })}
                        >
                          {stagingScheduleMutation.isPending ? "Saving…" : "Save bounded schedule"}
                        </Button>
                        {program?.recurringEnabled ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={stagingScheduleMutation.isPending}
                            onClick={() => stagingScheduleMutation.mutate({
                              recurringEnabled: false,
                              batchSize: Math.min(25, Math.max(1, Number(program.campaignStagingBatchSize) || Number(stagingBatchDraft) || 1)),
                            })}
                          >
                            Pause recurrence
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            disabled={
                              stagingScheduleMutation.isPending || !program?.isActive ||
                              !stagingTelemetryQuery.data.packageControls.ok ||
                              runtimeReleaseSelectionQuery.data?.ready !== true
                            }
                            onClick={() => stagingScheduleMutation.mutate({
                              recurringEnabled: true,
                              batchSize: Number(stagingBatchDraft),
                            })}
                          >
                            Enable recurrence
                          </Button>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-muted-foreground">
                      <span>Backlog (fresh): {stagingTelemetryQuery.data.backlog.freshAwaitingStaging}</span>
                      <span>Backlog (total): {stagingTelemetryQuery.data.backlog.eligibleAwaitingStaging}</span>
                      <span>Configured stage batch: {stagingTelemetryQuery.data.backlog.configuredBatchSize}</span>
                      <span className="col-span-2">{stagingTelemetryQuery.data.backlog.meaning}</span>
                      <span>Completed (24h): {stagingTelemetryQuery.data.throughput.completedLast24h}</span>
                      <span>Retrying: {stagingTelemetryQuery.data.retries.currentlyRetrying}</span>
                      <span>Stale leases: {stagingTelemetryQuery.data.retries.staleLeases}</span>
                      <span className={stagingTelemetryQuery.data.deadLetters.total > 0 ? "text-destructive" : ""}>
                        Dead letters: {stagingTelemetryQuery.data.deadLetters.total}
                      </span>
                    </div>
                    <div className="rounded border p-2">
                      <div className="font-medium text-foreground">Ready-held → paused enrollment consumer</div>
                      <div className="grid grid-cols-2 gap-x-3 text-muted-foreground">
                        <span>Ready-held not yet queued: {stagingTelemetryQuery.data.readyHeldConsumer.unqueuedReadyHeld}</span>
                        <span>Pending / claimed: {stagingTelemetryQuery.data.readyHeldConsumer.pending} / {stagingTelemetryQuery.data.readyHeldConsumer.claimed}</span>
                        <span>Stale claims: {stagingTelemetryQuery.data.readyHeldConsumer.staleClaims}</span>
                        <span>Retrying / held: {stagingTelemetryQuery.data.readyHeldConsumer.retrying} / {stagingTelemetryQuery.data.readyHeldConsumer.held}</span>
                        <span>Completed / dead-letter: {stagingTelemetryQuery.data.readyHeldConsumer.completed} / {stagingTelemetryQuery.data.readyHeldConsumer.deadLettered}</span>
                        <span>Completed last 24h: {stagingTelemetryQuery.data.readyHeldConsumer.completedLast24h}</span>
                        <span>Last progress: {stagingTelemetryQuery.data.readyHeldConsumer.lastProgressAt ? new Date(stagingTelemetryQuery.data.readyHeldConsumer.lastProgressAt).toLocaleString() : "none recorded"}</span>
                      </div>
                      {user?.role === "admin" && (
                        <Button
                          size="sm"
                          className="mt-2"
                          disabled={
                            readyHeldConsumerMutation.isPending || !program?.isActive ||
                            !stagingTelemetryQuery.data.outbound.globalPaused ||
                            !stagingTelemetryQuery.data.packageControls.ok ||
                            runtimeReleaseSelectionQuery.data?.ready !== true
                          }
                          onClick={() => readyHeldConsumerMutation.mutate()}
                        >
                          {readyHeldConsumerMutation.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Play className="mr-1 h-3 w-3" />}
                          Process up to 25 ready-held intents (paused only)
                        </Button>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        Durable per-intent claims/leases/retries; blocked items stay held. No activation or sends.
                      </p>
                      {stagingTelemetryQuery.data.readyHeldConsumer.heldSample.length > 0 && (
                        <div className="mt-2 space-y-1 border-t pt-2">
                          <div className="text-xs font-medium">Recent held consumer items</div>
                          {stagingTelemetryQuery.data.readyHeldConsumer.heldSample.map((item) => (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="min-w-0 truncate">
                                biz#{item.businessId} · {item.state} · {item.reason ?? "reason unavailable"} · {item.attemptCount} attempts
                                {item.packageKey ? ` · ${item.packageKey}` : ""}
                              </span>
                              {user?.role === "admin" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={retryReadyHeldConsumerItem.isPending}
                                  onClick={() => retryReadyHeldConsumerItem.mutate(item.id)}
                                >
                                  Retry after review
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {stagingTelemetryQuery.data.lastRun && (
                      <div className="text-muted-foreground">
                        Last run: {stagingTelemetryQuery.data.lastRun.state}
                        {" "}({stagingTelemetryQuery.data.lastRun.succeeded}/{stagingTelemetryQuery.data.lastRun.selected} succeeded)
                        {stagingTelemetryQuery.data.lastRun.completedAt ? ` at ${new Date(stagingTelemetryQuery.data.lastRun.completedAt).toLocaleString()}` : ""}
                      </div>
                    )}
                    {stagingTelemetryQuery.data.currentlyRunning && (
                      <div className="text-blue-700">
                        Currently running (lease expires {stagingTelemetryQuery.data.currentlyRunning.leaseExpiresAt ? new Date(stagingTelemetryQuery.data.currentlyRunning.leaseExpiresAt).toLocaleTimeString() : "—"})
                        {stagingTelemetryQuery.data.cancellableRun?.id !== stagingTelemetryQuery.data.currentlyRunning.id && " — actively leased, not cancellable"}
                      </div>
                    )}
                    {/* Corrective-patch: truthful worker/queue health — never
                        assume the recurring tick is scheduled just because
                        the program flags are on. */}
                    <div className={stagingTelemetryQuery.data.workerHealth?.queueManagerReady && stagingTelemetryQuery.data.workerHealth?.repeatableJobRegistered ? "text-muted-foreground" : "text-destructive"}>
                      Queue: {stagingTelemetryQuery.data.workerHealth?.queueManagerReady ? "manager ready" : "manager NOT ready"}
                      {", "}
                      {stagingTelemetryQuery.data.workerHealth?.repeatableJobRegistered ? "recurring tick registered" : "recurring tick NOT registered"}
                      {stagingTelemetryQuery.data.workerHealth?.nextRunEstimateAt
                        ? ` — next run ~${new Date(stagingTelemetryQuery.data.workerHealth.nextRunEstimateAt).toLocaleTimeString()}`
                        : ""}
                    </div>
                    {stagingTelemetryQuery.data.backlog.freshAwaitingStaging > 0 && stagingTelemetryQuery.data.program?.campaignStagingBatchSize && (
                      <div className="text-muted-foreground">
                        Backlog ETA: ~{Math.ceil(stagingTelemetryQuery.data.backlog.freshAwaitingStaging / stagingTelemetryQuery.data.program.campaignStagingBatchSize)} tick(s)
                      </div>
                    )}
                    <div className="text-muted-foreground">Cost: not applicable (staging only)</div>
                    {stagingTelemetryQuery.data.deadLetters.sample.length > 0 && (
                      <div className="space-y-1 pt-1 border-t">
                        <div className="font-medium text-destructive">Dead-lettered items</div>
                        {stagingTelemetryQuery.data.deadLetters.sample.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-2">
                            <span className="truncate">biz#{item.businessId} — {item.outcomeCode ?? "unknown"} ({item.attemptCount} attempts)</span>
                            <Button
                              size="sm" variant="outline" className="max-md:min-h-11"
                              disabled={retryStageItem.isPending}
                              onClick={() => retryStageItem.mutate(item.id)}
                            >
                              Retry
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                    {stagingTelemetryQuery.data.cancellableRun && (
                      <div className="pt-1">
                        <Button
                          size="sm" variant="outline" className="max-md:min-h-11"
                          disabled={cancelStageRun.isPending}
                          onClick={() => cancelStageRun.mutate(stagingTelemetryQuery.data!.cancellableRun!.id)}
                        >
                          Cancel run ({stagingTelemetryQuery.data.cancellableRun.state})
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">Worker telemetry unavailable.</span>
                )}
              </details>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Lock className="h-3 w-3" />
              Preparing puts prospects on hold for review. No email is sent, campaigns stay drafts and outreach stays paused.
            </p>
            {stagingResult && Object.keys(stagingResult.reasons ?? {}).length > 0 && (
              <div className="flex flex-wrap gap-1 text-xs">
                {Object.entries(stagingResult.reasons).map(([reason, cnt]) => (
                  <Badge
                    key={reason}
                    variant={reason === "paid_source_task2001_blocked" ? "secondary" : "outline"}
                    className="text-xs"
                  >
                    {reason === "paid_source_task2001_blocked"
                      ? `Found by a paid lookup, cannot be prepared: ${cnt}`
                      : `${plainLabel(reason)}: ${cnt}`}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <ConfirmDialog open={ask !== null} title={ask?.title ?? ""} description={ask?.description ?? ""} confirmLabel={ask?.label ?? "Continue"}
        onConfirm={() => { ask?.run(); setAsk(null); }} onClose={() => setAsk(null)} testId="dialog-sfp-paid" />
    </div>
  );
}
