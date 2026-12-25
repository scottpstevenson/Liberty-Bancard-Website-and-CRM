import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { statusHeadline, StatusSummary, TechnicalSection, type StatusItem, type StatusTone } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { WorkerRuntimeSummary } from "@/components/WorkerRuntimeSummary";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface ReadinessData {
  ghl: { status: "ok" | "expired" | "unconfigured"; configured: boolean; locationName?: string; workflowReadiness?: { supportedTotal: number; supportedConfigured: number; referenceOnlyTotal: number; referenceOnlyConfigured: number; missingSupported: Array<{ id: string; effect: string }>; needsAttention: boolean } };
  smtp: { configured: boolean; host: string | null; port: number; user: string | null; from: string | null };
  openai: { configured: boolean };
  redis: { real: boolean; url: string };
  sdr: { sdrEnabled: boolean; orchestratorEnabled: boolean; legacyOutreachEnabled: boolean; voiceAiEnabled: boolean; smsEnabled: boolean; nightlyDiscoveryEnabled: boolean };
  sendingIdentities: { activeCount: number | null; available?: boolean };
  env: Record<string, boolean>;
  actions: string[];
}
interface TestEmailsResponse {
  testRecipient: string; activeSequences: number; summary: { total: number; sent: number; failed: number; skipped: number };
  results: Array<{ sequenceId: number; sequenceName: string; stepOrder: number; subject: string; status: "sent" | "failed" | "skipped"; detail: string }>;
}
interface GoNoGoReport {
  generatedAt: string; lastFlowAuditAt: string | null; lastInternalTestEmailsAt: string | null; activeSequences: number;
  gates: Array<{ gate: string; status: "go" | "no_go" | "blocked" | "warning"; notes: string }>;
}
interface FlowAuditResponse {
  ranAt: string;
  pipelineStages: Array<{ stage: string; description: string; severity: "blocker" | "warning" | "informational"; found: boolean; lastSeenAt: string | null; note: string }>;
  additionalChecks: Array<{ check: string; ok: boolean; severity: "blocker" | "warning" | "informational"; note: string }>;
}

const LOOKUPS = ["serperApiKey", "apolloApiKey", "apifyToken", "outscraperKey"];
const GATE: Record<GoNoGoReport["gates"][number]["status"], { tone: StatusTone; status: string }> = {
  go: { tone: "ok", status: "ready" }, warning: { tone: "attention", status: "needs a check" }, blocked: { tone: "off", status: "off" }, no_go: { tone: "attention", status: "not ready" },
};
const SEEN: Record<FlowAuditResponse["pipelineStages"][number]["severity"], StatusTone> = { blocker: "attention", warning: "attention", informational: "off" };

/** Every row says what stops working and who can fix it. Something nobody has set up yet is "not set up", not a fault. */
function setupItems(data: ReadinessData): StatusItem[] {
  const { ghl, smtp, env, sendingIdentities: senders } = data;
  const missing = ghl.workflowReadiness?.missingSupported.length ?? 0;
  const lookups = LOOKUPS.filter((key) => env[key]).length;
  const ghlLink = { href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" };
  return [
    ghl.status === "ok" ? { id: "ghl", label: "GoHighLevel", tone: "ok", status: "connected" }
      : ghl.status === "expired" ? { id: "ghl", label: "GoHighLevel", tone: "attention", status: "access has expired", text: "Calls, texts and replies are not reaching the CRM. Ask your developer to renew the access.", ...ghlLink }
      : { id: "ghl", label: "GoHighLevel", tone: "off", status: "not connected", text: "Calls, texts and replies stay in GoHighLevel. Ask your developer to connect it.", ...ghlLink },
    ...(ghl.configured && !env.ghlWebhookSecret ? [{ id: "ghl-check", label: "Messages from GoHighLevel", tone: "attention", status: "not checked for forgery", text: "Ask your developer to add the GoHighLevel webhook secret." } as StatusItem] : []),
    !ghl.workflowReadiness ? { id: "handoffs", label: "GoHighLevel workflows", tone: "unknown", status: "could not be checked", text: "Refresh to try again." }
      : missing ? { id: "handoffs", label: "GoHighLevel workflows", tone: ghl.configured ? "attention" : "off", status: `${missing} of ${ghl.workflowReadiness.supportedTotal} have no ID`, text: "Those follow-ups are skipped. Sequences are not affected.", href: "/dashboard/ghl-workflow-ids", linkLabel: "Add workflow IDs" }
      : { id: "handoffs", label: "GoHighLevel workflows", tone: "ok", status: "all have an ID" },
    smtp.configured ? { id: "email", label: "Email from the CRM", tone: "ok", status: "set up" }
      : smtp.host ? { id: "email", label: "Email from the CRM", tone: "attention", status: "password missing", text: "Proposals, welcome emails and alerts are not being sent. Ask your developer to add the email password." }
      : { id: "email", label: "Email from the CRM", tone: "off", status: "not set up", text: "Proposals, welcome emails and alerts depend on GoHighLevel alone. Ask your developer to add an email account." },
    senders.activeCount === null ? { id: "senders", label: "Outreach senders", tone: "unknown", status: "could not be read", text: "Refresh to try again." }
      : senders.activeCount >= 3 ? { id: "senders", label: "Outreach senders", tone: "ok", status: plural(senders.activeCount, "address", "addresses") }
      : { id: "senders", label: "Outreach senders", tone: senders.activeCount ? "attention" : "off", status: senders.activeCount ? `${plural(senders.activeCount, "address", "addresses")} ready` : "none ready", text: "Three or more keep each address under its daily limit.", href: "/dashboard/admin-hub?tab=integrations", linkLabel: "Open integrations" },
    data.openai.configured ? { id: "ai", label: "AI", tone: "ok", status: "set up" } : { id: "ai", label: "AI", tone: "off", status: "not set up", text: "Suggestions, reply sorting and written proposals are not available. Ask your developer to add an AI key." },
    data.redis.real ? { id: "jobs", label: "Background work", tone: "ok", status: "set up" } : { id: "jobs", label: "Background work", tone: "off", status: "not set up", text: "Imports, sequences and reminders do not run by themselves. Ask your developer to connect the job service." },
    env.adminEmail ? { id: "digest", label: "Daily and weekly summary emails", tone: "ok", status: "have a recipient" } : { id: "digest", label: "Daily and weekly summary emails", tone: "off", status: "no recipient", text: "Nobody receives them. Tell your developer who should." },
    { id: "lookups", label: "Business lookups", tone: lookups === LOOKUPS.length ? "ok" : "off", status: `${lookups} of ${LOOKUPS.length} services set up`, text: lookups ? undefined : "New businesses are not found or filled in automatically." },
  ];
}

function setupHeadline(items: StatusItem[]): string {
  if (items.some((item) => item.tone === "attention" || item.tone === "unknown")) return statusHeadline(items);
  const off = items.filter((item) => item.tone === "off").length;
  return off ? `${plural(off, "part")} of the CRM ${off === 1 ? "is" : "are"} not set up yet` : "Everything is set up";
}

function TechnicalList({ data }: { data: ReadinessData }) {
  const flags: Array<[string, boolean]> = [["Outreach", data.sdr.sdrEnabled], ["Automatic outreach planning", data.sdr.orchestratorEnabled], ["Older outreach tool", data.sdr.legacyOutreachEnabled], ["AI phone calls", data.sdr.voiceAiEnabled], ["Text messages", data.sdr.smsEnabled], ["Nightly search for new businesses", data.sdr.nightlyDiscoveryEnabled]];
  return <div className="space-y-4 text-sm">
    <div data-testid="card-sdr-flags"><p className="font-medium">Switched on by your developer</p><ul>{flags.map(([label, on]) => <li key={label} className="flex justify-between gap-4"><span>{label}</span><span className="text-muted-foreground">{on ? "On" : "Off"}</span></li>)}</ul></div>
    {data.actions.length > 0 && <div><p className="font-medium">For your developer</p><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{data.actions.map((action, i) => <li key={i} className="break-words" data-testid={`action-item-${i}`}>{action}</li>)}</ul></div>}
    <div><p className="font-medium">Settings found</p><ul className="grid gap-x-8 sm:grid-cols-2">{Object.entries(data.env).map(([key, found]) => <li key={key} className="flex justify-between gap-4"><span className="break-all">{key}</span><span className="text-muted-foreground">{found ? "Yes" : "No"}</span></li>)}</ul></div>
    <p className="text-muted-foreground">Email account: {data.smtp.host ? `${data.smtp.host}, port ${data.smtp.port}` : "none"}. GoHighLevel account: {data.ghl.locationName ?? "none"}.</p>
  </div>;
}

export default function SystemReadiness() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const readiness = useCrmQuery<ReadinessData>({ queryKey: ["/api/admin/system-readiness"], refetchInterval: 30_000, staleTime: 25_000 });
  const report = useCrmQuery<GoNoGoReport>({ queryKey: ["/api/wizard/gonogo-report"], staleTime: 60_000 });
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");

  const testEmails = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/wizard/test-sequence-emails", {})).json() as Promise<TestEmailsResponse>,
    onSuccess: () => { setAsking(false); void report.refetch(); },
    onError: (error: Error) => setProblem(requestProblem(error, "The test emails were not sent. Try again.")),
  });
  const flow = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/wizard/flow-audit", {})).json() as Promise<FlowAuditResponse>,
    onSuccess: () => void report.refetch(),
  });

  const { data } = readiness;
  const items = data ? setupItems(data) : [];
  return (
    <div className="space-y-6">
      <CrmPageHeader title="System readiness" description="What is set up, what is missing, and what that stops."
        secondaryActions={<Button variant="outline" onClick={() => { void readiness.refetch(); void report.refetch(); }} disabled={readiness.isFetching} data-testid="button-refresh-readiness">{readiness.isFetching ? "Checking…" : "Check again"}</Button>} />

      {readiness.isLoading ? <CrmDataState state="loading" message="Checking what is set up…" />
        : !data ? <CrmDataState state="unavailable" message="Setup could not be checked. Try again." onRetry={() => void readiness.refetch()} />
        : <StatusSummary testId="banner-overall-health" label="What is set up" items={items} headline={setupHeadline(items)} />}

      <section className="space-y-2" aria-labelledby="background-jobs-heading" data-testid="card-redis-status">
        <h2 id="background-jobs-heading" className="text-lg font-semibold">Background jobs</h2>
        <WorkerRuntimeSummary />
      </section>

      <section className="space-y-2" aria-labelledby="sending-checks" data-testid="card-gonogo-report">
        <h2 id="sending-checks" className="text-lg font-semibold">Before messages go out</h2>
        {report.isLoading ? <CrmDataState state="loading" message="Checking…" />
          : !report.data ? <CrmDataState state="unavailable" message="These checks could not be read. Try again." onRetry={() => void report.refetch()} />
          : <StatusSummary label="Before messages go out" note={`Checked ${formatBusinessDateTime(report.data.generatedAt)}.`} items={report.data.gates.map((gate) => ({ id: gate.gate, label: gate.gate, ...GATE[gate.status], text: gate.notes }))} />}
      </section>

      {isAdmin && <section className="space-y-3" aria-labelledby="try-it">
        <h2 id="try-it" className="text-lg font-semibold">Try it out</h2>
        <div className="divide-y rounded-lg border bg-card text-sm">
          <div className="space-y-3 p-4" data-testid="card-flow-audit">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-60"><h3 className="font-medium">Follow a lead through the CRM</h3><p className="text-muted-foreground">Looks at past activity to see whether each step, from website form to reply, has ever worked. Nothing is sent.{report.data?.lastFlowAuditAt && ` Last done ${formatBusinessDateTime(report.data.lastFlowAuditAt)}.`}</p></div>
              <Button variant="outline" className="min-h-11" onClick={() => flow.mutate()} disabled={flow.isPending} data-testid="button-run-flow-audit">{flow.isPending ? "Checking…" : "Check the steps"}</Button>
            </div>
            {flow.isError && <p role="alert" className="text-destructive">{requestProblem(flow.error, "The steps could not be checked. Try again.")}</p>}
            {flow.data && <StatusSummary label="Lead steps" note={`Checked ${formatBusinessDateTime(flow.data.ranAt)}.`} items={[
              ...flow.data.pipelineStages.map((s): StatusItem => ({ id: s.stage, label: s.stage, tone: s.found ? "ok" : SEEN[s.severity], status: s.found ? `last seen ${formatBusinessDateTime(s.lastSeenAt)}` : "not seen yet", text: s.found ? undefined : s.note })),
              ...flow.data.additionalChecks.map((c): StatusItem => ({ id: c.check, label: c.check, tone: c.ok ? "ok" : SEEN[c.severity], status: c.ok ? "yes" : "no", text: c.note })),
            ]} />}
          </div>
          <div className="space-y-3 p-4" data-testid="card-internal-test-emails">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-60"><h3 className="font-medium">Send test emails to your own team</h3><p className="text-muted-foreground">Sends one test copy of every email in your active sequences to the company test inbox. No customer receives anything.{report.data?.lastInternalTestEmailsAt && ` Last done ${formatBusinessDateTime(report.data.lastInternalTestEmailsAt)}.`}</p></div>
              <Button variant="outline" className="min-h-11" onClick={() => { setProblem(""); setAsking(true); }} data-testid="button-send-test-emails">Send test emails</Button>
            </div>
            {testEmails.data && <div className="space-y-2" role="status">
              <p className="font-medium">{testEmails.data.summary.total === 0 ? "No emails to test. Turn on a sequence that has an email step first." : [`${testEmails.data.summary.sent} sent to ${testEmails.data.testRecipient}`, testEmails.data.summary.failed && `${testEmails.data.summary.failed} not sent`, testEmails.data.summary.skipped && `${testEmails.data.summary.skipped} skipped`].filter(Boolean).join(", ") + "."}</p>
              {testEmails.data.results.length > 0 && <TechnicalSection title="Each email"><ul className="space-y-2">{testEmails.data.results.map((r, i) => <li key={i} className="break-words"><span className="font-medium">{r.sequenceName}, step {r.stepOrder}</span>: {r.status === "sent" ? "sent" : r.status === "failed" ? "not sent" : "skipped"}{r.status !== "sent" && `. ${r.detail}`}</li>)}</ul></TechnicalSection>}
            </div>}
          </div>
        </div>
      </section>}

      {data && <TechnicalSection testId="readiness-technical"><TechnicalList data={data} /></TechnicalSection>}

      <ConfirmDialog open={asking} title="Send test emails?" description={`One test copy of each email in ${report.data ? plural(report.data.activeSequences, "active sequence") : "every active sequence"} goes to the company test inbox. While sending is paused, none go out.`}
        confirmLabel="Send test emails" busy={testEmails.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => testEmails.mutate()} testId="dialog-test-emails" />
    </div>
  );
}
