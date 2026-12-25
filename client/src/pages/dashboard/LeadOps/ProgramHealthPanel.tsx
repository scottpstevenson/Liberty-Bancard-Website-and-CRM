/**
 * MI-08: Program Health Panel
 * Displays per-named-worker heartbeats, pipeline counts, and enrichment queue
 * depth with per-metric { value, available, stale, staleSince?, error? } signals.
 * Polls /api/lead-ops/health every 30 seconds.
 */
import { formatBusinessDateTime, formatDurationMinutes } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";
import { knownCount } from "@/lib/outreach-labels";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Activity, CheckCircle, AlertTriangle, Clock, XCircle, RefreshCw, PlayCircle } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { PaidProviderControlsPanel } from "./PaidProviderControlsPanel";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Label } from "@/components/ui/label";
import { CountTile, NamedDisclosure, PopulationStagesGuide } from "@/components/crm/CountContractCard";
import { asOfLabel, readCount, type CountContract } from "@/lib/count-contract";

// ─── Types ────────────────────────────────────────────────────────────────────

interface MetricCell {
  value: number | string | null;
  available: boolean;
  stale: boolean;
  staleSince?: string;
  error?: string;
}

interface WorkerHeartbeat {
  available: boolean;
  stale: boolean;
  staleSince?: string | null;
  lastFinishedAt?: string | null;
  status?: string | null;
  consecutiveFailures?: number | null;
  minutesSince?: number | null;
  error?: string;
  /** Server-derived reading that already accounts for selection and owner control. */
  interpretation?: "active" | "stale" | "failed" | "unavailable" | "not_selected_expected_idle" | "paused_by_control";
  selectedInThisProcess?: boolean;
  selectionScope?: string;
  control?: { outgoingEnabled: boolean; epoch: number } | null;
  meaning?: string;
}

interface PipelineCountsMetric {
  value: { staged: number; readyToPromote: number; promoted: number; suppressed: number; duplicates: number } | null;
  available: boolean;
  stale: boolean;
  error?: string;
}

/** Each depth carries its own availability; a failed read has value null and available false, never 0. */
interface QueueDepthCell {
  value: number | null;
  available: boolean;
  error?: string;
}

interface FreeEnrichQueueDepth {
  free: QueueDepthCell;
  paid: QueueDepthCell;
}

interface CandidateFunnel {
  staged: number;
  validationAdmitted: number;
  suppressed: number;
  stalled: number;
}

interface SchedulerStatus {
  singleProducer: string;
  legacyFenceRemoved: boolean;
  schedulerEnabled: boolean;
}

interface LeadOpsHealth {
  /** When the served snapshot was computed. The server may serve a snapshot while a refresh runs. */
  asOf?: string | null;
  // Existing fields
  enrichedToday: MetricCell;
  emailsToday: MetricCell;
  phonesToday: MetricCell;
  queueDepth: MetricCell;
  totalEnriched: MetricCell;
  totalFailed: MetricCell;
  successRate: MetricCell;
  lastEnrichedAt: string | null;
  minutesSinceLastJob: number | null;
  workerActive: boolean;
  isStale?: boolean;
  // MI-08
  workerStalenessThresholdMs?: number;
  /** Server-derived: true when the enrichment worker has exceeded the staleness threshold */
  enrichmentWorkerStaleAlert?: boolean;
  heldEnrollmentExpiry?: { heldPending: number; expiredAwaitingSweep: number; expiredTerminal: number; otherPending: number; availability: string };
  workerHeartbeats?: Record<string, WorkerHeartbeat>;
  pipelineCounts?: PipelineCountsMetric;
  freeEnrichQueueDepth?: FreeEnrichQueueDepth;
  // Correction #7: scheduler status + stuck count + candidate funnel
  freeEnrichmentSchedulerStatus?: SchedulerStatus;
  businessStuckProcessingCount?: { value: number | null; available: boolean; error?: string };
  candidateFunnel?: CandidateFunnel | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const WORKER_LABELS: Record<string, string> = {
  enrichment:     "Finding missing details",
  stager:         "Sorting new leads",
  ghlSync:        "GoHighLevel connection check",
  sequenceWorker: "Adding people to sequences",
  slaWorker:      "Reply-time checks",
  cro08aScheduler: "Scheduled lookups: planning",
  cro08aProcessor: "Scheduled lookups: running",
};

function WorkerStatusBadge({ hb }: { hb: WorkerHeartbeat }) {
  const ago = hb.minutesSince !== null && hb.minutesSince !== undefined ? `, last ran ${formatDurationMinutes(hb.minutesSince)} ago` : "";
  // A failed status OR consecutive_failures > 0 means the last run failed. A recent failure is still a failure,
  // so it is never shown as running.
  const failures = hb.consecutiveFailures ?? 0;
  const [Icon, tone, text] =
    hb.interpretation === "paused_by_control" ? [AlertTriangle, "text-amber-800 dark:text-amber-300", "Paused by an administrator"] as const
    : hb.interpretation === "not_selected_expected_idle" ? [XCircle, "text-muted-foreground", "Not used on this server"] as const
    : !hb.available ? [XCircle, "text-muted-foreground", hb.error === "audit_query_failed" ? "Could not be checked" : "No activity recorded"] as const
    : hb.status === "failed" || failures > 0 ? [XCircle, "text-destructive", `Failed${failures > 1 ? ` ${failures} times in a row` : ""}${ago}`] as const
    : hb.stale ? [AlertTriangle, "text-amber-800 dark:text-amber-300", `Late${ago}`] as const
    : [CheckCircle, "text-green-700 dark:text-green-400", `Running${ago}`] as const;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${tone}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> {text}
    </span>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface PromotionState {
  promotionEnabled: boolean;
  runtimeOwnerReady: boolean;
  runtimeOwnerReason: string | null;
  gateOpen: boolean;
  staged: number;
  scopedStaged: number;
  unscopedStaged: number;
  validationAdmitted: number;
  note: string;
  providerReady?: boolean;
  providerReason?: string | null;
}

/** Why checked emails cannot move forward, in the order the server checks. Null when they can. */
function promotionBlocker(ps: PromotionState | undefined): string | null {
  if (!ps) return "The current setting could not be checked.";
  if (ps.gateOpen) return null;
  if (!ps.promotionEnabled) return "Moving found emails forward is switched off.";
  if (!ps.runtimeOwnerReady) return "The background worker is not ready.";
  if (ps.providerReady === false) return "Email checking (ZeroBounce) is switched off or not ready.";
  if (ps.scopedStaged === 0) return "No found emails match a US contact in the CRM yet.";
  return "It is not ready yet.";
}

/** Names for the release checks; the codes and versions behind them stay in Technical details. */
const plainCheckResult = (check: { pass: boolean; warn?: boolean }) => (check.warn && check.pass ? "Differs" : check.pass ? "OK" : "Needs attention");

interface GateDiagnostics {
  deployedReleaseSha: string | null;
  deploymentIdentity: string | null;
  environmentIdentity: string | null;
  queueTopologyHash: string;
  inventory: {
    present: boolean;
    ambiguous?: boolean;
    inventoryId?: string;
    releaseShaMatch?: boolean;
    environmentMatch?: boolean;
    deploymentMatch?: boolean;
    topologyMatch?: boolean;
    workerIdentitiesInInventory?: string[];
    expectedCount?: number;
    issuedAt?: string;
    expiresAt?: string;
    expired?: boolean;
  };
  workerFleet: {
    present: boolean;
    count: number;
    identities?: string[];
    oldestHeartbeatAgeMs?: number;
    complete?: boolean;
    errorCode?: string;
    /** Unique release SHAs seen in live heartbeats */
    workerReleaseShas?: string[];
    /** true when any worker SHA differs from the API SHA — warning only, not a gate failure */
    shaWarning?: boolean;
    shaWarnings?: Array<{ apiSha: string; workerSha: string; processIdentity: string }>;
    /** Heartbeats skipped because they belong to a different generation (old topology/env/deploy/stale) */
    generationalSkips?: Array<{ reason: string; processIdentity: string; observed: string; expected: string }>;
    generationalSkipCount?: number;
  };
  attestation: {
    present: boolean;
    attestationId?: string;
    capturedAt?: string;
    expiresAt?: string;
    reason: string;
  };
  closedGateReason: string | null;
  /** Non-null when a SHA difference exists — shown as yellow warning, not a red failure */
  shaReleaseWarning?: string | null;
}

/** The server refuses more than this in one go. */
const PROMOTE_MAX = 50;

interface BackfillResult {
  examined: number;
  promoted: number;
  skipped: number;
  failed: number;
  errors: string[];
  reasons?: Record<string, number>;
}

const LEGACY_STAGING_UNITS: Record<string, string> = {
  staged: "Leads waiting for a decision",
  readyToPromote: "Leads marked ready to add",
  promoted: "Leads already added to contacts",
  suppressed: "Leads held back from outreach",
  duplicates: "Leads marked as duplicates",
};

/** Legacy master_leads staging totals are history: a different table and unit from the current population. */
function legacyStagingContract(key: string, asOf: string | null = null): CountContract {
  return {
    unit: "leads",
    scope: `${LEGACY_STAGING_UNITS[key] ?? "Leads"} on the older lead list, all time`,
    exclusions: "Emails and phones found by free lookups, people being prepared for outreach, businesses and contacts",
    asOf, completeness: "complete", authority: "The older lead list", temporal: "historical",
  };
}

function legacyThroughputContract(unit: string, scope: string, asOf: string | null = null): CountContract {
  return {
    unit, scope,
    exclusions: "South Florida prospecting results, and anything that did not come from the Florida registry",
    asOf, completeness: "complete", authority: "Older Florida registry (Sunbiz) lookups", temporal: "historical",
  };
}

export function ProgramHealthPanel() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [backfillLimit, setBackfillLimit] = useState("50");
  const [confirming, setConfirming] = useState<"promote" | "national" | null>(null);

  const healthQuery = useQuery<LeadOpsHealth>({
    queryKey: ["/api/lead-ops/health"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/health", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const promotionStateQuery = useQuery<PromotionState>({
    queryKey: ["/api/lead-ops/candidates/promotion-state"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/candidates/promotion-state", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const gateDiagnosticsQuery = useQuery<GateDiagnostics>({
    queryKey: ["/api/admin/cro03c/gate-diagnostics"],
    queryFn: async () => {
      const r = await fetch("/api/admin/cro03c/gate-diagnostics", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const nationalPath="/api/lead-ops/national";
  const national=useQuery<Record<string,number>>({
    queryKey:[nationalPath],enabled:isAdmin,retry:false,
    queryFn:async ()=>(await apiRequest("GET",nationalPath)).json()
  });
  const proof=useMutation({
    mutationFn:async ()=>(await apiRequest("POST",nationalPath,{})).json(),
    retry:false,onSettled:()=>{setConfirming(null);void national.refetch();}
  });
  const [promoteResult, setPromoteResult] = useState<BackfillResult | null>(null);
  const backfillMutation = useMutation<BackfillResult, Error, number>({
    mutationFn: async (limit: number) => {
      const res = await apiRequest("POST", "/api/lead-ops/candidates/routine-promotion", { limit });
      return res.json();
    },
    onSuccess: (data) => {
      setConfirming(null);
      setPromoteResult(data);
      toast({
        title: "Found emails moved forward",
        description: `${data.promoted} moved, ${data.skipped} left where they were${data.failed > 0 ? `, ${data.failed} failed` : ""}. Nothing was sent.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/candidates/promotion-state"] });
    },
    onError: (err) => {
      setConfirming(null);
      toast({
        title: "Nothing was moved forward",
        description: humanErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const h = healthQuery.data;
  const ps = promotionStateQuery.data;
  const promoteBlocked = promotionBlocker(ps);
  const promoteCount = Number(backfillLimit);
  const promoteCountValid = Number.isInteger(promoteCount) && promoteCount >= 1 && promoteCount <= PROMOTE_MAX;

  if (healthQuery.isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="pt-4">
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (healthQuery.isError) {
    return (
      <Card data-testid="program-health-unavailable">
        <CardContent className="space-y-3 pt-6 text-sm">
          <p role="alert" className="text-destructive">Program Health could not be read right now. No figures are shown, and none is treated as zero.</p>
          <Button variant="outline" size="sm" className="min-h-11" onClick={() => void healthQuery.refetch()} disabled={healthQuery.isFetching} data-testid="program-health-retry">
            {healthQuery.isFetching ? "Retrying…" : "Retry"}
          </Button>
          <TechnicalDetails testId="program-health-technical-details" text={healthQuery.error instanceof Error ? healthQuery.error.message : null} />
        </CardContent>
      </Card>
    );
  }

  const workerKeys = Object.keys(h?.workerHeartbeats ?? {});

  // The server derives enrichmentWorkerStaleAlert with exact ms precision so the
  // client never re-implements the threshold comparison. Only the enrichment
  // worker is in scope — other workers have independent cadences.
  const alertThresholdMs = h?.workerStalenessThresholdMs ?? 10 * 60 * 1000;
  const alertThresholdMin = Math.round(alertThresholdMs / 60000);
  const enrichmentHb = h?.workerHeartbeats?.enrichment;
  const showEnrichmentStaleAlert = h?.enrichmentWorkerStaleAlert === true;

  const asOf = typeof h?.asOf === "string" ? h.asOf : null;
  const current = (unit: string, scope: string, exclusions: string, authority: string): CountContract => ({
    unit, scope, exclusions, asOf, completeness: "complete", authority, temporal: "current",
  });
  const funnel = h?.candidateFunnel ?? null;
  const CANDIDATES = "emails and phones found by free lookups";
  const CANDIDATE_EXCLUSIONS = "Finds at any other stage. These are not businesses, contacts or people to email";
  const CANDIDATE_AUTHORITY = "Free lookup results";
  const stuck = h?.businessStuckProcessingCount;
  const freeQueue = h?.freeEnrichQueueDepth?.free;
  const paidQueue = h?.freeEnrichQueueDepth?.paid;
  const summaryReadings = [
    { key: "staged", label: "Found, waiting to be checked",
      reading: readCount(funnel?.staged, !!funnel, current(CANDIDATES, "Found and not yet checked", CANDIDATE_EXCLUSIONS, CANDIDATE_AUTHORITY)) },
    { key: "admitted", label: "In line for an email check",
      reading: readCount(funnel?.validationAdmitted, !!funnel, current(CANDIDATES, "Waiting for the email checking service to answer", `${CANDIDATE_EXCLUSIONS}. Being in line for a check is not permission to send`, CANDIDATE_AUTHORITY)) },
    { key: "suppressed", label: "Held back",
      reading: readCount(funnel?.suppressed, !!funnel, current(CANDIDATES, "Kept out because of a do-not-contact or other rule", CANDIDATE_EXCLUSIONS, CANDIDATE_AUTHORITY)) },
    { key: "stalled", label: "Did not finish",
      reading: readCount(funnel?.stalled, !!funnel, current(CANDIDATES, "The lookup stopped before it finished", CANDIDATE_EXCLUSIONS, CANDIDATE_AUTHORITY)) },
    { key: "stuck", label: "Businesses stuck part-way",
      reading: readCount(stuck?.value, stuck?.available, current("businesses", "A free lookup started and has not finished. These are retried every 15 minutes", "Businesses that finished, failed or are waiting", "Business lookup status")) },
    { key: "free-queue", label: "Free lookups waiting",
      reading: readCount(freeQueue?.value, freeQueue?.available, current("lookups", "Free lookups waiting right now", "Paid lookups, and lookups already running", "Lookup queue")) },
    { key: "paid-queue", label: "Paid lookups waiting",
      reading: readCount(paidQueue?.value, paidQueue?.available, current("lookups", "Paid lookups waiting right now", "Free lookups, and lookups already running", "Lookup queue")) },
  ] as const;
  const unavailableSources = [
    ...summaryReadings.filter(r => r.reading.availability === "unavailable").map(r => r.label.toLowerCase()),
    ...(h?.pipelineCounts?.available ? [] : ["older lead list counts"]),
    ...(["enrichedToday", "emailsToday", "phonesToday", "totalEnriched", "totalFailed", "successRate"] as const)
      .some(k => !h?.[k]?.available) ? ["older Florida registry lookups"] : [],
  ];
  const legacyThroughput = [
    { key: "source-entities-enriched-today-raw-sunbiz-", label: "Records looked up today", cell: h?.enrichedToday, unit: "Florida registry records", scope: "Looked up in the last 24 hours", suffix: undefined },
    { key: "emails-found", label: "Emails found today", cell: h?.emailsToday, unit: "emails", scope: "Found in the last 24 hours", suffix: undefined },
    { key: "phones-found", label: "Phones found today", cell: h?.phonesToday, unit: "phone numbers", scope: "Found in the last 24 hours", suffix: undefined },
    { key: "total-enriched", label: "Records looked up, all time", cell: h?.totalEnriched, unit: "Florida registry records", scope: "Looked up, all time", suffix: undefined },
    { key: "total-failed", label: "Failed, all time", cell: h?.totalFailed, unit: "Florida registry records", scope: "Failed, all time", suffix: undefined },
    { key: "success-rate", label: "Success rate", cell: h?.successRate, unit: "percent of finished lookups", scope: "Successful lookups divided by all finished lookups, all time", suffix: "%" },
  ] as const;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-muted-foreground" />
          <div>
            <h2 className="text-base font-semibold">Program health</h2>
            <p className="text-xs text-muted-foreground" data-testid="program-health-asof">Updates every 30 seconds, {asOfLabel(asOf)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {h?.isStale && (
            <Badge variant="outline" className="text-amber-600 border-amber-300 text-xs" >
              <Clock className="h-3 w-3 mr-1" /> Older numbers
            </Badge>
          )}
          <Button
            size="sm" variant="outline" className="min-h-11 gap-1.5 md:min-h-9"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/health"] })}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Enrichment worker stale alert banner ─────────────────────────── */}
      {showEnrichmentStaleAlert && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800"
        >
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">
              No lookups have finished for over {alertThresholdMin} minutes
            </p>
            {enrichmentHb?.minutesSince !== null && enrichmentHb?.minutesSince !== undefined && (
              <p className="mt-0.5 text-xs text-amber-700">
                The last activity was {formatDurationMinutes(enrichmentHb.minutesSince)} ago, so new lookups may be stuck. Ask an administrator to check the background worker.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── Current operator summary: the one place to start ─────────────── */}
      <Card data-testid="program-health-summary">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Where lookups stand now</CardTitle>
          <CardDescription className="text-xs">
            Emails and phone numbers found by free lookups, and what is still waiting. Each number counts something different, so they do not add up to one total.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {unavailableSources.length > 0 ? (
            <p role="status" className="text-xs text-red-700" data-testid="summary-unavailable-sources">
              These could not be loaded, and none is treated as zero: {unavailableSources.join(", ")}. Refresh to try again.
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="summary-counts">
            {summaryReadings.map(({ key, label, reading }) => <CountTile key={key} label={label} reading={reading} testId={`summary-${key}`} />)}
          </div>
          <details className="rounded-md border p-3 text-sm" data-testid="summary-populations">
            <summary className="cursor-pointer select-none font-medium">
              What the stages mean, from found to sent
            </summary>
            <p className="my-2 text-xs text-muted-foreground">
              Each stage counts something different. Open a stage to see its numbers.
            </p>
            <PopulationStagesGuide />
          </details>
        </CardContent>
      </Card>
      {isAdmin && <Card data-testid="card-national-check"><CardHeader className="pb-3"><CardTitle className="text-sm">One-time check of CRM contacts across the US</CardTitle>
        <CardDescription className="text-xs">Checks up to 25 email addresses that are already in the CRM, Florida first. It costs up to 25 ZeroBounce credits. Nobody is enrolled or emailed.</CardDescription></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {national.data && <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {([
              ["Linked to a business", national.data.matched, null],
              ["Already contacted", national.data.contacted, null],
              ["Can be checked", national.data.screened, `${knownCount(national.data.florida)} in Florida`],
              ["Held back", national.data.held, `${knownCount(national.data.review)} need their industry reviewed`],
              ...(national.data.slots > 0 ? [
                ["Picked for this check", national.data.slots, `${knownCount(national.data.remaining)} still to check`],
                ["Checked", national.data.attempted, `${knownCount(national.data.unresolved)} without an answer`],
                ["Good address", national.data.valid, null], ["Bad address", national.data.invalid, null],
              ] as const : []),
            ] as const).map(([label, value, detail]) => <div key={label} className="rounded-md border p-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-base font-semibold">{knownCount(value)}</dd>{detail && <dd className="text-muted-foreground">{detail}</dd>}</div>)}
          </dl>}
          {(() => {
            const finished = !!national.data && national.data.slots > 0 && !national.data.remaining;
            const blocked = national.isLoading ? "Loading the current counts." : !national.data ? "The current counts could not be loaded."
              : finished ? "This check has already been run. It can only be run once."
              : promoteBlocked && ps?.promotionEnabled !== true ? promoteBlocked
              : ps && ps.providerReady === false ? "Email checking (ZeroBounce) is switched off or not ready."
              : null;
            return <div className="space-y-1">
              <Button className="min-h-11 md:min-h-9" size="sm" variant="outline" disabled={!!blocked || proof.isPending} aria-describedby={blocked ? "national-check-blocked" : undefined}
                onClick={()=>{ proof.reset(); setConfirming("national"); }} data-testid="button-national-check">
                {proof.isPending?"Checking addresses…":national.data?.remaining?"Check the remaining addresses":"Check up to 25 addresses"}
              </Button>
              {blocked && <p id="national-check-blocked" className="text-xs text-muted-foreground" role="status">{finished ? blocked : `Not available: ${blocked}`}</p>}
            </div>;
          })()}
          {proof.isError && <p role="alert" className="text-destructive">The check did not run. {humanErrorMessage(proof.error)} Check that ZeroBounce is on and has at least 25 credits.</p>}
        </CardContent></Card>}
      {/* ── Promotion gate and admin backfill ───────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 basis-60">
              <CardTitle className="text-sm">Move found emails forward</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Sends the emails that free lookups found to the email check. It does not contact anyone.
              </CardDescription>
            </div>
            {/* Gate status badge reflects the feature flag, the background worker and the provider. */}
            {ps && (
              ps.gateOpen ? (
                <Badge className="shrink-0 bg-green-100 text-green-800 border-green-300 hover:bg-green-100" variant="outline">
                  <CheckCircle className="h-3 w-3 mr-1" aria-hidden /> On
                </Badge>
              ) : (
                <Badge className="shrink-0 bg-red-100 text-red-800 border-red-300 hover:bg-red-100" variant="outline">
                  <XCircle className="h-3 w-3 mr-1" aria-hidden /> {ps.promotionEnabled ? "Blocked" : "Off"}
                </Badge>
              )
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {promotionStateQuery.isLoading ? <Skeleton className="h-10 w-full" /> : <>
          {ps && <p className="text-sm">
            {knownCount(ps.scopedStaged)} found emails match a US contact in the CRM. {knownCount(ps.unscopedStaged)} others do not, so they stay where they are.
          </p>}
          {promoteBlocked && <p className="text-sm text-muted-foreground" role="status" id="promote-blocked" data-testid="text-promote-blocked">Nothing can move forward now. {promoteBlocked}</p>}
          {isAdmin && (
            <div className="space-y-1">
              <Label htmlFor="promote-limit" className="text-xs">How many to move, 1 to {PROMOTE_MAX}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="promote-limit"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={PROMOTE_MAX}
                  value={backfillLimit}
                  onChange={(e) => setBackfillLimit(e.target.value)}
                  className="w-24"
                  aria-invalid={!promoteCountValid}
                  aria-describedby={promoteCountValid ? undefined : "promote-limit-problem"}
                  disabled={backfillMutation.isPending || !!promoteBlocked}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11 gap-1 md:min-h-9"
                  disabled={backfillMutation.isPending || !ps?.gateOpen || !promoteCountValid}
                  aria-describedby={promoteBlocked ? "promote-blocked" : undefined}
                  onClick={() => setConfirming("promote")}
                  data-testid="button-promote-found-emails"
                >
                  {backfillMutation.isPending
                    ? <><RefreshCw className="h-3 w-3 animate-spin" aria-hidden /> Moving…</>
                    : <><PlayCircle className="h-3 w-3" aria-hidden /> Move forward</>
                  }
                </Button>
              </div>
              {!promoteCountValid && <p id="promote-limit-problem" className="text-xs text-destructive" role="alert">Enter a whole number from 1 to {PROMOTE_MAX}.</p>}
            </div>
          )}
          {promoteResult && <p className="text-xs text-muted-foreground" role="status">Last run: {promoteResult.examined} looked at, {promoteResult.promoted} moved, {promoteResult.skipped} left, {promoteResult.failed} failed.</p>}
          <TechnicalDetails label="Technical details" testId="promotion-technical-details" text={[ps?.note, ps?.runtimeOwnerReason && `Worker: ${ps.runtimeOwnerReason}`, ps?.providerReason && `Provider: ${ps.providerReason}`,
            ...Object.entries(promoteResult?.reasons ?? {}).map(([reason, count]) => `${reason}: ${count}`), ...(promoteResult?.errors ?? [])].filter(Boolean).join("\n")} />
          </>}
        </CardContent>
      </Card>
      <ConfirmDialog open={confirming === "promote"} title={`Move up to ${promoteCountValid ? promoteCount : 0} found emails forward?`}
        description="They go to the email check, which can use ZeroBounce credits. Nobody is enrolled or emailed."
        confirmLabel="Move forward" busy={backfillMutation.isPending} onClose={() => setConfirming(null)}
        onConfirm={() => backfillMutation.mutate(promoteCount)} testId="dialog-promote-found-emails" />
      <ConfirmDialog open={confirming === "national"} title={national.data?.remaining ? "Check the remaining addresses?" : "Check up to 25 addresses?"}
        description="This uses up to 25 ZeroBounce credits and can only be run once. Nobody is enrolled or emailed."
        confirmLabel="Check addresses" busy={proof.isPending} onClose={() => setConfirming(null)}
        onConfirm={() => proof.mutate()} testId="dialog-national-check" />
      {/* ── Per-named-worker heartbeats ──────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Background work</CardTitle>
          <CardDescription className="text-xs">
            Jobs that run on their own, and when each last finished. A job counts as late after 30 minutes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workerKeys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No background work has been recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {workerKeys.map((key) => {
                const hb = h!.workerHeartbeats![key];
                return (
                  <div key={key} className="rounded-md border bg-muted/10 px-3 py-2">
                    <div className="text-xs font-medium text-muted-foreground mb-1">
                      {WORKER_LABELS[key] ?? plainLabel(key)}
                    </div>
                    <WorkerStatusBadge hb={hb} />
                    {hb.available && hb.lastFinishedAt && (
                      <div className="text-xs text-muted-foreground mt-1">
                        Last finished {formatBusinessDateTime(hb.lastFinishedAt)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {h?.heldEnrollmentExpiry && (
            <div className="mt-3 rounded-md border bg-muted/10 px-3 py-2 text-xs text-muted-foreground" data-testid="text-held-enrollment-expiry">
              {h.heldEnrollmentExpiry.availability === "available"
                ? `GoHighLevel enrollments on hold: ${h.heldEnrollmentExpiry.heldPending} waiting for setup, ${h.heldEnrollmentExpiry.expiredAwaitingSweep} expired and due to be closed, ${h.heldEnrollmentExpiry.expiredTerminal} closed because they expired. None of these send anything.`
                : "GoHighLevel enrollments on hold could not be counted. Refresh to try again."}
            </div>
          )}
        </CardContent>
      </Card>

      <NamedDisclosure testId="disclosure-historical-counts" title="Older counts"
        summary="Totals from the older lead list and older Florida registry lookups. For reference only.">
      {/* ── Legacy master-lead staging counts (historical) ─────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Older lead list counts</CardTitle>
          <CardDescription className="text-xs">
            Historical totals from the older lead list. They are not the current South Florida population and are not expected to match it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" data-testid="legacy-pipeline-counts">
            {([
              ["Waiting", "staged", "text-blue-700"], ["Ready", "readyToPromote", "text-green-700"], ["Added to contacts", "promoted", "text-emerald-700"],
              ["Held back", "suppressed", "text-red-700"], ["Duplicates", "duplicates", "text-amber-700"],
            ] as const).map(([label, key, color]) => (
              <CountTile key={key} label={label} testId={`legacy-pipeline-${key}`} tone={color}
                reading={readCount(h?.pipelineCounts?.value?.[key], h?.pipelineCounts?.available, legacyStagingContract(key, asOf))} />
            ))}
          </div>
          {!h?.pipelineCounts?.available && (
            <div role="status" className="mt-2 space-y-1 text-xs text-red-600" data-testid="legacy-pipeline-unavailable">
              <p>These counts could not be loaded. Refresh to try again.</p>
              <TechnicalDetails testId="legacy-pipeline-technical-details" text={h?.pipelineCounts?.error ?? null} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Legacy Sunbiz enrichment throughput (reference) ───────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Older Sunbiz lookups, last 24 hours</CardTitle>
          <CardDescription className="text-xs">
            Sunbiz records and their contacts, last 24 hours. For reference only. "Unavailable" means the number could not be read, not zero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="legacy-throughput-counts">
            {legacyThroughput.map(({ key, label, cell, unit, scope, suffix }) => (
              <CountTile key={label} label={label} suffix={suffix} testId={`legacy-throughput-${key}`}
                reading={readCount(typeof cell?.value === "number" ? cell.value : null, cell?.available, legacyThroughputContract(unit, scope, asOf))} />
            ))}
          </div>
        </CardContent>
      </Card>
      </NamedDisclosure>
      <NamedDisclosure testId="disclosure-provider-diagnostics" title="Schedule and release checks"
        summary="Whether free lookups run on a schedule, and the checks an administrator needs before a certified release.">
      {/* ── Scheduler status (Correction #3) ────────────────────────────── */}
      {h?.freeEnrichmentSchedulerStatus && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Free lookup schedule</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm">{h.freeEnrichmentSchedulerStatus.schedulerEnabled ? "Free lookups run on a schedule." : "Scheduled free lookups are off."}{!h.freeEnrichmentSchedulerStatus.legacyFenceRemoved && " The older schedule is still on too, so a business could be looked up twice."}</p>
            <TechnicalDetails testId="technical-program-health-panel-1" label="Technical details" text={`Producer: ${h.freeEnrichmentSchedulerStatus.singleProducer}\nLegacy schedule: ${h.freeEnrichmentSchedulerStatus.legacyFenceRemoved ? "removed" : "active"}`} />
          </CardContent>
        </Card>
      )}


      {/* ── CRO-03C Readiness diagnostics (admin only) ───────────────────── */}
      {isAdmin && (() => {
        const diag = gateDiagnosticsQuery.data;
        if (!diag && gateDiagnosticsQuery.isLoading) {
          return (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Certified release checks</CardTitle></CardHeader>
              <CardContent><Skeleton className="h-16 w-full" /></CardContent>
            </Card>
          );
        }
        if (!diag) return null;

        const apiShaOk = !!diag.deployedReleaseSha && /^[0-9a-f]{40}$/i.test(diag.deployedReleaseSha);
        const workerReleaseSha = diag.workerFleet.workerReleaseShas?.[0] ?? null;
        const shasDiffer = diag.workerFleet.shaWarning === true;

        // Hard-gate checks (red = blocked)
        const checks: Array<{ label: string; pass: boolean; warn?: boolean; detail?: string }> = [
          {
            label: "Background worker is running",
            pass: diag.workerFleet.present && (diag.workerFleet.complete ?? false),
            detail: diag.workerFleet.present
              ? `${diag.workerFleet.count} worker(s)${diag.workerFleet.oldestHeartbeatAgeMs !== undefined ? `, ${Math.round(diag.workerFleet.oldestHeartbeatAgeMs / 1000)}s ago` : ""}`
              : (diag.workerFleet.errorCode ?? "none found — start worker process"),
          },
          {
            label: "Server environment is known",
            pass: !!diag.environmentIdentity,
            detail: diag.environmentIdentity ?? "unknown",
          },
          {
            label: "All workers are present",
            pass: diag.workerFleet.present && (diag.workerFleet.complete ?? false),
            detail: diag.workerFleet.complete ? `${diag.workerFleet.count} worker(s) confirmed` : "scan incomplete",
          },
          {
            label: "Work queues match",
            pass: diag.inventory.topologyMatch !== false,
            detail: diag.inventory.topologyMatch === false ? "topology hash mismatch" : (diag.queueTopologyHash.slice(0, 12) + "…"),
          },
          {
            label: "Release record is current",
            pass: diag.inventory.present && !diag.inventory.expired,
            detail: diag.inventory.present ? (diag.inventory.expired ? "expired" : "present") : "missing",
          },
          {
            label: "Web app version is known",
            pass: apiShaOk,
            detail: diag.deployedReleaseSha ? diag.deployedReleaseSha.slice(0, 12) + "…" : "missing",
          },
          {
            label: "Worker version is known",
            // SHA equality is diagnostic — mark as pass, use warn=shasDiffer for yellow
            pass: diag.workerFleet.present,
            warn: shasDiffer,
            detail: workerReleaseSha
              ? (shasDiffer ? `${workerReleaseSha.slice(0, 12)}… (differs from API)` : `${workerReleaseSha.slice(0, 12)}… (matches)`)
              : (diag.workerFleet.present ? "checking…" : "no heartbeat"),
          },
          {
            label: "Same version everywhere",
            pass: true,  // never a hard gate
            warn: shasDiffer,
            detail: shasDiffer ? "Versions differ, for information only" : "matches",
          },
          {
            label: "Deployment record is valid",
            pass: diag.inventory.present && !diag.inventory.ambiguous && !diag.inventory.expired,
            detail: diag.inventory.ambiguous ? "ambiguous — run convergence" : diag.inventory.present ? (diag.inventory.expired ? "expired" : `issued ${diag.inventory.issuedAt ? new Date(diag.inventory.issuedAt).toLocaleTimeString() : "?"}`) : "missing — issue attestation",
          },
          {
            label: "Release approval is current",
            pass: diag.attestation.present,
            detail: diag.attestation.present
              ? `expires ${new Date(diag.attestation.expiresAt!).toLocaleTimeString()}`
              : diag.closedGateReason ?? "missing",
          },
          {
            label: "Paid lookups allowed for the release",
            pass: diag.attestation.present && diag.inventory.present && diag.workerFleet.present,
            detail: diag.closedGateReason ? `Blocked: ${diag.closedGateReason}` : "Gate open",
          },
        ];

        const hardFails = checks.filter((c) => !c.pass && !c.warn);
        const warnings = checks.filter((c) => c.warn);
        const allPass = hardFails.length === 0;

        return (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Certified release checks</CardTitle>
                  <CardDescription className="text-xs mt-0.5">Checks for the separate certified release. They do not start or stop routine outreach.</CardDescription>
                </div>
                {allPass ? (
                  warnings.length > 0 ? (
                    <Badge className="shrink-0 bg-yellow-100 text-yellow-800 border-yellow-300 hover:bg-yellow-100" variant="outline">
                      <AlertTriangle className="h-3 w-3 mr-1" /> Versions differ
                    </Badge>
                  ) : (
                    <Badge className="shrink-0 bg-green-100 text-green-800 border-green-300 hover:bg-green-100" variant="outline">
                      <CheckCircle className="h-3 w-3 mr-1" /> All checks pass
                    </Badge>
                  )
                ) : (
                  <Badge className="shrink-0 bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100" variant="outline">
                    <AlertTriangle className="h-3 w-3 mr-1" /> {hardFails.length === 1 ? "1 check needs attention" : `${hardFails.length} checks need attention`}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {diag.shaReleaseWarning && (
                <p className="mb-3 text-xs text-muted-foreground">The web app and the workers are on different versions. That is normal just after a release, and clears when the workers restart.</p>
              )}
              <ul className="grid gap-x-6 sm:grid-cols-2" data-testid="release-checks">
                {checks.map((c) => {
                  const warn = !!c.warn && c.pass;
                  const Icon = c.pass && !warn ? CheckCircle : AlertTriangle;
                  return (
                    <li key={c.label} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
                      <span>{c.label}</span>
                      <span className={`inline-flex shrink-0 items-center gap-1 text-xs ${c.pass && !warn ? "text-green-700 dark:text-green-400" : "text-amber-800 dark:text-amber-300"}`}>
                        <Icon className="h-3.5 w-3.5" aria-hidden /> {plainCheckResult(c)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <TechnicalDetails label="Technical details" testId="release-checks-technical-details" text={checks.map((c) => `${c.label}: ${plainCheckResult(c)}${c.detail ? ` (${c.detail})` : ""}`).join("\n")} />
            </CardContent>
          </Card>
        );
      })()}

      </NamedDisclosure>
      {/* Paid provider controls and emergency stop (relocated from the retired pilot panel) */}
      <PaidProviderControlsPanel />
    </div>
  );
}
