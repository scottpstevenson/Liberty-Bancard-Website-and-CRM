import { SystemVerdictLine } from "@/components/operator/SystemStatus";
import { useQuery } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { formatBusinessDateTime, plural } from "@shared/crm-format";

interface StageMetric {
  id: string;
  label: string;
  description: string;
  count: number;
  countLabel: string;
  lastEventAt: string | null;
  health: "ok" | "warn" | "error";
  metrics: Record<string, unknown>;
  warnings: string[];
  bySource?: { source: string; count: number }[];
}

interface SystemState {
  outboundGlobalPaused: boolean;
  outboundGlobalPausedReason: string | null;
  smsA2pStatus: string;
  emailOnlyMode: boolean;
  ghlConfigured: boolean;
  ghlSyncHealth: "ok" | "warn" | "error";
  circuitBreakerState: string;
  overallHealth: "ok" | "warn" | "error";
}

interface FlowData {
  generatedAt: string;
  systemState: SystemState;
  stages: StageMetric[];
  leadSourceFields: Record<string, unknown>;
}

/** The server sends some times without a zone. They are stored in UTC, so read them that way instead of as the device's time. */
const zoned = (value: string | null | undefined) => !value ? null : /([zZ]|[+-]\d\d(:?\d\d)?)$/.test(value) ? value : `${value.replace(" ", "T")}Z`;
const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const show = (value: unknown) => num(value)?.toLocaleString("en-US") ?? "—";

/** Each step in the order a lead goes through it. `detail` uses only numbers the server measured. */
const STEPS: Record<string, { title: string; what: string; unit: string; detail: (m: Record<string, unknown>) => string }> = {
  lead_source: { title: "Leads arrive", what: "From website forms, ads, imports and referrals.", unit: "contacts in total", detail: (m) => `${show(m.withUtm)} came with ad tracking. ${show(m.recentImports)} imports in the last 7 days.` },
  crm_contact: { title: "Saved as contacts", what: "Each lead becomes a contact in this CRM.", unit: "new in 30 days", detail: (m) => `${show(m.newLast7d)} in the last 7 days.` },
  ghl_sync: { title: "Copied to GoHighLevel", what: "So email and texts can go out from there.", unit: "copied", detail: (m) => `${show(m.unsyncedToGhl)} not copied yet.` },
  sequence_enrollment: { title: "Added to a follow-up sequence", what: "Only people we are allowed to contact.", unit: "added in 30 days", detail: (m) => `${show(m.active)} active, ${show(m.paused)} paused, ${show(m.completed)} finished.` },
  send_gate: { title: "Checked before sending", what: "Do-not-contact, bad addresses and daily limits stop a message here.", unit: "stopped in 30 days", detail: (m) => { const by = (m.byReason ?? {}) as Record<string, number>; return `${show(by.sequence_step_blocked_contactability ?? 0)} not allowed to contact, ${show(by.sequence_enrollment_skipped_bad_email ?? 0)} bad email, ${show(by.sequence_step_deferred_daily_cap ?? 0)} over the daily limit, ${show(by.sequence_step_skipped_global_pause ?? 0)} while paused.`; } },
  ghl_transport: { title: "Sent", what: "Emails and texts handed to GoHighLevel.", unit: "sent in 30 days", detail: (m) => `${show(m.emailsSent)} emails, ${show(m.smsSent)} texts.` },
  ghl_reply: { title: "Answers come back", what: "Replies, bounces and unsubscribes.", unit: "received in 30 days", detail: (m) => `${show(m.replies)} replies, ${show(m.bounces)} bounces, ${show(m.unsubscribes)} unsubscribes.` },
  crm_audit: { title: "Written to the audit log", what: "What changed, when and by whom.", unit: "entries in 30 days", detail: () => "" },
};

function statusItems({ systemState: state, stages }: FlowData): StatusItem[] {
  const metrics = (id: string) => stages.find((stage) => stage.id === id)?.metrics ?? {};
  const items: StatusItem[] = [
    { id: "outreach", label: "Outreach messages", ...(state.outboundGlobalPaused
      ? { tone: "off", status: "Paused", text: state.outboundGlobalPausedReason || "Sequences wait their turn. Nothing goes out until an administrator turns outreach back on." } as const
      : { tone: "ok", status: "On" } as const) },
    { id: "ghl", label: "GoHighLevel", href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings", ...(!state.ghlConfigured
      ? { tone: "off", status: "Not connected", text: "Contacts stay in this CRM and are not copied across." } as const
      : state.circuitBreakerState === "open" ? { tone: "attention", status: "Stopped after repeated errors", text: "It tries again by itself. If this lasts more than an hour, test the connection." } as const
      : state.ghlSyncHealth !== "ok" ? { tone: "attention", status: `Connected, ${plural(num(metrics("ghl_sync").unsyncedToGhl) ?? 0, "contact")} not copied yet` } as const
      : { tone: "ok", status: "Connected" } as const) },
    { id: "sms", label: "Text messages", ...(state.smsA2pStatus === "registered" ? { tone: "ok", status: "Approved by phone carriers" } as const
      : { tone: "off", status: state.smsA2pStatus === "not_configured" ? "Not set up" : "Waiting for carrier approval", text: "Texts cannot go out until the phone carriers approve the business number." } as const) },
  ];
  if (state.emailOnlyMode) items.push({ id: "email-only", label: "Email-only mode", tone: "off", status: "On", text: "Texts are switched off on purpose." });
  const bounces = num(metrics("ghl_reply").bounces) ?? 0, emails = num(metrics("ghl_transport").emailsSent) ?? 0;
  if (emails && bounces > emails * 0.05) items.push({ id: "bounces", label: "Bounced email", tone: "attention", status: `${bounces} of ${emails} in 30 days`, text: "More than 5% bounced. Clean the contact list before sending more." });
  return items;
}

const FIELD_NAMES: Record<string, string> = { hasLeadSource: "Lead source", hasUtmSource: "Ad source", hasUtmMedium: "Ad medium", hasUtmCampaign: "Ad campaign", hasUtmContent: "Ad content", hasUtmTerm: "Ad search term", hasGclid: "Google Ads click", hasLandingPage: "Landing page", hasImportBatchId: "Import batch", hasSourceCategory: "Source group" };

export default function InformationFlowPage() {
  const { data, isLoading, isFetching, isError, dataUpdatedAt, refetch } = useQuery<FlowData>({ queryKey: ["/api/information-flow"], refetchInterval: 60_000 });
  const sources = data?.stages.find((stage) => stage.id === "lead_source")?.bySource ?? [];
  return (
    <div className="space-y-4" data-testid="page-information-flow">
      <Helmet><title>Information flow | Liberty Bancard</title><meta name="robots" content="noindex" /></Helmet>
      <CrmPageHeader title="Information flow" description="Follow a lead from the first form to the reply, and see where it stops."
        secondaryActions={<Button variant="outline" onClick={() => void refetch()} disabled={isFetching} data-testid="button-refresh-flow"><RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />Refresh</Button>} />
      <SystemVerdictLine />
      {isLoading ? <CrmDataState state="loading" message="Loading the information flow…" />
        : !data ? <CrmDataState state="unavailable" message="The information flow did not load. Nothing was changed." onRetry={() => void refetch()} />
        : <>
          {isError && <p className="text-sm text-destructive" role="alert">The last refresh failed, so these figures may be out of date. Use Refresh to try again.</p>}
          <StatusSummary items={statusItems(data)} testId="summary-information-flow" label="Connections and sending" headline="Along the way" />
          <section className="rounded-lg border bg-card" aria-labelledby="flow-steps">
            <h3 id="flow-steps" className="px-4 py-3 text-base font-semibold">The path a lead takes</h3>
            <ol className="divide-y border-t">{data.stages.map((stage, index) => {
              const step = STEPS[stage.id], last = zoned(stage.lastEventAt), detail = step?.detail(stage.metrics);
              return <li key={stage.id} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-4 py-3 text-sm md:grid-cols-[1.25rem_minmax(0,1fr)_10rem_11rem]" data-testid={`flow-step-${stage.id}`}>
                <span className="tabular-nums text-muted-foreground" aria-hidden="true">{index + 1}</span>
                <div><p className="font-medium">{step?.title ?? stage.label}</p><p className="text-muted-foreground">{step?.what ?? stage.description} {detail}</p></div>
                <p className="max-md:col-start-2"><span className="text-base font-semibold tabular-nums">{stage.count.toLocaleString("en-US")}</span> <span className="text-muted-foreground md:block">{step?.unit ?? stage.countLabel}</span></p>
                <p className="text-muted-foreground max-md:col-start-2" title={last ? formatBusinessDateTime(last) : undefined}>{last ? `Last one ${formatRelativeTime(last)}` : stage.id === "send_gate" ? "" : "None recorded"}</p>
              </li>;
            })}</ol>
          </section>
          <TechnicalSection title="Where leads come from and what is tracked" testId="technical-information-flow">
            {sources.length > 0 && <div><p className="text-sm font-medium">Contacts by recorded source</p><ul className="mt-1 text-sm text-muted-foreground">{sources.map((row) => <li key={row.source}>{row.source === "unknown" ? "Not recorded" : row.source.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}: {row.count.toLocaleString("en-US")}</li>)}</ul></div>}
            <div><p className="text-sm font-medium">Saved with each lead when the form or import provides it</p><p className="mt-1 text-sm text-muted-foreground">{Object.entries(FIELD_NAMES).filter(([key]) => data.leadSourceFields[key]).map(([, label]) => label).join(", ")}.</p></div>
          </TechnicalSection>
          <p className="text-sm text-muted-foreground">Updated {formatBusinessDateTime(new Date(dataUpdatedAt))}. Refreshes every minute.</p>
        </>}
    </div>
  );
}
