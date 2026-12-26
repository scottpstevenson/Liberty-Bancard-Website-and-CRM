import { leadNextStep } from "@/lib/lead-next-step";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDate, formatBusinessDateTime, formatMoney, formatRate, NOT_RECORDED, plural } from "@shared/crm-format";
import type { LifecycleStageCountsResponse, OperatorSdrStatsResponse } from "@shared/operator-dashboard-types";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { StaffTable } from "@/components/crm/StaffTable";
import { ago, Empty, Figures, Heading, LINK, Loaded, percent, read, Rows } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useRetainedLocalIntent } from "@/hooks/use-retained-local-intent";
import { useToast } from "@/hooks/use-toast";
import { SEQUENCE_KINDS, sequenceTitle } from "@/lib/ghl-workflow-words";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { ProcessorIntelligence } from "@/pages/dashboard/sdr/ProcessorIntelligence";

type Choice = readonly [value: string, label: string];
function Pick({ label, value, onChange, options, testId, className = "w-44" }: { label: string; value: string; onChange: (value: string) => void; options: readonly Choice[]; testId?: string; className?: string }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger className={`min-h-11 ${className}`} aria-label={label} data-testid={testId}><SelectValue /></SelectTrigger><SelectContent>{options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}</SelectContent></Select>;
}
const DAYS: readonly Choice[] = [["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]];
const num = (value: string | number | null | undefined) => Number(value ?? 0);
const cost = (cents: number | null | undefined) => (typeof cents !== "number" ? "—" : cents > 0 && cents < 1 ? "Under 1 cent" : formatMoney(cents / 100, { cents: true }));
/** One bar per day. The same numbers are in the list under it, so the picture is not the only way to read them. */
function DayBars({ days, label, testId }: { days: ReadonlyArray<{ day: string; value: number }>; label: string; testId?: string }) {
  const top = Math.max(...days.map((d) => d.value), 0);
  if (top <= 0) return null;
  return <figure className="space-y-1 rounded-lg border bg-card p-4" data-testid={testId}><figcaption className="text-sm font-medium">{label}</figcaption>
    <div className="flex h-24 items-end gap-px" aria-hidden="true">{days.map((d) => <div key={d.day} className="min-w-0 flex-1 rounded-t-sm bg-primary" style={{ height: `${d.value > 0 ? Math.max((d.value / top) * 100, 3) : 0}%` }} />)}</div>
    <p className="flex justify-between text-sm text-muted-foreground"><span>{days[0].day}</span><span>{days[days.length - 1].day}</span></p></figure>;
}
const dayName = (value: string) => formatBusinessDate(`${value.slice(0, 10)}T12:00:00Z`);

// ── Google business search ──────────────────────────────────────────────────────────
interface SearchControl {
  enabled: boolean; state: "closed" | "open" | "half_open"; consecutive_failures: number; opened_at: string | null; reason_code: string | null; window_calls: number; window_successes: number; window_failures: number; window_started_at: string; window_ends_at: string;
  lifetime_calls: string | number; lifetime_successes: string | number; lifetime_failures: string | number; yield_websites: string | number; yield_emails: string | number; yield_phones: string | number;
}
interface SearchRow { successes: string | number; provider_errors: string | number; blocked: string | number; total: string | number }
interface SearchUsage { byDay: Array<SearchRow & { day: string }>; byCallSite: Array<SearchRow & { call_site: string | null }>; byBlockReason: Array<{ block_reason: string | null; total: string | number }> }
type SearchAction = "toggle" | "recovery" | "reset";
export function SerperControlPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [action, setAction] = useState<SearchAction | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<{ control: SearchControl }>({ queryKey: ["/api/admin/serper/control"], refetchInterval: 30000 });
  const run = useMutation({
    mutationFn: async (kind: SearchAction) => {
      const c = query.data!.control;
      const res = kind === "toggle" ? await apiRequest("PATCH", "/api/admin/serper/enabled", { enabled: !c.enabled, reason: reason.trim() })
        : kind === "recovery" ? await apiRequest("POST", "/api/admin/serper/recovery", { reason: reason.trim() })
        : await apiRequest("POST", "/api/admin/serper/reset-window", { reason: reason.trim(), expectedWindowStartedAt: c.window_started_at });
      return res.json() as Promise<{ control: SearchControl }>;
    },
    onSuccess: ({ control }, kind) => {
      setAction(null);
      toast(kind === "toggle" ? { title: control.enabled ? "Business search is on" : "Business search is off" } : kind === "reset" ? { title: "Counts started again" } : control.state === "closed" ? { title: "Business search is working again" } : { title: "The test search did not work", description: "Business search is still stopped." });
      // Show only what the server saved.
      qc.setQueryData(["/api/admin/serper/control"], { control });
      void qc.invalidateQueries({ queryKey: ["/api/admin/serper/control"] });
    },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  const ask = (next: SearchAction) => { setReason(""); setProblem(""); setAction(next); };
  return <div className="space-y-6"><Heading title="Business search">A paid Google search (Serper) that finds websites, emails and phone numbers for leads.</Heading>
    <Loaded query={query} what="business search" testId="serper-control-error">{({ control: c }) => {
      const blocked = c.state !== "closed";
      const words = action === "toggle"
        ? c.enabled ? { title: "Turn off business search?", text: "The CRM stops looking up business details until someone turns it on.", confirm: "Turn off" }
          : { title: "Turn on business search?", text: `Each search costs money.${blocked ? " It is also stopped after repeated failures, so it will not search until a test search works." : ""}`, confirm: "Turn on" }
        : action === "recovery" ? { title: "Try one test search?", text: "This makes one paid search. If it works, business search starts again. If not, it stays stopped.", confirm: "Run test search" }
        : { title: "Start the counts again?", text: "This sets the counts for this period back to 0. It does not buy more searches or turn anything on.", confirm: "Start counts again" };
      return <>
        <StatusSummary label="Business search" items={[
          { id: "on", testId: "badge-serper-enabled", label: "Business search", tone: c.enabled ? "ok" : "off", status: c.enabled ? "on" : "off", action: <Button variant="outline" className="min-h-11" onClick={() => ask("toggle")} data-testid="btn-serper-toggle">{c.enabled ? "Turn off" : "Turn on"}</Button> },
          c.state === "closed" ? { id: "state", testId: "badge-serper-state", label: "Failures", tone: "ok", status: "none that stop it" }
            : { id: "state", testId: "badge-serper-state", label: "Failures", tone: "attention", status: c.state === "open" ? "stopped after repeated failures" : "being tested", text: c.opened_at ? `Stopped ${formatBusinessDateTime(c.opened_at)}.` : undefined, action: <Button variant="outline" className="min-h-11" onClick={() => ask("recovery")} data-testid="btn-serper-recovery">Run test search</Button> },
        ]} />
        <Figures items={[
          { label: "Searches this period", value: countText(c.window_calls), note: `${c.window_failures} failed. Ends ${formatBusinessDate(c.window_ends_at)}`, testId: "text-serper-window-usage" },
          { label: "Searches ever", value: num(c.lifetime_calls).toLocaleString("en-US"), note: `${num(c.lifetime_failures).toLocaleString("en-US")} failed` },
          { label: "Websites found", value: num(c.yield_websites).toLocaleString("en-US") }, { label: "Emails found", value: num(c.yield_emails).toLocaleString("en-US") }, { label: "Phones found", value: num(c.yield_phones).toLocaleString("en-US") },
        ]} />
        <UsagePanel />
        <TechnicalSection><div className="space-y-3 text-sm text-muted-foreground"><p>Safety stop: {c.state}, {plural(c.consecutive_failures, "failure")} in a row{c.reason_code && `, ${c.reason_code}`}.</p><Button variant="outline" className="min-h-11" onClick={() => ask("reset")} data-testid="btn-serper-reset-window">Start counts again</Button></div></TechnicalSection>
        <ConfirmDialog open={action !== null} title={words.title} description={words.text} confirmLabel={words.confirm} busy={run.isPending} disabled={!reason.trim()} problem={problem} onClose={() => setAction(null)} onConfirm={() => action && run.mutate(action)} testId="dialog-serper"><div className="space-y-1"><Label htmlFor="serper-reason">Reason</Label><Textarea id="serper-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} disabled={run.isPending} data-testid="input-serper-reason" /><p className="text-sm text-muted-foreground">Saved in the audit log.</p></div></ConfirmDialog>
      </>;
    }}</Loaded></div>;
}
function UsagePanel() {
  const [days, setDays] = useState("14");
  const query = useCrmQuery<SearchUsage>({ queryKey: ["/api/admin/serper/usage-log", days], queryFn: read(`/api/admin/serper/usage-log?days=${days}`), refetchInterval: 60000 });
  const cells = (r: SearchRow) => <><TableCell>{num(r.total)}</TableCell><TableCell>{num(r.successes)}</TableCell><TableCell>{num(r.provider_errors)}</TableCell><TableCell>{num(r.blocked)}</TableCell></>;
  const head = (first: string) => <TableHeader><TableRow><TableHead>{first}</TableHead><TableHead>Searches</TableHead><TableHead>Worked</TableHead><TableHead>Failed</TableHead><TableHead>Not allowed</TableHead></TableRow></TableHeader>;
  return <section className="space-y-3" data-testid="section-serper-usage-log"><Heading title="Where searches are used" action={<Pick label="Period" value={days} onChange={setDays} options={DAYS} testId="select-serper-usage-range" />} />
    <Loaded query={query} what="the search history" testId="serper-usage-log-error">{(d) => d.byDay.length + d.byCallSite.length === 0 ? <Empty testId="serper-usage-log-empty">No searches in this period.</Empty> : <>
      <DayBars label="Searches each day" days={[...d.byDay].reverse().map((r) => ({ day: dayName(String(r.day)), value: num(r.total) }))} />
      <StaffTable aria-label="Searches by feature">{head("Used by")}<TableBody>{d.byCallSite.map((r) => <TableRow key={r.call_site ?? "none"} data-testid={`row-serper-callsite-${r.call_site ?? "unknown"}`}><TableCell>{plainLabel(r.call_site)}</TableCell>{cells(r)}</TableRow>)}</TableBody></StaffTable>
      <TechnicalSection title="Day by day" >{d.byBlockReason.length > 0 && <p className="mb-3 text-sm">Not allowed because: {d.byBlockReason.map((r) => `${plainLabel(r.block_reason).toLowerCase()} (${num(r.total)})`).join(", ")}.</p>}<StaffTable aria-label="Searches by day">{head("Day")}<TableBody>{d.byDay.map((r) => <TableRow key={String(r.day)}><TableCell>{dayName(String(r.day))}</TableCell>{cells(r)}</TableRow>)}</TableBody></StaffTable></TechnicalSection>
    </>}</Loaded></section>;
}

// ── Merchants who may leave ─────────────────────────────────────────────────────────
interface SaveCase { id: number; contactId: number; churnScore?: number | null; riskTier: string; triggerSignals: string[]; status: string; assignedTo?: string | null; playbookDay: number; escalationLevel: number; lastActivityAt?: string | null; contact?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null }
const CASE_STATES: readonly Choice[] = [["open", "Open"], ["retained", "Stayed"], ["churned", "Left"], ["escalated", "Escalated"], ["all", "All"]];
type CaseQuestion = { kind: "advance" | "retained" | "churned"; item: SaveCase };
export function SaveCasesPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [filter, setFilter] = useState("open");
  const [asking, setAsking] = useState<CaseQuestion | null>(null);
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<{ cases: SaveCase[] }>({ queryKey: ["/api/save-cases", filter], queryFn: read(`/api/save-cases?status=${filter}`), refetchInterval: 60_000 });
  const save = useMutation({
    mutationFn: ({ kind, item }: CaseQuestion) => (kind === "advance" ? apiRequest("POST", `/api/save-cases/${item.id}/advance`) : apiRequest("PATCH", `/api/save-cases/${item.id}`, { status: kind, outcome: kind })),
    onSuccess: (_r, { kind }) => { setAsking(null); toast({ title: kind === "advance" ? "Moved to the next day" : kind === "retained" ? "Marked as stayed" : "Marked as left" }); void qc.invalidateQueries({ queryKey: ["/api/save-cases"] }); },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  const name = (c: SaveCase) => [c.contact?.firstName, c.contact?.lastName].filter(Boolean).join(" ") || c.contact?.email || "Contact with no name";
  const ask = (kind: CaseQuestion["kind"], item: SaveCase) => { setProblem(""); setAsking({ kind, item }); };
  return <div className="space-y-4" data-testid="panel-save-cases"><Heading title="Merchants who may leave" action={<Pick label="Show" value={filter} onChange={setFilter} options={CASE_STATES} testId="select-save-case-filter" />}>Contact each one, then record whether they stayed or left.</Heading>
    <Loaded query={query} what="these merchants">{({ cases }) => cases.length === 0 ? <Empty>{filter === "open" ? "No merchants are marked as likely to leave." : "None to show. Choose another answer above."}</Empty>
      : <Rows>{cases.map((c) => <li key={c.id} className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4"><Link href={`/dashboard/contacts/${c.contactId}`} className={LINK}>{name(c)}</Link><span>{plainLabel(c.riskTier)} risk{typeof c.churnScore === "number" && `, score ${c.churnScore}`}</span></div>
        {c.triggerSignals?.length > 0 && <p>Why: {c.triggerSignals.map((s) => plainLabel(String(s)).toLowerCase()).join(", ")}</p>}
        {/* The server only records these days. It sends nothing to the manager or owner, so do not say it did. */}
        {c.status === "open" && c.escalationLevel > 0 && <p className="font-medium">{c.escalationLevel >= 2 ? "Open for 10 days or more: tell the owner." : "Open for 5 days or more: tell the manager."}</p>}
        <p className="text-muted-foreground">Day {c.playbookDay}. {c.assignedTo ? "Assigned" : "Not assigned"}.{c.lastActivityAt && ` Last change ${formatBusinessDate(c.lastActivityAt)}.`}</p>
        {c.status === "open" ? <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" onClick={() => ask("retained", c)}>They stayed</Button><Button variant="outline" className="min-h-11" onClick={() => ask("churned", c)}>They left</Button><Button variant="ghost" className="min-h-11" onClick={() => ask("advance", c)}>Next day</Button></div> : <p>{CASE_STATES.find(([v]) => v === c.status)?.[1] ?? plainLabel(c.status)}</p>}
      </li>)}</Rows>}</Loaded>
    {asking && <ConfirmDialog open title={asking.kind === "advance" ? `Move ${name(asking.item)} to day ${asking.item.playbookDay + 1}?` : `Mark ${name(asking.item)} as ${asking.kind === "retained" ? "stayed" : "left"}?`} description={asking.kind === "advance" ? "This only changes the day shown here. No message is sent." : "This closes the case. The merchant record does not change."} confirmLabel={asking.kind === "advance" ? "Move to next day" : asking.kind === "retained" ? "Mark as stayed" : "Mark as left"} busy={save.isPending} problem={problem} onClose={() => setAsking(null)} onConfirm={() => save.mutate(asking)} testId="dialog-save-case" />}
  </div>;
}

// ── Waiting for GoHighLevel ─────────────────────────────────────────────────────────
interface DeferredEnrollment { id: number; ghlContactId: string; workflowKey: string; enqueuedAt: string; retryCount: number; nextRetryAt?: string | null; lastError?: string | null }
export function GhlDeferredQueuePanel() {
  const query = useCrmQuery<{ pending: DeferredEnrollment[]; recentlyFailed: DeferredEnrollment[] }>({ queryKey: ["/api/admin/ghl-deferred-queue"], refetchInterval: 60_000 });
  const list = (rows: DeferredEnrollment[], waiting: boolean) => <Rows>{rows.map((r) => <li key={r.id} className="px-4 py-3"><p className="font-medium">{plainLabel(r.workflowKey)}</p><p className="text-muted-foreground">Asked {formatBusinessDateTime(r.enqueuedAt)}. Tried {plural(r.retryCount, "time")}.{waiting && ` Next try ${r.nextRetryAt ? formatBusinessDateTime(r.nextRetryAt) : "not set"}.`}</p></li>)}</Rows>;
  return <div className="space-y-4" data-testid="panel-ghl-deferred-queue"><Heading title="Waiting for GoHighLevel">Contacts the CRM could not add to a GoHighLevel workflow. It tries again by itself.</Heading>
    <Loaded query={query} what="the waiting list">{({ pending = [], recentlyFailed = [] }) => <>
      <h3 className="font-semibold">Will try again: {pending.length}</h3>{pending.length ? list(pending, true) : <Empty>Nothing is waiting.</Empty>}
      <h3 className="font-semibold">Gave up: {recentlyFailed.length}{recentlyFailed.length === 50 && " (latest 50)"}</h3>{recentlyFailed.length ? list(recentlyFailed, false) : <Empty>Nothing has been given up on.</Empty>}
      {pending.length + recentlyFailed.length > 0 && <TechnicalSection><ul className="space-y-1 text-sm text-muted-foreground">{[...pending, ...recentlyFailed].map((r) => <li key={r.id} className="break-words">{r.workflowKey}, GoHighLevel contact {r.ghlContactId}: {r.lastError ?? "no reason recorded"}</li>)}</ul></TechnicalSection>}
    </>}</Loaded></div>;
}

// ── Sequences by industry ───────────────────────────────────────────────────────────
interface CoverageRow { id: number; version: number; retiredAt: string | null; vertical: string; sequenceType: string; sequenceStatus: string; totalSteps: number; enrolled: number; step1Complete: number; step3Complete: number; completed: number; conversionRate: number; lastEnrolledAt: string | null; daysSinceEnrollment: number | null }
export function VerticalCoveragePanel() {
  const intents = useRetainedLocalIntent();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState<CoverageRow | null>(null);
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<CoverageRow[]>({ queryKey: ["/api/sequences/vertical-coverage"], refetchInterval: 60000 });
  const toggle = useMutation({
    mutationFn: async (row: CoverageRow) => {
      if (!row.version || row.retiredAt) throw new Error("This sequence is retired or has changed. Refresh the page and try again.");
      const res = await apiRequest("PUT", `/api/sequences/${row.id}/toggle-status`, intents.payload(`toggle:${row.id}`, { expectedVersion: row.version }));
      intents.accepted(`toggle:${row.id}`);
      return res.json() as Promise<{ status: string }>;
    },
    onSuccess: (updated) => { setAsking(null); toast({ title: updated.status === "active" ? "Sequence turned on" : "Sequence paused" }); void qc.invalidateQueries({ queryKey: ["/api/sequences/vertical-coverage"] }); void qc.invalidateQueries({ queryKey: ["/api/sequences"] }); },
    onError: (error: Error) => setProblem(requestProblem(error, "The sequence was not changed. Refresh the page and try again.")),
  });
  const exportCsv = (rows: CoverageRow[]) => {
    const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const lines = [["Industry", "Kind", "Status", "Steps", "Contacts", "Finished step 1", "Finished step 3", "Finished", "Finished %"], ...rows.map((r) => [r.vertical, r.sequenceType, r.sequenceStatus, r.totalSteps, r.enrolled, r.step1Complete, r.step3Complete, r.completed, r.enrolled ? r.conversionRate : ""])];
    const url = URL.createObjectURL(new Blob([lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `sequences-by-industry-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
    toast({ title: `Downloaded ${plural(rows.length, "sequence")}` });
  };
  const on = asking?.sequenceStatus === "active";
  return <div className="space-y-4" data-testid="vertical-coverage-panel"><Heading title="Sequences by industry">How many contacts are in each sequence and how far they get.</Heading>
    <Loaded query={query} what="the sequences" testId="vertical-coverage-error">{(rows) => {
      const q = search.trim().toLowerCase();
      const shown = rows.filter((r) => `${r.vertical} ${r.sequenceType}`.toLowerCase().includes(q));
      return <><p className="text-sm">{rows.length === 0 ? "No sequences yet." : `${plural(rows.length, "sequence")}. ${rows.filter((r) => r.enrolled === 0).length} have no contacts.`}</p>
        <div className="flex flex-wrap gap-3"><Input type="search" aria-label="Search sequences" placeholder="Search by industry" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-11 max-w-sm" data-testid="input-vertical-coverage-search" /><Button variant="outline" className="min-h-11" onClick={() => exportCsv(shown)} disabled={!shown.length} data-testid="button-export-vertical-coverage">Download list</Button></div>
        {shown.length === 0 ? <Empty testId="vertical-coverage-empty">{rows.length ? "No sequence matches that search." : "Create a sequence first."}</Empty> : <StaffTable aria-label="Sequences by industry" data-testid="table-vertical-coverage" singleAction><TableHeader><TableRow><TableHead>Industry</TableHead><TableHead>Status</TableHead><TableHead>Contacts</TableHead><TableHead>Finished step 1</TableHead><TableHead>Finished step 3</TableHead><TableHead>Finished</TableHead><TableHead>Last contact added</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
          <TableBody>{shown.map((r) => <TableRow key={r.id} data-testid={`row-vertical-coverage-${r.id}`}><TableCell><span className="font-medium">{plainLabel(r.vertical)}</span>{r.sequenceType && <span className="block text-muted-foreground">{sequenceTitle(r.sequenceType)}</span>}</TableCell><TableCell data-testid={`status-vertical-${r.id}`}>{r.sequenceStatus === "active" ? "On" : plainLabel(r.sequenceStatus)}</TableCell><TableCell data-testid={`enrolled-vertical-${r.id}`}>{r.enrolled.toLocaleString()}</TableCell><TableCell data-testid={`step1-vertical-${r.id}`}>{formatRate(r.step1Complete, r.enrolled)}</TableCell><TableCell data-testid={`step3-vertical-${r.id}`}>{formatRate(r.step3Complete, r.enrolled)}</TableCell><TableCell data-testid={`completed-vertical-${r.id}`}>{r.enrolled ? `${r.completed.toLocaleString()} (${r.conversionRate}%)` : "—"}</TableCell><TableCell data-testid={`last-enrolled-vertical-${r.id}`}>{r.lastEnrolledAt ? formatBusinessDate(r.lastEnrolledAt) : "Never"}</TableCell>
            <TableCell>{r.retiredAt ? "Retired" : <Button variant="outline" className="min-h-11" onClick={() => { setProblem(""); setAsking(r); }} aria-label={`${r.sequenceStatus === "active" ? "Pause" : "Turn on"} ${plainLabel(r.vertical)}`} data-testid={`button-toggle-sequence-${r.id}`}>{r.sequenceStatus === "active" ? "Pause" : "Turn on"}</Button>}</TableCell></TableRow>)}</TableBody></StaffTable>}</>;
    }}</Loaded>
    {asking && <ConfirmDialog open title={on ? "Pause this sequence?" : "Turn on this sequence?"} description={on ? `${asking.enrolled ? `The ${plural(asking.enrolled, "contact")} in it` : "Contacts in it"} will get no more messages from it until it is turned on.` : "Contacts can be added to it. Contact rules and the outreach pause still apply."} confirmLabel={on ? "Pause sequence" : "Turn on sequence"} busy={toggle.isPending} problem={problem} onClose={() => setAsking(null)} onConfirm={() => toggle.mutate(asking)} testId="dialog-toggle-sequence" />}
  </div>;
}

// ── AI ──────────────────────────────────────────────────────────────────────────────
const AI_USES: Record<string, string> = { "advisor-chat": "Assistant chat", advisor: "Assistant chat", insights: "Dashboard summaries", "compose-email": "Email drafts", "ticket-classify": "Ticket sorting", "statement-analysis": "Statement reading", proposal: "Proposal drafts", blueprint: "Deal plans", enrichment: "Business details", "reply-classify": "Reply sorting", "outbound-copy": "Outreach drafts", "website-quality": "Website checks", "nightly-discovery": "Nightly lead search", "chargeback-copilot": "Chargeback help", "auto-reply": "Reply drafts", "content-generation": "Content drafts", "social-generation": "Social post drafts", "training-generation": "Training drafts" };
const aiUse = (type: string) => AI_USES[type] ?? plainLabel(type);
const sure = (score: number | null | undefined) => (typeof score === "number" && score > 0 ? `${Math.round(score * 100)}%` : "—");
interface AiHealthMetrics { totalCalls: number; successCalls: number; errorCalls: number; avgLatencyMs: number; avgConfidenceScore: number; flaggedCount: number; topErrors: Array<{ error: string; count: number }>; byTriggerType: Record<string, { calls: number; errors: number; avgConfidence: number; avgLatencyMs: number; flagged: number }>; confidenceDistribution: { high: number; medium: number; low: number }; todayCostCents: number; monthCostCents: number; dailyRollup: Array<{ date: string; calls: number }>; confidenceThreshold: number }
export function AiHealthPanel() {
  const [range, setRange] = useState("7d");
  const query = useCrmQuery<AiHealthMetrics>({ queryKey: ["/api/operator/ai-health", range], queryFn: read(`/api/operator/ai-health?range=${range}`), refetchInterval: 30000 });
  return <div className="space-y-4"><Heading title="AI health" action={<Pick label="Period" value={range} onChange={setRange} options={[["today", "Today"], ["24h", "Last 24 hours"], ["7d", "Last 7 days"], ["30d", "Last 30 days"]]} testId="select-health-range" />}>Whether AI is answering, how sure it is and what it costs.</Heading>
    <Loaded query={query} what="AI health">{(m) => {
      const c = m.confidenceDistribution, uses = Object.entries(m.byTriggerType).sort((a, b) => b[1].calls - a[1].calls);
      return <><StatusSummary label="AI health" items={[
        m.totalCalls === 0 ? { id: "answers", label: "Answers", tone: "off", status: "AI was not used in this period" } : { id: "answers", label: "Answers", tone: m.errorCalls ? "attention" : "ok", status: `${m.successCalls} of ${m.totalCalls} worked`, testId: "text-completion-rate" },
        { id: "check", testId: "text-flagged-count", label: "Answers to check", tone: m.flaggedCount ? "attention" : "ok", status: m.flaggedCount ? String(m.flaggedCount) : "none", text: `AI was less than ${Math.round((m.confidenceThreshold ?? 0.5) * 100)}% sure.`, ...(m.flaggedCount ? { href: "/dashboard/system-health?tab=monitor&view=ai-activity", linkLabel: "See AI use" } : {}) },
      ]} />
      <Figures items={[
        { label: "How sure, on average", value: sure(m.avgConfidenceScore), testId: "text-avg-confidence" }, { label: "Time to answer", value: m.avgLatencyMs > 0 ? `${(m.avgLatencyMs / 1000).toFixed(1)} s` : "—", testId: "text-avg-latency" },
        { label: "Cost today", value: cost(m.todayCostCents), testId: "text-cost-today" }, { label: "Cost this month", value: cost(m.monthCostCents), testId: "text-cost-month" },
        ...(c.high + c.medium + c.low > 0 ? [{ label: "Very sure (75% or more)", value: countText(c.high) }, { label: "Fairly sure (50 to 74%)", value: countText(c.medium) }, { label: "Not sure (under 50%)", value: countText(c.low) }] : []),
      ]} />
      <DayBars label="AI answers each day, last 30 days" days={(m.dailyRollup ?? []).slice(-30).map((d) => ({ day: dayName(d.date), value: d.calls }))} testId="card-completions-over-time" />
      {uses.length > 0 && <StaffTable aria-label="AI by use"><TableHeader><TableRow><TableHead>Used for</TableHead><TableHead>Answers</TableHead><TableHead>Failed</TableHead><TableHead>How sure</TableHead><TableHead>To check</TableHead></TableRow></TableHeader><TableBody>{uses.map(([t, s]) => <TableRow key={t} data-testid={`health-row-${t}`}><TableCell>{aiUse(t)}</TableCell><TableCell>{s.calls}</TableCell><TableCell>{s.errors}</TableCell><TableCell>{sure(s.avgConfidence)}</TableCell><TableCell>{s.flagged}</TableCell></TableRow>)}</TableBody></StaffTable>}
      {m.topErrors.length > 0 && <TechnicalSection><ul className="space-y-1 text-sm">{m.topErrors.map((e, i) => <li key={i} className="break-words" data-testid={`error-row-${i}`}>{plural(e.count, "time")}: {e.error}</li>)}</ul></TechnicalSection>}</>;
    }}</Loaded></div>;
}
interface AiCostSummary { summary: { todayCostCents: number; todayCalls: number; monthCostCents: number; monthCalls: number; byTriggerType: Record<string, { calls: number; costCents: number; promptTokens: number; completionTokens: number }> }; dailyRollup: Array<{ date: string; costCents: number }> }
interface AiLog { id: number; triggerType: string; model: string; promptTokens: number; completionTokens: number; costCents: number; error: string | null; durationMs: number | null; confidenceScore: number | null; flagged: boolean | null; createdAt: string }
interface AiLogDetail extends AiLog { promptHash: string | null; rawPrompt: string | null; rawResponse: string | null }
export function AiActivityPanel() {
  const [use, setUse] = useState("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [flagged, setFlagged] = useState("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const SIZE = 50;
  const params = new URLSearchParams({ limit: String(SIZE), offset: String(page * SIZE), ...(use !== "all" && { triggerType: use }), ...(start && { startDate: start }), ...(end && { endDate: end }), ...(flagged === "yes" && { flaggedOnly: "true" }) });
  const costs = useCrmQuery<AiCostSummary>({ queryKey: ["/api/operator/ai-cost-summary"], refetchInterval: 60000 });
  const query = useCrmQuery<{ logs: AiLog[]; totals: { totalCalls: number; totalCostCents: number } }>({ queryKey: ["/api/operator/ai-audit", params.toString()], queryFn: read(`/api/operator/ai-audit?${params}`), refetchInterval: 30000 });
  const change = (set: (v: string) => void) => (v: string) => { set(v); setPage(0); };
  return <div className="space-y-6"><section className="space-y-4"><Heading title="AI cost" />
    <Loaded query={costs} what="AI costs">{({ summary: s, dailyRollup }) => { const uses = Object.entries(s?.byTriggerType ?? {}).sort((a, b) => b[1].costCents - a[1].costCents); return <>
      <Figures items={[{ label: "Today", value: cost(s.todayCostCents), note: plural(s.todayCalls, "answer"), testId: "text-today-ai-cost" }, { label: "This month", value: cost(s.monthCostCents), note: plural(s.monthCalls, "answer"), testId: "text-month-ai-cost" }]} />
      <DayBars label="Cost each day, last 30 days" days={(Array.isArray(dailyRollup) ? dailyRollup : []).map((d) => ({ day: dayName(d.date), value: d.costCents }))} testId="chart-ai-spend-trend" />
      {uses.length > 0 && <StaffTable aria-label="AI cost this month"><TableHeader><TableRow><TableHead>Used for</TableHead><TableHead>Answers this month</TableHead><TableHead>Cost</TableHead></TableRow></TableHeader><TableBody>{uses.map(([t, u]) => <TableRow key={t} data-testid={`row-cost-trigger-${t}`}><TableCell>{aiUse(t)}</TableCell><TableCell data-testid={`text-calls-${t}`}>{u.calls.toLocaleString()}</TableCell><TableCell data-testid={`text-cost-${t}`}>{cost(u.costCents)}</TableCell></TableRow>)}</TableBody></StaffTable>}
    </>; }}</Loaded></section>
    <section className="space-y-4"><Heading title="Every AI answer" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1"><Label>Used for</Label><Pick label="Used for" value={use} onChange={change(setUse)} options={[["all", "Everything"], ...Object.entries(AI_USES)]} testId="select-trigger-type" className="w-full" /></div>
        <div className="space-y-1"><Label>Show</Label><Pick label="Show" value={flagged} onChange={change(setFlagged)} options={[["all", "All answers"], ["yes", "Answers to check"]]} testId="button-toggle-flagged" className="w-full" /></div>
        <div className="space-y-1"><Label htmlFor="ai-from">From</Label><Input id="ai-from" type="date" value={start} max={end || undefined} onChange={(e) => change(setStart)(e.target.value)} className="min-h-11" data-testid="input-start-date" /></div>
        <div className="space-y-1"><Label htmlFor="ai-to">To</Label><Input id="ai-to" type="date" value={end} min={start || undefined} onChange={(e) => change(setEnd)(e.target.value)} className="min-h-11" data-testid="input-end-date" /></div>
      </div>
      <Loaded query={query} what="AI answers">{({ logs = [], totals }) => <><p className="text-sm" data-testid="text-total-calls">{plural(totals?.totalCalls ?? 0, "answer")}, <span data-testid="text-total-cost">{cost(totals?.totalCostCents)}</span></p>
        {logs.length === 0 ? <Empty>{use !== "all" || start || end || flagged === "yes" ? "No answers match. Change the choices above." : "AI has not been used yet."}</Empty>
          : <StaffTable aria-label="AI answers" singleAction><TableHeader><TableRow><TableHead>Used for</TableHead><TableHead>When</TableHead><TableHead>Result</TableHead><TableHead>How sure</TableHead><TableHead>Cost</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{logs.map((l) => <TableRow key={l.id} data-testid={`row-ai-log-${l.id}`}><TableCell>{aiUse(l.triggerType)}</TableCell><TableCell>{formatBusinessDateTime(l.createdAt)}</TableCell><TableCell>{l.error ? "Failed" : l.flagged ? "Check this" : "Worked"}</TableCell><TableCell>{sure(l.confidenceScore)}</TableCell><TableCell>{cost(l.costCents)}</TableCell><TableCell><Button variant="outline" className="min-h-11" onClick={() => setOpen(l.id)} aria-label={`Open ${aiUse(l.triggerType)}, ${formatBusinessDateTime(l.createdAt)}`} data-testid={`button-view-log-${l.id}`}>Open</Button></TableCell></TableRow>)}</TableBody></StaffTable>}
        {(page > 0 || logs.length === SIZE) && <div className="flex gap-3"><Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage((p) => p - 1)} data-testid="button-prev-page">Newer</Button><Button variant="outline" className="min-h-11" disabled={logs.length < SIZE} onClick={() => setPage((p) => p + 1)} data-testid="button-next-page">Older</Button></div>}</>}</Loaded></section>
    {open !== null && <AiLogDialog id={open} onClose={() => setOpen(null)} />}
  </div>;
}
function AiLogDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useCrmQuery<AiLogDetail>({ queryKey: ["/api/operator/ai-audit", id], queryFn: read(`/api/operator/ai-audit/${id}`) });
  const [asking, setAsking] = useState(false);
  const replay = useMutation({ mutationFn: async () => (await apiRequest("POST", `/api/operator/ai-audit/${id}/replay`, {})).json() as Promise<{ newResponse: string; diff: { changed: boolean } }>, onSuccess: () => setAsking(false) });
  const text = (label: string, value: string, testId: string) => <div className="space-y-1"><Label htmlFor={testId}>{label}</Label><Textarea id={testId} readOnly value={value} className="h-32" data-testid={testId} /></div>;
  return <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" data-testid="dialog-ai-log-detail"><DialogHeader className="text-left"><DialogTitle>{query.data ? aiUse(query.data.triggerType) : "AI answer"}</DialogTitle></DialogHeader>
    <Loaded query={query} what="this answer">{(l) => <div className="space-y-4"><p className="text-sm">{formatBusinessDateTime(l.createdAt)}. {l.error ? "It failed." : l.flagged ? "AI was not sure. Check this answer." : "It worked."}</p>
      {l.rawResponse ? text("Answer", l.rawResponse, "textarea-raw-response") : !l.error && <p className="text-sm text-muted-foreground">The answer was not kept.</p>}
      {l.rawPrompt && text("What AI was asked", l.rawPrompt, "textarea-raw-prompt")}
      {l.rawPrompt && <Button variant="outline" className="min-h-11" onClick={() => { replay.reset(); setAsking(true); }} data-testid="button-replay-prompt">Ask again</Button>}
      {replay.data && <div className="space-y-2"><p className="text-sm font-medium" role="status">{replay.data.diff.changed ? "The new answer is different." : "The new answer is the same."}</p>{text("New answer", replay.data.newResponse, "textarea-replay-response")}</div>}
      <TechnicalSection><p className="break-words text-sm text-muted-foreground">Model {l.model}. {(l.promptTokens + l.completionTokens).toLocaleString()} tokens, {cost(l.costCents)}{l.durationMs ? `, ${(l.durationMs / 1000).toFixed(1)} seconds` : ""}. Reference {l.id}.{l.error && ` Reason: ${l.error}`}</p></TechnicalSection>
      <ConfirmDialog open={asking} title="Ask AI again?" description="This sends the same question again and costs money. Nothing in the CRM changes." confirmLabel="Ask again" busy={replay.isPending} problem={replay.isError ? requestProblem(replay.error as Error, "AI could not answer. Try again later.") : ""} onClose={() => setAsking(false)} onConfirm={() => replay.mutate()} testId="dialog-replay" />
    </div>}</Loaded></DialogContent></Dialog>;
}

// ── Checks before an update ─────────────────────────────────────────────────────────
interface PreDeployResult { ranAt: string; passed: boolean; passedCount: number; totalCount: number; skippedCount: number; suites: Array<{ name: string; passed: boolean; skipped: boolean; durationMs: number }> }
export function DeploymentReadinessCard() {
  const query = useCrmQuery<{ value: PreDeployResult | null }>({ queryKey: ["/api/admin/pre-deploy-result", "card"], queryFn: async () => ({ value: await read("/api/admin/pre-deploy-result")() }), refetchInterval: 60000 });
  return <section className="space-y-3" data-testid="card-deployment-readiness"><h2 className="text-lg font-semibold">Checks before the last update</h2>
    <Loaded query={query} what="the last checks" testId="card-deployment-readiness-error">{({ value: d }) => {
      if (!d) return <div data-testid="card-deployment-readiness-empty"><StatusSummary label="Update checks" items={[{ id: "gate", label: "Update checks", tone: "off", status: "no result recorded", text: "Your developer runs these checks before each update." }]} /></div>;
      const failed = d.suites.filter((s) => !s.passed && !s.skipped);
      return <><StatusSummary label="Update checks" items={[{ id: "gate", testId: "badge-deploy-status", label: "Update checks", tone: d.passed ? "ok" : "attention", status: d.passed ? "passed" : `${failed.length} failed`, text: `${d.passedCount} of ${d.totalCount} passed${d.skippedCount ? `, ${d.skippedCount} skipped` : ""}. Run ${formatBusinessDateTime(d.ranAt)}.${d.passed ? "" : " Ask your developer to fix these before the next update."}` }]} />
        <TechnicalSection><ul className="space-y-1 text-sm">{[...failed, ...d.suites.filter((s) => !failed.includes(s))].map((s, i) => <li key={i} className="break-words">{s.passed ? "Passed" : s.skipped ? "Skipped" : "Failed"}: {s.name}</li>)}</ul></TechnicalSection></>;
    }}</Loaded></section>;
}

// ── Statement uploads with a problem ────────────────────────────────────────────────
interface UploadFailure { id: number; dealId: number | null; step: number | null; stepName: string | null; error: string | null; timestamp: string | null; createdAt: string | null }
const UPLOAD_STEPS: Record<number, string> = { 1: "Checking the contact", 2: "Linking the company", 3: "Creating or moving the deal", 4: "Saving the file", 5: "Asking AI to read it", 6: "Telling the rep", 7: "Updating GoHighLevel", 8: "Setting the stage", 9: "Confirming with the merchant", 10: "Drafting the proposal", 11: "Adding the follow-up" };
export function StatementUploadFailuresPanel() {
  const query = useCrmQuery<UploadFailure[]>({ queryKey: ["/api/operator/statement-upload-failures"] });
  const step = (f: UploadFailure) => (f.step ? UPLOAD_STEPS[f.step] : undefined) ?? plainLabel(f.stepName, "Step not recorded");
  return <div className="space-y-4" data-testid="panel-statement-upload-failures"><Heading title="Statement uploads with a problem">The file is always kept. These are later steps that did not finish, so someone should do them by hand.</Heading>
    <Loaded query={query} what="upload problems">{(list) => list.length === 0 ? <Empty testId="card-no-failures">No upload problems are recorded.</Empty> : <>
      <p className="text-sm">{plural(list.length, "problem")}{list.length > 50 && ". The latest 50 are shown"}.</p>
      <Rows>{list.slice(0, 50).map((f) => <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-3" data-testid={`row-failure-${f.id}`}><div><p className="font-medium">{step(f)}</p><p className="text-muted-foreground">{(f.timestamp || f.createdAt) ? formatBusinessDateTime(f.timestamp || f.createdAt) : NOT_RECORDED}</p></div>{f.dealId && <Link href={`/dashboard/pipeline?id=${f.dealId}`} className={LINK} data-testid={`link-deal-${f.dealId}`}>Open deal</Link>}</li>)}</Rows>
      <TechnicalSection><ul className="space-y-1 text-sm text-muted-foreground">{list.slice(0, 50).map((f) => <li key={f.id} className="break-words">{step(f)}: {f.error ?? "no reason recorded"}</li>)}</ul></TechnicalSection></>}</Loaded></div>;
}

// ── Website and CRM activity ────────────────────────────────────────────────────────
const ACTIVITY: Record<string, string> = { phone_call_click: "Taps on the phone number", booking_cta_click: "Taps on the booking button", closed_won: "Deals won" };
export const activityLabel = (row: { stage: string; eventName: string }) => ACTIVITY[row.eventName] ?? row.stage.charAt(0) + row.stage.slice(1).toLowerCase();
interface ConversionEvent { id: number; eventName: string; occurredAt: string; contactId: number | null; dealId: number | null; channel: string | null; blockReason: string | null; dealStage: string | null; offerRoute: string | null }
export function ConversionPanel() {
  const [days, setDays] = useState("30");
  const activity = useCrmQuery<{ funnel: Array<{ stage: string; eventName: string; count: number }> }>({ queryKey: ["/api/analytics/conversion-funnel", days], queryFn: read(`/api/analytics/conversion-funnel?days=${days}`) });
  const sources = useCrmQuery<{ rows: Array<{ utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; cnt: string }> }>({ queryKey: ["/api/analytics/utm-attribution", days], queryFn: read(`/api/analytics/utm-attribution?days=${days}`) });
  const events = useCrmQuery<{ events: ConversionEvent[] }>({ queryKey: ["/api/analytics/conversion-events", 7], queryFn: read("/api/analytics/conversion-events?days=7&limit=100") });
  return <div className="space-y-6" data-testid="panel-conversion"><section className="space-y-3" data-testid="card-conversion-funnel"><Heading title="Website and CRM activity" action={<Pick label="Period" value={days} onChange={setDays} options={DAYS} testId="select-conversion-days" />}>How often each thing happened. These are counts, not conversion rates. <Link href="/dashboard/reporting?tab=growth&growthView=conversion-funnel" className={LINK}>See conversion rates</Link></Heading>
    <Loaded query={activity} what="activity">{({ funnel = [] }) => { const rows = funnel.filter((r) => r.count > 0), top = Math.max(0, ...rows.map((r) => r.count)); return rows.length === 0 ? <Empty>No activity in this period.</Empty> : <Rows>{rows.map((r) => <li key={r.eventName} className="px-4 py-2" data-testid={`funnel-row-${r.eventName}`}><p className="flex justify-between gap-4"><span>{activityLabel(r)}</span><span className="font-medium tabular-nums">{r.count.toLocaleString()}</span></p><div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${(r.count / top) * 100}%` }} /></div></li>)}</Rows>; }}</Loaded></section>
    <section className="space-y-3" data-testid="card-utm-attribution"><Heading title="Where visitors came from">From the tracking codes in your links.</Heading>
      <Loaded query={sources} what="sources">{({ rows = [] }) => rows.length === 0 ? <Empty>No visits with a tracking code in this period.</Empty> : <StaffTable aria-label="Where visitors came from"><TableHeader><TableRow><TableHead>Source</TableHead><TableHead>Type</TableHead><TableHead>Campaign</TableHead><TableHead>Times</TableHead></TableRow></TableHeader><TableBody>{[...rows].sort((a, b) => Number(b.cnt) - Number(a.cnt)).slice(0, 10).map((r, i) => <TableRow key={i} data-testid={`utm-row-${i}`}><TableCell>{r.utmSource ? plainLabel(r.utmSource) : "Not recorded"}</TableCell><TableCell>{r.utmMedium ? plainLabel(r.utmMedium) : "—"}</TableCell><TableCell>{r.utmCampaign ? plainLabel(r.utmCampaign) : "—"}</TableCell><TableCell>{Number(r.cnt).toLocaleString()}</TableCell></TableRow>)}</TableBody></StaffTable>}</Loaded></section>
    <section className="space-y-3" data-testid="card-recent-conversion-events"><Heading title="Latest events">Last 7 days, newest first.</Heading>
      <Loaded query={events} what="events">{({ events: list = [] }) => list.length === 0 ? <Empty>Nothing in the last 7 days.</Empty> : <Rows>{list.slice(0, 50).map((e) => { const note = e.dealStage ?? e.channel ?? e.blockReason; return <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2" data-testid={`event-row-${e.id}`}><p><span className="font-medium">{plainLabel(e.eventName)}</span>{note && `, ${plainLabel(note).toLowerCase()}`}<span className="text-muted-foreground"> {ago(e.occurredAt)}</span></p><span className="flex gap-4">{e.contactId && <Link href={`/dashboard/contacts/${e.contactId}`} className={LINK}>Open contact</Link>}{e.dealId && <Link href={`/dashboard/pipeline?id=${e.dealId}`} className={LINK}>Open deal</Link>}</span></li>; })}</Rows>}</Loaded></section>
  </div>;
}

// ── Contacts by stage ───────────────────────────────────────────────────────────────
export function LifecycleCommandCenter() {
  const query = useCrmQuery<LifecycleStageCountsResponse>({ queryKey: ["/api/operator/lifecycle-stage-counts"], refetchInterval: 60000 });
  return <div className="space-y-4" data-testid="lifecycle-command-center"><Heading title="Contacts by stage">Contacts who have not changed for a while may need a call.</Heading>
    <Loaded query={query} what="contacts by stage" testId="lifecycle-error">{(d) => !d.stages?.length ? <Empty testId="lifecycle-empty">No contacts yet.</Empty> : <>
      <p className="text-sm">{plural(d.totalActivePipeline, "contact")} in all.</p>
      <StaffTable aria-label="Contacts by stage"><TableHeader><TableRow><TableHead>Stage</TableHead><TableHead>Contacts</TableHead><TableHead>Share</TableHead><TableHead>No recent change</TableHead></TableRow></TableHeader><TableBody>{d.stages.map((s) => <TableRow key={s.stage} data-testid={`lifecycle-card-${s.stage}`}><TableCell>{s.count > 0 ? <Link href={s.filterUrl} className={LINK} data-testid={`lifecycle-link-${s.stage}`}>{s.label}</Link> : s.label}</TableCell><TableCell data-testid={`lifecycle-count-${s.stage}`}>{s.count.toLocaleString()}</TableCell><TableCell>{d.totalActivePipeline ? `${s.percentOfPipeline}%` : "—"}</TableCell><TableCell>{!s.stuckCount ? "None" : `${s.stuckCount}${s.stuckThresholdDays ? ` for ${plural(s.stuckThresholdDays, "day")} or more` : ""}`}</TableCell></TableRow>)}</TableBody></StaffTable></>}</Loaded></div>;
}

// ── Deals by stage ──────────────────────────────────────────────────────────────────
interface IndustryRow { vertical: string | null; label: string; totalDeals: number; enrolled: number; noActiveEnrollment: number; noSequenceMapped: number; noEmail: number; dncBlocked: number; optedOutBlocked: number; suppressed: number; mappedSequenceId: number | null; mappedSequenceName: string | null; sequenceMappingSource?: "explicit" | "default" | "none" }
interface StageHealthData { totalNewLeadDeals: number; newLeadNoMovement7d: number; newLeadNoActiveEnrollment: number; newLeadAutoEnrollmentSuppressed: number; autoEnrollNewLeadDeals: boolean; lastStageProgressionSweepAt: string | null; lastSequenceWorkerTickAt: string | null; staleDeals: Array<{ dealId: number; contactId: number | null; vertical: string | null; updatedAt: string | null }>; breakdownByVertical?: IndustryRow[]; verticalSequenceMap?: Record<string, number | null>; defaultSequenceId?: number | null }
const NOT_ADDED: Record<string, string> = { all: "Any reason", DNC: "On the do not contact list", suppressed: "Left out of automatic adding", opted_out: "Opted out of email", no_email: "No email", no_sequence_mapped: "No sequence chosen for the industry", sequence_inactive: "The sequence is paused", already_enrolled: "Already in a sequence", contactability_blocked: "Contact rules do not allow it", unknown: "Reason not known" };
const NEW_LEADS = "/dashboard/system-health?tab=monitor&view=new-lead-enroll";
const industry = (row: { label: string; vertical: string | null }) => (row.vertical ? plainLabel(row.vertical) : "Industry not recorded");
export function StageHealthPanel() {
  const query = useCrmQuery<StageHealthData>({ queryKey: ["/api/admin/pipeline/stage-health"], refetchInterval: 60000 });
  const [open, setOpen] = useState<IndustryRow | null>(null);
  return <div className="space-y-6" data-testid="panel-stage-health"><Heading title="New leads" action={<Link href={NEW_LEADS} className={`${LINK} text-sm`} data-testid="button-go-to-enroll-panel">Choose their sequences</Link>}>Deals still in New Lead, and why some are not in a message sequence.</Heading>
    <Loaded query={query} what="new leads">{(d) => <>
      <Figures items={[{ label: "Deals in New Lead", value: countText(d.totalNewLeadDeals), testId: "kpi-total-new-lead" }, { label: "No change for 7 days", value: countText(d.newLeadNoMovement7d), testId: "kpi-stale-7d" }, { label: "Not in a sequence", value: countText(d.newLeadNoActiveEnrollment), testId: "kpi-no-enrollment" }, { label: "Left out of automatic adding", value: countText(d.newLeadAutoEnrollmentSuppressed), testId: "kpi-suppressed" }]} />
      {d.autoEnrollNewLeadDeals && <p className="text-sm">New leads are added to sequences automatically every hour. <Link href={NEW_LEADS} className={LINK}>Change this</Link></p>}
      {d.staleDeals.length > 0 && <section className="space-y-2"><h3 className="font-semibold">No change for 7 days{d.staleDeals.length === 25 && " (first 25)"}</h3><Rows>{d.staleDeals.map((s) => <li key={s.dealId} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2" data-testid={`stale-deal-${s.dealId}`}><p>{s.vertical ? plainLabel(s.vertical) : "Industry not recorded"}, last change {s.updatedAt ? formatBusinessDate(s.updatedAt) : "not recorded"}</p><Link href={`/dashboard/pipeline?id=${s.dealId}`} className={LINK} aria-label={`Open deal ${s.dealId}`}>Open deal</Link></li>)}</Rows></section>}
      {!!d.breakdownByVertical?.length && <section className="space-y-2" data-testid="card-vertical-breakdown"><h3 className="font-semibold">By industry</h3><StaffTable aria-label="New leads by industry" singleAction><TableHeader><TableRow><TableHead>Industry</TableHead><TableHead>Deals</TableHead><TableHead>In a sequence</TableHead><TableHead>Not in one</TableHead><TableHead>Sequence</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{d.breakdownByVertical.map((r, i) => <TableRow key={r.vertical ?? "none"} data-testid={`vertical-row-${i}`}><TableCell>{industry(r)}</TableCell><TableCell>{r.totalDeals}</TableCell><TableCell>{r.enrolled}</TableCell><TableCell>{r.noActiveEnrollment}</TableCell><TableCell>{r.mappedSequenceName ? sequenceTitle(r.mappedSequenceName) : "None chosen"}</TableCell><TableCell>{r.noActiveEnrollment > 0 && <Button variant="outline" className="min-h-11" onClick={() => setOpen(r)} aria-label={`See why, ${industry(r)}`}>See why</Button>}</TableCell></TableRow>)}</TableBody></StaffTable></section>}
      <p className="text-sm text-muted-foreground">Stage checks last ran: {ago(d.lastStageProgressionSweepAt)}. Sequences last ran: {ago(d.lastSequenceWorkerTickAt)}.</p>
      {open && <Dialog open onOpenChange={(next) => { if (!next) setOpen(null); }}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader className="text-left"><DialogTitle>{industry(open)}: deals not in a sequence</DialogTitle></DialogHeader><WhyList vertical={open.vertical ?? "__unknown__"} /></DialogContent></Dialog>}
    </>}</Loaded></div>;
}
interface WhyRow { dealId: number; contactName?: string | null; companyName?: string | null; blockReason: string; blockReasonLabel: string; daysInStage?: number | null }
function WhyList({ vertical }: { vertical: string }) {
  const [reason, setReason] = useState("all");
  const [limit, setLimit] = useState(50);
  const query = useCrmQuery<{ verticalDetail: { total: number; rows: WhyRow[] } }>({ queryKey: ["/api/admin/pipeline/stage-health/vertical-detail", vertical, reason, limit], queryFn: read(`/api/admin/pipeline/stage-health/vertical-detail?vertical=${encodeURIComponent(vertical)}&limit=${limit}&offset=0${reason !== "all" ? `&blockReason=${encodeURIComponent(reason)}` : ""}`) });
  return <div className="space-y-3" data-testid="vertical-detail-panel"><Pick label="Reason" value={reason} onChange={(v) => { setReason(v); setLimit(50); }} options={Object.entries(NOT_ADDED)} testId="select-block-reason-filter" className="w-full" />
    <Loaded query={query} what="these deals" testId="vertical-detail-error">{({ verticalDetail: v }) => v.rows.length === 0 ? <Empty testId="vertical-detail-empty">No deals for this reason.</Empty> : <><p className="text-sm">{v.rows.length} of {plural(v.total, "deal")} shown</p><Rows>{v.rows.map((r) => <li key={r.dealId} className="px-4 py-3" data-testid={`detail-row-${r.dealId}`}><Link href={`/dashboard/pipeline?id=${r.dealId}`} className={LINK}>{r.companyName || r.contactName || "Deal with no contact"}</Link><p data-testid={`block-reason-${r.dealId}`}>{NOT_ADDED[r.blockReason] ?? r.blockReasonLabel}</p>{r.daysInStage != null && <p className="text-muted-foreground">{plural(r.daysInStage, "day")} in this stage</p>}</li>)}</Rows>{v.rows.length < v.total && limit < 200 && <Button variant="outline" className="min-h-11" onClick={() => setLimit((l) => Math.min(l + 50, 200))} data-testid="button-load-more-vertical-detail">Show more</Button>}</>}</Loaded></div>;
}

// ── New lead sequences ──────────────────────────────────────────────────────────────
interface SequenceOption { id: number; name: string; status: string }
interface EnrollCounts { total: number; alreadyEnrolled: number; dncBlocked: number; optOutBlocked: number; contactabilityBlocked: number; pewcBlocked: number; missingContactMethod: number; eligibilityBlocked: number; noSequenceBlocked: number; inactiveSequenceBlocked: number; noContactBlocked: number }
interface EnrollPreview extends EnrollCounts { eligible: number; requiresTypedConfirmation: boolean }
interface EnrollStatus extends EnrollCounts { status: "idle" | "running" | "complete" | "cancelled" | "failed"; processed: number; enrolled: number; errors: number; completedAt: string | null; error?: string | null; jobRunning?: boolean }
const LEFT_OUT: ReadonlyArray<readonly [keyof EnrollCounts, string]> = [["alreadyEnrolled", "Already in a sequence"], ["dncBlocked", "On the do not contact list"], ["optOutBlocked", "Opted out"], ["contactabilityBlocked", "Contact rules do not allow it"], ["pewcBlocked", "No written consent for calls or texts"], ["missingContactMethod", "No email"], ["eligibilityBlocked", "Does not meet the outreach rules"], ["noSequenceBlocked", "No sequence chosen"], ["inactiveSequenceBlocked", "The sequence is paused"], ["noContactBlocked", "Deal has no contact"]];
export function NewLeadEnrollPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const health = useCrmQuery<StageHealthData>({ queryKey: ["/api/admin/pipeline/stage-health"], refetchInterval: 60000 });
  const sequences = useCrmQuery<SequenceOption[]>({ queryKey: ["/api/sequences"] });
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => apiRequest("POST", "/api/admin/pipeline/auto-enroll-toggle", { enabled }),
    onSuccess: (_r, enabled) => { setAsking(false); toast({ title: enabled ? "Automatic adding is on" : "Automatic adding is off" }); void qc.invalidateQueries({ queryKey: ["/api/admin/pipeline/stage-health"] }); },
    onError: (error: Error) => setProblem(requestProblem(error, "Nothing was changed. Try again.")),
  });
  return <div className="space-y-6" data-testid="panel-new-lead-enroll"><Heading title="New lead sequences">Choose the message sequence for each industry, and whether new leads join it by themselves.</Heading>
    <Loaded query={health} what="these settings">{(d) => { const on = d.autoEnrollNewLeadDeals; return <>
      <StatusSummary label="Automatic adding" items={[{ id: "auto", label: "Add new leads automatically", tone: on ? "ok" : "off", status: on ? "on, every hour" : "off", text: on ? "Contact rules and the outreach pause still apply." : "The CRM only notes who could be added.", action: <Button variant="outline" className="min-h-11" onClick={() => { setProblem(""); setAsking(true); }} data-testid="toggle-auto-enroll">{on ? "Turn off" : "Turn on"}</Button> }]} />
      <ConfirmDialog open={asking} title={on ? "Stop adding new leads automatically?" : "Add new leads automatically?"} description={on ? "New leads stay out of sequences until someone adds them. Contacts already in one stay in it." : "Every hour, new leads that meet the contact rules join the sequence for their industry. They get its emails once outreach is allowed."} confirmLabel={on ? "Turn off" : "Turn on"} busy={toggle.isPending} problem={problem} onClose={() => setAsking(false)} onConfirm={() => toggle.mutate(!on)} testId="dialog-auto-enroll" />
      <Loaded query={sequences} what="the sequences">{(list) => <SequenceChoices key={JSON.stringify([d.verticalSequenceMap, d.defaultSequenceId])} data={d} sequences={list} />}</Loaded>
      <AddNow waiting={d.newLeadNoActiveEnrollment} />
    </>; }}</Loaded></div>;
}
function SequenceChoices({ data, sequences }: { data: StageHealthData; sequences: SequenceOption[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const saved = { fallback: data.defaultSequenceId ? String(data.defaultSequenceId) : "none", map: Object.fromEntries(Object.entries(data.verticalSequenceMap ?? {}).filter(([, v]) => v !== null).map(([k, v]) => [k, String(v)])) };
  const [fallback, setFallback] = useState(saved.fallback);
  const [map, setMap] = useState<Record<string, string>>(saved.map);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/pipeline/vertical-sequence-map", { verticalMap: Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Number(v)])), defaultSequenceId: fallback === "none" ? null : Number(fallback) }),
    onSuccess: () => { toast({ title: "Sequences saved" }); void qc.invalidateQueries({ queryKey: ["/api/admin/pipeline/stage-health"] }); },
  });
  const active = sequences.filter((s) => s.status === "active");
  const options = (current: string | undefined, none: string): Choice[] => { const known = active.some((s) => String(s.id) === current), other = sequences.find((s) => String(s.id) === current); return [["none", none], ...(current && current !== "none" && !known ? [[current, `${other ? sequenceTitle(other.name) : "A sequence that no longer exists"} (paused)`] as const] : []), ...active.map((s) => [String(s.id), sequenceTitle(s.name)] as const)]; };
  const industries = [...new Set([...(data.breakdownByVertical ?? []).flatMap((r) => (r.vertical ? [r.vertical] : [])), ...Object.keys(map), ...Object.keys(saved.map)])].sort();
  const dirty = JSON.stringify([fallback, Object.entries(map).sort()]) !== JSON.stringify([saved.fallback, Object.entries(saved.map).sort()]);
  return <section className="space-y-3"><h3 className="font-semibold">Which sequence each industry gets</h3>
    {active.length === 0 && <p className="text-sm">No sequence is turned on, so there is nothing to choose yet.</p>}
    <Rows><li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"><div className="min-w-0 flex-1 basis-48"><p className="font-medium">Every other industry</p><p className="text-muted-foreground">Used when no sequence is chosen below.</p></div><Pick label="Sequence for every other industry" value={fallback} onChange={setFallback} options={options(fallback, "None")} testId="select-default-sequence" className="w-full sm:w-72" /></li>
      {industries.map((key) => { const row = data.breakdownByVertical?.find((r) => r.vertical === key); return <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid={`mapping-row-${key}`}><div className="min-w-0 flex-1 basis-48"><p className="font-medium">{plainLabel(key)}</p>{!!row?.noActiveEnrollment && <p className="text-muted-foreground">{plural(row.noActiveEnrollment, "deal")} not in a sequence</p>}</div><Pick label={`Sequence for ${plainLabel(key)}`} value={map[key] ?? "none"} onChange={(v) => setMap((m) => { const next = { ...m }; if (v === "none") delete next[key]; else next[key] = v; return next; })} options={options(map[key], "Same as every other industry")} testId={`select-vertical-seq-${key}`} className="w-full sm:w-72" /></li>; })}</Rows>
    {save.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(save.error as Error, "The sequences were not saved. Try again.")}</p>}
    <Button className="min-h-11" disabled={!dirty || save.isPending} onClick={() => save.mutate()} data-testid="button-save-settings">{save.isPending ? "Saving…" : "Save sequences"}</Button></section>;
}
function LeftOut({ counts }: { counts: EnrollCounts }) {
  const rows = LEFT_OUT.filter(([k]) => counts[k] > 0);
  return rows.length === 0 ? null : <dl className="divide-y rounded-lg border bg-card text-sm">{rows.map(([k, label]) => <div key={k} className="flex justify-between gap-4 px-4 py-2"><dt>{label}</dt><dd className="font-medium tabular-nums">{counts[k].toLocaleString()}</dd></div>)}</dl>;
}
function AddNow({ waiting }: { waiting: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const key = ["/api/admin/pipeline/new-leads/enroll-status"];
  const status = useCrmQuery<EnrollStatus>({ queryKey: key, refetchInterval: (q: { state: { data?: EnrollStatus } }) => (q.state.data?.jobRunning ? 2000 : false) });
  const check = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/admin/pipeline/new-leads/enroll-preview")).json() as Promise<EnrollPreview> });
  const start = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/pipeline/new-leads/enroll", { confirmed: true, confirmationText: typed || undefined }),
    onSuccess: () => { setAsking(false); check.reset(); toast({ title: "Adding new leads" }); void qc.invalidateQueries({ queryKey: key }); },
  });
  const stop = useMutation({ mutationFn: () => apiRequest("POST", "/api/admin/pipeline/new-leads/enroll-cancel"), onSuccess: () => { toast({ title: "Stopping" }); void qc.invalidateQueries({ queryKey: key }); }, onError: (e: Error) => toast({ title: requestProblem(e, "It could not be stopped. Try again."), variant: "destructive" }) });
  const s = status.data, running = !!s?.jobRunning || s?.status === "running", p = check.data;
  return <section className="space-y-3"><h3 className="font-semibold">Add the leads you have now</h3><p className="text-sm">{waiting ? `${plural(waiting, "new lead")} ${waiting === 1 ? "is" : "are"} not in a sequence. Check first who can be added.` : "Every new lead is already in a sequence."}</p>
    <Button variant="outline" className="min-h-11" onClick={() => check.mutate()} disabled={check.isPending || running} data-testid="button-new-lead-enroll-preview">{check.isPending ? "Checking…" : "Check who can be added"}</Button>
    {check.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(check.error as Error, "The check did not finish. Try again.")}</p>}
    {p && <div className="space-y-3" data-testid="card-new-lead-enroll-preview"><p className="text-sm font-medium" role="status">{p.eligible.toLocaleString()} of {plural(p.total, "deal")} can be added.</p><LeftOut counts={p} />{p.eligible > 0 && <Button className="min-h-11" onClick={() => { start.reset(); setTyped(""); setAsking(true); }} disabled={running} data-testid="button-new-lead-enroll-start">Add {plural(p.eligible, "lead")}</Button>}</div>}
    {s && s.status !== "idle" && <div className="space-y-2 rounded-lg border bg-card p-4 text-sm" data-testid="card-new-lead-enroll-progress" role="status"><p className="font-medium">{running ? `Adding: ${s.processed} of ${s.total} checked` : s.status === "failed" ? "The last run stopped with a problem" : s.status === "cancelled" ? "The last run was stopped" : "The last run finished"}</p><p>{s.enrolled} added, {s.errors} failed.{s.completedAt && ` ${formatBusinessDateTime(s.completedAt)}.`}</p>{running && <Button variant="outline" className="min-h-11" onClick={() => stop.mutate()} disabled={stop.isPending} data-testid="button-new-lead-enroll-cancel">Stop</Button>}</div>}
    {p && <ConfirmDialog open={asking} title={`Add ${plural(p.eligible, "lead")} to sequences?`} description="They get the emails in their sequence once outreach is allowed. Contact rules still apply." confirmLabel={`Add ${plural(p.eligible, "lead")}`} busy={start.isPending} disabled={p.requiresTypedConfirmation && typed !== "ENROLL"} problem={start.isError ? requestProblem(start.error as Error, "No leads were added. Adding many at once cannot be started from the CRM yet. Turn on automatic adding, or add leads one at a time.") : ""} onClose={() => setAsking(false)} onConfirm={() => start.mutate()} testId="dialog-enroll">{p.requiresTypedConfirmation && <div className="space-y-1"><Label htmlFor="enroll-word">Type ENROLL to confirm</Label><Input id="enroll-word" value={typed} onChange={(e) => setTyped(e.target.value)} className="min-h-11" autoComplete="off" data-testid="input-new-lead-enroll-confirm" /></div>}</ConfirmDialog>}
  </section>;
}

// ── Outreach today ──────────────────────────────────────────────────────────────────
export function SdrCommandCenter() {
  const query = useCrmQuery<OperatorSdrStatsResponse>({ queryKey: ["/api/operator/sdr-stats"], refetchInterval: 30000 });
  return <div className="space-y-6" data-testid="sdr-command-center"><Heading title="Outreach today" />
    <Loaded query={query} what="today's outreach" testId="sdr-error">{(d) => { const sent = d.sentTodayByChannel ?? [], kinds = d.activeSequencesByFamily ?? [], senders = d.senderUtilization ?? [], missing = (d.warnings ?? []); return <>
      <Figures items={[{ label: "Leads in a sequence", value: countText(d.enrolledLeads) }, { label: "Sent today", value: countText(sent.reduce((n, c) => n + c.count, 0)), note: sent.length ? sent.map((c) => `${c.count} ${plainLabel(c.channel).toLowerCase()}`).join(", ") : undefined }, { label: "Calls to make today", value: countText(d.manualCallsDueToday) }, { label: "Messages held back, 24 hours", value: countText(d.blockedStepsLast24h), note: "By contact rules" }, { label: "Bounced, 30 days", value: percent(d.bounceRate) }, { label: "Opted out, 30 days", value: percent(d.optOutRate) }]} />
      {missing.length > 0 && <p className="text-sm" data-testid="sdr-warnings">Some numbers could not be read: {missing.join(" ")}</p>}
      <section className="space-y-2"><h3 className="font-semibold">Sequences that are on</h3>{kinds.length === 0 ? <Empty>No sequences are on.</Empty> : <Rows>{kinds.map((f) => <li key={f.family} className="flex justify-between gap-4 px-4 py-2" data-testid={`sdr-family-${f.family}`}><span>{SEQUENCE_KINDS[f.family] ?? plainLabel(f.family)}</span><span className="font-medium tabular-nums">{f.count}</span></li>)}</Rows>}</section>
      <section className="space-y-2"><h3 className="font-semibold">Sender addresses</h3>{senders.length === 0 ? <Empty>No sender addresses yet. <Link href="/dashboard/admin-hub?tab=integrations" className={LINK}>Add one in Integrations</Link></Empty> : <Rows>{senders.map((s, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 px-4 py-2" data-testid={`sdr-sender-${i}`}><span className="break-words">{s.senderName}: {s.status === "active" ? "on" : plainLabel(s.status).toLowerCase()}</span><span className="text-muted-foreground">{s.sentToday} of {s.dailyLimit} sent today</span></li>)}</Rows>}</section>
    </>; }}</Loaded>
    <section className="space-y-2" data-testid="card-processor-intelligence-operator"><h3 className="font-semibold">Card processors leads use now</h3><ProcessorIntelligence /></section>
  </div>;
}

// ── State and license lists ─────────────────────────────────────────────────────────
interface ImportHistoryRow { import_id: string; source: string; state: string; total: string; matched: string; unmatched: string; skipped: string; created_at: string }
interface ImportSummary { importId: string; total: number; matched: number; updated: number; unmatched: number; skipped: number }
type ColumnMapping = Record<string, string>;
const STATES: readonly Choice[] = [["FL", "Florida"], ["TX", "Texas"], ["CA", "California"], ["NY", "New York"], ["GA", "Georgia"], ["NC", "North Carolina"], ["AZ", "Arizona"], ["IL", "Illinois"], ["OTHER", "Another state"]];
const BOARDS: readonly Choice[] = [["dental", "Dental"], ["medical", "Medical"], ["cosmetology", "Cosmetology"], ["veterinary", "Veterinary"]];
const COLUMNS: Record<string, string> = { businessName: "Business name", legalName: "Legal name", ownerFirstName: "Owner first name", ownerLastName: "Owner last name", ownerName: "Owner full name", formationDate: "Formation or license date", address: "Street address", city: "City", state: "State", zip: "ZIP code", phone: "Phone", licenseNumber: "License number" };
export function RegistryImportPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("registry");
  const [state, setState] = useState("FL");
  const [board, setBoard] = useState("dental");
  const [columns, setColumns] = useState<ColumnMapping>({});
  const [asking, setAsking] = useState(false);
  const defaults = useCrmQuery<{ registryMappings: Record<string, ColumnMapping>; licenseMappings: Record<string, ColumnMapping> }>({ queryKey: ["/api/admin/registry-import/mappings"], staleTime: 5 * 60 * 1000 });
  const history = useCrmQuery<ImportHistoryRow[]>({ queryKey: ["/api/admin/registry-import/history"] });
  useEffect(() => { if (defaults.data) setColumns({ ...((source === "registry" ? defaults.data.registryMappings[state] : defaults.data.licenseMappings[board]) ?? {}) }); }, [source, state, board, defaults.data]);
  const run = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.append("file", file!); body.append("sourceType", source); body.append("state", state);
      if (source === "license") body.append("subType", board);
      body.append("columnMapping", JSON.stringify(columns));
      // No Content-Type: the browser adds the multipart boundary itself.
      const token = getCsrfToken();
      const res = await fetch("/api/admin/registry-import", { method: "POST", credentials: "include", headers: token ? { "X-CSRF-Token": token } : {}, body });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return ((await res.json()) as { summary: ImportSummary }).summary;
    },
    onSuccess: () => { setAsking(false); setFile(null); if (picker.current) picker.current.value = ""; toast({ title: "List imported" }); void qc.invalidateQueries({ queryKey: ["/api/admin/registry-import/history"] }); },
  });
  const done = run.data;
  return <div className="space-y-6"><Heading title="Import a state or license list">Adds legal names, owners, dates and license numbers to businesses you already have. It does not add new businesses.</Heading>
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><div className="space-y-1"><Label>Kind of list</Label><Pick label="Kind of list" value={source} onChange={setSource} options={[["registry", "State business list"], ["license", "Professional license list"]]} testId="select-source-type" className="w-full" /></div><div className="space-y-1"><Label>State</Label><Pick label="State" value={state} onChange={setState} options={STATES} testId="select-state" className="w-full" /></div>{source === "license" && <div className="space-y-1"><Label>Profession</Label><Pick label="Profession" value={board} onChange={setBoard} options={BOARDS} testId="select-sub-type" className="w-full" /></div>}</div>
      <div className="space-y-1"><Label htmlFor="registry-file">File (.csv)</Label><Input ref={picker} id="registry-file" type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="min-h-11 max-w-md" data-testid="input-registry-csv" /></div>
      <TechnicalSection title="Column names in the file" hint="Change these only if the file uses other names."><div className="grid gap-3 sm:grid-cols-2" data-testid="column-mapping-editor">{Object.entries(COLUMNS).map(([key, label]) => <div key={key} className="space-y-1"><Label htmlFor={`column-${key}`}>{label}</Label><Input id={`column-${key}`} value={columns[key] ?? ""} onChange={(e) => setColumns((c) => ({ ...c, [key]: e.target.value }))} placeholder="Not used" className="min-h-11" data-testid={`mapping-input-${key}`} /></div>)}</div></TechnicalSection>
      <Button className="min-h-11" disabled={!file || run.isPending} onClick={() => { run.reset(); setAsking(true); }} data-testid="button-run-registry-import">Import list</Button>
      <ConfirmDialog open={asking} title="Import this list?" description={`Businesses that match "${file?.name ?? ""}" get the details in it. This cannot be undone in one step.`} confirmLabel="Import list" busy={run.isPending} problem={run.isError ? requestProblem(run.error as Error, "The list was not imported. Check that it is a .csv file and try again.") : ""} onClose={() => setAsking(false)} onConfirm={() => run.mutate()} testId="dialog-registry-import" />
    </div>
    {done && <section className="space-y-2" role="status"><h3 className="font-semibold">Result</h3><Figures items={[{ label: "Rows in the file", value: countText(done.total) }, { label: "Matched a business", value: countText(done.matched) }, { label: "Businesses updated", value: countText(done.updated) }, { label: "No match", value: countText(done.unmatched) }, { label: "Skipped", value: countText(done.skipped) }]} /></section>}
    <section className="space-y-2"><h3 className="font-semibold">Past imports</h3><Loaded query={history} what="past imports">{(rows) => rows.length === 0 ? <Empty>No lists have been imported.</Empty> : <StaffTable aria-label="Past imports"><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>List</TableHead><TableHead>Rows</TableHead><TableHead>Matched</TableHead><TableHead>No match</TableHead><TableHead>Skipped</TableHead></TableRow></TableHeader><TableBody>{rows.map((r) => <TableRow key={`${r.import_id}-${r.state}`} data-testid={`row-import-${r.import_id}`}><TableCell>{formatBusinessDate(r.created_at)}</TableCell><TableCell>{r.source === "registry" ? "State business list" : "License list"}, {STATES.find(([v]) => v === r.state)?.[1] ?? r.state}</TableCell><TableCell>{r.total}</TableCell><TableCell>{r.matched} ({formatRate(num(r.matched), num(r.total))})</TableCell><TableCell>{r.unmatched}</TableCell><TableCell>{r.skipped}</TableCell></TableRow>)}</TableBody></StaffTable>}</Loaded></section>
  </div>;
}

// ── Lead scores ─────────────────────────────────────────────────────────────────────
interface ScoringProgress { status: "idle" | "running" | "complete" | "cancelled" | "failed" | "interrupted"; total: number; processed: number; hot: number; warm: number; cold: number; unqualified: number; errors: number; completedAt: string | null; error?: string | null; jobRunning?: boolean }
export function ScoreAllPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState<"new" | "all" | null>(null);
  const [typed, setTyped] = useState("");
  const key = ["/api/admin/contacts/score-all/status"];
  const query = useCrmQuery<ScoringProgress>({ queryKey: key, refetchInterval: (q: { state: { data?: ScoringProgress } }) => (q.state.data?.jobRunning ? 3000 : false) });
  const check = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/admin/contacts/score-all/preview")).json() as Promise<{ totalEligible: number }> });
  const start = useMutation({ mutationFn: async (rescore: boolean) => {
      // Scoring everyone needs the one-time token that the count gives back.
      const token = rescore ? ((await (await apiRequest("POST", "/api/admin/contacts/score-all/preview", { mode: "rescore" })).json()) as { preflightToken?: string }).preflightToken : undefined;
      return apiRequest("POST", "/api/admin/contacts/score-all", { confirmed: true, ...(rescore && { mode: "rescore", confirmationText: typed, preflightToken: token }) });
    }, onSuccess: () => { setAsking(null); toast({ title: "Scoring started" }); void qc.invalidateQueries({ queryKey: key }); } });
  const stop = useMutation({ mutationFn: () => apiRequest("POST", "/api/admin/contacts/score-all/cancel"), onSuccess: () => { toast({ title: "Stopping" }); void qc.invalidateQueries({ queryKey: key }); }, onError: (e: Error) => toast({ title: requestProblem(e, "It could not be stopped. Try again."), variant: "destructive" }) });
  const ask = (kind: "new" | "all") => { start.reset(); setTyped(""); setAsking(kind); };
  return <div className="space-y-4" data-testid="panel-score-all"><Heading title="Lead scores">Works out which contacts to contact first, next or later from the details you already have. It costs nothing and sends nothing.</Heading>
    <Loaded query={query} what="lead scoring">{(s) => { const running = !!s.jobRunning || s.status === "running"; return <>
      <div className="flex flex-wrap gap-3">{running ? <Button variant="outline" className="min-h-11" onClick={() => stop.mutate()} disabled={stop.isPending} data-testid="button-score-all-cancel">Stop scoring</Button> : <><Button className="min-h-11" onClick={() => ask("new")} data-testid="button-score-all-start">Score new contacts</Button><Button variant="outline" className="min-h-11" onClick={() => check.mutate()} disabled={check.isPending} data-testid="button-score-all-preview">{check.isPending ? "Counting…" : "Count contacts without a score"}</Button><Button variant="ghost" className="min-h-11" onClick={() => ask("all")} data-testid="toggle-rescore">Score everyone again</Button></>}</div>
      {check.data && <p className="text-sm" role="status" data-testid="card-score-all-preview">{plural(check.data.totalEligible, "contact")} {check.data.totalEligible === 1 ? "has" : "have"} no score.</p>}
      {check.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(check.error as Error, "The contacts could not be counted. Try again.")}</p>}
      {s.status === "idle" ? <Empty>Scoring has not been run here yet.</Empty> : <section className="space-y-2" data-testid="card-score-all-progress"><h3 className="font-semibold" role="status">{running ? `Scoring: ${s.processed.toLocaleString()} of ${s.total.toLocaleString()}` : s.status === "failed" || s.status === "interrupted" ? "The last run stopped before it finished" : s.status === "cancelled" ? "The last run was stopped" : `Last run finished${s.completedAt ? ` ${formatBusinessDateTime(s.completedAt)}` : ""}`}</h3>
        <Figures items={[{ label: "Contacts scored", value: countText(s.processed) }, { label: leadNextStep("hot"), value: countText(s.hot) }, { label: leadNextStep("warm"), value: countText(s.warm) }, { label: leadNextStep("cold"), value: countText(s.cold) }, { label: "Not a fit", value: countText(s.unqualified) }, ...(s.errors ? [{ label: "Could not be scored", value: countText(s.errors), testId: "text-score-all-errors" }] : [])]} />{s.error && <TechnicalSection><p className="break-words text-sm" data-testid="text-score-all-job-error">{s.error}</p></TechnicalSection>}</section>}
    </>; }}</Loaded>
    <ConfirmDialog open={asking !== null} title={asking === "all" ? "Score everyone again?" : "Score new contacts?"} description={asking === "all" ? "Every contact gets a new score, and the old scores are replaced." : "Contacts without a score get one. Scores you already have stay the same."} confirmLabel={asking === "all" ? "Score everyone" : "Score new contacts"} busy={start.isPending} disabled={asking === "all" && typed !== "RE-SCORE ALL CONTACTS"} problem={start.isError ? requestProblem(start.error as Error, "Scoring did not start. Scoring many contacts at once cannot be started from the CRM yet.") : ""} onClose={() => setAsking(null)} onConfirm={() => start.mutate(asking === "all")} testId="dialog-score-all">{asking === "all" && <div className="space-y-1"><Label htmlFor="score-word">Type RE-SCORE ALL CONTACTS to confirm</Label><Input id="score-word" value={typed} onChange={(e) => setTyped(e.target.value)} className="min-h-11" autoComplete="off" data-testid="input-rescore-confirm" /></div>}</ConfirmDialog>
  </div>;
}
