import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { z } from "zod";
import { formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { phase7DesignSchema } from "@shared/phase7-experiment";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { FinalEmailPreview, type FinalMessagePreview } from "@/components/dashboard/MessageFinalPreview";
import { StaffTable } from "@/components/crm/StaffTable";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, LINK, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { Phase7CopyInventory, type ReviewCopyDraft } from "./Phase7CopyInventory";

const experiment = z.object({
  id: z.string().uuid(), key: z.string(), state: z.string(), revision: z.number().int().positive(), phase7_design: phase7DesignSchema.nullable(),
  started_at: z.string().nullable(), collection_ends_at: z.string().nullable(), maturity_ends_at: z.string().nullable(), decision: z.string().nullable(),
}).passthrough();
const detail = experiment.extend({
  evaluations: z.array(z.object({ id: z.string().uuid(), snapshot: z.object({
    recommendation: z.enum(["winner_a", "winner_b", "inconclusive"]), A: z.object({ n: z.number(), success: z.number() }), B: z.object({ n: z.number(), success: z.number() }),
    pValue: z.number(), adjustedAlpha: z.number(), difference: z.number(), effectInterval: z.array(z.number()), imbalance: z.boolean(),
  }).passthrough() })),
  measurementStatus: z.string(),
  telemetry: z.object({ status: z.string(), reason: z.string(), graceEndsAt: z.string().optional() }),
  progress: z.array(z.object({ arm: z.enum(["A", "B"]), allocated: z.number(), exposed: z.number(), qualified: z.number() })),
  receipts: z.array(z.object({ id: z.string().uuid(), provider_message_id: z.string(), kind: z.string(), reason: z.string(), occurred_at: z.string().nullable(), classification: z.string().nullable() })),
});
type Detail = z.infer<typeof detail>;
const feedbackStatus = z.object({ ready: z.boolean(), reason: z.string(), measurementEnabled: z.boolean(), observedAt: z.string().nullable() });
type Previews = { previews?: Record<string, { ok: boolean; final: FinalMessagePreview | null; error?: { code: string } }> };

const LIST = "/api/admin/cro07/experiments";
const STATES: Record<string, string> = {
  draft_design: "Draft", frozen_design: "Locked, not started", collecting: "Running", ready_for_review: "Finished, needs your decision", decided: "Finished",
  cancelled: "Stopped", revoked: "Stopped", stopped_guardrail: "Stopped by a safety limit",
};
const RESULT: Record<string, string> = { winner_a: "Subject line A did better", winner_b: "Subject line B did better", inconclusive: "No clear winner", stopped_guardrail: "Stopped by a safety limit" };
const LIMITS: Record<string, string> = { hard_bounce: "Emails that bounce", complaint: "Spam complaints", opt_out: "People who opt out" };
const load = <T,>(url: string, schema: z.ZodType<T>) => async ({ signal }: { signal: AbortSignal }) => schema.parse(await (await apiRequest("GET", url, undefined, undefined, signal)).json());
const rate = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;

type Command = { op: "draft" | "freeze" | "evaluate" | "stop" | "decide" | "qualify-reply"; extra?: Record<string, unknown> };
const DONE: Record<Command["op"], string> = { draft: "Draft saved", freeze: "Test locked", evaluate: "Result worked out", stop: "Test stopped", decide: "Result accepted", "qualify-reply": "Reply saved" };

/** Two subject lines, one email. Nothing on this page enrols a contact, approves wording or sends: those happen elsewhere and are asked for separately. */
export default function GovernedExperiments() {
  const { user } = useAuth();
  const { toast } = useToast();
  const search = useSearch(), [, navigate] = useLocation();
  const asked = [...new Set(new URLSearchParams(search).getAll("outreachExperiment"))];
  const valid = asked.length <= 1 && (!asked.length || z.string().uuid().safeParse(asked[0]).success), selected = valid ? asked[0] ?? null : null, admin = user?.role === "admin";
  const choose = (id: string) => {
    const p = new URLSearchParams(search);
    p.set("tab", "outreach-analytics"); p.set("outreachView", "ab-testing"); p.set("outreachExperiment", id);
    navigate("/dashboard/reporting?" + p.toString() + window.location.hash);
  };
  const [draft, setDraft] = useState<ReviewCopyDraft | null>(null);
  const list = useCrmQuery({ queryKey: [LIST], queryFn: load(LIST, z.array(experiment)) });
  const feedback = useCrmQuery({ queryKey: ["/api/admin/cro07/phase7/feedback-status"], enabled: admin, queryFn: load("/api/admin/cro07/phase7/feedback-status", feedbackStatus) });
  const current = useCrmQuery({ queryKey: [LIST, selected], enabled: !!selected, queryFn: load(`${LIST}/${selected}`, detail) });
  const mutation = useMutation({
    mutationFn: async ({ op, extra }: Command) => {
      if (!user?.id || !user.accountVersion) throw new Error("Refresh the page, then try again.");
      const body = { commandId: crypto.randomUUID(), expectedActorId: user.id, expectedAccountVersion: user.accountVersion, expectedVersion: op === "draft" ? 1 : current.data?.revision ?? 1, ...extra };
      return (await apiRequest("POST", op === "draft" ? "/api/admin/cro07/phase7/drafts" : `${LIST}/${selected}/${op}`, body)).json() as Promise<{ state?: string; experiment?: { id: string } }>;
    },
    onSuccess: (result, { op }) => {
      toast({ title: result.state === "insufficient_data" ? "Too early to tell. No winner was picked." : DONE[op] });
      if (result.experiment && op === "draft") { setDraft(null); choose(result.experiment.id); }
    },
    onError: error => toast({ title: requestProblem(error, "Nothing was changed. It may have been updated by someone else. Check it, then try again."), variant: "destructive" }),
    onSettled: () => { void list.refetch(); if (selected) void current.refetch(); },
  });
  return <section className="min-w-0 space-y-8" aria-label="Subject line tests">
    <section className="space-y-3" aria-label="Tests"><Heading title="Subject line tests" action={<Button variant="outline" className={BUTTON} data-testid="button-refresh-ab" onClick={() => { void list.refetch(); if (admin) void feedback.refetch(); if (selected) void current.refetch(); }}>Refresh</Button>}>Send the same email with two subject lines and see which brings more good replies. Opens and clicks do not count. Nothing is sent from this page.</Heading>
      {!valid && <CrmDataState state="conflict" message="That test link is not right. Choose a test below." />}
      {admin && feedback.data && !feedback.data.ready && <p role="status" className="text-sm" data-testid="text-feedback-status">Results cannot be measured yet: the CRM is not receiving delivery reports from the email service.</p>}
      {admin && feedback.isError && <p role="status" className="text-sm" data-testid="text-feedback-status">We could not check whether results can be measured. Press Refresh to try again.</p>}
      <Loaded query={list} what="the tests">{rows => rows.length === 0 ? <Empty testId="ab-empty">No test yet.{admin ? " Pick a sequence below to draft one." : " An admin can draft one here."}</Empty>
        : <Rows>{rows.map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5"><p className="min-w-0 flex-1 basis-52"><span className="block break-words font-medium">{x.key}</span><span className="block text-muted-foreground">{x.phase7_design ? STATES[x.state] ?? plainLabel(x.state) : "Old test, kept for the record"}</span></p><Button variant="outline" className={BUTTON} aria-pressed={selected === x.id} aria-label={`Open ${x.key}`} onClick={() => choose(x.id)}>{selected === x.id ? "Open below" : "Open"}</Button></li>)}</Rows>}</Loaded>
    </section>
    {selected && <Loaded query={current} what="this test">{e => <TestDetail key={e.id} e={e} admin={admin} busy={mutation.isPending} run={command => mutation.mutateAsync(command)} />}</Loaded>}
    {admin && <><Phase7CopyInventory onSelect={setDraft} />{draft && <DraftForm key={draft.key} initial={draft} busy={mutation.isPending} onCancel={() => setDraft(null)} onSave={extra => mutation.mutate({ op: "draft", extra })} />}</>}
  </section>;
}

type Ask = { op: Command["op"]; extra?: Record<string, unknown>; title: string; text: string; label: string; destructive?: boolean };
function TestDetail({ e, admin, busy, run }: { e: Detail; admin: boolean; busy: boolean; run: (command: Command) => Promise<unknown> }) {
  const d = e.phase7_design, evaluation = e.evaluations[0], snapshot = evaluation?.snapshot, measured = e.telemetry.status === "complete";
  const [ask, setAsk] = useState<Ask | null>(null);
  const preview = useCrmQuery<Previews>({ queryKey: [LIST, e.id, "preview"], queryFn: async ({ signal }) => (await apiRequest("GET", `${LIST}/${e.id}/preview`, undefined, undefined, signal)).json(), enabled: !!d });
  if (!d) return <section aria-label={e.key} className="space-y-2"><Heading title={e.key} /><p className="text-sm">This is an old test, kept for the record. It cannot run or pick a winner.</p></section>;
  const actions: Ask[] = !admin ? [] : [
    ...(e.state === "draft_design" ? [{ op: "freeze" as const, title: "Lock this test?", text: "The subject lines, the email and the rules cannot change after this. It does not start the test and sends nothing.", label: "Lock test" }] : []),
    ...(e.state === "collecting" ? [{ op: "evaluate" as const, title: "Work out the result?", text: "If it is too early, no winner is picked and the test keeps running.", label: "Work out result" }] : []),
    ...(e.state === "ready_for_review" && snapshot ? [{ op: "decide" as const, extra: { evaluationId: evaluation.id, decision: snapshot.recommendation }, title: "Accept this result?", text: `${RESULT[snapshot.recommendation]}. ${snapshot.recommendation === "inconclusive" ? "The test is closed and nothing else changes." : "The better subject line is saved as a new draft. Nothing is sent."}`, label: "Accept result" }] : []),
    ...(["frozen_design", "collecting"].includes(e.state) ? [{ op: "stop" as const, extra: { state: "cancelled" }, title: "Stop this test?", text: "It cannot be started again. What was counted so far is kept.", label: "Stop test", destructive: true }] : []),
  ];
  return <section aria-label={e.key} className="space-y-5">
    <Heading title={e.key} action={actions.length ? <div className="flex flex-wrap gap-2">{actions.map((a, i) => <Button key={a.op} variant={i === 0 && !a.destructive ? "default" : "outline"} className={BUTTON} disabled={busy} onClick={() => setAsk(a)} data-testid={`button-ab-${a.op}`}>{a.label}</Button>)}</div> : undefined}>{STATES[e.state] ?? plainLabel(e.state)}{e.decision && `. ${RESULT[e.decision] ?? plainLabel(e.decision)}`}.</Heading>
    {snapshot && <p className="text-sm">{RESULT[snapshot.recommendation]}. Good replies: A {snapshot.A.success} of {snapshot.A.n.toLocaleString("en-US")}, B {snapshot.B.success} of {snapshot.B.n.toLocaleString("en-US")}.{snapshot.imbalance && " The two groups were not the same size, so no winner can be picked."}</p>}
    <StaffTable aria-label="Results so far"><TableHeader><TableRow><TableHead>Subject line</TableHead><TableHead>Businesses chosen</TableHead><TableHead>Got the email</TableHead><TableHead>Good replies</TableHead><TableHead>Reply rate</TableHead></TableRow></TableHeader>
      <TableBody>{(["A", "B"] as const).map(arm => { const p = e.progress.find(row => row.arm === arm); return <TableRow key={arm}><TableCell className="break-words">{arm}: {d.arms[arm].subject}</TableCell><TableCell>{p?.allocated ?? 0}</TableCell><TableCell>{p?.exposed ?? 0}</TableCell><TableCell>{p?.qualified ?? 0}</TableCell><TableCell>{p?.exposed && measured ? rate(p.qualified / p.exposed, 2) : "—"}</TableCell></TableRow>; })}</TableBody></StaffTable>
    {!measured && <p role="status" className="text-sm text-muted-foreground">Reply rates show once every delivery report has arrived.</p>}
    <Figures items={[{ label: "Industry", value: plainLabel(d.vertical) }, { label: "Needed for each subject line", value: d.minPerArm.toLocaleString("en-US"), note: "businesses" }, { label: "Emails go out until", value: e.collection_ends_at ? formatBusinessDateTime(e.collection_ends_at) : "Not started", note: `${plural(d.collectionDays, "day")} long` }, { label: "Replies count until", value: e.maturity_ends_at ? formatBusinessDateTime(e.maturity_ends_at) : "Not started", note: `${plural(d.outcomeMaturityDays, "day")} more` }]} />
    <section aria-label="Safety limits" className="text-sm"><h3 className="font-semibold">It stops by itself when</h3><ul className="mt-1 space-y-0.5">{d.guardrails.map(g => <li key={g.metric}>{LIMITS[g.metric]} go above {rate(g.maxRate, 2)}, after at least {plural(g.minimumEvidence, "email")}.</li>)}</ul></section>
    {e.receipts.length > 0 && <TechnicalSection title="Replies to check" hint={`latest ${e.receipts.length}`} testId="ab-replies"><Replies e={e} admin={admin} busy={busy} run={run} /></TechnicalSection>}
    <TechnicalSection title="See both emails" testId="ab-previews"><Loaded query={preview} what="the two emails">{data => data.previews ? <div className="space-y-6">{Object.entries(data.previews).map(([arm, p]) => <div key={arm} className="min-w-0 space-y-2"><h3 className="font-semibold">Subject line {arm}</h3>{p.ok && p.final ? <FinalEmailPreview final={p.final} /> : <p role="status" className="text-sm">This email cannot be shown yet. Its wording may not be approved.</p>}</div>)}</div> : <p className="text-sm">There is no email to show yet.</p>}</Loaded></TechnicalSection>
    <TechnicalSection testId="ab-technical"><ul className="space-y-1 text-sm"><li>Method: two-sided Fisher exact test at {(d.alpha / d.comparisonFamilySize).toFixed(4)}. Half of the businesses get each subject line.</li><li>Planned for a {rate(d.planning.baselineRate)} reply rate and a change of {(100 * d.planning.minimumDetectableEffect).toFixed(1)} points. These are plans, not results.</li><li>Delivery reports: {e.telemetry.reason}.{e.telemetry.graceEndsAt && ` Late reports count until ${formatBusinessDateTime(e.telemetry.graceEndsAt)}.`}</li>
      {snapshot && <li>p = {snapshot.pValue.toPrecision(4)}. B minus A: {(snapshot.difference * 100).toFixed(2)} points, range {snapshot.effectInterval.map(v => (v * 100).toFixed(2)).join(" to ")}.</li>}<li>Version {e.revision}, {e.id}</li></ul></TechnicalSection>
    <ConfirmDialog open={!!ask} title={ask?.title ?? ""} description={ask?.text ?? ""} confirmLabel={ask?.label ?? ""} destructive={ask?.destructive} busy={busy} onClose={() => setAsk(null)} onConfirm={() => { if (ask) void run({ op: ask.op, extra: ask.extra }).catch(() => undefined).finally(() => setAsk(null)); }} testId="dialog-ab" />
  </section>;
}

function Replies({ e, admin, busy, run }: { e: Detail; admin: boolean; busy: boolean; run: (command: Command) => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  const canAnswer = (r: Detail["receipts"][number]) => admin && e.state === "collecting" && r.kind === "reply" && !r.classification && r.reason === "EXACT_MESSAGE_ACCOUNT_AND_RECIPIENT";
  const short = reason.trim().length < 20;
  return <div className="space-y-3 text-sm"><p>Read the real conversation first. Automatic replies do not count.</p>
    {e.receipts.some(canAnswer) && <div className="space-y-1.5"><Label htmlFor="qualification-reason">What did they say, and why does it count or not?</Label><Textarea id="qualification-reason" maxLength={2000} className="min-h-24 text-base" value={reason} onChange={ev => setReason(ev.target.value)} aria-describedby="qualification-hint" /><p id="qualification-hint" className="text-muted-foreground">Write at least 20 characters. It is saved with the answer you press.</p></div>}
    <Rows>{e.receipts.map(r => <li key={r.id} className="space-y-1 px-4 py-3"><p><span className="font-medium">{plainLabel(r.kind)}</span>, {r.occurred_at ? formatBusinessDateTime(r.occurred_at) : `time ${NOT_RECORDED.toLowerCase()}`}. {r.classification === "qualified" ? "Counted as a good reply." : r.classification ? "Not counted." : "Not checked yet."}</p>
      <a className={LINK} target="_blank" rel="noreferrer" href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(r.provider_message_id)}`}>Open in Gmail</a>
      {canAnswer(r) && <div className="flex flex-wrap gap-2">{([["qualified", "Good reply"], ["not_qualified", "Does not count"]] as const).map(([classification, label]) => <Button key={classification} variant="outline" className={BUTTON} disabled={busy || short} onClick={() => void run({ op: "qualify-reply", extra: { receiptId: r.id, classification, reason } }).then(() => setReason(""), () => undefined)}>{label}</Button>)}</div>}</li>)}</Rows></div>;
}

function DraftForm({ initial, busy, onSave, onCancel }: { initial: ReviewCopyDraft; busy: boolean; onSave: (extra: Record<string, unknown>) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = (key: keyof ReviewCopyDraft) => (ev: { target: { value: string } }) => setDraft(v => ({ ...v, [key]: ev.target.value }));
  const problems = {
    key: /^[a-zA-Z0-9_-]{3,100}$/.test(draft.key) ? "" : "Use 3 or more letters, numbers or dashes, with no spaces.",
    challengerSubject: draft.challengerSubject.trim() ? "" : "Enter the new subject line.", touch2: draft.touch2.trim() ? "" : "Write the second email.", touch3: draft.touch3.trim() ? "" : "Write the third email.",
  };
  const wrong = Object.values(problems).some(Boolean);
  const box = (key: "touch2" | "touch3", label: string) => <div className="space-y-1.5"><Label htmlFor={`experiment-${key}`}>{label}</Label><Textarea id={`experiment-${key}`} className="min-h-32 text-base" maxLength={10000} value={draft[key]} onChange={set(key)} aria-invalid={tried && !!problems[key]} aria-describedby={tried && problems[key] ? `experiment-${key}-problem` : undefined} />{tried && problems[key] && <p id={`experiment-${key}-problem`} className="text-sm text-destructive">{problems[key]}</p>}</div>;
  return <form className="max-w-2xl space-y-4" aria-label="New subject line test" data-testid="form-ab-draft" onSubmit={ev => { ev.preventDefault(); setTried(true); if (!wrong) onSave({ key: draft.key, vertical: draft.vertical, sourceSequenceId: Number(draft.sourceSequenceId), challengerSubject: draft.challengerSubject, followupBodies: [draft.touch2, draft.touch3] }); }}>
    <Heading title="New subject line test">For {plainLabel(draft.vertical)}. The first email stays the same and only its subject line changes. Saving sends nothing.</Heading>
    <Field id="experiment-key" label="Name of the test" value={draft.key} onChange={set("key")} problem={tried ? problems.key : ""} />
    <Field id="experiment-challengerSubject" label="New subject line to try" maxLength={500} value={draft.challengerSubject} onChange={set("challengerSubject")} problem={tried ? problems.challengerSubject : ""} />
    {box("touch2", "Second email")}{box("touch3", "Third email")}
    <div className="flex flex-wrap gap-2"><Button type="submit" className={BUTTON} disabled={busy} data-testid="button-save-ab-draft">{busy ? "Saving…" : "Save draft for review"}</Button><Button type="button" variant="ghost" className={BUTTON} disabled={busy} onClick={onCancel}>Cancel</Button></div>
  </form>;
}
