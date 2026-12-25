import { DirectoryFreshnessNotice } from "./DirectoryFreshness";
import type { DirectoryFreshness } from "@shared/directory-snapshot";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { RefreshCw } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { formatBusinessDateTime } from "@shared/crm-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CrmPage } from "@/components/crm/CrmPresentation";
import { ReadProblem } from "@/components/crm/ReadAge";
import { Line, RecordTable, type RecordColumn } from "@/components/crm/RecordTable";
import { directoryHref, directoryMatch, directoryName, directoryReasons, directoryStatus, type DirectoryRow } from "@/lib/directory-words";

const endpoint = "/api/admin/crm-directory";
const PAGE = 25;
type Count = "contacts" | "active" | "in_scope" | "linked" | "matched" | "suggested" | "uncertain" | "websites" | "priority";
type Inventory = Record<Count, string> & { saved: string | null; items: DirectoryRow[]; freshness?: DirectoryFreshness; historical_direct?: string; affiliated?: string; confirmed_location?: string; parent_only?: string; affiliation_uncertain?: string; unmatched?: string };
type List = { key: string; name: string; about: string; count?: (d: Inventory) => number };

const main: List[] = [
  { key: "priority", name: "Best contacts", about: "One owner or senior person per business website, with a personal work email.", count: d => Number(d.priority) },
  { key: "websites", name: "One per website", about: "The strongest contact for each business website, whatever their title.", count: d => Number(d.websites) },
  { key: "holds", name: "Matches to check", about: "Contacts whose business is not certain. Compare the name, website and address.", count: d => Number(d.suggested) + Number(d.uncertain) },
  { key: "businesses", name: "Businesses", about: "Every active business record.", count: d => Number(d.in_scope) },
];
const more: List[] = [
  { key: "people", name: "All active contacts", about: "Every active contact, best record first.", count: d => Number(d.active) },
  { key: "linked", name: "Contacts linked to a business", about: "Contacts tied to a business record.", count: d => Number(d.linked) },
  { key: "matched", name: "Matched automatically", about: "Contacts matched to a business by name, website or address.", count: d => Number(d.matched) },
  { key: "shared", name: "Shared email addresses", about: "Contacts that use the same email address as another contact." },
  { key: "duplicates", name: "Repeated records", about: "Records that look like a copy of another person or place." },
  { key: "excluded", name: "Archived and test records", about: "Records left out of the lists above." },
];
const lists = [...main, ...more];

const columns: RecordColumn<DirectoryRow & { id: string }>[] = [
  { key: "name", name: "Name", label: "Name", width: "26%", cell: row => <><Link className="block truncate font-medium hover:underline" href={directoryHref(row)} title={directoryName(row)}>{directoryName(row)}</Link>{row.title && <Line muted>{row.title}</Line>}</> },
  { key: "business", name: "Business", label: "Business", width: "34%", cell: row => {
    const company = row.kind === "business" ? "" : row.company?.trim() ?? "", match = directoryMatch(row);
    return <>{company && <Line>{company}</Line>}{match && <Line muted={!!company} className="max-md:whitespace-normal">{match}</Line>}{!company && !match && <span className="text-muted-foreground">—</span>}</>;
  } },
  { key: "status", name: "Status", label: "Status", width: "18%", cell: row => {
    const status = directoryStatus(row);
    return <Badge variant="outline" className={cn("max-w-full whitespace-normal font-medium", status.tone === "good" && "border-emerald-600/40 text-emerald-700 dark:text-emerald-400", status.tone === "attention" && "border-amber-600/50 text-amber-800 dark:text-amber-300")}>{status.label}</Badge>;
  } },
  { key: "score", name: "Profile completeness", label: "Profile completeness", width: "22%", cell: row => <><span className="font-semibold tabular-nums">{row.score}</span><Line muted className="max-md:whitespace-normal">{directoryReasons(row)}</Line></> },
];

/** Who to contact at each business, from the saved list. Reading or rebuilding it never sends anything. */
export function DirectoryPanel() {
  const [view, setView] = useState("priority"), [page, setPage] = useState(0), [, navigate] = useLocation();
  const query = useQuery<Inventory>({
    queryKey: [endpoint, view, page], retry: false, refetchOnWindowFocus: false, staleTime: 0, placeholderData: keepPreviousData,
    queryFn: async () => (await apiRequest("GET", `${endpoint}?view=${view}&page=${page}`)).json(),
  });
  const refresh = useMutation({
    mutationFn: () => apiRequest("POST", endpoint + "/refresh", { action: "refresh-directory-v1" }),
    onSuccess: async () => { setPage(0); toast({ title: "List updated" }); await query.refetch(); },
  });
  const d = query.data, list = lists.find(item => item.key === view)!, total = d?.saved ? list.count?.(d) : undefined;
  const show = (key: string) => { setView(key); setPage(0); };
  const rows = (d?.items ?? []).slice(0, PAGE).map(row => ({ ...row, id: `${row.kind}-${row.source_id}` }));
  const update = <Button variant="outline" className="min-h-11 aria-disabled:opacity-60 md:min-h-9" aria-disabled={refresh.isPending} onClick={() => { if (!refresh.isPending) refresh.mutate(); }} data-testid="button-refresh-directory">
    <RefreshCw className={cn("mr-1.5 h-4 w-4", refresh.isPending && "motion-safe:animate-spin")} aria-hidden="true" />{refresh.isPending ? "Updating" : d?.saved ? "Update list" : "Build the list"}
  </Button>;

  return <CrmPage className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <PageTitle>Directory</PageTitle>
        <p className="mt-1 text-muted-foreground">Who to contact at each business.{d?.saved && ` Updated ${formatBusinessDateTime(d.saved)}.`}</p>
      </div>
      {d && update}
    </header>
    {refresh.isError && <p role="alert" className="text-destructive">The update could not be confirmed. Reload the page and check the updated time before trying again.</p>}
    {query.isError && <ReadProblem error={query.error} subject="The directory" onRetry={() => void query.refetch()} retrying={query.isFetching} />}
    {!d && !query.isError && <div role="status" aria-label="Loading the directory" className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>}
    {d && !d.saved && <p className="rounded-lg border p-6 text-muted-foreground">The list has not been built yet. Build it to see the best contact at each business. This reads existing records and sends nothing.</p>}
    <DirectoryFreshnessNotice freshness={d?.freshness} />
    {d?.saved && <>
      {d.affiliated != null && <section aria-label="Business affiliations" className="flex flex-wrap gap-4 text-sm">
        {Object.entries({"Verified affiliations":d.affiliated,"Confirmed location":d.confirmed_location,"Parent company only":d.parent_only,"Uncertain affiliation":d.affiliation_uncertain,"Unmatched":d.unmatched}).map(([label,count]) =>
          <span key={label}>{label} <strong>{count == null ? "—" : Number(count).toLocaleString("en-US")}</strong></span>)}
        <p className="basis-full text-muted-foreground">Stored direct business links: {d.historical_direct ?? "—"}. A location takes precedence over a parent company. Direct links can also count as verified affiliations, so these totals overlap.</p>
      </section>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Directory lists">
        {main.map(item => <Button key={item.key} variant={view === item.key ? "secondary" : "ghost"} aria-pressed={view === item.key} className={cn("min-h-11 gap-2 border md:min-h-9", view === item.key ? "border-primary/40" : "border-transparent")} onClick={() => show(item.key)} data-testid={`directory-list-${item.key}`}>
          {item.name}<span className="tabular-nums text-muted-foreground">{item.count!(d).toLocaleString("en-US")}</span>
        </Button>)}
        <select aria-label="More lists" className="h-11 max-w-full rounded-md border bg-background px-3 text-base md:h-9 md:text-sm" value={more.some(item => item.key === view) ? view : ""} onChange={event => event.target.value && show(event.target.value)}>
          <option value="">More lists</option>
          {more.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
        </select>
      </div>
      <p className="text-muted-foreground" data-testid="directory-list-about">{list.about}</p>
      <div className={cn(query.isPlaceholderData && "opacity-60")} aria-busy={query.isPlaceholderData}>
        {rows.length ? <RecordTable caption={list.name} columns={columns} rows={rows} onOpen={row => navigate(directoryHref(row))} testId="directory-table" />
          : <p className="rounded-lg border p-6 text-muted-foreground">Nothing in this list.</p>}
      </div>
      {(page > 0 || d.items.length > PAGE) && <nav aria-label="Directory pages" className="flex items-center gap-3">
        <Button variant="outline" className="min-h-11 md:min-h-9" disabled={!page || query.isPlaceholderData} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="tabular-nums text-muted-foreground">{(page * PAGE + 1).toLocaleString("en-US")}–{(page * PAGE + rows.length).toLocaleString("en-US")}{total !== undefined && ` of ${total.toLocaleString("en-US")}`}</span>
        <Button variant="outline" className="min-h-11 md:min-h-9" disabled={d.items.length <= PAGE || query.isPlaceholderData} onClick={() => setPage(page + 1)}>Next</Button>
      </nav>}
      <details className="text-muted-foreground"><summary className="inline-flex min-h-11 cursor-pointer items-center">How profile completeness works</summary>
        <p className="max-w-[75ch] pb-2">Profile completeness measures available evidence only. It allocates 40 for an owner, executive or finance title, 30 for an email at the company website, 20 when the email contains their name and 10 when they are linked to a business. It does not mean the person agreed to hear from us or that an email will arrive. Update the list after an import or a batch of edits.</p>
      </details>
    </>}
  </CrmPage>;
}
