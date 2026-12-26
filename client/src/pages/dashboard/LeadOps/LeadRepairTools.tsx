import { formatBusinessDateTime } from "@shared/crm-format";
import { ApiRequestError, humanErrorMessage, toReadableText } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, parseApiRequestError } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { RefreshCw, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { EmailCoveragePanel } from "@/pages/dashboard/LeadOps/EmailCoveragePanel";
import { ContactBusinessReconciliationPanel } from "@/pages/dashboard/LeadOps/ContactBusinessReconciliationPanel";
import { BusinessAdminContext } from "@/pages/dashboard/LeadOps/BusinessAdminContext";


/** Adds and repairs businesses from the Florida registry. Administrators only, here and on the server. Opening it changes nothing. */
export function RegistryRepairTools() {
  const [bootstrapConfirmation, setBootstrapConfirmation] = useState("");
  const [bootstrapLimit, setBootstrapLimit] = useState("10");
  const [recordClassRepairConfirmation, setRecordClassRepairConfirmation] = useState("");
  const bootstrapPreviewQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/preview", bootstrapLimit],
    queryFn: async () => {
      const r = await fetch(`/api/lead-ops/sunbiz-bootstrap/preview?limit=${encodeURIComponent(bootstrapLimit)}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    staleTime: 10_000,
  });
  const bootstrapStatusQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/sunbiz-bootstrap/status"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/sunbiz-bootstrap/status", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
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
    staleTime: 10_000,
  });
  const recordClassRepairRunMutation = useMutation({
    mutationFn: async () => {
      const previewToken = recordClassRepairPreviewQuery.data?.previewToken;
      if (!previewToken) {
        const err: Error & { code?: string } = new Error("The check has expired. It is being run again; try once it finishes.");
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
        const err: Error & { code?: string } = new Error("The check has expired. It is being run again; try once it finishes.");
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

  return (
    <div className="space-y-4">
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
                <Input className="mt-1 h-11 w-20 md:h-9" type="number" min={1} max={25} value={bootstrapLimit}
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
              <label className="text-xs flex-1 min-w-0 basis-60">Type confirmation
                <Input className="mt-1 h-11 font-mono md:h-9" placeholder={`RUN SUNBIZ BOOTSTRAP ${bootstrapPreviewQuery.data?.candidateCount ?? "N"}`}
                  value={bootstrapConfirmation} onChange={(e) => setBootstrapConfirmation(e.target.value)} />
              </label>
              <Button variant="outline" className="min-h-11 md:min-h-9"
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
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Add the whole Florida registry</CardTitle>
            <CardDescription className="text-xs">
              Works through the registry records marked contact first and contact next in small batches, about once a minute. It is off until you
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
                <Button variant="outline" className="min-h-11 md:min-h-9" disabled={backfillPauseMutation.isPending}
                  onClick={() => backfillPauseMutation.mutate()}>
                  {backfillPauseMutation.isPending ? "Pausing…" : "Pause"}
                </Button>
              ) : (
                <Button variant="outline" className="min-h-11 md:min-h-9" disabled={backfillResumeMutation.isPending}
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
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Show registry businesses that were hidden by mistake</CardTitle>
            <CardDescription className="text-xs">
              Some businesses added from the registry were saved without a type, which hides them from the Businesses list and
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
              <label className="text-xs flex-1 min-w-0 basis-60">Type confirmation
                <Input
                  className="mt-1 h-11 font-mono md:h-9"
                  placeholder={recordClassRepairPreviewQuery.data?.confirmationPhrase ?? "REPAIR SUNBIZ RECORD CLASS N"}
                  value={recordClassRepairConfirmation}
                  onChange={(e) => setRecordClassRepairConfirmation(e.target.value)}
                />
              </label>
              <Button
                variant="outline" className="min-h-11 md:min-h-9"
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
    </div>
  );
}

/** Occasional repairs to leads. Both are checked again on the server. */
export function LeadMaintenanceActions() {
  const { user } = useAuth();
  const { toast } = useToast();
  const writebackMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/run-writeback", { limit: 2000 });
      return r.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Owner details copied", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/stats"] });
    },
    onError: (e: Error) => toast({ title: "Owner details were not copied", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const clearSlaMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/lead-ops/clear-sla-tasks", {});
      return r.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Reminders closed", description: data.message });
    },
    onError: (e: Error) => toast({ title: "Reminders were not closed", description: humanErrorMessage(e), variant: "destructive" }),
  });
  return (
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => writebackMutation.mutate()}
          disabled={writebackMutation.isPending}
          className="min-h-11 gap-1.5"
        >
          {writebackMutation.isPending ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Copy owner details to contacts
        </Button>

        {user?.role === "admin" && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="min-h-11 gap-1.5 border-red-200 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950">
                <Trash2 className="h-3.5 w-3.5" />
                Close reminders for leads nobody can reach
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Close these reminders?</AlertDialogTitle>
                <AlertDialogDescription>
                  This closes every open "SLA Alert" task for leads with no email and no phone. The task comes back when a lead gets an email or phone number.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-red-600 hover:bg-red-700"
                  onClick={() => clearSlaMutation.mutate()}
                >
                  Close reminders
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
  );
}

/** The repair and matching tools that used to sit under the everyday lists, each closed until someone needs it. */
export function LeadRecordTools() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  return (
    <section className="space-y-3" aria-labelledby="lead-tools-heading" data-testid="lead-record-tools">
      <div>
        <h2 id="lead-tools-heading" className="text-lg font-semibold">Lead and business tools</h2>
        <p className="max-w-prose text-sm text-muted-foreground">For occasional repairs. Opening one changes nothing.</p>
      </div>
      {isAdmin && <TechnicalSection title="Email coverage" testId="email-coverage-tool"><EmailCoveragePanel /></TechnicalSection>}
      {isAdmin && <TechnicalSection title="Match contacts to businesses" testId="business-admin-context"><BusinessAdminContext renderReconciliation={(contactId) => <ContactBusinessReconciliationPanel contactId={contactId} />} /></TechnicalSection>}
      {isAdmin && <TechnicalSection title="Florida registry businesses" testId="business-privileged-tools"><RegistryRepairTools /></TechnicalSection>}
      <TechnicalSection title="Lead maintenance" testId="lead-ops-maintenance"><LeadMaintenanceActions /></TechnicalSection>
    </section>
  );
}
