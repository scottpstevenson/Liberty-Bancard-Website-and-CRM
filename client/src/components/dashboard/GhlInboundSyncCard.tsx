import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import type { GhlInboundSyncRun, GhlInboundSyncStatus } from "@shared/ghl-inbound-sync";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import { useToast } from "@/hooks/use-toast";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { formatBusinessDateTime } from "@shared/crm-format";
import { GhlRuntimeObservations } from "./GhlRuntimeObservations";

const ENDPOINT = "/api/admin/ghl/inbound-contact-sync";
const QUERY_KEY = [ENDPOINT];
const STATE_LABELS: Record<GhlInboundSyncRun["state"], string> = {
  previewing: "Checking GoHighLevel contacts",
  ready: "Preview ready. Nothing has been imported yet",
  running: "Importing contacts",
  complete: "Import completed",
  blocked: "Import blocked",
  failed: "Import failed",
};
function Count({ title, value }: { title: string; value: number | undefined }) {
  return <div><dt className="text-xs text-muted-foreground">{title}</dt>
    <dd className="text-lg font-semibold tabular-nums">{typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-US") : "—"}</dd></div>;
}

export function GhlInboundSyncCard({ canControl }: { canControl: boolean }) {
  const { toast } = useToast();
  const [stepError, setStepError] = useState<string | null>(null);
  const stepInFlight = useRef(false);
  const mounted = useRef(true);
  const previewKey = useRef<string | null>(null);
  const executeKey = useRef<{ runId: string; key: string } | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const statusQuery = useQuery<GhlInboundSyncStatus>({
    queryKey: QUERY_KEY, enabled: canControl, retry: false, refetchInterval: 3_000,
  });
  const status = canControl && !statusQuery.isError ? statusQuery.data : undefined;
  const run = status?.run;
  const runtime = status?.runtime;
  const safeToApply = status?.configured === true && status.outboundPaused === true;
  const acceptRun = (newRun: GhlInboundSyncRun) => {
    queryClient.setQueryData<GhlInboundSyncStatus>(QUERY_KEY, old => old ? { ...old, run: newRun } : old);
  };
  const preview = useMutation({
    mutationFn: async () => {
      previewKey.current ??= crypto.randomUUID();
      const response = await apiRequest("POST", `${ENDPOINT}/preview`, {}, { "Idempotency-Key": previewKey.current });
      return response.json() as Promise<{ run: GhlInboundSyncRun }>;
    },
    onSuccess: ({ run: newRun }) => {
      previewKey.current = null;
      setStepError(null);
      acceptRun(newRun);
      void statusQuery.refetch();
    },
    onError: error => toast({ title: "The preview did not start", description: getApiErrorMessage(error, "Nothing was changed. Try again."), variant: "destructive" }),
  });
  const execute = useMutation({
    mutationFn: async () => {
      if (!run?.previewHash || !safeToApply) throw new Error("Finish a preview first, and keep outreach paused while contacts are imported.");
      if (executeKey.current?.runId !== run.runId) executeKey.current = { runId: run.runId, key: crypto.randomUUID() };
      const response = await apiRequest("POST", `${ENDPOINT}/${run.runId}/execute`, { previewHash: run.previewHash }, { "Idempotency-Key": executeKey.current.key });
      return response.json() as Promise<{ run: GhlInboundSyncRun }>;
    },
    onSuccess: ({ run: newRun }) => { setStepError(null); acceptRun(newRun); void statusQuery.refetch(); },
    onError: error => toast({ title: "The import did not start", description: getApiErrorMessage(error, "Nothing was changed. Try again."), variant: "destructive" }),
  });
  const control = useMutation({
    mutationFn: async (enabled: boolean) => {
      const response = await apiRequest("PATCH", `${ENDPOINT}/control`, { enabled });
      return response.json();
    },
    onSuccess: () => {
      void statusQuery.refetch();
      toast({ title: "Incoming updates setting saved", description: "It does not send messages or change anything in GoHighLevel." });
    },
    onError: error => toast({ title: "Incoming updates setting was not changed", description: getApiErrorMessage(error, "Try again."), variant: "destructive" }),
  });

  // One bounded page at a time. Durable server progress is authoritative; a
  // closed tab can resume without replaying already committed contact writes.
  useEffect(() => {
    if (!canControl || !run?.nextAction || stepError || stepInFlight.current
        || !["previewing", "running"].includes(run.state)) return;
    if (run.nextAction === "apply" && !safeToApply) return;
    const timer = setTimeout(async () => {
      if (stepInFlight.current) return;
      stepInFlight.current = true;
      try {
        const response = await apiRequest("POST", `${ENDPOINT}/${run.runId}/step`, {});
        const result = await response.json() as { run: GhlInboundSyncRun };
        if (mounted.current) acceptRun(result.run);
      } catch (error) {
        if (mounted.current) {
          const message = getApiErrorMessage(error, "The import stopped. What was already saved is kept.");
          // A concurrent tab/process may own the page lease. Poll instead of
          // assuming failure or starting a competing command.
          if (!/lease|busy|in.progress|already.running/i.test(message)) setStepError(message);
        }
      } finally {
        stepInFlight.current = false;
        if (mounted.current) void statusQuery.refetch();
      }
    }, 350);
    return () => { clearTimeout(timer); };
  }, [canControl, run?.runId, run?.state, run?.nextAction, run?.updatedAt, statusQuery.dataUpdatedAt, safeToApply, stepError]);

  const processing = run?.state === "previewing" || run?.state === "running";
  const blocker = !status ? null : !status.configured ? "Connect GoHighLevel first." : status.outboundPaused === true ? null
    : status.outboundPaused === false ? "Outreach is not paused, so the import is blocked. Pause outreach first." : "It is not known whether outreach is paused, so the import is blocked.";
  return <Card data-testid="card-ghl-inbound-sync">
    <CardHeader>
      <CardTitle className="text-base">Bring contacts in from GoHighLevel</CardTitle>
      <CardDescription>Fills in missing details on contacts you already have, and adds the ones that are only in GoHighLevel. Nothing is sent back to GoHighLevel, and nobody is messaged.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {!canControl ? <Alert><AlertDescription>An administrator must preview and import contacts from GoHighLevel.</AlertDescription></Alert> : <>
        {statusQuery.isError && <Alert variant="destructive"><AlertDescription>Incoming sync status is unavailable, so it is not known whether an import is running. Refresh to try again.</AlertDescription></Alert>}
        {!status && !statusQuery.isError && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading import status…</p>}
        {status?.environment === "development" && <p className="text-sm" data-testid="alert-ghl-inbound-development"><strong>This is a test copy.</strong> Importing here does not change the live CRM.</p>}
        {blocker && <p className="text-sm" data-testid="text-ghl-inbound-blocker">{blocker}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant={run?.state === "ready" ? "outline" : "default"} onClick={() => preview.mutate()} disabled={!status?.configured || processing || preview.isPending || execute.isPending} data-testid="button-ghl-inbound-preview">
            {preview.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Preview the import
          </Button>
          {run?.state === "ready" && <Button onClick={() => execute.mutate()} disabled={!safeToApply || !run.previewHash || execute.isPending} data-testid="button-ghl-inbound-execute">
            {execute.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{status?.environment === "production" ? "Import into the live CRM" : "Import into this test copy"}
          </Button>}
          {stepError && processing && <Button variant="outline" onClick={() => { setStepError(null); void statusQuery.refetch(); }} data-testid="button-ghl-inbound-resume">Resume import</Button>}
          <Button variant="outline" onClick={() => { void statusQuery.refetch(); }} disabled={statusQuery.isFetching}>Refresh status</Button>
        </div>
        <p className="text-sm text-muted-foreground">A preview changes nothing. Keep this page open while it works; if you leave, come back here to carry on.</p>
        {run && <section aria-label="Import results" className="space-y-3 border-t pt-4" data-testid="section-ghl-inbound-results">
          <div className="flex items-center gap-2" aria-live="polite">{processing && !stepError && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}<strong className="text-sm">{stepError ? "Stopped after an error" : STATE_LABELS[run.state]}</strong></div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Count title="Read from GoHighLevel" value={run.counts.scanned} />
            <Count title="Matched existing" value={run.counts.matched} />
            <Count title="Would fill gaps" value={run.counts.wouldUpdate} />
            <Count title="Would add contacts" value={run.counts.wouldCreate} />
            <Count title="Actually updated" value={run.counts.updated} />
            <Count title="Actually added" value={run.counts.created} />
            <Count title="Did not agree" value={run.counts.conflicts} />
            <Count title="Skipped" value={run.counts.skipped} />
          </dl>
          {(stepError || run.lastError) && <Alert variant="destructive"><AlertDescription>{stepError ?? run.lastError}</AlertDescription></Alert>}
          <p className="text-sm text-muted-foreground">Last progress {formatBusinessDateTime(run.updatedAt)}.</p>
        </section>}
        {status && <div className="flex items-center justify-between gap-4 border-t pt-4">
          <div><p className="text-sm font-medium">Keep contacts up to date from GoHighLevel</p><p className="text-sm text-muted-foreground">{status.inboundEnabled ? "On. New changes arrive when GoHighLevel sends them." : "Off. You can still import contacts by hand."}</p></div>
          <Switch aria-label="Keep contacts up to date from GoHighLevel" checked={status.inboundEnabled} disabled={control.isPending || (!status.inboundEnabled && !safeToApply)} onCheckedChange={enabled => control.mutate(enabled)} data-testid="switch-ghl-inbound-updates" />
        </div>}
        <TechnicalSection title="How matching works, and technical details" testId="technical-ghl-inbound">
          <p className="text-sm text-muted-foreground">Contacts are matched by GoHighLevel ID or email address. Details already in the CRM, consent, opt-outs, tags, owner and status are kept. When two records do not agree they are listed, not merged. The import does not start sequences or paid checks, and it does not turn on the switch above.</p>
          <GhlRuntimeObservations runtime={runtime} />
          {run && <p className="break-all text-sm text-muted-foreground">Run {run.runId}</p>}
          {run && run.issues.length > 0 && <div><p className="text-sm font-medium">Reported issues ({run.issues.length} shown)</p>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">{run.issues.map((issue, index) => <li key={`${issue.ghlContactId ?? "unknown"}-${index}`}><code className="break-all">{issue.ghlContactId ?? "No GoHighLevel ID"}</code>: {issue.reason}</li>)}</ul>
          </div>}
        </TechnicalSection>
      </>}
    </CardContent>
  </Card>;
}
