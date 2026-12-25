/**
 * In-context underwriting conditions + merchant chase panel (Stage 5 / R07).
 *
 * Shows the conditions for one deal, the durable state of the merchant chase email and the preserved history of
 * each condition. Waive / reverse / supersede require a reason. A chase whose outcome is unknown ("held") is read-only:
 * the message may already have reached the merchant, so there is no resend control here.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { NOT_RECORDED, formatBusinessDateTime, plural } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Condition {
  id: number; conditionType: string; description: string; status: "pending" | "submitted" | "approved" | "waived";
  merchantVisible: boolean; waivedReason: string | null; reversalReason: string | null;
  supersededAt: string | null; supersededReason: string | null; dueDate: string | null; documentId: number | null;
}
interface EligibleDocument { id: number; fileName: string; type: string; status: string | null; uploadedAt: string | null }
interface ChaseState {
  status: string; state: "owed" | "sent" | "held_unknown_outcome" | "not_applicable"; attempts: number; reason: string | null;
  lastAttemptAt: string | null; sentAt: string | null; hasRecipient: boolean;
}
interface HistoryEntry {
  id: number; actorId: string | null; action: string; at: string; details: Record<string, unknown> | null;
  transition: string | null; reason: string | null; documentId: number | null; evidenceChanged: boolean;
}

type Reasoned = { kind: "waive" | "reverse" | "supersede"; condition: Condition } | null;

const CHASE_COPY: Record<ChaseState["state"], string> = {
  owed: "Not sent yet. It goes out by itself once sending is allowed.",
  sent: "The merchant was emailed.",
  held_unknown_outcome: "An earlier email may have reached the merchant. Check the mailbox before you contact them again; it cannot be sent again from here.",
  not_applicable: "The merchant owes nothing.",
};

const CHASE_LABEL: Record<ChaseState["state"], string> = { owed: "Waiting to send", sent: "Sent", held_unknown_outcome: "Check mailbox", not_applicable: "Nothing to send" };
const STATUS_LABEL: Record<Condition["status"], string> = { pending: "Waiting", submitted: "Received", approved: "Accepted", waived: "Not required" };
const words = (value: string) => { const text = value.replace(/_/g, " "); return text.charAt(0).toUpperCase() + text.slice(1); };

const reasonCopy = (r: string | null) => {
  if (!r) return null;
  if (r.startsWith("paused:")) return "Waiting for sending to be allowed";
  if (r === "coordinator_hold") return "Waiting for the sending queue";
  if (r === "smtp_not_configured") return "Email sending is not configured";
  if (r.startsWith("unsent:")) return "The email service refused it; it will be tried again";
  if (r.startsWith("unknown_outcome:")) return "We could not confirm it was sent";
  if (r === "no_recipient") return "No email address for this merchant";
  return null;
};

const fmt = (v: string | null) => (formatBusinessDateTime(v) || NOT_RECORDED);

export function ConditionsPanel({ dealId }: { dealId: number }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const role = (user as { role?: string } | undefined)?.role;
  const canWaive = role === "admin" || role === "manager";
  const canSupersede = role === "admin";
  const condKey = [`/api/underwriting/deals/${dealId}/conditions`, "all"];
  const chaseKey = [`/api/underwriting/deals/${dealId}/conditions/chase`];

  const conditions = useQuery<{ conditions: Condition[] }>({
    queryKey: condKey,
    queryFn: async () => {
      const r = await fetch(`/api/underwriting/deals/${dealId}/conditions?includeSuperseded=1`, { credentials: "include" });
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
  });
  const chase = useQuery<{ chase: ChaseState | null }>({ queryKey: chaseKey });
  // Only this deal's own files (or its contact's unbound files) can be attached; the server enforces the same set.
  const eligibleDocs = useQuery<{ documents: EligibleDocument[] }>({ queryKey: [`/api/underwriting/deals/${dealId}/conditions/documents`] });
  const docs = eligibleDocs.data?.documents ?? [];
  const docLabel = (id: number | null) => {
    if (id == null) return null;
    const d = docs.find((x) => x.id === id);
    return d ? `${d.fileName} (${d.type})` : "A document that is no longer listed";
  };

  const [reasoned, setReasoned] = useState<Reasoned>(null);
  const [reason, setReason] = useState("");
  const [historyFor, setHistoryFor] = useState<Condition | null>(null);
  const [newType, setNewType] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const history = useQuery<{ history: HistoryEntry[] }>({
    queryKey: [`/api/underwriting/conditions/${historyFor?.id}/history`],
    enabled: !!historyFor,
  });

  const refresh = () => {
    void conditions.refetch(); void chase.refetch();
    queryClient.invalidateQueries({ queryKey: [`/api/underwriting/conditions`] });
  };
  const onError = (err: unknown) => toast({ title: "Not saved", description: err instanceof Error && err.message ? err.message : "Try again.", variant: "destructive" });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) => apiRequest("PATCH", `/api/underwriting/conditions/${id}`, body),
    onSuccess: () => { setReasoned(null); setReason(""); refresh(); },
    onError,
  });
  const supersede = useMutation({
    mutationFn: ({ id, why }: { id: number; why: string }) => apiRequest("DELETE", `/api/underwriting/conditions/${id}`, { reason: why }),
    onSuccess: () => { setReasoned(null); setReason(""); refresh(); },
    onError,
  });
  const add = useMutation({
    mutationFn: () => apiRequest("POST", `/api/underwriting/deals/${dealId}/conditions`, { conditionType: newType.trim(), description: newDesc.trim() }),
    onSuccess: () => { setNewType(""); setNewDesc(""); refresh(); toast({ title: "Request added", description: "The next reminder email will include it." }); },
    onError,
  });
  const retryChase = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/underwriting/deals/${dealId}/conditions/chase`)).json(),
    onSuccess: (r: { sent?: number; attempted?: number }) => { refresh(); toast({ title: r.sent ? "Reminder sent" : "Reminder not sent", description: r.sent ? "The merchant was emailed." : "Sending is not allowed right now, or the merchant owes nothing." }); },
    onError,
  });

  function submitReason() {
    if (!reasoned) return;
    const text = reason.trim();
    if (text.length < 3) return;
    if (reasoned.kind === "waive") patch.mutate({ id: reasoned.condition.id, body: { status: "waived", waivedReason: text } });
    else if (reasoned.kind === "reverse") patch.mutate({ id: reasoned.condition.id, body: { status: "pending", reversalReason: text } });
    else supersede.mutate({ id: reasoned.condition.id, why: text });
  }

  const rows = conditions.data?.conditions ?? [];
  const active = rows.filter((c) => !c.supersededAt);
  const superseded = rows.filter((c) => c.supersededAt);
  const ch = chase.data?.chase ?? null;

  return (
    <section className="mt-3 rounded-lg border p-3 space-y-3" aria-label="What the merchant still owes" data-testid={`panel-conditions-${dealId}`}>
      <div>
        <h4 className="text-sm font-semibold">Reminder email</h4>
        {chase.isError ? <CrmDataState state="unavailable" message="The reminder email status could not be loaded." onRetry={() => void chase.refetch()} />
          : chase.isLoading ? <p className="text-sm text-muted-foreground" role="status">Loading…</p>
          : !ch ? <p className="text-sm text-muted-foreground" data-testid={`text-chase-none-${dealId}`}>No reminder has been sent for this deal.</p>
          : (
            <div className="text-sm space-y-1" data-testid={`text-chase-${dealId}`}>
              <p><Badge variant={ch.state === "held_unknown_outcome" ? "destructive" : "secondary"} data-testid={`badge-chase-${dealId}`}>{CHASE_LABEL[ch.state]}</Badge> <span>{CHASE_COPY[ch.state]}</span></p>
              <p className="text-muted-foreground">{ch.attempts > 0 ? `${plural(ch.attempts, "try", "tries")}, last ${fmt(ch.lastAttemptAt)}.` : "Not tried yet."}{reasonCopy(ch.reason) ? ` ${reasonCopy(ch.reason)}.` : ""}</p>
              {ch.state === "owed" && (
                <Button size="sm" variant="outline" className="min-h-[44px]" disabled={retryChase.isPending} onClick={() => retryChase.mutate()} data-testid={`button-chase-retry-${dealId}`}>
                  Send reminder now
                </Button>
              )}
            </div>
          )}
      </div>

      <div>
        <h4 className="text-sm font-semibold">Requests to the merchant</h4>
        {conditions.isError ? <CrmDataState state="unavailable" message="The requests could not be loaded." onRetry={() => void conditions.refetch()} />
          : conditions.isLoading ? <p className="text-sm text-muted-foreground" role="status">Loading…</p>
          : active.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is requested for this deal.</p>
          : (
            <ul className="space-y-2">
              {active.map((c) => (
                <li key={c.id} className="rounded border p-3 text-sm" data-testid={`condition-${c.id}`}>
                  <div className="flex flex-wrap items-center gap-2 justify-between">
                    <span className="min-w-0"><strong>{words(c.conditionType)}</strong> <Badge variant="outline">{STATUS_LABEL[c.status] ?? words(c.status)}</Badge>{!c.merchantVisible && <span className="ml-1 text-muted-foreground">(not shown to the merchant)</span>}</span>
                    <span className="flex flex-wrap gap-1">
                      {c.status === "pending" && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => patch.mutate({ id: c.id, body: { status: "submitted" } })} data-testid={`button-cond-submit-${c.id}`}>Mark received</Button>}
                      {c.status === "submitted" && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => patch.mutate({ id: c.id, body: { status: "approved" } })} data-testid={`button-cond-approve-${c.id}`}>Accept</Button>}
                      {canWaive && (c.status === "pending" || c.status === "submitted") && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => { setReasoned({ kind: "waive", condition: c }); setReason(""); }} data-testid={`button-cond-waive-${c.id}`}>Not required…</Button>}
                      {c.status !== "pending" && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => { setReasoned({ kind: "reverse", condition: c }); setReason(""); }} data-testid={`button-cond-reverse-${c.id}`}>Reopen…</Button>}
                      {canSupersede && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => { setReasoned({ kind: "supersede", condition: c }); setReason(""); }} data-testid={`button-cond-supersede-${c.id}`}>Remove…</Button>}
                      <Button size="sm" variant="ghost" className="min-h-[44px]" onClick={() => setHistoryFor(c)} data-testid={`button-cond-history-${c.id}`}>History</Button>
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{c.description}</p>
                  {c.status === "waived" && c.waivedReason && <p className="mt-1">Not required: {c.waivedReason}</p>}
                  {c.reversalReason && c.status === "pending" && <p className="mt-1">Reopened: {c.reversalReason}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Label htmlFor={`cond-doc-${c.id}`} className="shrink-0 text-sm">Document</Label>
                    <select
                      id={`cond-doc-${c.id}`}
                      className="min-h-[44px] min-w-0 flex-1 rounded border bg-background px-2 text-sm"
                      value={c.documentId ?? ""}
                      disabled={patch.isPending || eligibleDocs.isError}
                      onChange={(e) => patch.mutate({ id: c.id, body: { documentId: e.target.value ? Number(e.target.value) : null } })}
                      data-testid={`select-cond-doc-${c.id}`}
                    >
                      <option value="">No document attached</option>
                      {c.documentId != null && !docs.some((d) => d.id === c.documentId) && <option value={c.documentId}>{docLabel(c.documentId)}</option>}
                      {docs.map((d) => <option key={d.id} value={d.id}>{d.fileName} ({d.type})</option>)}
                    </select>
                    {eligibleDocs.isError && <span className="text-destructive" role="alert">Documents could not be listed.</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        {superseded.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer">{superseded.length} removed (kept in history)</summary>
            <ul className="mt-1 space-y-1">{superseded.map((c) => <li key={c.id} className="text-muted-foreground">{words(c.conditionType)}: {c.supersededReason ?? "no reason recorded"}</li>)}</ul>
          </details>
        )}
      </div>

      <form className="grid gap-2 sm:grid-cols-[1fr_2fr_auto] items-end" onSubmit={(e) => { e.preventDefault(); if (newType.trim() && newDesc.trim()) add.mutate(); }}>
        <div><Label htmlFor={`cond-type-${dealId}`} className="text-sm">New request</Label><Input id={`cond-type-${dealId}`} value={newType} onChange={(e) => setNewType(e.target.value)} maxLength={80} data-testid={`input-cond-type-${dealId}`} /></div>
        <div><Label htmlFor={`cond-desc-${dealId}`} className="text-sm">What the merchant must provide</Label><Input id={`cond-desc-${dealId}`} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} maxLength={2000} data-testid={`input-cond-desc-${dealId}`} /></div>
        <Button type="submit" size="sm" className="min-h-[44px]" disabled={add.isPending || !newType.trim() || !newDesc.trim()} data-testid={`button-cond-add-${dealId}`}>Add request</Button>
      </form>

      <Dialog open={!!reasoned} onOpenChange={(o) => { if (!o) { setReasoned(null); setReason(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{reasoned?.kind === "waive" ? "Mark as not required?" : reasoned?.kind === "reverse" ? "Reopen this request?" : "Remove this request?"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {reasoned?.kind === "supersede" ? "It leaves the list and stays in the history." : "The earlier answer stays in the history."} Give a reason of at least 3 characters.
          </p>
          <Label htmlFor="cond-reason">Reason</Label>
          <Textarea id="cond-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} data-testid="input-cond-reason" />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="min-h-[44px]" onClick={() => { setReasoned(null); setReason(""); }}>Cancel</Button>
            <Button className="min-h-[44px]" disabled={reason.trim().length < 3 || patch.isPending || supersede.isPending} onClick={submitReason} data-testid="button-cond-reason-confirm">{reasoned?.kind === "waive" ? "Mark not required" : reasoned?.kind === "reverse" ? "Reopen request" : "Remove request"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyFor} onOpenChange={(o) => { if (!o) setHistoryFor(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request history</DialogTitle></DialogHeader>
          {history.isError ? <CrmDataState state="unavailable" message="The history could not be loaded." onRetry={() => void history.refetch()} />
            : history.isLoading ? <p className="text-sm text-muted-foreground" role="status">Loading…</p>
            : (history.data?.history ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No history recorded.</p>
            : (
              <ul className="space-y-2 text-sm max-h-80 overflow-y-auto" data-testid="list-cond-history">
                {history.data!.history.map((h) => (
                  <li key={h.id} className="rounded border p-2" data-testid={`history-entry-${h.id}`}>
                    <strong>{words(h.action.replace(/^underwriting_condition_/, ""))}</strong>, {fmt(h.at)}
                    {h.transition && <><br /><span>Change: {h.transition.split("->").map((part) => STATUS_LABEL[part.trim() as Condition["status"]] ?? words(part.trim())).join(" to ")}</span></>}
                    {h.reason && <><br /><span>Reason: {h.reason}</span></>}
                    {h.evidenceChanged && <><br /><span>Document: {h.documentId == null ? "removed" : docLabel(h.documentId)}</span></>}
                    <br /><span className="text-muted-foreground" title={h.actorId ?? undefined}>{h.actorId ? "By a team member" : "By the system"}</span>
                  </li>
                ))}
              </ul>
            )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
