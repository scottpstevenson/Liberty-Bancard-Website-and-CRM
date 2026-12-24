import { useId, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useOperationsRequest, useOperationsScopeReset } from "@/hooks/use-operations-request";
import { queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MerchantMilestoneEditor } from "./MerchantMilestoneEditor";
import { PortalConversation } from "./PortalConversation";

export type ServiceTicket = { id: number; subject?: string | null; contactId?: number | null; producer?: string | null; nextAction?: string | null; actionVersion?: number | null; waitingOnMerchant?: boolean | null; authorityFence?: number | null };
export const managesService = (role?: string | null) => role === "admin" || role === "manager";
const refreshService = () => queryClient.invalidateQueries({ predicate: q => /^\/api\/(tickets|tasks|operations\/(tasks|tickets)|home|kpi)/.test(String(q.queryKey[0])) });

/** Record what happens next, or hand the ticket to a manager as a review task. Nothing is sent to the merchant. */
export function NextActionDialog({ ticket: t, open, onClose }: { ticket: ServiceTicket; open: boolean; onClose: () => void }) {
  const request = useOperationsRequest(), id = useId();
  const [busy, setBusy] = useState<"" | "save" | "escalate">(""), [error, setError] = useState("");
  const close = () => { setError(""); setBusy(""); onClose(); };
  async function command(kind: "save" | "escalate", method: "PUT" | "POST", path: string, body: unknown) {
    setBusy(kind); setError("");
    try {
      await request(method, `/api/operations/tickets/${t.id}/${path}`, body);
      await refreshService();
      close();
    } catch (e) { setError(requestProblem(e, "This was not confirmed. Close this window, refresh the ticket and check it before trying again.")); setBusy(""); }
  }
  return <Dialog open={open} onOpenChange={next => { if (!next && !busy) close(); }}>
    <DialogContent aria-busy={!!busy} data-testid="dialog-ticket-next-action">
      <DialogHeader>
        <DialogTitle className="break-words pr-6">Next action for ticket #{t.id}</DialogTitle>
        <DialogDescription>Staff only. Nothing is sent to the merchant.</DialogDescription>
      </DialogHeader>
      <form id={`${id}-form`} className="space-y-4" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void command("save", "PUT", "next-action", { expectedVersion: t.actionVersion ?? 0, nextAction: form.get("nextAction"), waitingOnMerchant: form.get("waiting") === "on" });
      }}>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-action`}>What happens next?</Label>
          <Input id={`${id}-action`} data-testid={`service-next-action-input-${t.id}`} name="nextAction" required maxLength={500} defaultValue={t.nextAction ?? ""} className="min-h-11 text-base sm:text-sm" />
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input name="waiting" type="checkbox" className="h-5 w-5" defaultChecked={!!t.waitingOnMerchant} />Waiting on the merchant</label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
      <DialogFooter className="crm-dialog-footer gap-2">
        <Button type="button" variant="outline" disabled={!!busy} onClick={() => void command("escalate", "POST", "escalate", { expectedFence: t.authorityFence })} title="Creates one review task for a manager">{busy === "escalate" ? "Escalating…" : "Escalate for review"}</Button>
        <Button type="submit" form={`${id}-form`} data-testid={`service-next-action-save-${t.id}`} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save next action"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** The same actions as visible buttons, for pages that show one ticket. */
export function ServiceTicketActions({ ticket: t }: { ticket: ServiceTicket }) {
  const { user } = useAuth(), [open, setOpen] = useState(false);
  useOperationsScopeReset(() => setOpen(false));
  return <div className="mt-2 flex flex-wrap gap-2">
    {t.producer === "merchant_portal" && <PortalConversation ticketId={t.id} />}
    {managesService(user?.role) && <>
      {t.contactId && <MerchantMilestoneEditor contactId={t.contactId} />}
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid={`service-next-action-open-${t.id}`}>Next action</Button>
      <NextActionDialog ticket={t} open={open} onClose={() => setOpen(false)} />
    </>}
  </div>;
}
