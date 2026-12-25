/**
 * Record matching (admin only, /dashboard/identity-crosswalk).
 * Compares imported business lists with contacts and shows likely matches. Nothing here changes a contact.
 */
import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDate, formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface IdentityRun {
  id: string; generation: number; rules_version: string; status: string; environment: string;
  started_at: string | null; completed_at: string | null; pause_reason: string | null; fail_reason: string | null; created_at: string;
  sunbiz_denominator: number | null; prospects_denominator: number | null; master_leads_denominator: number | null;
  sunbiz_processed: number; prospects_processed: number; master_leads_processed: number;
  explicit_link_count: number; deterministic_match_count: number; strong_candidate_count: number; ambiguous_count: number;
  source_conflict_count: number; insufficient_evidence_count: number; no_match_count: number;
}
interface Subject { id: string; source_table: string; source_id: string; source_name: string | null; candidate_count: number; existing_fk_contact_id: number | null; contact_name: string | null }
interface Candidate { id: string; candidate_type: string; candidate_id: number; candidate_name: string | null; evidence_class: string; confidence_score: number; match_tier: number; evidence: Array<{ id: string; evidence_provider: string }> | null; last_decision: string | null }
interface DuplicateCluster { contact_id: number; contact_name: string | null; source_count: number; sample_sources: string[]; last_seen_at: string }
interface VerticalCandidate { id: string; contact_id: number; contact_name: string | null; source_table: string; source_id: string; source_vertical: string | null; current_contact_vertical: string | null; conflict_state: string }

const RUNS_KEY = "/api/admin/identity-crosswalk/runs";
const RUN_STATUS: Record<string, string> = { pending: "Starting", running: "Running", paused: "Paused", completed: "Finished", cancelled: "Stopped", failed: "Did not finish", interrupted: "Interrupted" };
const SOURCE: Record<string, string> = { sunbiz_entities: "Florida business registry", prospects: "Prospects", master_leads: "Lead database" };
const MATCH: Record<string, { label: string; key: keyof IdentityRun }> = {
  EXPLICIT_LINK: { label: "Already linked", key: "explicit_link_count" },
  DETERMINISTIC_MATCH: { label: "Same details", key: "deterministic_match_count" },
  STRONG_REVIEW_CANDIDATE: { label: "Likely the same", key: "strong_candidate_count" },
  AMBIGUOUS_MATCH: { label: "More than one possible match", key: "ambiguous_count" },
  SOURCE_CONFLICT: { label: "Details disagree", key: "source_conflict_count" },
  INSUFFICIENT_EVIDENCE: { label: "Not enough to tell", key: "insufficient_evidence_count" },
};
/** The server accepts a decision only for these. */
const DECIDABLE = ["EXPLICIT_LINK", "DETERMINISTIC_MATCH", "STRONG_REVIEW_CANDIDATE"];
const DECISION: Record<string, string> = { confirm: "Same business", reject: "Not the same", defer: "Decide later" };
const INDUSTRY: Record<string, string> = { agree: "Same industry", proposed_upgrade: "Can fill in the industry", proposed_change: "Suggests a different industry", resolver_null: "Industry not recognized", no_source_vertical: "List has no industry" };
const recordLink = "inline-flex min-h-6 items-center break-words text-primary underline underline-offset-4 max-md:min-h-11";
const ContactLink = ({ id, name }: { id: number; name: string | null }) => <Link href={`/dashboard/contacts/${id}`} className={recordLink}>{name ?? `Contact ${id}`}</Link>;
const sourceLabel = (table: string) => SOURCE[table] ?? plainLabel(table);

function usePager() {
  const [trail, setTrail] = useState<string[]>([]);
  return { cursor: trail.at(-1) ?? null, page: trail.length + 1, reset: () => setTrail([]), next: (cursor: string) => setTrail((all) => [...all, cursor]), back: () => setTrail((all) => all.slice(0, -1)) };
}

function ResultList({ query, count, empty, pager, nextCursor, children }: { query: { isLoading: boolean; isError: boolean; refetch: () => unknown }; count: number; empty: string; pager: ReturnType<typeof usePager>; nextCursor?: string | null; children: ReactNode }) {
  if (query.isLoading) return <CrmDataState state="loading" message="Loading matches…" />;
  if (query.isError) return <CrmDataState state="unavailable" message="Matches could not be read. Try again." onRetry={() => void query.refetch()} />;
  return <div className="space-y-3">
    {count === 0 ? <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">{empty}</p> : <ul className="divide-y rounded-lg border bg-card">{children}</ul>}
    {(pager.page > 1 || nextCursor) && <div className="flex items-center gap-3">
      <Button variant="outline" className="min-h-11" disabled={pager.page === 1} onClick={pager.back}>Previous</Button>
      <Button variant="outline" className="min-h-11" disabled={!nextCursor} onClick={() => nextCursor && pager.next(nextCursor)}>Next</Button>
      <span className="text-sm text-muted-foreground">Page {pager.page}</span>
    </div>}
  </div>;
}

function FilterSelect({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void }) {
  return <div className="max-w-xs space-y-1">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange}><SelectTrigger id={id} className="min-h-11"><SelectValue /></SelectTrigger>
      <SelectContent>{[["all", "All"] as [string, string], ...options].map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select>
  </div>;
}

function Candidates({ subject }: { subject: Subject }) {
  const { toast } = useToast();
  const key = `/api/admin/identity-crosswalk/subjects/${subject.id}/candidates`;
  const query = useCrmQuery<{ candidates: Candidate[] }>({ queryKey: [key] });
  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: string }) => (await apiRequest("POST", `/api/admin/identity-crosswalk/candidates/${id}/decide`, { decision, target_type: "identity_candidate" })).json(),
    onSuccess: (_data, { decision }) => { toast({ title: `Saved: ${DECISION[decision]}`, description: "The contact was not changed." }); queryClient.invalidateQueries({ queryKey: [key] }); },
    onError: (error: Error) => toast({ title: "Your answer was not saved", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });
  if (query.isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading possible matches…</p>;
  if (query.isError) return <CrmDataState state="unavailable" message="Possible matches could not be read. Try again." onRetry={() => void query.refetch()} />;
  const candidates = query.data?.candidates ?? [];
  if (!candidates.length) return <p className="text-sm text-muted-foreground">No possible matches.</p>;
  return <ul className="space-y-4">{candidates.map((c) => <li key={c.id} className="space-y-2 border-l-2 pl-3 text-sm">
    <p>{c.candidate_type === "contact" ? <ContactLink id={c.candidate_id} name={c.candidate_name} /> : `Company ${c.candidate_id}`}<br />
      {MATCH[c.evidence_class]?.label ?? plainLabel(c.evidence_class)}{c.evidence?.length ? `, based on ${[...new Set(c.evidence.map((e) => plainLabel(e.evidence_provider).toLowerCase()))].join(", ")}` : ""}</p>
    {DECIDABLE.includes(c.evidence_class) ? <>
      {c.last_decision && <p className="text-muted-foreground">Answered: {DECISION[c.last_decision] ?? plainLabel(c.last_decision)}</p>}
      <div className="flex flex-wrap gap-2">{Object.entries(DECISION).filter(([decision]) => decision !== c.last_decision).map(([decision, label]) => <Button key={decision} variant="outline" className="min-h-11" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, decision })}>{label}</Button>)}</div>
    </> : <p className="text-muted-foreground">There is not enough to decide here. Open the contact and compare by hand.</p>}
  </li>)}</ul>;
}

function SubjectsPanel({ run }: { run: IdentityRun }) {
  const pager = usePager();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const params = new URLSearchParams({ limit: "30", run_id: run.id });
  if (pager.cursor) params.set("cursor", pager.cursor);
  if (filter !== "all") params.set("evidence_class", filter);
  const query = useCrmQuery<{ subjects: Subject[]; nextCursor: string | null }>({ queryKey: [`/api/admin/identity-crosswalk/subjects?${params}`] });
  const subjects = query.data?.subjects ?? [];
  return <div className="space-y-3">
    <FilterSelect id="match-filter" label="Kind of match" value={filter} onChange={(value) => { setFilter(value); pager.reset(); }} options={Object.entries(MATCH).map(([key, { label }]) => [key, label])} />
    <ResultList query={query} count={subjects.length} pager={pager} nextCursor={query.data?.nextCursor} empty={filter === "all" ? "This scan found no records to compare." : "No records of this kind in this scan."}>
      {subjects.map((s) => <li key={s.id} className="space-y-3 px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="min-w-0 flex-1 basis-60">
            <p className="break-words font-medium">{s.source_name ?? `Record ${s.source_id}`}</p>
            <p className="text-muted-foreground">{sourceLabel(s.source_table)}{s.existing_fk_contact_id && <>. Linked to <ContactLink id={s.existing_fk_contact_id} name={s.contact_name} /></>}</p>
          </div>
          {s.candidate_count > 0 ? <Button variant="outline" className="min-h-11" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? "Hide matches" : `See ${plural(s.candidate_count, "match", "matches")}`}</Button> : <span className="text-muted-foreground">No match</span>}
        </div>
        {open === s.id && <Candidates subject={s} />}
      </li>)}
    </ResultList>
  </div>;
}

function IndustriesPanel({ run }: { run: IdentityRun }) {
  const pager = usePager();
  const [filter, setFilter] = useState("all");
  const params = new URLSearchParams({ limit: "30", run_id: run.id });
  if (pager.cursor) params.set("cursor", pager.cursor);
  if (filter !== "all") params.set("conflict_state", filter);
  const query = useCrmQuery<{ candidates: VerticalCandidate[]; nextCursor: string | null }>({ queryKey: [`/api/admin/identity-crosswalk/vertical-candidates?${params}`] });
  const rows = query.data?.candidates ?? [];
  return <div className="space-y-3">
    <FilterSelect id="industry-filter" label="Result" value={filter} onChange={(value) => { setFilter(value); pager.reset(); }} options={Object.entries(INDUSTRY)} />
    <ResultList query={query} count={rows.length} pager={pager} nextCursor={query.data?.nextCursor} empty="No industries to compare in this scan.">
      {rows.map((row) => <li key={row.id} className="px-4 py-3 text-sm">
        <ContactLink id={row.contact_id} name={row.contact_name} />
        <p>{INDUSTRY[row.conflict_state] ?? plainLabel(row.conflict_state)}</p>
        <p className="text-muted-foreground">Contact: {row.current_contact_vertical ? plainLabel(row.current_contact_vertical) : NOT_RECORDED}. {sourceLabel(row.source_table)}: {row.source_vertical ? plainLabel(row.source_vertical) : NOT_RECORDED}.</p>
      </li>)}
    </ResultList>
  </div>;
}

function DuplicatesPanel({ run }: { run: IdentityRun }) {
  const pager = usePager();
  const params = new URLSearchParams({ limit: "30" });
  if (pager.cursor) params.set("cursor", pager.cursor);
  const query = useCrmQuery<{ clusters: DuplicateCluster[]; nextCursor: string | null }>({ queryKey: [`${RUNS_KEY}/${run.id}/clusters?${params}`] });
  const rows = query.data?.clusters ?? [];
  return <div className="space-y-3">
    <p className="max-w-prose text-sm text-muted-foreground">Contacts that several imported records point to, but whose details disagree. Open the contact to see which is right.</p>
    <ResultList query={query} count={rows.length} pager={pager} nextCursor={query.data?.nextCursor} empty="No contacts with conflicting records in this scan.">
      {rows.map((row) => <li key={row.contact_id} className="px-4 py-3 text-sm">
        <ContactLink id={row.contact_id} name={row.contact_name} />
        <p className="text-muted-foreground">{plural(row.source_count, "record")} from {[...new Set(row.sample_sources.map((s) => sourceLabel(s.split(":")[0])))].join(", ")}. Last seen {formatBusinessDate(row.last_seen_at)}.</p>
      </li>)}
    </ResultList>
  </div>;
}

function RunSummary({ run, busy, onAction }: { run: IdentityRun; busy: boolean; onAction: (action: "pause" | "resume" | "cancel") => void }) {
  const total = (run.sunbiz_denominator ?? 0) + (run.prospects_denominator ?? 0) + (run.master_leads_denominator ?? 0);
  const done = run.sunbiz_processed + run.prospects_processed + run.master_leads_processed;
  const review = run.deterministic_match_count + run.strong_candidate_count;
  const unfinished = ["pending", "running", "paused", "interrupted"].includes(run.status);
  return <section className="space-y-3 rounded-lg border bg-card p-4 text-sm" aria-label="Scan result">
    <div>
      <h2 className="text-base font-semibold">{run.status === "completed" ? review ? `${plural(review, "likely match", "likely matches")} to review` : "No likely matches to review" : `${RUN_STATUS[run.status] ?? plainLabel(run.status)}: ${done.toLocaleString()} of ${plural(total, "record")} compared`}</h2>
      <p className="text-muted-foreground">Scan #{run.generation}, {run.completed_at ? `finished ${formatBusinessDateTime(run.completed_at)}` : `started ${formatBusinessDateTime(run.started_at ?? run.created_at)}`}</p>
    </div>
    {run.status === "failed" && <p>The scan stopped because of a problem. Start a new one. If it stops again, send your developer the technical details below.</p>}
    {run.status === "interrupted" && <p>The scan was cut off, usually by an update. Stop it, then start a new one.</p>}
    {unfinished && <div className="flex flex-wrap gap-2">
      {run.status === "running" && <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => onAction("pause")}>Pause</Button>}
      {run.status === "paused" && <Button className="min-h-11" disabled={busy} onClick={() => onAction("resume")}>Resume</Button>}
      <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => onAction("cancel")}>Stop scan</Button>
    </div>}
    <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">{Object.values(MATCH).map(({ label, key }) => <li key={key} className="flex justify-between gap-4"><span>{label}</span><span className="tabular-nums">{Number(run[key]).toLocaleString()}</span></li>)}
      <li className="flex justify-between gap-4"><span>No match</span><span className="tabular-nums">{run.no_match_count.toLocaleString()}</span></li></ul>
  </section>;
}

const PANELS = [["subjects", "Matches"], ["industries", "Industries"], ["duplicates", "Conflicts"]] as const;

export default function IdentityCrosswalk() {
  const { toast } = useToast();
  const [panel, setPanel] = useState<string>("subjects");
  const [chosen, setChosen] = useState<string | null>(null);
  const [asking, setAsking] = useState<"start" | "cancel" | null>(null);
  const [problem, setProblem] = useState("");
  const query = useCrmQuery<{ runs: IdentityRun[] }>({ queryKey: [RUNS_KEY], refetchInterval: 8_000 });
  const runs = query.data?.runs ?? [];
  const active = runs.find((r) => ["pending", "running", "paused"].includes(r.status)) ?? null;
  const run = runs.find((r) => r.id === chosen) ?? active ?? runs[0] ?? null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: [RUNS_KEY] });

  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", RUNS_KEY, {})).json() as Promise<{ runId: string; generation: number }>,
    onSuccess: (data) => { setAsking(null); setChosen(data.runId); refresh(); toast({ title: "Scan started", description: "This page updates as it goes." }); },
    onError: (error: Error) => setProblem(requestProblem(error, "The scan did not start. Try again.")),
  });
  const control = useMutation({
    mutationFn: async ({ runId, action }: { runId: string; action: "pause" | "resume" | "cancel" }) => { await apiRequest("POST", `${RUNS_KEY}/${runId}/${action}`, {}); },
    onSuccess: (_data, { action }) => { setAsking(null); refresh(); toast({ title: { pause: "Scan paused", resume: "Scan resumed", cancel: "Scan stopped" }[action] }); },
    onError: (error: Error, { action }) => { const text = requestProblem(error, "Try again."); if (action === "cancel") setProblem(text); else toast({ title: `The scan was not ${action}d`, description: text, variant: "destructive" }); },
  });

  return (
    <CrmPage className="space-y-6">
      <CrmPageHeader title="Record matching" description="Compares imported business lists with your contacts and shows which look like the same business. It never changes a contact."
        primaryAction={!active && !query.isLoading && !query.isError && <Button onClick={() => { setProblem(""); setAsking("start"); }}>{runs.length ? "Start a new scan" : "Start a scan"}</Button>} />

      {query.isLoading ? <CrmDataState state="loading" message="Loading scans…" />
        : query.isError ? <CrmDataState state="unavailable" message="Scans could not be read. Try again." onRetry={() => void query.refetch()} />
        : !run ? <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">No scans yet. Start one to compare the Florida business registry, prospects and the lead database with your contacts.</p>
        : <>
          {runs.length > 1 && <div className="max-w-xs space-y-1"><Label htmlFor="choose-scan">Scan</Label>
            <Select value={run.id} onValueChange={setChosen}><SelectTrigger id="choose-scan" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>{runs.map((r) => <SelectItem key={r.id} value={r.id}>{`Scan #${r.generation}, ${formatBusinessDate(r.created_at)}, ${(RUN_STATUS[r.status] ?? plainLabel(r.status)).toLowerCase()}`}</SelectItem>)}</SelectContent></Select></div>}
          <RunSummary run={run} busy={control.isPending} onAction={(action) => { if (action === "cancel") { setProblem(""); setAsking("cancel"); } else control.mutate({ runId: run.id, action }); }} />
          <Tabs value={panel} onValueChange={setPanel} className="space-y-4">
            <ViewSelect label="Choose what to review" value={panel} onChange={setPanel} options={PANELS.map(([value, label]) => ({ value, label }))} testId="select-matching-view" />
            <div className="hidden md:block"><TabsList>{PANELS.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}</TabsList></div>
            <TabsContent value="subjects"><SubjectsPanel key={run.id} run={run} /></TabsContent>
            <TabsContent value="industries"><IndustriesPanel key={run.id} run={run} /></TabsContent>
            <TabsContent value="duplicates"><DuplicatesPanel key={run.id} run={run} /></TabsContent>
          </Tabs>
          <TechnicalSection>
            <dl className="space-y-2 text-sm">
              <div><dt className="font-medium">How answers are used</dt><dd className="text-muted-foreground">This is Gen-1: answers are saved as notes only. Changing contacts from them needs Gen-2, which is not turned on. Email addresses and phone numbers are compared in scrambled form and are not copied here.</dd></div>
              {[["Florida business registry", run.sunbiz_processed, run.sunbiz_denominator], ["Prospects", run.prospects_processed, run.prospects_denominator], ["Lead database", run.master_leads_processed, run.master_leads_denominator]].map(([label, done, total]) => <div key={String(label)}><dt className="inline font-medium">{label}: </dt><dd className="inline">{Number(done).toLocaleString()} of {total == null ? NOT_RECORDED.toLowerCase() : Number(total).toLocaleString()} compared</dd></div>)}
              {run.pause_reason && <div><dt className="inline font-medium">Paused because: </dt><dd className="inline break-words">{run.pause_reason}</dd></div>}
              {run.fail_reason && <div><dt className="inline font-medium">Stopped because: </dt><dd className="inline break-words">{run.fail_reason}</dd></div>}
              <div><dt className="inline font-medium">Scan reference: </dt><dd className="inline break-all">{run.id}, {run.environment}, rules {run.rules_version}</dd></div>
            </dl>
          </TechnicalSection>
        </>}

      <ConfirmDialog open={asking === "start"} title="Start a scan?" description="It compares every imported record with your contacts, which can take a while. You can pause or stop it. No contact is changed and nothing is sent."
        confirmLabel="Start scan" busy={start.isPending} problem={problem} onClose={() => setAsking(null)} onConfirm={() => start.mutate()} testId="dialog-start-scan" />
      <ConfirmDialog open={asking === "cancel"} title="Stop this scan?" description="Matches found so far stay here. A stopped scan cannot be continued; you would start a new one."
        confirmLabel="Stop scan" cancelLabel="Keep scanning" destructive busy={control.isPending} problem={problem} onClose={() => setAsking(null)} onConfirm={() => run && control.mutate({ runId: run.id, action: "cancel" })} testId="dialog-stop-scan" />
    </CrmPage>
  );
}
