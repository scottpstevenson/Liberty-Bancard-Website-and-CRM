import type { ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { SlidersHorizontal, X } from "lucide-react";
import { Line } from "@/components/crm/RecordTable";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { destinationUrl, taskSelectionHref } from "@/lib/crm-destination-state";
import { apiRequest } from "@/lib/queryClient";
import { formatBusinessDate } from "@shared/crm-format";
import { lastContactChoices, nextStepChoices, type ColumnSort } from "@shared/crm-list-filters";

/** The one shape of a list's controls: search, one button for sort and filters, then a chip for each filter that is on.
 * Contacts, Companies and Leads share it, and all of it lives in the address so Back and a copied link show the same list. */
export function useListParams(pageKey: string) {
  const [location, setLocation] = useLocation(), search = useSearch(), params = new URLSearchParams(search);
  const update = (patch: Record<string, string>, keepPage = false) => {
    const next = new URLSearchParams(window.location.search);
    if (!keepPage) next.delete(pageKey);
    for (const [key, value] of Object.entries(patch)) if (value) next.set(key, value); else next.delete(key);
    setLocation(destinationUrl(location, next, window.location.hash));
  };
  const pageValue = params.get(pageKey) ?? "", page = /^[1-9]\d{0,5}$/.test(pageValue) ? Number(pageValue) : 1;
  return { location, search, get: (key: string) => params.get(key) ?? "", update, page, setPage: (next: number) => update({ [pageKey]: next > 1 ? String(next) : "" }, true) };
}
export const listSelect = "h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm";

export function FilterSelect({ id, label, value, onChange, all, options, testId }: { id: string; label: string; value: string; onChange: (value: string) => void; all: string; options: readonly (readonly [string, string])[]; testId?: string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
    <select id={id} data-testid={testId ?? id} className={listSelect} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{all}</option>
      {/* A value from an old link stays visible instead of looking like "all". */}
      {value && !options.some(([key]) => key === value) && <option value={value}>{value}</option>}
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></div>;
}
export const NextStepSelect = (props: { value: string; onChange: (value: string) => void }) => <FilterSelect id="filter-next-step" label="Next step" all="Any" options={Object.entries(nextStepChoices)} {...props} />;
export const LastContactSelect = (props: { value: string; onChange: (value: string) => void }) => <FilterSelect id="filter-last-contact" label="Last contact" all="Any time" options={Object.entries(lastContactChoices)} {...props} />;

type Staff = { id: string; name: string };
/** Everyone who may own a record. Managers only; a rep's list is already their own. */
export function useOwnerOptions(enabled: boolean): (readonly [string, string])[] {
  const { data } = useCrmQuery<Staff[]>({ queryKey: ["/api/records/staff", "", false], enabled, staleTime: 300_000, queryFn: async ({ signal }) => (await apiRequest("GET", "/api/records/staff?q=&reviewers=false", undefined, undefined, signal)).json() });
  return [["none", "No owner"], ...(Array.isArray(data) ? data.map((person) => [person.id, person.name] as const) : [])];
}
export const ownerLabel = (value: string, options: readonly (readonly [string, string])[]) => (value === "none" ? "No owner" : `Owner: ${options.find(([id]) => id === value)?.[1] ?? "one person"}`);

export type SortChoice = readonly [value: string, label: string];
/** On a phone the headings are gone, so this list is where the order is chosen. */
export function SortSelect({ value, onChange, choices, testId }: { value: string; onChange: (value: string) => void; choices: readonly SortChoice[]; testId?: string }) {
  return <div className="space-y-1.5"><Label htmlFor="list-order">Sort by</Label><select id="list-order" className={listSelect} value={value} onChange={(event) => onChange(event.target.value)} data-testid={testId}>
    {!choices.some(([key]) => key === value) && <option value={value}>Chosen column</option>}{choices.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>;
}
export const sortValue = (sort: ColumnSort | null) => (sort ? `${sort.field}.${sort.direction}` : "");

export function FilterButton({ count, open, onClick, testId }: { count: number; open: boolean; onClick: () => void; testId: string }) {
  return <Button variant="outline" className="min-h-11 shrink-0" onClick={onClick} aria-expanded={open} data-list-filters="" data-testid={testId}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /><span className="md:hidden">Sort and filter</span><span className="max-md:hidden">Filters</span>{count > 0 && ` (${count})`}</Button>;
}
/** A choice applies at once; the button counts what is behind the panel. */
export function FilterDrawer({ open, onOpenChange, result, onClear, clearTestId, testId, children }: { open: boolean; onOpenChange: (open: boolean) => void; result?: string; onClear: () => void; clearTestId?: string; testId?: string; children: ReactNode }) {
  return <RecordEditDrawer open={open} onOpenChange={onOpenChange} title="Sort and filter" testId={testId} onSubmit={() => onOpenChange(false)} submitLabel={result ? `Show ${result}` : "Show the list"} cancelLabel="Close"
    extraActions={<Button type="button" variant="ghost" className="min-h-11" onClick={onClear} data-testid={clearTestId}>Clear all</Button>}>{children}</RecordEditDrawer>;
}
/** Removing a filter removes its button, so the keyboard moves to the next filter, or to the filter button after the last one. */
function keepPlace(button: HTMLElement) {
  const item = button.closest("li"), next = item?.nextElementSibling ?? item?.previousElementSibling;
  (next?.querySelector<HTMLElement>("button") ?? document.querySelector<HTMLElement>("[data-list-filters]"))?.focus();
}
export function FilterChips({ items, onRemove, onClear, testId, clearTestId }: { items: readonly (readonly [key: string, label: string])[]; onRemove: (key: string) => void; onClear: () => void; testId?: string; clearTestId?: string }) {
  if (!items.length) return null;
  return <div className="flex flex-wrap items-center gap-2"><ul className="contents" aria-label="Filters that are on" data-testid={testId}>{items.map(([key, label]) => <li key={key} className="min-w-0">
    <button type="button" onClick={(event) => { keepPlace(event.currentTarget); onRemove(key); }} aria-label={`Remove filter ${label}`} className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border bg-card px-3 text-sm hover:bg-muted max-md:min-h-11" data-testid={`selected-filter-${key}`}><span className="truncate">{label}</span><X className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /></button></li>)}</ul>
    <button type="button" className="min-h-8 rounded-sm px-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" onClick={() => { document.querySelector<HTMLElement>("[data-list-filters]")?.focus(); onClear(); }} data-testid={clearTestId}>Clear all</button></div>;
}

export type NextStepFacts = { followUpAt: string | null; dealId: number | null; task: { id: number; title: string; dueAt: string | null } | null } | null | undefined;
/** Same order as the contact page: a dated follow-up on the deal, then the next open task. */
export function NextStep({ step }: { step: NextStepFacts }) {
  const link = (href: string | null, text: string, title = text) => (href
    ? <Link href={href} title={title} className="block truncate hover:underline max-md:whitespace-normal max-md:py-3">{text}</Link> : <Line title={title}>{text}</Line>);
  if (step?.followUpAt) {
    const late = Date.parse(step.followUpAt) < Date.now(), text = `Follow up ${formatBusinessDate(step.followUpAt)}`;
    return <>{link(step.dealId ? `/dashboard/pipeline?id=${step.dealId}` : null, text)}{late && <Line className="text-xs text-destructive">Overdue</Line>}</>;
  }
  if (step?.task) return <>{link(taskSelectionHref(step.task.id), step.task.title)}{step.task.dueAt && <Line muted className={Date.parse(step.task.dueAt) < Date.now() ? "text-destructive" : undefined}>{`Due ${formatBusinessDate(step.task.dueAt)}`}</Line>}</>;
  return <span className="block truncate text-muted-foreground">No next step</span>;
}
