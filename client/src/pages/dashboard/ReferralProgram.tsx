import { mayDiscard } from "@/lib/discard-changes";
import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { BookOpen, ChevronDown, ChevronUp, Handshake, PlayCircle, Plus, Target, TrendingUp } from "lucide-react";
import { PARTNER_GUIDE_AUDIENCES, PARTNER_GUIDE_AUDIENCE_LABEL, PARTNER_GUIDE_INTRO, partnerGuideSections, type PartnerGuideAudience } from "@shared/partner-program-guide";
import { PARTNER_TYPE_LABELS, PARTNER_TYPES } from "@shared/partner-types";
import { useAuth } from "@/hooks/use-auth";
import { usePartnerReferralPolicy } from "@/hooks/use-partner-policy";
import { useToast } from "@/hooks/use-toast";
import { useUrlParam } from "@/hooks/use-url-param";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { PartnerCommissionPanel } from "@/components/partner/PartnerCommissionPanel";
import { MerchantReferralsPanel } from "@/components/partner/MerchantReferralsPanel";
import { PartnerApplicationsPanel } from "@/components/partner/PartnerApplicationsPanel";
import { PartnerDirectory } from "@/components/partner/PartnerDirectory";
import { PartnerIntroductionsReview } from "@/components/partner/PartnerIntroductionsReview";
import { PartnerPolicyPanel } from "@/components/partner/PartnerPolicyPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageTabs } from "@/components/crm/PageTabs";
import { Textarea } from "@/components/ui/textarea";

// Every address that existed before still opens the right group: introductions with referrals, leaderboard with commission.
const REFERRAL_TABS = ["partners", "applications", "introductions", "referrals", "tiers", "leaderboard"] as const;
type ReferralTab = (typeof REFERRAL_TABS)[number];
const GROUPS = [
  { value: "partners", label: "Partners", tabs: ["partners"] },
  { value: "applications", label: "Applications", tabs: ["applications"] },
  { value: "referrals", label: "Referrals", tabs: ["introductions", "referrals"] },
  { value: "tiers", label: "Commission", tabs: ["tiers", "leaderboard"] },
] as const satisfies ReadonlyArray<{ value: ReferralTab; label: string; tabs: readonly ReferralTab[] }>;


const partnerFormSchema = z.object({
  companyName: z.string().min(1, "Enter the company name"),
  contactName: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  partnerType: z.string().min(1, "Choose a type"),
  // No default: terms come from the written agreement. Blank means "not agreed yet" and is sent as no terms.
  commissionPercent: z.string().optional().refine(
    (v) => !v || v.trim() === "" || (/^\d{1,3}$/.test(v.trim()) && Number(v.trim()) >= 1 && Number(v.trim()) <= 100),
    "Enter a whole number from 1 to 100, or leave blank until terms are agreed.",
  ),
  notes: z.string().optional(),
});

type PartnerFormData = z.infer<typeof partnerFormSchema>;

const GUIDE_ICON: Record<PartnerGuideAudience, typeof PlayCircle> = { applicant: PlayCircle, staff: Target, referral: Handshake, sales_agent: TrendingUp };

/** Audience-specific guide built from the shared approved partner content: no rate card, no bonus tiers, no payout promises. */
function ReferralExplainer() {
  const [expanded, setExpanded] = useState(false);
  const [audience, setAudience] = useState<PartnerGuideAudience>("staff");
  const { policy } = usePartnerReferralPolicy();
  const sections = partnerGuideSections(audience, policy);

  return (
    <Card data-testid="referral-explainer">
      <CardContent className="p-4">
        <button
          type="button"
          className="w-full flex items-center justify-between gap-2 min-h-11"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-controls="explainer-content"
          data-testid="btn-toggle-explainer"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-primary" />
            </div>
            <div className="text-left">
              <p className="text-sm font-semibold">Partner program guide</p>
              <p className="text-xs text-muted-foreground">How applications, terms, invitations and introductions work</p>
            </div>
          </div>
          {expanded ? <ChevronUp className="w-5 h-5 text-muted-foreground" /> : <ChevronDown className="w-5 h-5 text-muted-foreground" />}
        </button>

        {expanded && (
          <div id="explainer-content" className="mt-4 space-y-4" data-testid="explainer-content">
            <p className="text-sm text-muted-foreground" data-testid="guide-intro">{PARTNER_GUIDE_INTRO}</p>
            <div role="group" aria-label="Guide audience" className="flex flex-wrap gap-2">
              {PARTNER_GUIDE_AUDIENCES.map((id) => (
                <Button
                  key={id}
                  type="button"
                  variant={audience === id ? "default" : "outline"}
                  className="min-h-11"
                  aria-pressed={audience === id}
                  onClick={() => setAudience(id)}
                  data-testid={`guide-audience-${id}`}
                >
                  {PARTNER_GUIDE_AUDIENCE_LABEL[id]}
                </Button>
              ))}
            </div>

            {sections.map((section) => {
              const Icon = GUIDE_ICON[audience];
              return (
                <div key={section.id} className="border rounded-lg p-4" data-testid={`guide-section-${section.id}`}>
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold mb-2">{section.title}</h4>
                      <p className="text-sm text-muted-foreground leading-relaxed">{section.body}</p>
                      {section.lines && section.lines.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-sm text-muted-foreground leading-relaxed list-none pl-0">
                          {section.lines.map((line) => <li key={line}>{line}</li>)}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AddPartnerDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const form = useForm<z.input<typeof partnerFormSchema>, unknown, PartnerFormData>({
    resolver: zodResolver(partnerFormSchema),
    defaultValues: { companyName: "", contactName: "", email: "", phone: "", partnerType: "referral", commissionPercent: "", notes: "" },
  });
  const create = useMutation({
    mutationFn: async ({ commissionPercent, ...rest }: PartnerFormData) =>
      (await apiRequest("POST", "/api/partners", { ...rest, ...(commissionPercent?.trim() ? { commissionPercent: Number(commissionPercent.trim()) } : {}) })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/partners"] }); toast({ title: "Partner added" }); onClose(); },
    onError: (error) => toast({ title: "Partner not added", description: plainError(error), variant: "destructive" }),
  });
  const text = (name: "companyName" | "contactName" | "email" | "phone" | "commissionPercent", label: string, testId: string, props: { type?: string; inputMode?: "numeric" } = {}) => (
    <FormField control={form.control} name={name} render={({ field }) => (
      <FormItem><FormLabel>{label}</FormLabel><FormControl><Input {...field} {...props} className="min-h-11 text-base md:text-sm" data-testid={testId} /></FormControl><FormMessage /></FormItem>
    )} />
  );
  const { isDirty } = form.formState;
  const leave = () => { if (!create.isPending && mayDiscard(isDirty)) onClose(); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Add partner</DialogTitle><DialogDescription>A new partner waits for approval.</DialogDescription></DialogHeader>
        <Form {...form}>
          <form id="add-partner" onSubmit={form.handleSubmit((data) => create.mutate(data))} className="grid flex-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2">
            {text("companyName", "Company", "input-partner-company")}
            {text("contactName", "Contact name", "input-partner-contact")}
            {text("email", "Email", "input-partner-email", { type: "email" })}
            {text("phone", "Phone", "input-partner-phone", { type: "tel" })}
            <FormField control={form.control} name="partnerType" render={({ field }) => (
              <FormItem><FormLabel>Type</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger className="min-h-11" data-testid="select-partner-type"><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>{PARTNER_TYPES.map((type) => <SelectItem key={type} value={type}>{PARTNER_TYPE_LABELS[type]}</SelectItem>)}</SelectContent>
                </Select><FormMessage />
              </FormItem>
            )} />
            {text("commissionPercent", "Commission, percent (optional)", "input-partner-commission", { inputMode: "numeric" })}
            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem className="sm:col-span-2"><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} className="text-base md:text-sm" data-testid="input-partner-notes" /></FormControl><FormMessage /></FormItem>
            )} />
          </form>
        </Form>
        <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="min-h-11" disabled={create.isPending} onClick={leave}>Cancel</Button>
          <Button type="submit" form="add-partner" className="min-h-11" disabled={create.isPending} data-testid="button-submit-partner">{create.isPending ? "Adding…" : "Add partner"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ReferralProgram() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useUrlParam<ReferralTab>("tab", "partners", (raw) => (REFERRAL_TABS as readonly string[]).includes(raw) ? raw as ReferralTab : undefined, { history: "replace" });
  const [adding, setAdding] = useState(false);
  const group = GROUPS.find((g) => (g.tabs as readonly string[]).includes(tab)) ?? GROUPS[0];
  return (
    <CrmPage className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CrmPageHeader title="Partners" titleTestId="text-page-title" />
        <div className="flex flex-wrap gap-2">
          {isAdmin && <Button asChild variant="outline" className="min-h-11"><Link href="/dashboard/partner-orgs" data-testid="link-partner-organizations">Partner organizations</Link></Button>}
          {group.value === "partners" && <Button className="min-h-11 gap-2" onClick={() => setAdding(true)} data-testid="button-add-partner"><Plus className="h-4 w-4" /> Add partner</Button>}
        </div>
      </div>
      <PageTabs label="Partners section" value={group.value} tabs={GROUPS.map((g) => ({ ...g, testId: `tab-${g.value}` }))} onChange={(value) => setTab(value as ReferralTab)}>
      {group.value === "partners" && <PartnerDirectory role={user?.role ?? undefined} />}
      {group.value === "applications" && <div className="space-y-4"><PartnerApplicationsPanel />{isAdmin ? <PartnerPolicyPanel /> : null}</div>}
      {group.value === "referrals" && <div className="space-y-6"><PartnerIntroductionsReview /><MerchantReferralsPanel /></div>}
      {group.value === "tiers" && <PartnerCommissionPanel isAdmin={isAdmin} />}
      </PageTabs>
      <ReferralExplainer />
      {adding && <AddPartnerDialog onClose={() => setAdding(false)} />}
    </CrmPage>
  );
}
