import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatAge, formatBusinessDateTime, formatDurationMinutes, NOT_RECORDED, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { StaffTable } from "@/components/crm/StaffTable";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { sequenceTitle } from "@/lib/ghl-workflow-words";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { ONBOARDING_STAGES, SALES_STAGES } from "@shared/schema";

export const LINK = "inline-flex min-h-6 items-center text-primary underline underline-offset-4 max-md:min-h-11";
export const ago = (value: string | number | null | undefined) => (value ? `${formatAge(new Date(value))} ago` : "never");
export const percent = (value: number | null | undefined) => (typeof value === "number" ? `${value}%` : "—");
export const read = (url: string) => async () => (await apiRequest("GET", url)).json();

/** Loading, "could not be read" and the contents: a panel never shows an empty list for something it could not read. */
export function Loaded<T>({ query, what, testId, children }: { query: UseQueryResult<T>; what: string; testId?: string; children: (data: T) => ReactNode }) {
  if (query.isLoading) return <CrmDataState state="loading" message={`Reading ${what}…`} />;
  if (query.isError || query.data === undefined || query.data === null) return <div data-testid={testId}><CrmDataState state="unavailable" message={`We could not read ${what}. Try again.`} onRetry={() => void query.refetch()} /></div>;
  return <>{children(query.data)}</>;
}
export function Heading({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2"><div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold">{title}</h2>{children && <p className="text-sm text-muted-foreground">{children}</p>}</div>{action}</div>;
}
export function Empty({ children, testId }: { children: ReactNode; testId?: string }) {
  return <p className="rounded-lg border bg-card px-4 py-6 text-sm text-muted-foreground" data-testid={testId}>{children}</p>;
}
export type Figure = { label: string; value: ReactNode; note?: ReactNode; testId?: string };
/** Numbers as one quiet list. No icons and no colour: a number is only good or bad next to its note. */
export function Figures({ items, testId }: { items: Figure[]; testId?: string }) {
  return <dl className="flex flex-wrap gap-px overflow-hidden rounded-lg border bg-border" data-testid={testId}>{items.map((item) => <div key={item.label} className="min-w-0 grow basis-[calc(50%-1px)] bg-card px-4 py-3 sm:basis-[calc(33.333%-1px)] xl:basis-[calc(25%-1px)]">
    <dt className="text-sm text-muted-foreground">{item.label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={item.testId}>{item.value}</dd>{item.note && <dd className="text-sm text-muted-foreground">{item.note}</dd>}
  </div>)}</dl>;
}
export function Rows({ children }: { children: ReactNode }) { return <ul className="divide-y rounded-lg border bg-card text-sm">{children}</ul>; }

// ── Details that do not match ───────────────────────────────────────────────────────
interface SyncConflict { id: number; contactId: number; fieldName: string; internalValue: string | null; ghlValue: string | null; internalUpdatedAt: string | null; ghlUpdatedAt: string | null; resolution: string; resolvedAt: string | null; createdAt: string | null }
const ANSWERS: Record<string, string> = { pending: "Needs an answer", "kept-internal": "Kept the CRM's", "kept-ghl": "Kept GoHighLevel's", manual: "Fixed by hand", all: "All" };
export function SyncConflictsPanel() {
  const [filter, setFilter] = useState("pending");
  const query = useCrmQuery<SyncConflict[]>({ queryKey: ["/api/operator/sync-conflicts", filter], queryFn: read(`/api/operator/sync-conflicts${filter === "all" ? "" : `?resolution=${filter}`}`), refetchInterval: 30000 });
  return <div className="space-y-4">
    <Heading title="Details that do not match" action={<Select value={filter} onValueChange={setFilter}><SelectTrigger className="min-h-11 w-52" aria-label="Show" data-testid="select-conflict-filter"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(ANSWERS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>}>
      The CRM and GoHighLevel hold different details for the same contact. Open the contact and correct it there.
    </Heading>
    <Loaded query={query} what="the differences" testId="sync-conflicts-error">{(list) => list.length === 0
      ? <Empty testId="no-conflicts-message">{filter === "pending" ? "Nothing needs an answer." : "None to show. Choose another answer above."}</Empty>
      : <Rows>{list.map((c) => <li key={c.id} className="space-y-2 px-4 py-3" data-testid={`conflict-card-${c.id}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4"><p><span className="font-medium" data-testid={`conflict-field-${c.id}`}>{plainLabel(c.fieldName.replace(/([a-z])([A-Z])/g, "$1_$2"))}</span>: <span data-testid={`conflict-resolution-${c.id}`}>{(ANSWERS[c.resolution] ?? plainLabel(c.resolution)).toLowerCase()}</span></p><Link href={`/dashboard/contacts/${c.contactId}`} className={LINK}>Open contact</Link></div>
        <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2"><div><dt className="text-muted-foreground">In the CRM{c.internalUpdatedAt && `, changed ${ago(c.internalUpdatedAt)}`}</dt><dd className="break-words" data-testid={`conflict-internal-${c.id}`}>{c.internalValue || NOT_RECORDED}</dd></div>
          <div><dt className="text-muted-foreground">In GoHighLevel{c.ghlUpdatedAt && `, changed ${ago(c.ghlUpdatedAt)}`}</dt><dd className="break-words" data-testid={`conflict-ghl-${c.id}`}>{c.ghlValue || NOT_RECORDED}</dd></div></dl>
        <p className="text-muted-foreground">Found {c.createdAt ? formatBusinessDateTime(c.createdAt) : NOT_RECORDED.toLowerCase()}{c.resolvedAt && `. Answered ${formatBusinessDateTime(c.resolvedAt)}`}.</p>
      </li>)}</Rows>}</Loaded>
  </div>;
}

// ── Contacts GoHighLevel refused ────────────────────────────────────────────────────
interface InvalidGhlContactRow { contactId: number; firstName: string | null; lastName: string | null; email: string | null; reasonCode: string | null; stage: string | null; occurrences: number; lastOccurredAt: string; status: "resolved" | "unresolved" }
export function GhlInvalidContactsPanel() {
  const [status, setStatus] = useState("unresolved");
  const query = useCrmQuery<{ total: number; rows: InvalidGhlContactRow[] }>({ queryKey: ["/api/admin/ghl/invalid-contacts", status], queryFn: read(`/api/admin/ghl/invalid-contacts?status=${status}`), refetchInterval: 60000 });
  return <div className="space-y-4">
    <Heading title="Contacts GoHighLevel refused" action={<Select value={status} onValueChange={setStatus}><SelectTrigger className="min-h-11 w-44" aria-label="Show" data-testid="select-invalid-contacts-filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unresolved">Still refused</SelectItem><SelectItem value="all">All</SelectItem></SelectContent></Select>}>
      Usually the email or phone is missing or wrong. Open the contact and correct it.
    </Heading>
    <Loaded query={query} what="refused contacts" testId="invalid-contacts-error">{({ rows, total }) => rows.length === 0
      ? <Empty testId="no-invalid-contacts-message">No contacts have been refused.</Empty>
      : <><p className="text-sm text-muted-foreground" data-testid="badge-invalid-contacts-count">{plural(total, "contact")}{rows.length < total && `. The latest ${rows.length} are shown`}.</p><Rows>{rows.map((r) => <li key={r.contactId} className="px-4 py-2" data-testid={`invalid-contact-row-${r.contactId}`}>
        <Link href={`/dashboard/contacts/${r.contactId}`} className={LINK}>{[r.firstName, r.lastName].filter(Boolean).join(" ") || "Contact with no name"}</Link>
        <p className="break-words">{r.email || "No email recorded"}. {plainLabel(r.reasonCode, "No reason recorded")}.</p>
        <p className="text-muted-foreground">Refused {plural(r.occurrences, "time")}, last {ago(r.lastOccurredAt)}{r.status === "resolved" && ". Now accepted"}.</p>
      </li>)}</Rows></>}</Loaded>
  </div>;
}

// ── Key numbers ─────────────────────────────────────────────────────────────────────
interface OperatorKpis {
  leadsQueued: number; emailsSent: number; smsSent: number; callsMade: number; totalContacted: number; replies: number; positiveReplies: number; meetingsBooked: number; statementsRequested: number; proposalsSent: number; closedWon: number; closedLost: number;
  /** null: nothing was sent, so there is no rate. */
  bounceRate: number | null; replyRate: number | null; positiveIntentRate: number | null; activeIdentities: number; pausedSystems: number; stuckLeadsCount: number;
}
export function OperatorKpiPanel() {
  const [range, setRange] = useState("today");
  const query = useCrmQuery<OperatorKpis>({ queryKey: ["/api/sdr/operator/kpis", range], queryFn: read(`/api/sdr/operator/kpis?range=${range}`), refetchInterval: 30000 });
  const confirmations = useCrmQuery<{ rate: number; numerator: number; denominator: number }>({ queryKey: ["/api/operator/confirmation-metric"], refetchInterval: 60000 });
  return <div className="space-y-4">
    <Heading title="Key numbers" action={<Select value={range} onValueChange={setRange}><SelectTrigger className="min-h-11 w-40" aria-label="Period" data-testid="select-kpi-range"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="today">Today</SelectItem><SelectItem value="yesterday">Yesterday</SelectItem><SelectItem value="7day">Last 7 days</SelectItem></SelectContent></Select>} />
    <Loaded query={query} what="the numbers" testId="kpi-error">{(k) => <>
      <Figures items={[
        { label: "New leads", value: countText(k.leadsQueued), testId: "kpi-value-leads-queued" },
        { label: "Messages and calls", value: countText(k.totalContacted), note: `${plural(k.emailsSent, "email")}, ${plural(k.smsSent, "text")}, ${plural(k.callsMade, "call")}`, testId: "kpi-value-contacted" },
        { label: "Replies", value: countText(k.replies), note: k.replyRate === null ? undefined : `${percent(k.replyRate)} of messages and calls`, testId: "kpi-value-reply-rate" },
        { label: "Interested replies", value: countText(k.positiveReplies), note: k.positiveIntentRate === null ? undefined : `${percent(k.positiveIntentRate)} of replies`, testId: "kpi-value-positive-intent" },
        { label: "Calls booked", value: countText(k.meetingsBooked), testId: "kpi-value-booked-calls" },
        { label: "Statements received", value: countText(k.statementsRequested), testId: "kpi-value-statements" },
        { label: "Proposals sent", value: countText(k.proposalsSent) },
        { label: "Deals won", value: countText(k.closedWon), note: `${k.closedLost} lost` },
        { label: "Emails that bounced", value: percent(k.bounceRate), note: k.bounceRate === null ? "No emails sent" : undefined, testId: "kpi-value-bounce-rate" },
        { label: "Form confirmations sent today", value: confirmations.data && confirmations.data.denominator > 0 ? `${confirmations.data.numerator} of ${confirmations.data.denominator}` : "—", note: !confirmations.data ? "Could not be read" : confirmations.data.denominator === 0 ? "No forms today" : undefined, testId: "text-confirmation-counts" },
      ]} />
      <h3 className="font-semibold">Right now</h3>
      <Figures items={[
        { label: "Leads waiting too long", value: countText(k.stuckLeadsCount), note: "No change for 2 days", testId: "badge-stuck-leads" },
        { label: "Sender addresses on", value: countText(k.activeIdentities), note: k.pausedSystems ? `${k.pausedSystems} paused` : undefined, testId: "badge-active-inboxes" },
      ]} />
    </>}</Loaded>
  </div>;
}

// ── Sending today ───────────────────────────────────────────────────────────────────
interface SendMonitoringIdentity { id: number; label: string; emailAddress: string; isActive: boolean | null; warmupStatus: string | null; warmupDays: number; dailyLimit: number; sentToday: number; healthScore: number | null; week: { sent: number; bounced: number; replied: number; complaints: number } }
interface SendMonitoringData {
  identities: SendMonitoringIdentity[]; recentSends?: Array<{ action: string; channel: string; sentAt: string }>;
  aggregated: { totalIdentities: number; activeIdentities: number; totalSentToday: number; totalDailyLimit: number; smtpFallbacksLast24h?: number | null; ghlSendsLast24h?: number | null; channelCountsAvailable?: boolean };
}
const ROUTES: Record<string, string> = { "GHL-Direct": "GoHighLevel", "GHL-Workflow": "GoHighLevel workflow", "SMTP-Fallback": "CRM email account" };
const SENDS: Record<string, string> = { proposal_email_sent: "Proposal", merchant_welcome_sent: "Merchant welcome", merchant_portal_welcome_sent: "Portal welcome", co_branded_proposal_sent: "Partner proposal" };
export function SendMonitoringPanel() {
  const query = useCrmQuery<SendMonitoringData>({ queryKey: ["/api/sdr/operator/send-monitoring"], refetchInterval: 15000 });
  const bounces = useCrmQuery<{ contactsWrittenBackToday: number; identities: Array<{ emailAddress: string; inboxBouncesToday: number }> }>({ queryKey: ["/api/sdr/operator/bounce-feedback-summary"], refetchInterval: 60000 });
  return <div className="space-y-4">
    <Heading title="Sending today">Every outreach address and how much of its daily limit it has used.</Heading>
    <Loaded query={query} what="today's sending" testId="send-monitoring-error">{({ aggregated: a, identities, recentSends = [] }) => <>
      <Figures items={[
        { label: "Sent today", value: countText(a.totalSentToday), note: a.totalDailyLimit ? `of ${a.totalDailyLimit.toLocaleString()} allowed` : undefined },
        { label: "Addresses on", value: countText(a.activeIdentities), note: `of ${a.totalIdentities}` },
        { label: "Contacts that bounced today", value: bounces.data ? countText(bounces.data.contactsWrittenBackToday) : "—", note: bounces.isError ? "Could not be read" : undefined },
        { label: "Through GoHighLevel, 24 hours", value: a.channelCountsAvailable === false ? "—" : countText(a.ghlSendsLast24h), note: a.channelCountsAvailable === false ? "Could not be read" : undefined, testId: "channel-count-ghl" },
        { label: "Through the CRM's own email, 24 hours", value: a.channelCountsAvailable === false ? "—" : countText(a.smtpFallbacksLast24h), testId: "channel-count-smtp" },
      ]} />
      {(a.smtpFallbacksLast24h ?? 0) > 0 && <p className="text-sm" data-testid="banner-smtp-fallback-warning">GoHighLevel was not available for {plural(a.smtpFallbacksLast24h!, "email")}, so the CRM sent {a.smtpFallbacksLast24h === 1 ? "it" : "them"} itself. <Link href="/dashboard/system-health?tab=monitor&view=comm-health" className={LINK}>See email health</Link></p>}
      {identities.length === 0 ? <Empty>No outreach addresses have been added. <Link href="/dashboard/admin-hub?tab=integrations" className={LINK}>Add one in Integrations</Link></Empty>
        : <Rows>{identities.map((s) => { const inbox = bounces.data?.identities.find((b) => b.emailAddress === s.emailAddress)?.inboxBouncesToday; return <li key={s.id} className="space-y-1 px-4 py-3" data-testid={`send-identity-${s.id}`}>
          <p className="break-words"><span className="font-medium">{s.label}</span>, {s.emailAddress}: {s.isActive ? "on" : "paused"}{s.warmupStatus === "warming" && `, day ${s.warmupDays} of a 14 day build-up`}</p>
          <p>{s.sentToday} of {s.dailyLimit} sent today{inbox ? `, ${plural(inbox, "bounce")} in the inbox` : ""}.</p>
          <p className="text-muted-foreground">Last 7 days: {s.week.sent} sent, {s.week.bounced} bounced, {s.week.replied} replied{s.week.complaints > 0 && `, ${plural(s.week.complaints, "complaint")}`}.{s.healthScore !== null && ` Health ${Math.round(s.healthScore)} out of 100.`}</p>
        </li>; })}</Rows>}
      {recentSends.length > 0 && <><h3 className="font-semibold">Latest emails</h3><Rows>{recentSends.map((s, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 px-4 py-2" data-testid={`recent-send-${i}`}><span>{SENDS[s.action] ?? plainLabel(s.action)} through {ROUTES[s.channel] ?? plainLabel(s.channel)}</span><span className="text-muted-foreground">{formatBusinessDateTime(s.sentAt)}</span></li>)}</Rows></>}
    </>}</Loaded>
  </div>;
}

// ── Incoming events ─────────────────────────────────────────────────────────────────
interface WebhookEvent { id: number; eventType: string; businessName: string; fromStage: string | null; toStage: string | null; channel: string | null; decisionReason: string | null; complianceResult: string | null; createdAt: string | null }
export function WebhookEventViewer() {
  const [type, setType] = useState("all");
  const all = useCrmQuery<WebhookEvent[]>({ queryKey: ["/api/sdr/operator/webhook-events", "all"], queryFn: read("/api/sdr/operator/webhook-events?limit=50"), refetchInterval: 30000 });
  const one = useCrmQuery<WebhookEvent[]>({ queryKey: ["/api/sdr/operator/webhook-events", type], queryFn: read(`/api/sdr/operator/webhook-events?limit=50&eventType=${encodeURIComponent(type)}`), refetchInterval: 30000, enabled: type !== "all" });
  const types = [...new Set([...(all.data ?? []).map((e) => e.eventType), ...(type === "all" ? [] : [type])])];
  return <div className="space-y-4">
    <Heading title="Outreach events" action={types.length > 0 && <Select value={type} onValueChange={setType}><SelectTrigger className="min-h-11 w-56" aria-label="Kind of event" data-testid="select-event-filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All events</SelectItem>{types.map((t) => <SelectItem key={t} value={t}>{plainLabel(t)}</SelectItem>)}</SelectContent></Select>}>The latest 50 things that happened to outreach leads.</Heading>
    <Loaded query={type === "all" ? all : one} what="events" testId="webhook-events-error">{(events) => events.length === 0 ? <Empty>No events yet. They appear when a lead is contacted, replies or changes stage.</Empty>
      : <Rows>{events.map((e) => <li key={e.id} className="px-4 py-3" data-testid={`webhook-event-${e.id}`}>
        <div className="flex flex-wrap justify-between gap-x-4"><p><span className="font-medium">{plainLabel(e.eventType)}</span>: {e.businessName === "Unknown" ? "business not recorded" : e.businessName}{e.channel && ` by ${plainLabel(e.channel).toLowerCase()}`}</p><span className="text-muted-foreground">{e.createdAt ? formatBusinessDateTime(e.createdAt) : NOT_RECORDED}</span></div>
        {e.toStage && <p>{e.fromStage ? `Moved from ${plainLabel(e.fromStage).toLowerCase()} to ${plainLabel(e.toStage).toLowerCase()}.` : `Moved to ${plainLabel(e.toStage).toLowerCase()}.`}</p>}
        {(e.decisionReason || e.complianceResult) && <p className="break-words text-muted-foreground">{[e.decisionReason, e.complianceResult].filter(Boolean).map((t) => (/\s/.test(t!) ? t : plainLabel(t))).join(". ")}</p>}
      </li>)}</Rows>}</Loaded>
  </div>;
}

// ── Leads waiting too long ──────────────────────────────────────────────────────────
const WAITING: Record<string, string> = { overdue: "The next step is overdue.", waiting_statement: "Still waiting for a statement.", stage_age: "Nothing has changed for a week.", compliance_blocked: "Must not be contacted." };
interface StuckLead { type: string; merchantId: number; businessName: string; currentStage: string | null; reason: string; stageAgeDays?: number }
export function StuckLeadsPanel() {
  const query = useCrmQuery<StuckLead[]>({ queryKey: ["/api/sdr/dashboard/stuck-leads"], refetchInterval: 60000 });
  return <div className="space-y-4">
    <Heading title="Leads waiting too long">Outreach leads whose next step is overdue, or that have not moved for a week.</Heading>
    <Loaded query={query} what="waiting leads" testId="stuck-leads-error">{(leads) => leads.length === 0 ? <Empty>No outreach leads are waiting too long.</Empty>
      : <><p className="text-sm" data-testid="badge-stuck-count">{plural(leads.length, "lead")}</p><Rows>{leads.map((l, i) => <li key={`${l.merchantId}-${i}`} className="px-4 py-3" data-testid={`stuck-lead-${l.merchantId}`}><p className="font-medium">{l.businessName}</p><p>{WAITING[l.type] ?? l.reason}</p>{l.currentStage && <p className="text-muted-foreground">{plainLabel(l.currentStage)}{!!l.stageAgeDays && `, ${plural(l.stageAgeDays, "day")} in this stage`}</p>}</li>)}</Rows></>}</Loaded>
  </div>;
}

// ── Setup checks ────────────────────────────────────────────────────────────────────
interface ActivationStatusData { ready: boolean; checks: Array<{ id: string; label: string; ok: boolean; detail: string }>; ghlSync?: { circuitOpen: boolean; consecutiveFailures: number } }
export function ReadinessChecklistWidget() {
  const query = useCrmQuery<ActivationStatusData>({ queryKey: ["/api/operator/activation-status"], refetchInterval: 30000 });
  return <div className="space-y-4">
    <Heading title="Setup checks">What outreach needs before it can run. Passing them does not turn sending on.</Heading>
    <Loaded query={query} what="the setup checks" testId="readiness-checklist-error">{(data) => {
      const items: StatusItem[] = data.checks.map((c) => ({ id: c.id, testId: `operator-check-${c.id}`, label: c.label, tone: c.ok ? "ok" : "off", status: c.ok ? "yes" : "no", text: c.detail }));
      if (data.ghlSync?.circuitOpen) items.unshift({ id: "circuit", testId: "card-ghl-circuit-open", label: "Updates to GoHighLevel", tone: "attention", status: "stopped after repeated failures", text: `${plural(data.ghlSync.consecutiveFailures, "failure")} in a row. The CRM tries again by itself. If it keeps failing, ask your developer to renew the GoHighLevel access.` });
      const passed = data.checks.filter((c) => c.ok).length;
      return <StatusSummary items={items} testId="text-system-status" label="Setup checks" headline={passed === data.checks.length ? "Every check passed" : `${passed} of ${data.checks.length} checks passed`} />;
    }}</Loaded>
  </div>;
}

// ── Recent messages ─────────────────────────────────────────────────────────────────
interface RecentSendsData { totals: { email: number; calls: number; outbound: number }; recent: Array<{ id: number; to: string; subject: string; status: string; sentAt: string }> }
export function RecentSendsWidget() {
  const query = useCrmQuery<RecentSendsData>({ queryKey: ["/api/operator/recent-sends"], refetchInterval: 30000 });
  return <div className="space-y-4">
    <Heading title="Messages in the last 24 hours" />
    <Loaded query={query} what="recent messages" testId="recent-sends-error">{({ totals, recent }) => <>
      <Figures items={[{ label: "Emails", value: countText(totals.email) }, { label: "Calls", value: countText(totals.calls) }, { label: "Outreach messages", value: countText(totals.outbound) }]} />
      {recent.length === 0 ? <Empty testId="text-no-recent-sends">No emails in the last 24 hours.</Empty>
        : <><h3 className="font-semibold">Latest emails</h3><Rows>{recent.map((r) => <li key={r.id} className="px-4 py-3" data-testid={`recent-send-${r.id}`}><div className="flex flex-wrap justify-between gap-x-4"><p className="min-w-0 break-words font-medium">{r.subject || "No subject"}</p><span className="text-muted-foreground">{formatBusinessDateTime(r.sentAt)}</span></div><p className="break-words text-muted-foreground">To {r.to}: {plainLabel(r.status).toLowerCase()}</p></li>)}</Rows></>}
    </>}</Loaded>
  </div>;
}

// ── Sequences not sending ───────────────────────────────────────────────────────────
interface SilentSequencesData { totalActive: number; silentCount: number; reason: string; lastTick: { at?: string } | null; items: Array<{ id: number; contactId: number; contactName?: string | null; sequenceName?: string | null; currentStep: number; nextActionAt: string | null; updatedAt: string | null }> }
export function SilentSequencesWidget() {
  const query = useCrmQuery<SilentSequencesData>({ queryKey: ["/api/operator/silent-sequences"], refetchInterval: 30000 });
  return <div className="space-y-4">
    <Heading title="Sequences not sending">Contacts in a sequence with no progress for more than a day.</Heading>
    <Loaded query={query} what="sequence progress" testId="silent-sequences-error">{(d) => <>
      <StatusSummary label="Sequence progress" note={`Sequences last ran: ${ago(d.lastTick?.at)}.`} items={[d.totalActive === 0 ? { id: "progress", label: "Contacts in a sequence", tone: "off", status: "none", testId: "text-no-silent" }
        : d.silentCount ? { id: "progress", label: "Contacts not moving", tone: "attention", status: `${d.silentCount} of ${d.totalActive}`, text: <span data-testid="text-silent-reason">{d.reason}</span> }
        : { id: "progress", label: "Contacts in a sequence", tone: "ok", status: `all ${d.totalActive} are moving`, testId: "text-no-silent" }]} />
      {d.items.length > 0 && <Rows>{d.items.map((i) => <li key={i.id} className="px-4 py-2" data-testid={`silent-row-${i.id}`}><Link href={`/dashboard/contacts/${i.contactId}`} className={LINK}>{i.contactName || "Contact with no name"}</Link><p>{i.sequenceName ? sequenceTitle(i.sequenceName) : "Sequence not recorded"}, step {i.currentStep + 1}</p><p className="text-muted-foreground">Next step due {i.nextActionAt ? formatBusinessDateTime(i.nextActionAt) : NOT_RECORDED.toLowerCase()}. Last change {ago(i.updatedAt)}.</p></li>)}</Rows>}
    </>}</Loaded>
  </div>;
}

// ── How often jobs run ──────────────────────────────────────────────────────────────
interface WorkerIntervals { ghlSyncIntervalMs: number; slaCheckIntervalMs: number; ghlFloorMs: number; slaFloorMs: number }
const every = (ms: number) => (ms < 60_000 ? plural(Math.round(ms / 1000), "second") : ms % 60_000 === 0 ? plural(ms / 60_000, "minute") : `${(ms / 60_000).toFixed(1)} minutes`);
export function WorkerIntervalsPanel() {
  const query = useCrmQuery<WorkerIntervals>({ queryKey: ["/api/admin/settings/worker-intervals"] });
  return <div className="space-y-4" data-testid="panel-worker-intervals"><Heading title="How often jobs run">Shorter waits keep things fresher but use more of the GoHighLevel allowance.</Heading>
    <Loaded query={query} what="the current times">{(data) => <IntervalForm key={`${data.ghlSyncIntervalMs}-${data.slaCheckIntervalMs}`} data={data} />}</Loaded></div>;
}
function IntervalForm({ data }: { data: WorkerIntervals }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const start = { ghl: String(data.ghlSyncIntervalMs / 60_000), sla: String(data.slaCheckIntervalMs / 60_000) };
  const [ghl, setGhl] = useState(start.ghl);
  const [sla, setSla] = useState(start.sla);
  const wrong = (value: string, floor: number) => (value.trim() === "" || !(Number(value) * 60_000 >= floor) ? `Enter at least ${every(floor)}.` : "");
  const ghlProblem = wrong(ghl, data.ghlFloorMs), slaProblem = wrong(sla, data.slaFloorMs);
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/admin/settings/worker-intervals", { ghlSyncIntervalMs: Math.round(Number(ghl) * 60_000), slaCheckIntervalMs: Math.round(Number(sla) * 60_000) }),
    onSuccess: () => { toast({ title: "Times saved" }); void qc.invalidateQueries({ queryKey: ["/api/admin/settings/worker-intervals"] }); },
  });
  const field = (id: string, label: string, value: string, set: (v: string) => void, problem: string, testId: string) => <div className="space-y-1">
    <Label htmlFor={id}>{label}</Label>
    <div className="flex items-center gap-2"><Input id={id} type="number" inputMode="decimal" min={0} step="any" value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!problem} aria-describedby={problem ? `${id}-problem` : undefined} className="min-h-11 w-28" data-testid={testId} /><span className="text-sm">minutes</span></div>
    {problem && <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">{problem}</p>}
  </div>;
  return <form className="space-y-4 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (!ghlProblem && !slaProblem) save.mutate(); }}>
    <div className="grid gap-4 md:grid-cols-2">{field("ghl-every", "Check GoHighLevel every", ghl, setGhl, ghlProblem, "input-ghl-sync-interval")}{field("sla-every", "Check overdue work every", sla, setSla, slaProblem, "input-sla-check-interval")}</div>
    {save.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(save.error as Error, "The times may not have been saved, because background work is not running here. Check them after a refresh.")}</p>}
    <Button type="submit" className="min-h-11" disabled={save.isPending || !!ghlProblem || !!slaProblem || (ghl === start.ghl && sla === start.sla)} data-testid="button-save-worker-intervals">{save.isPending ? "Saving…" : "Save times"}</Button>
  </form>;
}

// ── Job activity ────────────────────────────────────────────────────────────────────
interface HeartbeatEntry { queueName: string; expectedSelected?: boolean; workerActive?: boolean; lastSeenAt: string | null; expectedIntervalMs: number; stale: boolean }
export function WorkerHeartbeatPanel() {
  const query = useCrmQuery<{ heartbeats: HeartbeatEntry[]; asOf: string }>({ queryKey: ["/api/admin/worker-heartbeats"], refetchInterval: 30_000 });
  const state = (h: HeartbeatEntry) => (h.expectedSelected === false ? "Off" : h.workerActive === false ? "Not started" : h.stale ? "Gone quiet" : h.lastSeenAt ? "Running" : "Not seen yet");
  return <div className="space-y-4" data-testid="panel-worker-heartbeats"><Heading title="Job activity">When each background job was last seen working.</Heading>
    <Loaded query={query} what="job activity">{({ heartbeats, asOf }) => {
      const on = heartbeats.filter((h) => h.expectedSelected !== false), trouble = on.filter((h) => h.workerActive === false || h.stale);
      return <><StatusSummary label="Job activity" note={`Checked ${formatBusinessDateTime(asOf)}.`} items={[on.length === 0 ? { id: "jobs", label: "Background jobs", tone: "off", status: "none are switched on here" }
        : trouble.length ? { id: "jobs", label: "Background jobs", tone: "attention", status: `${trouble.length} of ${on.length} not working`, text: `${trouble.slice(0, 4).map((h) => plainLabel(h.queueName)).join(", ")}${trouble.length > 4 ? ` and ${trouble.length - 4} more` : ""}. Ask your developer to check them.` }
        : { id: "jobs", label: "Background jobs", tone: "ok", status: `${on.length} switched on` }]} />
        <TechnicalSection title="Every job"><StaffTable aria-label="Background jobs"><TableHeader><TableRow><TableHead>Job</TableHead><TableHead>State</TableHead><TableHead>Runs every</TableHead><TableHead>Last seen</TableHead></TableRow></TableHeader><TableBody>{heartbeats.map((h) => <TableRow key={h.queueName} data-testid={`heartbeat-row-${h.queueName}`}><TableCell>{plainLabel(h.queueName)}</TableCell><TableCell>{state(h)}</TableCell><TableCell>{h.expectedIntervalMs > 0 ? every(h.expectedIntervalMs) : "When needed"}</TableCell><TableCell>{h.lastSeenAt ? formatBusinessDateTime(h.lastSeenAt) : "Never"}</TableCell></TableRow>)}</TableBody></StaffTable></TechnicalSection></>;
    }}</Loaded></div>;
}

const PIPELINE_STAGES: Record<string, readonly string[]> = { sales: SALES_STAGES, onboarding: ONBOARDING_STAGES, support: ["New Ticket", "In Progress", "Waiting on Merchant", "Resolved", "Closed"] };
const PIPELINE_LABELS: Record<string, string> = { sales: "Sales", onboarding: "Onboarding", support: "Support" };

// ── Quiet stage alerts ──────────────────────────────────────────────────────────────
export function PipelineSilenceThresholdsPanel() {
  const query = useCrmQuery<{ thresholds: Record<string, number> }>({ queryKey: ["/api/admin/settings/pipeline-silence-thresholds"] });
  return <div className="space-y-4" data-testid="panel-pipeline-silence-thresholds"><Heading title="Quiet stage alerts">Once a day the CRM warns you when no deal in a stage has changed for 24 hours. Give a stage longer here.</Heading>
    <Loaded query={query} what="the alert times">{(data) => <ThresholdForm key={JSON.stringify(data.thresholds)} saved={data.thresholds} />}</Loaded></div>;
}
function ThresholdForm({ saved }: { saved: Record<string, number> }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, String(v)])));
  const [pipeline, setPipeline] = useState("sales");
  const [stage, setStage] = useState("");
  const [hours, setHours] = useState("");
  const keyOf = (p: string, s: string) => `${p}::${s}`;
  const name = (key: string) => { const [p, ...rest] = key.split("::"); return `${PIPELINE_LABELS[p] ?? plainLabel(p)}: ${rest.join("::")}`; };
  const bad = (v: string) => !(Number(v) > 0) || !Number.isFinite(Number(v));
  const dirty = JSON.stringify(draft) !== JSON.stringify(Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, String(v)])));
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/admin/settings/pipeline-silence-thresholds", { thresholds: Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v)])) }),
    onSuccess: () => { toast({ title: "Alert times saved" }); void qc.invalidateQueries({ queryKey: ["/api/admin/settings/pipeline-silence-thresholds"] }); },
  });
  const stages = (PIPELINE_STAGES[pipeline] ?? []).filter((s) => !(keyOf(pipeline, s) in draft));
  return <div className="space-y-4">
    {Object.keys(draft).length === 0 ? <Empty>Every stage uses 24 hours.</Empty> : <Rows>{Object.entries(draft).map(([key, value]) => <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <Label htmlFor={`hours-${key}`} className="min-w-0 flex-1 basis-48 break-words" data-testid={`thresh-key-${key}`}>{name(key)}</Label>
      <div className="flex items-center gap-2"><Input id={`hours-${key}`} type="number" inputMode="numeric" min={1} value={value} aria-invalid={bad(value)} onChange={(e) => setDraft((p) => ({ ...p, [key]: e.target.value }))} className="min-h-11 w-24" data-testid={`thresh-val-${key}`} /><span>hours</span>
        <Button variant="ghost" className="min-h-11" aria-label={`Remove ${name(key)}`} onClick={() => setDraft((p) => { const next = { ...p }; delete next[key]; return next; })} data-testid={`thresh-delete-${key}`}>Remove</Button></div>
      {bad(value) && <p role="alert" className="w-full text-destructive">Enter the hours as a number above 0.</p>}
    </li>)}</Rows>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (!stage || bad(hours)) return; setDraft((p) => ({ ...p, [keyOf(pipeline, stage)]: hours })); setStage(""); setHours(""); }}>
      <div className="grid gap-1"><Label htmlFor="quiet-pipeline">Pipeline</Label><Select value={pipeline} onValueChange={(v) => { setPipeline(v); setStage(""); }}><SelectTrigger id="quiet-pipeline" className="min-h-11 w-44"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(PIPELINE_STAGES).map((p) => <SelectItem key={p} value={p}>{PIPELINE_LABELS[p] ?? plainLabel(p)}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid gap-1"><Label htmlFor="quiet-stage">Stage</Label><Select value={stage} onValueChange={setStage}><SelectTrigger id="quiet-stage" className="min-h-11 w-52" data-testid="thresh-new-key"><SelectValue placeholder="Choose a stage" /></SelectTrigger><SelectContent>{stages.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid gap-1"><Label htmlFor="quiet-hours">Hours</Label><Input id="quiet-hours" type="number" inputMode="numeric" min={1} value={hours} onChange={(e) => setHours(e.target.value)} className="min-h-11 w-24" data-testid="thresh-new-val" /></div>
      <Button type="submit" variant="outline" className="min-h-11" disabled={!stage || bad(hours)} data-testid="thresh-add-btn">Add to list</Button>
    </form>
    {hours !== "" && !bad(hours) && Number(hours) < 24 && <p className="text-sm text-muted-foreground">The check starts at 24 hours, so a shorter time changes nothing.</p>}
    {save.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(save.error as Error, "The alert times were not saved. Try again.")}</p>}
    <Button className="min-h-11" onClick={() => save.mutate()} disabled={save.isPending || !dirty || Object.values(draft).some(bad)} data-testid="thresh-save-btn">{save.isPending ? "Saving…" : "Save alert times"}</Button>
  </div>;
}

// ── Email subject lines ─────────────────────────────────────────────────────────────
interface SubjectAuditItem { id: number; contactId: number; sequenceName: string | null; currentStep: number | null; nextActionAt: string | null; nextStepSubject: string | null; nextStepType: string | null }
export function SubjectAuditPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<{ totalActive: number; midSequenceCount: number; items: SubjectAuditItem[] }>({ queryKey: ["/api/operator/enrollment-subject-audit"], refetchInterval: 60000 });
  const run = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/operator/enrollment-subject-audit/retrigger", {})).json() as Promise<{ count: number }>,
    onSuccess: ({ count }) => { setAsking(false); toast({ title: count ? `Next step due now for ${plural(count, "contact")}` : "No contact was changed", description: count ? undefined : "None of their sequences are approved to continue." }); void qc.invalidateQueries({ queryKey: ["/api/operator/enrollment-subject-audit"] }); },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  return <div className="space-y-4">
    <Heading title="Next emails in each sequence">Contacts part way through a sequence get the newest subject line when their next email goes out.</Heading>
    <Loaded query={query} what="the next emails">{(d) => <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><p data-testid="text-subject-audit-summary">{d.midSequenceCount ? `${plural(d.midSequenceCount, "contact")} part way through, out of ${d.totalActive} in a sequence.` : d.totalActive ? `Nobody is part way through. ${plural(d.totalActive, "contact")} ${d.totalActive === 1 ? "is" : "are"} waiting for the first step.` : "No contacts are in a sequence."}</p>
        {d.midSequenceCount > 0 && <Button variant="outline" className="min-h-11" onClick={() => { setProblem(""); setAsking(true); }} data-testid="btn-retrigger-enrollments">Make next steps due now</Button>}</div>
      {d.items.length === 0 ? <Empty testId="text-no-mid-sequence">Nothing to show yet.</Empty> : <Rows>{d.items.map((i) => <li key={i.id} className="px-4 py-3" data-testid={`subject-audit-row-${i.id}`}><p className="break-words font-medium">{i.nextStepSubject ?? (i.nextStepType ? `${plainLabel(i.nextStepType)} step` : "No more steps")}</p><p>{i.sequenceName ? sequenceTitle(i.sequenceName) : "Sequence not recorded"}, step {(i.currentStep ?? 0) + 1}. Due {i.nextActionAt ? formatBusinessDateTime(i.nextActionAt) : NOT_RECORDED.toLowerCase()}.</p><Link href={`/dashboard/contacts/${i.contactId}`} className={LINK}>Open contact</Link></li>)}</Rows>}
      <ConfirmDialog open={asking} title="Make next steps due now?" description={`${plural(d.midSequenceCount, "contact")} would get the next email sooner than planned, as soon as sending allows it. Contact rules and the outreach pause still apply.`} confirmLabel="Make due now" busy={run.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => run.mutate()} testId="dialog-retrigger" />
    </>}</Loaded>
  </div>;
}

// ── Replies AI was unsure about ─────────────────────────────────────────────────────
interface LowConfidenceItem { id: number; businessName: string; classifiedIntent: string; confidence: number; replyText: string; createdAt: string }
export function LowConfidencePanel() {
  const query = useCrmQuery<LowConfidenceItem[]>({ queryKey: ["/api/sdr/operator/low-confidence"], refetchInterval: 60000 });
  return <div className="space-y-4"><Heading title="Replies AI was unsure about">Read these yourself. AI was less than 70% sure what the person meant. Last 7 days.</Heading>
    <Loaded query={query} what="these replies" testId="low-confidence-error">{(items) => items.length === 0 ? <Empty>None in the last 7 days.</Empty>
      : <Rows>{items.map((i) => <li key={i.id} className="px-4 py-3" data-testid={`low-confidence-${i.id}`}><div className="flex flex-wrap justify-between gap-x-4"><p className="font-medium">{i.businessName}</p><span className="text-muted-foreground">{i.createdAt ? formatBusinessDateTime(i.createdAt) : NOT_RECORDED}</span></div>{i.replyText && <p className="break-words">{i.replyText}</p>}<p className="text-muted-foreground">AI's guess: {plainLabel(i.classifiedIntent).toLowerCase()}, {Math.round(i.confidence * 100)}% sure</p></li>)}</Rows>}</Loaded></div>;
}

// ── Scheduled jobs ──────────────────────────────────────────────────────────────────
interface JobStatus { jobName: string; status: string; lastStartedAt: string | null; lastFinishedAt: string | null; lastError: string | null; runCount: number; consecutiveFailures: number; updatedAt: string | null; lastDurationMs: number | null }
const JOB_LABELS: Record<string, string> = { "ghl-sync": "Contacts from GoHighLevel", "sla-worker": "Overdue work checks", "inbox-rotation": "Sender address rotation", "content-scheduler": "Scheduled content", "sequence-worker": "Sequences", "anomaly-detection": "Unusual activity checks", "weekly-digest": "Weekly summary", "mid-ingestion": "Merchant account updates", "ghl-sync-mode": "GoHighLevel update mode", "sequence-enrollment-processor": "Adding contacts to sequences", "enrichment-queue-processor": "Business detail lookups" };
/** Stored job status is historical. A "running" row whose last update is old is reported as stale, not live. */
const JOB_STALE_AFTER_MS = 6 * 60 * 60 * 1000;
export function jobFreshness(job: Pick<JobStatus, "updatedAt" | "lastFinishedAt" | "lastStartedAt">, nowMs: number): "fresh" | "stale" | "unknown" {
  const stamp = job.updatedAt ?? job.lastFinishedAt ?? job.lastStartedAt;
  const t = stamp ? new Date(stamp).getTime() : NaN;
  if (!Number.isFinite(t)) return "unknown";
  return nowMs - t > JOB_STALE_AFTER_MS ? "stale" : "fresh";
}
export function JobHealthPanel() {
  const query = useCrmQuery<{ jobs: JobStatus[] }>({ queryKey: ["/api/operator/job-status"], refetchInterval: 30000 });
  const label = (j: JobStatus) => JOB_LABELS[j.jobName] ?? plainLabel(j.jobName);
  return <div className="space-y-4" data-testid="panel-job-health"><Heading title="Scheduled jobs">What each job last reported. Nothing newer than 6 hours means the job may not be running.</Heading>
    <Loaded query={query} what="the jobs" testId="job-health-error">{({ jobs }) => {
      const now = Date.now();
      const rows = jobs.map((j): StatusItem => {
        const fresh = jobFreshness(j, now), last = j.lastFinishedAt ? `Last finished ${ago(j.lastFinishedAt)}${j.lastDurationMs !== null && j.lastDurationMs >= 60_000 ? `, took ${formatDurationMinutes(Math.round(j.lastDurationMs / 60_000))}` : ""}. Run ${plural(j.runCount, "time")}.` : undefined;
        const base = { id: j.jobName, testId: `row-job-${j.jobName}`, label: label(j), text: last };
        if (j.consecutiveFailures > 0) return { ...base, tone: "attention", status: `failed ${plural(j.consecutiveFailures, "time")} in a row` };
        if (fresh === "unknown") return { ...base, tone: "off", status: "has not run yet" };
        if (fresh === "stale") return { ...base, tone: "unknown", status: `nothing reported for ${formatAge(j.updatedAt ?? j.lastFinishedAt ?? j.lastStartedAt)}` };
        return { ...base, tone: "ok", status: j.status === "running" ? "running" : "finished normally" };
      });
      const errors = jobs.filter((j) => j.lastError);
      return <><StatusSummary items={rows} label="Scheduled jobs" headline={jobs.length && rows.every((r) => r.tone === "off") ? "No scheduled job has run here yet" : undefined} />{errors.length > 0 && <TechnicalSection><ul className="space-y-2 text-sm">{errors.map((j) => <li key={j.jobName} className="break-words"><span className="font-medium">{label(j)}</span>: {j.lastError}</li>)}</ul></TechnicalSection>}</>;
    }}</Loaded></div>;
}

// ── Bounces and failures ────────────────────────────────────────────────────────────
interface BounceStats { windowDays: number; emailBounceRate: number | null; smsFailureRate: number | null; emailBouncedTotal: number; smsUndeliverableTotal: number; unreachableContactCount: number; todayFailureEvents: number; topFailureReasons: Array<{ reason: string; count: number }> }
export function BounceFailurePanel() {
  const query = useCrmQuery<BounceStats>({ queryKey: ["/api/operator/bounce-stats"], refetchInterval: 60_000 });
  return <div className="space-y-4" data-testid="bounce-failure-panel"><Heading title="Bounces and failures">Messages and calls that did not get through in the last 7 days.</Heading>
    <Loaded query={query} what="failed messages" testId="bounce-failure-error">{(d) => <>
      <Figures items={[
        { label: "Failed today", value: countText(d.todayFailureEvents), testId: "today-failure-events" },
        { label: "Emails that bounced", value: percent(d.emailBounceRate), note: d.emailBounceRate === null ? "No emails in this period" : undefined, testId: "email-bounce-rate" },
        { label: "Texts that failed", value: percent(d.smsFailureRate), note: d.smsFailureRate === null ? "No texts in this period" : undefined, testId: "sms-failure-rate" },
        { label: "Contacts with a bad email", value: countText(d.emailBouncedTotal), testId: "stat-email-bounced" },
        { label: "Contacts with a bad number", value: countText(d.smsUndeliverableTotal), testId: "stat-sms-undeliverable" },
        { label: "Contacts left out of automatic messages", value: countText(d.unreachableContactCount), testId: "unreachable-count" },
      ]} />
      {d.topFailureReasons.length === 0 ? <Empty>Nothing failed in the last {d.windowDays} days.</Empty> : <><h3 className="font-semibold">What went wrong</h3><dl className="divide-y rounded-lg border bg-card text-sm" data-testid="failure-reasons-list">{d.topFailureReasons.map((r, i) => <div key={r.reason} className="flex justify-between gap-4 px-4 py-2" data-testid={`failure-reason-${i}`}><dt>{plainLabel(r.reason)}</dt><dd className="font-medium tabular-nums">{r.count.toLocaleString()}</dd></div>)}</dl></>}
    </>}</Loaded></div>;
}

// ── Email health ────────────────────────────────────────────────────────────────────
interface CommHealthData { smtp: { configured: boolean; host: string | null; port: number; user: string | null }; ghl: { emailConfigured: boolean; fullyConfigured: boolean }; proposalAutoSend: boolean }
export function CommHealthPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<CommHealthData>({ queryKey: ["/api/operator/communications-health"], refetchInterval: 60_000 });
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => (await apiRequest("PUT", "/api/settings/proposal-auto-send", { enabled })).json() as Promise<{ enabled: boolean }>,
    onSuccess: ({ enabled }) => { setAsking(false); void qc.invalidateQueries({ queryKey: ["/api/operator/communications-health"] }); void qc.invalidateQueries({ queryKey: ["/api/settings/proposal-auto-send"] }); toast({ title: enabled ? "New proposals now go out by themselves" : "New proposals now wait for you" }); },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  return <div className="space-y-4" data-testid="panel-comm-health"><Heading title="Email health">How the CRM sends proposals, welcome emails and staff alerts.</Heading>
    <Loaded query={query} what="email health">{(d) => <>
      <StatusSummary testId="card-comm-channels" label="Email health" headline={d.ghl.emailConfigured || d.smtp.configured ? "Email is set up" : "Email is not set up yet"} items={[
        d.ghl.emailConfigured ? { id: "ghl", testId: "row-ghl-email-status", label: "Through GoHighLevel", tone: d.ghl.fullyConfigured ? "ok" : "attention", status: d.ghl.fullyConfigured ? "connected" : "partly set up", text: d.ghl.fullyConfigured ? undefined : "Ask your developer to finish the GoHighLevel setup." } : { id: "ghl", testId: "row-ghl-email-status", label: "Through GoHighLevel", tone: "off", status: "not connected", href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" },
        d.smtp.configured ? { id: "smtp", testId: "row-smtp-status", label: "Through the CRM's own email account", tone: "ok", status: "set up" } : { id: "smtp", testId: "row-smtp-status", label: "Through the CRM's own email account", tone: "off", status: "not set up", text: "This is the backup when GoHighLevel is not available. Ask your developer to add an email account." },
      ]} />
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm" data-testid="card-proposal-auto-send"><div className="min-w-0 flex-1 basis-60"><h3 className="font-medium">New proposals</h3><p>{d.proposalAutoSend ? "Emailed to the merchant as soon as they are ready." : "Wait until someone checks and sends them."}</p></div>
        <Button variant="outline" className="min-h-11" onClick={() => { setProblem(""); setAsking(true); }} data-testid="button-toggle-auto-send-health">{d.proposalAutoSend ? "Check before sending" : "Send automatically"}</Button></section>
      <ConfirmDialog open={asking} title={d.proposalAutoSend ? "Check proposals before sending?" : "Send new proposals automatically?"} description={d.proposalAutoSend ? "New proposals will wait until someone sends them." : "Every new proposal will be emailed to the merchant with nobody checking it first."} confirmLabel={d.proposalAutoSend ? "Check first" : "Send automatically"} busy={toggle.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => toggle.mutate(!d.proposalAutoSend)} testId="dialog-auto-send" />
      <TechnicalSection><p className="text-sm text-muted-foreground">Email account: {d.smtp.host ? `${d.smtp.host}, port ${d.smtp.port}` : "none (SMTP_HOST, SMTP_USER, SMTP_PASS)"}. GoHighLevel: {d.ghl.emailConfigured ? "access found" : "no access (GHL_PRIVATE_INTEGRATION_TOKEN, GHL_LOCATION_ID)"}.</p></TechnicalSection>
    </>}</Loaded></div>;
}

// ── GoHighLevel connection ──────────────────────────────────────────────────────────
interface GhlHealth { connected: boolean; status: "ok" | "expired" | "unconfigured" | "slow"; latencyMs: number | null; locationName?: string; error?: string; failureCount: number | null; lastSync: string | null; checkedAt?: string | null }
interface GhlFailure { id: number; action: string; entityKey?: string; entityId?: number | null; details?: unknown; createdAt?: string }
export function GhlConnectionPanel() {
  const health = useCrmQuery<GhlHealth>({ queryKey: ["/api/admin/ghl-health"], refetchInterval: 60_000, retry: false, staleTime: 25_000 });
  const failures = useCrmQuery<{ logs: GhlFailure[] }>({ queryKey: ["/api/admin/ghl-failures"], retry: false, staleTime: 30_000 });
  const settings = { href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel settings" };
  return <div className="space-y-4" data-testid="panel-ghl-connection"><Heading title="GoHighLevel connection" action={<Button variant="outline" className="min-h-11" disabled={health.isFetching} onClick={() => { void health.refetch(); void failures.refetch(); }} data-testid="button-refresh-ghl-health">{health.isFetching ? "Checking…" : "Check again"}</Button>} />
    <Loaded query={health} what="the connection">{(d) => <StatusSummary label="GoHighLevel connection" note={d.checkedAt ? `Checked ${formatBusinessDateTime(d.checkedAt)}.` : undefined} items={[
      d.status === "ok" ? { id: "connection", testId: "card-ghl-status", label: "Connection", tone: "ok", status: "connected", text: d.locationName ? `Account: ${d.locationName}.` : undefined }
        : d.status === "expired" ? { id: "connection", testId: "card-ghl-status", label: "Connection", tone: "attention", status: "access has expired", text: "Ask your developer to renew the access.", ...settings }
        : d.status === "slow" ? { id: "connection", testId: "card-ghl-status", label: "Connection", tone: "unknown", status: "GoHighLevel did not answer in time", text: "Check again in a minute." }
        : { id: "connection", testId: "card-ghl-status", label: "Connection", tone: "off", status: "not connected", text: "Calls, texts and contact changes stay in GoHighLevel until your developer connects it.", ...settings },
      { id: "last", testId: "card-ghl-last-sync", label: "Last successful update", tone: d.lastSync ? "ok" : "off", status: d.lastSync ? ago(d.lastSync) : "none recorded" },
      d.failureCount === null ? { id: "failures", testId: "card-ghl-failure-count", label: "Failed updates in the last 24 hours", tone: "unknown", status: "could not be read" }
        : { id: "failures", testId: "card-ghl-failure-count", label: "Failed updates in the last 24 hours", tone: d.failureCount ? "attention" : "ok", status: d.failureCount ? String(d.failureCount) : "none recorded" },
    ]} />}</Loaded>
    <section className="space-y-2" data-testid="section-ghl-failed-ops">
      {(failures.isError || (failures.data?.logs.length ?? 0) > 0) && <h3 className="font-semibold">Failed updates</h3>}
      {failures.isError ? <CrmDataState state="unavailable" message="Failed updates could not be read. Try again." onRetry={() => void failures.refetch()} />
        : (failures.data?.logs.length ?? 0) > 0 && <><p className="text-sm text-muted-foreground">The CRM tries these again when the contact next changes.</p><Rows>{failures.data!.logs.slice(0, 25).map((f) => <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2" data-testid={`row-ghl-failure-${f.id}`}><p>{plainLabel(f.action.replace(/^ghl_/, ""))}, {ago(f.createdAt)}</p>{f.entityId ? <Link href={`/dashboard/contacts/${f.entityId}`} className={LINK}>Open contact</Link> : null}</li>)}</Rows></>}
    </section>
    {(health.data?.error || (failures.data?.logs.length ?? 0) > 0) && <TechnicalSection><ul className="space-y-1 text-sm text-muted-foreground">{health.data?.error && <li className="break-words">{health.data.error}</li>}{health.data?.status === "ok" && typeof health.data.latencyMs === "number" && <li>Answered in {health.data.latencyMs} milliseconds.</li>}{failures.data?.logs.slice(0, 25).map((f) => { const x = f.details as { error?: string; message?: string } | string | null; return <li key={f.id} className="break-words">{f.action}, {f.entityKey ?? f.entityId ?? "no key"}: {typeof x === "string" ? x : x?.error ?? x?.message ?? "no reason recorded"}</li>; })}</ul></TechnicalSection>}
  </div>;
}

// ── Deleted in GoHighLevel ──────────────────────────────────────────────────────────
interface DeletedRecord { id: number; entityType: string | null; entityId: number | null; entityKey: string | null; action: string; createdAt: string | null }
const DELETIONS: Record<string, string> = { ghl_delete_propagated: "Deleted in the CRM and passed on to GoHighLevel", ghl_delete_received: "Deleted in GoHighLevel", ghl_delete_detected: "No longer in GoHighLevel", ghl_delete_failed: "Could not be deleted in GoHighLevel" };
export function DeletedRecordsPanel() {
  const query = useCrmQuery<{ records: DeletedRecord[]; total: number }>({ queryKey: ["/api/ghl/deleted-records"], queryFn: read("/api/ghl/deleted-records?limit=50"), refetchInterval: 60000 });
  return <div className="space-y-4"><Heading title="Deleted in GoHighLevel">A list of past deletions. Nothing can be deleted from here, and deleting a CRM record does not delete it in GoHighLevel.</Heading>
    <Loaded query={query} what="past deletions">{({ records, total }) => records.length === 0 ? <Empty testId="text-no-deleted-records">No deletions have been recorded.</Empty>
      : <><p className="text-sm text-muted-foreground" data-testid="badge-deleted-records-count">{plural(total, "deletion")}{records.length < total && `. The latest ${records.length} are shown`}.</p><Rows>{records.map((r) => <li key={r.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-3" data-testid={`row-deleted-record-${r.id}`}><div className="min-w-0"><p className="break-words"><span className="font-medium">{plainLabel(r.entityType)}</span>{r.entityKey && !/^[\w-]{15,}$/.test(r.entityKey) && `: ${r.entityKey}`}</p><p className="text-muted-foreground">{DELETIONS[r.action] ?? plainLabel(r.action)}</p></div><span className="text-muted-foreground">{r.createdAt ? formatBusinessDateTime(r.createdAt) : NOT_RECORDED}</span></li>)}</Rows></>}</Loaded></div>;
}
