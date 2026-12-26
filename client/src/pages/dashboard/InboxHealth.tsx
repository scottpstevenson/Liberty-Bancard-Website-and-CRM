import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pause, Play, Plus } from "lucide-react";
import { plural } from "@shared/crm-format";
import { ALLOWED_SENDING_DOMAINS, VERTICALS } from "@shared/schema";
import { effectiveSenderDailyLimit, inboxDailyLimitProblem, inboxDomainProblem, INBOX_DAILY_MAX, INBOX_DAILY_MIN, isUsableSenderIdentity } from "@shared/sender-identity-state";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { IntegrationCardEvidence } from "@/components/crm/IntegrationCardEvidence";
import { ReadProblem } from "@/components/crm/ReadAge";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { RowMenu } from "@/components/crm/RowMenu";
import { Empty, Figures, Heading } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { decodeJsonResponse, isRecord } from "@/lib/decode-json-response";
import { summarizeDomains } from "@/lib/domain-health-summary";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";

/** The one inbox list. Every screen that needs an inbox reads or links to this one. */
const INBOXES = "/api/admin/sending-identities";
const INBOX_KEYS = [[INBOXES], ["/api/sdr/inbox-health"], ["/api/sdr/sending-identities"], ["/api/sdr/operator/send-monitoring"], ["/api/operator/activation-status"]];
const MAIN_INBOX = "Scott@mail.libertybancard.com";
const isMain = (inbox: { emailAddress: string }) => inbox.emailAddress.toLowerCase() === MAIN_INBOX.toLowerCase();
const isSeedReceipt = (v: unknown): v is { created: boolean; message?: string } =>
  isRecord(v) && typeof v.created === "boolean" && (v.message === undefined || typeof v.message === "string");

interface Inbox {
  id: number; label: string; domain: string; emailAddress: string; mailboxType: string | null; isActive: boolean | null;
  warmupStatus: string | null; warmupStartedAt: string | null; dailyLimit: number | null; sentToday: number | null; healthScore: number | null; verticalAssignment: string | null;
  effectiveDailyLimit?: number;
  last7Days?: { sent: number; bounceRate: number; openRate: number; replyRate: number; complaintRate: number };
}

const STATES = [["warming", "Warming up (fewer a day at first)"], ["warm", "Ready"], ["paused", "Paused"], ["disabled", "Off"]] as const;
const MAILBOXES = [["google_workspace", "Google Workspace"], ["microsoft_365", "Microsoft 365"], ["smtp", "Other mail server"], ["other", "Other"]] as const;
const DAY = 86_400_000;
function stateWords(inbox: Inbox): string {
  if (inbox.warmupStatus === "paused") return "Paused";
  if (inbox.warmupStatus === "disabled" || inbox.isActive !== true) return "Off";
  if (inbox.warmupStatus === "warm") return "Ready";
  if (inbox.warmupStatus !== "warming") return plainLabel(inbox.warmupStatus);
  const started = inbox.warmupStartedAt ? new Date(inbox.warmupStartedAt).getTime() : NaN;
  return Number.isFinite(started) ? `Warming up, day ${Math.max(1, Math.floor((Date.now() - started) / DAY) + 1)}` : "Warming up";
}

const NEW_INBOX = { emailAddress: "", label: "", mailboxType: "google_workspace", dailyLimit: "30", warmupStatus: "warming", vertical: "" };
type InboxForm = typeof NEW_INBOX;
const formOf = (inbox: Inbox): InboxForm => ({ emailAddress: inbox.emailAddress, label: inbox.label, mailboxType: inbox.mailboxType ?? "google_workspace", dailyLimit: String(inbox.dailyLimit ?? 30), warmupStatus: inbox.warmupStatus ?? "warming", vertical: inbox.verticalAssignment ?? "" });
/** What is missing or wrong, one line per field, so the reason sits beside the box that needs fixing. A value that was not changed is not questioned. */
function inboxProblems(form: InboxForm, before: InboxForm | null): Partial<Record<keyof InboxForm, string>> {
  const email = form.emailAddress.trim();
  const emailProblem = email === before?.emailAddress ? null : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? inboxDomainProblem(email, ALLOWED_SENDING_DOMAINS) : "Enter a full email address, such as sales@libertybancard.com.";
  const limitProblem = form.dailyLimit === before?.dailyLimit ? null : inboxDailyLimitProblem(form.dailyLimit);
  return { ...(emailProblem && { emailAddress: emailProblem }), ...(!form.label.trim() && { label: "Give it a name your team will know." }), ...(limitProblem && { dailyLimit: limitProblem }) };
}

function InboxDrawer({ inbox, onClose, onSaved }: { inbox: Inbox | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const before = inbox ? formOf(inbox) : null;
  const [form, setForm] = useState<InboxForm>(before ?? NEW_INBOX);
  const [checked, setChecked] = useState(false);
  const problems = inboxProblems(form, before);
  const save = useMutation({
    mutationFn: async () => {
      const email = form.emailAddress.trim();
      const body = {
        label: form.label.trim(), mailboxType: form.mailboxType, warmupStatus: form.warmupStatus, verticalAssignment: form.vertical.trim() || null,
        ...(email !== before?.emailAddress && { emailAddress: email, domain: email.split("@")[1].toLowerCase() }),
        ...(form.dailyLimit !== before?.dailyLimit && { dailyLimit: Number(form.dailyLimit) }),
      };
      if (inbox) await apiRequest("PATCH", `${INBOXES}/${inbox.id}`, body); else await apiRequest("POST", INBOXES, { ...body, isActive: true });
    },
    onSuccess: () => { onSaved(); toast({ title: inbox ? "Inbox saved" : "Inbox added", description: "Nothing was sent." }); onClose(); },
  });
  const set = (key: keyof InboxForm, value: string) => setForm(now => ({ ...now, [key]: value }));
  const field = (key: keyof InboxForm, label: string, testId: string, help?: string, props: React.ComponentProps<typeof Input> = {}) => {
    const id = `inbox-${key}`, problem = checked ? problems[key] : undefined;
    return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
      <Input id={id} value={form[key]} onChange={event => set(key, event.target.value)} aria-invalid={!!problem || undefined} aria-describedby={problem || help ? `${id}-note` : undefined} data-testid={testId} {...props} />
      {(problem || help) && <p id={`${id}-note`} className={`text-sm ${problem ? "text-destructive" : "text-muted-foreground"}`} role={problem ? "alert" : undefined}>{problem ?? help}</p>}</div>;
  };
  const select = (key: keyof InboxForm, label: string, testId: string, options: readonly (readonly [string, string])[]) => <div className="space-y-1.5"><Label htmlFor={`inbox-${key}`}>{label}</Label>
    <select id={`inbox-${key}`} value={form[key]} onChange={event => set(key, event.target.value)} data-testid={testId} className="block min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground md:text-sm">{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>;
  const industries: (readonly [string, string])[] = [["", "Any industry"], ...VERTICALS.map(v => [v, plainLabel(v)] as const)];
  if (form.vertical && !industries.some(([value]) => value === form.vertical)) industries.push([form.vertical, plainLabel(form.vertical)]);
  return <RecordEditDrawer open onOpenChange={open => { if (!open) onClose(); }} title={inbox ? `Edit ${inbox.label}` : "Add an inbox"} description={inbox ? "Changes apply to the next email." : "Adding an inbox does not start any sending."} testId={inbox ? "dialog-edit-inbox" : "dialog-add-inbox"}
    dirty={JSON.stringify(form) !== JSON.stringify(before ?? NEW_INBOX)} saving={save.isPending} submitLabel={inbox ? "Save inbox" : "Add inbox"} submitTestId="button-submit-inbox"
    onSubmit={() => { setChecked(true); const first = Object.keys(problems)[0]; if (first) { document.getElementById(`inbox-${first}`)?.focus(); return; } save.mutate(); }}>
    {field("emailAddress", "Email address", "input-email", `On one of these domains: ${ALLOWED_SENDING_DOMAINS.join(", ")}.`, { type: "email", autoComplete: "off" })}
    {field("label", "Name", "input-label", "Only staff see this.")}
    {field("dailyLimit", "Most emails a day", "input-daily-limit", `${INBOX_DAILY_MIN} to ${INBOX_DAILY_MAX}. Sending more risks landing in spam.`, { type: "number", inputMode: "numeric", min: INBOX_DAILY_MIN, max: INBOX_DAILY_MAX })}
    {select("warmupStatus", "Is it ready to send?", "select-warmup-status", inbox ? STATES : STATES.slice(0, 2))}
    {select("mailboxType", "Email provider", "select-mailbox-type", MAILBOXES)}
    {select("vertical", "Industry", "select-vertical", industries)}
    {save.error && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(save.error, "The inbox was not saved. Try again.")}</p>}
  </RecordEditDrawer>;
}

export default function InboxHealth() {
  const { toast } = useToast();
  const isAdmin = useAuth().user?.role === "admin";
  const qc = useQueryClient();
  const refresh = () => { for (const queryKey of INBOX_KEYS) void qc.invalidateQueries({ queryKey }); };
  // Only an admin may read the week's results, so a manager gets the same list without them.
  const list = useCrmQuery<Inbox[] | { identities: Inbox[] }>({ queryKey: [isAdmin ? "/api/sdr/inbox-health" : INBOXES], refetchInterval: 30_000 });
  const inboxes = Array.isArray(list.data) ? list.data : list.data?.identities;
  const [editing, setEditing] = useState<Inbox | "new" | null>(null);
  const [deleting, setDeleting] = useState<Inbox | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  const failed = (title: string) => (error: unknown) => toast({ title, description: humanErrorMessage(error), variant: "destructive" });
  const change = useMutation({
    mutationFn: ({ inbox, body }: { inbox: Inbox; body: Record<string, unknown>; done: string }) => apiRequest("PATCH", `${INBOXES}/${inbox.id}`, body),
    onSuccess: (_result, { done }) => { refresh(); toast({ title: done }); }, onError: failed("Inbox not changed"),
  });
  const bulk = useMutation({
    mutationFn: ({ action, identityIds }: { action: "pause" | "resume"; identityIds: number[] }) => apiRequest("POST", "/api/sdr/sending-identities/bulk-action", { action, identityIds }),
    onSuccess: (_result, { action, identityIds }) => { refresh(); setSelected(new Set()); toast({ title: `${plural(identityIds.length, "inbox", "inboxes")} ${action === "pause" ? "paused" : "warming up again"}` }); }, onError: failed("Inboxes not changed"),
  });
  const remove = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `${INBOXES}/${id}`), onSuccess: () => { refresh(); setDeleting(null); toast({ title: "Inbox deleted" }); } });
  const addMain = useMutation({
    mutationFn: async () => decodeJsonResponse(await apiRequest("POST", "/api/admin/seed-scott-identity", {}), isSeedReceipt, "Seed"),
    onSuccess: data => { refresh(); toast({ title: data.created ? "Main inbox added" : "The main inbox is already here", description: "Nothing was sent." }); }, onError: failed("The main inbox was not added"),
  });
  const reset = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/sdr/inbox-maintenance")).json() as Promise<{ execution?: string }>,
    onSuccess: result => { refresh(); toast({ title: result.execution === "completed" ? "Daily reset done" : result.execution === "held" ? "The daily reset is already running" : "The daily reset was already done today" }); }, onError: failed("Daily reset not done"),
  });
  const score = useMutation({ mutationFn: () => apiRequest("POST", "/api/sdr/inbox-health-scores"), onSuccess: () => { refresh(); toast({ title: "Health scores updated" }); }, onError: failed("Health scores not updated") });

  const header = <Heading title="Inboxes we send from" action={<Button onClick={() => setEditing("new")} data-testid="button-add-inbox"><Plus className="h-4 w-4" aria-hidden="true" />Add inbox</Button>}>
    The CRM picks the healthiest ready inbox for each message. Each one sends {INBOX_DAILY_MIN} to {INBOX_DAILY_MAX} emails a day at most, and fewer while it warms up.
  </Heading>;
  const drawer = editing && <InboxDrawer key={editing === "new" ? "new" : editing.id} inbox={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />;
  if (!inboxes) return <div className="space-y-4" data-testid="page-inbox-health">{header}
    {list.isError ? <ReadProblem error={list.error} subject="The inboxes" onRetry={() => void list.refetch()} retrying={list.isFetching} testId="page-inbox-health-error" /> : <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading inboxes…</p>}
    {drawer}</div>;

  const allowed = (inbox: Inbox) => inbox.effectiveDailyLimit ?? effectiveSenderDailyLimit(inbox);
  const usable = inboxes.filter(isUsableSenderIdentity), poor = usable.filter(inbox => inbox.healthScore != null && inbox.healthScore < 70);
  const domains = summarizeDomains(inboxes.map(inbox => ({ ...inbox, effectiveDailyLimit: allowed(inbox) })));
  const chosen = inboxes.filter(inbox => selected.has(inbox.id)).map(inbox => inbox.id);
  const choose = (id: number) => setSelected(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });

  return <div className="space-y-4" data-testid="page-inbox-health">
    {header}
    <Figures testId="inbox-capacity-overview" items={[
      { label: "Can send now", value: `${usable.length} of ${inboxes.length}`, testId: "value-active-inboxes" },
      { label: "Sent today", value: inboxes.reduce((sum, inbox) => sum + (inbox.sentToday ?? 0), 0), note: `of ${inboxes.reduce((sum, inbox) => sum + allowed(inbox), 0)} allowed`, testId: "value-capacity-used" },
      { label: "Need attention", value: poor.length, note: poor.length ? poor.map(inbox => inbox.label).join(", ") : "Health below 70", testId: "value-degraded-inboxes" },
    ]} />

    {chosen.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3" data-testid="bulk-action-bar">
      <span className="text-sm font-medium">{chosen.length} selected</span>
      <Button variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: "pause", identityIds: chosen })} data-testid="button-bulk-pause"><Pause className="h-4 w-4" aria-hidden="true" />Pause</Button>
      <Button variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: "resume", identityIds: chosen })} data-testid="button-bulk-resume"><Play className="h-4 w-4" aria-hidden="true" />Warm up again</Button>
      <Button variant="ghost" onClick={() => setSelected(new Set())} data-testid="button-clear-selection">Clear</Button>
    </div>}

    {!inboxes.length ? <Empty testId="empty-identities">No inboxes yet. Outreach cannot send until there is one.</Empty>
      : <ul className="divide-y rounded-lg border bg-card text-sm" data-testid="identity-health-table">{inboxes.map(inbox => {
        const state = stateWords(inbox), stopped = inbox.warmupStatus === "paused" || inbox.warmupStatus === "disabled", week = inbox.last7Days;
        // Nothing sent in the week means there is no rate, not 0%.
        const share = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
        return <li key={inbox.id} className="flex items-start gap-1 py-1 pr-2 md:items-center" data-testid={`identity-row-${inbox.id}`}>
          <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" className="h-4 w-4" checked={selected.has(inbox.id)} onChange={() => choose(inbox.id)} aria-label={`Select ${inbox.emailAddress}`} data-testid={`checkbox-select-${inbox.id}`} /></label>
          <div className="grid min-w-0 flex-1 gap-x-4 gap-y-1 py-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_9.5rem] md:items-center">
            <div className="min-w-0"><p className="font-medium">{inbox.label}{isMain(inbox) && <span className="font-normal text-muted-foreground"> (main inbox)</span>}</p><p className="break-all text-muted-foreground">{inbox.emailAddress}</p></div>
            <div className="min-w-0"><p><span className="font-medium">{state}</span>, {inbox.sentToday ?? 0} of {allowed(inbox)} sent today{inbox.dailyLimit != null && allowed(inbox) !== inbox.dailyLimit ? `. Its full limit is ${inbox.dailyLimit}` : ""}.</p>
              <p className="text-muted-foreground">Health {inbox.healthScore == null ? "not known" : <span className={inbox.healthScore < 70 ? "font-medium text-destructive" : undefined}>{inbox.healthScore.toFixed(0)} of 100</span>}.
                {week && (Number(week.sent) > 0 ? <> Last 7 days: <span className={week.bounceRate > 0.05 ? "font-medium text-destructive" : undefined}>{share(week.bounceRate)} bounced</span>, {share(week.replyRate)} replied, <span className={week.complaintRate > 0.001 ? "font-medium text-destructive" : undefined}>{share(week.complaintRate, 2)} complained</span>.</> : " Nothing sent in the last 7 days.")}</p></div>
            {stopped ? <Button variant="outline" className="min-h-11 justify-self-start md:justify-self-end" disabled={change.isPending} aria-label={`Warm up ${inbox.emailAddress} again`} onClick={() => change.mutate({ inbox, body: { warmupStatus: "warming", isActive: true, warmupStartedAt: new Date().toISOString() }, done: "Inbox resumed. It is warming up." })} data-testid={`button-resume-${inbox.id}`}>Warm up again</Button>
              : <Button variant="outline" className="min-h-11 justify-self-start md:justify-self-end" disabled={change.isPending} aria-label={`${inbox.isActive === true ? "Turn off" : "Turn on"} ${inbox.emailAddress}`} onClick={() => change.mutate({ inbox, body: { isActive: inbox.isActive !== true }, done: inbox.isActive === true ? "Inbox turned off" : "Inbox turned on" })} data-testid={`toggle-active-${inbox.id}`}>{inbox.isActive === true ? "Turn off" : "Turn on"}</Button>}
          </div>
          <RowMenu label={`Actions for ${inbox.emailAddress}`} testId={`menu-inbox-${inbox.id}`}>
            <DropdownMenuItem onSelect={() => setEditing(inbox)} data-testid={`button-edit-${inbox.id}`}>Edit</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive" onSelect={() => { remove.reset(); setDeleting(inbox); }} data-testid={`button-delete-${inbox.id}`}>Delete</DropdownMenuItem>
          </RowMenu>
        </li>;
      })}</ul>}

    {isAdmin && !inboxes.some(isMain) && <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">The usual main inbox, {MAIN_INBOX}, is not in the list. <Button variant="outline" disabled={addMain.isPending} onClick={() => addMain.mutate()} data-testid="button-seed-scott">{addMain.isPending ? "Adding…" : "Add the main inbox"}</Button></p>}

    {domains.length > 1 && <section className="space-y-2"><h3 className="text-base font-semibold">By domain</h3>
      <ul className="divide-y rounded-lg border bg-card text-sm" data-testid="domain-summary">{domains.map(domain => <li key={domain.domain} className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5" data-testid={`domain-card-${domain.domain}`}>
        <span className="font-medium">{domain.domain}</span><span className="text-muted-foreground">{domain.active} of {domain.count} in use, {domain.sent} of {domain.capacity} sent today, average health {domain.avgHealth == null ? "not known" : domain.avgHealth.toFixed(0)} ({domain.knownHealth} of {domain.count} scored)</span></li>)}</ul></section>}

    {isAdmin && <TechnicalSection title="Upkeep and technical details" hint="These run by themselves every day." testId="technical-senders">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={score.isPending} onClick={() => score.mutate()} data-testid="button-recalc-health">{score.isPending ? "Updating…" : "Update health scores"}</Button>
        <Button variant="outline" disabled={reset.isPending} onClick={() => reset.mutate()} data-testid="button-run-maintenance">{reset.isPending ? "Running…" : "Run daily reset"}</Button>
      </div>
      <IntegrationCardEvidence kind="sending" />
    </TechnicalSection>}

    {drawer}
    <ConfirmDialog open={!!deleting} title="Delete this inbox?" description={`${deleting?.emailAddress ?? "The inbox"} will be removed from the CRM. The mailbox itself is not touched. This cannot be undone.`} confirmLabel="Delete inbox" destructive busy={remove.isPending}
      problem={remove.error ? humanErrorMessage(remove.error, "The inbox was not deleted. Try again.") : undefined} onConfirm={() => deleting && remove.mutate(deleting.id)} onClose={() => setDeleting(null)} testId="dialog-delete-inbox" />
  </div>;
}
