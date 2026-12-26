import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Ban, Columns3, Phone, Plus, Search, UserCheck } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import SavedFilterBar from "@/components/SavedFilterBar";
import { useArchiveReview } from "@/components/crm/ArchiveReview";
import { BulkRecordImpactReview, type BulkListFilter } from "@/components/crm/BulkRecordImpactReview";
import { ContactChangeDrawer, type ChangeableContact, type ContactChange } from "@/components/crm/ContactChangeDrawer";
import { ContactCreateDrawer } from "@/components/crm/ContactCreateDrawer";
import { ContactDuplicateFinder } from "@/components/crm/ContactDuplicateFinder";
import { ContactListFilters, activeContactFilters, emailMarks, filterLabel } from "@/components/crm/ContactListFilters";
import { ContactMessageDrawer } from "@/components/crm/ContactMessageDrawer";
import { ContactProfileEditor } from "@/components/crm/ContactProfileEditor";
import { ContactSearchInput } from "@/components/crm/ContactSearchInput";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { FilterButton, FilterChips, NextStep, ownerLabel, sortValue, useOwnerOptions, type NextStepFacts, type SortChoice } from "@/components/crm/ListControls";
import { Line, RecordTable, type RecordColumn } from "@/components/crm/RecordTable";
import { RowMenu } from "@/components/crm/RowMenu";
import { WorkflowHelp } from "@/components/crm/WorkflowHelp";
import { useTour } from "@/components/tour/TourContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { ToastAction } from "@/components/ui/toast";
import { useAuth } from "@/hooks/use-auth";
import { useConfirmationFailedBatch } from "@/hooks/use-confirmation-failed-batch";
import { useContacts, useContactsFacets } from "@/hooks/use-contacts";
import { useIsMobile } from "@/hooks/use-mobile";
import { useCrmActorIdentity, useCrmQuery } from "@/hooks/use-crm-query";
import { useRecoveryReview } from "@/hooks/use-recovery-review";
import { retentionLabel, useRecoveryStates } from "@/hooks/use-recovery-states";
import { publishSavedViewLayout, useSavedViewLayout } from "@/hooks/use-saved-view-layout";
import { useToast } from "@/hooks/use-toast";
import { contactReach } from "@shared/contact-reach";
import { dueText } from "@/lib/due-text";
import { PhoneLink } from "@/components/crm/ReachLinks";
import { rememberReturnUrl } from "@/lib/crm-return-context";
import { destinationUrl, peopleState } from "@/lib/crm-destination-state";
import { exportToCSV } from "@/lib/export-csv";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { contactStatuses, readableCode, recordedEmail } from "@/lib/record-text";
import { formatAge, formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { contactSortFields, readColumnSort, type ColumnSort } from "@shared/crm-list-filters";
import { rememberOpener } from "@/lib/return-focus";
import { savedContactKeys } from "@shared/liberty-saved-view";

type ContactRow = {
  id: number; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null; status: string | null;
  vertical: string | null; rawVertical?: string | null; tags: string[] | null; nextSlaDueAt?: string | null; leadSource: string | null; lifecycleState: string | null; emailStatus: string | null;
  doNotContact?: boolean; optOutStatus?: string | null; optOutChannel?: string | null; assignedTo: string | null; assignedToName?: string | null; archivedAt: string | null; editVersion: number; lifecycleVersion: number; recordClass: string;
  updatedAt: string | null; lastContactedAt: string | null; lastCommunicationAt?: string | null; nextAllowedContactDate?: string | null; createdAt: string | null;
  nextStep?: NextStepFacts;
};

/** Visible, accessible name for a contact link; records without a person name fall back to company, email, then id. */
function contactLinkLabel(c: { id: number; firstName?: string | null; lastName?: string | null; companyName?: string | null; email?: string | null }): string {
  return [c.firstName, c.lastName].map((v) => (v ?? "").trim()).filter(Boolean).join(" ") || (c.companyName ?? "").trim() || recordedEmail(c.email) || `Contact #${c.id}`;
}
const none = (text: string) => <span className="block truncate text-muted-foreground">{text}</span>;
const age = (value: string | null | undefined) => (value ? <Line title={formatBusinessDate(value)}>{`${formatAge(value)} ago`}</Line> : none("None recorded"));

type ColumnKey = "phone" | "email" | "owner" | "status" | "next" | "lifecycle" | "industry" | "tags" | "score" | "source" | "contacted" | "touch" | "updated";
/** Everything except the name, which is always first and carries the company under it. Weights share the width, so the table never scrolls sideways. */
const optionalColumns: Record<ColumnKey, { name: string; weight: number; sort?: (typeof contactSortFields)[number]; cell: (row: ContactRow) => ReactNode; empty?: (row: ContactRow) => boolean }> = {
  phone: { name: "Phone", sort: "phone", weight: 18, empty: (c) => !c.phone, cell: (c) => (c.phone ? <PhoneLink phone={c.phone} person={c} /> : none("Not recorded")) },
  email: { name: "Email", sort: "email", weight: 20, empty: (c) => !recordedEmail(c.email), cell: (c) => { const email = recordedEmail(c.email); return email ? <Line className="max-md:whitespace-normal max-md:break-all">{email}</Line> : none("Not recorded"); } },
  owner: { name: "Owner", sort: "owner", weight: 13, cell: (c) => (c.assignedTo ? <Line>{c.assignedToName ?? "Name not available"}</Line> : none("No owner")) },
  status: { name: "Status", sort: "status", weight: 12, cell: (c) => (c.status ? <Badge variant="outline" className="max-w-full"><span className="truncate">{c.status}</span></Badge> : none("Not set")) },
  next: { name: "Next step", sort: "nextStep", weight: 20, cell: (c) => <NextStep step={c.nextStep} /> },
  lifecycle: { name: "Lifecycle", sort: "lifecycle", weight: 13, empty: (c) => !c.lifecycleState, cell: (c) => (c.lifecycleState ? <Line>{readableCode(c.lifecycleState)}</Line> : none("Not set")) },
  industry: { name: "Industry", sort: "vertical", weight: 13, empty: (c) => !c.vertical, cell: (c) => (c.vertical ? <Line>{c.vertical}</Line> : none("Not recorded")) },
  tags: { name: "Tags", weight: 13, empty: (c) => !c.tags?.length, cell: (c) => (c.tags?.length ? <Line>{c.tags.join(", ")}</Line> : none("None")) },
  score: { name: "Reply due", weight: 9, empty: (c) => !c.nextSlaDueAt, cell: (c) => c.nextSlaDueAt ? <Line>{formatBusinessDateTime(c.nextSlaDueAt)}</Line> : none("No deadline") },
  source: { name: "Source", sort: "source", weight: 12, empty: (c) => !c.leadSource, cell: (c) => (c.leadSource ? <Line>{readableCode(c.leadSource)}</Line> : none("Not recorded")) },
  contacted: { name: "Last contacted", sort: "lastContacted", weight: 13, empty: (c) => !c.lastContactedAt, cell: (c) => age(c.lastContactedAt) },
  touch: { name: "Last message or call", weight: 14, empty: (c) => !c.lastCommunicationAt, cell: (c) => age(c.lastCommunicationAt) },
  updated: { name: "Last updated", sort: "lastActivity", weight: 13, cell: (c) => age(c.updatedAt) },
};
/** Dropped first when the page is too narrow for every chosen column. */
const narrowOrder: ColumnKey[] = ["email", "touch", "contacted", "updated", "source", "tags", "industry", "owner", "score", "lifecycle", "phone", "status", "next"];
function wideOnly(columns: ColumnKey[]) {
  const dropped = new Set<ColumnKey>(), room = 48;
  let used = columns.reduce((sum, key) => sum + optionalColumns[key].weight, 0);
  for (const key of narrowOrder) if (used > room && columns.includes(key)) { dropped.add(key); used -= optionalColumns[key].weight; }
  return dropped;
}
const defaultColumns: ColumnKey[] = ["phone", "email", "owner", "status", "next"], mostColumns = 7;
/** Column names a saved view may carry; the name and company are always shown. */
const savedNames: Record<string, ColumnKey> = { email: "email", phone: "phone", vertical: "industry", tags: "tags", status: "status", lifecycle: "lifecycle", lastActivity: "updated", lastContacted: "contacted", lastTouch: "touch", owner: "owner" };
const isColumn = (key: unknown): key is ColumnKey => typeof key === "string" && Object.hasOwn(optionalColumns, key);
function useContactColumns() {
  const actor = useCrmActorIdentity(), { user } = useAuth(), key = `crm-contact-columns:${user?.id ?? ""}`, layout = useSavedViewLayout("contact");
  const read = () => { try { const saved = JSON.parse(localStorage.getItem(key) ?? "null"); if (Array.isArray(saved)) return saved.filter(isColumn).slice(0, mostColumns); } catch { /* storage is off or unreadable */ } return defaultColumns; };
  const [stored, setStored] = useState(read);
  useEffect(() => setStored(read()), [key]);
  const fromView = layout.columns.map((name) => savedNames[name]).filter(isColumn).slice(0, mostColumns);
  const columns = fromView.length ? fromView : stored;
  const choose = (next: ColumnKey[] | null) => {
    const columnsNow = next ?? defaultColumns;
    setStored(columnsNow);
    try { if (next) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); } catch { /* this visit only */ }
    // A saved view brought its own columns. Your own choice replaces them.
    if (layout.columns.length) publishSavedViewLayout("contact", actor, { ...layout, columns: [] });
  };
  return { columns, choose, layout, clearSort: () => { if (layout.sorts.length) publishSavedViewLayout("contact", actor, { ...layout, sorts: [] }); } };
}

const sorts: SortChoice[] = [["", "Newest first"], ["name.asc", "Name, A to Z"], ["name.desc", "Name, Z to A"], ["nextStep.asc", "Next step due first"], ["lastContacted.desc", "Contacted most recently"],
  ["lastContacted.asc", "Longest since contact"], ["owner.asc", "Owner, A to Z"], ["status.asc", "Status, A to Z"], ["lastActivity.desc", "Updated most recently"]];
/** Order names from older links and saved views, in today's words. */
const olderSorts: Record<string, string> = { activity_desc: "lastContacted.desc", activity_asc: "lastContacted.asc", score_desc: "lastActivity.desc", leadScore: "lastActivity.desc", alpha: "name.asc", name: "name.asc", updatedAt: "lastActivity.desc", createdAtAsc: "created.asc" };
const exportColumns = [
  { key: "firstName", label: "First Name" }, { key: "lastName", label: "Last Name" }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "companyName", label: "Company" },
  { key: "status", label: "Status" }, { key: "emailStatus", label: "Email Status" }, { key: "createdAt", label: "Created At" },
];
function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${new Date().toISOString().split("T")[0]}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Contacts tab. Search, filters, order and page live in the address bar, so a link or Back returns to the same list. */
export default function Contacts() {
  const [location, setLocation] = useLocation(), search = useSearch(), { user } = useAuth(), { openTour } = useTour(), { toast } = useToast();
  const isManagerOrAdmin = user?.role === "admin" || user?.role === "manager", assignmentFilterSupported = !!user?.email?.trim();
  const parsedPeople = peopleState(search, isManagerOrAdmin, assignmentFilterSupported), peopleParams = parsedPeople.params;
  const creatingContact = new URLSearchParams(search).get("create") === "contact";
  if (creatingContact) peopleParams.set("create", "contact");
  // A Contact opened from this list returns here, with the same filters, search and page.
  useEffect(() => { rememberReturnUrl("people", user?.id, `${location}${search ? `?${search.replace(/^\?/, "")}` : ""}`); }, [location, search, user?.id]);
  useEffect(() => {
    if (!parsedPeople.issues.length && peopleParams.toString() !== new URLSearchParams(search).toString()) setLocation(destinationUrl(location, peopleParams, window.location.hash), { replace: true });
  }, [search, location, setLocation]);
  const peoplePath = location === "/dashboard/contacts-leads" ? "/dashboard/contacts-leads" : "/dashboard/contacts";
  const requestedSize = Number(peopleParams.get("limit") ?? 50), pageSize = [25, 50, 100].includes(requestedSize) ? requestedSize : 50;
  const offsetParam = Number(peopleParams.get("offset") ?? "0"), offset = Number.isSafeInteger(offsetParam) && offsetParam >= 0 ? Math.floor(offsetParam / pageSize) * pageSize : 0;
  const page = offset / pageSize;
  const setPage = (next: number) => {
    const params = new URLSearchParams(search);
    if (next > 0) params.set("offset", String(next * pageSize)); else params.delete("offset");
    setLocation(destinationUrl(peoplePath, params, window.location.hash));
  };
  const pendingParams = useRef<{ source: string; params: URLSearchParams; scheduled: boolean }>();
  const updatePeopleParam = (key: string, value: string) => {
    // Several filters changed in one tick become one navigation, so none is lost against a captured address.
    if (pendingParams.current?.source !== search) pendingParams.current = { source: search, params: new URLSearchParams(search), scheduled: false };
    const pending = pendingParams.current;
    if (value) pending.params.set(key, value); else pending.params.delete(key);
    pending.params.delete("offset");
    if (pending.scheduled) return;
    pending.scheduled = true;
    queueMicrotask(() => {
      setLocation(destinationUrl(peoplePath, pending.params, window.location.hash));
      if (pendingParams.current === pending) pendingParams.current = undefined;
    });
  };

  const searchTerm = peopleParams.get("search") ?? "", sortParam = peopleParams.get("sort") ?? "", sort = olderSorts[sortParam] ?? sortParam, showArchived = peopleParams.get("archived") === "true", statusFilter = peopleParams.get("status") ?? "";
  // Real contacts only, unless an administrator picks another type. "all" removes the filter.
  const recordClassFilter = peopleParams.get("recordClass") ?? "production";
  const text = (key: string) => peopleParams.get(key) || undefined, flag = (key: string) => peopleParams.get(key) === "true";
  const assignedToMe = flag("assignedToMe"), activeFilters = activeContactFilters(peopleParams);
  const shared = {
    churnRisk: text("churnRisk"), noOutreach: text("noOutreach"), blocked: flag("blocked") ? "true" : undefined, search: searchTerm || undefined, archived: showArchived ? "true" : undefined,
    recordClass: recordClassFilter === "all" ? undefined : recordClassFilter || undefined, status: statusFilter || undefined, emailHealth: text("emailHealth"), assignedToMe, vertical: text("vertical"), tag: text("tag"),
    contactedToday: flag("contactedToday"), hasAssignee: flag("hasAssignee"), leadSource: text("leadSource"), lifecycle: text("lifecycle"), stale: flag("stale"), recentlyUpdated: flag("recentlyUpdated"),
    neverContacted: flag("neverContacted"), notContactedIn30: flag("notContactedIn30"), noDeal: flag("noDeal"), createdThisWeek: flag("createdThisWeek"), owner: text("owner"), nextStep: text("nextStep"), lastContact: text("lastContact"),
  };
  const view = useContactColumns(), savedOrder = view.layout.sorts.map((s) => `${s.field}.${s.direction}`).join(",");
  const firstSaved = view.layout.sorts[0], columnSort: ColumnSort | null = firstSaved ? { field: firstSaved.field, direction: firstSaved.direction } : readColumnSort(sort, contactSortFields);
  const changeSort = (next: string) => { view.clearSort(); updatePeopleParam("sort", next); };
  const owners = useOwnerOptions(isManagerOrAdmin);
  const { data: contactsResult, isLoading, isError, refetch } = useContacts({ limit: pageSize, offset, sort: savedOrder ? `saved:${savedOrder}` : sort || undefined, ...shared });
  const contacts: ContactRow[] = contactsResult?.data ?? [];
  // Counts load on their own, so a slow count never holds back the rows.
  const facetsParams = { ...shared, sort: sort || undefined };
  const { data: facetsResult, isLoading: facetsLoading, isError: facetsError } = useContactsFacets(facetsParams);
  const facets = facetsError ? undefined : facetsResult, totalContacts = facets?.total, totalPages = totalContacts === undefined ? undefined : Math.ceil(totalContacts / pageSize);
  const { data: classCounts } = useCrmQuery<Record<string, number>>({ queryKey: ["/api/contacts/class-counts"], enabled: user?.role === "admin", refetchInterval: 120_000 });
  const retentionStates = useRecoveryStates("contact", contacts.filter((c) => !!c.archivedAt).map((c) => c.id), isManagerOrAdmin);
  const { failedMap: confirmationFailedMap } = useConfirmationFailedBatch(useMemo(() => contacts.map((c) => c.id), [contactsResult]));

  const [selecting, setSelecting] = useState(false), mobile = useIsMobile(), [searchReset, setSearchReset] = useState(0), [filtersOpen, setFiltersOpen] = useState(false), [viewsOpen, setViewsOpen] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false), [duplicatesOpen, setDuplicatesOpen] = useState(false), [editingProfile, setEditingProfile] = useState<ContactRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set()), lastSelectedId = useRef<number | null>(null);
  const [changing, setChanging] = useState<{ contacts: ChangeableContact[]; changes: ContactChange[] } | null>(null);
  const [bulkEdit, setBulkEdit] = useState<{ ids: number[]; patch?: Record<string, string> } | null>(null), [message, setMessage] = useState<"email" | "sms" | null>(null);
  useEffect(() => { setSelectedIds(new Set()); setIsDialogOpen(false); setDuplicatesOpen(false); }, [search]);
  const refreshContactWork = () => {
    void queryClient.invalidateQueries({ predicate: (query) => /^\/api\/(local-archive|contacts|tasks|analytics|daily-briefing|notifications)/.test(String(query.queryKey[0])) });
  };
  const changeCreateDialog = (open: boolean) => {
    if (!open && creatingContact) {
      const params = new URLSearchParams(search);
      params.delete("create");
      setLocation(`/dashboard/contacts-leads${params.size ? `?${params}` : ""}`, { replace: true });
    }
    setIsDialogOpen(open);
  };
  const clearFilters = () => {
    const next = new URLSearchParams();
    if (peoplePath === "/dashboard/contacts-leads") next.set("tab", "people");
    for (const key of ["limit", "sort"]) { const value = peopleParams.get(key); if (value) next.set(key, value); }
    setSearchReset((version) => version + 1);
    setLocation(destinationUrl(peoplePath, next, window.location.hash));
  };
  const handleApplySavedFilter = (filters: Record<string, unknown>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (savedContactKeys.has(key) && typeof value === "string") next.set(key, value);
    if (peoplePath === "/dashboard/contacts-leads") next.set("tab", "people");
    const checked = peopleState(next.toString(), isManagerOrAdmin, assignmentFilterSupported);
    if (checked.issues.length) { toast({ title: checked.issues[0].reason, variant: "destructive" }); return; }
    setSelectedIds(new Set());
    // An explicit saved view also cancels a pending draft with the same URL query.
    setSearchReset((version) => version + 1);
    setLocation(destinationUrl(peoplePath, checked.params, window.location.hash));
  };

  const trashReview = useRecoveryReview("contact", () => { setSelectedIds(new Set()); refreshContactWork(); });
  const archiveReview = useArchiveReview(), lifecycleIntents = useRef<Record<string, { key: string; payload: unknown }>>({});
  const archiveContactMutation = useMutation({
    mutationFn: async (contact: ContactRow) => {
      if (!await archiveReview.review({ kind: "contact", ids: [contact.id], action: "archive" })) return null;
      if (!user?.id) throw new Error("Current account unavailable");
      const items = [{ id: contact.id, expectedVersion: contact.lifecycleVersion, expectedOwner: contact.assignedTo ?? null, expectedRecordClass: contact.recordClass }], key = JSON.stringify([items, user.id, user.accountVersion]);
      // The same command ID is kept for the same snapshot, so a repeat never archives twice.
      if (lifecycleIntents.current[contact.id]?.key !== key) lifecycleIntents.current[contact.id] = { key, payload: { commandId: crypto.randomUUID(), expectedActorId: user.id, expectedAccountVersion: user.accountVersion, items } };
      return (await apiRequest("POST", `/api/contacts/${contact.id}/archive`, lifecycleIntents.current[contact.id].payload)).json();
    },
    onSuccess: (result) => { if (result) { refreshContactWork(); toast({ title: "Contact archived" }); } },
    // A missing receipt can follow a successful write. Read again; do not repeat the change.
    onError: () => toast({ title: "We couldn’t confirm the archive", description: "Refresh the list before you try again.", variant: "destructive", action: <ToastAction altText="Refresh the contact list" onClick={refreshContactWork}>Refresh list</ToastAction> }),
  });
  const duplicatesOpener = useRef<(event: Event) => void>();

  const toggleSelect = (row: ContactRow, event: MouseEvent) => {
    const ids = contacts.map((c) => c.id), from = ids.indexOf(lastSelectedId.current ?? -1), to = ids.indexOf(row.id);
    const range = event.shiftKey && from !== -1 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : null;
    lastSelectedId.current = row.id;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (range) range.forEach((id) => next.add(id)); else if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
      return next;
    });
  };
  const changeable = (rows: ContactRow[]) => rows.map((c) => ({ id: c.id, label: contactLinkLabel(c), editVersion: c.editVersion, status: c.status, rawVertical: c.rawVertical, assignedTo: c.assignedTo }));
  const ticked = contacts.filter((c) => selectedIds.has(c.id)), openContact = (c: ContactRow) => setLocation(`/dashboard/contacts/${c.id}`);
  const chipLabel = (key: string) => (key === "owner" ? ownerLabel(peopleParams.get("owner") ?? "", owners) : filterLabel(key, peopleParams.get(key) ?? "") ?? "");
  const filterText = [searchTerm && `search “${searchTerm}”`, ...activeFilters.map(chipLabel)].filter(Boolean).join(", ");
  // "Everything in this list" repeats these exact filters on the server. It covers real, active contacts only, so other lists do not offer it.
  const listFilter: BulkListFilter | undefined = isManagerOrAdmin && recordClassFilter === "production" && !showArchived ? {
    label: filterText || "every active contact", total: totalContacts,
    snapshot: { q: searchTerm, owner: assignedToMe ? user!.email! : "", contact: Object.fromEntries(Object.entries(shared).filter(([key, value]) => value && !["search", "recordClass", "archived", "assignedToMe"].includes(key)).map(([key, value]) => [key, key === "blocked" ? true : value as string | boolean])) },
  } : undefined;
  const columns: RecordColumn<ContactRow>[] = useMemo(() => {
    const narrow = wideOnly(view.columns), share = 24 + view.columns.reduce((sum, key) => sum + optionalColumns[key].weight, 0), width = (weight: number) => `${((weight / share) * 100).toFixed(2)}%`;
    return [{ key: "name", sortKey: "name", label: "Name", name: "Name", width: width(24), cell: (c) => {
      const label = contactLinkLabel(c), company = c.companyName?.trim() && c.companyName.trim() !== label ? c.companyName.trim() : null;
      const notes = [c.archivedAt && isManagerOrAdmin && retentionLabel(retentionStates[c.id]), c.doNotContact && "Do not contact", c.emailStatus && c.emailStatus !== "active" && emailMarks[c.emailStatus] && `Email ${emailMarks[c.emailStatus].toLowerCase()}`].filter(Boolean).join(", ");
      return <><Link href={`/dashboard/contacts/${c.id}`} title={label} data-testid={`link-contact-${c.id}`} className="block truncate font-medium hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:whitespace-normal max-md:break-words">{label}</Link>
        {(company || notes || confirmationFailedMap.has(c.id)) && <span className="flex min-w-0 gap-2 text-xs font-normal max-md:flex-wrap max-md:text-sm">{company && <span className="truncate text-muted-foreground" title={company}>{company}</span>}{notes && <span className="shrink-0 text-destructive">{notes}</span>}
          {confirmationFailedMap.has(c.id) && <Link href={`/dashboard/contacts/${c.id}#confirmation-status`} className="shrink-0 text-destructive underline" data-testid={`badge-confirmation-failed-${c.id}`}>Confirmation not sent</Link>}</span>}</>;
    } }, ...view.columns.map((key) => ({ key, sortKey: optionalColumns[key].sort, label: optionalColumns[key].name, name: optionalColumns[key].name, wideOnly: narrow.has(key), width: width(optionalColumns[key].weight), cell: optionalColumns[key].cell, cardHidden: optionalColumns[key].empty }))];
  }, [view.columns.join(), retentionStates, confirmationFailedMap, isManagerOrAdmin]);
  const rowMenu = (c: ContactRow) => <RowMenu label={`Actions for ${contactLinkLabel(c)}`} testId={`button-actions-${c.id}`}>
    <DropdownMenuItem onSelect={() => openContact(c)} data-testid={`button-view-${c.id}`}>Open</DropdownMenuItem>
    {c.archivedAt ? isManagerOrAdmin && <DropdownMenuItem onSelect={() => trashReview.review("restore", [c.id])} data-testid={`button-restore-contact-${c.id}`}>Restore</DropdownMenuItem> : <>
      <DropdownMenuItem onSelect={() => setEditingProfile(c)}>Edit contact</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setChanging({ contacts: changeable([c]), changes: ["status"] })}>Change status</DropdownMenuItem>
      {isManagerOrAdmin && <DropdownMenuItem onSelect={() => setChanging({ contacts: changeable([c]), changes: ["owner"] })} data-testid={`menu-change-owner-${c.id}`}>{c.assignedTo ? "Change owner" : "Set owner"}</DropdownMenuItem>}
      {isManagerOrAdmin && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => archiveContactMutation.mutate(c)} data-testid={`menu-archive-contact-${c.id}`}>Archive</DropdownMenuItem>
        <DropdownMenuItem className="text-destructive" onSelect={() => trashReview.review("trash", [c.id])} data-testid={`menu-trash-contact-${c.id}`}>Delete to Trash</DropdownMenuItem></>}</>}
  </RowMenu>;
  /** Name, company, what is next, and the call button. Everything else is on the contact page. */
  const phoneLine = (c: ContactRow) => {
    const label = contactLinkLabel(c), company = c.companyName?.trim() && c.companyName.trim() !== label ? c.companyName.trim() : null;
    const due = dueText(c.nextStep?.followUpAt ?? c.nextStep?.task?.dueAt ?? null), next = c.nextStep?.followUpAt ? "Follow up" : c.nextStep?.task?.title;
    const stop = c.doNotContact ? "Do not contact" : c.archivedAt && isManagerOrAdmin ? retentionLabel(retentionStates[c.id]) : null, refused = contactReach(c).call;
    return <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <Link href={`/dashboard/contacts/${c.id}`} data-testid={`link-contact-${c.id}`} className="block truncate text-base font-medium leading-6">{label}{company && <span className="font-normal text-muted-foreground">, {company}</span>}</Link>
        <p className="truncate text-sm text-muted-foreground">{stop ? <span className="text-destructive">{stop}</span> : next ? <>{next}{due && <>, <span className={due.late ? "text-destructive" : undefined}>{due.text.charAt(0).toLowerCase() + due.text.slice(1)}</span></>}</> : [c.status, "no next step"].filter(Boolean).join(", ")}</p>
      </div>
      {c.phone && (refused ? <Button variant="outline" className="h-11 w-11 shrink-0 p-0" disabled title={refused.reason}><Ban className="h-4 w-4" aria-hidden="true" /><span className="sr-only">Do not call {label}. {refused.reason}</span></Button>
        : <Button asChild variant="outline" className="h-11 w-11 shrink-0 p-0"><a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${label}`} data-testid={`button-call-${c.id}`}><Phone className="h-4 w-4" aria-hidden="true" /></a></Button>)}
    </div>;
  };
  const exportList = () => {
    // Managers export every matching contact from the server; a rep exports the page on screen.
    if (!isManagerOrAdmin) return exportToCSV(contacts, "contacts", exportColumns);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(facetsParams)) if (value !== undefined && value !== false && value !== "") params.set(key, String(value));
    download(`/api/contacts/export-csv${params.size ? `?${params}` : ""}`, "contacts");
  };
  const showViews = viewsOpen || new URLSearchParams(search).has("savedView");
  const cardFacts = <fieldset><legend className="mb-1 text-sm font-medium">Columns</legend><p className="text-sm text-muted-foreground">Name and company are always shown. Up to {mostColumns} more fit.</p>
    {(Object.keys(optionalColumns) as ColumnKey[]).map((key) => { const shown = view.columns.includes(key); return <label key={key} className="flex min-h-9 items-center gap-2 text-sm max-md:min-h-11"><input type="checkbox" className="!min-h-0 h-4 w-4 shrink-0" checked={shown} disabled={!shown && view.columns.length >= mostColumns} onChange={() => view.choose(shown ? view.columns.filter((name) => name !== key) : [...view.columns, key])} data-testid={`contact-column-${key}`} />{optionalColumns[key].name}</label>; })}
    <Button type="button" variant="outline" className="mt-2 min-h-11 w-full" onClick={() => view.choose(null)}>Use the standard columns</Button></fieldset>;
  const scopeText: Record<string, string> = { production: "test records not counted", all: "every record type", unknown: "not approved yet" };

  return <CrmPage className="space-y-3">
    <CrmPageHeader title={totalContacts === undefined ? "Contacts" : `Contacts (${totalContacts.toLocaleString("en-US")})`} titleTestId="stat-count-all"
      secondaryActions={<><span className="max-md:hidden"><WorkflowHelp role={user?.role ?? ""} openTour={openTour} /></span>
        <RowMenu label="More contact actions" testId="contact-list-actions" text="More">
          {mobile && <DropdownMenuItem onSelect={() => { if (selecting) setSelectedIds(new Set()); setSelecting(!selecting); }} data-testid="menu-select-contacts">{selecting ? "Stop selecting" : "Select contacts"}</DropdownMenuItem>}
          {listFilter && <DropdownMenuItem disabled={!totalContacts} onSelect={() => setBulkEdit({ ids: [] })} data-testid="edit-whole-list">Edit everything in this list</DropdownMenuItem>}
          {isManagerOrAdmin && <DropdownMenuItem onSelect={() => { duplicatesOpener.current = rememberOpener(); setDuplicatesOpen(true); }} data-testid="button-find-duplicates">Find duplicates</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => setViewsOpen((open) => !open)} data-testid="toggle-saved-views">{showViews ? "Hide saved views" : "Saved views"}</DropdownMenuItem>
          <DropdownMenuItem onSelect={exportList} data-testid="button-export-contacts">{isManagerOrAdmin ? "Export this list" : "Export this page"}</DropdownMenuItem>
          {isManagerOrAdmin && flag("blocked") && <DropdownMenuItem onSelect={() => download("/api/contacts/blocked/export-csv", "blocked-contacts")} data-testid="button-export-blocked-contacts">Export blocked contacts</DropdownMenuItem>}
        </RowMenu></>}
      primaryAction={<Button className="min-h-11" onClick={() => setIsDialogOpen(true)} data-testid="button-add-contact"><Plus className="h-4 w-4" aria-hidden="true" />Add contact</Button>} />
    {!!parsedPeople.issues.length && <div role="alert" className="rounded-md border p-3 text-sm">{parsedPeople.issues.map((issue) => <p key={issue.key}>{issue.reason}</p>)}</div>}

    {selectedIds.size > 0 ? <div className="flex min-h-11 flex-wrap items-center gap-2" data-testid="bulk-actions-toolbar" role="region" aria-label="Ticked contacts">
      <span className="mr-1 text-sm font-medium" data-testid="text-selected-count">{selectedIds.size.toLocaleString("en-US")} ticked</span>
      <Button variant="outline" className="min-h-11" data-testid="bulk-change-status" onClick={() => (isManagerOrAdmin ? setBulkEdit({ ids: ticked.map((c) => c.id), patch: { status: "" } }) : setChanging({ contacts: changeable(ticked), changes: ["status"] }))}>Change status</Button>
      <Button variant="outline" className="min-h-11" onClick={() => setMessage("email")} data-testid="button-bulk-email">Email</Button>
      <Button variant="outline" className="min-h-11" onClick={() => setMessage("sms")} data-testid="button-bulk-sms">Text</Button>
      {isManagerOrAdmin && <RowMenu label="More actions for ticked contacts" testId="button-bulk-actions" text="More">
        <DropdownMenuItem onSelect={() => setChanging({ contacts: changeable(ticked), changes: ["owner", "lifecycle", "vertical"] })} data-testid="bulk-reassign-rep">Change owner, stage or industry</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setBulkEdit({ ids: ticked.map((c) => c.id) })}>Edit other fields</DropdownMenuItem>
        <DropdownMenuSeparator /><DropdownMenuItem onSelect={() => trashReview.review("archive", ticked.map((c) => c.id))} data-testid="button-bulk-archive">Archive</DropdownMenuItem>
        <DropdownMenuItem className="text-destructive" onSelect={() => trashReview.review("trash", ticked.map((c) => c.id))} data-testid="button-bulk-trash">Delete to Trash</DropdownMenuItem>
      </RowMenu>}
      <Button variant="ghost" className="min-h-11" onClick={() => { setSelectedIds(new Set()); setSelecting(false); }} data-testid="button-clear-selection">Clear</Button>
    </div> : <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 max-md:!basis-0 md:max-w-sm md:basis-56"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><ContactSearchInput key={searchReset} searchTerm={searchTerm} peoplePath={peoplePath} search={search} /></div>
      <select aria-label="Status" className="h-11 min-w-0 rounded-md border bg-background px-3 text-sm max-md:hidden" value={statusFilter} onChange={(event) => updatePeopleParam("status", event.target.value)} data-testid="select-status-filter-advanced"><option value="">All statuses</option>{contactStatuses.map((status) => <option key={status}>{status}</option>)}</select>
      {assignmentFilterSupported && <Button variant={assignedToMe ? "secondary" : "outline"} className="min-h-11 max-md:hidden" aria-pressed={assignedToMe} onClick={() => updatePeopleParam("assignedToMe", assignedToMe ? "" : "true")} data-testid="preset-people-mine"><UserCheck className="h-4 w-4" aria-hidden="true" />Mine</Button>}
      <FilterButton count={activeFilters.length} open={filtersOpen} onClick={() => setFiltersOpen(true)} testId="button-advanced-filters" />
      <Popover><PopoverTrigger asChild><Button variant="outline" className="min-h-11 max-md:hidden" data-testid="contact-columns"><Columns3 className="h-4 w-4" aria-hidden="true" /><span className="max-xl:sr-only">Columns</span></Button></PopoverTrigger>
        <PopoverContent align="end" className="max-h-[var(--radix-popover-content-available-height)] w-72 overflow-y-auto">{cardFacts}</PopoverContent></Popover>
    </div>}
    <FilterChips items={activeFilters.map((key) => [key, chipLabel(key)] as const)} onRemove={(key) => updatePeopleParam(key, "")} onClear={clearFilters} testId="people-selected-filters" clearTestId="preset-people-all" />
    {/* Stays mounted while hidden: it also applies the saved view named in a shared link. */}
    <div hidden={!showViews} aria-label="Saved views"><SavedFilterBar entityType="contact" currentFilters={Object.fromEntries(Array.from(peopleParams).filter(([key]) => savedContactKeys.has(key)))} onApplyFilter={handleApplySavedFilter} /></div>

    {isLoading ? <div role="status" className="space-y-2"><span className="sr-only">Loading contacts</span>{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} className="h-14 w-full" />)}</div>
      : isError || !contactsResult ? <CrmDataState state="unavailable" message="Contacts could not be loaded." onRetry={() => void refetch()} />
      : !contacts.length ? <EmptyContacts filtered={!!searchTerm || activeFilters.length > 0} past={offset > 0} manager={isManagerOrAdmin} mine={activeFilters.length === 1 && assignedToMe && !searchTerm} onClear={clearFilters} onFirstPage={() => setPage(0)} onArchived={() => updatePeopleParam("archived", "true")} onAdd={() => setIsDialogOpen(true)}
          onUnapproved={searchTerm && recordClassFilter === "production" ? () => updatePeopleParam("recordClass", "unknown") : undefined} />
      : <RecordTable caption="Contacts" columns={columns} rows={contacts} testId="contacts-table" sort={columnSort} onSort={(next) => changeSort(sortValue(next))} rowTestId={(c) => `contacts-table-row-${c.id}`} onOpen={openContact} actions={rowMenu} compact={phoneLine}
        selection={mobile && !selecting ? undefined : { selected: (c) => selectedIds.has(c.id), onToggle: toggleSelect, allSelected: selectedIds.size === contacts.length, onToggleAll: () => setSelectedIds(selectedIds.size === contacts.length ? new Set() : new Set(contacts.map((c) => c.id))), label: contactLinkLabel, testId: (c) => `checkbox-contact-${c.id}`, allTestId: "checkbox-select-all" }} />}
    <nav aria-label="Contact pages" className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="contacts-pagination">
      <p className="text-muted-foreground" role="status"><span data-testid="text-contacts-total">{contacts.length ? `${offset + 1} to ${offset + contacts.length}, ` : ""}</span><span data-testid="text-filtered-count">{facetsLoading ? "counting…" : totalContacts === undefined ? "total not available" : `${totalContacts.toLocaleString()} ${totalContacts === 1 ? "contact" : "contacts"}, ${scopeText[recordClassFilter] ?? `${recordClassFilter} records`}`}</span></p>
      <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2">Per page<select value={pageSize} onChange={(event) => updatePeopleParam("limit", event.target.value)} data-testid="select-people-page-size" aria-label="Contacts per page" className="h-11 rounded-md border bg-background px-2">{[25, 50, 100].map((size) => <option value={size} key={size}>{size}</option>)}</select></label>
        <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage(page - 1)} data-testid="button-contacts-prev">Previous</Button>
        <Button variant="outline" className="min-h-11" disabled={isLoading || (totalPages !== undefined ? page >= totalPages - 1 : contacts.length < pageSize)} onClick={() => setPage(page + 1)} data-testid="button-contacts-next">Next</Button></div>
    </nav>

    <ContactListFilters open={filtersOpen} onOpenChange={setFiltersOpen} params={peopleParams} onChange={updatePeopleParam} onClear={clearFilters} facets={facets} classCounts={classCounts} manager={isManagerOrAdmin} admin={user?.role === "admin"}
      owners={owners} mine={assignmentFilterSupported} sort={savedOrder || sort} sorts={sorts} onSort={changeSort}>{mobile && cardFacts}</ContactListFilters>
    <ContactCreateDrawer open={isDialogOpen || creatingContact} onOpenChange={changeCreateDialog} typed={creatingContact ? window.history.state?.newContact : undefined} onCreated={(contact) => setLocation(`/dashboard/contacts/${contact.id}`)} />
    {editingProfile && <ContactProfileEditor contact={editingProfile} open onOpenChange={(open) => { if (!open) setEditingProfile(null); }} />}
    {changing && <ContactChangeDrawer {...changing} onClose={() => setChanging(null)} onSaved={(notSaved) => { if (changing.contacts.length > 1) setSelectedIds(new Set(notSaved)); refreshContactWork(); }} />}
    {isManagerOrAdmin && <BulkRecordImpactReview kind="contact" ids={bulkEdit?.ids ?? []} open={!!bulkEdit} onOpenChange={(open) => { if (!open) setBulkEdit(null); }} onChanged={() => { setSelectedIds(new Set()); refreshContactWork(); }} listFilter={listFilter} initialPatch={bulkEdit?.patch} startWithList={!!bulkEdit && !bulkEdit.ids.length} />}
    {message && <ContactMessageDrawer contactIds={ticked.map((c) => c.id)} channel={message} onClose={() => setMessage(null)} onUnclear={() => setSelectedIds(new Set())} />}
    {isManagerOrAdmin && <ContactDuplicateFinder key={JSON.stringify([user?.id, user?.accountVersion])} open={duplicatesOpen} onOpenChange={setDuplicatesOpen} onCloseAutoFocus={(event) => duplicatesOpener.current?.(event)} />}
    {archiveReview.dialog}{trashReview.dialog}
  </CrmPage>;
}

/** Says why the list is empty. "Add your first contact" appears only when there is none at all, archived and Trash included. */
function EmptyContacts({ filtered, past, manager, mine, onClear, onFirstPage, onArchived, onAdd, onUnapproved }: { filtered: boolean; past: boolean; manager: boolean; mine: boolean; onClear: () => void; onFirstPage: () => void; onArchived: () => void; onAdd: () => void; onUnapproved?: () => void }) {
  // Only this empty state asks for the put-away count.
  const { data: away, isLoading, isError } = useContactsFacets({ recordClass: "production", archived: manager ? "true" : undefined });
  const hidden = manager ? away?.total ?? 0 : 0;
  const [title, detail] = past ? ["Nothing on this page", "The list is shorter than it was."]
    : mine ? ["No contacts are assigned to you", manager ? "Set an owner on a contact to see it here." : "Ask a manager to assign one, or add a new contact."]
    : filtered ? ["No contacts match", onUnapproved ? "Change or clear the search and filters. A lead from a form or an import stays off this list until it is approved." : "Change or clear the search and filters."]
    : !manager ? ["No contacts are assigned to you", "You see a contact here once you own it. Ask a manager to assign one, or add a new contact."]
    : isLoading ? ["No active contacts", "Checking archived contacts and Trash…"]
    : isError ? ["No active contacts", "Archived contacts and Trash could not be checked."]
    : hidden ? ["No active contacts", `${plural(hidden, "contact is", "contacts are")} archived or in Trash.`]
    : ["No contacts yet", "Add your first contact to start tracking leads and merchants."];
  return <div role="status" className="space-y-3 rounded-lg border bg-card p-6 text-center" data-testid="empty-contacts"><p className="font-medium" data-testid="text-empty-contacts">{title}</p><p className="text-sm text-muted-foreground">{detail}</p>
    <div className="flex flex-wrap justify-center gap-2">
      {past ? <Button variant="outline" className="min-h-11" onClick={onFirstPage}>Go to the first page</Button> : filtered ? <><Button variant="outline" className="min-h-11" onClick={onClear}>Clear search and filters</Button>{onUnapproved && <Button variant="outline" className="min-h-11" onClick={onUnapproved} data-testid="button-search-unapproved">Search contacts not approved yet</Button>}</> : <>
        {hidden > 0 && <Button variant="outline" className="min-h-11" onClick={onArchived}>Show them</Button>}<Button className="min-h-11" onClick={onAdd} data-testid="button-empty-add-contact">Add contact</Button></>}
    </div></div>;
}
