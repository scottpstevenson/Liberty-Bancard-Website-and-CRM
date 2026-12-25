import "@/styles/crm-domain-design.css";
import { useEffect, useState } from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { easternDate } from "@shared/conversion-funnel";
import { shiftDay } from "@shared/business-periods";
import { formatAge, formatBusinessDate, plural } from "@shared/crm-format";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { MerchantHandoffReview } from "@/components/crm/MerchantHandoffReview";
import { PortfolioEligibility } from "@/components/crm/PortfolioEligibility";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { portfolioFollowupCarrier, portfolioFollowupDay } from "@/lib/portfolio-followup-date";
import { apiRequest } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { ArrowDown, ArrowUp, CalendarDays, Search } from "lucide-react";

interface PortfolioRow {
  id: number; editableDealId: number | null;
  firstName: string | null; lastName: string | null; companyName: string | null; email: string | null;
  lastContactedAt: string | null; riskTier: string; churnScore: number | null; scoreSavedAt: string | null;
  ownerEmail: string | null; ownerName: string | null; nextFollowUp: string | null;
  openTickets: number; openTasks: number;
}
interface PortfolioResponse {
  data: PortfolioRow[]; total: number;
  summary: { total: number; critical: number; high: number; totalOpenTickets: number; totalOpenTasks: number };
}

const SORTS = [["risk", "Risk"], ["name", "Merchant"], ["openTickets", "Open tickets"], ["openTasks", "Open tasks"], ["lastContact", "Last contact"], ["nextFollowUp", "Next follow-up"]] as const;
type SortKey = typeof SORTS[number][0];
const RISKS = [["Critical", "Critical"], ["High", "High"], ["Medium", "Medium"], ["Low", "Low"], ["Unknown", "Not scored"]] as const;
const selectClass = "min-h-11 w-full rounded-md border bg-background px-3 text-base md:w-auto";

const person = (row: PortfolioRow) => [row.firstName, row.lastName].filter(Boolean).join(" ");
const merchantName = (row: PortfolioRow) => row.companyName || person(row) || row.email || "Unnamed merchant";

/** A follow-up is a calendar day; it is compared with today's date in Eastern time. */
function followUpText(value: string | null): { text: string; late: boolean } {
  const day = value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (!day) return { text: "Not set", late: false };
  const today = easternDate(), days = (Date.parse(day) - Date.parse(today)) / 86_400_000;
  if (days < 0) return { text: `${plural(-days, "day")} late`, late: true };
  if (days === 0) return { text: "Today", late: false };
  if (day === shiftDay(today, 1)) return { text: "Tomorrow", late: false };
  return { text: formatBusinessDate(`${day}T17:00:00Z`), late: false };
}

function Risk({ row }: { row: PortfolioRow }) {
  if (row.churnScore === null || row.riskTier === "Unknown") return <span className="text-muted-foreground">Not scored</span>;
  return (
    <span className="inline-flex items-center gap-2" title={`Risk score saved ${formatBusinessDate(row.scoreSavedAt)}`}>
      <Badge variant={row.riskTier === "Critical" ? "destructive" : row.riskTier === "High" ? "secondary" : "outline"}>{row.riskTier}</Badge>
      <span className="text-xs tabular-nums text-muted-foreground">{Math.round(row.churnScore)} of 100</span>
    </span>
  );
}

function FollowUp({ row, onSave, saving }: { row: PortfolioRow; onSave: (dealId: number, day: string | null) => void; saving: boolean }) {
  const [open, setOpen] = useState(false);
  const { text, late } = followUpText(row.nextFollowUp);
  if (!row.editableDealId) return <span className={late ? "text-destructive" : "text-muted-foreground"}>{text}</span>;
  const dealId = row.editableDealId;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" disabled={saving} aria-label={`Next follow-up for ${merchantName(row)}: ${text}. Change date`} className={`min-h-11 justify-start gap-1.5 px-2 font-normal ${late ? "text-destructive" : ""}`}>
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />{saving ? "Saving…" : text}
        </Button>
      </PopoverTrigger>
      {/* A calendar is a grid of days, so the phone layout for wide tables must leave it alone. */}
      <PopoverContent className="w-auto p-0" align="end" data-keep-table>
        <Calendar className="max-md:[&_td]:size-11 max-md:[&_th]:w-11 max-md:[&_[name=day]]:size-11 max-md:[&_[name$=-month]]:size-11" mode="single" selected={portfolioFollowupDay(row.nextFollowUp)} initialFocus
          onSelect={day => { if (day) { setOpen(false); onSave(dealId, portfolioFollowupCarrier(day)); } }} />
        {row.nextFollowUp && <div className="border-t p-2"><Button variant="ghost" className="min-h-11 w-full" onClick={() => { setOpen(false); onSave(dealId, null); }}>Clear date</Button></div>}
      </PopoverContent>
    </Popover>
  );
}

export default function MerchantPortfolio() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const seesTeam = user?.role === "admin" || user?.role === "manager";

  const [draft, setDraft] = useState(""), [search, setSearch] = useState("");
  const [risk, setRisk] = useState(""), [owner, setOwner] = useState("");
  const [sort, setSort] = useState<SortKey>("risk"), [reversed, setReversed] = useState(false);
  const [offset, setOffset] = useState(0), [pageSize, setPageSize] = useState<25 | 50 | 100>(50);
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => { const timer = setTimeout(() => { setSearch(draft.trim()); setOffset(0); }, 300); return () => clearTimeout(timer); }, [draft]);
  useEffect(() => { setDraft(""); setSearch(""); setRisk(""); setOwner(""); setOffset(0); setSaving(null); }, [user?.id, user?.accountVersion, user?.role]);

  // Search, risk, owner and sort all run on the server, over every merchant this person can see.
  const params = new URLSearchParams({ sort, limit: String(pageSize), offset: String(offset) });
  if (reversed) params.set("dir", "desc");
  if (search) params.set("q", search);
  if (risk) params.set("risk", risk);
  if (seesTeam && owner) params.set("owner", owner);

  const portfolio = useCrmQuery<PortfolioResponse>({
    queryKey: ["/api/portfolio", params.toString(), user?.id],
    queryFn: async ({ signal }) => {
      const value = await (await apiRequest("GET", `/api/portfolio?${params}`, undefined, undefined, signal)).json();
      if (!Array.isArray(value.data) || !Number.isSafeInteger(value.total) || value.summary?.total !== value.total) throw new Error("Incomplete merchant list");
      return value;
    },
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const owners = useCrmQuery<Array<{ email: string; name: string | null }>>({ queryKey: ["/api/portfolio/owners?names=1"], enabled: seesTeam, staleTime: 5 * 60_000 });
  const { data } = portfolio;
  const rows = data?.data ?? [], filtered = !!(search || risk || owner);

  function sortBy(key: SortKey) { setReversed(sort === key ? !reversed : false); setSort(key); setOffset(0); }
  async function saveFollowUp(dealId: number, day: string | null) {
    setSaving(dealId);
    try {
      await apiRequest("PUT", `/api/deals/${dealId}`, { nextFollowUp: day });
      await queryClient.invalidateQueries({ queryKey: ["/api/portfolio"] });
      toast({ title: day ? `Follow-up set for ${formatBusinessDate(`${day.slice(0, 10)}T17:00:00Z`)}` : "Follow-up date cleared" });
    } catch (error) {
      toast({ title: "Follow-up not saved", description: plainError(error), variant: "destructive" });
    } finally { setSaving(null); }
  }

  const heading = (key: SortKey) => (
    <th scope="col" key={key} className="text-left font-medium" aria-sort={sort === key ? (reversed ? "descending" : "ascending") : "none"}>
      <button type="button" className="inline-flex min-h-11 items-center gap-1 hover:underline" onClick={() => sortBy(key)}>
        {SORTS.find(([k]) => k === key)![1]}{sort === key && (reversed ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />)}
      </button>
    </th>
  );
  const s = data?.summary;

  return (
    <CrmPage className="space-y-4 crm-domain-design crm-account-workspace">
      <CrmPageHeader title="My Portfolio" description={!s ? "Active merchants" : `${plural(s.total, filtered ? "matching merchant" : "active merchant")}: ${s.critical + s.high} at high risk, ${plural(s.totalOpenTickets, "open ticket")}, ${plural(s.totalOpenTasks, "open task")}`} />

      <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap">
        <div className="relative col-span-2 min-w-0 md:min-w-64 md:flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="min-h-11 pl-9 text-base" aria-label="Search all merchants" placeholder="Search by merchant, contact, phone or rep" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} />
        </div>
        <select className={selectClass} aria-label="Risk" value={risk} onChange={e => { setRisk(e.target.value); setOffset(0); }}><option value="">All risk levels</option>{RISKS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        {seesTeam && <select className={selectClass} aria-label="Rep" value={owner} onChange={e => { setOwner(e.target.value); setOffset(0); }}><option value="">All reps</option>{owners.data?.map(o => <option key={o.email} value={o.email}>{o.name ?? o.email}</option>)}</select>}
        <select className={`${selectClass} ${seesTeam ? "col-span-2" : ""} md:hidden`} aria-label="Sort by" value={sort} onChange={e => { setSort(e.target.value as SortKey); setReversed(false); setOffset(0); }}>{SORTS.map(([key, label]) => <option key={key} value={key}>Sort by {label.toLowerCase()}</option>)}</select>
      </div>

      {portfolio.isError ? <CrmDataState state="unavailable" message="Merchants could not be loaded." onRetry={() => void portfolio.refetch()} />
        : !data ? <CrmDataState state="loading" message="Loading merchants…" />
        : rows.length === 0 ? (
          <div className="rounded-lg border bg-card p-4 text-sm" data-testid="portfolio-empty">
            <p className="font-medium">{filtered ? "No merchants match" : "No merchants in the portfolio yet"}</p>
            <p className="mt-1 text-muted-foreground">{filtered ? "Change the search or filters to see more." : "A merchant appears here when one of its accounts is active and has an activation date."}</p>
            {filtered && <Button variant="outline" className="mt-3 min-h-11" onClick={() => { setDraft(""); setSearch(""); setRisk(""); setOwner(""); setOffset(0); }}>Clear filters</Button>}
          </div>
        ) : <>
          <ul className="space-y-3 md:hidden" aria-label="Merchants" aria-busy={portfolio.isPlaceholderData}>
            {rows.map(row => (
              <li key={row.id} className="rounded-lg border bg-card p-4" data-contact-id={row.id}>
                <Link href={`/dashboard/contacts/${row.id}`} className="flex min-h-11 flex-col justify-center font-medium"><span>{merchantName(row)}</span>{row.companyName && person(row) && <span className="text-sm font-normal text-muted-foreground">{person(row)}</span>}</Link>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div><dt className="text-muted-foreground">Risk</dt><dd><Risk row={row} /></dd></div>
                  <div><dt className="text-muted-foreground">Last contact</dt><dd>{formatAge(row.lastContactedAt)}</dd></div>
                  <div><dt className="text-muted-foreground">Open tickets</dt><dd className="tabular-nums">{row.openTickets}</dd></div>
                  <div><dt className="text-muted-foreground">Open tasks</dt><dd className="tabular-nums">{row.openTasks}</dd></div>
                  {seesTeam && <div><dt className="text-muted-foreground">Rep</dt><dd>{row.ownerName ?? row.ownerEmail ?? "Not assigned"}</dd></div>}
                  <div><dt className="text-muted-foreground">Next follow-up</dt><dd className="-ml-2"><FollowUp row={row} onSave={saveFollowUp} saving={saving !== null && saving === row.editableDealId} /></dd></div>
                </dl>
              </li>))}
          </ul>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block" role="region" aria-label="Merchants" aria-busy={portfolio.isPlaceholderData} tabIndex={0}>
            <table className="w-full text-sm [&_td]:px-3 [&_td]:!py-0 [&_th]:px-3">
              <thead className="border-b bg-muted/50"><tr>{(["name", "risk", "openTickets", "openTasks", "lastContact", "nextFollowUp"] as const).map(heading)}{seesTeam && <th scope="col" className="text-left font-medium">Rep</th>}</tr></thead>
              <tbody className="divide-y">{rows.map(row => (
                <tr key={row.id} data-contact-id={row.id} className="h-14 cursor-pointer hover:bg-muted/40" onClick={e => { if (!(e.target as HTMLElement).closest("a,button,[role=dialog]")) navigate(`/dashboard/contacts/${row.id}`); }}>
                  <td className="max-w-72"><Link href={`/dashboard/contacts/${row.id}`} className="block truncate font-medium hover:underline" title={merchantName(row)}>{merchantName(row)}</Link>{row.companyName && <span className="block truncate text-xs text-muted-foreground">{person(row)}</span>}</td>
                  <td className="whitespace-nowrap"><Risk row={row} /></td>
                  <td className="tabular-nums">{row.openTickets}</td>
                  <td className="tabular-nums">{row.openTasks}</td>
                  <td className="whitespace-nowrap">{formatAge(row.lastContactedAt)}</td>
                  <td className="whitespace-nowrap"><FollowUp row={row} onSave={saveFollowUp} saving={saving !== null && saving === row.editableDealId} /></td>
                  {seesTeam && <td className="max-w-40 truncate" title={row.ownerEmail ?? undefined}>{row.ownerName ?? row.ownerEmail ?? "Not assigned"}</td>}
                </tr>))}</tbody>
            </table>
          </div>
          <nav aria-label="Merchant pages" className="flex flex-wrap items-center gap-3 text-sm">
            <span>{offset + 1} to {offset + rows.length} of {data.total}</span>
            {data.total > 25 && <select className="min-h-11 rounded-md border bg-background px-3 text-base" aria-label="Merchants per page" value={pageSize} onChange={e => { setPageSize(Number(e.target.value) as 25 | 50 | 100); setOffset(0); }}>{[25, 50, 100].map(size => <option key={size} value={size}>{size} per page</option>)}</select>}
            {data.total > pageSize && <><Button variant="outline" className="min-h-11" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</Button>
              <Button variant="outline" className="min-h-11" disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>Next</Button></>}
          </nav>
        </>}

      <MerchantHandoffReview />
      <PortfolioEligibility />
      <p className="text-xs text-muted-foreground">Risk scores run from 0 to 100; higher means more likely to leave. They use processing volume, chargebacks, support tickets, survey answers, portal use and replies to outreach, and stay as they were on the day they were saved.</p>
    </CrmPage>
  );
}
