import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Link } from "wouter";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { LeadRecordTools } from "@/pages/dashboard/LeadOps/LeadRepairTools";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

// ── Types ──────────────────────────────────────────────────────────────────────

interface DataHealthSummary {
  orphanedDeals: number;
  orphanedEnrollments: number;
  contactsNullLifecycle: number;
  activeEnrollmentsNoNextAction: number;
  contactsEmailInconsistency: number;
  dealsNoGhlOpportunityId: number;
}

interface OrphanedDeal { id: number; stage: string; created_at: string }
interface OrphanedEnrollment { id: number; contact_id: number; sequence_id: number; status: string }
interface NullLifecycleContact { id: number; email: string; created_at: string }

interface DataHealthPopulations {
  headlineIssueTotalIncludes: string[];
  headlineIssueTotalExcludes: string[];
  dealsNoGhlOpportunityId: {
    definition: string; total: number; productionActive: number; archived: number; nonProduction: number;
    sales: number; onboarding: number; overlap: string;
  };
  readAt: string;
}

interface DataHealthReport {
  generatedAt: string;
  summary: DataHealthSummary;
  populations?: DataHealthPopulations;
  samples: {
    orphanedDeals: OrphanedDeal[];
    orphanedEnrollments: OrphanedEnrollment[];
    contactsNullLifecycle: NullLifecycleContact[];
  };
}

type ActionOutcomeStatus = "applied" | "already_applied" | "not_current" | "failed";

interface ReconcilePlan {
  generatedAt: string;
  window: number;
  populations: {
    orphanedDeals: { total: number; inScope: number; outOfScope: number; considered: number; actionable: number; unresolved: Record<string, number> };
    orphanedEnrollments: { total: number; considered: number; actionable: number };
    nullLifecycleContacts: { total: number; note: string };
    activeEnrollmentsNoNextAction: { total: number; note: string };
  };
  actions: Array<{ key: string; type: string; label: string; effect: string }>;
  unresolvedDeals: Array<{ dealId: number; stage: string | null; reason: string; candidateContactIds: number[] }>;
  outboundPause: string;
}

interface ReconcileReceipt {
  operationId: string;
  status: "in_progress" | "complete";
  requested: number;
  startedAt: string;
  completedAt: string | null;
  stoppedReason?: string | null;
  actionKeys?: string[];
  counts: Record<ActionOutcomeStatus, number>;
  outcomes: Array<{ key: string; status: ActionOutcomeStatus; detail: string }>;
}

const UNRESOLVED_REASON_LABEL: Record<string, string> = {
  no_email_in_notes: "no email address in the deal notes",
  no_contact_match: "no contact has that email address",
  ambiguous_multiple_contacts: "more than one contact has that email address",
  ineligible_contact: "the only match is archived, or is a test contact",
};
const OUTCOME_LABEL: Record<ActionOutcomeStatus, string> = { applied: "Repaired", already_applied: "Already done", not_current: "Skipped", failed: "Not repaired" };

// A submitted operation is remembered per signed-in user (id and exact selection only) until its final receipt is read,
// so a reload or a lost response can recover the saved result instead of guessing.
interface PendingOperation { operationId: string; actionKeys: string[] }
const pendingKey = (userId: string) => `data-health-reconcile-op:${userId}`;
function readPending(userId: string | undefined): PendingOperation | null {
  if (!userId) return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(pendingKey(userId)) ?? "null");
    return v && typeof v.operationId === "string" && Array.isArray(v.actionKeys) ? v : null;
  } catch { return null; }
}
function writePending(userId: string | undefined, op: PendingOperation | null) {
  if (!userId) return;
  try { op ? window.localStorage.setItem(pendingKey(userId), JSON.stringify(op)) : window.localStorage.removeItem(pendingKey(userId)); } catch { /* storage unavailable: recovery is session-only */ }
}
type PendingCheck = "idle" | "checking" | "not_started" | "in_progress" | "unavailable";

/** Only what happened, so a run with nothing skipped or failed does not read like it had problems. */
function outcomeText(receipt: ReconcileReceipt): string {
  const { applied, already_applied: done, not_current: skipped, failed } = receipt.counts;
  return [`${applied} repaired`, done && `${done} already done`, skipped && `${skipped} skipped because the record had changed`, failed && `${failed} not repaired`].filter(Boolean).join(", ") + ".";
}

function check(id: string, label: string, count: number, one: string, many: string, text: string): StatusItem {
  return count === 0 ? { id, label, tone: "ok", status: "none found" } : { id, label, tone: "attention", status: plural(count, one, many), text };
}

function SampleList({ title, total, children }: { title: string; total: number; children: React.ReactNode[] }) {
  if (!children.length) return null;
  return <div><h3 className="text-sm font-medium">{title}</h3>
    <ul className="mt-1 space-y-1 text-sm">{children}</ul>
    {total > children.length && <p className="mt-1 text-sm text-muted-foreground">Newest {children.length} of {total.toLocaleString()}.</p>}
  </div>;
}
const recordLink = "inline-flex min-h-6 items-center text-primary underline underline-offset-4 max-md:min-h-11";

export default function DataHealth() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const qc = useQueryClient();
  const [plan, setPlan] = useState<ReconcilePlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [receipt, setReceipt] = useState<ReconcileReceipt | null>(null);
  // The submitted operation (id + exact selection) is kept until its final receipt is read; selection and plan controls
  // are frozen while it is unresolved so a recovery can only ever re-submit the identical request.
  const [pendingOp, setPendingOp] = useState<PendingOperation | null>(null);
  const [pendingCheck, setPendingCheck] = useState<PendingCheck>("idle");
  const userId = user?.id;
  const finishOperation = (r: ReconcileReceipt) => {
    setPendingOp(null); setPendingCheck("idle"); writePending(userId, null);
    setPlan(null); setSelected(new Set()); // the list described records that have now changed
    qc.invalidateQueries({ queryKey: ["/api/admin/data-health"] });
    return r;
  };
  const checkPending = async (op: PendingOperation) => {
    setPendingCheck("checking");
    try {
      const res = await apiRequest("GET", `/api/admin/data-health/reconcile/operations/${op.operationId}`);
      const { receipt: r } = await res.json() as { receipt: ReconcileReceipt };
      setReceipt(r);
      if (r.status === "complete") finishOperation(r); else setPendingCheck("in_progress");
    } catch (err: any) {
      setPendingCheck(String(err?.message ?? "").startsWith("404") ? "not_started" : "unavailable");
    }
  };
  useEffect(() => {
    const stored = readPending(userId);
    if (stored && !pendingOp) { setPendingOp(stored); void checkPending(stored); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const { data, isLoading, isError, refetch, isFetching } = useCrmQuery<DataHealthReport>({
    queryKey: ["/api/admin/data-health"],
    refetchInterval: 120_000,
  });

  const planMutation = useMutation<ReconcilePlan>({
    mutationFn: () => apiRequest("GET", "/api/admin/data-health/reconcile/plan").then(r => r.json()),
    onSuccess: (result) => { setPlan(result); setSelected(new Set()); setReceipt(null); setConfirming(false); },
    onError: (err: any) => toast({ title: "Repairs could not be listed", description: requestProblem(err, "Try again."), variant: "destructive" }),
  });

  const applyMutation = useMutation<{ replayed: boolean; receipt: ReconcileReceipt }, Error, { operationId: string; actionKeys: string[] }>({
    mutationFn: (body) => apiRequest("POST", "/api/admin/data-health/reconcile/apply", body).then(r => r.json()),
    onSuccess: ({ receipt: r, replayed }) => {
      setReceipt(r);
      setConfirming(false);
      if (r.status === "complete") {
        finishOperation(r);
        toast({ title: replayed ? "Saved result found" : "Repairs finished",
          description: outcomeText(r) });
      } else {
        setPendingCheck("in_progress");
        toast({ title: "Still running", description: "Check the result again in a minute." });
      }
    },
    onError: (err: any) => toast({ title: "Result not confirmed", description: "The repairs may have been made. Send them again to see the result; nothing is repaired twice.", variant: "destructive" }),
  });

  const frozen = !!pendingOp || applyMutation.isPending;
  const toggle = (key: string) => {
    if (frozen) return;
    setSelected(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
    setConfirming(false);
  };
  const submitApply = () => {
    // Recovery re-submits the remembered operation exactly; a new selection gets a new id, remembered before the request leaves.
    const op = pendingOp ?? { operationId: crypto.randomUUID(), actionKeys: [...selected].sort() };
    if (!pendingOp) { setPendingOp(op); writePending(userId, op); }
    applyMutation.mutate(op);
  };
  const discardNotStarted = () => { setPendingOp(null); setPendingCheck("idle"); writePending(userId, null); };

  const summary = data?.summary;
  const dealsNoGhl = data?.populations?.dealsNoGhlOpportunityId.productionActive ?? summary?.dealsNoGhlOpportunityId ?? 0;
  const items: StatusItem[] = summary ? [
    check("deals", "Deals without a contact", summary.orphanedDeals, "deal", "deals", isAdmin ? "Look for safe repairs below, or open each deal and choose its contact." : "Open each deal and choose its contact."),
    check("sequences", "Contacts in a sequence that was deleted", summary.orphanedEnrollments, "contact", "contacts", isAdmin ? "Nothing more will be sent to them. Repair them below." : "Nothing more will be sent to them. Ask an administrator to repair them."),
    check("status", "Contacts without a status", summary.contactsNullLifecycle, "contact", "contacts", "Ask your developer to look at these. They may be missing from lists and suggestions."),
    check("next-step", "Contacts in a sequence with no next step planned", summary.activeEnrollmentsNoNextAction, "contact", "contacts", "They will not get the next message. Ask the person who runs the sequence to check it."),
    check("email", "Contacts marked as reachable by email with no email address", summary.contactsEmailInconsistency, "contact", "contacts", "Add an email address, or correct the contact."),
  ] : [];
  const samples = data?.samples;
  const hasSamples = !!samples && samples.orphanedDeals.length + samples.orphanedEnrollments.length + samples.contactsNullLifecycle.length > 0;

  return (
    <CrmPage className="space-y-6">
      <CrmPageHeader title="Data health" description="Finds records that lost a link or are missing something they need."
        secondaryActions={<Button variant="outline" onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Checking…" : "Check again"}</Button>} />

      {isLoading ? <CrmDataState state="loading" message="Checking records…" />
        : isError || !summary ? <CrmDataState state="unavailable" message="Records could not be checked. Try again." onRetry={() => void refetch()} />
        : <StatusSummary testId="data-health-summary" label="Record checks" items={items} note={`Checked ${formatBusinessDateTime(data!.generatedAt)}.`} />}

      {hasSamples && <TechnicalSection title="See the records" testId="data-health-records">
        <SampleList title="Deals without a contact" total={summary!.orphanedDeals}>{samples!.orphanedDeals.map(d => <li key={d.id}><Link href={`/dashboard/deals/${d.id}`} className={recordLink}>Deal {d.id}</Link> <span className="text-muted-foreground">{d.stage}, added {formatBusinessDate(d.created_at)}</span></li>)}</SampleList>
        <SampleList title="Contacts in a sequence that was deleted" total={summary!.orphanedEnrollments}>{samples!.orphanedEnrollments.map(e => <li key={e.id}><Link href={`/dashboard/contacts/${e.contact_id}`} className={recordLink}>Contact {e.contact_id}</Link></li>)}</SampleList>
        <SampleList title="Contacts without a status" total={summary!.contactsNullLifecycle}>{samples!.contactsNullLifecycle.map(c => <li key={c.id}><Link href={`/dashboard/contacts/${c.id}`} className={recordLink}>{c.email === "(no email)" ? `Contact ${c.id}` : c.email}</Link> <span className="text-muted-foreground">added {formatBusinessDate(c.created_at)}</span></li>)}</SampleList>
      </TechnicalSection>}

      {/* Read-only list first, then only the repairs an administrator picks. Admin-only on the server too. */}
      {isAdmin && <section className="space-y-3" aria-labelledby="repairs-heading">
        <div>
          <h2 id="repairs-heading" className="text-lg font-semibold">Safe repairs</h2>
          <p className="max-w-prose text-sm text-muted-foreground">Links a deal to its contact when the email address matches exactly one, and takes contacts out of deleted sequences. Nothing is sent, deleted or restarted.</p>
        </div>

        {pendingOp && (
          <div className="space-y-2 rounded-lg border border-amber-600 bg-card p-4 text-sm" role="alert" data-testid="reconcile-pending">
            <p className="font-medium">The result of {plural(pendingOp.actionKeys.length, "earlier repair")} is not confirmed.</p>
            <p>
              {pendingCheck === "checking" ? "Looking for the saved result…"
                : pendingCheck === "not_started" ? "There is no record of them, so nothing was changed. Send them again, or discard them."
                : pendingCheck === "in_progress" ? "They are still running, or were interrupted. Check again, or send them again to finish."
                : pendingCheck === "unavailable" ? "The saved result could not be read. Check again, or send them again."
                : "Check the saved result, or send them again."}
              {pendingCheck !== "checking" && pendingCheck !== "not_started" && " Nothing is repaired twice."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-11" disabled={pendingCheck === "checking" || applyMutation.isPending} onClick={() => void checkPending(pendingOp)}>Check the result</Button>
              <Button className="min-h-11" disabled={applyMutation.isPending} onClick={submitApply}>Send them again</Button>
              {pendingCheck === "not_started" && <Button variant="ghost" className="min-h-11" onClick={discardNotStarted}>Discard</Button>}
            </div>
          </div>
        )}
        <Button variant="outline" className="min-h-11" onClick={() => planMutation.mutate()} disabled={planMutation.isPending || frozen}>
          {planMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Looking…</> : plan ? "Look again" : "Look for safe repairs"}
        </Button>

        {plan && (
          <div className="space-y-3" data-testid="reconcile-plan">
            {plan.actions.length === 0 ? <p className="text-sm">No safe repairs were found. Nothing was changed.</p> : <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{selected.size} of {plural(plan.actions.length, "repair")} chosen{plan.actions.length > 100 && ". Up to 100 at a time"}</p>
                <div className="flex gap-2">
                  <Button variant="ghost" className="min-h-11" disabled={frozen} onClick={() => { setSelected(new Set(plan.actions.slice(0, 100).map(a => a.key))); }}>{plan.actions.length > 100 ? "Choose first 100" : "Choose all"}</Button>
                  <Button variant="ghost" className="min-h-11" disabled={frozen || selected.size === 0} onClick={() => { setSelected(new Set()); setConfirming(false); }}>Clear</Button>
                </div>
              </div>
              <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border bg-card">
                {plan.actions.map(a => (
                  <li key={a.key}><label className="flex min-h-11 cursor-pointer items-start gap-3 px-4 py-3 text-sm">
                    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" aria-label={`Select action: ${a.label}`} checked={selected.has(a.key)} onChange={() => toggle(a.key)} disabled={frozen || (!selected.has(a.key) && selected.size >= 100)} />
                    <span className="min-w-0 break-words"><span className="block font-medium">{a.label}</span><span className="block text-muted-foreground">{a.effect}</span></span>
                  </label></li>
                ))}
              </ul>
              {!confirming ? <Button className="min-h-11" disabled={selected.size === 0 || frozen} onClick={() => setConfirming(true)}>Review {plural(selected.size, "repair")}</Button> : (
                <div className="space-y-3 rounded-lg border bg-card p-4" role="alert">
                  <p className="text-sm">Make {selected.size === 1 ? "this repair" : `these ${selected.size} repairs`} now? Each record is checked again first. Any that changed since you looked is skipped.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="min-h-11" onClick={() => setConfirming(false)} disabled={applyMutation.isPending}>Cancel</Button>
                    <Button className="min-h-11" onClick={submitApply} disabled={applyMutation.isPending}>{applyMutation.isPending ? "Repairing…" : `Make ${plural(selected.size, "repair")}`}</Button>
                  </div>
                </div>
              )}
            </>}
            {Object.values(plan.populations.orphanedDeals.unresolved).some(n => n > 0) && <div className="text-sm" data-testid="reconcile-unresolved">
              <p className="font-medium">Deals you need to fix yourself</p>
              <ul className="list-disc pl-5 text-muted-foreground">{Object.entries(plan.populations.orphanedDeals.unresolved).filter(([, n]) => n > 0).map(([reason, n]) => <li key={reason}>{plural(n, "deal")}: {UNRESOLVED_REASON_LABEL[reason] ?? "no safe match"}</li>)}</ul>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{plan.unresolvedDeals.map(d => <li key={d.dealId}><Link href={`/dashboard/deals/${d.dealId}`} className={recordLink}>Deal {d.dealId}</Link></li>)}</ul>
            </div>}
            {plan.populations.orphanedDeals.outOfScope > 0 && <p className="text-sm text-muted-foreground">{plural(plan.populations.orphanedDeals.outOfScope, "more deal")} without a contact {plan.populations.orphanedDeals.outOfScope === 1 ? "is" : "are"} archived or marked as a test, and left alone.</p>}
            {plan.populations.orphanedDeals.inScope > plan.populations.orphanedDeals.considered && <p className="text-sm text-muted-foreground">The newest {plan.window} deals were checked. Look again after these for more.</p>}
          </div>
        )}

        {receipt && (
          <div className="space-y-2 rounded-lg border bg-card p-4 text-sm" data-testid="reconcile-receipt">
            <p className="font-medium">{receipt.status === "complete" ? "Result (saved)" : "Still running"}</p>
            {receipt.stoppedReason && <p className="text-destructive">Stopped early because your access changed. The remaining repairs were not tried.</p>}
            <p>{outcomeText(receipt)}</p>
            <ul className="max-h-48 space-y-1 overflow-y-auto text-muted-foreground">{receipt.outcomes.map(o => <li key={o.key}>{OUTCOME_LABEL[o.status]}: {o.detail}</li>)}</ul>
          </div>
        )}
      </section>}

      <LeadRecordTools />

      {summary && <TechnicalSection title="Technical details" testId="data-health-technical">
        <dl className="space-y-2 text-sm">
          <div><dt className="font-medium">Open sales and onboarding deals not matched to GoHighLevel: {dealsNoGhl.toLocaleString()}</dt><dd className="text-muted-foreground">Not a problem while GoHighLevel is not connected, so it is not counted above. {data?.populations && `Counting archived and test deals, ${data.populations.dealsNoGhlOpportunityId.total.toLocaleString()}.`}</dd></div>
          <div><dt className="font-medium">What is counted</dt><dd className="text-muted-foreground">Deals without a contact include archived and test deals. Contacts leave out archived ones. Other pages may count differently.</dd></div>
        </dl>
      </TechnicalSection>}
    </CrmPage>
  );
}
