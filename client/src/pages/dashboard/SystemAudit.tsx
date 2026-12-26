import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { SystemVerdictLine } from "@/components/operator/SystemStatus";
import { isNotSetUpFinding } from "@shared/system-status";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface ProbeResult { subsystem: string; status: "ok" | "warn" | "error"; summary: string; details: Record<string, unknown> }
interface AuditRun { id: number; triggered_by: string; ran_at: string; overall_score: number | null; probe_results: ProbeResult[] | null; claude_narrative: string | null; slack_status: string; created_at: string }

/** What each check looks at, and the page where a problem with it can be followed up. */
const SUBSYSTEMS: Record<string, { label: string; href?: string; linkLabel?: string }> = {
  "database": { label: "Database", href: "/dashboard/data-health", linkLabel: "Open data health" },
  "ghl-auth": { label: "GoHighLevel sign-in", href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" },
  "ghl-sync": { label: "GoHighLevel updates", href: "/dashboard/ghl-integration", linkLabel: "Open GoHighLevel" },
  "ghl-fields": { label: "GoHighLevel fields", href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" },
  "ghl-workflow-registry": { label: "GoHighLevel workflows", href: "/dashboard/ghl-workflow-ids", linkLabel: "Open workflow IDs" },
  "queues": { label: "Background work", href: "/dashboard/system-health", linkLabel: "Open System status" },
  "sequences": { label: "Sequences", href: "/dashboard/outbound-center?tab=sequences", linkLabel: "Open sequences" },
  "enrichment": { label: "Filling in business details", href: "/dashboard/canonical-enrichment", linkLabel: "Open enrichment" },
  "inbox-health": { label: "Email senders", href: "/dashboard/deliverability-hub", linkLabel: "Open deliverability" },
  "ai-ops": { label: "AI jobs", href: "/dashboard/automation", linkLabel: "Open automation controls" },
  "ai-advisor": { label: "AI service", href: "/dashboard/automation", linkLabel: "Open automation controls" },
  "compliance-engine": { label: "Consent and sending rules", href: "/dashboard/admin-hub?tab=consent", linkLabel: "Open consent history" },
  "sdr-pipeline": { label: "Outreach", href: "/dashboard/sdr-hub", linkLabel: "Open outreach" },
  "contactability": { label: "Contacts you can reach", href: "/dashboard/blocked-contacts", linkLabel: "Open blocked contacts" },
  "onboarding-pipeline": { label: "Onboarding", href: "/dashboard/onboarding", linkLabel: "Open onboarding" },
  "mid-ingestion": { label: "Processing figures", href: "/dashboard/portfolio", linkLabel: "Open accounts" },
  "role-guards": { label: "Access rules", href: "/dashboard/admin-hub?tab=audit-log", linkLabel: "Open the audit log" },
  "anomaly-detection": { label: "Unusual activity", href: "/dashboard/system-health", linkLabel: "Open System status" },
  "public-form-endpoints": { label: "Website forms" },
  "sales-rep-ops": { label: "Sales agent tools", href: "/dashboard/admin-hub?tab=agents", linkLabel: "Open agents" },
};
const labelOf = (subsystem: string) => SUBSYSTEMS[subsystem]?.label ?? plainLabel(subsystem.replace(/-/g, "_"));
const TRIGGER: Record<string, string> = { schedule: "Weekly check", manual: "Started by hand", critical: "Started by an alert" };

function toItem(probe: ProbeResult): StatusItem {
  const known = SUBSYSTEMS[probe.subsystem];
  const base = { id: probe.subsystem, label: labelOf(probe.subsystem), testId: `probe-row-${probe.subsystem}` };
  if (probe.status === "ok") return { ...base, tone: "ok", status: "working" };
  const link = { href: known?.href, linkLabel: known?.linkLabel };
  if (isNotSetUpFinding(probe.summary)) return { ...base, ...link, tone: "off", status: "not set up" };
  return { ...base, ...link, tone: "attention", status: probe.status === "error" ? "problem found" : "worth a look" };
}

function ProbeDetails({ run }: { run: AuditRun }) {
  return <TechnicalSection title="Technical details" testId={`audit-technical-${run.id}`}>
    <dl className="space-y-4 text-sm">{(run.probe_results ?? []).map((probe) => <div key={probe.subsystem}>
      <dt className="font-medium">{labelOf(probe.subsystem)}</dt>
      <dd className="break-words text-muted-foreground">{probe.summary}</dd>
      <dd><pre data-testid={`probe-details-${probe.subsystem}`} className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs">{JSON.stringify(probe.details, null, 2)}</pre></dd>
    </div>)}</dl>
  </TechnicalSection>;
}

function RunResult({ run }: { run: AuditRun }) {
  const probes = run.probe_results ?? [];
  return <div className="space-y-3" data-testid={`audit-run-${run.id}`}>
    {probes.length === 0 ? <CrmDataState state="unavailable" message="This check has no results. It may still be running, or it stopped early." />
      : <StatusSummary label="Check results" headline="What this check found" items={probes.map(toItem)} note={`${TRIGGER[run.triggered_by] ?? "Checked"}, ${formatBusinessDateTime(run.ran_at)}. ${probes.filter((p) => p.status === "ok").length} of ${probes.length} working.${run.slack_status === "sent" ? " Sent to Slack." : ""}`} />}
    {run.claude_narrative && <TechnicalSection title="Written summary"><p data-testid={`narrative-${run.id}`} className="max-w-prose whitespace-pre-wrap text-sm">{run.claude_narrative}</p></TechnicalSection>}
    {probes.length > 0 && <ProbeDetails run={run} />}
  </div>;
}

export default function SystemAuditPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const runs = useCrmQuery<AuditRun[]>({ queryKey: ["/api/system-audit/runs"] });
  const canRun = user?.role === "admin" || user?.role === "manager";

  const runNow = useMutation({
    mutationFn: () => apiRequest("POST", "/api/system-audit/run-now"),
    onSuccess: () => {
      setAsking(false);
      toast({ title: "Check started", description: "Results appear here in about 90 seconds." });
      [5000, 30000, 60000, 90000].forEach((delay) => setTimeout(() => queryClient.invalidateQueries({ queryKey: ["/api/system-audit/runs"] }), delay));
    },
    onError: (error: Error) => setProblem(/DURABLE_COMMAND_REQUIRED/.test(error.message)
      ? "This check cannot be started by hand yet. It runs by itself every Monday morning."
      : requestProblem(error, "The check did not start. Try again.")),
  });

  const [latest, ...earlier] = runs.data ?? [];
  return (
    <CrmPage className="space-y-6">
      <CrmPageHeader title="Weekly system check" description="Every Monday morning the CRM checks its own parts and lists anything that needs you."
        secondaryActions={canRun && <Button variant="outline" data-testid="button-run-audit-now" onClick={() => { setProblem(""); setAsking(true); }}>Check now</Button>} />

      <SystemVerdictLine />
      {runs.isLoading ? <CrmDataState state="loading" message="Loading the last check…" />
        : runs.isError ? <CrmDataState state="unavailable" message="Past checks could not be read. Try again." onRetry={() => void runs.refetch()} />
        : !latest ? <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="audit-empty">No checks yet. The first one runs on Monday morning. For how things are right now, open System status.</p>
        : <RunResult run={latest} />}

      {earlier.length > 0 && <section className="space-y-2" aria-labelledby="earlier-checks">
        <h2 id="earlier-checks" className="text-lg font-semibold">Earlier checks</h2>
        {earlier.map((run) => {
          const probes = run.probe_results ?? [], wrong = probes.map(toItem).filter((item) => item.tone === "attention").length;
          return <TechnicalSection key={run.id} title={formatBusinessDateTime(run.ran_at)} hint={probes.length === 0 ? "No results" : wrong ? `${plural(wrong, "thing")} needed attention` : "Nothing needed attention"}><RunResult run={run} /></TechnicalSection>;
        })}
      </section>}

      <ConfirmDialog open={asking} title="Check the system now?" description="This uses paid AI to write the summary, and posts the result to Slack if Slack is connected and sending is on."
        confirmLabel="Check now" busy={runNow.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => runNow.mutate()} testId="dialog-run-audit" />
    </CrmPage>
  );
}
