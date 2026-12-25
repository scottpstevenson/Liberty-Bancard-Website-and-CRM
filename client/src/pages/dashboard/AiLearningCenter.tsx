import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDate, NOT_RECORDED, plural } from "@shared/crm-format";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, Loaded, Rows, read } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface Stats {
  decisions: { totalDecisions: number; overriddenDecisions: number; highConfidenceCount: number; mediumConfidenceCount: number; lowConfidenceCount: number; byDecisionType: Record<string, { total: number; overridden: number }> };
  corrections: { totalCorrections: number };
}
interface Correction { id: number; decisionType: string; originalValue: unknown; correctedValue: unknown; correctionReason: string | null; correctedBy: string | null; createdAt: string }
interface PromptVersion { id: number; promptKey: string; version: string; modelId: string | null; deployedBy: string | null; effectiveTo: string | null; notes: string | null; createdAt: string }
interface GoldenExample { id: number; decisionType: string; label: string | null; createdBy: string | null; createdAt: string }

const PERIODS: Array<[string, string]> = [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]];
const JOBS: Record<string, string> = { nba: "What to do next", intent_classification: "What a reply means", lead_score: "Lead score" };
const job = (type: string) => JOBS[type] ?? plainLabel(type);
const num = (n: number) => n.toLocaleString("en-US");
/** An answer is text, a number or a small record. Show it as words, never as raw code. */
const answer = (value: unknown): string => value === null || value === undefined || value === "" ? NOT_RECORDED : typeof value === "object" ? Object.entries(value).map(([k, v]) => `${plainLabel(k)}: ${typeof v === "object" ? JSON.stringify(v) : plainLabel(String(v))}`).join(", ") : plainLabel(String(value));
const PROMPTS = "/api/ai-memory/prompt-versions", EXAMPLES = "/api/ai-memory/golden-examples";

export default function AiLearningCenter() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("7");
  const stats = useCrmQuery<Stats>({ queryKey: ["/api/ai-memory/stats", period], queryFn: read(`/api/ai-memory/stats?days=${period}`) });
  const corrections = useCrmQuery<{ corrections: Correction[] }>({ queryKey: ["/api/ai-memory/corrections"] });
  return <div className="space-y-8" data-testid="page-ai-learning-center">
    <section aria-label="How the AI is doing" className="space-y-4">
      <Heading title="How the AI is doing" action={<div className="flex flex-wrap items-end gap-2"><div className="space-y-1.5"><Label htmlFor="ai-period">Show</Label><select id="ai-period" value={period} onChange={e => setPeriod(e.target.value)} className="block min-h-11 rounded-md border bg-card px-3 text-base" data-testid="select-period">{PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><Button variant="outline" className={BUTTON} disabled={stats.isFetching} onClick={() => { void stats.refetch(); void corrections.refetch(); }} data-testid="btn-refresh-stats">Refresh</Button></div>}>How often a person changed what the AI suggested.</Heading>
      <Loaded query={stats} what="the AI results">{({ decisions: d, corrections: c }) => {
        const types = Object.entries(d.byDecisionType).sort((a, b) => b[1].total - a[1].total);
        return !d.totalDecisions ? <Empty testId="ai-empty">The AI suggested nothing in this time. Choose a longer time above.</Empty> : <div className="space-y-6">
          <Figures items={[{ label: "Suggestions", value: num(d.totalDecisions), testId: "text-total-decisions" }, { label: "Changed by a person", value: `${Math.round((d.overriddenDecisions / d.totalDecisions) * 100)}%`, note: `${num(d.overriddenDecisions)} of ${num(d.totalDecisions)}`, testId: "text-override-rate" }, { label: "Corrections written down", value: num(c.totalCorrections), testId: "text-corrections" }]} />
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-label="By kind" className="space-y-2"><h3 className="font-semibold">What it suggested</h3><Rows>{types.map(([type, { total, overridden }]) => <li key={type} className="flex justify-between gap-4 px-4 py-2.5"><span className="min-w-0 break-words">{job(type)}</span><span className="shrink-0 text-right tabular-nums">{num(total)}<span className="text-muted-foreground">, {num(overridden)} changed</span></span></li>)}</Rows></section>
            <section aria-label="How sure it was" className="space-y-2"><h3 className="font-semibold">How sure it was</h3><Rows>{([["Very sure", d.highConfidenceCount], ["Fairly sure", d.mediumConfidenceCount], ["Not sure", d.lowConfidenceCount]] as const).map(([label, n]) => <li key={label} className="flex justify-between gap-4 px-4 py-2.5"><span>{label}</span><span className="tabular-nums">{num(n)}<span className="text-muted-foreground">, {Math.round((n / d.totalDecisions) * 100)}%</span></span></li>)}</Rows></section>
          </div></div>;
      }}</Loaded>
    </section>
    <section aria-label="Corrections" className="space-y-3"><Heading title="Corrections">What a person wrote down when the AI was wrong.</Heading>
      <Loaded query={corrections} what="the corrections">{({ corrections: rows }) => !rows.length ? <Empty>No correction has been written down yet.</Empty> : <Rows>{rows.slice(0, 20).map(r => <li key={r.id} className="space-y-0.5 px-4 py-2.5" data-testid={`correction-row-${r.id}`}><p className="font-medium">{job(r.decisionType)}</p><p className="break-words"><s className="text-muted-foreground">{answer(r.originalValue)}</s> to {answer(r.correctedValue)}</p>{r.correctionReason && <p className="break-words">{plainLabel(r.correctionReason)}</p>}<p className="text-muted-foreground">{r.correctedBy || "Person not recorded"}, {formatBusinessDate(r.createdAt)}</p></li>)}</Rows>}</Loaded>
    </section>
    <TechnicalSection title="For your developer" hint="instructions and example answers" testId="ai-developer"><p className="text-sm">A record for the person who looks after the AI. Saving here does not change what the AI says.</p>
      <Prompts canAdd={user?.role === "admin"} /><Examples canAdd={user?.role === "admin"} /></TechnicalSection>
  </div>;
}

/** One list with one form that opens above it. Used by both records below. */
function Shelf<T>({ title, query, what, empty, canAdd, addLabel, addTestId, form, row }: { title: string; query: Parameters<typeof Loaded<T>>[0]["query"]; what: string; empty: string; canAdd: boolean; addLabel: string; addTestId: string; form: (close: () => void) => ReactNode; row: (data: T) => ReactNode[] }) {
  const [adding, setAdding] = useState(false);
  return <section aria-label={title} className="space-y-3"><Heading title={title} action={canAdd && !adding ? <Button variant="outline" className={BUTTON} onClick={() => setAdding(true)} data-testid={addTestId}>{addLabel}</Button> : undefined} />
    {adding && form(() => setAdding(false))}<Loaded query={query} what={what}>{data => { const rows = row(data); return rows.length ? <Rows>{rows}</Rows> : <Empty>{empty}</Empty>; }}</Loaded></section>;
}
function useSave(url: string, done: string, close: () => void) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({ mutationFn: (body: object) => apiRequest("POST", url, body), onSuccess: () => { toast({ title: done }); void qc.invalidateQueries({ queryKey: [url] }); close(); }, onError: error => toast({ title: requestProblem(error, "It was not saved. Try again."), variant: "destructive" }) });
}
function Long({ id, label, value, onChange, problem, hint, testId }: { id: string; label: string; value: string; onChange: (value: string) => void; problem?: string; hint?: string; testId: string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Textarea id={id} className="min-h-28 text-base" value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!problem} aria-describedby={problem || hint ? `${id}-note` : undefined} data-testid={testId} />{(problem || hint) && <p id={`${id}-note`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{problem || hint}</p>}</div>;
}
const Actions = ({ label, busy, close, testId }: { label: string; busy: boolean; close: () => void; testId: string }) => <div className="flex flex-wrap gap-2"><Button type="submit" className={BUTTON} disabled={busy} data-testid={testId}>{busy ? "Saving…" : label}</Button><Button type="button" variant="ghost" className={BUTTON} disabled={busy} onClick={close}>Cancel</Button></div>;

function Prompts({ canAdd }: { canAdd: boolean }) {
  const query = useCrmQuery<{ versions: PromptVersion[] }>({ queryKey: [PROMPTS] });
  return <Shelf title="Instructions the AI was given" query={query} what="the instructions" empty="No instructions have been recorded yet." canAdd={canAdd} addLabel="Record instructions" addTestId="btn-add-prompt-version" form={close => <PromptForm close={close} />}
    row={data => data.versions.slice(0, 20).map(v => <li key={v.id} className="px-4 py-2.5" data-testid={`prompt-row-${v.id}`}><p className="break-words font-medium">{plainLabel(v.promptKey)}, version {v.version}{v.effectiveTo && <span className="font-normal text-muted-foreground"> (old)</span>}</p>{v.notes && <p className="break-words">{v.notes}</p>}<p className="break-words text-muted-foreground">{[v.modelId, v.deployedBy, formatBusinessDate(v.createdAt)].filter(Boolean).join(", ")}</p></li>)} />;
}
function PromptForm({ close }: { close: () => void }) {
  const [d, setD] = useState({ promptKey: "", version: "1.0.0", promptText: "", modelId: "", notes: "" });
  const [tried, setTried] = useState(false);
  const save = useSave(PROMPTS, "Instructions recorded", close);
  const need = (value: string, text: string) => (tried && !value.trim() ? text : "");
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (d.promptKey.trim() && d.version.trim() && d.promptText.trim()) save.mutate({ ...d, modelId: d.modelId || null, notes: d.notes || null }); };
  return <form className="max-w-2xl space-y-4" onSubmit={submit} data-testid="form-add-prompt"><div className="grid gap-4 sm:grid-cols-2">
    <Field id="prompt-key" label="What it is for" value={d.promptKey} onChange={e => setD({ ...d, promptKey: e.target.value })} problem={need(d.promptKey, "Say what it is for.")} data-testid="input-prompt-key" /><Field id="prompt-version" label="Version" value={d.version} onChange={e => setD({ ...d, version: e.target.value })} problem={need(d.version, "Enter a version, such as 1.0.0.")} data-testid="input-prompt-version" />
    <Field id="prompt-model" label="AI model (optional)" value={d.modelId} onChange={e => setD({ ...d, modelId: e.target.value })} data-testid="input-prompt-model" /><Field id="prompt-notes" label="Notes (optional)" value={d.notes} onChange={e => setD({ ...d, notes: e.target.value })} data-testid="input-prompt-notes" /></div>
    <Long id="prompt-text" label="Instructions" value={d.promptText} onChange={promptText => setD({ ...d, promptText })} problem={need(d.promptText, "Paste the instructions.")} testId="input-prompt-text" /><Actions label="Record instructions" busy={save.isPending} close={close} testId="btn-save-prompt" /></form>;
}

function Examples({ canAdd }: { canAdd: boolean }) {
  const query = useCrmQuery<{ examples: GoldenExample[] }>({ queryKey: [EXAMPLES] });
  return <Shelf title={`Example answers${query.data?.examples.length ? ` (${plural(query.data.examples.length, "example")})` : ""}`} query={query} what="the examples" empty="No example yet. Add a question with its right answer." canAdd={canAdd} addLabel="Add an example" addTestId="btn-add-golden" form={close => <ExampleForm close={close} />}
    row={data => data.examples.slice(0, 20).map(x => <li key={x.id} className="px-4 py-2.5" data-testid={`golden-row-${x.id}`}><p className="break-words font-medium">{x.label || job(x.decisionType)}</p><p className="break-words text-muted-foreground">{[x.label ? job(x.decisionType) : null, x.createdBy, formatBusinessDate(x.createdAt)].filter(Boolean).join(", ")}</p></li>)} />;
}
function ExampleForm({ close }: { close: () => void }) {
  const [d, setD] = useState({ decisionType: "", label: "", inputSnapshot: "", expectedOutput: "" });
  const [tried, setTried] = useState(false);
  const save = useSave(EXAMPLES, "Example added", close);
  const need = (value: string, text: string) => (tried && !value.trim() ? text : "");
  const parse = (value: string): unknown => { try { return JSON.parse(value); } catch { return value; } };
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (d.decisionType.trim() && d.inputSnapshot.trim() && d.expectedOutput.trim()) save.mutate({ decisionType: d.decisionType.trim(), label: d.label.trim() || null, inputSnapshot: parse(d.inputSnapshot), expectedOutput: parse(d.expectedOutput) }); };
  return <form className="max-w-2xl space-y-4" onSubmit={submit} data-testid="form-add-golden"><div className="grid gap-4 sm:grid-cols-2">
    <Field id="golden-type" label="What the AI has to decide" value={d.decisionType} onChange={e => setD({ ...d, decisionType: e.target.value })} problem={need(d.decisionType, "Say what the AI has to decide.")} data-testid="input-golden-type" /><Field id="golden-label" label="Name (optional)" value={d.label} onChange={e => setD({ ...d, label: e.target.value })} data-testid="input-golden-label" /></div>
    <Long id="golden-input" label="What the AI is shown" value={d.inputSnapshot} onChange={inputSnapshot => setD({ ...d, inputSnapshot })} problem={need(d.inputSnapshot, "Enter what the AI is shown.")} hint="For example: Not interested right now." testId="input-golden-input" /><Long id="golden-output" label="The right answer" value={d.expectedOutput} onChange={expectedOutput => setD({ ...d, expectedOutput })} problem={need(d.expectedOutput, "Enter the right answer.")} testId="input-golden-output" />
    <Actions label="Add example" busy={save.isPending} close={close} testId="btn-save-golden" /></form>;
}
