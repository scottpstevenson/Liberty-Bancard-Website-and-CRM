import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Clock3, Database, Loader2, Shield, ShieldAlert, XCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { getApiErrorMessage, valueOrUnknown } from "@/lib/ghlTruth";
import { useToast } from "@/hooks/use-toast";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { GhlNativeReviewForm, type GhlApprovalStatus, type GhlNativeSafetySnapshot } from "@/components/dashboard/GhlNativeReviewForm";

interface NativeReview {
  state: string | null;
  reviewedAt: string | null;
  evidenceReference: string | null;
  allowedOperations: Array<{
    method: string;
    path: string;
    fields: string[];
    tags: string[];
    stageIds: string[];
    safetyEvidence: string;
    purpose: string;
    customFieldIds: string[];
  }> | null;
}

interface SyncControl {
  enabled: boolean;
  transitioning?: boolean;
  permissionsEnabled: boolean;
  epoch: number;
  ownerProfile: string | null;
  selectedRuntime: string | null;
  nativeReview: NativeReview | null;
}

interface SyncTruth {
  control: SyncControl | null;
  errors: { control: string | null; runtime: string | null } | null;
  runtime: {
    owner: {
      profile: string | null;
      processProfile: string | null;
      releaseSha: string | null;
      deploymentIdentity: string | null;
      processIdentity: string | null;
      heartbeatAt: string | null;
      heartbeatFresh: boolean | null;
      leaseExpiresAt: string | null;
      state: string | null;
    } | null;
    worker: {
      selected: boolean | null;
      active: boolean | null;
      profile: string | null;
      state: string | null;
    } | null;
    queueBacklog: {
      waiting: number | null;
      active: number | null;
      delayed: number | null;
      failed: number | null;
    } | null;
    metrics: {
      currentEntityCounts: {
        contacts: Record<string, number | null> | null;
        deals: Record<string, number | null> | null;
        providerProjections: Record<string, number | null> | null;
      } | null;
      historicEntityCounts: Record<string, { syncedCount: number | null; errorCount: number | null }> | null;
    } | null;
    blockedDeferred: {
      count: number | null;
      lastAt: string | null;
      lastEntityType: string | null;
      lastReason: string | null;
    } | null;
    exportBacklog?: {
      eligiblePending: number; eligibleRetryDue: number; eligibleRetryWaiting: number; processing: number;
      heldHistorical: number; eligibleLinkedUpdates?: number; eligibleCreates?: number; localOnlyOrTest: number; ambiguous: number; terminal: number; succeeded: number;
      deferralsTotal: number; oldestEligibleAt: string | null; oldestHeldAt: string | null; asOf: string;
    } | null;
    lastTick?: { at?: string; outcome?: string; reason?: string; error?: string | null; circuitState?: string } | null;
    exportPolicy?: { currentIntakeSince: string | null; existingPopulationEnabled?: boolean; legacyPhases: Record<string, boolean> | null } | null;
    errors: Record<string, string | null> | null;
  } | null;
}

interface NativeSafetyResponse extends GhlNativeSafetySnapshot {
  reason?: string | null;
  warning?: string | null;
}

function showTime(value: string | null | undefined): string {
  if (!value) return "Unknown";
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? value : formatBusinessDateTime(value);
}

const readable = (value: string | number | boolean | null | undefined) =>
  typeof value === "boolean" ? (value ? "Yes" : "No")
    : typeof value === "string" && /^[a-z]+(_[a-z]+)*$/.test(value) ? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ")
      : valueOrUnknown(value);
const sentence = (text: string) => { const plain = text.trim().toLowerCase(); return plain.charAt(0).toUpperCase() + plain.slice(1); };

function TruthValue({ label, value }: { label: string; value: string | number | boolean | null | undefined }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium break-words">{readable(value)}</div>
    </div>
  );
}

function flattenMetrics(value: unknown, prefix = ""): Array<{ label: string; value: string | number | boolean | null }> {
  if (value === null || value === undefined || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return [{ label: prefix || "Metric", value: value as string | number | boolean | null }];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => flattenMetrics(item, `${prefix} ${index + 1}`.trim()));
  }
  if (typeof value === "object") {
    return Object.entries(value).flatMap(([key, nested]) =>
      flattenMetrics(nested, `${prefix} ${key.replace(/([A-Z])/g, " $1")}`.trim())
    );
  }
  return [{ label: prefix || "Metric", value: null }];
}

export function GhlSyncControlCard({ canControl, summaryOnly = false }: { canControl: boolean; summaryOnly?: boolean }) {
  const { toast } = useToast();
  const [ownerProfileDraft, setOwnerProfileDraft] = useState("");
  const controlQuery = useQuery<{ control: SyncControl }>({
    queryKey: ["/api/admin/ghl/sync-control"],
    enabled: canControl,
    retry: false,
    refetchInterval: 30_000,
  });
  const truthQuery = useQuery<SyncTruth>({
    queryKey: ["/api/admin/ghl/sync-truth"],
    enabled: canControl,
    retry: false,
    refetchInterval: 15_000,
  });
  const nativeSafetyQuery = useQuery<NativeSafetyResponse>({
    queryKey: ["/api/admin/ghl/native-trigger-safety"],
    enabled: canControl,
    retry: false,
    refetchInterval: 30_000,
  });

  const control = controlQuery.data?.control ?? truthQuery.data?.control ?? null;
  const truth = truthQuery.data;

  useEffect(() => {
    setOwnerProfileDraft(control?.ownerProfile ?? "");
  }, [control?.ownerProfile]);

  const patchControl = useMutation({
    mutationFn: async (change: Record<string, unknown>) => {
      if (!control) throw new Error("The sync switch did not load. Refresh the page, then try again.");
      const response = await apiRequest("PATCH", "/api/admin/ghl/sync-control", {
        expectedEpoch: control.epoch,
        ...change,
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/sync-control"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/sync-truth"] });
      toast({ title: "GoHighLevel sync saved" });
    },
    onError: (error) => toast({
      title: "GoHighLevel sync was not changed",
      description: getApiErrorMessage(error, "Refresh the page, then try again."),
      variant: "destructive",
    }),
  });

  const [revokeReason, setRevokeReason] = useState("");
  const revokeReview = useMutation({
    mutationFn: async () => {
      if (!control) throw new Error("GHL sync control is unavailable; refresh before revoking.");
      const response = await apiRequest("POST", "/api/admin/ghl/native-trigger-safety/revoke", {
        expectedEpoch: control.epoch, reason: revokeReason.trim(),
      });
      return response.json();
    },
    onSuccess: () => {
      setRevokeReason("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/sync-control"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/sync-truth"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/native-trigger-safety"] });
      toast({ title: "Approval revoked", description: "CRM writes that depend on the review are blocked until a new review is recorded." });
    },
    onError: (error) => toast({
      title: "Could not revoke the approval",
      description: getApiErrorMessage(error, "The revocation was not accepted."),
      variant: "destructive",
    }),
  });

  const nativeSafety = nativeSafetyQuery.data;
  const approval = nativeSafety?.approval ?? null;
  const approvalLabels: Record<GhlApprovalStatus, string> = {
    approved_unchanged: "Approved — configuration unchanged",
    verification_unavailable: "Verification temporarily unavailable",
    review_required_changed: "Review required — configuration changed",
    revoked: "Revoked",
    review_required: "Review required — no approved review on file",
  };
  const owner = truth?.runtime?.owner;
  const worker = truth?.runtime?.worker;
  const backlog = truth?.runtime?.queueBacklog;
  const isTruthUnavailable = truthQuery.isError || !truth || !truth.runtime;
  const exportBacklog = truth?.runtime?.exportBacklog;
  const waitingToSend = exportBacklog ? exportBacklog.eligiblePending + exportBacklog.eligibleRetryDue + exportBacklog.eligibleRetryWaiting : null;
  const syncSentence = waitingToSend === null ? "How many contacts are waiting to be sent is not known right now."
    : waitingToSend === 0 ? "No contact changes are waiting to be sent."
    : `${plural(waitingToSend, "contact change")} ${waitingToSend === 1 ? "is" : "are"} waiting to be sent${control?.enabled ? "." : ". Nothing goes out while this is off."}`;
  const nativeReviewCurrent = !nativeSafetyQuery.isError
    && nativeSafety?.state === "reviewed_current"
    && nativeSafety.nativeReview?.state === "approved";

  return (
    <Card data-testid="card-ghl-sync-control">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4" />
              Updates sent to GoHighLevel
              {control ? (
                <Badge variant={control.enabled ? "default" : "secondary"}>
                  {control.transitioning ? "Changing" : control.enabled ? "On" : "Off"}
                </Badge>
              ) : (
                <Badge variant="outline">Not known</Badge>
              )}
            </CardTitle>
            <CardDescription className="mt-1">
              Copies contact and deal changes from this CRM to GoHighLevel. It never sends a message. Updates coming in from GoHighLevel have their own switch.
            </CardDescription>
          </div>
          {truthQuery.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Refreshing sync truth" />}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {control?.transitioning && (
          <Alert>
            <AlertDescription>
              The switch is changing. Updates already on their way are finishing, and new ones are blocked until then.
            </AlertDescription>
          </Alert>
        )}
        {!canControl && (
          <Alert>
            <Shield className="h-4 w-4" />
            <AlertDescription>Only an administrator can see this.</AlertDescription>
          </Alert>
        )}
        {controlQuery.isError && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertDescription>We could not load the sync switch, so we do not know if sync is on or off.</AlertDescription>
          </Alert>
        )}
        {truthQuery.isError && (
          <Alert variant="destructive" data-testid="alert-ghl-truth-unavailable">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              We could not check what is running. Treat the sync as not confirmed until this loads.
            </AlertDescription>
          </Alert>
        )}

        {!summaryOnly && control && canControl && (
          <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" data-testid="section-ghl-sync-control" role="group" aria-label="Outgoing CRM export controls">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Send contact and deal changes</div>
                <div className="text-xs text-muted-foreground">Names, phones, emails, companies and deals</div>
              </div>
              <Switch
                checked={control.enabled}
                disabled={patchControl.isPending}
                onCheckedChange={(enabled) => patchControl.mutate({ enabled })}
                aria-label="Enable GHL CRM sync"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Send opt-outs and consent</div>
                <div className="text-xs text-muted-foreground">Has its own switch</div>
              </div>
              <Switch
                checked={control.permissionsEnabled}
                disabled={patchControl.isPending}
                onCheckedChange={(permissionsEnabled) => patchControl.mutate({ permissionsEnabled })}
                aria-label="Enable GHL permission field writes"
              />
            </div>
          </div>
        )}

        {!isTruthUnavailable && <p className="text-sm" data-testid="text-ghl-sync-plain">{syncSentence}</p>}
        {!nativeReviewCurrent && !nativeSafetyQuery.isLoading && <p className="text-sm text-muted-foreground">Changes to tags, stages and custom fields in GoHighLevel are blocked until an administrator records a review of its workflows.</p>}

        <TechnicalSection title={summaryOnly ? "Technical details" : "Technical details and workflow review"} keepMounted={!summaryOnly} testId="technical-ghl-sync">
        {!summaryOnly && control && canControl && <div className="space-y-2" role="group" aria-label="Which server runs the sync">
          <p className="text-sm font-medium">Which server runs the sync</p>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Input
                aria-label="GHL sync owner profile"
                value={ownerProfileDraft}
                onChange={(event) => setOwnerProfileDraft(event.target.value)}
                placeholder="Job group in charge"
                className="min-w-0 flex-1 basis-48"
              />
              <Button
                variant="outline"
                disabled={patchControl.isPending || ownerProfileDraft === (control.ownerProfile ?? "")}
                onClick={() => patchControl.mutate({ ownerProfile: ownerProfileDraft.trim() || null })}
              >
                Save job group
              </Button>
              <Button
                variant="outline"
                disabled={patchControl.isPending}
                onClick={() => patchControl.mutate({ selectCurrentRuntime: true })}
              >
                Use this server
              </Button>
            </div>
            <div className="text-xs text-muted-foreground">
              If someone else changes this first, refresh and try again. Version {control.epoch}.
            </div>
        </div>}
        <section aria-label="GHL sync runtime truth" data-testid="section-ghl-runtime-truth">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Database className="h-4 w-4 text-muted-foreground" />
            What is running now
          </h3>
          {isTruthUnavailable ? (
            <p className="text-sm text-muted-foreground">
              Unknown. The server has not reported what is running.
              {truth?.errors?.runtime ? ` ${truth.errors.runtime}` : ""}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <TruthValue label="Job group in charge" value={owner?.profile} />
                <TruthValue label="Job group running" value={owner?.processProfile} />
                <TruthValue label="Release" value={owner?.releaseSha} />
                <TruthValue label="Deployment" value={owner?.deploymentIdentity} />
                <TruthValue label="Server process" value={owner?.processIdentity} />
                <TruthValue label="State" value={owner?.state} />
                <TruthValue label="Chosen server" value={control?.selectedRuntime} />
                <TruthValue label="Background job group" value={worker?.profile} />
                <TruthValue label="Background job" value={worker?.state} />
                <TruthValue label="Job switched on" value={worker?.selected} />
                <TruthValue label="Job running" value={worker?.active} />
                <TruthValue label="Last signal" value={showTime(owner?.heartbeatAt)} />
                <TruthValue label="Signal is recent" value={owner?.heartbeatFresh} />
                <TruthValue label="Current turn ends" value={showTime(owner?.leaseExpiresAt)} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                <span><Clock3 className="mr-1 inline h-3 w-3" />In charge: {valueOrUnknown(control?.ownerProfile)}</span>
                <span>Sync on: {readable(control?.enabled)}</span>
                <span>Permission changes sent: {readable(control?.permissionsEnabled)}</span>
              </div>
              <div className="mt-3 rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">Waiting to send</div>
                {backlog ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <TruthValue label="Waiting" value={backlog.waiting} />
                    <TruthValue label="Active" value={backlog.active} />
                    <TruthValue label="Delayed" value={backlog.delayed} />
                    <TruthValue label="Failed" value={backlog.failed} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Unknown. The queue has not reported.</p>
                )}
              </div>
              {truth.runtime && (
                <div className="mt-3">
                  <div className="mb-2 text-sm font-medium">Counts</div>
                  {truth.runtime.metrics ? <div className="space-y-3">
                    {truth.runtime.metrics.currentEntityCounts && (
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">In the CRM now</div>
                        {flattenMetrics(truth.runtime.metrics.currentEntityCounts).length ? (
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {flattenMetrics(truth.runtime.metrics.currentEntityCounts).map(({ label, value }, index) => (
                            <TruthValue key={`${label}-${index}`} label={sentence(label)} value={value} />
                          ))}
                          </div>
                        ) : <p className="text-sm text-muted-foreground">Unknown. No counts reported.</p>}
                      </div>
                    )}
                    {truth.runtime.metrics.historicEntityCounts && (
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">Since sync began</div>
                        {flattenMetrics(truth.runtime.metrics.historicEntityCounts).length ? (
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {flattenMetrics(truth.runtime.metrics.historicEntityCounts).map(({ label, value }, index) => (
                            <TruthValue key={`${label}-${index}`} label={sentence(label)} value={value} />
                          ))}
                          </div>
                        ) : <p className="text-sm text-muted-foreground">Unknown. No counts reported.</p>}
                      </div>
                    )}
                    {!truth.runtime.metrics.currentEntityCounts && !truth.runtime.metrics.historicEntityCounts && (
                      <p className="text-sm text-muted-foreground">Unknown. No counts reported.</p>
                    )}
                  </div> : <p className="text-sm text-muted-foreground">Unknown. No counts reported.</p>}
                </div>
              )}
              {truth.runtime && (
                <div className="mt-3 rounded-md border p-3">
                  <div className="mb-2 text-sm font-medium">Held back</div>
                  {truth.runtime.blockedDeferred ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <TruthValue label="Count" value={truth.runtime.blockedDeferred.count} />
                      <TruthValue label="Last time" value={showTime(truth.runtime.blockedDeferred.lastAt)} />
                      <TruthValue label="Last record type" value={truth.runtime.blockedDeferred.lastEntityType} />
                      <TruthValue label="Last reason" value={truth.runtime.blockedDeferred.lastReason} />
                    </div>
                  ) : <p className="text-sm text-muted-foreground">Unknown. Held work has not been reported.</p>}
                </div>
              )}
              {truth.runtime && (
                <div className="mt-3 rounded-md border p-3" data-testid="section-ghl-export-backlog">
                  <div className="mb-2 text-sm font-medium">Outgoing contact export</div>
                  {truth.runtime.exportBacklog ? (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <TruthValue label="Eligible, waiting to run" value={truth.runtime.exportBacklog.eligiblePending + truth.runtime.exportBacklog.eligibleRetryDue} />
                        <TruthValue label="of which updates to existing GHL records" value={truth.runtime.exportBacklog.eligibleLinkedUpdates} />
                        <TruthValue label="of which creates of missing records" value={truth.runtime.exportBacklog.eligibleCreates} />
                        <TruthValue label="Scheduled retry" value={truth.runtime.exportBacklog.eligibleRetryWaiting} />
                        <TruthValue label="Processing" value={truth.runtime.exportBacklog.processing} />
                        <TruthValue label="Needs reconciliation" value={truth.runtime.exportBacklog.ambiguous} />
                        <TruthValue label="Held (outside export scope)" value={truth.runtime.exportBacklog.heldHistorical} />
                        <TruthValue label="Local-only or test (never exported)" value={truth.runtime.exportBacklog.localOnlyOrTest} />
                        <TruthValue label="Terminal" value={truth.runtime.exportBacklog.terminal} />
                        <TruthValue label="Provider accepted" value={truth.runtime.exportBacklog.succeeded} />
                        <TruthValue label="Oldest eligible" value={showTime(truth.runtime.exportBacklog.oldestEligibleAt)} />
                        <TruthValue label="Oldest held" value={showTime(truth.runtime.exportBacklog.oldestHeldAt)} />
                        <TruthValue label="Total local deferrals" value={truth.runtime.exportBacklog.deferralsTotal} />
                        <TruthValue label="Counts as of" value={showTime(truth.runtime.exportBacklog.asOf)} />
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Held contacts are not exported until an owner-approved export scope releases them. Counts cover every projection row, including test and local-only contacts, and are a point-in-time read, not a live feed.
                      </p>
                    </>
                  ) : <p className="text-sm text-muted-foreground">Export backlog evidence is unavailable (unknown).</p>}
                  {truth.runtime.lastTick ? (
                    <p className="mt-2 text-xs text-muted-foreground" data-testid="text-ghl-last-tick">
                      Last worker pass: {showTime(truth.runtime.lastTick.at)} — {valueOrUnknown(truth.runtime.lastTick.outcome)}
                      {truth.runtime.lastTick.reason ? ` (${truth.runtime.lastTick.reason.replace(/_/g, " ")})` : ""}
                      {truth.runtime.lastTick.circuitState ? `; circuit ${truth.runtime.lastTick.circuitState}` : ""}
                      {truth.runtime.lastTick.error ? `; error ${truth.runtime.lastTick.error}` : ""}.
                    </p>
                  ) : <p className="mt-2 text-xs text-muted-foreground">No worker pass has been recorded (unknown, not healthy).</p>}
                </div>
              )}
              {truth.runtime?.errors && Object.entries(truth.runtime.errors).some(([, error]) => error) && (
                <div className="mt-3 rounded-md border border-amber-300 p-3">
                  <div className="mb-1 text-sm font-medium">Runtime evidence errors</div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {Object.entries(truth.runtime.errors).filter(([, error]) => error).map(([source, error]) => (
                      <div key={source}><span className="font-medium">{source}:</span> {error}</div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <Alert variant="default" className={nativeReviewCurrent
          ? "border-green-300 bg-green-50 dark:bg-green-950/30"
          : "border-amber-300 bg-amber-50 dark:bg-amber-950/30"} data-testid="alert-ghl-native-trigger-safety">
          <ShieldAlert className={`h-4 w-4 ${nativeReviewCurrent ? "text-green-600" : "text-amber-600"}`} />
          <AlertDescription className={nativeReviewCurrent ? "text-green-900 dark:text-green-100" : "text-amber-900 dark:text-amber-100"}>
            <strong>{nativeReviewCurrent
              ? "Backend reports an approved native-trigger review with unchanged configuration."
              : "Native GHL workflow safety is not currently verified."}</strong>{" "}
            {nativeReviewCurrent
              ? "CRM writes remain limited to the explicit operations recorded in that review; a changed reviewed fact blocks writes until a new review is recorded."
              : "Contact field, tag, or stage writes remain blocked until an approved review is verified."}
            <span className="block mt-1 text-xs">
              Review state: {nativeSafetyQuery.isError ? "unknown (safety endpoint unavailable)" : valueOrUnknown(nativeSafety?.state)}
              {nativeSafety?.warning ? ` — ${nativeSafety.warning}` : nativeSafety?.reason ? ` — ${nativeSafety.reason}` : ""}
            </span>
          </AlertDescription>
        </Alert>
        {!summaryOnly && nativeSafetyQuery.isLoading && <span className="sr-only">Loading native workflow safety status</span>}
        {!summaryOnly && canControl && (
          <GhlNativeReviewForm
            control={control}
            safety={nativeSafety}
            safetyUnavailable={nativeSafetyQuery.isError}
          />
        )}
        {approval && (
          <div className="rounded-md border p-3 text-xs space-y-1" data-testid="panel-ghl-approval-status">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={approval.status === "approved_unchanged" ? "default" : approval.status === "verification_unavailable" ? "secondary" : "destructive"}
                data-testid="badge-ghl-approval-status">
                {approvalLabels[approval.status]}
              </Badge>
              <span className="text-muted-foreground">An approval stays valid until it is revoked or a reviewed fact changes; it does not expire with time.</span>
            </div>
            <div>Reviewer: {valueOrUnknown(approval.reviewerId)}; reviewed {showTime(approval.reviewedAt)}; location {valueOrUnknown(approval.locationId)}.</div>
            <div>Last verified unchanged: {showTime(approval.lastVerifiedAt)}; last checked: {showTime(approval.lastCheckedAt)}.</div>
            {approval.status === "verification_unavailable" && (
              <div>Provider evidence could not be read ({approval.unavailable.join(", ") || "reason unknown"}). Writes are held and resume automatically once the same approved configuration is verified.</div>
            )}
            {approval.status === "review_required_changed" && approval.changedFacts.length > 0 && (
              <ul className="list-disc pl-5" data-testid="list-ghl-approval-changed-facts">
                {approval.changedFacts.map((fact) => <li key={fact}>{fact}</li>)}
              </ul>
            )}
            {approval.status === "revoked" && (
              <div>Revoked {showTime(approval.revokedAt)} by {valueOrUnknown(approval.revokedBy)}: {valueOrUnknown(approval.revocationReason)}</div>
            )}
            {approval.operations.length > 0 && (
              <div>Approved operations: {approval.operations.map((operation) => `${operation.method} ${operation.path}`).join("; ")}.</div>
            )}
            {approval.scopeRules && (
              <div>Export scope: {approval.scopeRules.productionOnly ? "production records only" : "all records"}; creates from {approval.scopeRules.createSourceCategories.join(", ") || "none"}; never {approval.scopeRules.neverCategories.join(", ")}.</div>
            )}
            {!summaryOnly && canControl && (approval.status === "approved_unchanged" || approval.status === "verification_unavailable" || approval.status === "review_required_changed") && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Input value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)}
                  placeholder="Reason for revoking this approval" className="h-8 max-w-sm" data-testid="input-ghl-revoke-reason" />
                <Button size="sm" variant="destructive" disabled={revokeReason.trim().length < 8 || revokeReview.isPending}
                  onClick={() => revokeReview.mutate()} data-testid="button-ghl-revoke-approval">
                  {revokeReview.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Revoke approval"}
                </Button>
              </div>
            )}
          </div>
        )}
        {control?.nativeReview && (
          <div className="rounded-md border p-3 text-xs text-muted-foreground" data-testid="text-ghl-native-review-evidence">
            Server review metadata: {valueOrUnknown(control.nativeReview.state)}; reviewed {showTime(control.nativeReview.reviewedAt)};
            {" "}evidence {valueOrUnknown(control.nativeReview.evidenceReference)}.
            {" "}Allowed operations: {control.nativeReview.allowedOperations?.length
              ? control.nativeReview.allowedOperations.map((operation) => `${operation.method} ${operation.path} [fields: ${operation.fields.join(", ") || "none"}]`).join("; ")
              : "unknown"}.
          </div>
        )}
        </TechnicalSection>
      </CardContent>
    </Card>
  );
}