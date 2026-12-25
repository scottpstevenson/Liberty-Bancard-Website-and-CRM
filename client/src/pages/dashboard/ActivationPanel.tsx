import { useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { WorkerRuntimeSummary } from "@/components/WorkerRuntimeSummary";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { ActivityPanel, BUTTON, ChecksPanel, IDENTITIES_KEY, OUTBOUND_KEY, OutreachPausePanel, PAUSE_REASONS, PlannerPanel, SenderSetup, validIdentities, type GhlHealth, type OutboundSettings, type SdrHealth, type SenderIdentity } from "@/components/operator/GoLiveControls";
import { ChannelsPanel, LeadsPanel } from "@/components/operator/GoLiveReach";
import { Heading, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { EnrichmentActivationPanel } from "./EnrichmentActivationPanel";

/** adminOnly tabs read data the server gives only to an admin, so a manager is not shown a page of refusals. */
const TABS: ReadonlyArray<{ value: string; label: string; testId: string; adminOnly?: boolean }> = [
  { value: "status", label: "Now", testId: "tab-status" },
  { value: "kill-switch", label: "Outreach pause", testId: "tab-kill-switch" },
  { value: "readiness", label: "Checks", testId: "tab-readiness" },
  { value: "wizard", label: "Sender setup", testId: "tab-identity-wizard", adminOnly: true },
  { value: "compliance", label: "Calls and texts", testId: "tab-compliance" },
  { value: "bridge", label: "Leads and deals", testId: "tab-bridge", adminOnly: true },
  { value: "enrichment-activation", label: "Missing details", testId: "tab-enrichment-activation" },
  { value: "orchestrator", label: "Older planner", testId: "tab-orchestrator" },
  { value: "activity", label: "Activity", testId: "tab-activity", adminOnly: true },
];
/** Tabs that were joined with another one: old links still land in the right place. */
const MOVED: Record<string, string> = { runbook: "readiness", stuck: "activity", "deal-backfill": "bridge" };
const go = (tab: string) => `/dashboard/activation?tab=${tab}`;

export default function ActivationPanel() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("tab") ?? "status";
  const tabs = TABS.filter(t => isAdmin || !t.adminOnly);
  const wanted = MOVED[asked] ?? asked, tab = tabs.some(t => t.value === wanted) ? wanted : "status";
  const change = (value: string) => navigate(go(value));
  useEffect(() => { if (asked !== tab && user) navigate(go(tab), { replace: true }); }, [asked, tab, user, navigate]);
  return <div className="space-y-6" data-testid="activation-panel">
    <CrmPageHeader title="Go-live controls" description="Whether outreach is on, what is still missing, and the switches for it."
      titleTestId="text-page-title" secondaryActions={<Button variant="outline" className={BUTTON} onClick={() => void qc.invalidateQueries({ refetchType: "active" })} data-testid="button-refresh-all">Refresh</Button>} />
    <Tabs value={tab} onValueChange={change} className="space-y-6">
      <ViewSelect label="Go-live section" value={tab} options={tabs} onChange={change} testId="select-activation-tab" />
      <div className="hidden md:block"><TabsList className="h-auto flex-wrap justify-start gap-1" aria-label="Go-live sections">{tabs.map(t => <TabsTrigger key={t.value} value={t.value} data-testid={t.testId}>{t.label}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="status"><Now isAdmin={isAdmin} /></TabsContent>
      <TabsContent value="kill-switch"><OutreachPausePanel canEdit={isAdmin} /></TabsContent>
      <TabsContent value="readiness"><ChecksPanel canEdit={isAdmin} /></TabsContent>
      {isAdmin && <TabsContent value="wizard"><Senders /></TabsContent>}
      <TabsContent value="compliance"><ChannelsPanel canEdit={isAdmin} /></TabsContent>
      {isAdmin && <TabsContent value="bridge"><LeadsPanel /></TabsContent>}
      <TabsContent value="enrichment-activation"><EnrichmentActivationPanel canEdit={isAdmin} /></TabsContent>
      <TabsContent value="orchestrator"><PlannerPanel canEdit={isAdmin} /></TabsContent>
      {isAdmin && <TabsContent value="activity"><ActivityPanel /></TabsContent>}
    </Tabs>
  </div>;
}

function Senders() {
  const identities = useCrmQuery<SenderIdentity[]>({ queryKey: IDENTITIES_KEY });
  const ghl = useCrmQuery<GhlHealth>({ queryKey: ["/api/ghl/health"] });
  if (identities.isLoading || ghl.isLoading) return <CrmDataState state="loading" message="Reading sender addresses…" />;
  // An unreadable list must never look like an empty one: that would invite someone to add the same sender twice.
  if (identities.isError || !validIdentities(identities.data)) return <div data-testid="identities-unavailable"><CrmDataState state="unavailable" message="We could not read the sender addresses. Try again." onRetry={() => void identities.refetch()} /></div>;
  return <SenderSetup identities={identities.data} ghl={ghl.data} />;
}

/** The answer to "is it on, and what is missing": one row for each part, with the place to change it. */
function Now({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const outbound = useCrmQuery<OutboundSettings>({ queryKey: OUTBOUND_KEY, refetchInterval: 30_000 });
  const health = useCrmQuery<SdrHealth>({ queryKey: ["/api/sdr/health"], refetchInterval: 15_000 });
  const ghl = useCrmQuery<GhlHealth>({ queryKey: ["/api/ghl/health"], refetchInterval: 30_000 });
  const checks = useCrmQuery<{ passCount: number; totalChecks: number }>({ queryKey: ["/api/operator/readiness-checks"] });
  const flags = useCrmQuery<Record<string, boolean | number | string>>({ queryKey: ["/api/sdr/flags"] });
  const reset = useMutation({ mutationFn: () => apiRequest("POST", "/api/ghl/circuit-reset"), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["/api/ghl/health"] }); toast({ title: "The CRM will try GoHighLevel again" }); }, onError: error => toast({ title: requestProblem(error, "That did not work. Try again."), variant: "destructive" }) });
  const waiting = [outbound, health, ghl, checks].some(q => q.isLoading);
  if (waiting) return <CrmDataState state="loading" message="Checking outreach…" />;
  const o = outbound.isError ? undefined : outbound.data, h = health.isError ? undefined : health.data, g = ghl.isError ? undefined : ghl.data, c = checks.isError ? undefined : checks.data;
  const unread = (id: string, label: string): StatusItem => ({ id, label, tone: "unknown", status: "could not be read", text: "Refresh to try again." });
  const reason = o?.outboundGlobalPausedReason ?? "";
  const items: StatusItem[] = [
    !o ? unread("outreach", "Outreach") : o.outboundGlobalPaused ? { id: "outreach", testId: "status-outreach", label: "Outreach", tone: "off", status: "paused", text: `Nothing goes out. ${reason ? PAUSE_REASONS[reason] ?? `Reason: ${reason}` : ""}`, href: go("kill-switch"), linkLabel: "Open outreach pause" }
      : { id: "outreach", testId: "status-outreach", label: "Outreach", tone: "ok", status: "on", text: `${o.coldEmailSendsToday.toLocaleString("en-US")} of ${o.outboundDailyEmailCap.toLocaleString("en-US")} outreach emails sent today.`, href: go("kill-switch"), linkLabel: "Open outreach pause" },
    !c ? unread("checks", "Checks") : { id: "checks", testId: "status-checks", label: "Checks", tone: c.passCount === c.totalChecks ? "ok" : "off", status: `${c.passCount} of ${c.totalChecks} passing`, href: go("readiness"), linkLabel: "Open checks" },
    !g ? unread("ghl", "GoHighLevel") : !g.configured ? { id: "ghl", testId: "status-ghl", label: "GoHighLevel", tone: "off", status: "not connected", text: "Outreach is sent through GoHighLevel, so it has to be connected first. Your developer adds the access." }
      : !g.authTest ? { id: "ghl", testId: "banner-ghl-token-invalid", label: "GoHighLevel", tone: "attention", status: "refused the saved access", text: "Nothing reaches GoHighLevel. Ask your developer to replace the access." }
      : g.circuitOpen ? { id: "ghl", testId: "status-ghl", label: "GoHighLevel", tone: "attention", status: "paused after repeated failures", text: "The CRM stopped calling it for a while. It also tries again by itself.", action: isAdmin ? <Button variant="outline" className={BUTTON} disabled={reset.isPending} onClick={() => reset.mutate()} data-testid="button-circuit-reset">Try GoHighLevel again</Button> : undefined }
      : { id: "ghl", testId: "status-ghl", label: "GoHighLevel", tone: "ok", status: "connected", text: h?.webhookLastReceived ? `Last update from it ${formatBusinessDateTime(h.webhookLastReceived)}.` : "No update from it yet." },
    !h ? unread("senders", "Sender addresses") : { id: "senders", testId: "status-senders", label: "Sender addresses", tone: h.activeIdentityCount ? "ok" : h.sendingIdentityCount ? "attention" : "off", status: h.activeIdentityCount ? `${h.activeIdentityCount} of ${h.sendingIdentityCount} ready` : h.sendingIdentityCount ? `none of ${h.sendingIdentityCount} ready` : "none yet", href: isAdmin ? go("wizard") : undefined, linkLabel: "Open sender setup" },
    ...(h && h.recentFailures24h > 0 ? [{ id: "failures", testId: "status-failures", label: "Failed in the last 24 hours", tone: "attention" as const, status: plural(h.recentFailures24h, "message or call", "messages or calls"), href: isAdmin ? go("activity") : undefined, linkLabel: "Open activity" }] : []),
    ...(h?.globalPaused ? [{ id: "planner", testId: "status-planner", label: "Older planner", tone: "off" as const, status: "its leads are on hold", href: go("orchestrator"), linkLabel: "Open older planner" }] : []),
  ];
  return <div className="space-y-6">
    <StatusSummary testId="activation-summary" label="Outreach now" headline={!o ? "We could not read whether outreach is on" : o.outboundGlobalPaused ? "Outreach is paused" : "Outreach is on"} items={items} />
    <section aria-label="Background work" className="space-y-2"><Heading title="Background work" /><WorkerRuntimeSummary /></section>
    <TechnicalSection title="Server switches" hint="for your developer" testId="technical-flags"><Loaded query={flags} what="the server switches">{data => <Rows>{Object.entries(data).map(([key, value]) => <li key={key} className="flex flex-wrap justify-between gap-x-4 px-4 py-2"><span className="break-all">{key}</span><span>{typeof value === "boolean" ? value ? "On" : "Off" : String(value)}</span></li>)}</Rows>}</Loaded></TechnicalSection>
  </div>;
}
