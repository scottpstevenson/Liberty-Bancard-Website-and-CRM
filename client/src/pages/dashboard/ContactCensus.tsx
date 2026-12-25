import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { formatBusinessDate, formatBusinessDateTime, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { StaffTable } from "@/components/crm/StaffTable";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, LINK, Loaded, read, Rows } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { BREAKDOWNS, GROUPS, RUN_STATUS, signalLabel, valueLabel } from "@/lib/contact-check-words";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const TABS = [{ value: "check", label: "Contact check" }, { value: "fixes", label: "Problems and fixes" }] as const;
const CENSUS = "/api/admin/census", RECON = "/api/admin/reconciliation";
const num = (value: number | string | null | undefined) => (value === null || value === undefined || value === "" ? "—" : Number(value).toLocaleString("en-US"));
const share = (count: number, total: number) => (total > 0 ? `${Math.round((count / total) * 100)}%` : "—");
const people = (count: number) => plural(count, "contact");
const STUCK_MS = 5 * 60_000;

/** Counts every contact by what is missing. It only reads: nothing on this page changes a contact until someone presses a button that says so. */
export default function ContactCensus() {
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("tab");
  const tab = TABS.some(t => t.value === asked) ? asked! : "check";
  const change = (value: string) => navigate(`/dashboard/contact-census?tab=${value}`);
  return <div className="space-y-6" data-testid="contact-census">
    <CrmPageHeader title="Contact check" description="See what your contacts are missing, then fix it." titleTestId="text-page-title" />
    <Tabs value={tab} onValueChange={change} className="space-y-6">
      <ViewSelect label="Section" value={tab} options={TABS} onChange={change} testId="select-census-tab" />
      <div className="hidden md:block"><TabsList aria-label="Contact check sections">{TABS.map(t => <TabsTrigger key={t.value} value={t.value} data-testid={`tab-census-${t.value}`}>{t.label}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="check"><CheckTab /></TabsContent>
      <TabsContent value="fixes"><FixesTab openCheck={() => change("check")} /></TabsContent>
    </Tabs>
  </div>;
}

// ── Shared: the list of past checks, and stopping one ───────────────────────────────
interface RunRow { id: string; status: string; created_at: string; updated_at: string | null; rules_version: string; total_processed: number | string | null; denominator_at_start?: number | string | null; failure_reason?: string | null; pause_reason?: string | null; requested_by?: string }

function RunPicker({ id, label, runs, value, onChange, name }: { id: string; label: string; runs: RunRow[]; value: string; onChange: (id: string) => void; name?: (run: RunRow) => string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
    <select id={id} value={value} onChange={e => onChange(e.target.value)} className="block min-h-11 w-full max-w-md rounded-md border bg-card px-3 text-base" data-testid={id}>{runs.map(run => <option key={run.id} value={run.id}>{name ? `${name(run)}, ` : ""}{formatBusinessDateTime(run.created_at)}{run.status === "completed" ? "" : `, ${(RUN_STATUS[run.status] ?? "not known").toLowerCase()}`}</option>)}</select></div>;
}

/** Pause, carry on and stop. "Stop now" appears only when a running check has not moved for five minutes: until then the server refuses it. */
function RunControls({ base, run, canPause }: { base: string; run: RunRow; canPause: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const stuck = run.status === "running" && Date.now() - new Date(run.updated_at ?? run.created_at).getTime() > STUCK_MS;
  const act = useMutation({
    mutationFn: (what: "pause" | "resume" | "stop") => what === "stop" ? apiRequest(stuck ? "POST" : "DELETE", stuck ? `${base}/${run.id}/force-cancel` : `${base}/${run.id}`, stuck ? {} : undefined) : apiRequest("POST", `${base}/${run.id}/${what}`, {}),
    onSuccess: (_, what) => toast({ title: what === "pause" ? "Check paused" : what === "resume" ? "Check started again" : "Check stopped" }),
    onError: error => toast({ title: requestProblem(error, "That did not work. Refresh and try again."), variant: "destructive" }),
    onSettled: () => { setAsking(false); void qc.invalidateQueries({ queryKey: [base] }); void qc.invalidateQueries({ queryKey: [`${base}/${run.id}`] }); },
  });
  if (!["running", "paused", "pending", "interrupted"].includes(run.status)) return null;
  return <div className="flex flex-wrap gap-2">
    {canPause && run.status === "running" && !stuck && <Button variant="outline" className={BUTTON} disabled={act.isPending} onClick={() => act.mutate("pause")}>Pause</Button>}
    {canPause && run.status === "paused" && <Button className={BUTTON} disabled={act.isPending} onClick={() => act.mutate("resume")}>Carry on</Button>}
    <Button variant="outline" className={BUTTON} disabled={act.isPending} onClick={() => setAsking(true)} data-testid="button-stop-check">Stop this check</Button>
    <ConfirmDialog open={asking} title="Stop this check?" description={stuck ? "It has not moved for five minutes, so it is probably stuck. Stopping it changes no contacts, and you can start a new one." : "What it has counted so far is kept, but the check stays unfinished. No contact is changed."} destructive confirmLabel="Stop check" cancelLabel="Keep it running" busy={act.isPending} onClose={() => setAsking(false)} onConfirm={() => act.mutate("stop")} testId="dialog-stop-check" />
  </div>;
}
function RunNote({ run }: { run: RunRow }) {
  const total = Number(run.denominator_at_start ?? 0), done = Number(run.total_processed ?? 0);
  if (run.status === "completed") return null;
  return <p role="status" className="text-sm" data-testid="text-run-status">{run.status === "running" || run.status === "pending" ? `Checking… ${num(done)} of ${total ? num(total) : "all"} contacts so far.`
    : run.status === "paused" ? "This check is paused." : run.status === "interrupted" ? "The CRM restarted during this check. Stop it, then start a new one."
    : run.status === "failed" ? "This check did not finish. Start a new one. If it fails again, tell your developer." : "This check was stopped before the end."}</p>;
}

// ── The check ───────────────────────────────────────────────────────────────────────
interface Preview { totalActive: number; totalArchived: number; byContactability: Record<string, number>; sharedPhoneContactCount: number; businessRows: number }
type Pool = { totalCount: number; idleCount: number; waitingCount: number; at: string } | null;
interface CensusRun extends RunRow { environment_label: string; release_sha: string; db_identity_token: string; provider_call_count: number; pool_metrics_before?: Pool; pool_metrics_during?: Pool; pool_metrics_after?: Pool }

function CheckTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [picked, setPicked] = useState("");
  const now = useCrmQuery<Preview>({ queryKey: [`${CENSUS}/preview`], staleTime: 30_000 });
  const runs = useCrmQuery<{ runs: RunRow[] }>({ queryKey: [`${CENSUS}/runs`], refetchInterval: 5_000 });
  const list = runs.data?.runs ?? [], runId = list.some(r => r.id === picked) ? picked : list[0]?.id ?? "", busy = list.some(r => ["running", "paused", "pending"].includes(r.status));
  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", `${CENSUS}/runs`, {})).json() as Promise<{ runId: string }>,
    onSuccess: async data => { await qc.invalidateQueries({ queryKey: [`${CENSUS}/runs`] }); setPicked(data.runId); toast({ title: "Check started" }); },
    onError: error => toast({ title: requestProblem(error, "The check did not start. Try again."), variant: "destructive" }),
  });
  return <div className="space-y-8">
    <section aria-label="Contacts now" className="space-y-3">
      <Heading title="Contacts now" action={<Button className={BUTTON} disabled={start.isPending || busy || runs.isLoading} onClick={() => start.mutate()} data-testid="button-start-census">{start.isPending ? "Starting…" : busy ? "A check is not finished" : "Check all contacts"}</Button>}>The check only reads. It changes no contact and contacts nobody.</Heading>
      <Loaded query={now} what="your contacts">{data => <Figures testId="figures-contacts" items={[
        { label: "Contacts", value: num(data.totalActive), note: data.totalArchived ? `${num(data.totalArchived)} more archived` : undefined },
        { label: "Email and phone", value: num(data.byContactability.email_and_phone ?? 0) }, { label: "Email only", value: num(data.byContactability.email_only ?? 0) }, { label: "Phone only", value: num(data.byContactability.phone_only ?? 0) },
        { label: "No way to reach them", value: num(data.byContactability.no_usable_channel ?? 0) }, { label: "Same phone as another", value: num(data.sharedPhoneContactCount) }, { label: "Business records", value: num(data.businessRows) },
      ]} />}</Loaded>
    </section>
    <section aria-label="Check results" className="space-y-4"><Heading title="Check results" />
      <Loaded query={runs} what="past checks">{() => runId ? <><RunPicker id="select-census-run" label="Check from" runs={list} value={runId} onChange={setPicked} /><CheckResult key={runId} runId={runId} /></> : <Empty testId="census-empty">No check has been done yet. Press Check all contacts to start one. It takes a few minutes for a large list.</Empty>}</Loaded>
    </section>
  </div>;
}

type Counted = { value: string | null; count: string };
interface Proof { denominator: number; totalProcessed: number; totalExcluded: number; terminalSnapshotExceptions: number; reconciles: boolean; providerCallCount: number; mutationProofBefore: Record<string, number> | null; mutationProofAfter: Record<string, number> | null }

function CheckResult({ runId }: { runId: string }) {
  const run = useCrmQuery<CensusRun>({ queryKey: [`${CENSUS}/runs/${runId}`], refetchInterval: q => (q.state.data?.status === "running" ? 3_000 : false) });
  const status = run.data?.status, counted = !!status && status !== "pending";
  const groups = useCrmQuery<Array<{ primary_lane: string; count: string }>>({ queryKey: [`${CENSUS}/runs/${runId}/lanes`, status], queryFn: read(`${CENSUS}/runs/${runId}/lanes`), enabled: counted });
  const parts = useCrmQuery<Record<string, Counted[]>>({ queryKey: [`${CENSUS}/runs/${runId}/dimensions`, status], queryFn: read(`${CENSUS}/runs/${runId}/dimensions`), enabled: counted && status !== "running" });
  const proof = useCrmQuery<Proof>({ queryKey: [`${CENSUS}/runs/${runId}/reconciliation`, status], queryFn: read(`${CENSUS}/runs/${runId}/reconciliation`), enabled: counted });
  return <Loaded query={run} what="this check">{r => <div className="space-y-4">
    <RunNote run={r} /><RunControls base={`${CENSUS}/runs`} run={r} canPause />
    {counted && <Loaded query={groups} what="the results">{rows => {
      const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
      return rows.length ? <div className="space-y-2" data-testid="census-groups"><p className="text-sm">{people(total)} checked. Each one is counted once.</p>
        <Rows>{[...rows].sort((a, b) => Number(b.count) - Number(a.count)).map(row => { const [label, next] = GROUPS[row.primary_lane] ?? [plainLabel(row.primary_lane), ""]; return <li key={row.primary_lane} className="flex items-start justify-between gap-4 px-4 py-2.5"><span className="min-w-0"><span className="block font-medium">{label}</span><span className="block text-muted-foreground">{next}</span></span><span className="shrink-0 text-right tabular-nums"><span className="block font-medium">{num(row.count)}</span><span className="block text-muted-foreground">{share(Number(row.count), total)}</span></span></li>; })}</Rows></div>
        : <Empty>Nothing has been counted yet.</Empty>;
    }}</Loaded>}
    {r.status === "completed" && <a className={LINK} href={`${CENSUS}/runs/${runId}/export`} download>Download the list (CSV)</a>}
    {counted && status !== "running" && <TechnicalSection title="More counts" testId="census-breakdowns"><Loaded query={parts} what="these counts">{data => <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">{Object.entries(data).map(([key, rows]) => <section key={key} aria-label={BREAKDOWNS[key] ?? plainLabel(key)}><h3 className="text-sm font-semibold">{BREAKDOWNS[key] ?? plainLabel(key)}</h3><dl className="mt-1 space-y-1 text-sm">{rows.map(row => <div key={row.value ?? "none"} className="flex justify-between gap-4"><dt className="text-muted-foreground">{valueLabel(row.value)}</dt><dd className="tabular-nums">{num(row.count)}</dd></div>)}</dl></section>)}</div>}</Loaded></TechnicalSection>}
    {counted && <TechnicalSection testId="census-technical"><Loaded query={proof} what="these details">{data => <div className="space-y-3 text-sm">
      <p>{data.reconciles ? `Every contact is accounted for: ${num(data.totalProcessed)} counted of ${num(data.denominator)}.` : `The count does not add up: ${num(data.totalProcessed)} counted, ${num(data.terminalSnapshotExceptions)} left out, ${num(data.denominator)} expected.`} Calls to outside services: {num(data.providerCallCount)}.</p>
      {data.mutationProofBefore && <><p>Records before and after the check:</p><ul className="space-y-0.5">{Object.entries(data.mutationProofBefore).map(([key, before]) => { const after = data.mutationProofAfter?.[key]; return <li key={key}>{plainLabel(key)}: {num(before)} before, {after === undefined ? "not counted" : num(after)} after</li>; })}</ul></>}
      <ul className="space-y-0.5 break-all text-muted-foreground"><li>Check {r.id}</li><li>Rules {r.rules_version}, version {r.release_sha}, environment {r.environment_label}, database {r.db_identity_token}</li>{r.requested_by && <li>Started by {r.requested_by}</li>}{(r.failure_reason || r.pause_reason) && <li>{r.failure_reason || r.pause_reason}</li>}
        {([["before", r.pool_metrics_before], ["during", r.pool_metrics_during], ["after", r.pool_metrics_after]] as const).map(([when, pool]) => pool && <li key={when}>Database connections {when}: {pool.totalCount} open, {pool.idleCount} free, {pool.waitingCount} waiting</li>)}</ul>
    </div>}</Loaded></TechnicalSection>}
  </div>}</Loaded>;
}

// ── Problems and fixes ──────────────────────────────────────────────────────────────
interface FixRun extends RunRow { source_census_run_id: string; total_proposed: number | string | null; total_org_candidates: number | string | null; total_clusters: number | string | null; quality_flagged_contacts: number | null }
interface QualityPreview { contactsScanned: number; contactsWithAnySignal: number; signalCounts: Record<string, number>; acceptanceToken: string }
const isQuality = (run: Pick<RunRow, "rules_version">) => run.rules_version === "quality-v1";
const runName = (run: RunRow) => (isQuality(run) ? "Problems found" : "Tidier names and phones");

function FixesTab({ openCheck }: { openCheck: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [picked, setPicked] = useState("");
  const [qualityPreview, setQualityPreview] = useState<QualityPreview | null>(null);
  const qualityPreviewToken = qualityPreview?.acceptanceToken;
  const checks = useCrmQuery<{ runs: RunRow[] }>({ queryKey: [`${CENSUS}/runs`], staleTime: 30_000 });
  const runs = useCrmQuery<{ runs: FixRun[] }>({ queryKey: [`${RECON}/runs`], refetchInterval: 5_000 });
  const source = checks.data?.runs.find(r => r.status === "completed");
  const list = runs.data?.runs ?? [], run = list.find(r => r.id === picked) ?? list[0], busy = list.some(r => ["running", "paused", "pending"].includes(r.status));
  const started = async (data: { runId: string }) => { await qc.invalidateQueries({ queryKey: [`${RECON}/runs`] }); setPicked(data.runId); setQualityPreview(null); toast({ title: "Started" }); };
  const failed = (error: unknown) => toast({ title: requestProblem(error, "It did not start. Try again."), variant: "destructive" });
  const startMutation = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/admin/reconciliation/runs", { sourceCensusRunId: source!.id })).json(), onSuccess: started, onError: failed });
  const previewMutation = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/admin/reconciliation/quality-preview", { censusRunId: source!.id })).json() as Promise<QualityPreview>, onSuccess: setQualityPreview, onError: failed });
  /** The server only accepts a full look after someone has seen the sample, so the sample's token goes back with it. */
  const startQualityFullMutation = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/admin/reconciliation/runs", { sourceCensusRunId: source!.id, rulesVersion: "quality-v1", previewAcceptanceToken: qualityPreviewToken })).json(), onSuccess: started, onError: failed });
  return <div className="space-y-8">
    <section aria-label="Look for problems" className="space-y-3"><Heading title="Look for problems">Neither look changes a contact. You decide on each fix afterwards.</Heading>
      <Loaded query={checks} what="the contact check">{() => !source ? <div className="space-y-3 rounded-lg border bg-card px-4 py-4 text-sm" data-testid="fixes-need-check"><p>Do a contact check first. The look for problems uses its list.</p><Button variant="outline" className={BUTTON} onClick={openCheck}>Open contact check</Button></div> : <>
        <p className="text-sm text-muted-foreground">Uses the check from {formatBusinessDateTime(source.created_at)}.</p>
        <Rows>
          <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><p className="min-w-0 flex-1 basis-60"><span className="block font-medium">Problems</span><span className="block text-muted-foreground">Made-up phones, emails never checked, missing details and more. You see a sample first.</span></p><Button variant={qualityPreview ? "outline" : "default"} className={BUTTON} disabled={busy || previewMutation.isPending} onClick={() => previewMutation.mutate()} data-testid="button-quality-preview">{previewMutation.isPending ? "Looking…" : qualityPreview ? "Look at the sample again" : "Look at a sample"}</Button></li>
          <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><p className="min-w-0 flex-1 basis-60"><span className="block font-medium">Tidier names and phones</span><span className="block text-muted-foreground">Suggests a cleaner way to write names, phone numbers and business names.</span></p><Button variant="outline" className={BUTTON} disabled={busy || startMutation.isPending} onClick={() => startMutation.mutate()} data-testid="button-start-suggestions">{startMutation.isPending ? "Starting…" : "Suggest changes"}</Button></li>
        </Rows>
        {qualityPreview && <div className="space-y-3 rounded-lg border bg-card px-4 py-3 text-sm" data-testid="quality-preview-result"><p className="font-medium" role="status">In a sample of {people(qualityPreview.contactsScanned)}, {num(qualityPreview.contactsWithAnySignal)} have something to look at</p>
          <ul className="space-y-0.5 text-muted-foreground">{Object.entries(qualityPreview.signalCounts).sort((a, b) => b[1] - a[1]).map(([code, count]) => <li key={code}>{signalLabel(code)}: {num(count)}</li>)}</ul>
          <Button className={BUTTON} disabled={!qualityPreviewToken || busy || startQualityFullMutation.isPending} onClick={() => startQualityFullMutation.mutate()} data-testid="button-start-quality">{startQualityFullMutation.isPending ? "Starting…" : "Look at every contact"}</Button></div>}
      </>}</Loaded>
    </section>
    <section aria-label="What was found" className="space-y-4"><Heading title="What was found" />
      <Loaded query={runs} what="past results">{() => run ? <><RunPicker id="select-fix-run" label="Results from" runs={list} value={run.id} onChange={setPicked} name={runName} /><RunNote run={run} /><RunControls base={`${RECON}/runs`} run={run} canPause={false} />{isQuality(run) ? <Problems key={run.id} run={run} /> : <Suggestions key={run.id} run={run} />}</> : <Empty testId="fixes-empty">Nothing yet. Start with a look for problems above.</Empty>}</Loaded>
    </section>
  </div>;
}

interface Signal { code: string; contactCount: number }
interface QualitySummary { denominator: number; processedContacts: number; contactsWithAnySignal: number; signals: Signal[] }
/** Facts, not problems: they are counted but there is nothing to fix. */
const FACTS = new Set(["EMAIL_VALID_CURRENT", "BUSINESS_LINK_VERIFIED"]);

function Problems({ run }: { run: FixRun }) {
  const [open, setOpen] = useState<string | null>(null);
  const summary = useCrmQuery<QualitySummary>({ queryKey: [`${RECON}/runs/${run.id}/quality-summary`, run.status], queryFn: read(`${RECON}/runs/${run.id}/quality-summary`), refetchInterval: run.status === "running" ? 4_000 : false });
  const download = (type: string, code?: string) => `${RECON}/runs/${run.id}/export?${new URLSearchParams({ type, ...(code ? { signal_code: code } : {}) })}`;
  return <Loaded query={summary} what="the problems">{data => {
    const rows = [...data.signals].sort((a, b) => Number(FACTS.has(a.code)) - Number(FACTS.has(b.code)) || b.contactCount - a.contactCount), count = (code: string) => data.signals.find(s => s.code === code)?.contactCount ?? 0;
    return <div className="space-y-6">
      {rows.length ? <Rows>{rows.map(row => <li key={row.code} className="px-4 py-2.5"><div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><p className="min-w-0 flex-1 basis-44"><span className="block font-medium">{signalLabel(row.code)}</span><span className="block text-muted-foreground">{people(row.contactCount)}, {share(row.contactCount, data.denominator)}</span></p>
        <Button variant="ghost" className={BUTTON} aria-expanded={open === row.code} aria-label={`${open === row.code ? "Hide" : "See"} contacts: ${signalLabel(row.code)}`} onClick={() => setOpen(open === row.code ? null : row.code)} data-testid={`button-see-${row.code}`}>{open === row.code ? "Hide contacts" : "See contacts"}</Button></div>
        {open === row.code && <SignalContacts runId={run.id} code={row.code} />}</li>)}</Rows> : <Empty>{run.status === "completed" ? "No problems found." : "Nothing found yet. The look is not finished."}</Empty>}
      <Fixes run={run} unchecked={count("EMAIL_UNVALIDATED")} fake={count("PHONE_PLACEHOLDER") + count("PHONE_MALFORMED")} download={download} />
      <section aria-label="Downloads" className="space-y-1"><h3 className="text-sm font-semibold">Downloads (CSV)</h3><div className="flex flex-wrap gap-x-6">
        <a className={LINK} href={download("quality-signals")} download>All problems</a><a className={LINK} href={download("shared-phone")} download>Contacts that share a phone</a><a className={LINK} href={download("shared-email")} download>Contacts that share an email</a></div></section>
    </div>;
  }}</Loaded>;
}

type Member = { contactId: number; firstName: string | null; lastName: string | null; companyName: string | null };
const personName = (row: { firstName?: string | null; lastName?: string | null; companyName?: string | null }) => [row.firstName, row.lastName].filter(Boolean).join(" ") || row.companyName || "Contact with no name";

function SignalContacts({ runId, code }: { runId: string; code: string }) {
  const query = useInfiniteQuery<{ members: Member[]; nextCursor: string | number | null; hasMore: boolean }>({
    queryKey: [`${RECON}/runs/${runId}/quality-members`, code], initialPageParam: "",
    queryFn: async ({ pageParam }) => (await apiRequest("GET", `${RECON}/runs/${runId}/quality-members?${new URLSearchParams({ signal_code: code, limit: "50", ...(pageParam ? { cursor: String(pageParam) } : {}) })}`)).json(),
    getNextPageParam: page => (page.hasMore ? page.nextCursor : undefined),
  });
  if (query.isLoading) return <p role="status" className="py-2 text-muted-foreground">Reading contacts…</p>;
  if (query.isError) return <CrmDataState state="unavailable" message="We could not read these contacts. Try again." onRetry={() => void query.refetch()} />;
  const rows = query.data?.pages.flatMap(p => p.members) ?? [];
  return <div className="mt-2 border-t pt-2"><ul className="grid gap-x-6 md:grid-cols-2">{rows.map(row => <li key={row.contactId} className="min-w-0"><Link className={LINK} href={`/dashboard/contacts/${row.contactId}`}>{personName(row)}</Link>{row.companyName && personName(row) !== row.companyName && <span className="text-muted-foreground"> {row.companyName}</span>}</li>)}</ul>
    {query.hasNextPage && <Button variant="outline" className={`mt-2 ${BUTTON}`} disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Reading…" : "Show 50 more"}</Button>}</div>;
}

interface EmailPreview { totalEligible: number; dnc_skipped: number; already_validated_skipped: number; locally_syntax_rejected: number; locally_placeholder_rejected: number; no_mx_authoritative: number; disposable_rejected: number; dns_indeterminate: number; max_zb_credits: number; crosswalk_relevant_count: number }
interface Operation { status: string; alreadyRunning?: boolean; resultSummary?: Record<string, unknown> | null }
interface HeldPhones { total: number; hasMore: boolean; contacts: Array<{ id: number; name: string | null; email: string | null; phone: string | null; suppressedAt: string | null }> }
const HELD_KEY = ["/api/admin/contacts/suppressed-fake-phones"];

function Fixes({ run, unchecked, fake, download }: { run: FixRun; unchecked: number; fake: number; download: (type: string, code?: string) => string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [asking, setAsking] = useState<"phones" | "emails" | null>(null);
  const [limit, setLimit] = useState("");
  const held = useCrmQuery<HeldPhones>({ queryKey: HELD_KEY });
  const fail = (error: unknown, text: string) => toast({ title: requestProblem(error, text), variant: "destructive" });
  const phones = useMutation({ mutationFn: async () => (await apiRequest("POST", `/api/admin/reconciliation/runs/${run.id}/remediation/suppress-fake-phones`, {})).json() as Promise<Operation>, onError: error => fail(error, "Nothing was changed. Try again."), onSettled: () => { setAsking(null); void qc.invalidateQueries({ queryKey: HELD_KEY }); } });
  const preview = useMutation({ mutationFn: async () => (await apiRequest("GET", `/api/admin/reconciliation/runs/${run.id}/remediation/validate-emails/preview?creditCap=2000`)).json() as Promise<EmailPreview>, onSuccess: data => { setLimit(String(Math.min(2000, data.max_zb_credits))); setAsking("emails"); }, onError: error => fail(error, "We could not count the emails to check. Try again.") });
  const most = preview.data?.max_zb_credits ?? 0, wanted = Number(limit), problem = most > 0 && !(Number.isInteger(wanted) && wanted >= 1 && wanted <= most) ? `Enter a number from 1 to ${num(most)}.` : "";
  const emails = useMutation({ mutationFn: async () => (await apiRequest("POST", `/api/admin/reconciliation/runs/${run.id}/remediation/validate-emails`, { creditCap: wanted })).json() as Promise<Operation>, onError: error => fail(error, "The email check did not start. Try again."), onSettled: () => setAsking(null) });
  const ready = run.status === "completed", value = (op: Operation | undefined, key: string) => Number(op?.resultSummary?.[key] ?? 0);
  return <section aria-label="Fixes" className="space-y-3"><Heading title="Fixes" /><Rows>
    <li className="space-y-2 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><p className="min-w-0 flex-1 basis-60"><span className="block font-medium">Hold back made-up phone numbers</span><span className="block text-muted-foreground">Stops automatic messages to {people(fake)}. Reps can still get in touch by hand.</span></p><Button variant="outline" className={BUTTON} disabled={!ready || !fake || phones.isPending} onClick={() => setAsking("phones")} data-testid="button-hold-fake-phones">{phones.isPending ? "Holding back…" : "Hold them back"}</Button></div>
      {phones.data && <p role="status" data-testid="result-hold-phones">{phones.data.alreadyRunning ? "This is already running." : `${people(value(phones.data, "suppressed"))} held back. ${num(value(phones.data, "already_blocked_skipped"))} were held back already.${value(phones.data, "failed") ? ` ${num(value(phones.data, "failed"))} could not be changed.` : ""}`}</p>}
      <a className={LINK} href={download("quality-signals", "PHONE_PLACEHOLDER")} download>Download these contacts (CSV)</a></li>
    <li className="space-y-2 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><p className="min-w-0 flex-1 basis-60"><span className="block font-medium">Check email addresses</span><span className="block text-muted-foreground">{people(unchecked)} have an email that was never checked. The check is paid, and you see the number first.</span></p><Button variant="outline" className={BUTTON} disabled={!ready || !unchecked || preview.isPending || emails.isPending} onClick={() => preview.mutate()} data-testid="button-check-emails">{preview.isPending ? "Counting…" : emails.isPending ? "Checking…" : "See the number"}</Button></div>
      {emails.data && <p role="status">{emails.data.alreadyRunning ? "This is already running." : emails.data.status === "completed" ? `${plural(value(emails.data, "zb_queued"), "email")} sent for checking.` : "The email check did not finish."}</p>}
      <a className={LINK} href={download("quality-signals", "EMAIL_UNVALIDATED")} download>Download these contacts (CSV)</a></li>
  </Rows>
    <Loaded query={held} what="the contacts held back">{data => data.total ? <TechnicalSection title={`${people(data.total)} held back for a made-up phone number`} testId="held-phones"><div className="space-y-3">
      <StaffTable aria-label="Held back for a made-up phone number"><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead><TableHead>Held back on</TableHead></TableRow></TableHeader><TableBody>{data.contacts.map(c => <TableRow key={c.id}><TableCell><Link className={LINK} href={`/dashboard/contacts/${c.id}`}>{c.name?.trim() || "Contact with no name"}</Link></TableCell><TableCell>{c.email || NOT_RECORDED}</TableCell><TableCell>{c.phone ? formatPhone(c.phone) : NOT_RECORDED}</TableCell><TableCell>{c.suppressedAt ? formatBusinessDate(c.suppressedAt) : NOT_RECORDED}</TableCell></TableRow>)}</TableBody></StaffTable>
      {data.hasMore && <p className="text-sm text-muted-foreground">These are the first {num(data.contacts.length)}. Download the list to see everyone.</p>}<a className={LINK} href="/api/admin/contacts/suppressed-fake-phones?format=csv" download>Download the list (CSV)</a></div></TechnicalSection> : null}</Loaded>
    <ConfirmDialog open={asking === "phones"} title={`Hold back ${people(fake)}?`} description="They get no automatic messages of any kind, email included, until someone allows it on the contact. Anyone already held back stays as they are." destructive confirmLabel="Hold them back" busy={phones.isPending} onClose={() => setAsking(null)} onConfirm={() => phones.mutate()} testId="dialog-hold-phones" />
    <ConfirmDialog open={asking === "emails"} title="Check email addresses?" description={most ? `${num(most)} of ${num(preview.data?.totalEligible)} addresses are worth a paid check. Each one uses one credit.` : preview.data?.dns_indeterminate ? "None can be checked right now. The CRM could not look up where these addresses receive email. Try again later." : "No address needs a paid check."} confirmLabel={most ? `Check ${plural(problem ? 0 : wanted, "email")}` : "Check emails"} disabled={!most || !!problem} busy={emails.isPending} onClose={() => setAsking(null)} onConfirm={() => emails.mutate()} testId="dialog-check-emails">
      {preview.data && <div className="space-y-4">{most > 0 && <Field id="email-check-limit" label="How many to check, at most" type="number" inputMode="numeric" min={1} max={most} value={limit} onChange={e => setLimit(e.target.value)} problem={problem} hint={preview.data.crosswalk_relevant_count ? `${num(preview.data.crosswalk_relevant_count)} of them could also help match a business.` : undefined} />}
        <ul className="space-y-0.5 text-sm text-muted-foreground"><li>Do not contact: {num(preview.data.dnc_skipped)}</li><li>Checked already: {num(preview.data.already_validated_skipped)}</li><li>Not written correctly: {num(preview.data.locally_syntax_rejected)}</li><li>Made up or throwaway: {num(preview.data.locally_placeholder_rejected + preview.data.disposable_rejected)}</li><li>The address takes no email: {num(preview.data.no_mx_authoritative)}</li><li>Could not be looked up: {num(preview.data.dns_indeterminate)}</li></ul></div>}
    </ConfirmDialog>
  </section>;
}

// ── Suggested changes ───────────────────────────────────────────────────────────────
interface Proposal { id: number; contact_id: number; contact_name?: string | null; proposal_type: string; field_name: string; current_value: string | null; proposed_value: string; confidence: number; status: string }
type Outcome = { outcome: "applied" | "stale" | "rejected" | "already_reviewed" };
const KINDS: Record<string, string> = { name_normalization: "Name", phone_normalization: "Phone", company_normalization: "Business name" };
const STATES: Record<string, string> = { pending: "Waiting for you", approved: "Changed", rejected: "Turned down", reverted: "Changed back", all: "All" };

function Suggestions({ run }: { run: FixRun }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [status, setStatus] = useState("pending");
  const [kind, setKind] = useState("all");
  const key = `${RECON}/runs/${run.id}/proposals`;
  const filters = { ...(status !== "all" ? { status } : {}), ...(kind !== "all" ? { proposalType: kind } : {}) };
  const query = useInfiniteQuery<{ proposals: Proposal[]; total: number; nextCursor: number | string | null }>({
    queryKey: [key, status, kind, run.status], initialPageParam: "",
    queryFn: async ({ pageParam }) => (await apiRequest("GET", `${key}?${new URLSearchParams({ limit: "50", ...filters, ...(pageParam ? { cursor: String(pageParam) } : {}) })}`)).json(),
    getNextPageParam: page => page.nextCursor ?? undefined,
  });
  const act = useMutation({
    mutationFn: async ({ id, what }: { id: number; what: "approve" | "reject" | "revert" }) => (await apiRequest("POST", `${RECON}/proposals/${id}/${what}`, {})).json() as Promise<Outcome>,
    onSuccess: ({ outcome }, { what }) => {
      const done = what === "reject" ? outcome === "rejected" : outcome === "applied";
      toast(done ? { title: what === "approve" ? "Change made" : what === "reject" ? "Suggestion turned down" : "Changed back" }
        : { title: outcome === "stale" ? "Nothing was changed. The contact was edited since this was suggested." : outcome === "already_reviewed" ? "Someone already answered this one." : "Nothing was changed. This suggestion is not allowed.", variant: "destructive" });
    },
    onError: error => toast({ title: requestProblem(error, "Nothing was changed. Try again."), variant: "destructive" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: [key] }),
  });
  const rows = query.data?.pages.flatMap(p => p.proposals) ?? [], total = query.data?.pages[0]?.total ?? 0;
  const pick = (id: string, label: string, value: string, options: Record<string, string>, onChange: (value: string) => void) => <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><select id={id} value={value} onChange={e => onChange(e.target.value)} className="block min-h-11 w-full rounded-md border bg-card px-3 text-base" data-testid={id}>{Object.entries(options).map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></div>;
  return <div className="space-y-4">
    <p className="text-sm">{people(Number(run.total_processed ?? 0))} checked, {plural(Number(run.total_proposed ?? 0), "change")} suggested. Nothing changes until you agree to it.</p>
    <Clusters run={run} />
    <div className="grid gap-3 sm:grid-cols-2 md:max-w-xl">{pick("select-suggestion-status", "Show", status, STATES, setStatus)}{pick("select-suggestion-kind", "Kind of change", kind, { all: "All", ...KINDS }, setKind)}</div>
    {query.isLoading ? <CrmDataState state="loading" message="Reading the suggestions…" /> : query.isError ? <CrmDataState state="unavailable" message="We could not read the suggestions. Try again." onRetry={() => void query.refetch()} />
      : !rows.length ? <Empty testId="suggestions-empty">{status === "pending" && kind === "all" ? "No suggestion is waiting for you." : "No suggestion matches. Choose something else above."}</Empty> : <div className="space-y-3"><p className="text-sm text-muted-foreground" role="status">Showing {num(rows.length)} of {num(total)}</p>
        <Rows>{rows.map(p => { const who = p.contact_name?.trim() || "Contact with no name", busy = act.isPending && act.variables?.id === p.id; return <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid={`row-suggestion-${p.id}`}>
          <div className="min-w-0 flex-1 basis-60"><p><Link className={`font-medium ${LINK}`} href={`/dashboard/contacts/${p.contact_id}`}>{who}</Link>{status === "all" && <span className="text-muted-foreground"> {STATES[p.status] ?? "Replaced by a newer one"}</span>}</p><p className="break-words">{KINDS[p.proposal_type] ?? "Detail"}: <s className="text-muted-foreground">{p.current_value || "blank"}</s> <span aria-hidden="true">to</span> <span className="font-medium">{p.proposed_value}</span></p></div>
          {p.status === "pending" && <div className="flex gap-2"><Button variant="outline" className={BUTTON} disabled={busy} aria-label={`Make this change for ${who}`} onClick={() => act.mutate({ id: p.id, what: "approve" })} data-testid={`button-approve-${p.id}`}>Make change</Button><Button variant="ghost" className={BUTTON} disabled={busy} aria-label={`Turn down this change for ${who}`} onClick={() => act.mutate({ id: p.id, what: "reject" })} data-testid={`button-reject-${p.id}`}>No, leave it</Button></div>}
          {p.status === "approved" && <Button variant="outline" className={BUTTON} disabled={busy} aria-label={`Change it back for ${who}`} onClick={() => act.mutate({ id: p.id, what: "revert" })} data-testid={`button-revert-${p.id}`}>Change it back</Button>}</li>; })}</Rows>
        {query.hasNextPage && <Button variant="outline" className={BUTTON} disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Reading…" : "Show 50 more"}</Button>}
        <p><a className={LINK} href={`${key}/export?${new URLSearchParams({ format: "csv", ...filters })}`} download>Download these suggestions (CSV)</a></p></div>}
  </div>;
}

/** Contacts that look like the same person. Read only: the answers are given in Record matching. */
function Clusters({ run }: { run: FixRun }) {
  const count = Number(run.total_clusters ?? 0);
  const query = useCrmQuery<{ clusters: Array<{ id: string; cluster_key: string; cluster_reason: string }> }>({ queryKey: [`${RECON}/runs/${run.id}/clusters?limit=30`], enabled: count > 0 });
  if (!count) return null;
  return <TechnicalSection title={plural(count, "group") + " of contacts may be the same person"} testId="census-clusters"><Loaded query={query} what="these groups">{data => <div className="space-y-2 text-sm"><ul className="space-y-1">{data.clusters.map(c => <li key={c.id}>{plainLabel(c.cluster_reason)}: <span className="break-all text-muted-foreground">{c.cluster_key}</span></li>)}</ul><Link className={LINK} href="/dashboard/identity-crosswalk">Open Record matching</Link></div>}</Loaded></TechnicalSection>;
}
