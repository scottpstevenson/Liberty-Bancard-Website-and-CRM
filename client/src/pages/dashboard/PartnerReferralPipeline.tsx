import { mayDiscard } from "@/lib/discard-changes";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader, CrmPage, ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { readFailureKind, metricAvailability } from "@/lib/query-state";
import { Search } from "lucide-react";
import { formatBusinessDate, formatMoney } from "@shared/crm-format";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { plainError } from "@/lib/report-error";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatOpenPipelineVolume, summarizeOpenPipelineVolume, type PartnerPipelineRecord } from "@shared/partner-response";

const PARTNER_CATEGORIES = [
  { value: "agent", label: "Agent" },
  { value: "iso", label: "ISO" },
  { value: "cpa_accountant", label: "CPA or accountant" },
  { value: "pos_vendor", label: "POS vendor" },
  { value: "web_agency", label: "Web agency" },
  { value: "local_partner", label: "Local partner" },
  { value: "referral", label: "Referral" },
];

const COMMISSION_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "paid", label: "Paid" },
];

type EnrichedPartner = PartnerPipelineRecord;
type Staff = { id: string; name: string | null; email: string };
const useStaff = () => useCrmQuery<Staff[]>({ queryKey: ["/api/records/staff"], staleTime: 5 * 60_000 });
const categoryLabel = (cat: string | null | undefined) => PARTNER_CATEGORIES.find((c) => c.value === cat)?.label ?? "Referral";
const commissionLabel = (status: string | null | undefined) => COMMISSION_STATUSES.find((s) => s.value === status)?.label ?? "Pending";
const PARTNER_STATUS: Record<string, string> = { active: "Active", pending: "Waiting for approval", suspended: "Suspended", inactive: "Inactive" };
const selectClass = "block min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground md:text-sm";

function TrackingEditDialog({ partner, onClose }: { partner: EnrichedPartner; onClose: () => void }) {
  const { toast } = useToast();
  const staff = useStaff();
  const [referralOwner, setReferralOwner] = useState(partner.referralOwner || "");
  const [commissionStatus, setCommissionStatus] = useState(partner.commissionStatus || "pending");
  const [partnerCategory, setPartnerCategory] = useState(partner.partnerCategory || "referral");
  const [notes, setNotes] = useState(partner.notes || "");
  const [contacted, setContacted] = useState(false);
  const save = useMutation({
    mutationFn: async () => (await apiRequest("PATCH", `/api/partners/${partner.id}/tracking`, {
      referralOwner: referralOwner || null, commissionStatus, partnerCategory, notes, ...(contacted ? { lastContactAt: new Date().toISOString() } : {}),
    })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/partners/referral-pipeline"] }); toast({ title: "Partner updated" }); onClose(); },
    onError: (error) => toast({ title: "Partner not updated", description: plainError(error), variant: "destructive" }),
  });
  const dirty = contacted || referralOwner !== (partner.referralOwner || "") || commissionStatus !== (partner.commissionStatus || "pending") || partnerCategory !== (partner.partnerCategory || "referral") || notes !== (partner.notes || "");
  const leave = () => { if (!save.isPending && mayDiscard(dirty)) onClose(); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Update partner</DialogTitle><DialogDescription>{partner.companyName || partner.contactName}</DialogDescription></DialogHeader>
        <form id="partner-tracking" className="flex-1 space-y-4 overflow-y-auto p-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1"><Label htmlFor="tracking-category">Partner type</Label><select id="tracking-category" className={selectClass} value={partnerCategory} onChange={(e) => setPartnerCategory(e.target.value)} data-testid="select-partner-category">{PARTNER_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="tracking-commission">Commission</Label><select id="tracking-commission" className={selectClass} value={commissionStatus} onChange={(e) => setCommissionStatus(e.target.value)} data-testid="select-commission-status">{COMMISSION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="tracking-owner">Owner</Label><select id="tracking-owner" className={selectClass} value={referralOwner} onChange={(e) => setReferralOwner(e.target.value)} data-testid="input-referral-owner"><option value="">Nobody</option>{referralOwner && !staff.data?.some((p) => p.email === referralOwner) && <option value={referralOwner}>{referralOwner}</option>}{staff.data?.map((p) => <option key={p.id} value={p.email}>{p.name || p.email}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="tracking-notes">Notes</Label><Textarea id="tracking-notes" className="text-base md:text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="input-partner-notes" /></div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={contacted} onChange={(e) => setContacted(e.target.checked)} />I contacted this partner today</label>
        </form>
        <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"><Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={leave}>Cancel</Button><Button type="submit" form="partner-tracking" className="min-h-11" disabled={save.isPending} data-testid="button-save-tracking">{save.isPending ? "Saving…" : "Save"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

export default function PartnerReferralPipeline() {
  const [search, setSearch] = useState("");
  const [editPartner, setEditPartner] = useState<EnrichedPartner | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");

  const partnersRead = useQuery<EnrichedPartner[]>({
    queryKey: ["/api/partners/referral-pipeline"],
  });
  const { isLoading, refetch } = partnersRead;
  const partners = partnersRead.data ?? [];
  const readFailed = partnersRead.isError;
  // Pending, real zero, forbidden and unavailable stay distinct; a failed read is never shown as zero.
  const metric = (value: string | number) => isLoading ? "…" : partnersRead.data === undefined && readFailed ? "Could not be loaded" : value;
  const staff = useStaff();
  const ownerName = (email: string) => staff.data?.find((p) => p.email === email)?.name || email;

  const filtered = partners.filter(p => {
    const matchesSearch = !search.trim() ||
      p.companyName?.toLowerCase().includes(search.toLowerCase()) ||
      p.contactName?.toLowerCase().includes(search.toLowerCase()) ||
      p.email?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === "all" || p.partnerCategory === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const totalReferrals = partners.reduce((s, p) => s + (p.referredMerchantCount || 0), 0);
  const pipelineSummary = summarizeOpenPipelineVolume(partners);
  const activePartners = partners.filter(p => p.status === "active").length;

  return (
    <CrmPage className="space-y-4" data-testid="page-partner-referral-pipeline">
      <PageHeader title="Partner referral pipeline" />
      <ScopedMetricStrip className="grid-cols-2 sm:grid-cols-3 md:grid-cols-3 xl:grid-cols-3" scopeId="PartnerReferralPipeline" availability={metricAvailability(partnersRead)}>
        {([["Active partners", metric(isLoading || !partnersRead.data ? "" : `${activePartners} of ${partners.length}`), "kpi-total-partners"], ["Referred merchants", metric(totalReferrals), "kpi-total-referrals"],
          ["Card volume on open deals", metric(pipelineSummary.total === null ? "Not recorded" : `${formatMoney(pipelineSummary.total)}${pipelineSummary.status === "partial" ? " so far" : ""}`), "kpi-pipeline-value"]] as const).map(([label, value, testId]) => (
          <Card key={testId} data-testid={testId} className={testId === "kpi-pipeline-value" ? "col-span-2 sm:col-span-1" : undefined}><CardContent className="px-4 py-2"><p className="text-sm text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums">{value}</p>{testId === "kpi-pipeline-value" && pipelineSummary.unknownDeals > 0 && <p className="mt-1 text-xs text-muted-foreground">{pipelineSummary.unknownDeals} {pipelineSummary.unknownDeals === 1 ? "deal has" : "deals have"} no volume recorded</p>}</CardContent></Card>))}
      </ScopedMetricStrip>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            aria-label="Search partners"
            placeholder="Search partners…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="min-h-11 pl-9 text-base md:text-sm"
            data-testid="input-search-partners"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger aria-label="Partner type" className="min-h-11 w-44" data-testid="select-category-filter">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {PARTNER_CATEGORIES.map(c => (
              <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Partner Cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1,2,3].map(i => <Card key={i}><CardContent className="p-4 h-32 animate-pulse bg-muted/20" /></Card>)}
        </div>
      ) : readFailed && partnersRead.data === undefined ? (
        <CrmDataState state={readFailureKind(partnersRead.error)} message={readFailureKind(partnersRead.error) === "denied" ? "You do not have access to the partner pipeline." : "The partner pipeline could not be loaded."} onRetry={() => void refetch()} />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-4">
<p className="text-sm">{partners.length ? "No partners match. Clear the search or choose another type." : "No partners yet. Add one on the Referral program page."}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(partner => (
            <Card key={partner.id} data-testid={`card-partner-${partner.id}`}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="break-words font-semibold" data-testid={`text-partner-name-${partner.id}`}>{partner.companyName || partner.contactName}</p>{partner.companyName && partner.contactName && <p className="text-sm text-muted-foreground">{partner.contactName}</p>}</div>
                  <Badge variant={partner.status === "active" ? "secondary" : "outline"} className="shrink-0">{PARTNER_STATUS[partner.status ?? "pending"] ?? "Unknown"}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  {([["Type", categoryLabel(partner.partnerCategory)], ["Commission", commissionLabel(partner.commissionStatus)], ["Referred merchants", partner.referredMerchantCount], ["Card volume, open deals", partner.openPipelineDealCount ? formatOpenPipelineVolume(partner, (n) => formatMoney(n)) : "No open deals"],
                    ["Owner", partner.referralOwner ? ownerName(partner.referralOwner) : "Nobody"], ["Last contact", formatBusinessDate(partner.lastContactAt)], ...(partner.nextFollowupDue ? [["Next follow-up", formatBusinessDate(partner.nextFollowupDue)] as const] : [])] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" data-testid={label === "Referred merchants" ? `text-referred-count-${partner.id}` : undefined}>{value}</dd></div>)}
                </dl>

                {/* Actions */}
                <div className="flex gap-2">
                  <Button variant="outline" className="min-h-11" onClick={() => setEditPartner(partner)} data-testid={`button-edit-partner-${partner.id}`}>Update</Button>
                  {partner.email && <Button variant="ghost" className="min-h-11" asChild data-testid={`button-email-partner-${partner.id}`}><a href={`mailto:${partner.email}`} aria-label={`Email ${partner.email}`}>Email</a></Button>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {editPartner && <TrackingEditDialog key={editPartner.id} partner={editPartner} onClose={() => setEditPartner(null)} />}
    </CrmPage>
  );
}
