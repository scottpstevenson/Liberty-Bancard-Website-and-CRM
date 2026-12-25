import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { StaffTable } from "@/components/crm/StaffTable";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { ScoreAllPanel } from "@/components/operator/InsightPanels";
import { Empty, Heading, Loaded, Rows, read } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const post = async (url: string, body?: unknown) => (await apiRequest("POST", url, body)).json();
const count = (n: number) => n.toLocaleString("en-US");

function Choose({ id, label, value, onChange, options, testId }: { id: string; label: string; value: string; onChange: (value: string) => void; options: ReadonlyArray<readonly [string, string]>; testId?: string }) {
  return <Field id={id} label={label}><Select value={value} onValueChange={onChange}><SelectTrigger id={id} className="min-h-11 text-base" data-testid={testId}><SelectValue /></SelectTrigger><SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></Field>;
}

// ── Calls and texts ─────────────────────────────────────────────────────────────────
interface Channel { key: string; name: string; status: "safe" | "warning" | "blocked" | "off"; flagKey: string | null; flagEnabled: boolean; regulation: string; summary: string; requirements: string[]; blockers: string[] }
interface Safety {
  sourceConsentMatrix: Array<{ sourceCategory: string; cold_no_consent: number; warm_no_pewc: number; pewc_full_automation: number; opted_out: number; do_not_contact: number; total: number }>;
  channelEligibility: Array<{ channel: string; eligibleCount: number; blockedCount: number; topBlockReason: string | null; status: string }>;
  blockedAttempts24h: { total: number; lastBlockedAt: string | null };
  floridaBreakdown: { total: number; byConsentTier: Array<{ consentTier: string; count: number }> };
  featureFlags: Array<{ key: string; enabled: boolean | null }>; warnings: string[];
}
const WAYS: Record<string, string> = { email: "Email", manual_call: "Calls by a rep", sms: "Automatic texts", voice_ai: "Automatic calls", ringless_vm: "Voicemail without ringing" };
const TIERS: Record<string, string> = { cold_no_consent: "Has not agreed", warm_no_pewc: "Asked us to get in touch", pewc_full_automation: "Agreed in writing", opted_out: "Opted out", do_not_contact: "Do not contact" };
const HELD: Record<string, string> = { blocked_due_to_no_pewc: "Has not agreed in writing", blocked_due_to_dnc: "On the do not contact list", blocked_due_to_quiet_hours: "Outside calling hours", blocked_due_to_feature_flag: "That way of contact is off", unsafe_attempts_blocked: "Did not pass the contact rules" };
const TONE: Record<Channel["status"], StatusItem["tone"]> = { safe: "ok", warning: "attention", blocked: "attention", off: "off" };
const CHANNEL_STATUS: Record<Channel["status"], string> = { safe: "allowed", warning: "on, needs care", blocked: "not allowed yet", off: "off" };

export function ChannelsPanel({ canEdit }: { canEdit: boolean }) {
  const channels = useCrmQuery<{ channels: Channel[] }>({ queryKey: ["/api/sdr/compliance-channel-status"] });
  const safety = useCrmQuery<Safety>({ queryKey: ["/api/admin/channel-safety-summary"], refetchInterval: 60_000 });
  const held = useCrmQuery<{ rows: Array<{ channel: string | null; blockReason: string | null; cnt: number }> }>({ queryKey: ["/api/analytics/channel-block-summary", 1], queryFn: read("/api/analytics/channel-block-summary?days=1"), refetchInterval: 60_000 });
  return <div className="space-y-6"><Heading title="Calls, texts and email">Which ways of contacting people are on, and what the law asks for each. Each contact is checked again before anything goes out.</Heading>
    <Loaded query={channels} what="the ways of contact" testId="compliance-unavailable">{data => <>
      <StatusSummary label="Ways of contact" headline={`${data.channels.filter(c => c.status === "safe").length} of ${data.channels.length} are on and allowed`} items={data.channels.map(c => ({ id: c.key, testId: `compliance-card-${c.key}`, label: c.name, tone: c.flagKey && !c.flagEnabled ? "off" : TONE[c.status] ?? "unknown", status: c.flagKey && !c.flagEnabled ? "off" : CHANNEL_STATUS[c.status] ?? "could not be read", text: c.summary }))} />
      <section className="space-y-2"><h3 className="font-semibold">What each one needs</h3><p className="text-sm text-muted-foreground">A summary, not legal advice.</p><div className="divide-y rounded-lg border bg-card">{data.channels.map(c => <details key={c.key}><summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">{c.name}</summary><div className="space-y-2 px-4 pb-4 text-sm"><p className="text-muted-foreground">{c.regulation}</p><ul className="list-disc space-y-1 pl-5">{c.requirements.map(r => <li key={r}>{r}</li>)}</ul>{c.blockers.length > 0 && <><p className="font-medium">In the way now</p><ul className="list-disc space-y-1 pl-5">{c.blockers.map(b => <li key={b}>{b}</li>)}</ul></>}</div></details>)}</div></section>
    </>}</Loaded>
    <Loaded query={safety} what="who can be contacted" testId="channel-safety-matrix-error">{data => { const florida = data.floridaBreakdown; return <div className="space-y-6" data-testid="channel-safety-matrix">
      <section className="space-y-2"><h3 className="font-semibold">How many contacts can be reached</h3><StaffTable aria-label="How many contacts can be reached"><TableHeader><TableRow><TableHead>Way of contact</TableHead><TableHead className="text-right">Can be reached</TableHead><TableHead className="text-right">Cannot</TableHead></TableRow></TableHeader><TableBody>{data.channelEligibility.map(c => <TableRow key={c.channel} data-testid={`channel-eligibility-${c.channel}`}><TableCell className="font-medium">{WAYS[c.channel] ?? plainLabel(c.channel)}</TableCell><TableCell className="text-right tabular-nums">{count(c.eligibleCount)}</TableCell><TableCell className="text-right tabular-nums">{count(c.blockedCount)}</TableCell></TableRow>)}</TableBody></StaffTable></section>
      <section className="space-y-2"><h3 className="font-semibold">What contacts agreed to, by where they came from</h3><StaffTable aria-label="What contacts agreed to"><TableHeader><TableRow><TableHead>Came from</TableHead>{Object.values(TIERS).map(t => <TableHead key={t} className="text-right">{t}</TableHead>)}<TableHead className="text-right">All</TableHead></TableRow></TableHeader><TableBody>{data.sourceConsentMatrix.map(r => <TableRow key={r.sourceCategory}><TableCell className="font-medium">{r.sourceCategory === "unknown" ? "Not recorded" : plainLabel(r.sourceCategory)}</TableCell>{(["cold_no_consent", "warm_no_pewc", "pewc_full_automation", "opted_out", "do_not_contact", "total"] as const).map(k => <TableCell key={k} className="text-right tabular-nums">{count(Number(r[k]) || 0)}</TableCell>)}</TableRow>)}</TableBody></StaffTable>
        <p className="text-sm text-muted-foreground" data-testid="channel-safety-florida-breakdown">{plural(florida.total, "contact")} in Florida, where automatic texts and calls need written agreement{florida.byConsentTier.length > 0 && `: ${florida.byConsentTier.map(t => `${(TIERS[t.consentTier] ?? plainLabel(t.consentTier)).toLowerCase()} ${count(t.count)}`).join(", ")}`}.</p></section>
    </div>; }}</Loaded>
    <section className="space-y-2" data-testid="block-reason-summary-card"><h3 className="font-semibold">Held back in the last 24 hours</h3><Loaded query={held} what="what was held back">{data => { const rows = data.rows.filter(r => r.blockReason); return rows.length === 0 ? <Empty testId="no-blocks-message">Nothing was held back.</Empty> : <Rows>{rows.map((r, i) => <li key={i} className="flex justify-between gap-4 px-4 py-2" data-testid={`block-row-${i}`}><span>{HELD[r.blockReason!] ?? plainLabel(r.blockReason)}{r.channel && <span className="text-muted-foreground"> ({WAYS[r.channel] ?? plainLabel(r.channel)})</span>}</span><span className="tabular-nums">{count(Number(r.cnt))}</span></li>)}</Rows>; }}</Loaded></section>
    {canEdit && <section className="space-y-3"><div><h3 className="font-semibold">Approve texts, calls or voicemail</h3><p className="text-sm text-muted-foreground">Approving is written down for the record. It never turns anything on: your developer does that afterwards.</p></div><div className="divide-y rounded-lg border bg-card">{(["sms", "voice_ai", "ringless_vm"] as const).map(c => <ChannelApproval key={c} channel={c} />)}</div></section>}
    <Loaded query={safety} what="the server switches">{data => <TechnicalSection hint="for your developer" testId="channel-safety-flags"><Rows>{data.featureFlags.map(f => <li key={f.key} className="flex flex-wrap justify-between gap-x-4 px-4 py-2"><span className="break-all">{f.key}</span><span>{f.enabled === null ? "Not known" : f.enabled ? "On" : "Off"}</span></li>)}</Rows>{data.warnings.map(w => <p key={w} className="break-words text-sm text-muted-foreground">{w}</p>)}</TechnicalSection>}</Loaded>
  </div>;
}

type Gate = "sms" | "voice_ai" | "ringless_vm";
interface GateCheck { passed: boolean; items: Array<{ key: string; label: string; ok: boolean; detail: string }> }
interface GatePreview { scannedCount: number; candidateCount: number; candidates: Array<{ id: number; firstName: string | null; lastName: string | null }> }
const GATE: Record<string, string> = { active_sequence_step: "A sequence that is on uses it", pewc_consent_evidence: "People agreed in writing, and it is on record", quiet_hours_enforcement: "Nothing goes out outside calling hours" };
function ChannelApproval({ channel }: { channel: Gate }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState(false);
  const done = () => void qc.invalidateQueries({ queryKey: ["channel-history", channel] });
  const check = useMutation({ mutationFn: async (): Promise<GateCheck> => (await apiRequest("GET", `/api/activation/channel-checklist/${channel}`)).json(), onSuccess: done });
  const preview = useMutation({ mutationFn: (): Promise<GatePreview> => post(`/api/activation/channel-test-batch/${channel}`, {}), onSuccess: done });
  const approve = useMutation({ mutationFn: (): Promise<{ manualStep: string }> => post(`/api/activation/channel-enable/${channel}`, {}), onSuccess: () => { setAsking(false); done(); toast({ title: "Approval recorded", description: "It is still off until your developer turns it on." }); } });
  const failed = check.error ?? preview.error;
  return <div className="space-y-3 px-4 py-4 text-sm" data-testid={`channel-gate-card-${channel}`}><h4 className="font-medium">{WAYS[channel]}</h4>
    <div className="flex flex-wrap gap-3"><Button variant="outline" className={BUTTON} disabled={check.isPending} onClick={() => check.mutate()} data-testid={`button-run-checklist-${channel}`}>{check.isPending ? "Checking…" : "Check requirements"}</Button><Button variant="outline" className={BUTTON} disabled={preview.isPending} onClick={() => preview.mutate()} data-testid={`button-test-batch-${channel}`}>{preview.isPending ? "Looking…" : "See who could be contacted"}</Button><Button variant="outline" className={BUTTON} aria-expanded={history} onClick={() => setHistory(!history)} data-testid={`button-history-${channel}`}>{history ? "Hide history" : "Show history"}</Button>{check.data?.passed && <Button className={BUTTON} onClick={() => { approve.reset(); setAsking(true); }} data-testid={`button-approve-enable-${channel}`}>Approve</Button>}</div>
    {failed && <p role="alert" className="text-destructive">{requestProblem(failed, "That did not work. Try again.")}</p>}
    {check.data && <div role="status" data-testid={`checklist-result-${channel}`}><p className="font-medium">{check.data.passed ? "Every requirement is met." : "It cannot be approved yet."}</p><ul>{check.data.items.map(i => <li key={i.key}>{GATE[i.key] ?? i.label}: {i.ok ? "yes" : "not yet"}</li>)}</ul></div>}
    {preview.data && <div role="status" data-testid={`test-batch-result-${channel}`}><p className="font-medium">{preview.data.candidateCount ? `${plural(preview.data.candidateCount, "contact")} could be contacted` : "Nobody could be contacted now"}</p><p className="text-muted-foreground">Out of {plural(preview.data.scannedCount, "contact")} looked at. Nothing was sent.</p>{preview.data.candidates.length > 0 && <ul className="list-disc pl-5">{preview.data.candidates.map(c => <li key={c.id}>{[c.firstName, c.lastName].filter(Boolean).join(" ") || "Name not recorded"}</li>)}</ul>}</div>}
    {approve.data && <TechnicalSection hint="for your developer"><p className="break-words">{approve.data.manualStep}</p></TechnicalSection>}
    {history && <ChannelHistory channel={channel} />}
    <ConfirmDialog open={asking} title={`Approve ${WAYS[channel].toLowerCase()}?`} description="Your name and the time are recorded, and the team is told. Nothing is turned on and nothing is sent." confirmLabel="Approve" testId={`dialog-approve-${channel}`} busy={approve.isPending} problem={approve.isError ? requestProblem(approve.error, "The approval was not recorded. Try again.") : ""} onClose={() => setAsking(false)} onConfirm={() => approve.mutate()} />
  </div>;
}

const HISTORY: Record<string, string> = { checklist_viewed: "Requirements checked", enable_approved: "Approved", disabled_recorded: "Turned off", test_batch_preview: "Looked at who could be contacted" };
const PAGE = 25;
function ChannelHistory({ channel }: { channel: Gate }) {
  const { toast } = useToast();
  const [filter, setFilter] = useState({ action: "all", actor: "", startDate: "", endDate: "" });
  const [page, setPage] = useState(0);
  const set = (key: keyof typeof filter) => (value: string) => { setFilter({ ...filter, [key]: value }); setPage(0); };
  const params = () => {
    const query = new URLSearchParams();
    if (filter.action !== "all") query.set("action", filter.action);
    if (filter.actor.trim()) query.set("actor", filter.actor.trim());
    if (filter.startDate) query.set("startDate", new Date(`${filter.startDate}T00:00:00`).toISOString());
    if (filter.endDate) query.set("endDate", new Date(`${filter.endDate}T23:59:59.999`).toISOString());
    return query;
  };
  const query = useCrmQuery<{ entries: Array<{ id: number; action: string; actorEmail: string | null; notes: string | null; createdAt: string }>; total: number }>({ queryKey: ["channel-history", channel, filter, page], queryFn: read(`/api/activation/channel-audit-log/${channel}?${params()}${params().size ? "&" : ""}limit=${PAGE}&offset=${page * PAGE}`) });
  const save = useMutation({
    mutationFn: async (format: "csv" | "pdf") => { const q = params(); q.set("format", format); return { format, blob: await (await apiRequest("GET", `/api/activation/channel-audit-log/${channel}/export?${q}`)).blob() }; },
    onSuccess: ({ format, blob }) => { const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${WAYS[channel].toLowerCase().replace(/ /g, "-")}-history.${format}`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); },
    onError: error => toast({ title: requestProblem(error, "The file was not made. Try again."), variant: "destructive" }),
  });
  return <div className="space-y-3 border-t pt-3" data-testid={`dialog-channel-history-${channel}`}>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Choose id={`history-action-${channel}`} label="What happened" value={filter.action} onChange={set("action")} options={[["all", "Everything"], ...Object.entries(HISTORY)]} testId={`select-filter-action-${channel}`} /><Field id={`history-actor-${channel}`} label="Who (email)" value={filter.actor} onChange={e => set("actor")(e.target.value)} data-testid={`input-filter-actor-${channel}`} /><Field id={`history-from-${channel}`} label="From" type="date" value={filter.startDate} onChange={e => set("startDate")(e.target.value)} /><Field id={`history-to-${channel}`} label="To" type="date" value={filter.endDate} onChange={e => set("endDate")(e.target.value)} /></div>
    <Loaded query={query} what="the history">{data => data.entries.length === 0 ? <Empty>{params().size ? "Nothing matches. Change the choices above." : "Nothing has happened yet."}</Empty> : <><Rows>{data.entries.map(e => <li key={e.id} className="px-4 py-2" data-testid={`history-entry-${e.id}`}><p className="font-medium">{e.notes === "approval_denied_checklist_failed" ? "Approval refused, because a requirement was not met" : HISTORY[e.action] ?? plainLabel(e.action)}</p><p className="break-words text-muted-foreground">{e.actorEmail ?? "Not recorded"}, {formatBusinessDateTime(e.createdAt)}</p></li>)}</Rows>
      <div className="flex flex-wrap items-center gap-3">{data.total > PAGE && <><Button variant="outline" className={BUTTON} disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button><Button variant="outline" className={BUTTON} disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(page + 1)}>Older</Button></>}<Button variant="outline" className={BUTTON} disabled={save.isPending} onClick={() => save.mutate("csv")} data-testid={`button-export-csv-${channel}`}>Download spreadsheet</Button><Button variant="outline" className={BUTTON} disabled={save.isPending} onClick={() => save.mutate("pdf")} data-testid={`button-export-pdf-${channel}`}>Download PDF</Button></div></>}</Loaded>
  </div>;
}

// ── Leads and deals ─────────────────────────────────────────────────────────────────
export function LeadsPanel() {
  return <div className="space-y-10"><AddLeads /><DealsForContacts /><ScoreAllPanel /><StageCatchUp /></div>;
}

interface AddLeadsResult { totalProcessed: number; created: number; deduped: number; skipped: number; errors: number; results: Array<{ id: number | string; name: string; status: string; reason?: string; vertical?: string }> }
const LEAD_RESULT: Record<string, string> = { would_create: "Would be added", created: "Added", deduped: "Already there", skipped: "Left out", error: "Failed" };
function AddLeads() {
  const { toast } = useToast();
  const [form, setForm] = useState({ source: "contacts", limit: "50", vertical: "", geography: "" });
  const [asking, setAsking] = useState(false);
  const limit = Number(form.limit), problem = Number.isInteger(limit) && limit >= 1 && limit <= 500 ? "" : "Enter a whole number from 1 to 500.";
  const run = useMutation({
    mutationFn: (dryRun: boolean): Promise<AddLeadsResult> => post("/api/sdr/bridge", { source: form.source, limit, dryRun, vertical: form.vertical.trim() || undefined, geography: form.geography.trim() || undefined }),
    onSuccess: (data, dryRun) => { setAsking(false); if (!dryRun) toast({ title: `${plural(data.created, "lead")} added` }); },
  });
  const checked = run.isSuccess && run.variables === true;
  const set = (key: keyof typeof form) => (value: string) => { setForm({ ...form, [key]: value }); run.reset(); };
  return <section className="space-y-4" data-testid="panel-add-leads"><Heading title="Add leads to outreach">Puts contacts, or businesses from the Florida registry, on the outreach list. Nothing is sent.</Heading>
    <form className="space-y-4" noValidate onSubmit={e => { e.preventDefault(); if (!problem) run.mutate(true); }}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Choose id="bridge-source" label="Take from" value={form.source} onChange={set("source")} options={[["contacts", "Contacts"], ["sunbiz", "Florida registry"]]} testId="select-bridge-source" />
        <Field id="bridge-limit" label="How many, at most" type="number" inputMode="numeric" min={1} max={500} problem={problem} value={form.limit} onChange={e => set("limit")(e.target.value)} data-testid="input-bridge-limit" />
        <Field id="bridge-vertical" label="Industry (optional)" placeholder="Restaurant" value={form.vertical} onChange={e => set("vertical")(e.target.value)} data-testid="input-bridge-vertical" />
        <Field id="bridge-geo" label="Place (optional)" placeholder="Miami" value={form.geography} onChange={e => set("geography")(e.target.value)} data-testid="input-bridge-geo" /></div>
      <div className="flex flex-wrap gap-3"><Button type="submit" variant="outline" className={BUTTON} disabled={!!problem || run.isPending} data-testid="button-run-bridge">{run.isPending && !asking ? "Checking…" : "Check who would be added"}</Button>{checked && run.data.results.some(r => r.status === "would_create") && <Button type="button" className={BUTTON} onClick={() => setAsking(true)} data-testid="button-add-leads">Add these leads</Button>}</div>
    </form>
    {run.isError && !asking && <p role="alert" className="text-sm text-destructive">{requestProblem(run.error, "The leads could not be checked. Try again.")}</p>}
    {run.data && <div className="space-y-2" role="status"><p className="text-sm font-medium">{run.data.results.length === 0 ? "Nobody matches." : `${plural(run.data.results.filter(r => r.status === "would_create" || r.status === "created").length, "lead")} ${checked ? "would be added" : "added"}, ${count(run.data.deduped)} already there, ${count(run.data.skipped)} left out${run.data.errors ? `, ${count(run.data.errors)} failed` : ""}.`}</p>
      {run.data.results.length > 0 && <div className="max-h-96 overflow-y-auto" tabIndex={0} role="region" aria-label="Leads checked"><StaffTable aria-label="Leads checked"><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Result</TableHead><TableHead>Why or industry</TableHead></TableRow></TableHeader><TableBody>{run.data.results.map(r => <TableRow key={r.id}><TableCell className="font-medium">{r.name || "Name not recorded"}</TableCell><TableCell>{LEAD_RESULT[r.status] ?? plainLabel(r.status)}</TableCell><TableCell>{r.reason ? (/\s/.test(r.reason) ? r.reason : plainLabel(r.reason)) : plainLabel(r.vertical)}</TableCell></TableRow>)}</TableBody></StaffTable></div>}</div>}
    <ConfirmDialog open={asking} title="Add these leads?" description="They go on the outreach list. Nothing is sent while outreach is paused. Once it is on, they can be contacted if the rules allow it." confirmLabel="Add leads" testId="dialog-add-leads" busy={run.isPending} problem={run.isError ? requestProblem(run.error, "The leads were not added. Try again.") : ""} onClose={() => setAsking(false)} onConfirm={() => run.mutate(false)} />
  </section>;
}

interface DealPreview { totalOrphanContacts: number; wouldCreateDeals: number; skippedCold: number; skippedExistingDeal: number; skippedMissingIdentity: number; skippedDuplicateBusiness: number; skippedPlaceholderEmailOnly: number; skippedSuppressedOrDnc: number; skippedAnonymous: number; sampleCandidates: Array<{ id: number; firstName: string; lastName: string; companyName: string | null; leadScore: number | null }> }
interface DealProgress { status: "idle" | "running" | "completed" | "failed" | "cancelled"; processed: number; total: number; dealsCreated: number; skipped: number; startedAt: string | null; completedAt: string | null; cancelRequested: boolean }
const NO_DEAL: ReadonlyArray<readonly [keyof DealPreview, string]> = [["skippedCold", "Score too low"], ["skippedExistingDeal", "Already has a deal"], ["skippedDuplicateBusiness", "Same business as another contact"], ["skippedSuppressedOrDnc", "Must not be contacted"], ["skippedMissingIdentity", "No name or business"], ["skippedPlaceholderEmailOnly", "Only a made-up email address"], ["skippedAnonymous", "Unknown visitor"]];
const DEAL_STATE: Record<DealProgress["status"], string> = { idle: "", running: "Creating deals", completed: "Finished", failed: "It stopped before the end", cancelled: "Stopped" };
function DealsForContacts() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({ minScore: "45", source: "", vertical: "" });
  const [asking, setAsking] = useState<"create" | "auto" | "stop" | null>(null);
  const [typed, setTyped] = useState("");
  const statusKey = ["/api/admin/contacts/backfill-deals/status"], autoKey = ["/api/admin/settings/auto-create-deals-for-warm-contacts"];
  const status = useCrmQuery<DealProgress>({ queryKey: statusKey, refetchInterval: (q: { state: { data?: DealProgress } }) => q.state.data?.status === "running" ? 3000 : 30_000 });
  const auto = useCrmQuery<{ autoCreateDealsForWarmContacts: boolean }>({ queryKey: autoKey });
  const score = Number(form.minScore), problem = Number.isInteger(score) && score >= 45 && score <= 100 ? "" : "Enter a whole number from 45 to 100.";
  const filters = { minScore: score, source: form.source.trim() || undefined, vertical: form.vertical.trim() || undefined };
  const preview = useMutation({ mutationFn: (): Promise<DealPreview> => post("/api/admin/contacts/backfill-deals/preview", { ...filters, limit: 5000 }) });
  const on = auto.data?.autoCreateDealsForWarmContacts === true, many = (preview.data?.wouldCreateDeals ?? 0) >= 100;
  const close = () => { setAsking(null); setTyped(""); };
  const act = useMutation({
    mutationFn: (kind: "create" | "auto" | "stop") => kind === "create" ? apiRequest("POST", "/api/admin/contacts/backfill-deals", { confirmed: true, confirmationText: typed, ...filters, batchSize: 200 }) : kind === "stop" ? apiRequest("POST", "/api/admin/contacts/backfill-deals/cancel", {}) : apiRequest("PUT", autoKey[0], { enabled: !on }),
    onSuccess: (_r, kind) => { close(); if (kind === "create") preview.reset(); void qc.invalidateQueries({ queryKey: kind === "auto" ? autoKey : statusKey }); toast({ title: kind === "create" ? "Creating deals" : kind === "stop" ? "Stopping after this group" : on ? "Deals are no longer created by themselves" : "Deals are now created by themselves" }); },
  });
  const ask = (kind: "create" | "auto" | "stop") => { act.reset(); setAsking(kind); };
  const set = (key: keyof typeof form) => (value: string) => { setForm({ ...form, [key]: value }); preview.reset(); };
  const words = { create: { title: `Create ${plural(preview.data?.wouldCreateDeals ?? 0, "deal")}?`, text: "Each contact in the count gets a new deal. Nobody is contacted.", button: "Create deals", failed: "This cannot be started from here yet. No deal was created." }, stop: { title: "Stop creating deals?", text: "Deals already created stay.", button: "Stop", failed: "It did not stop. Try again." }, auto: { title: on ? "Stop creating deals by themselves?" : "Create deals by themselves?", text: on ? "New warm contacts wait for a person to add the deal." : "A contact without a deal gets one as soon as the score reaches 45. Nobody is contacted.", button: on ? "Turn off" : "Turn on", failed: "Not saved. Try again." } }[asking ?? "create"];
  return <section className="space-y-4" data-testid="panel-deal-backfill"><Heading title="Deals for warm contacts">Finds contacts with a good score and no deal, and creates one for each. Nobody is contacted.</Heading>
    <Loaded query={auto} what="the automatic deals setting">{() => <StatusSummary label="Automatic deals" headline={on ? "New warm contacts get a deal by themselves" : "New warm contacts wait for a person"} items={[{ id: "auto", label: "Create deals by themselves", tone: on ? "ok" : "off", status: on ? "on" : "off", action: <Button variant="outline" className={BUTTON} onClick={() => ask("auto")} data-testid="switch-auto-create-deals">{on ? "Turn off" : "Turn on"}</Button> }]} />}</Loaded>
    <form className="space-y-4" noValidate onSubmit={e => { e.preventDefault(); if (!problem) preview.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-3"><Field id="backfill-score" label="Lowest score" type="number" inputMode="numeric" min={45} max={100} problem={problem} value={form.minScore} onChange={e => set("minScore")(e.target.value)} data-testid="input-backfill-min-score" /><Field id="backfill-source" label="Came from (optional)" placeholder="Website" value={form.source} onChange={e => set("source")(e.target.value)} data-testid="input-backfill-source" /><Field id="backfill-vertical" label="Industry (optional)" placeholder="Restaurant" value={form.vertical} onChange={e => set("vertical")(e.target.value)} data-testid="input-backfill-vertical" /></div>
      <Button type="submit" variant="outline" className={BUTTON} disabled={!!problem || preview.isPending} data-testid="button-backfill-preview">{preview.isPending ? "Counting…" : "Count contacts without a deal"}</Button>
    </form>
    {preview.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(preview.error, "The contacts could not be counted. Try again.")}</p>}
    {preview.data && <div className="space-y-3 text-sm" role="status" data-testid="backfill-preview"><p className="font-medium">{plural(preview.data.wouldCreateDeals, "deal")} would be created, out of {plural(preview.data.totalOrphanContacts, "contact")} without one.</p>
      {NO_DEAL.some(([k]) => Number(preview.data[k]) > 0) && <div><p className="text-muted-foreground">Left out</p><ul>{NO_DEAL.filter(([k]) => Number(preview.data[k]) > 0).map(([k, label]) => <li key={k}>{label}: {count(Number(preview.data[k]))}</li>)}</ul></div>}
      {preview.data.sampleCandidates.length > 0 && <div><p className="text-muted-foreground">For example</p><ul>{preview.data.sampleCandidates.map(c => <li key={c.id} className="break-words">{c.companyName || [c.firstName, c.lastName].filter(Boolean).join(" ") || "Name not recorded"}, score {c.leadScore ?? "not recorded"}</li>)}</ul></div>}
      {preview.data.wouldCreateDeals > 0 && <Button className={BUTTON} disabled={status.data?.status === "running"} onClick={() => ask("create")} data-testid="button-backfill-start">Create {plural(preview.data.wouldCreateDeals, "deal")}</Button>}</div>}
    {status.data && status.data.status !== "idle" && <div className="space-y-2 text-sm" data-testid={`badge-backfill-${status.data.status}`}><p className="font-medium" role="status">{DEAL_STATE[status.data.status]}: <span data-testid="text-deals-created">{plural(status.data.dealsCreated, "deal")}</span> created, {count(status.data.processed)} of {plural(status.data.total, "contact")} checked.</p>{status.data.startedAt && <p className="text-muted-foreground">Started {formatBusinessDateTime(status.data.startedAt)}{status.data.completedAt && `, ended ${formatBusinessDateTime(status.data.completedAt)}`}.</p>}{status.data.status === "running" && <Button variant="outline" className={BUTTON} disabled={status.data.cancelRequested} onClick={() => ask("stop")} data-testid="button-backfill-cancel">{status.data.cancelRequested ? "Stopping…" : "Stop"}</Button>}</div>}
    <ConfirmDialog open={asking !== null} title={words.title} description={words.text} confirmLabel={words.button} cancelLabel={asking === "stop" ? "Keep going" : undefined} testId="dialog-deals" busy={act.isPending} disabled={asking === "create" && many && typed !== "CREATE DEALS"} problem={act.isError ? requestProblem(act.error, words.failed) : ""} onClose={close} onConfirm={() => asking && act.mutate(asking)}>
      {asking === "create" && many && <Field id="backfill-confirm" label="Type CREATE DEALS to go on" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} data-testid="input-backfill-confirm" />}
    </ConfirmDialog>
  </section>;
}

function StageCatchUp() {
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const run = useMutation({ mutationFn: (): Promise<{ evaluated: number; progressed: number }> => post("/api/operator/backfill-stages", { limit: 1000 }), onSuccess: data => { setAsking(false); toast({ title: `${plural(data.progressed, "contact")} moved to a new stage`, description: `${plural(data.evaluated, "contact")} checked.` }); } });
  return <section className="space-y-4"><Heading title="Bring stages up to date">Checks up to 1,000 contacts and moves each one to the stage its activity shows. It also happens by itself when background work is on.</Heading>
    <Button variant="outline" className={BUTTON} onClick={() => { run.reset(); setAsking(true); }} data-testid="button-backfill-stages">Update stages</Button>
    <ConfirmDialog open={asking} title="Update stages now?" description="Some contacts will move to another stage. Nobody is contacted." confirmLabel="Update stages" testId="dialog-stages" busy={run.isPending} problem={run.isError ? requestProblem(run.error, "The stages were not updated. Try again.") : ""} onClose={() => setAsking(false)} onConfirm={() => run.mutate()} /></section>;
}
