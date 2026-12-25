import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { leadSourceLabel } from "@/lib/outreach-labels";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

type Census = {
  policyVersion: number;
  policyHash?: string;
  algorithm?: { id: string; version: number; hash: string };
  sources: Array<{ source: string; stagedCount: number }>;
  candidates: Array<{
    occurrenceId: string; sourceType: string; sourceSystem: string;
    sourceKeyHash: string; sourceObservedAt: string;
  }>;
};
type Preview = {
  policy: { version: number; hash: string };
  total: number; dispositionCounts: Record<string, number>;
  effectAuthorized: false;
};
type Run = {
  runId: string; state: string; totalCount: number; selectedCount: number;
  reviewCount: number; terminalCount: number;
};
type RunStatus = Omit<Run, "runId"> & { id: string };

type StagingRunState = {
  runId: string;
  status: string;
  startedAt?: string;
  completedAt?: string;
  failedAt?: string;
  stalledAt?: string;
  stallReason?: string;
  timedOut?: boolean;
  created?: number;
  replayed?: number;
  total?: number;
  skippedUnattested?: number;
  sourceResults?: Record<string, number | string>;
  error?: string;
  // Heartbeat fields written by the onProgress microbatch callback
  lastHeartbeat?: string;
  currentStage?: string;
  completedItems?: number;
  totalItems?: number;
};

type PilotCohortFunnel = {
  pilotDefinition: {
    id: string | null;
    level: number;
    countyScope: string[];
    verticalScope: string[];
    maxCohortSize: number;
  };
  funnel: {
    totalSourceRecordsStaged: number;
    totalDecided: number;
    undecided: number;
    outsideGeography: number;
    existingRelationship: number;
    insufficientEvidence: number;
    inactiveEntity: number;
    excluded: number;
    duplicate: number;
    reviewRequired: number;
    automaticallyEligible: number;
    handoffsCreated: number;
    terminalWithoutHandoff: number;
  };
  eligibleSummary: string | null;
  lastQualificationRun: {
    runId: string;
    completedAt: string;
    policyId: string;
    policyHash: string;
    handoffCount: number;
    actorId: string;
  } | null;
};

/** Where the lead came from, in words. The stored codes are table names. */
const SOURCES: Record<string, string> = {
  prospects: "Prospect list", prospect: "Prospect list", sunbiz_entities: "Florida business registry", provider_csv_rows: "Uploaded files",
  sdr_merchants: "SDR leads", lead_discovery_results: "Business searches", master_leads: "Imported leads", public_web: "Public websites",
};
const sourceLabel = (code: string) => SOURCES[code] ?? leadSourceLabel(code);
const OUTCOMES: Record<string, string> = {
  automatically_eligible: "qualify", review_required: "need review", insufficient_evidence: "do not have enough information", outside_geography: "are outside the area",
  existing_relationship: "are already customers or contacts", inactive_entity: "are closed", excluded: "are excluded", duplicate: "are duplicates",
};

export function SouthFloridaQualificationPanel() {
  const { toast } = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<Preview | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [stagingRun, setStagingRun] = useState<StagingRunState | null>(null);
  const [showCohortFunnel, setShowCohortFunnel] = useState(false);
  // Operator-controlled cohort size (1–50).  Default 10 for the pre-pilot proof.
  const [limitPerSource, setLimitPerSource] = useState(10);
  // Track whether we've already fired the completion toast for this run.
  const stagingCompletedRef = useRef<string | null>(null);

  // Pilot cohort funnel query — loaded on demand
  const pilotCohortQuery = useQuery<PilotCohortFunnel>({
    queryKey: ["/api/cro03a/pilot-cohort/eligible"],
    queryFn: async () => {
      const response = await fetch("/api/cro03a/pilot-cohort/eligible", { credentials: "include" });
      if (!response.ok) throw new Error("The totals could not be loaded.");
      return response.json();
    },
    enabled: showCohortFunnel,
    staleTime: 30_000,
  });

  // On mount: check if there's an in-progress staging run from before the
  // last page refresh. Restores the runId into state so polling resumes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/cro03a/source-census/latest-run", { credentials: "include" });
        if (!res.ok || cancelled) return;
        const data: StagingRunState = await res.json();
        if (cancelled) return;
        // Only restore if the run is still active (queued or running).
        // Terminal states don't need polling but we surface a one-time note.
        if (data.status === "queued" || data.status === "running") {
          setStagingRun(data);
        }
      } catch { /* best-effort — silently ignore */ }
    })();
    return () => { cancelled = true; };
  }, []);
  const census = useQuery<Census>({
    queryKey: ["/api/cro03a/source-census"],
    queryFn: async () => {
      const response = await fetch("/api/cro03a/source-census", { credentials: "include" });
      if (!response.ok) throw new Error("The leads could not be loaded.");
      return response.json();
    },
    refetchInterval: 30_000,
  });
  const runStatus = useQuery<RunStatus>({
    queryKey: ["/api/cro03a/runs", run?.runId],
    enabled: Boolean(run?.runId && (run.state === "queued" || run.state === "running")),
    queryFn: async () => {
      const response = await fetch(`/api/cro03a/runs/${run!.runId}`, { credentials: "include" });
      if (!response.ok) throw new Error("Progress could not be loaded.");
      return response.json();
    },
    refetchInterval: 2_000,
    refetchIntervalInBackground: true,
  });
  useEffect(() => {
    if (!runStatus.data) return;
    const updated = { ...runStatus.data, runId: runStatus.data.id };
    setRun(updated);
    if (runStatus.data.state === "completed") {
      queryClient.invalidateQueries({ queryKey: ["/api/cro03a/source-census"] });
      // Zero-handoff completion: treat as a successful terminal result.
      // Do NOT invoke any downstream admission/enrichment command — the handoffs
      // array would be empty and the admission endpoint would reject it.
      // Show an informational toast and return without calling cro03b/commands.
      if (Number(runStatus.data.selectedCount ?? 0) === 0) {
        toast({
          title: "Check finished, no lead qualified",
          description: `${plural(Number(runStatus.data.terminalCount ?? 0), "lead")} checked. Nothing was sent to enrichment.`,
        });
        return;
      }
      // selectedCount > 0: handoffs exist; downstream admission may proceed when
      // the operator explicitly initiates it. No automatic call is made here.
    }
  }, [runStatus.data]);

  // ── Census staging run polling ──────────────────────────────────────────────
  // stageMutation only fires the POST and captures the initial runId.
  // A separate useQuery polls the status endpoint every 3 s while in progress.
  const stagingActive = stagingRun !== null &&
    (stagingRun.status === "queued" || stagingRun.status === "running");

  const stagingPollQuery = useQuery<StagingRunState>({
    queryKey: ["/api/cro03a/source-census/stage", stagingRun?.runId],
    enabled: stagingActive,
    queryFn: async () => {
      const response = await fetch(
        `/api/cro03a/source-census/stage/${encodeURIComponent(stagingRun!.runId)}`,
        { credentials: "include" },
      );
      if (!response.ok) throw new Error("Progress could not be loaded.");
      return response.json();
    },
    refetchInterval: 3_000,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    if (!stagingPollQuery.data) return;
    const data = stagingPollQuery.data;
    setStagingRun(data);
    const alreadyFired = stagingCompletedRef.current === data.runId;
    if (alreadyFired) return;
    if (data.status === "completed") {
      stagingCompletedRef.current = data.runId;
      queryClient.invalidateQueries({ queryKey: ["/api/cro03a/source-census"] });
      toast({ title: `${plural(data.created ?? 0, "lead")} gathered`, description: data.replayed ? `${plural(data.replayed, "lead")} had been gathered before.` : undefined });
    } else if (data.status === "failed") {
      stagingCompletedRef.current = data.runId;
      toast({ title: "The leads were not gathered", description: "Try again. If it keeps failing, ask support.", variant: "destructive" });
    } else if (data.status === "stalled") {
      stagingCompletedRef.current = data.runId;
      toast({
        title: "Gathering leads stopped early",
        description: "Nothing was lost. Start it again.",
        variant: "destructive",
      });
    }
  }, [stagingPollQuery.data]);


  const occurrenceIds = useMemo(() => [...selected].sort(), [selected]);
  const previewMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/cro03a/preview", { occurrenceIds })).json(),
    onSuccess: (data: Preview) => setPreview(data),
    onError: (error: Error) => toast({ title: "The preview did not run", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const runMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/cro03a/runs", {
      occurrenceIds, idempotencyKey: crypto.randomUUID(),
    })).json(),
    onSuccess: (data: Run) => {
      setRun(data);
      toast({ title: "Check started", description: "Progress shows below." });
    },
    onError: (error: Error) => toast({ title: "The check did not start", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const stageMutation = useMutation({
    mutationFn: async () => {
      const idempotencyKey = `census-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const res = await apiRequest("POST", "/api/cro03a/source-census/stage", {
        limitPerSource,
        idempotencyKey,
      });
      const initial: StagingRunState = await res.json();
      return initial;
    },
    onSuccess: (data: StagingRunState) => {
      stagingCompletedRef.current = null;
      setStagingRun(data);
      // If the server returned an already-terminal state (e.g. replayed completed run),
      // surface the result immediately without waiting for polling.
      if (data.status === "completed") {
        stagingCompletedRef.current = data.runId;
        queryClient.invalidateQueries({ queryKey: ["/api/cro03a/source-census"] });
        toast({
          title: `${plural(data.created ?? 0, "lead")} gathered`,
        });
      } else if (data.status === "failed") {
        stagingCompletedRef.current = data.runId;
        toast({ title: "The leads were not gathered", description: "Try again. If it keeps failing, ask support.", variant: "destructive" });
      }
      // queued/running → polling takes over via stagingPollQuery
    },
    onError: (error: Error) => toast({ title: "The leads were not gathered", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const cancelMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/cro03a/runs/${run?.runId}/cancel`, {})).json(),
    onSuccess: () => setRun((current) => current ? { ...current, state: "cancelled" } : current),
    onError: (error: Error) => toast({ title: "The check was not cancelled", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const candidates = census.data?.candidates ?? [];
  const running = run && (run.state === "queued" || run.state === "running");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Qualification check</CardTitle>
        <CardDescription>
          Checks gathered leads against the South Florida program using what the CRM already knows. It costs nothing, contacts nobody and changes no records.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <section className="space-y-3" aria-labelledby="qualification-gather">
          <h3 id="qualification-gather" className="font-semibold">1. Gather leads to check</h3>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">Leads from each source, 1 to 50
              <Input
                type="number" inputMode="numeric" min={1} max={50} value={limitPerSource}
                disabled={stageMutation.isPending || stagingActive}
                onChange={(e) => setLimitPerSource(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
                className="mt-1 min-h-11 w-28"
              />
            </label>
            <Button variant="outline" className="min-h-11" disabled={stageMutation.isPending || stagingActive} onClick={() => stageMutation.mutate()}>
              {stagingActive || stageMutation.isPending ? "Gathering leads" : "Gather leads"}
            </Button>
          </div>
          {stagingRun && stagingActive && (
            <p role="status" className="text-sm text-muted-foreground">
              Gathering leads{stagingRun.completedItems !== undefined && stagingRun.totalItems !== undefined ? `, ${stagingRun.completedItems} of ${stagingRun.totalItems} done` : ""}.
            </p>
          )}
          {census.data && <p className="text-sm text-muted-foreground">
            {census.data.sources.some((source) => source.stagedCount > 0)
              ? `Gathered so far: ${census.data.sources.filter((source) => source.stagedCount > 0).map((source) => `${sourceLabel(source.source)} ${source.stagedCount.toLocaleString()}`).join(", ")}.`
              : "None of the sources has gathered leads yet."}
          </p>}
        </section>

        <section className="space-y-3 border-t pt-4" aria-labelledby="qualification-check">
          <h3 id="qualification-check" className="font-semibold">2. Choose leads and check them</h3>
          {census.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading leads</p>
            : census.isError ? <div role="alert" className="space-y-2 text-sm"><p>The leads could not be loaded.</p><Button variant="outline" className="min-h-11" onClick={() => void census.refetch()}>Try again</Button></div>
            : candidates.length === 0 ? <p className="text-sm text-muted-foreground">No leads to check yet. Gather some first.</p>
            : <ul className="max-h-80 overflow-auto rounded-md border">
              {candidates.map((candidate) => (
                <li key={candidate.occurrenceId} className="border-b last:border-b-0">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <Checkbox
                      checked={selected.has(candidate.occurrenceId)}
                      onCheckedChange={() => setSelected((current) => {
                        const next = new Set(current);
                        next.has(candidate.occurrenceId) ? next.delete(candidate.occurrenceId) : next.add(candidate.occurrenceId);
                        return next;
                      })}
                    />
                    <span className="min-w-0 flex-1">{sourceLabel(candidate.sourceType)} lead {candidate.sourceKeyHash.slice(0, 6)}</span>
                    <span className="text-muted-foreground">{formatBusinessDate(candidate.sourceObservedAt)}</span>
                  </label>
                </li>
              ))}
            </ul>}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="min-h-11" disabled={!selected.size || previewMutation.isPending} onClick={() => previewMutation.mutate()}>
              {previewMutation.isPending ? "Previewing" : "Preview the result"}
            </Button>
            <Button className="min-h-11" disabled={!selected.size || runMutation.isPending || !!running} onClick={() => runMutation.mutate()}>
              {selected.size ? `Check ${plural(selected.size, "lead")}` : "Check leads"}
            </Button>
            {running && <Button variant="outline" className="min-h-11" onClick={() => cancelMutation.mutate()} disabled={cancelMutation.isPending}>Cancel check</Button>}
            {!selected.size && candidates.length > 0 && <span className="text-sm text-muted-foreground">Choose at least one lead.</span>}
          </div>
          {preview && <p role="status" className="text-sm">Preview: {Object.entries(preview.dispositionCounts).map(([key, count]) => `${count} ${OUTCOMES[key] ?? plainLabel(key).toLowerCase()}`).join(", ")}.</p>}
          {run && run.state === "completed" && Number(run.selectedCount ?? 0) === 0 && (
            <p role="status" className="text-sm">Check finished. None of the {plural(Number(run.totalCount), "lead")} qualified. Nothing was sent to enrichment.</p>
          )}
          {run && !(run.state === "completed" && Number(run.selectedCount ?? 0) === 0) && (
            <p role="status" className="text-sm">
              {running ? "Check running." : `${plainLabel(run.state)}.`} {run.terminalCount} of {run.totalCount} checked, {run.selectedCount} qualified, {run.reviewCount} need review.
            </p>
          )}
        </section>

        <section className="border-t pt-2">
          <Button variant="ghost" className="min-h-11 px-0 hover:bg-transparent hover:underline" aria-expanded={showCohortFunnel} onClick={() => setShowCohortFunnel((v) => !v)}>
            {showCohortFunnel ? "Hide totals" : "Show totals for every lead checked"}
          </Button>
          {showCohortFunnel && (pilotCohortQuery.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading totals</p>
            : pilotCohortQuery.isError ? <div role="alert" className="space-y-2 text-sm"><p>The totals could not be loaded.</p><Button variant="outline" className="min-h-11" onClick={() => void pilotCohortQuery.refetch()}>Try again</Button></div>
            : pilotCohortQuery.data ? (() => {
              const { pilotDefinition, funnel, lastQualificationRun } = pilotCohortQuery.data;
              const rows: Array<[string, number]> = [
                ["Gathered", funnel.totalSourceRecordsStaged], ["Checked", funnel.totalDecided], ["Not checked yet", funnel.undecided],
                ["Qualify", funnel.automaticallyEligible], ["Need review", funnel.reviewRequired], ["Not enough information", funnel.insufficientEvidence],
                ["Outside the area", funnel.outsideGeography], ["Already a customer or contact", funnel.existingRelationship], ["Closed business", funnel.inactiveEntity],
                ["Excluded or duplicate", funnel.excluded + funnel.duplicate], ["Sent to enrichment", funnel.handoffsCreated], ["Checked, not sent on", funnel.terminalWithoutHandoff],
              ];
              return (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Current program: {pilotDefinition.verticalScope.map((item) => plainLabel(item)).join(", ")} in {pilotDefinition.countyScope.map((item) => plainLabel(item)).join(", ")}, up to {pilotDefinition.maxCohortSize} businesses.
                  </p>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
                    {rows.map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value.toLocaleString()}</dd></div>)}
                  </dl>
                  <p className="text-sm">{lastQualificationRun ? `Last check: ${formatBusinessDateTime(lastQualificationRun.completedAt)}, ${plural(lastQualificationRun.handoffCount, "lead")} sent to enrichment.` : "No check has finished yet."}</p>
                </div>
              );
            })() : null)}
        </section>
        <TechnicalDetails testId="qualification-technical" label="Technical details" text={[
          `Policy version ${census.data?.policyVersion ?? "not loaded"}${census.data?.policyHash ? `, ${census.data.policyHash}` : ""}`,
          run && `Run ${run.runId}`, stagingRun && `Gathering run ${stagingRun.runId}, ${stagingRun.status}${stagingRun.error ? `, ${stagingRun.error}` : ""}${stagingRun.stallReason ? `, ${stagingRun.stallReason}` : ""}`,
          pilotCohortQuery.data?.lastQualificationRun && `Last finished run ${pilotCohortQuery.data.lastQualificationRun.runId}, policy ${pilotCohortQuery.data.lastQualificationRun.policyHash}`,
        ].filter(Boolean).join("\n")} />
      </CardContent>
    </Card>
  );
}
