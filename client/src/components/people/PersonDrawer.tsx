import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import type { Agent } from "@shared/schema";
import { AgentStatusDialog } from "@/components/crm/AgentProfileDeactivation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { PageTabs } from "@/components/crm/PageTabs";
import { UserAccountDialogs, roleLabel, type AccountAction } from "@/components/crm/UserOperationsActions";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { AgentProfileForm } from "./AgentProfileForm";
import { CommissionPanel } from "./CommissionPanel";
import { Facts } from "./Facts";
import { LinkLoginDialog } from "./LinkLoginDialog";
import { QuotaDialog } from "./QuotaDialog";
import { SessionsPanel } from "./SessionsPanel";
import type { AgentReadinessRow, RepMetricsResponse } from "./TeamActivity";
import { agentName, issueLabel, roleBadgeLabel, sinceText, STATE_LABEL, statusLabel, type PeopleResponse, type Person } from "./person";

const TABS = [{ value: "details", label: "Details" }, { value: "access", label: "Access" }, { value: "commission", label: "Commission" }, { value: "activity", label: "Activity" }];
type Dialog = AccountAction | "reset2fa" | "resend" | "profile" | "link" | "archive" | "quota";

/** Everything about one person. It reads that person alone, so it stays right when the list behind it is filtered or changes. */
export function PersonDrawer({ personKey, listed, onClose }: { personKey: string; listed?: Person; onClose: () => void }) {
  const [tab, setTab] = useState("details");
  const read = useCrmQuery<PeopleResponse>({ queryKey: ["/api/agents", "people", "one", personKey], queryFn: async ({ signal }) => (await apiRequest("GET", `/api/operations/people-directory?view=all&person=${encodeURIComponent(personKey)}`, undefined, undefined, signal)).json() });
  const person = read.data?.items[0] ?? (read.data ? undefined : listed);
  return <CrmDetailDrawer open onOpenChange={open => { if (!open) onClose(); }} title={person?.name ?? "Person"} description={person ? [person.account ? roleLabel(person.account.role) : roleBadgeLabel(person.agent?.role || "sales_rep"), STATE_LABEL[person.state], person.isTest && "Test"].filter(Boolean).join(" · ") : undefined}>
    {person ? <PageTabs label="About this person" value={tab} tabs={TABS} onChange={setTab} testId="tabs-person"><PersonPanel person={person} tab={tab} /></PageTabs>
      : read.isError ? <div role="alert" className="space-y-3 text-sm"><p>This person could not be loaded. Nothing has changed.</p><Button variant="outline" onClick={() => void read.refetch()}>Try again</Button></div>
      : read.data ? <p className="text-sm">This person is not in the list any more, or your account cannot open them.</p> : <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
  </CrmDetailDrawer>;
}

function PersonPanel({ person, tab }: { person: Person; tab: string }) {
  const { user } = useAuth(), { toast } = useToast();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { account, agent, name } = person, admin = user?.role === "admin";
  const close = () => setDialog(null), done = (title: string) => { close(); void queryClient.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title }); };
  const resend = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/activation/resend-rep-invite", { userId: account!.id })).json() as Promise<{ inviteDisposition: string }>,
    onSuccess: ({ inviteDisposition }) => { if (inviteDisposition !== "sent") throw new Error("The email service did not accept the invitation."); done("Invitation sent"); },
  });
  const reset = useMutation({ mutationFn: async () => { await apiRequest("POST", `/api/admin/users/${account!.id}/reset-2fa`, { expectedVersion: account!.accountVersion }); }, onSuccess: () => done(`Two-factor sign-in was reset for ${name}`) });
  const open = (next: Dialog) => { resend.reset(); reset.reset(); setDialog(next); };
  const accountAction = dialog === "edit" || dialog === "role" || dialog === "deactivate" || dialog === "reactivate" ? dialog : null;
  return <>
    {tab === "details" && <Details person={person} admin={admin} open={open} />}
    {tab === "access" && <Access person={person} admin={admin} self={account?.id === user?.id} ownId={String(user?.id ?? "")} open={open} />}
    {tab === "commission" && (agent ? <CommissionPanel agent={agent} onEdit={() => open("profile")} onQuota={() => open("quota")} />
      : <p className="text-sm">{name} has no commission profile, so nothing is paid to them. Sales reps and managers get one when they are invited.</p>)}
    {tab === "activity" && <Activity person={person} />}

    {account && <UserAccountDialogs action={accountAction} user={account} onClose={close} onDone={done} />}
    {dialog === "profile" && agent && <AgentProfileForm agent={agent} nameSetByLogin={admin && !!account} hasLogin={person.hasLogin} onClose={close} />}
    {dialog === "quota" && agent && <QuotaDialog agentId={agent.id} name={name} onClose={close} />}
    {dialog === "link" && agent && <LinkLoginDialog agent={agent} onClose={close} />}
    {dialog === "archive" && agent && <AgentStatusDialog id={agent.id} name={agentName(agent)} status={agent.status} expectedUpdatedAt={agent.updatedAt ? new Date(agent.updatedAt).toISOString() : null} onClose={close} onDone={done} />}
    <ConfirmDialog open={dialog === "reset2fa"} title={`Reset two-factor sign-in for ${name}`} description="Use this when they lost their phone. It removes their authenticator app and backup codes and signs them out everywhere. Until they set it up again, only a password protects the account."
      confirmLabel="Reset two-factor" destructive busy={reset.isPending} problem={reset.error ? requestProblem(reset.error, "It was not reset. Reload the page, then try again.") : undefined} onClose={close} onConfirm={() => reset.mutate()} testId="dialog-reset-2fa" />
    <ConfirmDialog open={dialog === "resend"} title={`Resend the invitation to ${name}`} description={`An invitation email goes to ${person.email ?? "their address"}.`}
      confirmLabel="Resend invitation" busy={resend.isPending} problem={resend.error ? requestProblem(resend.error, "The invitation was not confirmed. Try again in a few minutes.") : undefined} onClose={close} onConfirm={() => resend.mutate()} testId="dialog-resend-invite" />
  </>;
}

type PanelProps = { person: Person; admin: boolean; open: (dialog: Dialog) => void };
const action = "min-h-11 w-full justify-start sm:w-auto";

function Details({ person: { account, agent, email }, admin, open }: PanelProps) {
  const { data: agents } = useQuery<Agent[]>({ queryKey: ["/api/agents"], enabled: !!agent?.managerId });
  const manager = agents?.find(row => row.id === agent?.managerId);
  // A start date is a calendar day stored at midnight UTC. Reading it at noon keeps any time zone from moving it.
  const started = agent?.hireDate ? formatBusinessDate(`${new Date(agent.hireDate).toISOString().slice(0, 10)}T12:00:00Z`) : null;
  return <div className="space-y-4">
    <Facts items={[["Email", email || "Not recorded"], ...(agent ? [["Phone", agent.phone || "Not recorded"], ["Territory", agent.territory || "Not recorded"], ["Manager", agent.managerId ? manager ? agentName(manager) : "Not found" : "None"], ["Started", started ?? "Not recorded"]] as const : []),
      ...(account ? [["Team", account.team || "Not recorded"], ["Added", account.createdAt ? formatBusinessDate(account.createdAt) : "Not recorded"]] as const : [])]} />
    <div className="flex flex-wrap gap-2">
      {account && admin && <Button variant="outline" className={action} onClick={() => open("edit")} data-testid="button-edit-account">Edit name, email and team</Button>}
      {agent && <Button variant="outline" className={action} onClick={() => open("profile")} data-testid="button-edit-details">{account && admin ? "Edit phone, territory and manager" : "Edit details"}</Button>}
    </div>
  </div>;
}

function Access({ person: { account, agent, hasLogin, name }, admin, self, ownId, open }: PanelProps & { self: boolean; ownId: string }) {
  const archived = agent ? statusLabel(agent.status) === "Archived" : false;
  const profile = agent && <section className="space-y-3 border-t pt-4"><h3 className="font-semibold">New leads</h3>
    <p className="text-sm text-muted-foreground">{archived ? "Their commission profile is archived, so new leads do not go to them." : "New leads can go to them."}</p>
    <div className="flex flex-wrap gap-2">{!archived && <Button variant="outline" className={action} onClick={() => open("link")} data-testid="button-link-login">{hasLogin ? "Link a different login" : "Link a login"}</Button>}
      <Button variant="outline" className={`${action} ${archived ? "" : "text-destructive"}`} onClick={() => open("archive")} data-testid="button-archive-agent">{archived ? "Restore profile" : "Archive profile"}</Button></div></section>;
  if (!account) return <div className="space-y-4"><p className="text-sm">{hasLogin ? "They have a login. Only an administrator can see or change it." : `${name} has no login, so they cannot sign in.`}</p>{profile}</div>;
  const active = account.accountState === "active", staff = ["agent", "manager"].includes(account.role ?? "");
  return <div className="space-y-4">
    <Facts items={[["Role", roleLabel(account.role)], ["Login", !active ? "Off" : account.emailVerified ? "On" : "On, email not confirmed"], ["Two-factor sign-in", account.totpEnabled ? "On" : "Off"], ["Last active", <span title={account.lastActiveAt ? formatBusinessDateTime(account.lastActiveAt) : undefined}>{sinceText(account.lastActiveAt)}</span>]]} />
    {self && <p className="text-sm text-muted-foreground">This is your own account. Another administrator has to change its role or turn it off.</p>}
    <div className="flex flex-wrap gap-2">
      {!self && active && <Button variant="outline" className={action} onClick={() => open("role")} data-testid="button-change-role">Change role</Button>}
      {staff && active && !account.emailVerified && <Button variant="outline" className={action} onClick={() => open("resend")} data-testid="button-resend-invite">Resend invitation</Button>}
      {account.totpEnabled && !self && <Button variant="outline" className={action} onClick={() => open("reset2fa")} data-testid="button-reset-2fa">Reset two-factor sign-in</Button>}
      {!active && <Button variant="outline" className={action} onClick={() => open("reactivate")} data-testid="button-reactivate">Turn on login</Button>}
      {!self && <Button variant="outline" className={`${action} ${active ? "text-destructive" : ""}`} onClick={() => open("deactivate")} data-testid="button-deactivate">{active ? "Turn off login" : "Hand over remaining work"}</Button>}
    </div>
    {admin && <SessionsPanel userId={account.id} currentUserId={ownId} />}
    {profile}
  </div>;
}

function Activity({ person: { account, agent, name } }: { person: Person }) {
  const metrics = useQuery<RepMetricsResponse>({ queryKey: ["/api/agents/rep-metrics", "week", "", ""], queryFn: async () => (await apiRequest("GET", "/api/agents/rep-metrics?range=week")).json(), enabled: !!agent, staleTime: 60_000 });
  const setup = useQuery<AgentReadinessRow[]>({ queryKey: ["/api/agents/readiness?view=setup"], enabled: !!agent, staleTime: 60_000 });
  if (!agent) return <p className="text-sm">{account?.lastActiveAt ? `Last active ${sinceText(account.lastActiveAt).toLowerCase()}.` : "No activity recorded yet."} Calls and tasks are counted for people with a commission profile.</p>;
  if (metrics.isError || setup.isError) return <p role="alert" className="text-sm">Activity could not be loaded. <Button size="sm" variant="outline" onClick={() => { void metrics.refetch(); void setup.refetch(); }}>Try again</Button></p>;
  if (!metrics.data || !setup.data) return <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>;
  const row = metrics.data.agents.find(item => item.agentId === agent.id), work = setup.data.find(item => item.agentId === agent.id);
  const count = (group: Record<string, number> | null | undefined, ...keys: string[]) => group ? String(keys.reduce((sum, key) => sum + (group[key] ?? 0), 0)) : "Could not be loaded";
  return <div className="space-y-6">
    <section className="space-y-3"><h3 className="font-semibold">This week</h3>
      {row ? <Facts items={[["Calls made", count(row.callsByOutcome, "_total")], ["Conversations", count(row.callsByOutcome, "human_conversation")], ["Appointments booked", count(row.appointmentsByStatus, "scheduled")], ["Appointments held", count(row.appointmentsByStatus, "completed", "held")], ["Tasks done", row.taskStats ? String(row.taskStats.completed) : "Could not be loaded"], ["Tasks overdue", row.taskStats ? String(row.taskStats.overdue) : "Could not be loaded"]]} />
        : <p className="text-sm text-muted-foreground">Nothing recorded for {name} this week.</p>}</section>
    {work && <section className="space-y-3"><h3 className="font-semibold">Now</h3>
      <Facts items={[["Contacts", plural(work.assignmentCount, "contact")], ["Last call", work.lastActivityAt ? formatBusinessDate(work.lastActivityAt) : "No calls logged"], ["Setup", work.ready ? "Ready for leads" : work.reasons.map(issueLabel).join(", ") || "Not ready"]]} /></section>}
  </div>;
}
