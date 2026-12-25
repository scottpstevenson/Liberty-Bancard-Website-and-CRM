/** /dashboard/partner-portal: each partner with the referrals they sent and what became of them. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PageHeader, CrmPage, ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { readFailureKind, metricAvailability } from "@/lib/query-state";
import { ChevronDown, Loader2, Search } from "lucide-react";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { summarizeOpenPipelineVolume, type PartnerPipelineRecord } from "@shared/partner-response";

type PipelineRow = {
  id: number;
  merchantName: string;
  status: string;
  pipelineStage: "pending" | "contacted" | "boarded" | "earning";
  commissionEarned: number;
  convertedAt: string | null;
  createdAt: string | null;
};

type EnrichedPartner = PartnerPipelineRecord;

const STAGE_LABEL: Record<PipelineRow["pipelineStage"], string> = { pending: "New", contacted: "Contacted", boarded: "Converted", earning: "Paid" };
const PARTNER_STATUS: Record<string, string> = { active: "Active", pending: "Waiting for approval", suspended: "Suspended", inactive: "Inactive" };

function PartnerPipelineCard({ partner }: { partner: EnrichedPartner }) {
  const [expanded, setExpanded] = useState(false);

  // Only fetch referrals when expanded (admin route via partner ID)
  const referralsRead = useQuery<PipelineRow[]>({
    queryKey: ["/api/referrals", { partnerId: partner.id }],
    queryFn: async () => {
      const res = await fetch(`/api/referrals?partnerId=${partner.id}`, { credentials: "include" });
      // A non-OK read is an error, not an empty referral list: throw so the card shows unavailable/denied with Retry.
      if (!res.ok) throw new Error(`${res.status}: referrals could not be read`);
      const data: any[] = await res.json();
      // map referral records to pipeline view
      return data.map(r => {
        let pipelineStage: PipelineRow["pipelineStage"];
        if (r.status === "paid") pipelineStage = "earning";
        else if (r.status === "converted") pipelineStage = "boarded";
        else if (r.status === "contacted") pipelineStage = "contacted";
        else pipelineStage = "pending";
        return {
          id: r.id,
          merchantName: r.referredCompany || r.referredName || "Name not recorded",
          status: r.status,
          pipelineStage,
          commissionEarned: parseFloat(r.commissionAmount || r.incentiveAmount || "0"),
          convertedAt: r.convertedAt,
          createdAt: r.createdAt,
        };
      });
    },
    enabled: expanded,
  });

  const { isLoading } = referralsRead;
  const referrals = referralsRead.data ?? [];
  const stageCounts = { pending: 0, contacted: 0, boarded: 0, earning: 0 };
  for (const r of referrals) stageCounts[r.pipelineStage]++;

  return (
    <Card data-testid={`partner-card-${partner.id}`}>
      <button type="button" aria-expanded={expanded} className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 text-left text-sm" onClick={() => setExpanded(e => !e)}>
        <span className="min-w-0"><span className="break-words font-semibold">{partner.companyName || partner.contactName}</span><span className="block break-all text-muted-foreground">{partner.email || "No email recorded"}</span></span>
        <span className="flex flex-wrap items-center gap-3 text-muted-foreground"><span>{plural(partner.referredMerchantCount || 0, "merchant")}</span><Badge variant={partner.status === "active" ? "secondary" : "outline"}>{PARTNER_STATUS[partner.status ?? "pending"] ?? "Unknown"}</Badge><ChevronDown className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></span>
      </button>

      {expanded && (
        <CardContent className="pt-0">
          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading referrals…
            </div>
          ) : referralsRead.isError && referralsRead.data === undefined ? (
            <CrmDataState state={readFailureKind(referralsRead.error)} message={readFailureKind(referralsRead.error) === "denied" ? "You do not have access to this partner's referrals." : "This partner's referrals could not be loaded."} onRetry={() => void referralsRead.refetch()} />
          ) : referrals.length === 0 ? (
            <p className="text-sm text-muted-foreground py-3" data-testid="partner-referrals-empty">No referrals on record for this partner yet.</p>
          ) : (
            <>
              <p className="mb-2 text-sm text-muted-foreground">{(["pending", "contacted", "boarded", "earning"] as const).filter(stage => stageCounts[stage]).map(stage => `${stageCounts[stage]} ${STAGE_LABEL[stage].toLowerCase()}`).join(", ")}</p>
              <ul className="divide-y text-sm">{referrals.map(r => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <span className="min-w-0"><span className="break-words font-medium">{r.merchantName}</span><span className="block text-muted-foreground">Referred {formatBusinessDate(r.createdAt)}{r.convertedAt ? `, converted ${formatBusinessDate(r.convertedAt)}` : ""}</span></span>
                  <span className="text-muted-foreground">{r.commissionEarned > 0 ? `${formatMoney(r.commissionEarned)} commission recorded, ` : ""}{STAGE_LABEL[r.pipelineStage]}</span>
                </li>))}</ul>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}

export default function PartnerPortalAdmin() {
  const [search, setSearch] = useState("");

  const partnersRead = useQuery<EnrichedPartner[]>({
    queryKey: ["/api/partners/referral-pipeline"],
  });
  const { isLoading, refetch } = partnersRead;
  const partners = partnersRead.data ?? [];
  const readFailed = partnersRead.isError;
  // Pending, real zero, forbidden and unavailable stay distinct; a failed read is never shown as zero.
  const metric = (value: string | number) => isLoading ? "…" : partnersRead.data === undefined && readFailed ? "Could not be loaded" : value;

  const filtered = partners.filter(p => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.companyName?.toLowerCase().includes(q) ||
      p.contactName?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q)
    );
  });

  const activePartners = partners.filter(p => p.status === "active").length;
  const totalReferrals = partners.reduce((s, p) => s + (p.referredMerchantCount || 0), 0);
  const pipelineSummary = summarizeOpenPipelineVolume(partners);
  const earningPartners = partners.filter(p => p.convertedMerchantCount > 0).length;

  return (
    <CrmPage className="space-y-4" data-testid="page-partner-portal-admin">
      <PageHeader title="Partner portal" />
      <ScopedMetricStrip className="grid-cols-2 sm:grid-cols-4 md:grid-cols-4 xl:grid-cols-4" scopeId="PartnerPortalAdmin" availability={metricAvailability(partnersRead)}>
        {([["Active partners", activePartners, "kpi-active-partners"], ["Referred merchants", totalReferrals, "kpi-total-referrals"], ["Partners with a conversion", earningPartners, "kpi-earning-partners"],
          ["Card volume on open deals", pipelineSummary.total === null ? "Not recorded" : `${formatMoney(pipelineSummary.total)}${pipelineSummary.status === "partial" ? " so far" : ""}`, "kpi-pipeline-value"]] as const).map(([label, value, testId]) => (
          <Card key={testId} data-testid={testId}><CardContent className="px-4 py-2"><p className="text-sm text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums">{metric(value)}</p>{testId === "kpi-pipeline-value" && pipelineSummary.unknownDeals > 0 && <p className="mt-1 text-xs text-muted-foreground">{pipelineSummary.unknownDeals} {pipelineSummary.unknownDeals === 1 ? "deal has" : "deals have"} no volume recorded</p>}</CardContent></Card>))}
      </ScopedMetricStrip>

      {/* Partner list */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            aria-label="Search partners" className="min-h-11 pl-9 text-base md:text-sm"
            placeholder="Search partners…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            data-testid="input-search-partners"
          />
        </div>
        <p className="text-sm text-muted-foreground">{filtered.length} partner{filtered.length !== 1 ? "s" : ""}</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : readFailed && partnersRead.data === undefined ? (
        <CrmDataState state={readFailureKind(partnersRead.error)} message={readFailureKind(partnersRead.error) === "denied" ? "You do not have access to the partner list." : "The partner list could not be loaded."} onRetry={() => void refetch()} />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {search ? "No partners match your search." : "No partners in the program yet."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(p => (
            <PartnerPipelineCard key={p.id} partner={p} />
          ))}
        </div>
      )}
    </CrmPage>
  );
}
