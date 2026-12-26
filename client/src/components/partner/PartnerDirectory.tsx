import { useState } from "react";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { PARTNER_STATUS_LABELS, partnerTypeLabel } from "@shared/partner-types";
import { formatOpenPipelineVolume, summarizeOpenPipelineVolume, type PartnerPipelineRecord } from "@shared/partner-response";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errorStatus } from "@/lib/api-error";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useUrlParam } from "@/hooks/use-url-param";
import { PartnerRecord, partnerCommission, partnerName, usePartnerOwners, type PartnerRow } from "./PartnerRecord";

type ReferralCount = { partnerId: number | null; status: string | null };

/** Every partner once, with the same type, commission and owner wherever staff look. A name opens the record. */
export function PartnerDirectory({ role }: { role?: string }) {
  const manages = role === "admin" || role === "manager";
  const query = useCrmQuery<PartnerRow[]>({ queryKey: manages ? ["/api/partners", "referral-pipeline"] : ["/api/partners"] });
  const referrals = useCrmQuery<ReferralCount[]>({ queryKey: ["/api/referrals"], enabled: !manages });
  const { ownerName } = usePartnerOwners();
  const [search, setSearch] = useState(""), [status, setStatus] = useState("all"), [type, setType] = useState("all");
  const [openId, setOpenId] = useUrlParam<number>("partner", 0, raw => /^\d{1,9}$/.test(raw) ? Number(raw) : undefined, { history: "push" });
  if (query.isError && !query.data) return errorStatus(query.error) === 403 ? <CrmDataState state="denied" message="You do not have access to partners. Ask an administrator." />
    : <CrmDataState state="unavailable" message="Partners could not be loaded." onRetry={() => void query.refetch()} />;
  if (!query.data) return <CrmDataState state="loading" message="Loading partners…" />;

  const partners = query.data, term = search.trim().toLowerCase();
  const shown = partners.filter(p => (status === "all" || (p.status ?? "pending") === status) && (type === "all" || (p.partnerType || "referral") === type)
    && (!term || [p.companyName, p.contactName, p.email, p.affiliateCode, p.organization?.name].some(v => v?.toLowerCase().includes(term))));
  const counts = (p: PartnerRow) => {
    if (p.referredMerchantCount !== undefined) return { sent: p.referredMerchantCount, won: p.convertedMerchantCount ?? 0 };
    const own = referrals.data?.filter(r => r.partnerId === p.id);
    return own && { sent: own.length, won: own.filter(r => r.status === "converted" || r.status === "paid").length };
  };
  const results = (p: PartnerRow) => { const c = counts(p); return !c ? "—" : c.sent ? `${c.won} of ${c.sent} converted` : "None yet"; };
  const volume = (p: PartnerRow) => p.openPipelineDealCount ? formatOpenPipelineVolume(p as PartnerPipelineRecord, n => formatMoney(n)) : "No open deals";
  const totals = partners.reduce((sum, p) => { const c = counts(p); return { sent: sum.sent + (c?.sent ?? 0), won: sum.won + (c?.won ?? 0) }; }, { sent: 0, won: 0 });
  const open = manages ? summarizeOpenPipelineVolume(partners as PartnerPipelineRecord[]) : null;
  const summary: Array<[string, string, string]> = [
    ["Active partners", `${partners.filter(p => p.status === "active").length} of ${partners.length}`, "kpi-total-partners"],
    ["Waiting for approval", String(partners.filter(p => p.status === "pending").length), "kpi-pending-partners"],
    ["Referrals converted", !manages && !referrals.data ? "Not known" : totals.sent ? `${totals.won} of ${totals.sent}` : "None yet", "kpi-conversion-rate"],
    ...(open ? [["Card volume, open deals", open.total === null ? "Not recorded" : `${formatMoney(open.total)}${open.status === "partial" ? " so far" : ""}`, "kpi-pipeline-value"] as [string, string, string]] : []),
  ];
  const types = [...new Set(partners.map(p => p.partnerType || "referral"))].sort((a, b) => partnerTypeLabel(a).localeCompare(partnerTypeLabel(b)));
  const badge = (p: PartnerRow) => <Badge variant={p.status === "active" ? "secondary" : "outline"} data-testid={`badge-partner-status-${p.id}`}>{PARTNER_STATUS_LABELS[p.status ?? "pending"] ?? "Unknown"}</Badge>;
  const nameButton = (p: PartnerRow) => <button type="button" className="block min-h-11 max-w-full truncate text-left font-medium underline-offset-2 hover:underline" title={partnerName(p)} onClick={e => { e.stopPropagation(); setOpenId(p.id); }} data-testid={`button-partner-${p.id}`}>{partnerName(p)}</button>;
  const selected = openId ? partners.find(p => p.id === openId) : undefined;
  return (
    <div className="space-y-4" data-testid="partner-directory">
      {(query.isError || referrals.isError) && <CrmDataState state="unavailable" message={query.isError ? "This list may be out of date because it could not be refreshed." : referrals.data ? "Referral counts may be out of date because they could not be refreshed." : "Referral counts could not be loaded."} onRetry={() => void (query.isError ? query : referrals).refetch()} />}
      <dl className="liberty-partner-stats grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 lg:grid-cols-4">
        {summary.map(([label, value, testId]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Input type="search" aria-label="Search partners" placeholder="Search partners" className="min-h-11 min-w-0 flex-1 basis-60 text-base md:max-w-sm md:text-sm" value={search} onChange={e => setSearch(e.target.value)} data-testid="input-partner-search" />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger aria-label="Status" className="min-h-11 w-40 flex-1 sm:flex-none" data-testid="select-partner-status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(PARTNER_STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        {types.length > 1 && <Select value={type} onValueChange={setType}>
          <SelectTrigger aria-label="Type" className="min-h-11 w-40 flex-1 sm:flex-none" data-testid="select-category-filter"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All types</SelectItem>{types.map(value => <SelectItem key={value} value={value}>{partnerTypeLabel(value)}</SelectItem>)}</SelectContent>
        </Select>}
      </div>
      <p role="status" className="text-sm text-muted-foreground">{shown.length === partners.length ? plural(partners.length, "partner") : `${shown.length} of ${plural(partners.length, "partner")}`}</p>
      {openId > 0 && !selected && <p role="status" className="rounded-lg border bg-card p-4 text-sm">That partner was not found. Choose one below.</p>}
      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm" data-testid="text-no-partners">{partners.length ? "No partners match. Clear the search or the filters." : "No partners yet. Add one, or approve an application."}</p>
      ) : <>
        <div className="hidden rounded-lg border bg-card xl:block">
          <Table aria-label="Partners" className="table-fixed [&_td]:px-3 [&_td]:!py-0 [&_th]:px-3">
            <TableHeader><TableRow><TableHead className="w-[24%]">Partner</TableHead><TableHead>Type</TableHead><TableHead className="w-44">Status</TableHead><TableHead>Commission</TableHead><TableHead>Referrals</TableHead>{manages && <><TableHead>Open card volume</TableHead><TableHead>Owner</TableHead><TableHead>Last contact</TableHead></>}</TableRow></TableHeader>
            <TableBody>{shown.map(p => (
              <TableRow key={p.id} data-testid={`row-partner-${p.id}`} className="h-14 cursor-pointer" onClick={() => setOpenId(p.id)}>
                <TableCell>{nameButton(p)}</TableCell>
                <TableCell>{partnerTypeLabel(p.partnerType)}</TableCell><TableCell>{badge(p)}</TableCell><TableCell>{partnerCommission(p)}</TableCell>
                <TableCell data-testid={`text-partner-referrals-${p.id}`}>{results(p)}</TableCell>
                {manages && <><TableCell>{volume(p)}</TableCell><TableCell className="truncate" title={ownerName(p.referralOwner)}>{ownerName(p.referralOwner)}</TableCell><TableCell>{p.lastContactAt ? formatBusinessDate(p.lastContactAt) : "—"}</TableCell></>}
              </TableRow>))}</TableBody>
          </Table>
        </div>
        <ul className="grid gap-2 md:grid-cols-2 xl:hidden">{shown.map(p => (
          <li key={p.id}><button type="button" className="block h-full w-full rounded-lg border bg-card p-3 text-left text-sm" onClick={() => setOpenId(p.id)}>
            <span className="flex items-start justify-between gap-2"><span className="min-w-0 break-words font-medium">{partnerName(p)}</span>{badge(p)}</span>
            <span className="mt-1 block text-muted-foreground">{partnerTypeLabel(p.partnerType)}. Commission {partnerCommission(p).toLowerCase()}.</span>
            <span className="block text-muted-foreground">Referrals: {results(p).toLowerCase()}.{manages && ` Owner: ${ownerName(p.referralOwner)}.`}</span>
          </button></li>))}</ul>
      </>}
      {selected && <PartnerRecord key={selected.id} partner={selected} role={role} onClose={() => setOpenId(0)} />}
    </div>
  );
}
