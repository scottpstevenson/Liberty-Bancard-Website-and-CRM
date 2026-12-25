import { mayDiscard } from "@/lib/discard-changes";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { BookOpen, ChevronDown, ChevronUp, Handshake, MoreHorizontal, PlayCircle, Plus, Target, TrendingUp } from "lucide-react";
import { formatMoney, plural } from "@shared/crm-format";
import { PARTNER_GUIDE_AUDIENCES, PARTNER_GUIDE_AUDIENCE_LABEL, PARTNER_GUIDE_INTRO, partnerGuideSections, type PartnerGuideAudience } from "@shared/partner-program-guide";
import type { PartnerOperatorRecord as Partner } from "@shared/partner-response";
import { PARTNER_TYPES, type Referral } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { usePartnerReferralPolicy } from "@/hooks/use-partner-policy";
import { useToast } from "@/hooks/use-toast";
import { useUrlParam } from "@/hooks/use-url-param";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { PartnerCommissionPanel } from "@/components/partner/PartnerCommissionPanel";
import { MerchantReferralsPanel } from "@/components/partner/MerchantReferralsPanel";
import { PartnerApplicationsPanel } from "@/components/partner/PartnerApplicationsPanel";
import { PartnerIntroductionsReview } from "@/components/partner/PartnerIntroductionsReview";
import { PartnerPolicyPanel } from "@/components/partner/PartnerPolicyPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const TYPE_LABEL: Record<string, string> = { iso_agent: "Sales agent", bank_partner: "Bank partner", referral: "Referral", affiliate: "Affiliate", strategic: "Strategic" };
const partnerType = (type: string | null) => TYPE_LABEL[type ?? "referral"] ?? (type ?? "referral").replaceAll("_", " ");
const STATUS_LABEL: Record<string, string> = { active: "Active", pending: "Waiting for approval", suspended: "Suspended", inactive: "Inactive" };
const partnerName = (p: Partner) => p.companyName || p.contactName || "Partner";
const wholePercent = (value: string) => /^\d{1,3}$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= 100;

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

type Terms = { partner: Partner; approve: boolean };

/** Records commission terms and, when asked, approves in the same step: the server refuses an approval without terms. */
function TermsDialog({ terms, onClose }: { terms: Terms; onClose: () => void }) {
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
          <DialogTitle>{approve ? "Approve" : "Commission for"} {partnerName(partner)}</DialogTitle>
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
                  <SelectContent>{PARTNER_TYPES.map((type) => <SelectItem key={type} value={type}>{partnerType(type)}</SelectItem>)}</SelectContent>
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

function PartnerDirectory({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const query = useCrmQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const referrals = useCrmQuery<Referral[]>({ queryKey: ["/api/referrals"] });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [terms, setTerms] = useState<Terms | null>(null);
  const setPartnerStatus = useMutation({
    mutationFn: async ({ id, next }: { id: number; next: string }) => (await apiRequest("PATCH", `/api/partners/${id}`, { status: next })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/partners"] }); toast({ title: "Partner updated" }); },
    onError: (error) => toast({ title: "Partner not updated", description: plainError(error), variant: "destructive" }),
  });
  if (query.isError) return <CrmDataState state="unavailable" message="Partners could not be loaded." onRetry={() => void query.refetch()} />;
  if (!query.data) return <CrmDataState state="loading" message="Loading partners…" />;

  const partners = query.data, term = search.trim().toLowerCase();
  const shown = partners.filter((p) => (status === "all" || (p.status ?? "pending") === status)
    && (!term || [p.companyName, p.contactName, p.email, p.affiliateCode].some((v) => v?.toLowerCase().includes(term))));
  const all = referrals.data, converted = all?.filter((r) => r.status === "converted" || r.status === "paid").length ?? 0;
  const summary: Array<[string, string, string]> = [
    ["Active partners", `${partners.filter((p) => p.status === "active").length} of ${partners.length}`, "kpi-total-partners"],
    ["Waiting for approval", String(partners.filter((p) => p.status === "pending").length), "kpi-pending-partners"],
    ["Open referrals", all ? String(all.filter((r) => !["lost", "paid", "converted"].includes(r.status ?? "")).length) : "—", "kpi-active-referrals"],
    ["Referrals converted", all?.length ? `${converted} of ${all.length}` : "—", "kpi-conversion-rate"],
  ];
  // Counted from the referrals themselves, so a new referral shows at once.
  const results = (p: Partner) => {
    const own = all?.filter((r) => r.partnerId === p.id);
    return !own ? "—" : own.length ? `${own.filter((r) => r.status === "converted" || r.status === "paid").length} of ${own.length} converted` : "None yet";
  };
  const commission = (p: Partner) => p.commissionPercent == null ? "Not agreed" : `${p.commissionPercent}%`;
  const paid = (p: Partner) => p.totalPayouts && Number(p.totalPayouts) ? formatMoney(p.totalPayouts) : "—";
  const badge = (p: Partner) => <Badge variant={p.status === "active" ? "secondary" : "outline"} data-testid={`badge-partner-status-${p.id}`}>{STATUS_LABEL[p.status ?? "pending"] ?? "Unknown"}</Badge>;
  const menu = (p: Partner) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Actions for ${partnerName(p)}`} data-testid={`button-partner-actions-${p.id}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isAdmin && p.status !== "active" && <DropdownMenuItem className="min-h-11" onSelect={() => setTerms({ partner: p, approve: true })} data-testid={`button-approve-${p.id}`}>{p.status === "pending" ? "Approve" : "Make active"}</DropdownMenuItem>}
        {isAdmin && <DropdownMenuItem className="min-h-11" onSelect={() => setTerms({ partner: p, approve: false })}>Set commission</DropdownMenuItem>}
        {p.affiliateCode && <DropdownMenuItem className="min-h-11" data-testid={`button-copy-affiliate-${p.id}`} onSelect={() => { void navigator.clipboard.writeText(`${window.location.origin}?ref=${p.affiliateCode}`).then(() => toast({ title: "Referral link copied" }), () => toast({ title: "Link not copied", description: `The referral code is ${p.affiliateCode}.`, variant: "destructive" })); }}>Copy referral link</DropdownMenuItem>}
        {p.email && <DropdownMenuItem className="min-h-11" asChild><a href={`mailto:${p.email}`}>Email {p.contactName || "partner"}</a></DropdownMenuItem>}
        {isAdmin && p.status === "active" && <DropdownMenuItem className="min-h-11 text-destructive" onSelect={() => setPartnerStatus.mutate({ id: p.id, next: "suspended" })} data-testid={`button-suspend-${p.id}`}>Suspend</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <div className="space-y-4">
      <dl className="liberty-partner-stats grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 lg:grid-cols-4">
        {summary.map(([label, value, testId]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Input type="search" aria-label="Search partners" placeholder="Search partners" className="min-h-11 min-w-0 flex-1 text-base md:max-w-sm md:text-sm" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="input-partner-search" />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger aria-label="Status" className="min-h-11 w-44" data-testid="select-partner-status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(STATUS_LABEL).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <p role="status" className="text-sm text-muted-foreground">{shown.length === partners.length ? plural(partners.length, "partner") : `${shown.length} of ${plural(partners.length, "partner")}`}</p>
      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm" data-testid="text-no-partners">{partners.length ? "No partners match. Clear the search or choose another status." : "No partners yet. Add one, or approve an application."}</p>
      ) : <>
        <div className="hidden rounded-lg border bg-card xl:block" data-testid="partner-directory">
          <Table aria-label="Referral partners" className="table-fixed [&_td]:px-3 [&_td]:!py-0 [&_th]:px-3">
            <TableHeader><TableRow><TableHead className="w-[22%]">Partner</TableHead><TableHead className="w-[20%]">Email</TableHead><TableHead>Type</TableHead><TableHead className="w-44">Status</TableHead><TableHead>Commission</TableHead><TableHead className="w-36">Referrals</TableHead><TableHead>Paid out</TableHead><TableHead className="w-16"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
            <TableBody>{shown.map((p) => (
              <TableRow key={p.id} data-testid={`row-partner-${p.id}`} className="h-14">
                <TableCell><p className="truncate font-medium" title={partnerName(p)} data-testid={`text-partner-company-${p.id}`}>{partnerName(p)}</p>{p.contactName && p.companyName && <p className="truncate text-xs text-muted-foreground" title={p.contactName}>{p.contactName}</p>}</TableCell>
                <TableCell className="truncate text-muted-foreground" title={p.email ?? undefined}>{p.email || "Not recorded"}</TableCell>
                <TableCell>{partnerType(p.partnerType)}</TableCell><TableCell>{badge(p)}</TableCell>
                <TableCell data-testid={`text-commission-${p.id}`}>{commission(p)}</TableCell><TableCell data-testid={`text-partner-referrals-${p.id}`}><p>{results(p)}</p><p className="text-xs text-muted-foreground" data-testid={`text-partner-clicks-${p.id}`}>{plural(p.totalClicks ?? 0, "link visit")}</p></TableCell>
                <TableCell className="tabular-nums" data-testid={`text-partner-payouts-${p.id}`}>{paid(p)}</TableCell><TableCell>{menu(p)}</TableCell>
              </TableRow>))}</TableBody>
          </Table>
        </div>
        <ul className="grid gap-2 md:grid-cols-2 xl:hidden">{shown.map((p) => (
          <li key={p.id} className="rounded-lg border bg-card p-3 text-sm">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words font-medium">{partnerName(p)}</p>{p.contactName && p.companyName && <p className="text-muted-foreground">{p.contactName}</p>}</div>{menu(p)}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2">{badge(p)}<span>{partnerType(p.partnerType)}</span></div>
            <p className="mt-1 text-muted-foreground">Commission {commission(p).toLowerCase()}. Referrals: {results(p).toLowerCase()}. {plural(p.totalClicks ?? 0, "link visit")}.</p>
          </li>))}</ul>
      </>}
      {terms && <TermsDialog terms={terms} onClose={() => setTerms(null)} />}
    </div>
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
        <CrmPageHeader title="Referral program" titleTestId="text-page-title" />
        {group.value === "partners" && <Button className="min-h-11 gap-2" onClick={() => setAdding(true)} data-testid="button-add-partner"><Plus className="h-4 w-4" /> Add partner</Button>}
      </div>
      <ViewSelect label="Referral program section" value={group.value} options={GROUPS} onChange={(value) => setTab(value as ReferralTab)} />
      <div className="hidden md:block"><Tabs value={group.value} onValueChange={(value) => setTab(value as ReferralTab)}>
        <TabsList aria-label="Referral program">{GROUPS.map((g) => <TabsTrigger key={g.value} value={g.value} data-testid={`tab-${g.value}`}>{g.label}</TabsTrigger>)}</TabsList>
      </Tabs></div>
      {group.value === "partners" && <PartnerDirectory isAdmin={isAdmin} />}
      {group.value === "applications" && <div className="space-y-4"><PartnerApplicationsPanel />{isAdmin ? <PartnerPolicyPanel /> : null}</div>}
      {group.value === "referrals" && <div className="space-y-6"><PartnerIntroductionsReview /><MerchantReferralsPanel /></div>}
      {group.value === "tiers" && <PartnerCommissionPanel isAdmin={isAdmin} />}
      <ReferralExplainer />
      {adding && <AddPartnerDialog onClose={() => setAdding(false)} />}
    </CrmPage>
  );
}
