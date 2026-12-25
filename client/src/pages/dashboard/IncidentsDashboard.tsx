import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatAge, formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface DlqItem { id: string; queueName: string; jobName: string; failedReason: string; attemptsMade: number; timestamp: number }
interface GhlFailure { id: number; action: string; entityKey: string | null; details: Record<string, unknown> | null; createdAt: string }
interface IncidentsData {
  dlqItems: DlqItem[]; dlqCount: number; dlqStatus: "ok" | "not_initialized" | "degraded"; ghlFailures: GhlFailure[]; ghlFailureCount: number;
  /** null counts mean that queue could not be read. */
  queueSummary: Array<{ name: string; failed: number | null; waiting: number | null; active: number | null }>; checkedAt: string;
}
type Question = { kind: "retry" | "discard"; item: DlqItem } | { kind: "purge"; days: 0 | 7; count: number };

const INCIDENTS = "/api/admin/system-health/incidents";
const jobLabel = (name: string) => plainLabel(name.replace(/[-:]/g, "_"));
const isOld = (item: DlqItem) => Date.now() - item.timestamp > 7 * 86_400_000;

export default function IncidentsDashboard() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [question, setQuestion] = useState<Question | null>(null);
  const [problem, setProblem] = useState("");
  const { data, isLoading, isError, isFetching, refetch } = useCrmQuery<IncidentsData>({ queryKey: [INCIDENTS], refetchInterval: 60_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: [INCIDENTS] });

  const answer = useMutation({
    mutationFn: async (q: Question) => {
      if (q.kind === "purge") return (await apiRequest("DELETE", `/api/admin/system-health/jobs/dlq/purge?olderThanDays=${q.days}`)).json() as Promise<{ removed?: number }>;
      const id = encodeURIComponent(q.item.id);
      if (q.kind === "retry") await apiRequest("POST", `/api/admin/system-health/jobs/${id}/retry`);
      else await apiRequest("DELETE", `/api/admin/system-health/jobs/${id}`);
      return {};
    },
    onSuccess: (result, q) => { setQuestion(null); refresh(); toast({ title: q.kind === "retry" ? "Job started again" : q.kind === "discard" ? "Failed job deleted" : `${plural(result.removed ?? 0, "failed job")} deleted` }); },
    onError: (error: Error) => setProblem(requestProblem(error, "That did not work. Background work may not be running here. Try again later.")),
  });
  const retrySync = useMutation({
    mutationFn: (entityKey: string) => apiRequest("POST", "/api/admin/ghl-failures/retry", { entityKey }),
    onSuccess: () => { refresh(); toast({ title: "GoHighLevel update queued again" }); },
    onError: (error: Error) => toast({ title: "GoHighLevel update was not queued", description: requestProblem(error, "Check that GoHighLevel is connected, then try again."), variant: "destructive" }),
  });
  const ask = (q: Question) => { setProblem(""); setQuestion(q); };

  const header = <CrmPageHeader title="Failed work" description="Background jobs and GoHighLevel updates that stopped and need a person."
    secondaryActions={<Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>{isFetching ? "Checking…" : "Check again"}</Button>} />;
  if (isLoading) return <div className="space-y-6">{header}<CrmDataState state="loading" message="Looking for failed work…" /></div>;
  if (isError || !data) return <div className="space-y-6">{header}<CrmDataState state="unavailable" message="Failed work could not be read. Try again." onRetry={() => void refetch()} /></div>;

  const old = data.dlqItems.filter(isOld).length;
  const items: StatusItem[] = [
    data.dlqStatus === "not_initialized" ? { id: "jobs", testId: "incident-dlq-unavailable", label: "Background jobs", tone: "off", status: "not running here", text: "Failed jobs could not be read. This does not mean there are none." }
      : data.dlqCount ? { id: "jobs", label: "Background jobs", tone: "attention", status: `${plural(data.dlqCount, "failed job")} found`, text: "Start each one again, or delete it if it is no longer needed." }
      : data.dlqStatus === "degraded" ? { id: "jobs", testId: "incident-dlq-unavailable", label: "Background jobs", tone: "unknown", status: "partly checked", text: "Some job lists could not be read, so there may be failed jobs that are not shown." }
      : { id: "jobs", label: "Background jobs", tone: "ok", status: "none failed in the latest jobs checked" },
    data.ghlFailureCount ? { id: "ghl", label: "GoHighLevel updates in the last 24 hours", tone: "attention", status: `${plural(data.ghlFailureCount, "update")} failed` } : { id: "ghl", label: "GoHighLevel updates in the last 24 hours", tone: "ok", status: "none failed" },
  ];
  const retry = question?.kind === "retry", purge = question?.kind === "purge";

  return (
    <div className="space-y-6">
      {header}
      <StatusSummary items={items} label="Failed work" note={`Checked ${formatBusinessDateTime(data.checkedAt)}.`} />

      {data.dlqItems.length > 0 && <section className="space-y-2" aria-labelledby="failed-jobs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="failed-jobs" className="text-lg font-semibold">Failed background jobs</h2>
          <div className="flex flex-wrap gap-2">
            {old > 0 && old < data.dlqItems.length && <Button variant="outline" className="min-h-11" onClick={() => ask({ kind: "purge", days: 7, count: old })}>Delete {old} older than 7 days</Button>}
            {data.dlqItems.length > 1 && <Button variant="outline" className="min-h-11" onClick={() => ask({ kind: "purge", days: 0, count: data.dlqItems.length })}>Delete all</Button>}
          </div>
        </div>
        <ul className="divide-y rounded-lg border bg-card">{data.dlqItems.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm">
          <div className="min-w-0 flex-1 basis-60"><p className="break-words font-medium">{jobLabel(item.jobName)}</p><p className="text-muted-foreground">Failed {formatAge(new Date(item.timestamp))} ago after {plural(item.attemptsMade, "try", "tries")}{isOld(item) && ". More than 7 days old"}</p></div>
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11" aria-label={`Start again: ${jobLabel(item.jobName)}`} onClick={() => ask({ kind: "retry", item })} data-testid={`button-retry-job-${item.id}`}>Start again</Button>
            <Button variant="ghost" className="min-h-11" aria-label={`Delete: ${jobLabel(item.jobName)}`} onClick={() => ask({ kind: "discard", item })} data-testid={`button-discard-job-${item.id}`}>Delete</Button>
          </div>
        </li>)}</ul>
      </section>}

      {data.ghlFailures.length > 0 && <section className="space-y-2" aria-labelledby="failed-updates">
        <h2 id="failed-updates" className="text-lg font-semibold">Failed GoHighLevel updates</h2>
        <ul className="divide-y rounded-lg border bg-card">{data.ghlFailures.map((f) => <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm">
          <div className="min-w-0 flex-1 basis-60"><p className="break-words font-medium">{f.entityKey ? plainLabel(f.entityKey.replace(/[-:]/g, "_")) : NOT_RECORDED}</p><p className="text-muted-foreground">Failed {formatAge(f.createdAt)} ago</p></div>
          {f.entityKey && <Button variant="outline" className="min-h-11" disabled={retrySync.isPending} onClick={() => retrySync.mutate(f.entityKey!)}>Try again</Button>}
        </li>)}</ul>
      </section>}

      {(data.queueSummary.length > 0 || data.ghlFailures.length > 0 || data.dlqItems.length > 0) && <TechnicalSection>
        {data.queueSummary.length > 0 && <div className="text-sm"><p className="font-medium">Job lists</p><ul className="grid gap-x-8 sm:grid-cols-2">{data.queueSummary.map((q) => <li key={q.name} className="flex flex-wrap justify-between gap-x-4"><span className="break-all">{q.name}</span><span className="text-muted-foreground">{q.failed === null ? "could not be read" : `${q.failed} failed, ${q.active ?? "—"} running, ${q.waiting ?? "—"} waiting`}</span></li>)}</ul></div>}
        {data.dlqItems.length > 0 && <ul className="space-y-1 text-sm">{data.dlqItems.map((item) => <li key={item.id} className="break-all text-muted-foreground">{item.queueName}, {item.jobName}, {item.id}</li>)}</ul>}
        {data.ghlFailures.length > 0 && <ul className="space-y-1 text-sm">{data.ghlFailures.map((f) => <li key={f.id} className="break-words text-muted-foreground">{f.action}, {f.entityKey ?? "no key"}: {String(f.details?.error ?? f.details?.message ?? "no reason recorded")}</li>)}</ul>}
      </TechnicalSection>}

      <ConfirmDialog open={question !== null} busy={answer.isPending} problem={problem} onClose={() => setQuestion(null)} onConfirm={() => question && answer.mutate(question)} testId="dialog-failed-work"
        title={retry ? "Start this job again?" : purge ? `Delete ${plural(question.count, "failed job")}?` : "Delete this failed job?"}
        description={retry ? "It runs again from the start. Sending limits and the outreach pause still apply." : "The work it was doing will not happen. This cannot be undone."}
        confirmLabel={retry ? "Start again" : "Delete"} destructive={!retry} />
    </div>
  );
}
