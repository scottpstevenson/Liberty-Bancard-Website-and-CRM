import { useId, useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useOperationsRequest, useOperationsScopeReset } from "@/hooks/use-operations-request";
import { queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Milestone = { profileId: number; version: number; milestone: string | null; equipment: string | null; tracking: string | null; contactName: string | null; contactEmail: string | null };
const fields = [["milestone", "Next milestone"], ["equipment", "Equipment"], ["tracking", "Tracking number"], ["contactName", "Contact person"], ["contactEmail", "Contact email"]] as const;

/** What the merchant sees at the top of their portal. Staff write it; nothing is emailed. */
export function MerchantMilestoneEditor({ contactId }: { contactId: number }) {
  const request = useOperationsRequest(), formId = useId();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const path = `/api/operations/merchant-milestones?contactId=${contactId}`, q = useCrmQuery<Milestone>({ queryKey: [path], enabled: open });
  useOperationsScopeReset(() => { setOpen(false); setError(""); setBusy(false); });
  async function save(form: HTMLFormElement) {
    if (!q.data || busy) return;
    setBusy(true); setError("");
    const f = new FormData(form);
    try {
      await request("PUT", `/api/operations/merchant-milestones/${q.data.profileId}`, { expectedVersion: q.data.version, milestone: f.get("milestone"), equipment: f.get("equipment") || null, tracking: f.get("tracking") || null, contactName: f.get("contactName") || null, contactEmail: f.get("contactEmail") || null });
      await queryClient.invalidateQueries({ queryKey: [path] });
      await queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/service-home"] });
      setOpen(false);
    } catch (e) { setError(requestProblem(e, "This was not confirmed. What you typed is still here; try again.")); }
    finally { setBusy(false); }
  }
  return <><Button size="sm" variant="outline" onClick={() => setOpen(true)}>Merchant milestone</Button>
    <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}><DialogContent aria-busy={busy}>
      <DialogHeader><DialogTitle>Merchant milestone</DialogTitle><DialogDescription>The merchant sees this on their portal. Saving sends no email.</DialogDescription></DialogHeader>
      {q.isError ? <p role="alert" className="text-sm">{requestProblem(q.error, "The milestone could not be loaded.")} <Button variant="outline" size="sm" onClick={() => void q.refetch()}>Try again</Button></p>
        : !q.data ? <p role="status" className="text-sm">Loading milestone…</p>
        : <form id={formId} key={q.data.version} className="space-y-3" onSubmit={e => { e.preventDefault(); void save(e.currentTarget); }}>
          {fields.map(([name, label]) => <div className="space-y-1.5" key={name}><Label htmlFor={`${formId}-${name}`}>{label}</Label><Input id={`${formId}-${name}`} name={name} className="min-h-11 text-base sm:text-sm" required={name === "milestone"} type={name === "contactEmail" ? "email" : "text"} maxLength={name === "contactName" ? 180 : 300} defaultValue={q.data![name] ?? ""} /></div>)}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </form>}
      <DialogFooter className="crm-dialog-footer gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{q.data ? "Cancel" : "Close"}</Button>
        {q.data && <Button type="submit" form={formId} disabled={busy}>{busy ? "Saving…" : "Save milestone"}</Button>}
      </DialogFooter>
    </DialogContent></Dialog></>;
}
