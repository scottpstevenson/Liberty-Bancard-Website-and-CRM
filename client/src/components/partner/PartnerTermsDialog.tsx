import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { PartnerOperatorRecord } from "@shared/partner-response";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { mayDiscard } from "@/lib/discard-changes";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";

export type PartnerTerms = { partner: Pick<PartnerOperatorRecord, "id" | "companyName" | "contactName" | "commissionPercent">; approve: boolean };
const wholePercent = (value: string) => /^\d{1,3}$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= 100;

/** Records commission terms and, when asked, approves in the same step: the server refuses an approval without terms. */
export function PartnerTermsDialog({ terms, onClose }: { terms: PartnerTerms; onClose: () => void }) {
  const { toast } = useToast();
  const { partner, approve } = terms;
  const [value, setValue] = useState(partner.commissionPercent == null ? "" : String(partner.commissionPercent));
  const save = useMutation({
    mutationFn: async () => (await apiRequest("PATCH", `/api/partners/${partner.id}`, { commissionPercent: Number(value), ...(approve ? { status: "active" } : {}) })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/partners"] }); toast({ title: approve ? "Partner approved" : "Commission saved" }); onClose(); },
    onError: (error) => toast({ title: approve ? "Partner not approved" : "Commission not saved", description: plainError(error), variant: "destructive" }),
  });
  const leave = () => { if (!save.isPending && mayDiscard(value !== (partner.commissionPercent == null ? "" : String(partner.commissionPercent)))) onClose(); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12">
          <DialogTitle>{approve ? "Approve" : "Commission for"} {partner.companyName || partner.contactName || "partner"}</DialogTitle>
          <DialogDescription>{approve ? "Approving also sends this partner their portal invitation." : "Use the share in the signed agreement."}</DialogDescription>
        </DialogHeader>
        <form id="partner-terms" className="flex-1 space-y-2 overflow-y-auto p-4" onSubmit={(e) => { e.preventDefault(); if (wholePercent(value)) save.mutate(); }}>
          <Label htmlFor="partner-commission">Commission, percent</Label>
          <Input id="partner-commission" className="min-h-11 text-base" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} data-testid={`input-commission-${partner.id}`} />
          <p className="text-xs text-muted-foreground">A whole number from 1 to 100.</p>
        </form>
        <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={leave}>Cancel</Button>
          <Button type="submit" form="partner-terms" className="min-h-11" disabled={!wholePercent(value) || save.isPending} data-testid={`button-save-commission-${partner.id}`}>{save.isPending ? "Saving…" : approve ? "Approve partner" : "Save"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
