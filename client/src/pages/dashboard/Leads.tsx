import type { ReachFacts } from "@shared/contact-reach";
import { EmailLink, PhoneLink } from "@/components/crm/ReachLinks";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Search } from "lucide-react";
import { Link, useLocation } from "wouter";
import DashboardErrorState from "@/components/DashboardErrorState";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { filterLabel } from "@/components/crm/ContactListFilters";
import { ContactSearchInput } from "@/components/crm/ContactSearchInput";
import { FilterButton, FilterChips, FilterDrawer, FilterSelect, LastContactSelect, NextStep, NextStepSelect, ownerLabel, SortSelect, sortValue, useListParams, useOwnerOptions, type NextStepFacts, type SortChoice } from "@/components/crm/ListControls";
import { Line, RecordTable, type RecordColumn } from "@/components/crm/RecordTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { rememberReturnUrl } from "@/lib/crm-return-context";
import { recordedEmail } from "@/lib/record-text";
import { formatAge, formatBusinessDate, NOT_RECORDED, plural } from "@shared/crm-format";
import { isLastContactChoice, isNextStepChoice, leadSortFields, readColumnSort } from "@shared/crm-list-filters";
import { OPEN_SALES_LEAD_STAGES } from "@shared/schema";

type RevenueLead = ReachFacts & {
  id: number;
  companyName?: string | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  status?: string | null;
  stage?: string | null;
  ownerName?: string | null;
  assignedTo?: string | null;
  lastContactedAt?: string | null;
  nextStep?: NextStepFacts;
  primaryDeal?: { id: number; stage?: string | null; owner?: string | null };
};
type LeadList = { data: RevenueLead[]; total: number };

const nameOf = (lead: RevenueLead) => lead.name || [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.companyName || "Name not recorded";
const stageOf = (lead: RevenueLead) => lead.primaryDeal?.stage || lead.status || lead.stage;

const sorts: SortChoice[] = [["", "Deal updated most recently"], ["name.asc", "Name, A to Z"], ["name.desc", "Name, Z to A"], ["stage.asc", "Stage, earliest first"], ["stage.desc", "Stage, latest first"],
  ["nextStep.asc", "Next step due first"], ["lastContacted.desc", "Contacted most recently"], ["lastContacted.asc", "Longest since contact"], ["owner.asc", "Owner, A to Z"]];
const keys = { owner: "leadOwner", stage: "leadStage", nextStep: "leadNext", lastContact: "leadContact" } as const;

/** Leads tab. Search, filters, order and page live in the address bar so Back returns to the same list. */
export default function Leads() {
  const limit = 50, list = useListParams("leadPage"), offset = (list.page - 1) * limit;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [, navigate] = useLocation();
  const { user } = useAuth(), manager = user?.role === "admin" || user?.role === "manager", owners = useOwnerOptions(manager);
  const q = list.get("leadQuery").slice(0, 100), sort = readColumnSort(list.get("leadSort"), leadSortFields), owner = manager ? list.get(keys.owner) : "";
  const stage = OPEN_SALES_LEAD_STAGES.some((name) => name === list.get(keys.stage)) ? list.get(keys.stage) : "", nextStep = isNextStepChoice(list.get(keys.nextStep)) ? list.get(keys.nextStep) : "", lastContact = isLastContactChoice(list.get(keys.lastContact)) ? list.get(keys.lastContact) : "";
  const query = new URLSearchParams(Object.entries({ search: q, sort: sortValue(sort), owner, stage, nextStep, lastContact }).filter(([, value]) => value)).toString();
  const set = (key: string, value: string) => list.update({ [key]: value });
  const chips = ([[keys.owner, owner && ownerLabel(owner, owners)], [keys.stage, stage && `Stage: ${stage}`], [keys.nextStep, nextStep && filterLabel("nextStep", nextStep)], [keys.lastContact, lastContact && filterLabel("lastContact", lastContact)]] as [string, string | null][]).filter((chip): chip is [string, string] => !!chip[1]);
  const clear = () => list.update(Object.fromEntries([...Object.values(keys), "leadQuery"].map((key) => [key, ""])));
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["/api/revenue/leads", { limit, offset, query }],
    queryFn: async (): Promise<LeadList> => {
      const response = await fetch(`/api/revenue/leads?limit=${limit}&offset=${offset}${query ? `&${query}` : ""}`, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch leads");
      const body = await response.json() as Partial<LeadList>;
      // A reply without a count is a failed read, not an empty list.
      if (!Array.isArray(body.data) || !Number.isFinite(body.total)) throw new Error("Leads reply was incomplete");
      return { data: body.data, total: Number(body.total) };
    },
  });
  const remember = () => rememberReturnUrl("people", user?.id, `${list.location}${list.search ? `?${list.search.replace(/^\?/, "")}` : "?tab=leads"}`);
  const open = (lead: RevenueLead) => { remember(); navigate(`/dashboard/contacts/${lead.id}`); };
  const columns: RecordColumn<RevenueLead>[] = [
    { key: "name", sortKey: "name", label: "Name", name: "Name", width: "19%", cell: (lead) => <><Link href={`/dashboard/contacts/${lead.id}`} title={nameOf(lead)} onClick={() => remember()} className="block truncate font-medium hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:whitespace-normal max-md:break-words">{nameOf(lead)}</Link>{lead.companyName && lead.companyName !== nameOf(lead) && <Line muted>{lead.companyName}</Line>}</> },
    { key: "phone", sortKey: "phone", label: "Phone", name: "Phone", width: "13%", cardHidden: (lead) => !lead.phone, cell: (lead) => lead.phone ? <PhoneLink phone={lead.phone} person={lead} /> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "email", sortKey: "email", label: "Email", name: "Email", width: "17%", wideOnly: true, cardHidden: (lead) => !recordedEmail(lead.email), cell: (lead) => recordedEmail(lead.email) ? <EmailLink email={lead.email!} person={lead} /> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "stage", sortKey: "stage", label: "Stage", name: "Stage", width: "14%", cell: (lead) => stageOf(lead) ? <Badge variant="outline" className="max-w-full whitespace-normal">{stageOf(lead)}</Badge> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "owner", sortKey: "owner", label: "Owner", name: "Owner", width: "11%", wideOnly: true, cell: (lead) => <Line>{lead.ownerName || (lead.primaryDeal?.owner || lead.assignedTo ? "Name not on file" : "No owner")}</Line> },
    { key: "next", sortKey: "nextStep", label: "Next step", name: "Next step", width: "17%", cell: (lead) => <NextStep step={lead.nextStep} /> },
    { key: "contacted", sortKey: "lastContacted", label: "Last contact", name: "Last contact", width: "12%", wideOnly: true, cardHidden: (lead) => !lead.lastContactedAt, cell: (lead) => lead.lastContactedAt ? <Line title={formatBusinessDate(lead.lastContactedAt)}>{`${formatAge(lead.lastContactedAt)} ago`}</Line> : <Line className="text-muted-foreground">None recorded</Line> },
  ];

  return (
    <CrmPage className="space-y-3">
      <CrmPageHeader title={data ? `Leads (${data.total.toLocaleString("en-US")})` : "Leads"} secondaryActions={user?.role === "admin" && <Link href="/dashboard/merchant-opportunities" className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">Merchant opportunities</Link>} />
      <div data-testid="revenue-leads-page" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 md:max-w-sm md:basis-56"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><ContactSearchInput testId="input-search-leads" label="Search leads" param="leadQuery" pageParam="leadPage" searchTerm={q} peoplePath={list.location} search={list.search} /></div>
          <select aria-label="Stage" className="h-11 min-w-0 rounded-md border bg-background px-3 text-sm max-md:hidden" value={stage} onChange={(event) => set(keys.stage, event.target.value)}><option value="">All stages</option>{OPEN_SALES_LEAD_STAGES.map((name) => <option key={name}>{name}</option>)}</select>
          <FilterButton count={chips.length} open={filtersOpen} onClick={() => setFiltersOpen(true)} testId="lead-filters" />
        </div>
        <FilterChips items={chips} onRemove={(key) => set(key, "")} onClear={clear} testId="lead-selected-filters" />
        {isError ? <DashboardErrorState title="Leads could not be loaded" onRetry={() => refetch()} />
          : isPending ? <div role="status" className="space-y-2" data-testid="leads-loading"><span className="sr-only">Loading leads</span>{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          : data.data.length === 0 && !offset && (q || chips.length) ? <div role="status" className="space-y-3 rounded-lg border bg-card p-6 text-center" data-testid="text-no-matching-leads"><p className="font-medium">No leads match</p><p className="text-sm text-muted-foreground">Change or clear the search and filters.</p><Button variant="outline" className="min-h-11" onClick={clear}>Clear search and filters</Button></div>
          : data.data.length === 0 ? <div role="status" className="rounded-lg border bg-card p-6 text-center" data-testid="text-no-revenue-leads"><p className="font-medium">{offset ? "No leads on this page" : "No open leads"}</p><p className="mt-1 text-sm text-muted-foreground">{offset ? "Go back to the previous page." : "A contact appears here while it has an open sales deal or a lead status, and you can open it."}</p></div>
          : <RecordTable caption="Leads" columns={columns} rows={data.data} onOpen={open} sort={sort} onSort={(next) => set("leadSort", sortValue(next))} rowTestId={(lead) => `row-revenue-lead-${lead.id}`} testId="leads-list" />}
        {data && (data.total > limit || offset > 0) && <nav aria-label="Lead pages" className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground" role="status">{data.data.length > 0 && `${(offset + 1).toLocaleString("en-US")} to ${(offset + data.data.length).toLocaleString("en-US")} of `}{plural(data.total, "lead")}</span>
          <span className="flex gap-2">
            <Button variant="outline" className="min-h-11" disabled={offset === 0} onClick={() => list.setPage(list.page - 1)}>Previous</Button>
            <Button variant="outline" className="min-h-11" disabled={offset + limit >= data.total} onClick={() => list.setPage(list.page + 1)}>Next</Button>
          </span>
        </nav>}
        <FilterDrawer open={filtersOpen} onOpenChange={setFiltersOpen} result={data && plural(data.total, "lead")} onClear={clear} testId="lead-filters-panel">
          <SortSelect value={sortValue(sort)} onChange={(value) => set("leadSort", value)} choices={sorts} />
          <div className="grid gap-4 sm:grid-cols-2">
            {manager && <FilterSelect id="lead-filter-owner" label="Owner" all="Anyone" options={owners} value={owner} onChange={(value) => set(keys.owner, value)} />}
            <FilterSelect id="lead-filter-stage" label="Stage" all="All stages" options={OPEN_SALES_LEAD_STAGES.map((name) => [name, name] as const)} value={stage} onChange={(value) => set(keys.stage, value)} />
            <NextStepSelect value={nextStep} onChange={(value) => set(keys.nextStep, value)} />
            <LastContactSelect value={lastContact} onChange={(value) => set(keys.lastContact, value)} />
          </div>
        </FilterDrawer>
      </div>
    </CrmPage>
  );
}
