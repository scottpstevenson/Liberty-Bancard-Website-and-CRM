import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, UserPlus } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { DirectoryPager, DirectoryTableTools, directorySelectClass, useDirectoryState } from "@/components/crm/DirectoryTableTools";
import { PageTabs } from "@/components/crm/PageTabs";
import { StaffTable } from "@/components/crm/StaffTable";
import { roleLabel } from "@/components/crm/UserOperationsActions";
import { AgentPay } from "@/components/people/AgentPay";
import { AgentProfileForm } from "@/components/people/AgentProfileForm";
import { InvitePerson } from "@/components/people/InvitePerson";
import { PersonDrawer } from "@/components/people/PersonDrawer";
import { TeamActivity } from "@/components/people/TeamActivity";
import { TwoFactorStatus } from "@/components/people/TwoFactorStatus";
import { roleBadgeLabel, sinceText, STATE_LABEL, type PeopleResponse, type Person } from "@/components/people/person";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { useUrlParam } from "@/hooks/use-url-param";
import { exportToCSV } from "@/lib/export-csv";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const TABS = [{ value: "people", label: "People" }, { value: "activity", label: "Team activity" }, { value: "pay", label: "Residual calculator" }];
const VIEWS = { active: "Active people", off: "Turned off or archived", portal: "Merchant and partner logins", test: "Test accounts", all: "Everyone" } as const;
const roleOf = (person: Person) => person.account ? roleLabel(person.account.role) : roleBadgeLabel(person.agent?.role || "sales_rep");
const splitOf = (person: Person) => person.agent ? person.agent.commissionSplitPercent === null ? "Not recorded" : `${person.agent.commissionSplitPercent}%` : "None";

/** Everyone who works here, with or without a login. Managers see the commission side only. */
export default function People() {
  const { user } = useAuth(), admin = user?.role === "admin";
  const [tab, setTab] = useUrlParam("people_view", "people", v => TABS.some(t => t.value === v) ? v : undefined);
  const [adding, setAdding] = useState<"invite" | "profile" | null>(null);
  if (!admin && user?.role !== "manager") return <div className="rounded-lg border p-6" data-testid="card-access-denied"><p className="text-muted-foreground" data-testid="text-access-denied">Only administrators and managers can open People. Ask one if you need a change.</p></div>;
  return <div className="space-y-4" data-testid="page-people">
    <CrmPageHeader headingLevel={2} title="People" primaryAction={<Button className="min-h-11" onClick={() => setAdding(admin ? "invite" : "profile")} data-testid="button-add-person"><UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />{admin ? "Invite person" : "Add a commission profile"}</Button>} />
    <PageTabs label="People views" value={tab} tabs={TABS} onChange={setTab} testId="tabs-people">
      {tab === "people" ? <Directory admin={admin} /> : tab === "activity" ? <TeamActivity /> : <AgentPay showModel={admin} />}
    </PageTabs>
    {adding === "invite" && <InvitePerson onClose={() => setAdding(null)} onProfileOnly={() => setAdding("profile")} />}
    {adding === "profile" && <AgentProfileForm agent={null} nameSetByLogin={false} hasLogin={false} onClose={() => setAdding(null)} />}
  </div>;
}

function Directory({ admin }: { admin: boolean }) {
  const directory = useDirectoryState("people");
  const [view, setView] = useUrlParam("people_status", "active", v => v in VIEWS && (admin || v !== "portal") ? v : undefined);
  const [twoFactor, setTwoFactor] = useUrlParam("people_2fa", "any", v => admin && ["any", "off"].includes(v) ? v : undefined);
  const [personKey, setPersonKey] = useUrlParam("person", "", v => /^[ua][\w:.@-]{1,120}$/.test(v) ? v : undefined);
  const { data: page, isLoading, isError, refetch } = useCrmQuery<PeopleResponse>({
    queryKey: ["/api/agents", "people", directory.params.toString(), view, twoFactor],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/operations/people-directory?${directory.params}&view=${view}&twoFactor=${twoFactor}`, undefined, undefined, signal)).json(),
  });
  const people = page?.items, columns = ["Name", "Role", "Status", "Territory", "Split", ...(admin ? ["Two-factor", "Last active"] : [])];
  const save = () => exportToCSV((people ?? []).map(p => ({ name: p.name, email: p.email ?? "", role: roleOf(p), status: STATE_LABEL[p.state], territory: p.agent?.territory ?? "", split: p.agent?.commissionSplitPercent ?? "", deals: p.agent?.totalDeals ?? "", revenue: p.agent?.totalRevenue ?? "", notes: p.agent?.notes ?? "" })), "people",
    [["name", "Name"], ["email", "Email"], ["role", "Role"], ["status", "Status"], ["territory", "Territory"], ["split", "Commission %"], ["deals", "Opportunities"], ["revenue", "Revenue"], ["notes", "Notes"]].map(([key, label]) => ({ key, label })));
  return <div className="space-y-4">
    <DirectoryTableTools state={directory} tableId="table-people" searchLabel={admin ? "Search name, email or team" : "Search name, email or territory"} columns={[...columns, ""]} sorts={["name", "email", "territory", "joined", ...(admin ? ["last_active"] : [])]}>
      <select aria-label="Who to show" className={directorySelectClass} value={view} onChange={e => { setView(e.target.value); directory.setPage(1); }}>{Object.entries(VIEWS).filter(([key]) => admin || key !== "portal").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <Button variant="outline" className="min-h-11" onClick={save} disabled={!people?.length} title="Saves the people shown on this page" data-testid="button-export-people"><Download className="mr-1 h-4 w-4" aria-hidden="true" />Export page</Button>
    </DirectoryTableTools>
    {page?.twoFactor && (view === "active" || view === "all" || view === "test") && <TwoFactorStatus summary={page.twoFactor} filtering={twoFactor === "off"} onFilter={on => { setTwoFactor(on ? "off" : "any"); directory.setPage(1); }} />}
    {isError ? <div role="alert" className="space-y-2 rounded-md border p-4"><p>The list of people could not be loaded. Nothing has changed.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      : isLoading || !page ? <div className="space-y-2" role="status" aria-label="Loading people" data-testid="skeleton-loading">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
      : <><StaffTable data-testid="table-people" aria-label="People">
        <TableHeader><TableRow>{columns.map(name => <TableHead key={name}>{name}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {page.items.map(p => <TableRow key={p.key} data-testid={`row-person-${p.key}`}>
            <TableCell><div className="min-w-0 max-w-80"><div className="flex min-w-0 items-center gap-2"><button type="button" className="min-w-0 truncate text-left font-medium text-primary hover:underline max-md:min-h-11 md:!min-h-0" title={p.name} onClick={() => setPersonKey(p.key)} data-testid={`button-person-${p.key}`}>{p.name}</button>{p.isTest && <Badge variant="outline">Test</Badge>}{!p.hasLogin && <Badge variant="outline">No login</Badge>}</div>
              {p.email && p.email !== p.name && <p className="truncate text-xs text-muted-foreground" title={p.email}>{p.email}</p>}</div></TableCell>
            <TableCell>{roleOf(p)}</TableCell>
            <TableCell>{p.state === "active" ? "Active" : <Badge variant="secondary">{STATE_LABEL[p.state]}</Badge>}</TableCell>
            <TableCell>{p.agent?.territory || "Not recorded"}</TableCell>
            <TableCell>{splitOf(p)}</TableCell>
            {admin && <TableCell>{!p.account ? "No login" : p.account.totpEnabled ? "On" : "Off"}</TableCell>}
            {admin && <TableCell><span title={p.account?.lastActiveAt ? formatBusinessDateTime(p.account.lastActiveAt) : undefined}>{sinceText(p.account?.lastActiveAt ?? null)}</span></TableCell>}
          </TableRow>)}
          {!page.items.length && <TableRow><TableCell colSpan={columns.length} className="py-8 text-center text-muted-foreground" data-testid="text-no-people">{directory.search || twoFactor === "off" ? "Nobody matches. Clear the search or choose another list." : view === "active" ? "Nobody here yet. Practice accounts are under Test accounts." : "Nobody on this list."}</TableCell></TableRow>}
        </TableBody>
      </StaffTable><DirectoryPager state={directory} total={page.total} /></>}
    {admin && <RequireTwoFactor />}
    {personKey && <PersonDrawer key={personKey} personKey={personKey} listed={people?.find(p => p.key === personKey)} onClose={() => setPersonKey("")} />}
  </div>;
}

function RequireTwoFactor() {
  const { toast } = useToast(), queryClient = useQueryClient(), key = ["/api/admin/mfa-settings"];
  const { data } = useQuery<{ mfaRequired: boolean }>({ queryKey: key });
  const [next, setNext] = useState<boolean | null>(null);
  const save = useMutation({
    mutationFn: async (mfaRequired: boolean) => (await apiRequest("PUT", "/api/admin/mfa-settings", { mfaRequired })).json(),
    onSuccess: saved => { queryClient.setQueryData(key, saved); setNext(null); toast({ title: saved.mfaRequired ? "Two-factor sign-in is now required" : "Two-factor sign-in is now optional" }); },
  });
  return <section className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm" data-testid="card-mfa-enforcement">
    <Switch id="require-mfa" checked={data?.mfaRequired ?? false} onCheckedChange={checked => { save.reset(); setNext(checked); }} disabled={!data || save.isPending} data-testid="switch-require-mfa" />
    <Label htmlFor="require-mfa" className="cursor-pointer font-normal">Require two-factor sign-in for staff</Label>
    <span className="text-muted-foreground">{!data ? "Loading…" : data.mfaRequired ? "On. Staff without it must set it up before they can work." : "Off. Each person decides."}</span>
    <ConfirmDialog open={next !== null} title={next ? "Require two-factor sign-in for staff" : "Make two-factor sign-in optional"} description={next ? "Admins, managers and agents without it must set it up straight away, even if they are signed in now. Make sure they know first." : "People can then sign in with a password only. Accounts that already use two-factor keep it."}
      confirmLabel={next ? "Require it" : "Make it optional"} destructive={next === false} busy={save.isPending} problem={save.error ? requestProblem(save.error, "The setting was not saved. Check your connection, then try again.") : undefined} onClose={() => setNext(null)} onConfirm={() => next !== null && save.mutate(next)} testId="dialog-mfa-required" />
  </section>;
}
