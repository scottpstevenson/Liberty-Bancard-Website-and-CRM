import { useEffect, useRef, useState } from "react";
import { plural } from "@shared/crm-format";
import { useOperationsRequest, useOperationsScopeReset } from "@/hooks/use-operations-request";
import { useToast } from "@/hooks/use-toast";
import { requestProblem } from "@/lib/request-problem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffPicker } from "./StaffPicker";

type Review = { fingerprint: string; matched: number; eligible: number; blocked: number; policy: string; results: Array<{ id: number; label: string; eligible: boolean; reason: string | null }> };
type Operation = "resolve" | "assign";

/** Resolve or assign the tickets ticked on this page. The server checks every ticket first, and nothing changes until the
 *  checked list is confirmed. */
export function ServiceBulkReview({ selectionKey, selection, canAssign, onComplete }: {
  selectionKey: string; selection: () => { items: Array<{ id: number; expectedFence: number }> }; canAssign: boolean; onComplete: () => void;
}) {
  const api = useOperationsRequest(), { toast } = useToast();
  const [operation, setOperation] = useState<Operation | null>(null), [assignedTo, setAssignedTo] = useState("");
  const [review, setReview] = useState<Review | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const generation = useRef(0), input = useRef<object | null>(null), command = useRef(crypto.randomUUID());
  const count = selectionKey ? selectionKey.split(",").length : 0;
  const reset = () => { generation.current++; setOperation(null); setAssignedTo(""); setReview(null); setBusy(false); setError(""); input.current = null; command.current = crypto.randomUUID(); };
  useOperationsScopeReset(reset);
  useEffect(reset, [selectionKey]);
  async function check(next: Operation, person = "") {
    const token = ++generation.current;
    setBusy(true); setError(""); setReview(null);
    try {
      input.current = { items: selection().items, operation: next, ...(next === "assign" ? { assignedTo: person } : {}) };
      const value = await (await api("POST", "/api/operations/tickets/bulk-preview", input.current)).json();
      if (token === generation.current) { setReview(value); command.current = crypto.randomUUID(); }
    } catch (e) { if (token === generation.current) setError(requestProblem(e, "The selected tickets could not be checked. Try again.")); }
    finally { if (token === generation.current) setBusy(false); }
  }
  async function confirm() {
    if (!review || busy) return;
    setBusy(true); setError("");
    try {
      await api("POST", "/api/operations/tickets/bulk-confirm", { ...input.current, fingerprint: review.fingerprint, commandId: command.current, confirmed: true });
      toast({ title: `${plural(review.eligible, "ticket")} ${operation === "assign" ? "assigned" : "marked resolved"}` });
      onComplete(); reset();
    } catch (e) { setError(requestProblem(e, "The change was not confirmed. Try again; it will not be applied twice.")); setBusy(false); }
  }
  const open = (next: Operation) => { reset(); setOperation(next); if (next === "resolve") void check(next); };
  const blocked = review?.results.filter(row => !row.eligible) ?? [], ready = review?.results.filter(row => row.eligible) ?? [];
  return <>
    <Button size="sm" variant="secondary" className="min-h-11 md:min-h-9" onClick={() => open("resolve")} data-testid="button-bulk-resolve-tickets">Mark resolved</Button>
    {canAssign && <Button size="sm" variant="secondary" className="min-h-11 md:min-h-9" onClick={() => open("assign")} data-testid="button-bulk-assign-tickets">Assign</Button>}
    <Dialog open={operation !== null} onOpenChange={next => { if (!next && !busy) reset(); }}>
      <DialogContent aria-busy={busy} data-testid="dialog-bulk-tickets">
        <DialogHeader>
          <DialogTitle className="pr-6">{operation === "assign" ? `Assign ${plural(count, "ticket")}` : `Mark ${plural(count, "ticket")} resolved`}</DialogTitle>
          <DialogDescription>Only the tickets ticked on this page. Every one must be ready, otherwise nothing changes. Nothing is sent to a merchant.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {operation === "assign" && <StaffPicker value={assignedTo} allowUnassigned={false} disabled={busy} testId="select-bulk-assignee" onChange={person => { setAssignedTo(person); setReview(null); if (person) void check("assign", person); }} />}
          {busy && !review && <p role="status" className="text-sm">Checking the selected tickets…</p>}
          {review && <p className="text-sm font-medium" role="status">{blocked.length ? `${plural(blocked.length, "ticket")} of ${review.matched} cannot change. Untick ${blocked.length === 1 ? "it" : "them"} and try again.` : `${plural(review.eligible, "ticket")} ready.`}</p>}
          {review && <ul className="divide-y text-sm">{[...blocked, ...ready].map(row => <li key={row.id} className="py-2"><p className="break-words">{row.label} <span className="text-muted-foreground">#{row.id}</span></p>{row.reason && <p className="text-destructive">{row.reason}</p>}</li>)}</ul>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="crm-dialog-footer gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={reset}>Cancel</Button>
          <Button type="button" disabled={busy || !review || review.blocked > 0 || review.eligible === 0} onClick={() => void confirm()} data-testid="button-bulk-tickets-confirm">{busy && review ? "Saving…" : operation === "assign" ? "Assign" : "Mark resolved"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
