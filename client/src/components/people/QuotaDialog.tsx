import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const quotaFormSchema = z.object({
  agentId: z.coerce.number<string | number>().min(1, "Select an agent"),
  period: z.string().min(1, "Required"),
  periodStart: z.string().min(1, "Required"),
  periodEnd: z.string().min(1, "Required"),
  targetDeals: z.coerce.number<string | number>().min(0),
  targetRevenue: z.string().min(1, "Required"),
});

type QuotaFormData = z.infer<typeof quotaFormSchema>;

/** A target for one agent over a period. */
export function QuotaDialog({ agentId, name, onClose }: { agentId: number; name: string; onClose: () => void }) {
  const { toast } = useToast();
  const quotaForm = useForm<z.input<typeof quotaFormSchema>, unknown, QuotaFormData>({
    resolver: zodResolver(quotaFormSchema),
    defaultValues: { agentId, period: "", periodStart: "", periodEnd: "", targetDeals: 0, targetRevenue: "0" },
  });
  const createQuota = useMutation({
    mutationFn: async (data: QuotaFormData) => (await apiRequest("POST", "/api/agent-quotas", {
      ...data, periodStart: new Date(data.periodStart).toISOString(), periodEnd: new Date(data.periodEnd).toISOString(),
    })).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-quotas"] }); toast({ title: "Quota added" }); onClose(); },
    onError: (err: Error) => toast({ title: "Quota not added", description: requestProblem(err,"Check the entries, then try again."), variant: "destructive" }),
  });
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Add a quota for {name}</DialogTitle><DialogDescription>A target over a period.</DialogDescription></DialogHeader>
      <Form {...quotaForm}>
            <form onSubmit={quotaForm.handleSubmit((data) => createQuota.mutate(data))} id="agent-quota-form" className="space-y-4">
              <FormField control={quotaForm.control} name="period" render={({ field }) => (
                <FormItem><FormLabel>Period</FormLabel><FormControl><Input {...field} placeholder="e.g. Q1 2026" data-testid="input-quota-period" /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField control={quotaForm.control} name="periodStart" render={({ field }) => (
                  <FormItem><FormLabel>Starts</FormLabel><FormControl><Input {...field} type="date" data-testid="input-quota-start" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={quotaForm.control} name="periodEnd" render={({ field }) => (
                  <FormItem><FormLabel>Ends</FormLabel><FormControl><Input {...field} type="date" data-testid="input-quota-end" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField control={quotaForm.control} name="targetDeals" render={({ field }) => (
                  <FormItem><FormLabel>Target opportunities</FormLabel><FormControl><Input {...field} type="number" min={0} data-testid="input-quota-target-deals" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={quotaForm.control} name="targetRevenue" render={({ field }) => (
                  <FormItem><FormLabel>Target revenue</FormLabel><FormControl><Input {...field} placeholder="e.g. 50000" data-testid="input-quota-target-revenue" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
            </form>
          </Form>
      <DialogFooter className="crm-dialog-footer gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="agent-quota-form" disabled={createQuota.isPending} data-testid="button-save-quota">{createQuota.isPending ? "Saving…" : "Add quota"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
