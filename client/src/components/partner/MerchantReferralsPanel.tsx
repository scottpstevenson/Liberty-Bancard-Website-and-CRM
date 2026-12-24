import { IntakeRecordActions } from "@/components/intake/IntakeRecordActions";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, formatMoney, formatPhone } from "@shared/crm-format";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import type { Referral } from "@shared/schema";
import type { PartnerOperatorRecord as Partner } from "@shared/partner-response";
const referralFormSchema = z.object({
  partnerId: z.coerce.number<string | number>().min(1, "Choose a partner"),
  referredName: z.string().optional(),
  referredEmail: z.string().email().optional().or(z.literal("")),
  referredPhone: z.string().optional(),
  referredCompany: z.string().optional(),
  incentiveType: z.string().optional(),
  incentiveAmount: z.string().optional(),
  notes: z.string().optional(),
});

type ReferralFormData = z.infer<typeof referralFormSchema>;
const STATUS: Record<string, string> = { pending: "New", contacted: "Contacted", qualified: "Qualified", converted: "Converted", lost: "Lost", paid: "Paid" };
const statusLabel = (status: string | null) => STATUS[status ?? "pending"] ?? "Unknown";
const INCENTIVE: Record<string, string> = { commission: "Commission", flat_fee: "Flat fee", bonus: "Bonus" };

export function MerchantReferralsPanel() {
  const { toast } = useToast();
  const [isReferralDialogOpen, setIsReferralDialogOpen] = useState(false);
  const partnerQuery = useCrmQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const referralQuery = useCrmQuery<Referral[]>({ queryKey: ["/api/referrals"] });
  const partners = partnerQuery.data ?? [];
  const referrals = referralQuery.data ?? [];
  const loadingReferrals = referralQuery.isLoading || partnerQuery.isLoading;
  const createReferral = useMutation({
    mutationFn: async (data: ReferralFormData) => {
      const res = await apiRequest("POST", "/api/referrals", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/referrals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
      toast({ title: "Referral added" });
      setIsReferralDialogOpen(false);
      referralForm.reset();
    },
    onError: (err: Error) => {
      toast({ title: "Referral not added", description: plainError(err), variant: "destructive" });
    },
  });

  const referralForm = useForm<z.input<typeof referralFormSchema>, unknown, ReferralFormData>({
    resolver: zodResolver(referralFormSchema),
    defaultValues: {
      partnerId: 0,
      referredName: "",
      referredEmail: "",
      referredPhone: "",
      referredCompany: "",
      incentiveType: "commission",
      incentiveAmount: "",
      notes: "",
    },
  });

  const partnerNameOf = (id: number | null) => { const p = partners.find((x) => x.id === id); return p?.companyName || p?.contactName || "Not recorded"; };
  if (referralQuery.isError || partnerQuery.isError) return <CrmDataState state="unavailable" message="Merchant referrals could not be loaded." onRetry={() => { void referralQuery.refetch(); void partnerQuery.refetch(); }} />;
  return (
    <section className="space-y-3" aria-labelledby="merchant-referrals-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="merchant-referrals-heading" className="text-lg font-semibold">Merchant referrals</h2>
        <Button variant="outline" className="min-h-11 gap-2" onClick={() => setIsReferralDialogOpen(true)} data-testid="button-add-referral"><Plus className="h-4 w-4" /> Add referral</Button>
      </div>
      <Dialog open={isReferralDialogOpen} onOpenChange={setIsReferralDialogOpen}>
        <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
          <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Add referral</DialogTitle><DialogDescription>A business one of your partners sent you.</DialogDescription></DialogHeader>
                <Form {...referralForm}>
                  <form id="add-referral" onSubmit={referralForm.handleSubmit((d) => createReferral.mutate(d))} className="flex-1 space-y-4 overflow-y-auto p-4">
                    <FormField control={referralForm.control} name="partnerId" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Partner</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value ? String(field.value) : ""}>
                          <FormControl>
                            <SelectTrigger data-testid="select-referral-partner">
                              <SelectValue placeholder="Choose a partner" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {partners.map((p) => (
                              <SelectItem key={p.id} value={String(p.id)}>{p.companyName || p.contactName}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField control={referralForm.control} name="referredName" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Contact name</FormLabel>
                          <FormControl><Input {...field} className="min-h-11 text-base md:text-sm" data-testid="input-referral-name" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={referralForm.control} name="referredEmail" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Email</FormLabel>
                          <FormControl><Input {...field} className="min-h-11 text-base md:text-sm" type="email" data-testid="input-referral-email" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField control={referralForm.control} name="referredPhone" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Phone</FormLabel>
                          <FormControl><Input {...field} className="min-h-11 text-base md:text-sm" data-testid="input-referral-phone" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={referralForm.control} name="referredCompany" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Company</FormLabel>
                          <FormControl><Input {...field} className="min-h-11 text-base md:text-sm" data-testid="input-referral-company" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField control={referralForm.control} name="incentiveType" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Incentive</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid="select-incentive-type">
                                <SelectValue placeholder="Select type" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="commission">Commission</SelectItem>
                              <SelectItem value="flat_fee">Flat fee</SelectItem>
                              <SelectItem value="bonus">Bonus</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={referralForm.control} name="incentiveAmount" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Amount, in US dollars</FormLabel>
                          <FormControl><Input {...field} className="min-h-11 text-base md:text-sm" data-testid="input-referral-incentive" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                    <FormField control={referralForm.control} name="notes" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes</FormLabel>
                        <FormControl><Textarea {...field} className="text-base md:text-sm" data-testid="input-referral-notes" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </form>
                </Form>
          <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button variant="outline" className="min-h-11" onClick={() => setIsReferralDialogOpen(false)}>Cancel</Button>
            <Button type="submit" form="add-referral" className="min-h-11" disabled={createReferral.isPending} data-testid="button-submit-referral">{createReferral.isPending ? "Adding…" : "Add referral"}</Button>
          </div>
        </DialogContent>
      </Dialog>
      {loadingReferrals ? <CrmDataState state="loading" message="Loading referrals…" />
        : referrals.length === 0 ? <p className="rounded-lg border bg-card p-4 text-sm" data-testid="text-no-referrals">No merchant referrals yet. They appear when a partner refers a business or you add one.</p>
        : <ul className="divide-y rounded-lg border bg-card text-sm">{referrals.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid={`row-referral-${r.id}`}>
            <div className="min-w-0">
              <p className="break-words font-medium" data-testid={`text-referral-company-${r.id}`}>{r.referredCompany || r.referredName || "Name not recorded"}</p>
              <p className="break-words text-muted-foreground">{[r.referredCompany ? r.referredName : null, r.referredEmail, r.referredPhone ? formatPhone(r.referredPhone) : null].filter(Boolean).join(", ") || "No contact details"}</p>
              <p className="text-muted-foreground">From {partnerNameOf(r.partnerId)}, {formatBusinessDate(r.createdAt)}{r.incentiveAmount ? <span data-testid={`text-referral-incentive-${r.id}`}>. {INCENTIVE[r.incentiveType ?? "commission"] ?? "Incentive"} {formatMoney(r.incentiveAmount)}</span> : ""}</p>
            </div>
            <div className="flex items-center gap-2"><Badge variant="outline" data-testid={`badge-referral-status-${r.id}`}>{statusLabel(r.status)}</Badge><IntakeRecordActions kind="referrals" id={String(r.id)} /></div>
          </li>))}</ul>}
    </section>
  );
}
