import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { IntegrationReadiness } from "@/components/dashboard/IntegrationReadiness";
import { statusHeadline, StatusSummary, TechnicalSection, type StatusItem, type StatusTone } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

type SubsystemStatus = "pass" | "warn" | "fail" | "disabled";
interface SubsystemResult { id: string; name: string; status: SubsystemStatus; evidence: string; checkedAt: string; details?: Record<string, any> }
interface FullReport {
  subsystems: SubsystemResult[];
  summary: { total: number; pass: number; warn: number; fail: number; disabled: number };
  /** Bounded diagnostic verdict for these probes only; not a release or Stage 9 verdict. */
  verdict: "GO" | "WARN" | "NO-GO";
  checkedAt: string;
}
interface Gate { id: string; label: string; pass: boolean; detail?: string; ownerAction?: string }
interface QueueMetric { name: string; waiting: number; active: number; failed: number; isPaused: boolean }
interface Alert { id: number; severity: string; subsystem: string; summary: string; acknowledged: boolean; createdAt: string }
interface LaunchData {
  timestamp: string;
  gates: Gate[];
  queues: QueueMetric[];
  backups: { name?: string; filename?: string; sizeBytes: number; triggeredBy?: string }[];
  recentAlerts: Alert[];
  alertFeedDegraded?: boolean;
  outboundState?: { globalPaused: boolean; emailChannelPaused: boolean; smsChannelPaused: boolean; dailyCap: number; sendsToday: number };
  deliverability?: { warmupEnabled: boolean; warmupDay: number | null; warmupCap: number | null; bounceThreshold: number; complaintThreshold: number; unsubThreshold: number; noProspectSendEmail: boolean; noProspectSendSms: boolean };
}

type Reading = Pick<StatusItem, "tone" | "status" | "text" | "href" | "linkLabel">;
const ask = (what: string) => `Ask your developer to ${what}.`;
const GHL_LINK = { href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" };
const ok = (status = "working"): Reading => ({ tone: "ok", status });

/** What each server check is called, and what its answer means to the person who runs the business. */
const CHECKS: Record<string, { label: string; read: (result: SubsystemResult, ghlConnected: boolean) => Reading }> = {
  staff_roles: { label: "Staff sign-in", read: r => r.status === "pass" ? ok() : { tone: "attention", status: "no admin account can sign in", text: ask("restore an admin account") } },
  contacts: { label: "Contacts", read: r => linked(r, "contact", r.details?.total, r.details?.ghlLinked) },
  lead_database: { label: "Contact list", read: r => r.status === "pass" ? ok() : { tone: "off", status: "empty", href: "/dashboard/contacts", linkLabel: "Open contacts" } },
  lead_imports: { label: "Imports", read: r => r.status === "pass" ? ok() : r.details ? { tone: "attention", status: "more have failed than finished", href: "/dashboard/lead-imports", linkLabel: "Open imports" } : { tone: "off", status: "none yet" } },
  dedupe_suppression: { label: "Do-not-contact check", read: r => r.status === "pass" ? ok() : r.status === "warn" ? { tone: "attention", status: `working, with ${plural(Number(r.details?.pendingConflicts ?? 0), "GoHighLevel difference")} to review`, href: "/dashboard/system-health?tab=monitor&view=sync-conflicts", linkLabel: "Review differences" } : { tone: "attention", status: "not answering", text: ask("look at this before anything is sent") } },
  pipeline_deals: { label: "Deals", read: r => linked(r, "deal", r.details?.grandTotal, r.details?.grandGhl) },
  tasks: { label: "Tasks", read: r => r.status === "pass" ? ok() : { tone: "off", status: "none yet" } },
  calendar: { label: "Booking calendar", read: r => r.status === "pass" ? ok("set up") : { tone: "off", status: "not set up", text: `"Book a call" links do not open a real calendar. ${ask("add the calendar and its booking link")}` } },
  comms_hub: { label: "Calls and messages", read: r => r.status === "pass" ? ok("connected") : !r.details?.ghlConfigured ? { tone: "off", status: "GoHighLevel is not connected", text: "Calls, texts and replies stay in GoHighLevel.", ...GHL_LINK } : r.details.evidenceQueryFailed ? { tone: "unknown", status: "could not be checked" } : { tone: "attention", status: "not checked for forgery", text: ask("add the GoHighLevel webhook secret") } },
  support_hub: { label: "Support requests", read: () => ok() },
  ai_advisor: { label: "AI", read: r => r.status === "pass" ? ok("set up") : r.status === "warn" ? { tone: "unknown", status: "set up, but recent use could not be read" } : { tone: "off", status: "not set up", text: ask("add an AI key") } },
  merchant_applications: { label: "Merchant applications", read: () => ok() },
  onboarding: { label: "Onboarding", read: r => r.status === "pass" ? ok() : UNREAD },
  statement_review: { label: "Statement reviews", read: () => ok() },
  underwriting: { label: "Underwriting", read: r => r.status === "pass" ? ok() : UNREAD },
  document_vault: { label: "Documents", read: r => r.status === "pass" ? ok() : { tone: "attention", status: "the key that protects saved passwords is missing", text: ask("add it") } },
  form_submissions: { label: "Website forms", read: r => r.status === "pass" ? ok("receiving") : { tone: "off", status: "nothing received yet" } },
  ghl_sync: { label: "GoHighLevel updates", read: (r, connected) => r.status === "pass" ? ok("up to date") : !connected ? { tone: "off", status: "not running", text: "Starts once GoHighLevel is connected." } : r.status === "fail" ? { tone: "attention", status: "stopped after repeated errors", ...GHL_LINK } : { tone: "attention", status: r.details?.lastSyncAt === "never" ? "never run" : "late", text: "Contacts should update every ten minutes.", ...GHL_LINK } },
  ghl_email: { label: "Email through GoHighLevel", read: (r, connected) => r.status === "pass" ? ok("set up") : connected ? { tone: "attention", status: "not set up", ...GHL_LINK } : { tone: "off", status: "GoHighLevel is not connected" } },
  gmail: { label: "Gmail", read: r => r.status === "pass" ? ok("connected") : { tone: "off", status: "not connected", text: "Staff email goes out through the CRM's own account instead.", href: "/dashboard/admin-hub?tab=integrations", linkLabel: "Open integrations" } },
  webhooks: { label: "Messages from GoHighLevel", read: (r, connected) => r.status === "pass" ? ok("checked for forgery") : connected ? { tone: "attention", status: "not checked for forgery", text: ask("add the GoHighLevel webhook secret") } : { tone: "off", status: "none, because GoHighLevel is not connected" } },
  queue_health: { label: "Background work", read: r => {
    if (r.status === "pass") return ok();
    if (r.status === "fail") return { tone: "attention", status: "the database is not answering", text: ask("look at this now") };
    if (r.details?.queueMode !== "bullmq_redis" || r.details?.queueState === "unavailable") return { tone: "off", status: "not set up", text: `Imports, sequences and reminders do not run by themselves. ${ask("connect the job service")}` };
    if (Number(r.details?.queueFailed ?? 0) > 10) return { tone: "attention", status: `${plural(Number(r.details?.queueFailed), "job")} failed`, href: "/dashboard/system-health?tab=incidents", linkLabel: "Open failed work" };
    return { tone: "attention", status: "some jobs are not running", href: "/dashboard/system-health?tab=monitor&view=queue-metrics", linkLabel: "Open background work" };
  } },
  outbound_pause: { label: "Outreach", read: r => r.details?.state === "paused" ? { ...ok("paused"), text: r.status === "pass" ? "Nothing goes out until an admin turns it on." : "Paused for safety, because no choice has been saved." } : r.details?.state ? { tone: "attention", status: "on", text: "Messages can go to real businesses. Check that you meant this.", href: "/dashboard/activation", linkLabel: "Open go-live controls" } : UNREAD },
  audit_log: { label: "Audit log", read: r => r.status === "pass" ? ok() : r.status === "warn" ? ok("working, with nothing in the last hour") : { tone: "attention", status: "nothing recorded", text: ask("check that changes are being recorded") } },
  reporting: { label: "Reports", read: r => r.status !== "pass" ? { tone: "off", status: "nothing recorded yet" } : r.details?.hasDemoData ? { ...ok(), text: `${plural(Number(r.details.demoCount), "test contact")} may be counted in reports.` } : ok() },
  sales_rep_ops: { label: "Call help for reps", read: r => {
    if (r.status === "pass") return ok("ready");
    const why = [r.details?.knowledgeCount === 0 && "no help article has been approved", Number(r.details?.bindingConflicts) > 0 && "a rep is linked to two agent records", r.details?.lastVerdict && r.details.lastVerdict !== "PASS" && "its own check has not passed"].filter(Boolean) as string[];
    return { tone: "off", status: "not ready", text: why.length ? `Because ${why.length > 1 ? `${why.slice(0, -1).join(", ")} and ${why.at(-1)}` : why[0]}.` : ask("run its check on this version"), href: "/dashboard/knowledge-admin", linkLabel: "Open knowledge" };
  } },
};
const UNREAD: Reading = { tone: "unknown", status: "could not be checked", text: "Check again. If it keeps happening, tell your developer." };

function linked(result: SubsystemResult, noun: string, total: unknown, count: unknown): Reading {
  if (!Number(total)) return { tone: "off", status: "none yet" };
  if (result.status === "pass") return ok("linked to GoHighLevel");
  return { tone: "off", status: Number(count) ? `${Number(count).toLocaleString("en-US")} of ${plural(Number(total), noun)} linked to GoHighLevel` : "working, not linked to GoHighLevel" };
}

/** A check that could not run is never reported as a pass, a fault or "not set up". */
const COULD_NOT_RUN = /\b(query|probe|read) (failed|error|threw|partial)|^(DB )?error:|DB error|probe failed|Probe threw|could not be read/i;
export function readinessItems(report: Pick<FullReport, "subsystems">): StatusItem[] {
  const ghlConnected = !!report.subsystems.find(result => result.id === "comms_hub")?.details?.ghlConfigured;
  return report.subsystems.map(result => {
    const check = CHECKS[result.id];
    const reading = result.status !== "pass" && COULD_NOT_RUN.test(result.evidence) ? UNREAD
      : check ? check.read(result, ghlConnected)
      : { tone: ({ pass: "ok", warn: "attention", fail: "attention", disabled: "off" } as const)[result.status] as StatusTone, status: ({ pass: "working", warn: "needs a look", fail: "not working", disabled: "off" } as const)[result.status] };
    return { id: result.id, label: check?.label ?? result.name, ...reading };
  });
}

/** Server checks, in the same words. `need` is what stops working while it is missing. */
const GATES: Record<string, { label: string; yes: string; no: string; need?: string; tone?: StatusTone; href?: string; linkLabel?: string }> = {
  canonical_url: { label: "Website address", yes: "set", no: "not set", need: `Links in emails may open the wrong site. ${ask("set the CRM's address")}`, tone: "attention" },
  database: { label: "Database", yes: "answering", no: "not answering", need: ask("look at this now"), tone: "attention" },
  redis: { label: "Job service", yes: "connected", no: "not connected", need: `Imports, sequences and reminders do not run by themselves. ${ask("connect it")}` },
  ghl: { label: "GoHighLevel", yes: "connected", no: "not connected", need: ask("connect it"), ...GHL_LINK },
  ghl_circuit: { label: "GoHighLevel updates", yes: "not stopped by errors", no: "stopped after repeated errors", tone: "attention", ...GHL_LINK },
  smtp: { label: "Email from the CRM", yes: "set up", no: "not set up", need: `Proposals, welcome emails and alerts depend on GoHighLevel alone. ${ask("add an email account")}` },
  gmail_oauth: { label: "Gmail", yes: "connected", no: "not connected", href: "/dashboard/admin-hub?tab=integrations", linkLabel: "Open integrations" },
  queues: { label: "Background jobs", yes: "all ready", no: "not all ready", need: "They start once the job service is connected." },
  dlq_clean: { label: "Failed jobs", yes: "none", no: "some to look at", tone: "attention", href: "/dashboard/system-health?tab=incidents", linkLabel: "Open failed work" },
  backups: { label: "Database backup", yes: "saved", no: "none yet", need: "Without one, lost records cannot be brought back.", tone: "attention" },
  no_critical_alerts: { label: "Urgent alerts", yes: "none waiting", no: "waiting for you", need: "See the alerts below.", tone: "attention" },
  ai_key: { label: "AI", yes: "set up", no: "not set up", need: ask("add an AI key") },
  sms_a2p: { label: "Text messages", yes: "registered with the phone carriers", no: "not registered with the phone carriers", need: "Texts stay off until this is done. Register in GoHighLevel, then ask your developer to record it." },
};

export function serverItems(data: Pick<LaunchData, "gates" | "outboundState" | "backups">, backupAction?: StatusItem["action"]): StatusItem[] {
  const rows = data.gates.flatMap((gate): StatusItem[] => {
    // The address is one fact to the owner even though the server checks it twice.
    if (gate.id === "app_url_secret" || gate.id === "global_pause") return [];
    const words = GATES[gate.id];
    if (!words) return [{ id: gate.id, label: gate.label, tone: gate.pass ? "ok" : "attention", status: gate.pass ? "ready" : "not ready" }];
    if (!gate.pass && gate.id === "dlq_clean" && /unavailable/i.test(gate.detail ?? "")) return [{ id: gate.id, label: words.label, ...UNREAD }];
    const row: StatusItem = { id: gate.id, label: words.label, tone: gate.pass ? "ok" : words.tone ?? "off", status: gate.pass ? words.yes : words.no };
    if (gate.id === "backups") return [{ ...row, status: gate.pass ? `${plural(data.backups.length, "copy", "copies")} saved` : row.status, text: gate.pass ? undefined : words.need, action: backupAction }];
    return [gate.pass ? row : { ...row, text: words.need, href: words.href, linkLabel: words.linkLabel }];
  });
  if (data.outboundState) rows.push(data.outboundState.globalPaused ? { id: "outreach", label: "Outreach", tone: "ok", status: "paused", text: "Nothing goes out until an admin turns it on." } : { id: "outreach", label: "Outreach", tone: "attention", status: "on", text: "Messages can go to real businesses. Check that you meant this.", href: "/dashboard/activation", linkLabel: "Open go-live controls" });
  return rows;
}

/** Managers can read this page but cannot open these; the words still say what to do. */
const ADMIN_ONLY = /^\/dashboard\/system-health\?tab=(monitor|incidents)/;
const forRole = (items: StatusItem[], role?: string | null) => role === "admin" ? items : items.map(item => item.href && ADMIN_ONLY.test(item.href) ? { ...item, href: undefined } : item);

function headline(items: StatusItem[]): string {
  if (items.some(item => item.tone === "attention" || item.tone === "unknown")) return statusHeadline(items);
  const off = items.filter(item => item.tone === "off").length;
  return off ? `Nothing is broken. ${plural(off, "part")} ${off === 1 ? "is" : "are"} not set up or not used yet` : "Everything is working";
}

function reportText(title: string, checkedAt: string, items: StatusItem[]): string {
  return [title, `Checked ${formatBusinessDateTime(checkedAt)}`, headline(items), "", ...items.map(item => `${item.label}: ${item.status}${typeof item.text === "string" ? `. ${item.text}` : ""}`)].join("\n");
}

function useCopy() {
  const { toast } = useToast();
  return (text: string) => navigator.clipboard.writeText(text)
    .then(() => toast({ title: "Report copied" }))
    .catch(() => toast({ title: "Report not copied", description: "Your browser blocked it. Select the text on the page and copy it instead.", variant: "destructive" }));
}

export default function LaunchReadiness() {
  const [tab, setTab] = useState("full");
  return <div className="space-y-5 pb-12">
    <CrmPageHeader title="Launch readiness" description="What works, what is not set up yet, and what needs you before the CRM goes live." />
    <Tabs value={tab} onValueChange={setTab}>
      <PageTabsRow label="Checks" value={tab} onChange={setTab} tabs={[
        { value: "full", label: "CRM" },
        { value: "infra", label: "Server and sending" },
      ]} />
      <TabsContent value="full" className="mt-4"><CrmChecks /></TabsContent>
      <TabsContent value="infra" className="mt-4"><ServerChecks /></TabsContent>
    </Tabs>
  </div>;
}

function CrmChecks() {
  const client = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const copy = useCopy();
  const report = useCrmQuery<FullReport>({ queryKey: ["/api/admin/launch-readiness-full"], refetchInterval: 60_000, staleTime: 55_000 });
  const run = useMutation({
    mutationFn: async (): Promise<FullReport> => (await apiRequest("POST", "/api/admin/launch-readiness-full/run")).json(),
    onSuccess: data => { client.setQueryData(["/api/admin/launch-readiness-full"], data); toast({ title: "Checked again", description: `${headline(readinessItems(data))}.` }); },
    onError: error => toast({ title: "Not checked", description: requestProblem(error, "The checks did not run. Try again."), variant: "destructive" }),
  });
  if (!report.data) return <div data-testid={report.isError ? "readiness-unavailable" : undefined}><CrmDataState state={report.isError ? "unavailable" : "loading"} message={report.isError ? requestProblem(report.error, "The checks could not be read, so nothing here is known to be working.") : "Running the checks"} onRetry={report.isError ? () => { void report.refetch(); } : undefined} /></div>;
  const items = forRole(readinessItems(report.data), user?.role);
  return <div className="space-y-4">
    <StatusSummary items={items} headline={headline(items)} note={`Checked ${formatBusinessDateTime(report.data.checkedAt)}. Checks again every minute.`} label="CRM checks" testId="readiness-checks" />
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => run.mutate()} disabled={run.isPending} data-testid="button-run-all-checks">{run.isPending ? "Checking" : "Check again"}</Button>
      <Button variant="outline" onClick={() => copy(reportText("Liberty CRM launch readiness", report.data!.checkedAt, items))} data-testid="button-copy-report">Copy report</Button>
    </div>
    <TechnicalSection hint="for your developer" testId="readiness-technical">
      <ul className="space-y-3">{report.data.subsystems.map(result => <li key={result.id} className="text-sm">
        <p className="font-medium">{result.name} <span className="font-normal text-muted-foreground">({result.status})</span></p>
        <p className="break-words text-muted-foreground">{result.evidence}</p>
      </li>)}</ul>
    </TechnicalSection>
  </div>;
}

function Facts({ rows }: { rows: Array<[string, string]> }) {
  return <dl className="divide-y text-sm">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>;
}

function ServerChecks() {
  const client = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const copy = useCopy();
  const query = useCrmQuery<LaunchData>({ queryKey: ["/api/admin/launch-readiness"], refetchInterval: 60_000 });
  const reload = () => client.invalidateQueries({ queryKey: ["/api/admin/launch-readiness"] });
  const backup = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/backups/run"),
    onSuccess: () => { toast({ title: "Database backed up" }); void reload(); },
    onError: error => toast({ title: "Not backed up", description: requestProblem(error, "The backup did not finish. Try again. If it keeps happening, tell your developer."), variant: "destructive" }),
  });
  const seen = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/alerts/${id}/acknowledge`),
    onSuccess: () => { toast({ title: "Marked as seen" }); void reload(); },
    onError: error => toast({ title: "Not marked as seen", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });
  const data = query.data;
  if (!data) return <CrmDataState state={query.isError ? "unavailable" : "loading"} message={query.isError ? requestProblem(query.error, "The server checks could not be read, so nothing here is known to be working.") : "Checking the server"} onRetry={query.isError ? () => { void query.refetch(); } : undefined} />;
  const items = forRole(serverItems(data, user?.role === "admin" ? <Button size="sm" variant="outline" onClick={() => backup.mutate()} disabled={backup.isPending} data-testid="button-run-backup">{backup.isPending ? "Backing up" : "Back up now"}</Button> : undefined), user?.role);
  const { outboundState: outbound, deliverability: limits } = data;
  return <div className="space-y-4">
    <StatusSummary items={items} headline={headline(items)} note={`Checked ${formatBusinessDateTime(data.timestamp)}. Checks again every minute.`} label="Server checks" testId="server-checks" />
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => query.refetch()} disabled={query.isFetching} data-testid="btn-run-checks">{query.isFetching ? "Checking" : "Check again"}</Button>
      <Button variant="outline" onClick={() => copy(reportText("Liberty CRM server checks", data.timestamp, items))} data-testid="btn-copy-report">Copy report</Button>
    </div>
    {(data.recentAlerts.length > 0 || data.alertFeedDegraded) && <section aria-label="Alerts" className="rounded-lg border bg-card">
      <h2 className="px-4 py-3 text-base font-semibold">Alerts</h2>
      {data.alertFeedDegraded && <p className="border-t px-4 py-3 text-sm" role="status">Some alerts could not be read. Check again.</p>}
      <ul className="divide-y border-t">{data.recentAlerts.map(alert => <li key={alert.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
        <div className="min-w-0 flex-1 basis-56"><p className="break-words font-medium">{alert.summary}</p><p className="text-muted-foreground">{alert.severity === "critical" ? "Urgent" : "For information"}, {formatBusinessDateTime(alert.createdAt)}</p></div>
        {alert.acknowledged ? <span className="text-muted-foreground">Seen</span> : <Button size="sm" variant="outline" onClick={() => seen.mutate(alert.id)} disabled={seen.isPending} aria-label={`Mark as seen: ${alert.summary}`} data-testid={`button-ack-alert-${alert.id}`}>Mark as seen</Button>}
      </li>)}</ul>
    </section>}
    {outbound && <section aria-label="Sending" className="rounded-lg border bg-card px-4 py-3">
      <h2 className="text-base font-semibold">Sending</h2>
      {outbound.globalPaused && <p className="text-sm text-muted-foreground">Outreach is paused, so these settings only matter once it is turned on.</p>}
      <Facts rows={[
        ["Sent today", `${outbound.sendsToday.toLocaleString("en-US")} of ${outbound.dailyCap.toLocaleString("en-US")} allowed`],
        ["Email", outbound.emailChannelPaused ? "Off" : outbound.globalPaused ? "On once outreach is on" : "On"],
        ["Text messages", outbound.smsChannelPaused ? "Off" : outbound.globalPaused ? "On once outreach is on" : "On"],
        ...(limits ? [
          ["Slow start for new senders", limits.warmupEnabled ? `Day ${limits.warmupDay ?? 1}, up to ${limits.warmupCap ?? outbound.dailyCap} a day` : "Off"],
          ["Bounces that stop sending", `${limits.bounceThreshold}% or more`],
          ["Spam complaints that stop sending", `${limits.complaintThreshold}% or more`],
          ["Opt-outs that raise an alert", `${limits.unsubThreshold}% or more`],
          ["Staff-only test mode", limits.noProspectSendEmail ? "On, so no email reaches a prospect" : "Off, so email can reach prospects once outreach is on"],
        ] as Array<[string, string]> : []),
      ]} />
    </section>}
    <TechnicalSection hint="for your developer" testId="server-technical">
      <ul className="space-y-2 text-sm">{data.gates.map(gate => <li key={gate.id}><p className="font-medium">{gate.label} <span className="font-normal text-muted-foreground">({gate.pass ? "pass" : "fail"})</span></p><p className="break-words text-muted-foreground">{gate.ownerAction ?? gate.detail}</p></li>)}</ul>
      {data.queues.length > 0 && <div className="text-sm"><h3 className="font-medium">Queues</h3><ul>{data.queues.map(queue => <li key={queue.name} className="flex flex-wrap justify-between gap-x-4"><span>{queue.name}{queue.isPaused ? " (paused)" : ""}</span><span className="text-muted-foreground">{queue.active} active, {queue.waiting} waiting, {queue.failed} failed</span></li>)}</ul></div>}
      {data.backups.length > 0 && <div className="text-sm"><h3 className="font-medium">Backups</h3><ul>{data.backups.map((file, index) => <li key={index} className="break-all text-muted-foreground">{file.name ?? file.filename} ({(file.sizeBytes / 1024).toFixed(1)} KB)</li>)}</ul></div>}
      <IntegrationReadiness />
    </TechnicalSection>
  </div>;
}
