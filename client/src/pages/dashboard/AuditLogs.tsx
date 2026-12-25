import { useState } from "react";
import { Link } from "wouter";
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal } from "lucide-react";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { zonedWallTimeToUtcMs } from "@/lib/zoned-time";

interface AuditLogEntry {
  id: number;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  details: Record<string, unknown> | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  actorType: string | null;
  actorId: string | null;
  createdAt: string;
}

const ENTITY_TYPES: Record<string, string> = {
  all: "All records", contact: "Contacts", deal: "Deals", task: "Tasks", document: "Documents", workflow: "Workflows",
  merchant_application: "Merchant applications", onboarding_step: "Onboarding steps", commission_tier: "Commission tiers",
  residual_report: "Residual reports", inbound_request: "Website requests", user: "Users", system: "CRM settings and upkeep",
};
const ACTOR_TYPES: Record<string, string> = { all: "Anyone", user: "A person", ai: "AI", system: "The CRM itself" };
/** Stored event codes whose words alone would not make sense to a reader. */
const ACTIONS: Record<string, string> = {
  production_seed_convergence_completed: "Standard setup checked", contact_marked_dnc: "Contact marked do not contact",
  zerobounce_auto_run_updated: "Automatic email checking changed", rev06a_credential_probe_recorded: "Payment connection checked",
  rev06a_sandbox_merchant_key_verified: "Test payment key checked", cro03a_policy_activated: "Tracking policy turned on",
  mi09_pool_authority_decision_updated: "Shared lead list setting changed", document_view: "Document opened",
  work_trash: "Work moved to Trash", work_restore: "Work restored from Trash", inbound_assignment_decided: "Website request assigned",
};
const OPENABLE: Record<string, (id: number) => string> = { contact: (id) => `/dashboard/contacts/${id}`, deal: (id) => `/dashboard/deals/${id}` };

const HIDDEN_FIELDS = new Set([
  "updatedAt", "createdAt", "version", "archivedAt", "scoreBreakdown",
  "dealBlueprint", "savingsProposal", "boardingLog", "linkedinEnrichmentLog",
]);

function formatFieldName(key: string): string {
  return plainLabel(key.replace(/([A-Z])/g, " $1"));
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "string" && val === "") return "—";
  if (typeof val === "object") return JSON.stringify(val).slice(0, 80);
  if (typeof val === "string" && /^\d{4}-\d\d-\d\dT\d\d:/.test(val)) return formatBusinessDateTime(val);
  return String(val);
}

function computeDiff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  if (!after) return [];
  const allKeys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  const changes: Array<{ field: string; from: string; to: string }> = [];
  for (const key of allKeys) {
    if (HIDDEN_FIELDS.has(key)) continue;
    const oldStr = formatValue(before?.[key] ?? null);
    const newStr = formatValue(after[key] ?? null);
    if (oldStr !== newStr) changes.push({ field: formatFieldName(key), from: oldStr, to: newStr });
  }
  return changes;
}

const actionLabel = (action: string) => ACTIONS[action] ?? plainLabel(action);

function AuditLogRow({ entry, staff }: { entry: AuditLogEntry; staff: Map<string, string> }) {
  const [expanded, setExpanded] = useState(false);
  // Without a "before" copy there is nothing to compare, so nothing is claimed about what changed.
  const diff = entry.beforeState ? computeDiff(entry.beforeState, entry.afterState) : [];
  const who = entry.actorType === "ai" ? "AI" : entry.actorType === "system" ? "The CRM"
    : entry.userId ? staff.get(entry.userId) ?? "A user no longer listed" : "A person (name not recorded)";
  const name = entry.details && typeof entry.details.name === "string" ? entry.details.name : null;
  const open = entry.entityId != null ? OPENABLE[entry.entityType]?.(entry.entityId) : undefined;

  return (
    <li className="px-4 py-2.5" data-testid={`audit-row-${entry.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="min-w-0 break-words text-sm font-medium" data-testid={`audit-action-${entry.id}`}>{actionLabel(entry.action)}{name && <span className="font-normal">: {name}</span>}</p>
        <p className="text-xs text-muted-foreground" data-testid={`audit-time-${entry.id}`}>{formatBusinessDateTime(entry.createdAt)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
        <span data-testid={`audit-actor-${entry.id}`}>{who}</span>
        {open && <Link href={open} className="inline-flex min-h-6 items-center text-primary underline underline-offset-4 max-md:min-h-11">Open {entry.entityType}</Link>}
        {diff.length > 0 && <button type="button" className="inline-flex min-h-6 items-center gap-1 underline underline-offset-4 hover:text-foreground max-md:min-h-11" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} data-testid={`audit-toggle-${entry.id}`}>
          {plural(diff.length, "field")} changed {expanded ? <ChevronUp className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3 w-3" aria-hidden="true" />}
        </button>}
        <details><summary className="inline-flex min-h-6 cursor-pointer items-center underline underline-offset-4 max-md:min-h-11">Details</summary>
          <p className="break-all pb-1 text-xs">Event {entry.action}, record type {entry.entityType}{entry.entityId != null && `, record ${entry.entityId}`}{entry.actorId && `, made by ${entry.actorId}`}, entry {entry.id}</p>
        </details>
      </div>
      {expanded && <dl className="mt-1 space-y-1 border-l-2 pl-3 text-sm" data-testid={`audit-diff-${entry.id}`}>
        {diff.map((d) => <div key={d.field} className="break-words"><dt className="inline font-medium">{d.field}: </dt><dd className="inline">from <span className="text-muted-foreground">{d.from === "—" ? "blank" : d.from}</span> to <span>{d.to === "—" ? "blank" : d.to}</span></dd></div>)}
      </dl>}
    </li>
  );
}

function buildQueryString(filters: Record<string, string>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v && v !== "all") params.set(k, v);
  }
  return params.toString();
}

const AUDIT_PAGE_SIZE = 100;

type Filters = { entityType: string; actorType: string; entityId: string; actorId: string; userId: string; startDate: string; endDate: string };
const NO_FILTERS: Filters = { entityType: "all", actorType: "all", entityId: "", actorId: "", userId: "all", startDate: "", endDate: "" };
const easternIso = (date: string, time: string) => new Date(zonedWallTimeToUtcMs(`${date}T${time}`, "America/New_York")).toISOString();
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export default function AuditLogs() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [applied, setApplied] = useState(NO_FILTERS);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const [pageLimit, setPageLimit] = useState(AUDIT_PAGE_SIZE);
  const set = (change: Partial<Filters>) => { setProblem(""); setFilters((f) => ({ ...f, ...change })); };

  const people = useCrmQuery<Array<{ id: string; name: string }>>({
    queryKey: ["/api/records/staff", "names"], staleTime: 300_000,
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/records/staff?q=&reviewers=false", undefined, undefined, signal)).json(),
  });
  const staffList = Array.isArray(people.data) ? people.data : [];
  const staff = new Map(staffList.map((person) => [person.id, person.name]));

  const qs = buildQueryString({
    entityType: applied.entityType, actorType: applied.actorType, entityId: applied.entityId, actorId: applied.actorId, userId: applied.userId,
    startDate: applied.startDate ? easternIso(applied.startDate, "00:00") : "",
    endDate: applied.endDate ? new Date(Date.parse(easternIso(nextDay(applied.endDate), "00:00")) - 1).toISOString() : "",
    limit: String(pageLimit),
  });
  const { data: logs, isLoading, isError, isFetching, refetch } = useCrmQuery<AuditLogEntry[]>({
    queryKey: ["/api/audit-logs", qs],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/audit-logs?${qs}`, undefined, undefined, signal)).json(),
    staleTime: 30000,
  });

  const chosen = Object.keys(NO_FILTERS).filter((key) => applied[key as keyof Filters] !== NO_FILTERS[key as keyof Filters]).length;
  const applyFilters = () => {
    if (filters.startDate && filters.endDate && filters.endDate < filters.startDate) return setProblem("Choose an end date on or after the start date.");
    setApplied({ ...filters, actorId: filters.actorId.trim() }); setPageLimit(AUDIT_PAGE_SIZE); setOpen(false);
  };
  const resetFilters = () => { setProblem(""); setFilters(NO_FILTERS); setApplied(NO_FILTERS); setPageLimit(AUDIT_PAGE_SIZE); setOpen(false); };

  return (
    <div className="space-y-4" data-testid="audit-logs-page">
      <CrmPageHeader title="Audit log" description="Who changed what, and when. Entries cannot be edited or deleted here."
        secondaryActions={<>
          <Button variant="outline" className="min-h-11 gap-2" onClick={() => { setFilters(applied); setOpen(true); }} data-testid="audit-filters"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{chosen ? `Filters (${chosen})` : "Filters"}</Button>
          <Button variant="outline" className="min-h-11 gap-2" disabled={isFetching} onClick={() => refetch()} data-testid="button-refresh-logs"><RotateCcw className="h-4 w-4" aria-hidden="true" />Refresh</Button>
        </>} />

      <RecordEditDrawer open={open} onOpenChange={setOpen} title="Filter the audit log" submitLabel="Show entries" submitTestId="button-apply-filters" onSubmit={applyFilters}
        extraActions={<Button type="button" variant="ghost" className="min-h-11" onClick={resetFilters} data-testid="button-reset-filters">Clear all</Button>}>
        <div className="space-y-1">
          <Label htmlFor="audit-type">Kind of record</Label>
          <Select value={filters.entityType} onValueChange={(v) => set({ entityType: v })}>
            <SelectTrigger id="audit-type" className="min-h-11" data-testid="filter-entity-type"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(ENTITY_TYPES).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-record">Record number (optional)</Label>
          <Input id="audit-record" inputMode="numeric" maxLength={9} value={filters.entityId} onChange={(e) => set({ entityId: e.target.value.replace(/\D/g, "") })} className="min-h-11" data-testid="filter-entity-id" />
          <p className="text-xs text-muted-foreground">The number at the end of the web address when the record is open.</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-actor-type">Changed by</Label>
          <Select value={filters.actorType} onValueChange={(v) => set({ actorType: v, actorId: "", userId: "all" })}>
            <SelectTrigger id="audit-actor-type" className="min-h-11" data-testid="filter-actor-type"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(ACTOR_TYPES).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {filters.actorType === "user" && <div className="space-y-1">
          <Label htmlFor="audit-person">Person</Label>
          <Select value={filters.userId} onValueChange={(v) => set({ userId: v })}>
            <SelectTrigger id="audit-person" className="min-h-11" data-testid="filter-user"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Any person</SelectItem>{staffList.map((person) => <SelectItem key={person.id} value={person.id}>{person.name || "Name not recorded"}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
        {filters.actorType === "ai" && <div className="space-y-1">
          <Label htmlFor="audit-ai">AI assistant name (optional)</Label>
          <Input id="audit-ai" maxLength={100} value={filters.actorId} onChange={(e) => set({ actorId: e.target.value })} className="min-h-11" data-testid="filter-actor-id" />
        </div>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="audit-from">From</Label><Input id="audit-from" type="date" value={filters.startDate} onChange={(e) => set({ startDate: e.target.value })} className="min-h-11" data-testid="filter-start-date" /></div>
          <div className="space-y-1"><Label htmlFor="audit-to">To</Label><Input id="audit-to" type="date" value={filters.endDate} onChange={(e) => set({ endDate: e.target.value })} className="min-h-11" data-testid="filter-end-date" /></div>
        </div>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </RecordEditDrawer>

      {isLoading ? <CrmDataState state="loading" message="Loading the audit log…" />
        : isError || !logs ? <CrmDataState state="unavailable" message="The audit log could not be read. Try again." onRetry={() => void refetch()} />
        : logs.length === 0 ? <div data-testid="audit-empty"><CrmDataState state={chosen ? "no-match" : "empty"} message={chosen ? "No entries match these filters. Clear them to see everything." : "Nothing recorded yet. Changes to records appear here."} /></div>
        : <div className="rounded-lg border bg-card" data-testid="audit-log-list">
          <p className="border-b px-4 py-2 text-sm text-muted-foreground" role="status">{logs.length >= pageLimit ? `Newest ${logs.length} entries` : plural(logs.length, "entry", "entries")}</p>
          <ul className="divide-y" data-testid="audit-entries">{logs.map((entry) => <AuditLogRow key={entry.id} entry={entry} staff={staff} />)}</ul>
          {logs.length >= pageLimit && <div className="border-t p-3 text-center" data-testid="audit-load-more-row">
            <Button variant="outline" className="min-h-11" onClick={() => setPageLimit((p) => p + AUDIT_PAGE_SIZE)} data-testid="button-audit-load-more">Load {AUDIT_PAGE_SIZE} more</Button>
          </div>}
        </div>}
    </div>
  );
}
