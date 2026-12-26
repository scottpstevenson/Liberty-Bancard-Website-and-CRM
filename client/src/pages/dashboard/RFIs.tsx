import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { RFI_CATEGORIES, RFI_STATUSES, type Rfi } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import { useAuthorizedSelectedRecord } from "@/hooks/use-authorized-selected-record";
import { useCrmActorIdentity, useCrmQuery } from "@/hooks/use-crm-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRfiCommand } from "@/hooks/use-rfi-command";
import { useStaffNames } from "@/hooks/use-staff-names";
import { useToast } from "@/hooks/use-toast";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { c4WorkspaceSelection, rfiUrl, rfiViews } from "@/lib/crm-destination-state";
import { requestProblem } from "@/lib/request-problem";
import { workDueDateChange, workDueDay } from "@/lib/work-due-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { CrmActionMenu, CrmDataState, CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { LaunchDialog } from "@/components/crm/LaunchDialog";
import { managesService } from "@/components/crm/ServiceTicketActions";
import { StaffPicker } from "@/components/crm/StaffPicker";
import { StaffTable } from "@/components/crm/StaffTable";
import { WorkTrashAction } from "@/components/crm/WorkTrashPanel";
import { TaskPicker } from "@/components/work/TaskPicker";

const statusColors: Record<string, string> = {
  Open: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  "In Progress": "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  "Waiting on Merchant": "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
  Responded: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  Closed: "bg-muted text-muted-foreground",
};
/** Stored statuses keep their names; people read them in sentence case. */
const statusLabel = (status: string | null) => status ? status[0] + status.slice(1).toLowerCase() : "Open";
const emptyRfi = { subject: "", description: "", category: "General", priority: "Normal", assignedTo: "", requestedBy: "", contactId: "", dueDate: "" };
const priorities = ["Low", "Normal", "High", "Urgent"];
type Draft = { status: string; dueDate: string; assignedTo: string; response: string };
const draftOf = (rfi: Rfi): Draft => ({ status: rfi.status ?? "Open", dueDate: workDueDay(rfi.dueDate ? String(rfi.dueDate) : null), assignedTo: rfi.assignedTo ?? "", response: rfi.response ?? "" });

export default function RFIs() {
  const { toast } = useToast();
  const { user } = useAuth(), manages = managesService(user?.role);
  const commands = useRfiCommand(), staffName = useStaffNames();
  const mobile = useIsMobile(), cards = useIsMobile(1100);
  const search = useSearch(), [, navigate] = useLocation();
  const viewState = c4WorkspaceSelection(search, "rfiView", rfiViews, "all"), filterStatus = viewState.value;
  const setFilterStatus = (value: typeof rfiViews[number]) => navigate(rfiUrl(window.location.search, window.location.hash, value));
  const [term, setTerm] = useState("");
  const [createOpen, setCreateOpen] = useState(false), [form, setForm] = useState(emptyRfi), [createProblem, setCreateProblem] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null), [editProblem, setEditProblem] = useState("");
  const [trash, setTrash] = useState<{ rfi: Rfi; nonce: number } | null>(null);

  const { data: allRfis, isLoading, isError, error, refetch } = useCrmQuery<Rfi[]>({
    queryKey: ["/api/rfis"], enabled: !viewState.issues.length,
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/rfis", { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}: Information requests unavailable`);
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.some(row => !Number.isInteger(row?.id))) throw new Error("Information requests unavailable");
      return rows;
    },
  });
  const available = !isLoading && !isError && !viewState.issues.length && !!allRfis;
  // The open RFI is in the address, so a link, reload and Back show the same one.
  const selected = useAuthorizedSelectedRecord<Rfi>("/api/rfis", search), rfi = selected.isError ? undefined : selected.data;
  const open = (row: Rfi) => { const url = new URL(rfiUrl(window.location.search, window.location.hash), window.location.origin); url.searchParams.set("id", String(row.id)); navigate(url.pathname + url.search + url.hash); };
  const close = () => { setDraft(null); setEditProblem(""); navigate(rfiUrl(window.location.search, window.location.hash, undefined, true)); };
  const actorIdentity = useCrmActorIdentity();
  useEffect(() => { setCreateOpen(false); setDraft(null); setForm(emptyRfi); setTrash(null); }, [actorIdentity]);
  useEffect(() => { setDraft(rfi ? draftOf(rfi) : null); setEditProblem(""); }, [rfi?.id, rfi?.authorityFence]);

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => commands.execute(body),
    onMutate: () => setCreateProblem(""),
    onError: err => setCreateProblem(requestProblem(err, "We could not confirm that the request was saved. Close this window and choose Check again.")),
    onSuccess: () => { void invalidateWorkFacts(); toast({ title: "Information request created" }); setCreateOpen(false); setForm(emptyRfi); },
  });
  const submit = () => create.mutate({
    subject: form.subject.trim(), description: form.description.trim() || undefined, category: form.category, priority: form.priority,
    assignedTo: form.assignedTo || undefined, requestedBy: form.requestedBy.trim() || undefined, contactId: form.contactId ? Number(form.contactId) : undefined, ...workDueDateChange(form.dueDate),
  });
  const update = useMutation({
    mutationFn: ({ row, body }: { row: Rfi; body: Record<string, unknown> }) => commands.execute(body, row),
    onMutate: () => setEditProblem(""),
    onError: (err, { row }) => {
      const problem = requestProblem(err, "This was not confirmed. Choose Check again above the list.");
      if (selected.id === row.id) setEditProblem(problem); else toast({ title: "Information request not updated", description: problem, variant: "destructive" });
    },
    onSuccess: () => { void invalidateWorkFacts(); toast({ title: "Information request updated" }); if (selected.id !== null) void selected.refetch(); },
  });
  const changes: Record<string, unknown> = {};
  if (rfi && draft) {
    const before = draftOf(rfi), answered = draft.response.trim() !== before.response.trim();
    if (draft.status !== before.status) changes.status = draft.status;
    if (draft.assignedTo.trim().toLowerCase() !== before.assignedTo.trim().toLowerCase()) changes.assignedTo = draft.assignedTo || null;
    Object.assign(changes, workDueDateChange(draft.dueDate, rfi.dueDate ? String(rfi.dueDate) : null));
    // Recording an answer marks the RFI as responded, unless another status was chosen.
    if (answered) { changes.response = draft.response.trim() || null; if (draft.response.trim() && !changes.status && !["Responded", "Closed"].includes(before.status)) changes.status = "Responded"; }
  }
  const dirty = Object.keys(changes).length > 0;

  const rows = available ? allRfis! : [], needle = term.trim().toLowerCase();
  const visible = rows.filter(row => (filterStatus === "all" || row.status === filterStatus) && (!needle || [row.subject, row.description, `#${row.id}`].join(" ").toLowerCase().includes(needle)));
  const count = (status: string) => available ? ` (${status === "all" ? rows.length : rows.filter(row => row.status === status).length})` : "";
  const actionsFor = (row: Rfi) => [
    { label: "Open request", allowed: true, onSelect: () => open(row) },
    ...(row.status === "Open" ? [{ label: "Start work", allowed: true, pending: update.isPending, onSelect: () => update.mutate({ row, body: { status: "In Progress" } }) }] : []),
    ...(row.status === "Responded" ? [{ label: "Close request", allowed: true, pending: update.isPending, onSelect: () => update.mutate({ row, body: { status: "Closed" } }) }] : []),
    ...(row.status === "Closed" ? [{ label: "Reopen request", allowed: true, pending: update.isPending, onSelect: () => update.mutate({ row, body: { status: "Open" } }) }] : []),
    { label: "Delete to Trash", allowed: true, destructive: true, onSelect: () => { if (selected.id !== null) close(); setTrash({ rfi: row, nonce: Date.now() }); } },
  ];
  const statusBadge = (row: Rfi) => <Badge className={`whitespace-nowrap ${statusColors[row.status || "Open"] ?? ""}`}>{statusLabel(row.status)}</Badge>;
  const subject = (row: Rfi) => <button type="button" className="block max-w-full text-left font-medium hover:underline max-md:min-h-11 max-md:break-words md:!min-h-0 md:truncate" title={row.subject} data-testid={`text-rfi-subject-${row.id}`} onClick={e => { e.stopPropagation(); open(row); }}>{row.subject}</button>;

  return (
    <div className="space-y-4" data-testid="page-rfis">
      <PageTitle className="sr-only" data-testid="text-rfis-title">Information requests</PageTitle>
      {commands.uncertain.map(key => <div key={key} role="alert" data-testid={`rfi-uncertain-${key}`} className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
        <p className="min-w-0 flex-1">We could not confirm your last information request change. Checking again will not save it twice.</p>
        <Button data-testid={`button-retry-rfi-${key}`} onClick={() => void commands.retry(key).then(() => toast({ title: "Information request change confirmed" })).catch(err => toast({ title: "Still not confirmed", description: requestProblem(err, "Check your connection, then try again."), variant: "destructive" }))}>Check again</Button>
      </div>)}
      {(selected.isError || selected.invalid) && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
        <p className="min-w-0 flex-1">That information request is not available. It may be in Trash, or you may not have access to it.</p>
        {!selected.invalid && <Button variant="outline" onClick={() => void selected.refetch()}>Try again</Button>}
      </div>}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Request filters">
        <Input type="search" aria-label="Search information requests" placeholder="Search requests" className="min-h-11 w-full text-base sm:w-52 sm:text-sm" value={term} maxLength={180} onChange={e => setTerm(e.target.value)} />
        {mobile ? <select aria-label="Request status" className={directorySelectClass + " min-w-0 flex-1"} value={filterStatus} onChange={e => setFilterStatus(e.target.value as typeof rfiViews[number])}>
          <option value="all">All{count("all")}</option>{RFI_STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}{count(status)}</option>)}
        </select> : (["all", ...RFI_STATUSES] as const).map(status => <Button key={status} variant={filterStatus === status ? "default" : "outline"} aria-pressed={filterStatus === status} className="min-h-11" onClick={() => setFilterStatus(status)} data-testid={`button-filter-${status.toLowerCase().replace(/\s+/g, "-")}`}>{status === "all" ? "All" : statusLabel(status)}{count(status)}</Button>)}
        <Button className="min-h-11 gap-2 sm:ml-auto" disabled={!available} onClick={() => setCreateOpen(true)} data-testid="button-create-rfi"><Plus className="h-4 w-4" aria-hidden="true" />New request</Button>
      </div>

      {viewState.issues.length ? <CrmDataState state="unavailable" message="This link has conflicting request filters. Choose a status above to see the list." />
        : isError ? <CrmDataState state={/^403:/.test(error?.message || "") ? "denied" : "unavailable"} message="Information requests could not be loaded. This does not mean there are none." onRetry={() => void refetch()} />
        : isLoading ? <div role="status" aria-label="Loading information requests" className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        : !visible.length ? <div className="rounded-lg border p-8 text-center text-sm">
          <p className="font-medium">{rows.length ? "No information requests match" : "No information requests yet"}</p>
          <p className="mt-1 text-muted-foreground">{rows.length ? "Change the status or the search to see more." : "Ask a teammate or a merchant for missing information and track the answer here."}</p>
          {!rows.length && <Button className="mt-4 min-h-11" onClick={() => setCreateOpen(true)} data-testid="button-create-first-rfi">New request</Button>}
        </div>
        : cards ? <ul className="space-y-3" aria-label="Information requests">{visible.map(row => <li key={row.id} className="space-y-2 rounded-lg border bg-card p-3" onClick={() => open(row)} data-testid={`row-rfi-${row.id}`}>
          {subject(row)}<p className="line-clamp-2 break-words text-xs text-muted-foreground">#{row.id}{row.description && ` · ${row.description}`}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {([["Status", statusBadge(row)], ["Priority", row.priority || "Normal"], ["Assigned to", staffName(row.assignedTo)], ["Due", formatBusinessDate(row.dueDate, "No due date")], ["Category", row.category || "Not recorded"]] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}
            <div className="flex items-end justify-end" onClick={e => e.stopPropagation()}><CrmActionMenu label={`Actions for request #${row.id}`} actions={actionsFor(row)} /></div>
          </dl></li>)}</ul>
        : <div className="crm-dense-worklist rounded-lg border bg-card">
          <StaffTable singleAction aria-label="Information requests" className="table-fixed [&_:is(td,th)]:!py-1" style={{ minWidth: 900, width: "100%" }}>
            <TableHeader><TableRow>
              <TableHead>Request</TableHead><TableHead style={{ width: 170 }}>Status</TableHead><TableHead style={{ width: 96 }}>Priority</TableHead><TableHead style={{ width: 120 }}>Category</TableHead>
              <TableHead style={{ width: 160 }}>Assigned to</TableHead><TableHead style={{ width: 124 }}>Due</TableHead><TableHead style={{ width: 104 }}>Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>{visible.map(row => <TableRow key={row.id} className="cursor-pointer" onClick={() => open(row)} data-testid={`row-rfi-${row.id}`}>
              <TableCell><div className="min-w-0">{subject(row)}<span className="block truncate text-xs text-muted-foreground" title={row.description ?? undefined}>#{row.id}{row.description && ` · ${row.description}`}</span></div></TableCell>
              <TableCell>{statusBadge(row)}</TableCell><TableCell>{row.priority || "Normal"}</TableCell><TableCell>{row.category || "Not recorded"}</TableCell>
              <TableCell>{staffName(row.assignedTo)}</TableCell><TableCell>{formatBusinessDate(row.dueDate, "No due date")}</TableCell>
              <TableCell onClick={e => e.stopPropagation()}><CrmActionMenu label={`Actions for request #${row.id}`} actions={actionsFor(row)} /></TableCell>
            </TableRow>)}</TableBody>
          </StaffTable>
        </div>}
      {available && <p className="text-sm text-muted-foreground" aria-live="polite">{plural(visible.length, "request")}{visible.length !== rows.length && ` of ${rows.length}`}</p>}

      <CrmDetailDrawer open={selected.id !== null && !selected.isError} onOpenChange={next => { if (!next) close(); }} title={rfi?.subject ?? "Information request"} description={rfi ? `Information request #${rfi.id}` : undefined} dirty={dirty} saving={update.isPending}
        footer={<>
          <Button type="button" variant="outline" className="min-h-11" disabled={update.isPending} onClick={() => { if (dirty && rfi) { setDraft(draftOf(rfi)); setEditProblem(""); } else close(); }}>{dirty ? "Cancel" : "Close"}</Button>
          <Button type="button" className="min-h-11" disabled={!rfi || !dirty || update.isPending} onClick={() => rfi && update.mutate({ row: rfi, body: changes })} data-testid="button-submit-response">{update.isPending ? "Saving…" : "Save changes"}</Button>
        </>}>
        {!rfi || !draft ? <p role="status" className="text-sm">Loading information request…</p> : <div className="relative space-y-5" data-testid="rfi-detail">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">{rfi.description || "No description recorded."}</p>
            <CrmActionMenu label="Request actions" actions={actionsFor(rfi).slice(1).map(action => dirty ? { ...action, allowed: false, reason: "Save or cancel your changes first." } : action)} />
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {([["Priority", rfi.priority || "Normal"], ["Category", rfi.category || "Not recorded"], ["Requested by", rfi.requestedBy || "Not recorded"], ["Created", formatBusinessDate(rfi.createdAt)],
              ["Linked contact", rfi.contactId ? <Link className="underline underline-offset-4" href={`/dashboard/contacts/${rfi.contactId}`}>View contact</Link> : "None"]] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
          </dl>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5"><Label htmlFor="rfi-status">Status</Label><select id="rfi-status" className={directorySelectClass + " block w-full"} disabled={update.isPending} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>{!(RFI_STATUSES as readonly string[]).includes(draft.status) && <option>{draft.status}</option>}{RFI_STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></div>
            <StaffPicker value={draft.assignedTo} onChange={assignedTo => setDraft({ ...draft, assignedTo })} contactId={rfi.contactId} dealId={rfi.dealId} disabled={update.isPending} testId="select-rfi-assignee" />
            <div className="min-w-0 space-y-1.5"><Label htmlFor="rfi-due">Due date</Label><Input id="rfi-due" type="date" className="min-h-11 text-base sm:text-sm" disabled={update.isPending} value={draft.dueDate} onChange={e => setDraft({ ...draft, dueDate: e.target.value })} data-testid="input-rfi-due" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="rfi-response">Answer</Label><Textarea id="rfi-response" rows={5} disabled={update.isPending} value={draft.response} onChange={e => setDraft({ ...draft, response: e.target.value })} data-testid="input-rfi-response" />
            <p className="text-xs text-muted-foreground">Saving an answer marks this request as responded. Nothing is emailed.</p></div>
          {editProblem && <p role="alert" className="text-sm text-destructive">{editProblem}</p>}
        </div>}
      </CrmDetailDrawer>

      <Dialog open={createOpen} onOpenChange={next => { if (!create.isPending) setCreateOpen(next); }}>
        <DialogContent aria-busy={create.isPending} data-testid="dialog-create-rfi">
          <DialogHeader><DialogTitle>New information request</DialogTitle><DialogDescription>Something you need from a merchant or a teammate, tracked here. Nothing is emailed.</DialogDescription></DialogHeader>
          <form id="new-rfi-form" className="space-y-4" onSubmit={e => { e.preventDefault(); submit(); }}>
            <div className="space-y-1.5"><Label htmlFor="new-rfi-subject">What information is needed?</Label><Input id="new-rfi-subject" required maxLength={250} className="min-h-11 text-base sm:text-sm" value={form.subject} onChange={e => setForm(prev => ({ ...prev, subject: e.target.value }))} data-testid="input-rfi-subject" /></div>
            <div className="space-y-1.5"><Label htmlFor="new-rfi-description">Details (optional)</Label><Textarea id="new-rfi-description" rows={3} value={form.description} onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))} data-testid="input-rfi-description" /></div>
            <TaskPicker label={manages ? "Contact (optional)" : "Contact"} kind="contact" value={form.contactId} choose={contactId => setForm(prev => ({ ...prev, contactId, assignedTo: "" }))} />
            <StaffPicker value={form.assignedTo} onChange={assignedTo => setForm(prev => ({ ...prev, assignedTo }))} contactId={Number(form.contactId) || null} testId="input-rfi-assigned" enabled={createOpen} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="new-rfi-category">Category</Label><select id="new-rfi-category" className={directorySelectClass + " block w-full"} value={form.category} onChange={e => setForm(prev => ({ ...prev, category: e.target.value }))} data-testid="select-rfi-category">{RFI_CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="new-rfi-priority">Priority</Label><select id="new-rfi-priority" className={directorySelectClass + " block w-full"} value={form.priority} onChange={e => setForm(prev => ({ ...prev, priority: e.target.value }))} data-testid="select-rfi-priority">{priorities.map(value => <option key={value}>{value}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="new-rfi-due">Due date (optional)</Label><Input id="new-rfi-due" type="date" className="min-h-11 text-base sm:text-sm" value={form.dueDate} onChange={e => setForm(prev => ({ ...prev, dueDate: e.target.value }))} data-testid="input-new-rfi-due" /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="new-rfi-requester">Who is asking? (optional)</Label><Input id="new-rfi-requester" maxLength={180} className="min-h-11 text-base sm:text-sm" value={form.requestedBy} onChange={e => setForm(prev => ({ ...prev, requestedBy: e.target.value }))} data-testid="input-rfi-requested-by" /></div>
            {createProblem && <p role="alert" className="text-sm text-destructive">{createProblem}</p>}
          </form>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={create.isPending} onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="new-rfi-form" className="min-h-11" disabled={!available || !form.subject.trim() || create.isPending || commands.uncertain.includes("create") || (!manages && !form.contactId)} data-testid="button-submit-rfi">{create.isPending ? "Creating…" : "Create request"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {trash && <LaunchDialog key={trash.nonce}><WorkTrashAction kind="rfi" items={() => [trash.rfi]} /></LaunchDialog>}
    </div>
  );
}
