import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmActionMenu, CrmDataState } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";

interface Rep { userId: string; name: string; email: string; paused: boolean; assignedCount: number }
interface Pool { version: number; reps: Rep[]; currentIndex: number; enabled: boolean }
interface LogEntry { contactId: number; contactName: string; assignedTo: string; assignedName: string; assignedAt: string }
interface LogResponse { log: LogEntry[]; total: number; page: number; pageSize: number; totalPages: number }
interface Staff { id: string; email: string | null; firstName: string | null; lastName: string | null }

const poolKey = "/api/admin/round-robin", logKey = "/api/admin/round-robin/log";
const pageSize = 25;
const fullName = (person: Staff) => `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim();

export default function RoundRobinAdmin() {
  const { user } = useAuth(), { toast } = useToast(), queryClient = useQueryClient(), mobile = useIsMobile();
  const [adding, setAdding] = useState(""), [removing, setRemoving] = useState<Rep | null>(null);
  const [filters, setFilters] = useState({ rep: "", startDate: "", endDate: "" }), [page, setPage] = useState(1);
  const changeFilter = (patch: Partial<typeof filters>) => { setFilters(prev => ({ ...prev, ...patch })); setPage(1); };
  const logParams = (extra: Record<string, string>) => new URLSearchParams([...Object.entries(filters).filter(([, value]) => value.trim()), ...Object.entries(extra)]).toString();

  const poolQuery = useQuery<Pool>({ queryKey: [poolKey], refetchInterval: 30000 });
  const staffQuery = useQuery<Staff[]>({ queryKey: ["/api/admin/round-robin/eligible-reps"] });
  const logQuery = useQuery<LogResponse>({
    queryKey: [logKey, page, filters],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${logKey}?${logParams({ page: String(page), pageSize: String(pageSize) })}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Assignment history unavailable");
      return res.json();
    },
  });
  const pool = poolQuery.data;

  const change = useMutation({
    mutationFn: async ({ method, path = "", body = {} }: { method: string; path?: string; body?: object; done: string }) =>
      (await apiRequest(method, poolKey + path, { ...body, expectedVersion: pool?.version })).json() as Promise<Pool>,
    onSuccess: (saved, { done }) => {
      queryClient.setQueryData([poolKey], saved);
      void queryClient.invalidateQueries({ queryKey: [poolKey] });
      setAdding(""); setRemoving(null);
      toast({ title: done });
    },
    onError: (err, { method }) => {
      void poolQuery.refetch();
      if (method !== "DELETE") toast({ title: "Not changed", description: requestProblem(err, "This was not confirmed. The list was reloaded; check it, then try again."), variant: "destructive" });
    },
  });

  if (!["admin", "manager"].includes(user?.role || "")) return <div className="space-y-4"><PageTitle>Lead rotation</PageTitle><CrmDataState state="denied" message="Only administrators and managers can manage lead rotation." /></div>;
  if (poolQuery.isLoading) return <div role="status" aria-label="Loading lead rotation" className="space-y-2"><PageTitle>Lead rotation</PageTitle>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>;
  if (poolQuery.isError || !pool) return <div className="space-y-4"><PageTitle>Lead rotation</PageTitle><CrmDataState state="unavailable" message="Lead rotation could not be loaded. This does not mean it is empty." onRetry={() => void poolQuery.refetch()} /></div>;

  const reps = pool.reps, active = reps.filter(rep => !rep.paused);
  const staff = staffQuery.data ?? [], available = staff.filter(person => !reps.some(rep => rep.userId === person.id));
  const sameName = (person: Staff) => staff.filter(other => fullName(other) === fullName(person)).length > 1;
  const label = (person: Staff) => !fullName(person) ? person.email ?? "Name not recorded" : sameName(person) && person.email ? `${fullName(person)} (${person.email})` : fullName(person);
  const addRep = () => {
    const person = available.find(row => row.id === adding);
    if (person) change.mutate({ method: "POST", path: "/rep", body: { userId: person.id, name: fullName(person) || person.email, email: person.email ?? "" }, done: `${label(person)} added to the rotation` });
  };
  const togglePause = (rep: Rep) => change.mutate({ method: "PATCH", path: `/rep/${encodeURIComponent(rep.userId)}`, body: { paused: !rep.paused }, done: rep.paused ? `${rep.name} is back in the rotation` : `${rep.name} is paused` });
  const actions = (rep: Rep) => <CrmActionMenu label={`Actions for ${rep.name}`} actions={[
    { label: rep.paused ? "Resume" : "Pause", allowed: true, pending: change.isPending, onSelect: () => togglePause(rep) },
    { label: "Remove from rotation", allowed: true, destructive: true, pending: change.isPending, onSelect: () => { change.reset(); setRemoving(rep); } },
  ]} />;
  const status = (rep: Rep) => <Badge variant={rep.paused ? "secondary" : "default"}>{rep.paused ? "Paused" : "Active"}</Badge>;
  const log = logQuery.data, filtered = Object.values(filters).some(value => value.trim());

  return (
    <div className="space-y-6" data-testid="page-round-robin">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <PageTitle>Lead rotation</PageTitle>
          <p className="text-sm text-muted-foreground" data-testid="text-rr-summary">{plural(active.length, "active rep")}{reps.length > active.length && `, ${reps.length - active.length} paused`}</p>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">Rotation {pool.enabled ? "on" : "off"}
          <Switch checked={pool.enabled} onCheckedChange={enabled => change.mutate({ method: "PUT", body: { enabled }, done: enabled ? "Lead rotation is on" : "Lead rotation is off" })} disabled={change.isPending} aria-label="Lead rotation" data-testid="switch-round-robin-enabled" />
        </label>
      </header>

      <section aria-labelledby="rr-reps" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="rr-reps" className="text-base font-semibold">Reps, in turn order</h2>
          <form className="flex w-full flex-wrap items-end gap-2 sm:w-auto" onSubmit={e => { e.preventDefault(); addRep(); }}>
            <div className="min-w-0 flex-1 space-y-1.5 sm:w-64"><Label htmlFor="rr-add">Add a rep</Label>
              <select id="rr-add" className={directorySelectClass + " block w-full"} value={adding} disabled={!staffQuery.data || change.isPending} onChange={e => setAdding(e.target.value)} data-testid="select-add-rep">
                <option value="">{staffQuery.isLoading ? "Loading staff…" : staffQuery.isError ? "Staff could not be loaded" : available.length ? "Choose a person" : "Everyone eligible is in the rotation"}</option>
                {available.map(person => <option key={person.id} value={person.id}>{label(person)}</option>)}
              </select></div>
            {staffQuery.isError ? <Button type="button" variant="outline" className="min-h-11" onClick={() => void staffQuery.refetch()}>Try again</Button>
              : <Button type="submit" className="min-h-11" disabled={!adding || change.isPending} data-testid="button-add-rep">Add</Button>}
          </form>
        </div>
        {!reps.length ? <div className="rounded-lg border p-8 text-center text-sm"><p className="font-medium">No one is in the rotation</p><p className="mt-1 text-muted-foreground">Add a rep above. Leads are then shared out in turn.</p></div>
          : mobile ? <ul className="space-y-3" aria-label="Reps in rotation">{reps.map(rep => <li key={rep.userId} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3" data-testid={`row-rep-${rep.userId}`}>
            <div className="min-w-0 space-y-1 text-sm"><p className="break-words font-medium">{rep.name}</p><p className="flex flex-wrap items-center gap-2 text-muted-foreground">{status(rep)}{plural(rep.assignedCount || 0, "lead")} given</p></div>{actions(rep)}
          </li>)}</ul>
          : <div className="overflow-hidden rounded-lg border bg-card"><Table data-testid="table-rep-pool" className="[&_:is(td,th)]:!py-1">
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>Leads given</TableHead><TableHead className="w-28">Actions</TableHead></TableRow></TableHeader>
            <TableBody>{reps.map(rep => <TableRow key={rep.userId} data-testid={`row-rep-${rep.userId}`}>
              <TableCell className="font-medium">{rep.name}</TableCell><TableCell>{status(rep)}</TableCell><TableCell>{rep.assignedCount || 0}</TableCell><TableCell>{actions(rep)}</TableCell>
            </TableRow>)}</TableBody>
          </Table></div>}
      </section>

      <section aria-labelledby="rr-log" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="rr-log" className="text-base font-semibold">Assignment history</h2>
          <Button variant="outline" className="min-h-11 gap-2" onClick={() => { window.location.href = `${logKey}?${logParams({ export: "csv" })}`; }} data-testid="button-export-csv"><Download className="h-4 w-4" aria-hidden="true" />Export CSV</Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full space-y-1.5 sm:w-52"><Label htmlFor="rr-filter-rep">Rep name</Label><Input id="rr-filter-rep" type="search" className="min-h-11 text-base sm:text-sm" value={filters.rep} onChange={e => changeFilter({ rep: e.target.value })} data-testid="input-filter-rep" /></div>
          <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-44"><Label htmlFor="rr-filter-from">From</Label><Input id="rr-filter-from" type="date" className="min-h-11 text-base sm:text-sm" value={filters.startDate} onChange={e => changeFilter({ startDate: e.target.value })} data-testid="input-filter-start-date" /></div>
          <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-44"><Label htmlFor="rr-filter-to">To</Label><Input id="rr-filter-to" type="date" className="min-h-11 text-base sm:text-sm" value={filters.endDate} onChange={e => changeFilter({ endDate: e.target.value })} data-testid="input-filter-end-date" /></div>
          {filtered && <Button variant="ghost" className="min-h-11" onClick={() => changeFilter({ rep: "", startDate: "", endDate: "" })} data-testid="button-clear-filters">Clear filters</Button>}
        </div>
        {logQuery.isError ? <CrmDataState state="unavailable" message="Assignment history could not be loaded. This does not mean it is empty." onRetry={() => void logQuery.refetch()} />
          : !log ? <div role="status" aria-label="Loading assignment history" className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          : !log.log.length ? <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">{filtered ? "No assignments match these filters." : "No leads have been shared out yet."}</p>
          : <>
            {mobile ? <ul className="space-y-2" aria-label="Assignment history">{log.log.map((entry, index) => <li key={index} className="rounded-lg border bg-card p-3 text-sm" data-testid={`row-log-${index}`}><p className="break-words font-medium">{entry.contactName}</p><p className="text-muted-foreground">Given to {entry.assignedName}, {formatBusinessDateTime(entry.assignedAt)}</p></li>)}</ul>
              : <div className="overflow-hidden rounded-lg border bg-card"><Table data-testid="table-assignment-log">
                <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Given to</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
                <TableBody>{log.log.map((entry, index) => <TableRow key={index} data-testid={`row-log-${index}`}><TableCell>{entry.contactName}</TableCell><TableCell>{entry.assignedName}</TableCell><TableCell>{formatBusinessDateTime(entry.assignedAt)}</TableCell></TableRow>)}</TableBody>
              </Table></div>}
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground" data-testid="text-log-count">{(log.page - 1) * pageSize + 1} to {Math.min(log.page * pageSize, log.total)} of {log.total}</span>
              {log.totalPages > 1 && <div className="flex items-center gap-2">
                <Button variant="outline" className="min-h-11" onClick={() => setPage(log.page - 1)} disabled={log.page <= 1} data-testid="button-prev-page">Previous</Button>
                <span data-testid="text-page-info">Page {log.page} of {log.totalPages}</span>
                <Button variant="outline" className="min-h-11" onClick={() => setPage(log.page + 1)} disabled={log.page >= log.totalPages} data-testid="button-next-page">Next</Button>
              </div>}
            </div>
          </>}
        <p className="text-xs text-muted-foreground">Shows the last 200 leads given out by this rotation. A lead may have changed owner since. Website and other inbound requests follow their own assignment rules.</p>
      </section>

      <ConfirmDialog open={!!removing} title={`Remove ${removing?.name ?? "this rep"} from the rotation?`} description="They stop getting new leads from it. Leads they already have stay with them." confirmLabel="Remove" destructive busy={change.isPending}
        problem={removing && change.isError ? requestProblem(change.error, "This was not confirmed. The list was reloaded; check it, then try again.") : undefined}
        onClose={() => setRemoving(null)} onConfirm={() => removing && change.mutate({ method: "DELETE", path: `/rep/${encodeURIComponent(removing.userId)}`, done: `${removing.name} removed from the rotation` })} testId="dialog-remove-rep" />
    </div>
  );
}
