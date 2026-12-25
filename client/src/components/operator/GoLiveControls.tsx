import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { effectiveSenderDailyLimit, isUsableSenderIdentity, remainingDailyCapacity } from "@shared/sender-identity-state";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { StaffTable } from "@/components/crm/StaffTable";
import { WebsiteEmailLaneSummary } from "@/components/dashboard/WebsiteEmailLaneCard";
import { Empty, Figures, Heading, LINK, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const post = async (url: string, body?: unknown) => (await apiRequest("POST", url, body)).json();
export const BUTTON = "min-h-11";
export const PAUSE_REASONS: Record<string, string> = { "Startup fail-closed default": "The CRM starts paused until an admin turns outreach on." };

function Drawer({ title, description, dirty, saving, saveLabel, saveDisabled, error, onClose, onSave, children }: { title: string; description: string; dirty: boolean; saving: boolean; saveLabel: string; saveDisabled?: boolean; error?: string; onClose: () => void; onSave: () => void; children: ReactNode }) {
  return <RecordEditDrawer open onOpenChange={open => { if (!open) onClose(); }} title={title} description={description} dirty={dirty} saving={saving} submitLabel={saveLabel} submitDisabled={saveDisabled} submitTestId="button-drawer-save" onSubmit={onSave}>{children}{error && <p key={error} ref={node => node?.scrollIntoView({ block: "nearest" })} role="alert" className="mt-4 text-sm text-destructive">{error}</p>}</RecordEditDrawer>;
}

/** A labelled text field at a size that is easy to use on a phone. */
export function Field({ id, label, hint, problem, children, ...input }: { id: string; label: string; hint?: ReactNode; problem?: string; children?: ReactNode } & Omit<React.ComponentProps<typeof Input>, "id">) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
    {children ?? <Input id={id} className="min-h-11 text-base" aria-invalid={!!problem || undefined} aria-describedby={problem || hint ? `${id}-note` : undefined} {...input} />}
    {(problem || hint) && <p id={`${id}-note`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"} role={problem ? "alert" : undefined}>{problem || hint}</p>}</div>;
}

// ── The outreach pause ──────────────────────────────────────────────────────────────
export interface OutboundSettings {
  outboundGlobalPaused: boolean; outboundGlobalPausedReason: string | null; outboundDailyEmailCap: number; coldEmailSendsToday: number; coldEmailRemainingToday: number;
  emailChannelPaused?: boolean; smsChannelPaused?: boolean; coldEmailChannelPaused?: boolean;
}
export const OUTBOUND_KEY = ["/api/system/outbound-settings"];

export function OutreachPausePanel({ canEdit }: { canEdit: boolean }) {
  const query = useCrmQuery<OutboundSettings>({ queryKey: OUTBOUND_KEY, refetchInterval: 30_000 });
  return <div className="space-y-6">
    <Heading title="Outreach pause">One switch for every email and text the CRM sends by itself. Replies you write and messages about an account are not affected.</Heading>
    <Loaded query={query} what="the outreach pause" testId="outbound-unavailable">{data => <PauseControls key={`${data.outboundGlobalPausedReason}-${data.outboundDailyEmailCap}`} data={data} canEdit={canEdit} />}</Loaded>
    <WebsiteEmailLaneSummary />
  </div>;
}

function PauseControls({ data, canEdit }: { data: OutboundSettings; canEdit: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const paused = data.outboundGlobalPaused;
  const saved = data.outboundGlobalPausedReason ?? "";
  const [asking, setAsking] = useState<"pause" | "cap" | null>(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState(PAUSE_REASONS[saved] ? "" : saved);
  const [cap, setCap] = useState(String(data.outboundDailyEmailCap));
  const [capProblem, setCapProblem] = useState("");
  const save = useMutation({
    mutationFn: ({ body }: { body: Partial<OutboundSettings>; done: string }) => apiRequest("PATCH", OUTBOUND_KEY[0], body),
    onSuccess: async (_r, { done }) => { setAsking(null); setNote(""); toast({ title: done }); await qc.invalidateQueries({ queryKey: OUTBOUND_KEY }); },
    onError: (error: Error) => { if (!asking) toast({ title: requestProblem(error, "Not saved. Try again."), variant: "destructive" }); },
  });
  const problem = save.isError ? requestProblem(save.error as Error, asking === "pause" ? paused ? "Outreach was not turned on. Try again." : "The pause did not finish. Messages are held for now. Press Pause outreach again." : "The limit was not saved. Try again.") : "";
  const limit = Number(cap), left = data.coldEmailRemainingToday;
  const parts = [data.emailChannelPaused && "email", data.coldEmailChannelPaused && "outreach email", data.smsChannelPaused && "texts"].filter(Boolean);
  const askCap = () => {
    if (!Number.isInteger(limit) || limit < 1 || limit > 2000) { setCapProblem("Enter a whole number from 1 to 2,000."); return; }
    setCapProblem("");
    if (limit > data.outboundDailyEmailCap) { save.reset(); setAsking("cap"); } else save.mutate({ body: { outboundDailyEmailCap: limit }, done: "Daily limit saved" });
  };
  return <>
    <StatusSummary testId="outbound-status-summary" label="Outreach" headline={paused ? "Outreach is paused" : "Outreach is on"}
      note={paused ? <span data-testid="banner-global-paused">Nothing goes out. {saved && <>Reason: {PAUSE_REASONS[saved] ?? saved}</>}</span> : "Emails and texts in running sequences go out, within the limits below and each contact's choices."}
      items={[
        { id: "pause", label: "Outreach", tone: paused ? "off" : "ok", status: paused ? "paused" : "on", testId: "badge-kill-switch-status", action: canEdit ? <Button variant={paused ? "outline" : "destructive"} className={BUTTON} onClick={() => { save.reset(); setAsking("pause"); }} data-testid="switch-global-pause">{paused ? "Turn outreach on" : "Pause outreach"}</Button> : undefined },
        { id: "today", label: "Outreach emails today", tone: left === 0 ? "attention" : "ok", status: `${data.coldEmailSendsToday.toLocaleString("en-US")} of ${data.outboundDailyEmailCap.toLocaleString("en-US")} sent`, text: left === 0 ? "The limit is reached. The rest wait until tomorrow." : undefined, testId: "text-sends-today" },
        ...(parts.length ? [{ id: "parts", label: "Paused on its own", tone: "off" as const, status: parts.join(", "), text: "This stays paused even when outreach is on." }] : []),
      ]} />
    {!canEdit && <p className="text-sm text-muted-foreground">Only an admin can change these.</p>}
    {canEdit && <div className="grid items-start gap-6 md:grid-cols-2">
      {paused && <form className="space-y-3" onSubmit={e => { e.preventDefault(); save.mutate({ body: { outboundGlobalPausedReason: reason.trim() }, done: "Reason saved" }); }}>
        <Field id="pause-reason" label="Reason for the pause" hint="Everyone who opens this page sees it. It is also kept in the audit log." maxLength={300} placeholder="For example: waiting for the new wording" value={reason} onChange={e => setReason(e.target.value)} data-testid="input-pause-reason" />
        <Button type="submit" variant="outline" className={BUTTON} disabled={save.isPending || !reason.trim() || reason.trim() === saved} data-testid="button-save-pause-reason">Save reason</Button>
      </form>}
      <form className="space-y-3" noValidate onSubmit={e => { e.preventDefault(); askCap(); }}>
        <Field id="daily-cap" label="Outreach emails allowed a day" type="number" inputMode="numeric" min={1} max={2000} problem={capProblem} hint="For the whole account. When it is reached, the rest wait until the next day. The day restarts in the evening, Eastern time." value={cap} onChange={e => { setCap(e.target.value); setCapProblem(""); }} data-testid="input-daily-cap" />
        <Button type="submit" variant="outline" className={BUTTON} disabled={save.isPending || cap === String(data.outboundDailyEmailCap)} data-testid="button-save-daily-cap">Save limit</Button>
      </form>
    </div>}
    <ConfirmDialog open={asking === "pause"} title={paused ? "Turn outreach on?" : "Pause outreach?"} testId="dialog-outreach-pause" confirmLabel={paused ? "Turn outreach on" : "Pause outreach"} destructive={!paused} busy={save.isPending} problem={problem} onClose={() => setAsking(null)}
      description={paused ? `Sequences that are on start sending to real people again, up to ${data.outboundDailyEmailCap.toLocaleString("en-US")} emails a day. Do-not-contact choices still apply.` : "Emails and texts the CRM sends by itself stop. Contacts keep their place and carry on when outreach is turned on."}
      onConfirm={() => save.mutate({ body: { outboundGlobalPaused: !paused, outboundGlobalPausedReason: note.trim() || null }, done: paused ? "Outreach is on" : "Outreach is paused" })}>
      <Field id="pause-note" label="Reason (optional)" maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
    </ConfirmDialog>
    <ConfirmDialog open={asking === "cap"} title={`Raise the limit to ${limit.toLocaleString("en-US")} a day?`} testId="dialog-daily-cap" confirmLabel="Raise limit" busy={save.isPending} problem={problem} onClose={() => setAsking(null)}
      description={`It is ${data.outboundDailyEmailCap.toLocaleString("en-US")} now. Sending much more than usual can send your emails to spam.`} onConfirm={() => save.mutate({ body: { outboundDailyEmailCap: limit }, done: "Daily limit saved" })} />
  </>;
}

// ── Sender addresses ────────────────────────────────────────────────────────────────
export interface GhlHealth { configured: boolean; authTest: boolean; hasWebhookSecret: boolean; circuitOpen: boolean; consecutiveFailures: number; threshold: number }
export interface SenderIdentity { isActive?: boolean | null; counterDate?: string | null; id: number; label: string; emailAddress: string; dailyLimit: number; sentToday: number; healthScore: number | null; warmupStatus?: string | null; warmupStartedAt?: string | null }
interface SenderForm { label: string; emailAddress: string; dailyLimit: string; warmupStatus: string }
interface SenderCheck { ok: boolean; errors: string[]; warnings: string[]; ghlProbe?: { ok: boolean; detail: string } }
export const IDENTITIES_KEY = ["/api/sdr/sending-identities"];
export const validIdentities = (data: unknown): data is SenderIdentity[] => Array.isArray(data) && data.every(i => i && typeof i.id === "number" && typeof i.label === "string" && typeof i.emailAddress === "string");
const SENDER_STATES = [["warming", "Warming up"], ["warm", "Ready"], ["paused", "Paused"]] as const;
const WARMUP: Record<string, string> = { warm: "ready", warming: "warming up", paused: "paused" };
const emptySender: SenderForm = { label: "", emailAddress: "", dailyLimit: "30", warmupStatus: "warming" };
const senderProblems = (f: SenderForm) => ({
  label: f.label.trim() ? "" : "Give it a name your team will know.",
  emailAddress: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.emailAddress.trim()) ? "" : "Enter a full email address, such as sales@example.com.",
  dailyLimit: Number.isInteger(Number(f.dailyLimit)) && Number(f.dailyLimit) >= 20 && Number(f.dailyLimit) <= 35 ? "" : "Enter a whole number from 20 to 35.",
});
const senderBody = (f: SenderForm) => ({ label: f.label.trim(), emailAddress: f.emailAddress.trim(), domain: f.emailAddress.trim().split("@")[1], dailyLimit: Number(f.dailyLimit), warmupStatus: f.warmupStatus });

function SenderFields({ form, onChange, problems, prefix }: { form: SenderForm; onChange: (next: SenderForm) => void; problems: Partial<Record<keyof SenderForm, string>>; prefix: string }) {
  const set = (key: keyof SenderForm) => (value: string) => onChange({ ...form, [key]: value });
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field id={`${prefix}-label`} label="Name" problem={problems.label} placeholder="Main sales" value={form.label} onChange={e => set("label")(e.target.value)} data-testid={`input-${prefix}-label`} />
    <Field id={`${prefix}-email`} label="Email address" type="email" autoComplete="off" problem={problems.emailAddress} placeholder="sales@example.com" value={form.emailAddress} onChange={e => set("emailAddress")(e.target.value)} data-testid={`input-${prefix}-email`} />
    <Field id={`${prefix}-limit`} label="Most emails a day" type="number" inputMode="numeric" min={20} max={35} problem={problems.dailyLimit} hint="20 to 35." value={form.dailyLimit} onChange={e => set("dailyLimit")(e.target.value)} data-testid={`input-${prefix}-limit`} />
    <Field id={`${prefix}-status`} label="Is it ready to send?"><Select value={form.warmupStatus} onValueChange={set("warmupStatus")}><SelectTrigger id={`${prefix}-status`} className="min-h-11 text-base" data-testid={`select-${prefix}-status`}><SelectValue /></SelectTrigger><SelectContent>{SENDER_STATES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></Field>
  </div>;
}

export function SenderSetup({ identities, ghl }: { identities: SenderIdentity[]; ghl?: GhlHealth }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState(emptySender);
  const [tried, setTried] = useState(false);
  const [check, setCheck] = useState<SenderCheck | null>(null);
  const [editing, setEditing] = useState<SenderIdentity | null>(null);
  const [asking, setAsking] = useState(false);
  const connected = !!ghl?.configured && !!ghl.authTest;
  const problems = senderProblems(form);
  const refresh = () => { for (const key of [IDENTITIES_KEY, ["/api/sdr/health"], ["/api/operator/activation-status"]]) void qc.invalidateQueries({ queryKey: key }); };
  const checkSender = async (): Promise<SenderCheck> => { const result = await post("/api/operator/validate-identity", { label: form.label.trim(), emailAddress: form.emailAddress.trim() }); setCheck(result); return result; };
  const validate = useMutation({ mutationFn: checkSender });
  const create = useMutation({
    mutationFn: async () => {
      // The server checks the address again just before it is saved, so an old check never lets one through.
      if (!(await checkSender()).ok) throw new Error("The address did not pass the check, so it was not saved.");
      return post("/api/sdr/sending-identities", senderBody(form));
    },
    onSuccess: () => { refresh(); toast({ title: "Sender added", description: "Nothing was sent." }); setForm(emptySender); setCheck(null); setTried(false); },
  });
  const setUp = useMutation({
    mutationFn: () => post("/api/sdr/bootstrap-ghl"),
    onSuccess: () => { setAsking(false); void qc.invalidateQueries({ queryKey: ["/api/ghl/health"] }); toast({ title: "GoHighLevel is ready", description: "The CRM's fields and tags are there." }); },
  });
  const first = identities.find(isUsableSenderIdentity) ?? identities[0];
  const now = new Date(), limit = first?.dailyLimit ?? (Number(form.dailyLimit) || 30);
  const onDay = (days: number) => effectiveSenderDailyLimit({ isActive: true, dailyLimit: limit, warmupStatus: "warming", warmupStartedAt: new Date(now.getTime() - days * 86400000) }, now);
  const edit = (changes: SenderForm) => { setForm(changes); setCheck(null); };
  const submit = (run: () => void) => { setTried(true); if (!Object.values(problems).some(Boolean)) run(); };
  return <div className="space-y-6">
    <Heading title="Set up a sender">Set up the first address outreach is sent from. Adding one does not start sending.</Heading>
    <ol className="divide-y rounded-lg border bg-card">
      <Step number={1} title="Connect GoHighLevel" state={connected ? "Connected" : ghl?.configured ? "It did not accept the saved access" : ghl ? "Not connected" : "Could not be checked"} testId="wizard-step-ghl">
        <p>{connected ? "The CRM can add the fields and tags it needs to your GoHighLevel account." : "Your developer adds the GoHighLevel access. You can then check it here."}</p>
        <Button variant="outline" className={BUTTON} disabled={!ghl?.configured} onClick={() => { setUp.reset(); setAsking(true); }} data-testid="button-wizard-test-ghl">Check and set up GoHighLevel</Button>
      </Step>
      <Step number={2} title="Add the address" state={identities.length === 0 ? "None yet" : identities.some(isUsableSenderIdentity) ? "Ready to send" : "Saved, not ready to send"} testId="wizard-step-identity">
        {identities.length ? <>
          <ul className="divide-y" data-testid="text-identity-summary">{identities.map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2" data-testid={`identity-row-${i.id}`}>
            <div className="min-w-0"><p className="font-medium">{i.label}</p><p className="break-all">{i.emailAddress}</p><p className="text-muted-foreground">{i.isActive === true ? `Turned on, ${WARMUP[i.warmupStatus ?? ""] ?? "readiness not recorded"}` : "Turned off"}. {plural(remainingDailyCapacity(i), "more email")} allowed today. Health {i.healthScore == null ? "not recorded" : `${Math.round(i.healthScore)} out of 100`}.</p></div>
            <Button variant="outline" className={BUTTON} aria-label={`Edit ${i.label}`} onClick={() => setEditing(i)} data-testid={`button-edit-identity-${i.id}`}>Edit</Button></li>)}</ul>
          <p className="text-muted-foreground">Add or remove more in <Link href="/dashboard/admin-hub?tab=integrations" className={LINK}>Integrations</Link>.</p>
        </> : <form className="space-y-4" noValidate onSubmit={e => { e.preventDefault(); submit(() => check?.ok ? create.mutate() : validate.mutate()); }}>
          <SenderFields prefix="wizard" form={form} onChange={edit} problems={tried ? problems : {}} />
          {check && <div role="status" data-testid="text-wizard-validation"><p className={check.ok ? "font-medium" : "font-medium text-destructive"}>{check.ok ? "The address can be added." : "The address cannot be added yet."}</p>
            {!check.ok && <p>{connected ? "GoHighLevel did not accept it, or it is already in the list. Check the address and try again." : "GoHighLevel has to be connected first."}</p>}
            {(check.errors.length > 0 || check.warnings.length > 0) && <TechnicalSection className="mt-2">{[...check.errors, ...check.warnings].map(line => <p key={line} className="break-words text-sm">{line}</p>)}</TechnicalSection>}</div>}
          {(validate.isError || create.isError) && <p role="alert" className="text-destructive">{requestProblem((create.error ?? validate.error) as Error, "The address could not be checked. Try again.")}</p>}
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant={check?.ok ? "outline" : "default"} className={BUTTON} disabled={validate.isPending} onClick={() => submit(() => validate.mutate())} data-testid="button-wizard-validate">{validate.isPending ? "Checking…" : "Check address"}</Button>
            {check?.ok && <Button type="button" className={BUTTON} disabled={!connected || create.isPending} onClick={() => submit(() => create.mutate())} data-testid="button-wizard-create">{create.isPending ? "Adding…" : "Add sender"}</Button>}
          </div>
        </form>}
      </Step>
      <Step number={3} title="Warm it up" state={first && isUsableSenderIdentity(first) && first.warmupStatus === "warm" ? "Done" : first?.warmupStartedAt ? `Started ${formatBusinessDateTime(first.warmupStartedAt)}` : "Not started"} testId="wizard-step-warmup">
        <p>A new address sends a few emails a day at first, so they reach the inbox. The CRM raises the number by itself.</p>
        <table className="w-full max-w-md text-left" data-testid="table-warmup-schedule"><thead><tr className="border-b"><th scope="col" className="py-2 font-medium">When</th><th scope="col" className="py-2 font-medium">Emails a day, at most</th></tr></thead>
          <tbody>{([["Day 1", onDay(0)], ["Day 4", onDay(3)], ["Day 8", onDay(7)], ["Once it is ready", effectiveSenderDailyLimit({ isActive: true, dailyLimit: limit, warmupStatus: "warm" }, now)]] as const).map(([day, count]) => <tr key={day} className="border-b last:border-0"><td className="py-2">{day}</td><td className="py-2 tabular-nums">{count}</td></tr>)}</tbody></table>
      </Step>
    </ol>
    <ConfirmDialog open={asking} title="Check and set up GoHighLevel?" testId="dialog-ghl-setup" confirmLabel="Check and set up" busy={setUp.isPending} problem={setUp.isError ? requestProblem(setUp.error as Error, "GoHighLevel did not answer. Check the connection and try again.") : ""} onClose={() => setAsking(false)} onConfirm={() => setUp.mutate()}
      description="The CRM checks the connection and adds its own fields and tags to your GoHighLevel account if they are missing. No message is sent." />
    {editing && <EditSender key={editing.id} sender={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
  </div>;
}

function Step({ number, title, state, testId, children }: { number: number; title: string; state: string; testId: string; children: ReactNode }) {
  return <li className="space-y-3 px-4 py-4 text-sm" data-testid={testId}><h3 className="text-base font-semibold">{number}. {title} <span className="font-normal text-muted-foreground">{state}</span></h3>{children}</li>;
}

function EditSender({ sender, onClose, onSaved }: { sender: SenderIdentity; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState<SenderForm>({ label: sender.label, emailAddress: sender.emailAddress, dailyLimit: String(sender.dailyLimit ?? ""), warmupStatus: sender.warmupStatus ?? "warming" });
  const [tried, setTried] = useState(false);
  const problems = senderProblems(form);
  const save = useMutation({ mutationFn: () => apiRequest("PUT", `/api/sdr/sending-identities/${sender.id}`, senderBody(form)), onSuccess: () => { onSaved(); toast({ title: "Sender saved" }); onClose(); } });
  const dirty = form.label !== sender.label || form.emailAddress !== sender.emailAddress || form.dailyLimit !== String(sender.dailyLimit ?? "") || form.warmupStatus !== (sender.warmupStatus ?? "warming");
  return <Drawer title={`Edit ${sender.label}`} description="Changes apply to the next email." dirty={dirty} saving={save.isPending} error={save.isError ? requestProblem(save.error as Error, "The sender was not saved. Try again.") : undefined} onClose={onClose} onSave={() => { setTried(true); if (!Object.values(problems).some(Boolean)) save.mutate(); }} saveLabel="Save sender">
    <SenderFields prefix="identity" form={form} onChange={setForm} problems={tried ? problems : {}} />
  </Drawer>;
}

// ── Checks ──────────────────────────────────────────────────────────────────────────
interface Check { id: string; label: string; ok: boolean; detail: string }
interface ServerItem { key: string; label: string; status: "green" | "yellow" | "red"; value: string; description: string; remediation: string | null }
const FOR_DEVELOPER = " For your developer: ";
/** Only things a person can act on now are marked. A connection nobody has set up yet is not a fault. */
export function checkItem(check: Check): StatusItem {
  const [plain] = check.detail.split(FOR_DEVELOPER);
  const act = check.id === "no_stuck_leads" || (check.id === "ghl_configured" && !plain.startsWith("Not connected")) || (check.id === "inbox_capacity" && !plain.startsWith("No sender"));
  return { id: check.id, testId: `readiness-check-${check.id}`, label: check.label, tone: check.ok ? "ok" : act ? "attention" : "off", status: check.ok ? "yes" : "no", text: plain };
}
const LATER = new Set(["outreach_flag", "sla_worker", "sequence_runner", "active_enrollments", "recent_sends"]);
export function ChecksPanel({ canEdit }: { canEdit: boolean }) {
  const setup = useCrmQuery<{ ready: boolean; passCount: number; totalChecks: number; checks: Check[] }>({ queryKey: ["/api/operator/readiness-checks"] });
  const later = useCrmQuery<{ checks: Check[] }>({ queryKey: ["/api/operator/activation-status"], refetchInterval: 30_000 });
  const server = useCrmQuery<{ generatedAt: string; items: ServerItem[]; warnings: string[] }>({ queryKey: ["/api/activation/readiness"], refetchInterval: 60_000 });
  return <div className="space-y-6">
    <Heading title="Before outreach starts" action={<Button variant="outline" className={BUTTON} disabled={setup.isFetching} onClick={() => { void setup.refetch(); void later.refetch(); void server.refetch(); }} data-testid="button-recheck-readiness">{setup.isFetching ? "Checking…" : "Check again"}</Button>}>What has to be in place. Passing a check does not turn outreach on.</Heading>
    <Loaded query={setup} what="the checks" testId="readiness-unavailable">{data => <StatusSummary label="Before outreach starts" testId="badge-readiness-status" headline={`${data.passCount} of ${data.totalChecks} checks passing`} items={data.checks.map(checkItem)} />}</Loaded>
    <Loaded query={later} what="the running checks">{data => <StatusSummary label="Once outreach runs" headline="Once outreach runs" note="These stay at no until the first messages go out." items={data.checks.filter(c => LATER.has(c.id)).map(c => ({ ...checkItem(c), testId: `runbook-check-${c.id}` }))} />}</Loaded>
    {canEdit && <RepPilotPanel />}
    <TechnicalSection title="Server checks" hint="for your developer" testId="launch-readiness-checklist">
      <Loaded query={server} what="the server checks">{data => <><p className="text-sm text-muted-foreground">Checked {formatBusinessDateTime(data.generatedAt)}.</p>
        <Rows>{data.items.map(i => <li key={i.key} className="px-4 py-2" data-testid={`launch-readiness-${i.key}`}><p className="break-words"><span className="font-medium">{i.label}</span>: {i.value}</p><p className="break-words text-muted-foreground">{i.description}{i.remediation && i.status !== "green" && ` ${i.remediation}`}</p></li>)}</Rows>
        {data.warnings.map(w => <p key={w} className="text-sm">{w}</p>)}</>}</Loaded>
      <Loaded query={setup} what="the setup notes">{data => { const notes = data.checks.filter(c => c.detail.includes(FOR_DEVELOPER)); return notes.length ? <Rows>{notes.map(c => <li key={c.id} className="break-words px-4 py-2"><span className="font-medium">{c.label}</span>: {c.detail.split(FOR_DEVELOPER)[1]}</li>)}</Rows> : null; }}</Loaded>
    </TechnicalSection>
  </div>;
}

// ── New rep accounts and the pilot ──────────────────────────────────────────────────
interface RepOps {
  featureFlags: { CALL_ASSIST_ENABLED: boolean; FIELD_SALES_ENABLED: boolean }; knowledgeReadiness: { approvedIndexedRevisions: number; ready: boolean }; repBinding: { activeAgents: number; bindingConflicts: number; healthy: boolean };
  certification: { aggregateVerdict: string; completedAt: string | null; migrationHead: string; shaMatches: boolean | null; configFingerprintMatch: boolean; populationFingerprint: string | null; gateResults: Array<{ gate: string; status: string; detail: string }> } | null;
  blockers: string[]; rollbackChecklist: Array<{ step: string; description: string }>;
}
interface AgentOption { id: number; firstName: string; lastName: string; userId: string | null; status: string }
const REP_KEY = ["/api/activation/sales-rep-ops-readiness"];
const BLOCKED: Record<string, string> = {
  CONTACT_NOT_FOUND: "was not found", TEST_DEMO_RECORD: "is a test record", DNC_FLAG: "asked not to be contacted", NON_CANONICAL_RECORD_CLASS: "is not a confirmed business yet", OPEN_IDENTITY_DECISION: "may be a duplicate that needs an answer",
  SYSTEM_REMEDIATION_IN_PROGRESS: "is being cleaned up now", LOCATION_NOT_FOUND: "was not found", DO_NOT_VISIT: "asked not to be visited", MISSING_LOCATION_DATA: "has no address",
};
function RepPilotPanel() {
  const query = useCrmQuery<RepOps>({ queryKey: REP_KEY, refetchInterval: 60_000 });
  const [open, setOpen] = useState<"add" | "invite" | "assign" | "check" | null>(null);
  return <section className="space-y-4" data-testid="rep-pilot"><Heading title="Call help and field visits">These two tools for reps stay off until a small trial passes its checks.</Heading>
    <Loaded query={query} what="the trial">{data => { const cert = data.certification, passed = cert?.aggregateVerdict === "PASS" && data.blockers.length === 0; return <>
      <StatusSummary label="Rep trial" headline={passed ? "The trial passed" : "The trial has not passed yet"} items={[
        { id: "tools", label: "Call help and field visits", tone: data.featureFlags.CALL_ASSIST_ENABLED || data.featureFlags.FIELD_SALES_ENABLED ? "attention" : "off", status: data.featureFlags.CALL_ASSIST_ENABLED || data.featureFlags.FIELD_SALES_ENABLED ? "on before the trial passed" : "off, as they should be for now" },
        { id: "knowledge", label: "Help articles for calls", tone: data.knowledgeReadiness.ready ? "ok" : "off", status: data.knowledgeReadiness.ready ? `${data.knowledgeReadiness.approvedIndexedRevisions} approved` : "none approved yet", href: data.knowledgeReadiness.ready ? undefined : "/dashboard/knowledge-admin", linkLabel: "Open knowledge" },
        { id: "reps", label: "Rep accounts", tone: data.repBinding.healthy ? "ok" : "attention", status: data.repBinding.healthy ? `${data.repBinding.activeAgents} ready` : `${plural(data.repBinding.bindingConflicts, "person", "people")} with two agent records` },
        { id: "check", label: "Trial check", tone: passed ? "ok" : "off", status: cert ? `last run ${cert.completedAt ? formatBusinessDateTime(cert.completedAt) : NOT_RECORDED.toLowerCase()}, ${cert.aggregateVerdict === "PASS" ? data.blockers.length ? "but the CRM has changed since" : "passed" : "not passed"}` : "not run yet" },
      ]} />
      <div className="flex flex-wrap gap-3"><Button variant="outline" className={BUTTON} onClick={() => setOpen("add")} data-testid="button-provision-rep">Add rep account</Button><Button variant="outline" className={BUTTON} onClick={() => setOpen("invite")} data-testid="button-resend-invite">Send invitation again</Button><Button variant="outline" className={BUTTON} onClick={() => setOpen("assign")} data-testid="button-assign-cohort">Give contacts to a rep</Button><Button variant="outline" className={BUTTON} onClick={() => setOpen("check")} data-testid="button-run-rep-check">Run trial check</Button></div>
      <TechnicalSection hint="for your developer">
        {data.blockers.length > 0 && <Rows>{data.blockers.map(b => <li key={b} className="break-words px-4 py-2">{b}</li>)}</Rows>}
        {cert && <><p className="break-words text-sm">Migration head: {cert.migrationHead}. Release matches: {cert.shaMatches === null ? "unknown" : cert.shaMatches ? "yes" : "no"}. Settings match: {cert.configFingerprintMatch ? "yes" : "no"}.{cert.populationFingerprint && ` Group fingerprint: ${cert.populationFingerprint.slice(0, 16)}.`}</p>
          <Rows>{cert.gateResults.map(g => <li key={g.gate} className="break-words px-4 py-2"><span className="font-medium">{g.gate}</span>: {g.status}. {g.detail}</li>)}</Rows></>}
        <p className="text-sm font-medium">To undo the trial</p><ol className="list-decimal space-y-1 pl-5 text-sm">{data.rollbackChecklist.map(s => <li key={s.step} className="break-words">{s.step}: {s.description}</li>)}</ol>
      </TechnicalSection>
      {open === "add" && <AddRep onClose={() => setOpen(null)} />}
      {open === "invite" && <InviteAgain onClose={() => setOpen(null)} />}
      {(open === "assign" || open === "check") && <PilotGroup kind={open} onClose={() => setOpen(null)} />}
    </>; }}</Loaded>
  </section>;
}

function AddRep({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "" });
  const [tried, setTried] = useState(false);
  const problems = { firstName: form.firstName.trim() ? "" : "Enter a first name.", lastName: form.lastName.trim() ? "" : "Enter a last name.", email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? "" : "Enter a full email address." };
  const save = useMutation({ mutationFn: () => post("/api/activation/provision-rep", { email: form.email.trim(), firstName: form.firstName.trim(), lastName: form.lastName.trim() }),
    onSuccess: (data: { inviteDisposition: string }) => { void qc.invalidateQueries({ queryKey: REP_KEY }); void qc.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title: "Rep account added", description: data.inviteDisposition === "sent" ? "The invitation was emailed." : "The invitation was not emailed, because email is not set up or refused it. Use Send invitation again later." }); onClose(); } });
  const field = (key: keyof typeof form, label: string, type = "text") => <Field id={`rep-${key}`} label={label} type={type} autoComplete="off" value={form[key]} problem={tried ? problems[key] : ""} onChange={e => setForm({ ...form, [key]: e.target.value })} data-testid={`input-rep-${key}`} />;
  return <Drawer title="Add rep account" description="Adds a sign-in and emails an invitation. The link works for 72 hours." dirty={Object.values(form).some(Boolean)} saving={save.isPending} saveLabel="Add rep and send invitation" error={save.isError ? requestProblem(save.error as Error, "The account was not added. Try again.") : undefined} onClose={onClose} onSave={() => { setTried(true); if (!Object.values(problems).some(Boolean)) save.mutate(); }}>
    <div className="space-y-4">{field("firstName", "First name")}{field("lastName", "Last name")}{field("email", "Email address", "email")}</div></Drawer>;
}

function useReps() { return useCrmQuery<AgentOption[]>({ queryKey: ["/api/agents"] }); }
function RepSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const query = useReps();
  const reps = (Array.isArray(query.data) ? query.data : []).filter(a => a.userId && a.status === "active");
  return <Field id="pilot-rep" label="Rep" problem={query.isError ? "The reps could not be read. Close this and try again." : ""} hint={!query.isLoading && !query.isError && reps.length === 0 ? "No rep has a sign-in yet. Add a rep account first." : undefined}><Select value={value} onValueChange={onChange}><SelectTrigger id="pilot-rep" className="min-h-11 text-base" data-testid="select-pilot-rep"><SelectValue placeholder={query.isLoading ? "Loading reps…" : "Choose a rep"} /></SelectTrigger><SelectContent>{reps.map(a => <SelectItem key={a.id} value={a.userId!}>{`${a.firstName} ${a.lastName}`.trim()}</SelectItem>)}</SelectContent></Select></Field>;
}

function InviteAgain({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [rep, setRep] = useState("");
  const send = useMutation({ mutationFn: () => post("/api/activation/resend-rep-invite", { userId: rep }), onSuccess: () => { toast({ title: "Invitation sent" }); onClose(); } });
  return <Drawer title="Send invitation again" description="Emails a new link that works for 72 hours. The old link stops working." dirty={!!rep} saving={send.isPending} saveLabel="Send invitation" saveDisabled={!rep} error={send.isError ? requestProblem(send.error as Error, "The invitation was not sent. Email from the CRM may not be set up yet.") : undefined} onClose={onClose} onSave={() => send.mutate()}><RepSelect value={rep} onChange={setRep} /></Drawer>;
}

const numbers = (text: string) => text.split(",").map(s => Number(s.trim())).filter(n => Number.isInteger(n) && n > 0);
function PilotGroup({ kind, onClose }: { kind: "assign" | "check"; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [rep, setRep] = useState("");
  const [people, setPeople] = useState<ContactChoice[]>([]);
  const [places, setPlaces] = useState("");
  const [tried, setTried] = useState(false);
  const [left, setLeft] = useState<Array<{ kind: string; id: number; reason: string }>>([]);
  const assign = kind === "assign";
  const run = useMutation({
    mutationFn: () => assign ? post("/api/activation/assign-cohort", { repUserId: rep, contactIds: people.map(p => p.id), locationIds: numbers(places) }) : post("/api/activation/sales-rep-ops-readiness/run", { pilotRepIds: [rep], pilotContactIds: people.map(p => p.id), pilotLocationIds: numbers(places) }),
    onSuccess: (data: { assignedCount?: number; blocked?: typeof left; aggregateVerdict?: string }) => {
      void qc.invalidateQueries({ queryKey: REP_KEY }); void qc.invalidateQueries({ queryKey: ["/api/contacts"] });
      toast({ title: assign ? `${plural(data.assignedCount ?? 0, "contact")} given to the rep` : data.aggregateVerdict === "PASS" ? "The trial check passed" : "The trial check did not pass", description: assign ? undefined : "The result is on the page." });
      if (data.blocked?.length) setLeft(data.blocked); else onClose();
    },
  });
  const problem = !rep ? "Choose a rep." : people.length === 0 ? "Choose at least one contact." : !assign && numbers(places).length === 0 ? "Enter at least one location number." : "";
  const name = (row: { kind: string; id: number }) => row.kind === "contact" ? people.find(p => p.id === row.id)?.name ?? "A contact" : `Location ${row.id}`;
  return <Drawer title={assign ? "Give contacts to a rep" : "Run trial check"} description={assign ? "The rep becomes the owner of these contacts. Nobody is contacted." : "Checks one rep, their contacts and locations before the tools are turned on. Nothing is changed and nobody is contacted."} dirty={!!rep || people.length > 0 || !!places} saving={run.isPending} saveLabel={assign ? "Give contacts" : "Run check"}
    error={run.isError ? requestProblem(run.error as Error, assign ? "No contact was given. They may be test records, or not confirmed businesses yet." : "The check did not finish. Try again.") : tried && problem ? problem : undefined} onClose={onClose} onSave={() => { setTried(true); setLeft([]); if (!problem) run.mutate(); }}>
    <div className="space-y-4"><RepSelect value={rep} onChange={setRep} />
      <div className="space-y-2"><p className="text-sm font-medium">Contacts</p>{people.length > 0 && <ul className="divide-y rounded-md border text-sm">{people.map(p => <li key={p.id} className="flex items-center justify-between gap-2 pl-3"><span className="min-w-0 break-words">{p.name}</span><Button type="button" variant="ghost" className={BUTTON} aria-label={`Remove ${p.name}`} onClick={() => setPeople(people.filter(x => x.id !== p.id))}>Remove</Button></li>)}</ul>}
        <AuthorizedContactPicker value={null} label="Contact" testId="pilot-contact" onSelect={c => { if (c && !people.some(p => p.id === c.id)) setPeople([...people, c]); }} /></div>
      <Field id="pilot-places" label={assign ? "Location numbers (optional)" : "Location numbers"} hint="Your developer can give you these. Separate them with commas." inputMode="numeric" value={places} onChange={e => setPlaces(e.target.value)} data-testid="input-pilot-places" />
      {left.length > 0 && <div className="space-y-1 text-sm" role="status"><p className="font-medium">Left out</p><ul className="list-disc pl-5">{left.map(b => <li key={`${b.kind}-${b.id}`}>{name(b)} {BLOCKED[b.reason] ?? "did not pass the contact rules"}.</li>)}</ul></div>}
    </div></Drawer>;
}

// ── The older outreach planner ──────────────────────────────────────────────────────
export interface SdrHealth { globalPaused: boolean; globalPauseReason: string | null; sendingIdentityCount: number; activeIdentityCount: number; eligibleLeadCount: number; recentFailures24h: number; orchestratorRunning: boolean; lastSweepTime: string | null; webhookLastReceived: string | null }
interface Planner { running: boolean; enabled: boolean; webhookFailures: number; dailyLimits: Partial<Record<"email" | "sms" | "call", { sent?: number; made?: number; limit: number }>> }
type PlannerAsk = "start" | "stop" | "pause" | "resume";
const ASK: Record<PlannerAsk, { title: string; text: string; button: string; url: string; done: string; failed: string }> = {
  start: { title: "Start the planner?", text: "It checks waiting leads and picks each one's next step. The outreach pause still applies.", button: "Start planner", url: "/api/sdr/orchestrator/start", done: "Planner started", failed: "The planner did not start. Try again." },
  stop: { title: "Stop the planner?", text: "It stops choosing next steps. Leads keep their place.", button: "Stop planner", url: "/api/sdr/orchestrator/stop", done: "Planner stopped", failed: "The planner did not stop. Try again." },
  pause: { title: "Hold the planner's leads?", text: "The planner skips every lead until you let them go again. Sequences and the outreach pause do not change.", button: "Hold leads", url: "/api/sdr/pause-all", done: "Leads are on hold", failed: "The leads were not held. Try again." },
  resume: { title: "Let the planner's leads go again?", text: "The planner can work on leads again when it runs. The outreach pause still applies.", button: "Let leads go", url: "/api/sdr/resume-all", done: "Leads are no longer on hold", failed: "The leads are still on hold. Try again." },
};
export function PlannerPanel({ canEdit }: { canEdit: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const planner = useCrmQuery<Planner>({ queryKey: ["/api/sdr/orchestrator/status"] });
  const health = useCrmQuery<SdrHealth>({ queryKey: ["/api/sdr/health"] });
  const [asking, setAsking] = useState<PlannerAsk | null>(null);
  const act = useMutation({ mutationFn: (kind: PlannerAsk) => apiRequest("POST", ASK[kind].url, kind === "pause" ? { reason: "Held from Go-live controls" } : undefined),
    onSuccess: (_r, kind) => { setAsking(null); toast({ title: ASK[kind].done }); void qc.invalidateQueries({ queryKey: ["/api/sdr/orchestrator/status"] }); void qc.invalidateQueries({ queryKey: ["/api/sdr/health"] }); } });
  const ask = (kind: PlannerAsk) => { act.reset(); setAsking(kind); };
  const button = (kind: PlannerAsk, testId: string, disabled = false) => canEdit ? <Button variant="outline" className={BUTTON} disabled={disabled} onClick={() => ask(kind)} data-testid={testId}>{ASK[kind].button}</Button> : undefined;
  return <div className="space-y-6"><Heading title="Older planner">Chooses the next outreach step for each lead. Sequences do not need it, so most teams leave it off.</Heading>
    <Loaded query={planner} what="the planner">{p => <Loaded query={health} what="the planner's leads">{h => { const today = (part: { sent?: number; made?: number; limit: number } | undefined, key: "sent" | "made" = "sent") => part ? `${part[key] ?? 0} of ${part.limit}` : "—"; return <>
      <StatusSummary label="Planner" headline={p.running ? "The planner is running" : "The planner is off"} items={[
        { id: "planner", label: "Planner", testId: "badge-orchestrator-status", tone: p.running ? "ok" : "off", status: p.running ? "running" : "off", text: p.enabled ? undefined : "Switched off in the server settings, so it cannot be started here.", action: p.running ? button("stop", "button-stop-orchestrator") : p.enabled ? button("start", "button-start-orchestrator") : undefined },
        { id: "leads", label: "Its leads", testId: "text-pause-reason", tone: h.globalPaused ? "attention" : "ok", status: h.globalPaused ? "on hold" : `${plural(h.eligibleLeadCount, "lead")} it can work on`, text: h.globalPaused ? h.globalPauseReason ? `Reason: ${h.globalPauseReason.replace(/^Manual pause from (activation|admin) panel$/, "held by hand")}` : undefined : `Last checked ${h.lastSweepTime ? formatBusinessDateTime(h.lastSweepTime) : "never"}.`, action: h.globalPaused ? button("resume", "button-resume-all") : button("pause", "button-pause-all") },
        ...(p.webhookFailures > 0 ? [{ id: "hooks", label: "Updates from GoHighLevel", testId: "text-webhook-failures", tone: p.webhookFailures > 10 ? "attention" as const : "ok" as const, status: `${plural(p.webhookFailures, "update")} could not be used` }] : []),
      ]} />
      <section className="space-y-2"><h3 className="font-semibold">Used today, out of the daily limit</h3><Figures items={[{ label: "Emails", value: today(p.dailyLimits?.email), testId: "text-emails-today" }, { label: "Texts", value: today(p.dailyLimits?.sms), testId: "text-sms-today" }, { label: "Calls", value: today(p.dailyLimits?.call, "made"), testId: "text-calls-today" }]} /></section>
    </>; }}</Loaded>}</Loaded>
    {asking && <ConfirmDialog open title={ASK[asking].title} description={ASK[asking].text} confirmLabel={ASK[asking].button} testId="dialog-planner" busy={act.isPending} problem={act.isError ? requestProblem(act.error as Error, ASK[asking].failed) : ""} onClose={() => setAsking(null)} onConfirm={() => act.mutate(asking)} />}
  </div>;
}

// ── What happened ───────────────────────────────────────────────────────────────────
interface Attempt { id: number; sentAt: string | null; channel: string; status: string; subject: string | null; body: string | null }
interface LeadEvent { id: number; createdAt: string | null; eventType: string; decisionReason: string | null }
interface StuckLead { id: number; companyName: string | null; stage: string; nextActionType: string | null; nextActionAt: string | null; updatedAt: string | null }
const CHANNELS: Record<string, string> = { email: "Email", sms: "Text", call: "Call", voice: "Call", voice_ai: "Automatic call", ringless_vm: "Voicemail" };
export function ActivityPanel() {
  const attempts = useCrmQuery<Attempt[]>({ queryKey: ["/api/sdr/activation/recent-attempts"] });
  const events = useCrmQuery<LeadEvent[]>({ queryKey: ["/api/sdr/activation/recent-events"] });
  const stuck = useCrmQuery<StuckLead[]>({ queryKey: ["/api/sdr/activation/stuck-leads"] });
  return <div className="space-y-6"><Heading title="Activity">Outreach leads that are waiting, and what the older outreach tool did last.</Heading>
    <section className="space-y-2"><h3 className="font-semibold">Leads waiting too long</h3><Loaded query={stuck} what="waiting leads">{list => list.length === 0 ? <Empty>No lead is waiting too long.</Empty> : <StaffTable aria-label="Leads waiting too long"><TableHeader><TableRow><TableHead>Business</TableHead><TableHead>Stage</TableHead><TableHead>Next step</TableHead><TableHead>Was due</TableHead><TableHead>Last change</TableHead></TableRow></TableHeader><TableBody>{list.map(l => <TableRow key={l.id} data-testid={`stuck-row-${l.id}`}><TableCell className="font-medium">{l.companyName || "Business name not recorded"}</TableCell><TableCell>{plainLabel(l.stage)}</TableCell><TableCell>{plainLabel(l.nextActionType, "None")}</TableCell><TableCell>{formatBusinessDateTime(l.nextActionAt)}</TableCell><TableCell>{formatBusinessDateTime(l.updatedAt)}</TableCell></TableRow>)}</TableBody></StaffTable>}</Loaded></section>
    <section className="space-y-2"><h3 className="font-semibold">Latest messages and calls</h3><Loaded query={attempts} what="messages and calls">{list => list.length === 0 ? <Empty>Nothing has been sent by this tool yet.</Empty> : <Rows>{list.map(a => <li key={a.id} className="px-4 py-2" data-testid={`attempt-row-${a.id}`}><p className="break-words"><span className="font-medium">{CHANNELS[a.channel] ?? plainLabel(a.channel)}</span>: {a.subject || a.body?.slice(0, 80) || "No wording recorded"}</p><p className="text-muted-foreground">{plainLabel(a.status)}, {a.sentAt ? formatBusinessDateTime(a.sentAt) : "time not recorded"}</p></li>)}</Rows>}</Loaded></section>
    <section className="space-y-2"><h3 className="font-semibold">Latest changes to leads</h3><Loaded query={events} what="changes to leads">{list => list.length === 0 ? <Empty>No changes yet.</Empty> : <Rows>{list.map(e => <li key={e.id} className="px-4 py-2" data-testid={`event-row-${e.id}`}><p className="break-words"><span className="font-medium">{plainLabel(e.eventType)}</span>{e.decisionReason && `: ${plainLabel(e.decisionReason)}`}</p><p className="text-muted-foreground">{e.createdAt ? formatBusinessDateTime(e.createdAt) : "Time not recorded"}</p></li>)}</Rows>}</Loaded></section>
  </div>;
}
