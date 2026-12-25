import { Fragment, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, ShieldOff, Monitor, UserPlus } from "lucide-react";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { RepInvitationForm } from "@/components/crm/RepInvitationForm";
import { StaffTable } from "@/components/crm/StaffTable";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmActionMenu, CrmDetailDrawer, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { DirectoryPager, DirectoryTableTools, directorySelectClass, useDirectoryState } from "@/components/crm/DirectoryTableTools";
import { UserAccountDialogs, personName, roleLabel, type AccountAction } from "@/components/crm/UserOperationsActions";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { useUrlParam } from "@/hooks/use-url-param";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface AdminUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  role: string | null;
  authProvider: string | null;
  emailVerified: string | null;
  totpEnabled: boolean | null;
  permissions: string[] | null;
  createdAt: string | null;
  accountState: "active" | "deactivated";
  accountVersion: number;
  team?: string | null;
  isTest?: boolean;
  lastActiveAt?: string | null;
}
interface TwoFactorSummary { staff: number; without: number; people: string[] }
interface MfaSettings { mfaRequired: boolean }
interface UserSessionRecord { id: string; ip: string | null; userAgent: string | null; createdAt: string | null; lastActiveAt: string | null }

function formatRelativeTime(dateStr: string | null): string {
  if (!dateStr) return "not recorded";
  const minutes = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${plural(hours, "hour")} ago` : `${plural(Math.floor(hours / 24), "day")} ago`;
}

function parseUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg/.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "another device";
  return `${browser} on ${device}`;
}

function SessionsPanel({ userId, currentUserId }: { userId: string; currentUserId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ["/api/admin/users", userId, "sessions"];
  const { data: sessions, isLoading, isError, refetch } = useQuery<UserSessionRecord[]>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", `/api/admin/users/${userId}/sessions`)).json(),
  });
  const signOut = useMutation({
    mutationFn: async (sessionId: string | null) => { await apiRequest("DELETE", sessionId ? `/api/admin/sessions/${sessionId}` : `/api/admin/users/${userId}/sessions`); },
    onSuccess: (_result, sessionId) => {
      void queryClient.invalidateQueries({ queryKey });
      toast({ title: sessionId ? "Signed out of that device" : "Signed out of every device" });
    },
    onError: (error: Error) => toast({ title: "Not signed out", description: requestProblem(error, "Check your connection, then try again."), variant: "destructive" }),
  });
  if (isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading devices…</p>;
  if (isError) return <p role="alert" className="text-sm">The device list could not be loaded. <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button></p>;
  if (!sessions?.length) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Monitor className="h-4 w-4" aria-hidden="true" />Not signed in on any device</p>;
  const own = userId === currentUserId;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Signed in on {plural(sessions.length, "device")}</span>
        {!own && <Button variant="outline" size="sm" onClick={() => signOut.mutate(null)} disabled={signOut.isPending} data-testid={`button-revoke-all-sessions-${userId}`}>Sign out of every device</Button>}
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {sessions.map(s => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid={`row-session-${s.id}`}>
            <span><span className="font-medium">{parseUserAgent(s.userAgent)}</span> <span className="text-muted-foreground">Last used {formatRelativeTime(s.lastActiveAt)}, signed in {formatRelativeTime(s.createdAt)}{s.ip && `, from ${s.ip}`}</span></span>
            {!own && <Button variant="ghost" size="sm" onClick={() => signOut.mutate(s.id)} disabled={signOut.isPending} data-testid={`button-revoke-session-${s.id}`}>Sign out</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const VIEWS = { active: "Active accounts", test: "Test accounts", retired: "Logins turned off", all: "All accounts" } as const;
const REMINDER = `Please turn on two-factor sign-in for your Liberty CRM account. It takes about two minutes.
1. Sign in and open Settings, then Security.
2. Choose "Set up authenticator app" and scan the code with an app such as Google Authenticator or Authy.
3. Save the backup codes somewhere safe.`;

/** Who on the current staff list signs in with a password only. Reads and copies; it never sends or changes anything. */
function TwoFactorStatus({ summary, filtering, onFilter }: { summary: TwoFactorSummary; filtering: boolean; onFilter: (on: boolean) => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  if (!summary.staff) return null;
  if (!summary.without) return <p className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm" data-testid="card-two-factor"><ShieldCheck className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />All {plural(summary.staff, "staff member")} use two-factor sign-in.</p>;
  const shown = summary.people.slice(0, 6), more = summary.people.length - shown.length;
  const copy = async () => {
    try { await navigator.clipboard.writeText(REMINDER); toast({ title: "Reminder copied", description: "Nothing was sent. Paste it into your own message." }); }
    catch { setText(REMINDER); }
  };
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 py-2 text-sm" aria-label="Two-factor sign-in" data-testid="card-two-factor">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2"><ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" /><span><strong>{summary.without} of {plural(summary.staff, "staff member")} {summary.without === 1 ? "has" : "have"} two-factor sign-in off:</strong> {shown.join(", ")}{more > 0 && ` and ${more} more`}</span></p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" aria-pressed={filtering} onClick={() => onFilter(!filtering)} data-testid="button-filter-two-factor">{filtering ? "Show everyone" : "Show only them"}</Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => void copy()} data-testid="button-copy-two-factor-reminder">Copy reminder</Button>
      </div>
      {text && <label className="w-full space-y-1">Copying is blocked in this browser. Select and copy this text:<textarea readOnly rows={5} className="block w-full rounded-md border bg-background p-2" value={text} onFocus={e => e.currentTarget.select()} /></label>}
    </section>
  );
}

export default function UserManagement() {
  const [inviteOpen, setInviteOpen] = useState(false);
  const directory = useDirectoryState("users");
  const [view, setView] = useUrlParam("users_view", "active", v => v in VIEWS ? v : undefined);
  const [twoFactor, setTwoFactor] = useUrlParam("users_2fa", "any", v => ["any", "off"].includes(v) ? v : undefined);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [open, setOpen] = useState<{ action: AccountAction | "reset2fa" | "resend"; user: AdminUser } | null>(null);
  const [mfaChange, setMfaChange] = useState<boolean | null>(null);
  const [sessionsFor, setSessionsFor] = useState<string | null>(null);
  const [rep, setRep] = useState({ firstName: "", lastName: "", email: "" });
  const isAdmin = user?.role === "admin";

  const { data: page, isLoading, isError, refetch } = useCrmQuery<{ items: AdminUser[]; total: number; twoFactor?: TwoFactorSummary }>({
    queryKey: ["/api/admin/users", directory.params.toString(), view, twoFactor], enabled: isAdmin,
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/operations/users-directory?${directory.params}&view=${view}&twoFactor=${twoFactor}`, undefined, undefined, signal)).json(),
  });
  const users = page?.items;
  const { data: mfaSettings } = useQuery<MfaSettings>({ queryKey: ["/api/admin/mfa-settings"], enabled: isAdmin });
  const reload = () => queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
  const done = (title: string) => { setOpen(null); toast({ title }); };

  const invite = useMutation({
    mutationFn: async (userId?: string) => (await apiRequest("POST", userId ? "/api/activation/resend-rep-invite" : "/api/activation/provision-rep", userId ? { userId } : rep)).json(),
    onSuccess: (data, userId) => {
      void reload();
      const sent = data.emailSent || data.inviteSent;
      toast({ title: sent ? "Invitation sent" : "Invitation not sent", description: data.message || (sent ? undefined : "The account is saved, but no invitation email went out. Try “Resend invitation” from the account’s Actions menu.") });
      if (userId) setOpen(null); else { setInviteOpen(false); setRep({ firstName: "", lastName: "", email: "" }); }
    },
  });
  const setMfaRequired = useMutation({
    mutationFn: async (mfaRequired: boolean) => (await apiRequest("PUT", "/api/admin/mfa-settings", { mfaRequired })).json(),
    onSuccess: data => {
      queryClient.setQueryData(["/api/admin/mfa-settings"], data);
      setMfaChange(null);
      toast({ title: data.mfaRequired ? "Two-factor sign-in is now required" : "Two-factor sign-in is now optional" });
    },
  });
  const resetMfa = useMutation({
    mutationFn: async (u: AdminUser) => { await apiRequest("POST", `/api/admin/users/${u.id}/reset-2fa`, { expectedVersion: u.accountVersion }); return u; },
    onSuccess: u => { void reload(); done(`Two-factor sign-in was reset for ${personName(u)}`); },
  });

  if (!isAdmin) return <div className="rounded-lg border p-6" data-testid="card-access-denied"><p className="text-muted-foreground" data-testid="text-access-denied">Only an administrator can manage user accounts. Ask one if you need a change.</p></div>;

  const show = (action: NonNullable<typeof open>["action"], u: AdminUser) => { invite.reset(); resetMfa.reset(); setOpen({ action, user: u }); };
  const menu = (u: AdminUser) => {
    const self = u.id === user?.id, active = u.accountState === "active", own = "This is your own account. Ask another administrator.";
    return [
      { label: "Edit details", allowed: true, onSelect: () => show("edit", u) },
      { label: "Change role", allowed: !self && active, reason: self ? own : "Turn the login on first.", onSelect: () => show("role", u) },
      { label: sessionsFor === u.id ? "Hide signed-in devices" : "Show signed-in devices", allowed: true, onSelect: () => setSessionsFor(sessionsFor === u.id ? null : u.id) },
      ...(["agent", "manager"].includes(u.role ?? "") && active ? [{ label: "Resend invitation", allowed: true, onSelect: () => show("resend", u) }] : []),
      ...(u.totpEnabled && !self ? [{ label: "Reset two-factor sign-in", allowed: true, onSelect: () => show("reset2fa", u) }] : []),
      ...(active ? [] : [{ label: "Turn on login", allowed: true, onSelect: () => show("reactivate", u) }]),
      { label: active ? "Turn off login" : "Hand over remaining work", allowed: !self, reason: own, destructive: active, onSelect: () => show("deactivate", u) },
    ];
  };

  return (
    <div className="crm-user-management space-y-4" data-testid="page-user-management">
      <CrmPageHeader headingLevel={2} title="User management" primaryAction={<Button data-testid="button-add-user" onClick={() => { invite.reset(); setInviteOpen(true); }}><UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />Invite sales rep</Button>} />
      <DirectoryTableTools state={directory} tableId="table-users" searchLabel="Search name, email or team" columns={["Name", "Role", "Login", "Two-factor", "Last active", "Joined", "Actions"]} sorts={["name", "email", "joined", "last_active"]}>
        <select aria-label="User account status" className={directorySelectClass} value={view} onChange={e => { setView(e.target.value); directory.setPage(1); }}>{Object.entries(VIEWS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </DirectoryTableTools>
      {page?.twoFactor && view !== "retired" && <TwoFactorStatus summary={page.twoFactor} filtering={twoFactor === "off"} onFilter={on => { setTwoFactor(on ? "off" : "any"); directory.setPage(1); }} />}
      {isError ? <div role="alert" className="space-y-2 rounded-md border p-4"><p>The account list is unavailable right now. Nothing has changed.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
        : isLoading || !page ? <div className="space-y-2" role="status" aria-label="Loading accounts" data-testid="skeleton-loading">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        : <>
          <StaffTable singleAction data-testid="table-users" aria-label="User accounts">
            <TableHeader><TableRow>
              <TableHead data-testid="th-name">Name</TableHead><TableHead data-testid="th-role">Role</TableHead><TableHead>Login</TableHead><TableHead data-testid="th-2fa">Two-factor</TableHead><TableHead>Last active</TableHead><TableHead data-testid="th-joined">Joined</TableHead><TableHead data-testid="th-actions">Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {users?.map(u => (
                <Fragment key={u.id}>
                  <TableRow data-testid={`row-user-${u.id}`} className={sessionsFor === u.id ? "bg-muted/30" : undefined}>
                    <TableCell data-testid={`text-name-${u.id}`}><div className="min-w-0 max-w-80"><div className="flex min-w-0 items-center gap-1"><button type="button" className="min-w-0 truncate text-left font-medium hover:underline max-md:min-h-11 md:!min-h-0" title={personName(u)} onClick={() => show("edit", u)} data-testid={`edit-user-${u.id}`}>{personName(u)}</button>{u.id === user?.id && <span className="shrink-0 text-muted-foreground">(you)</span>}</div><p className="truncate text-xs text-muted-foreground" title={u.email ?? undefined} data-testid={`text-email-${u.id}`}>{u.email ?? "No email recorded"}{u.team && ` · ${u.team}`}</p></div></TableCell>
                    <TableCell data-testid={`cell-role-${u.id}`}>{roleLabel(u.role)}</TableCell>
                    <TableCell data-testid={`cell-login-${u.id}`}>{u.accountState === "deactivated" ? <Badge variant="secondary">Off</Badge> : u.emailVerified ? "On" : <span title="They have not confirmed their email address yet.">On, email not confirmed</span>}</TableCell>
                    <TableCell data-testid={`cell-2fa-${u.id}`}>{u.totpEnabled ? <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400"><ShieldCheck className="h-4 w-4" aria-hidden="true" />On</span> : <span className="inline-flex items-center gap-1 text-muted-foreground"><ShieldOff className="h-4 w-4" aria-hidden="true" />Off</span>}</TableCell>
                    <TableCell><span title={u.lastActiveAt ? formatBusinessDateTime(u.lastActiveAt) : undefined}>{u.lastActiveAt ? formatRelativeTime(u.lastActiveAt) : "Not recorded"}</span></TableCell>
                    <TableCell data-testid={`text-joined-${u.id}`}>{u.createdAt ? formatBusinessDate(u.createdAt) : "Not recorded"}</TableCell>
                    <TableCell data-testid={`cell-actions-${u.id}`}><CrmActionMenu label={`Actions for ${personName(u)}`} actions={menu(u)} /></TableCell>
                  </TableRow>
                  {sessionsFor === u.id && <TableRow data-testid={`sessions-panel-${u.id}`}><TableCell colSpan={7} className="bg-muted/20 px-4 py-3"><SessionsPanel userId={u.id} currentUserId={user?.id ?? ""} /></TableCell></TableRow>}
                </Fragment>
              ))}
              {!users?.length && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground" data-testid="text-no-users">{directory.search || twoFactor === "off" ? "No accounts match. Clear the search or choose another account filter." : view === "active" ? "No active staff accounts yet. Practice accounts are under Test accounts." : "No accounts in this list. Choose another list above."}</TableCell></TableRow>}
            </TableBody>
          </StaffTable>
          <DirectoryPager state={directory} total={page.total} />
        </>}
      <section className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm" data-testid="card-mfa-enforcement">
        <Switch id="require-mfa" checked={mfaSettings?.mfaRequired ?? false} onCheckedChange={checked => { setMfaRequired.reset(); setMfaChange(checked); }} disabled={!mfaSettings || setMfaRequired.isPending} data-testid="switch-require-mfa" />
        <Label htmlFor="require-mfa" className="cursor-pointer font-normal">Require two-factor sign-in for everyone</Label>
        <span className="text-muted-foreground">{!mfaSettings ? "Loading…" : mfaSettings.mfaRequired ? "On. Anyone without it sets it up at their next sign-in." : "Off. Each person decides."}</span>
      </section>

      <CrmDetailDrawer open={inviteOpen} onOpenChange={next => { setInviteOpen(next); if (!next) setRep({ firstName: "", lastName: "", email: "" }); }} dirty={!!(rep.firstName || rep.lastName || rep.email)} saving={invite.isPending} title="Invite a sales rep" description="Creates their CRM login and emails them an invitation.">
        <div className="space-y-4"><RepInvitationForm value={rep} onChange={setRep} pending={invite.isPending} error={!open && invite.error ? requestProblem(invite.error, "Check your connection, then check the account list before trying again.") : undefined} onSubmit={() => invite.mutate(undefined)} />
          <p className="text-sm text-muted-foreground">Their commission split and territory are set on the Agents page.</p></div>
      </CrmDetailDrawer>
      <UserAccountDialogs action={open && open.action !== "reset2fa" && open.action !== "resend" ? open.action : null} user={open?.user ?? null} onClose={() => setOpen(null)} onDone={done} />
      <ConfirmDialog open={open?.action === "reset2fa"} title={`Reset two-factor sign-in for ${open ? personName(open.user) : ""}`} description="Use this when they lost their phone. It removes their authenticator app and backup codes and signs them out everywhere. Until they set it up again, only a password protects the account."
        confirmLabel="Reset two-factor" destructive busy={resetMfa.isPending} problem={resetMfa.error ? requestProblem(resetMfa.error, "It was not reset. Reload the page, then try again.") : undefined} onClose={() => setOpen(null)} onConfirm={() => open && resetMfa.mutate(open.user)} testId="dialog-reset-2fa" />
      <ConfirmDialog open={open?.action === "resend"} title={`Resend the invitation to ${open ? personName(open.user) : ""}`} description={`An invitation email goes to ${open?.user.email ?? "their address"}.`}
        confirmLabel="Resend invitation" busy={invite.isPending} problem={invite.error ? requestProblem(invite.error, "The invitation was not confirmed. Try again in a few minutes.") : undefined} onClose={() => setOpen(null)} onConfirm={() => open && invite.mutate(open.user.id)} testId="dialog-resend-invite" />
      <ConfirmDialog open={mfaChange !== null} title={mfaChange ? "Require two-factor sign-in for everyone" : "Make two-factor sign-in optional"} description={mfaChange ? "Anyone without it must set it up at their next sign-in before they can work. Make sure they know first." : "People can then sign in with a password only. Accounts that already use two-factor keep it."}
        confirmLabel={mfaChange ? "Require it" : "Make it optional"} destructive={mfaChange === false} busy={setMfaRequired.isPending} problem={setMfaRequired.error ? requestProblem(setMfaRequired.error, "The setting was not saved. Check your connection, then try again.") : undefined} onClose={() => setMfaChange(null)} onConfirm={() => mfaChange !== null && setMfaRequired.mutate(mfaChange)} testId="dialog-mfa-required" />
    </div>
  );
}
