import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Heading, LINK, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useRetainedLocalIntent } from "@/hooks/use-retained-local-intent";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const TABS = [
  { value: "connections", label: "Connections" },
  { value: "messages", label: "Test messages" },
  { value: "automations", label: "Test automations" },
  { value: "jobs", label: "Background work" },
  { value: "switches", label: "Switches" },
] as const;
type Flags = Record<string, { enabled: boolean; source: string; envVarName: string }>;
const FLAGS_KEY = ["/api/wizard/feature-flags"];

/** Checks that each part of the CRM works, using a made-up contact. The working pages stay where they are. */
export default function SetupWizard() {
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("tab");
  const tab = TABS.some(t => t.value === asked) ? asked! : "connections";
  const change = (value: string) => navigate(`/dashboard/setup-wizard?tab=${value}`);
  const [contact, setContact] = useState<TestContact | null>(null);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  return <div className="space-y-6" data-testid="setup-wizard">
    <CrmPageHeader title="Setup and tests" description="See what is connected, and try each part with a test contact." titleTestId="text-page-title" />
    <Tabs value={tab} onValueChange={change} className="space-y-6">
      <ViewSelect label="Setup section" value={tab} options={TABS} onChange={change} testId="select-setup-tab" />
      <div className="hidden md:block"><TabsList className="h-auto flex-wrap justify-start gap-1" aria-label="Setup sections">{TABS.map(t => <TabsTrigger key={t.value} value={t.value} data-testid={`tab-setup-${t.value}`}>{t.label}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="connections"><Connections /></TabsContent>
      <TabsContent value="messages"><Messages contact={contact} setContact={setContact} /></TabsContent>
      <TabsContent value="automations"><Automations /></TabsContent>
      <TabsContent value="jobs"><Jobs /></TabsContent>
      <TabsContent value="switches"><Switches isAdmin={isAdmin} /></TabsContent>
    </Tabs>
  </div>;
}

// ── Connections ─────────────────────────────────────────────────────────────────────
type Check = { ok: boolean; detail: string; configured?: boolean; queueMode?: string };
type Connectivity = Record<"ghl" | "redis" | "openai" | "smtp" | "webhookSecret", Check>;

function connectionItems(data: Connectivity): StatusItem[] {
  const { ghl, redis, openai, smtp, webhookSecret } = data;
  const missing = /not configured|missing/i;
  return [
    { id: "ghl", testId: "row-connectivity-ghl", label: "GoHighLevel", tone: ghl.ok ? "ok" : missing.test(ghl.detail) ? "off" : "attention", status: ghl.ok ? "connected" : missing.test(ghl.detail) ? "not connected" : "did not answer", text: ghl.ok ? undefined : "Email, texts and calls go out through GoHighLevel. Your developer adds the access.", href: "/dashboard/ghl-integration", linkLabel: "Open GoHighLevel settings" },
    { id: "webhook", testId: "row-connectivity-webhook", label: "Updates from GoHighLevel", tone: webhookSecret.ok ? "ok" : ghl.ok ? "attention" : "off", status: webhookSecret.ok ? "checked before they are accepted" : "not set up", text: webhookSecret.ok ? undefined : "The CRM cannot check that an update really came from GoHighLevel. Your developer adds the shared secret." },
    { id: "redis", testId: "row-connectivity-redis", label: "Background work", tone: redis.ok ? "ok" : redis.queueMode === "unavailable" && /REDIS_URL/.test(redis.detail) ? "off" : "attention", status: redis.ok ? "ready" : /REDIS_URL/.test(redis.detail) ? "not set up here" : "did not answer", text: redis.ok ? undefined : "Work that runs by itself, such as follow-ups and checks, does not run without it." },
    { id: "openai", testId: "row-connectivity-openai", label: "AI", tone: openai.ok ? "ok" : /key/i.test(openai.detail) ? "attention" : "off", status: openai.ok ? "ready" : /key/i.test(openai.detail) ? "refused the saved access" : "did not answer", text: openai.ok ? undefined : "Statement reading and AI suggestions are not available." },
    { id: "smtp", testId: "row-connectivity-smtp", label: "Direct email", tone: smtp.ok ? "ok" : "off", status: smtp.ok ? "set up" : "not set up", text: smtp.ok ? undefined : "This is optional. Email goes out through GoHighLevel instead." },
  ];
}

function Connections() {
  const query = useCrmQuery<Connectivity>({ queryKey: ["/api/wizard/connectivity"], staleTime: 30_000 });
  return <div className="space-y-6">
    <Loaded query={query} what="the connections">{data => {
      const items = connectionItems(data), ready = items.filter(i => i.tone === "ok").length;
      return <>
        <StatusSummary testId="summary-connectivity" label="Connections" headline={`${ready} of ${items.length} connections ready`} items={items} />
        <TechnicalSection title="Technical details" testId="technical-connectivity"><Rows>{Object.entries(data).map(([key, check]) => <li key={key} className="px-4 py-2"><span className="font-medium">{key}</span>: <span className="break-words">{check.detail}</span></li>)}</Rows></TechnicalSection>
      </>;
    }}</Loaded>
    <Button variant="outline" className={BUTTON} disabled={query.isFetching} onClick={() => void query.refetch()} data-testid="button-recheck-connectivity">{query.isFetching ? "Checking…" : "Check again"}</Button>
  </div>;
}

// ── Test contact and messages ───────────────────────────────────────────────────────
type TestContact = { id: number; email: string };
type Answer = { ok: boolean; text: string };
const Result = ({ answer, testId }: { answer?: Answer; testId: string }) => answer ? <p role="status" className={`text-sm ${answer.ok ? "" : "text-destructive"}`} data-testid={testId}>{answer.text}</p> : null;
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const CHANNELS = [
  { channel: "email", label: "Email", button: "Send test email", flag: null },
  { channel: "sms", label: "Text", button: "Send test text", flag: "SMS_ENABLED" },
  { channel: "voice", label: "AI call", button: "Start test call", flag: "VOICE_AI_ENABLED" },
  { channel: "voicemail", label: "Voicemail without ringing", button: "Send test voicemail", flag: "RINGLESS_VM_ENABLED" },
] as const;

function Messages({ contact, setContact }: { contact: TestContact | null; setContact: (contact: TestContact | null) => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState("");
  const [problem, setProblem] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const flags = useCrmQuery<Flags>({ queryKey: FLAGS_KEY, staleTime: 30_000 });
  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/wizard/test-contact", { email: email.trim(), phone: phone.trim() || undefined })).json() as Promise<{ contactId: number; email: string; alreadyExisted: boolean }>,
    onSuccess: data => { setContact({ id: data.contactId, email: data.email }); setProblem(""); toast({ title: data.alreadyExisted ? "Using the test contact you already had" : "Test contact created" }); },
    onError: error => setProblem(requestProblem(error, "The test contact was not created. Try again.")),
  });
  const archive = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/wizard/test-contact/${contact!.id}`),
    onSuccess: () => { setContact(null); setAnswers({}); setArchiving(false); toast({ title: "Test contact archived" }); },
    onError: error => toast({ title: requestProblem(error, "The test contact was not archived. Try again."), variant: "destructive" }),
  });
  const send = useMutation({
    mutationFn: async (channel: string) => (await apiRequest("POST", `/api/wizard/test-send/${channel}`, { contactId: contact!.id })).json() as Promise<{ ok: boolean; detail?: string; reason?: string }>,
    onSuccess: (data, channel) => setAnswers(old => ({ ...old, [channel]: { ok: data.ok, text: data.detail ?? data.reason ?? (data.ok ? "Sent." : "It was not sent.") } })),
    onError: (error, channel) => setAnswers(old => ({ ...old, [channel]: { ok: false, text: requestProblem(error, "It was not sent. Try again.") } })),
  });
  const submit = () => { if (!validEmail(email)) return setProblem("Enter a full email address, such as name@example.com."); create.mutate(); };
  return <div className="space-y-8">
    <section aria-label="Test contact" className="space-y-3"><Heading title="1. Test contact">Use your own email and phone. The tests below go to this contact only.</Heading>
      {contact ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm" data-testid="card-test-contact">
        <p><span className="font-medium">Testing with</span> <Link className={LINK} href={`/dashboard/contacts/${contact.id}`}>{contact.email}</Link></p>
        <Button variant="outline" className={BUTTON} onClick={() => setArchiving(true)} data-testid="button-delete-test-contact">Archive test contact</Button>
      </div> : <form className="space-y-4" noValidate onSubmit={event => { event.preventDefault(); submit(); }}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field id="wizard-email" label="Email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} problem={problem} data-testid="input-wizard-email" />
          <Field id="wizard-phone" label="Phone (optional)" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} hint="Needed for a text test. Calls and voicemails cannot be tested with this contact." data-testid="input-wizard-phone" />
        </div>
        <Button type="submit" className={BUTTON} disabled={create.isPending} data-testid="button-create-test-contact">{create.isPending ? "Creating…" : "Create test contact"}</Button>
      </form>}
    </section>
    <section aria-label="Test messages" className="space-y-3"><Heading title="2. Test messages">{contact ? `Each button sends one message to ${contact.email}.` : "Create the test contact first."}</Heading>
      <Rows>{CHANNELS.map(({ channel, label, button, flag }) => {
        const state = flag ? flags.data?.[flag] : undefined, on = !flag || state?.enabled === true;
        return <li key={channel} className="space-y-2 px-4 py-3" data-testid={`card-channel-${channel}`}><div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-40"><span className="font-medium">{label}</span>{flag && <>: {state ? on ? "on" : "off" : "could not be read"}</>}{flag && state && !on && <span className="block text-muted-foreground">Turned off, so there is nothing to test. An admin can turn it on under Switches.</span>}</p>
          <Button variant="outline" className={BUTTON} disabled={!contact || !on || send.isPending} onClick={() => send.mutate(channel)} data-testid={`button-send-${channel}`}>{send.isPending && send.variables === channel ? "Sending…" : button}</Button>
        </div><Result answer={answers[channel]} testId={`result-channel-${channel}`} /></li>;
      })}</Rows>
    </section>
    <ConfirmDialog open={archiving} title="Archive the test contact?" description="It leaves the contact lists. Its history is kept, and you can create a new one any time." confirmLabel="Archive test contact" busy={archive.isPending} onClose={() => setArchiving(false)} onConfirm={() => archive.mutate()} testId="dialog-archive-test-contact" />
  </div>;
}

// ── Automations ─────────────────────────────────────────────────────────────────────
type SequenceCheck = { ok: boolean; error?: string; active?: boolean; sequenceName?: string; steps?: Array<{ stepNumber: number; type: string; delayHours: number; subject: string | null }> };
type Statement = { processorDetected?: string | null; effectiveRate?: string | null; monthlyVolume?: string | null; estimatedSavings?: string | null };
type Booking = { configured: boolean; calendars: Array<{ key: string; name: string; calendarId: string; bookingUrl: string }>; unconfigured: string[] };
const STEP: Record<string, string> = { email: "Email", sms: "Text", call: "Call", voicemail: "Voicemail", task: "Task", linkedin: "LinkedIn", wait: "Wait" };
const CALENDARS: Record<string, string> = { GHL_CALENDAR_ID: "Default", GHL_CALENDAR_MEDICAL: "Medical", GHL_CALENDAR_DENTAL: "Dental", GHL_CALENDAR_MEDSPA: "Med spa", GHL_CALENDAR_AUTO: "Auto", GHL_CALENDAR_RESTAURANT: "Restaurant" };
const wait = (hours: number) => !hours ? "straight away" : hours % 24 === 0 ? `after ${plural(hours / 24, "day")}` : `after ${plural(hours, "hour")}`;

function Automations() {
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const [appEmail, setAppEmail] = useState("");
  const [appProblem, setAppProblem] = useState("");
  const [checkBooking, setCheckBooking] = useState(false);
  const fail = (error: unknown, text: string) => toast({ title: requestProblem(error, text), variant: "destructive" });
  const sequence = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/wizard/test-sequence", {})).json() as Promise<SequenceCheck>, onError: error => fail(error, "The sequence could not be checked. Try again.") });
  const application = useMutation({ mutationFn: async () => (await apiRequest("POST", "/api/wizard/test-application", { email: appEmail.trim() })).json() as Promise<{ ok: boolean; dealId: number; dealUrl: string }>, onSuccess: () => toast({ title: "Test application created" }), onSettled: () => setAsking(false), onError: error => fail(error, "The test application was not created. Try again.") });
  const statement = useMutation({ mutationFn: async (file: File) => { const form = new FormData(); form.append("file", file); const token = getCsrfToken(), res = await fetch("/api/wizard/test-statement", { method: "POST", credentials: "include", headers: token ? { "X-CSRF-Token": token } : {}, body: form }); if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`); return res.json() as Promise<Statement>; } });
  const [fileProblem, setFileProblem] = useState("");
  const pickFile = (file?: File) => {
    if (!file) return;
    if (file.type !== "application/pdf") return setFileProblem("Choose a PDF file.");
    if (file.size > 5 * 1024 * 1024) return setFileProblem("This file is over 5 MB. Choose a smaller one.");
    setFileProblem(""); statement.mutate(file);
  };
  const booking = useCrmQuery<Booking>({ queryKey: ["/api/wizard/booking-links"], enabled: checkBooking });
  const checked = sequence.data?.ok ? sequence.data : null;
  return <div className="space-y-8">
    <section aria-label="Follow-up sequence" className="space-y-3"><Heading title="Follow-up sequence">Shows the messages a new lead would get. Nobody is added and nothing is sent.</Heading>
      {checked && <div className="space-y-2 rounded-lg border bg-card px-4 py-3 text-sm" data-testid="result-sequence">
        <p className="font-medium">{checked.sequenceName}: {checked.active ? "on" : "paused"}</p>
        <ol className="space-y-1 text-muted-foreground">{checked.steps?.map(step => <li key={step.stepNumber}>{STEP[step.type] ?? "Step"} {wait(step.delayHours)}{step.subject ? `: ${step.subject}` : ""}</li>)}</ol>
      </div>}
      {sequence.data?.error && <p role="status" className="text-sm" data-testid="result-sequence">{sequence.data.error}</p>}
      <Button variant="outline" className={BUTTON} disabled={sequence.isPending} onClick={() => sequence.mutate()} data-testid="button-test-sequence">{sequence.isPending ? "Checking…" : "Check the sequence"}</Button>
    </section>
    <section aria-label="Statement reading" className="space-y-3"><Heading title="Statement reading">Reads a processing statement with AI. Nothing is saved.</Heading>
      <div className="space-y-1.5"><Label htmlFor="wizard-statement">Statement, PDF up to 5 MB</Label>
        <input id="wizard-statement" type="file" accept="application/pdf,.pdf" disabled={statement.isPending} onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ""; }} className="block min-h-11 w-full max-w-md rounded-md border bg-card px-3 py-2 text-base file:mr-3 file:border-0 file:bg-transparent file:font-medium" data-testid="input-statement-file" /></div>
      {fileProblem && <p role="alert" className="text-sm text-destructive">{fileProblem}</p>}
      {statement.isPending && <p role="status" className="text-sm">Reading the statement…</p>}
      {statement.isError && !fileProblem && <p role="alert" className="text-sm text-destructive">{requestProblem(statement.error, "The statement could not be read. AI may not be connected: see Connections.")}</p>}
      {statement.data && !statement.isPending && (Object.values({ a: statement.data.processorDetected, b: statement.data.effectiveRate, c: statement.data.monthlyVolume }).some(Boolean)
        ? <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]" data-testid="table-statement-result">{([["Processor", statement.data.processorDetected], ["Effective rate", statement.data.effectiveRate], ["Monthly volume", statement.data.monthlyVolume], ["Estimated savings", statement.data.estimatedSavings]] as const).map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{value || "Not found"}</dd></div>)}</dl>
        : <p role="status" className="text-sm" data-testid="table-statement-result">Nothing could be read from this file. Try a clearer statement, or check that AI is connected.</p>)}
    </section>
    <section aria-label="Booking links" className="space-y-3"><Heading title="Booking links">The calendars people use to book a call.</Heading>
      {!checkBooking ? <Button variant="outline" className={BUTTON} onClick={() => setCheckBooking(true)} data-testid="button-load-booking-links">Check booking links</Button>
        : <Loaded query={booking} what="the booking links">{data => <div className="space-y-2" data-testid="list-booking-links">
          {!data.configured && <p className="text-sm">No booking calendar is set up yet. Your developer adds them from GoHighLevel.</p>}
          <Rows>{data.calendars.map(cal => <li key={cal.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"><span className="font-medium">{cal.name}</span><a className={LINK} href={cal.bookingUrl} target="_blank" rel="noopener noreferrer" data-testid={`link-booking-${cal.key}`}>Open {cal.name} calendar</a></li>)}
            {data.unconfigured.map(key => <li key={key} className="flex min-h-11 items-center justify-between gap-2 px-4 py-2"><span>{CALENDARS[key] ?? "Other"}</span><span className="text-muted-foreground">Not set up</span></li>)}</Rows>
        </div>}</Loaded>}
    </section>
    <section aria-label="Merchant application" className="space-y-3"><Heading title="Merchant application">Creates a test contact and a deal, as if someone filled in the website form. Delete both afterwards.</Heading>
      <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); if (!validEmail(appEmail)) return setAppProblem("Enter a full email address, such as name@example.com."); setAppProblem(""); setAsking(true); }}>
        <div className="min-w-0 flex-1 basis-60 md:max-w-sm"><Field id="wizard-app-email" label="Email for the test application" type="email" value={appEmail} onChange={e => setAppEmail(e.target.value)} problem={appProblem} data-testid="input-app-email" /></div>
        <Button type="submit" variant="outline" className={BUTTON} disabled={application.isPending} data-testid="button-test-application">Create test application</Button>
      </form>
      {application.data?.ok && <p className="text-sm" data-testid="result-application">Test application created. <Link className={LINK} href={application.data.dealUrl} data-testid="link-view-deal">Open the contact</Link></p>}
    </section>
    <ConfirmDialog open={asking} title="Create a test application?" description={`This adds a contact with ${appEmail.trim()} and a new deal in the sales pipeline. They count in reports until you delete them.`} confirmLabel="Create test application" busy={application.isPending} onClose={() => setAsking(false)} onConfirm={() => application.mutate()} testId="dialog-test-application" />
  </div>;
}

// ── Background work ─────────────────────────────────────────────────────────────────
type Queue = { name: string; probeStatus: string; freshnessStatus: string; lastCompletedAt: string | null; isStale: boolean; waiting: number | null; failed: number | null; paused: boolean | null };
const QUEUES: Array<[string, string]> = [["ghl-sync", "GoHighLevel updates"], ["sequences", "Follow-up sequences"], ["sla-checks", "Overdue work checks"], ["enrichment", "Missing details"], ["digests", "Summary emails"], ["discovery", "Finding new leads"], ["mid-ingestion", "Merchant account imports"]];
const queueLabel = (name: string) => QUEUES.find(([key]) => name.includes(key))?.[1] ?? "Other work";

function queueItem(queue: Queue): StatusItem {
  const base = { id: queue.name, testId: `row-queue-${queue.name}`, label: queueLabel(queue.name) };
  if (queue.probeStatus !== "ok") return { ...base, tone: "unknown", status: "could not be read" };
  const text = `${queue.lastCompletedAt ? `Last finished ${formatBusinessDateTime(queue.lastCompletedAt)}.` : "No finished job seen yet."} ${queue.waiting ?? "—"} waiting, ${queue.failed ?? "—"} failed.`;
  if (queue.isStale) return { ...base, tone: "attention", status: "late", text };
  if (queue.paused) return { ...base, tone: "off", status: "paused", text };
  if (queue.failed) return { ...base, tone: "attention", status: plural(queue.failed, "failed job"), text, href: "/dashboard/queue-holds", linkLabel: "Open held jobs" };
  return { ...base, tone: queue.lastCompletedAt ? "ok" : "off", status: queue.lastCompletedAt ? "running" : "nothing done yet", text };
}

function Jobs() {
  // The server answers 503 when background work is not running in this copy of the CRM. That is an answer, not a fault.
  const query = useCrmQuery<{ queues: Queue[]; queueMode: string }>({ queryKey: ["/api/wizard/queue-health"] });
  const notRunning = query.isError && /^503:/.test(query.error instanceof Error ? query.error.message : "");
  return <div className="space-y-6">
    {query.isLoading ? <CrmDataState state="loading" message="Checking background work…" />
      : notRunning ? <StatusSummary testId="summary-queue-health" label="Background work" headline="Background work is not running here" items={[{ id: "off", label: "Work that runs by itself", tone: "off", status: "off", text: "Follow-ups, checks and updates wait until it is turned on. Your developer turns it on when the CRM goes live." }]} />
      : <Loaded query={query} what="background work">{data => data.queues.length ? <StatusSummary testId="summary-queue-health" label="Background work" items={data.queues.map(queueItem)} /> : <Empty>There is no background work to show.</Empty>}</Loaded>}
    <Button variant="outline" className={BUTTON} disabled={query.isFetching} onClick={() => void query.refetch()} data-testid="button-check-queue-health">{query.isFetching ? "Checking…" : "Check again"}</Button>
  </div>;
}

// ── Switches ────────────────────────────────────────────────────────────────────────
const FLAGS: Record<string, [label: string, does: string]> = {
  LEGACY_OUTREACH_ENABLED: ["Outreach email by sequence", "Follow-up sequences send cold email by themselves."],
  SDR_ENABLED: ["Lead work by AI", "The AI works through new leads."],
  ORCHESTRATOR_ENABLED: ["Older planner", "Scores leads and decides the next step by itself."],
  SMS_ENABLED: ["Automatic texts", "Contacts must have agreed in writing first."],
  VOICE_AI_ENABLED: ["Automatic calls", "Contacts must have agreed in writing first."],
  RINGLESS_VM_ENABLED: ["Voicemail without ringing", "Contacts must have agreed in writing first."],
  NIGHTLY_DISCOVERY_ENABLED: ["Finding new leads at night", "Looks for new businesses every night. Paid searches can cost money."],
  FREE_ENRICHMENT_ENABLED: ["Free look-up of missing details", "Reads public websites. It costs nothing."],
  SUNBIZ_ENRICHMENT_ENABLED: ["Florida registry look-up", "Adds details from the Florida business registry."],
  CALL_ASSIST_ENABLED: ["Call help", "Shows reps suggestions during a call."],
  FIELD_SALES_ENABLED: ["Field sales", "Opens the field visit pages to the reps in the trial."],
};
type Sequence = { id: number; name: string; status: string; version?: number; retiredAt?: string | null; stepCount?: number };
const SEQUENCES_KEY = ["/api/sequences?limit=200"];

function Switches({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [changing, setChanging] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const flags = useCrmQuery<Flags>({ queryKey: FLAGS_KEY, staleTime: 30_000 });
  const state = changing ? flags.data?.[changing] : undefined, label = changing ? FLAGS[changing]?.[0] ?? changing : "";
  const save = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/wizard/feature-flag", { flag: changing, enabled: !state!.enabled, confirmReason: reason.trim() })).json() as Promise<{ enabled: boolean }>,
    onSuccess: data => { toast({ title: `${label} turned ${data.enabled ? "on" : "off"}` }); void qc.invalidateQueries({ queryKey: FLAGS_KEY }); setChanging(null); setReason(""); },
    onError: error => toast({ title: requestProblem(error, "The switch was not changed. Try again."), variant: "destructive" }),
  });
  return <div className="space-y-8">
    <section aria-label="Switches" className="space-y-3"><Heading title="What the CRM may do by itself">{isAdmin ? "Each change is written down with your reason. The outreach pause still applies." : "Only an admin can change these."}</Heading>
      <Loaded query={flags} what="the switches">{data => <Rows>{Object.entries(data).map(([key, flag]) => {
        const [name, does] = FLAGS[key] ?? [key, ""], fixed = flag.source === "env";
        return <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid={`row-flag-${key}`}>
          <div className="min-w-0 flex-1 basis-44"><p><span className="font-medium">{name}</span>: {flag.enabled ? "on" : "off"}</p><p className="text-muted-foreground">{does}{fixed && " Set by your developer, so it cannot be changed here."}</p></div>
          {isAdmin && !fixed && <Button variant="outline" className={BUTTON} onClick={() => { setReason(""); setChanging(key); }} aria-label={`Turn ${flag.enabled ? "off" : "on"} ${name}`} data-testid={`button-toggle-flag-${key}`}>{flag.enabled ? "Turn off" : "Turn on"}</Button>}
        </li>;
      })}</Rows>}</Loaded>
    </section>
    <SequenceSwitches />
    <FieldTrial isAdmin={isAdmin} />
    <ConfirmDialog open={!!changing && !!state} title={`Turn ${state?.enabled ? "off" : "on"}: ${label}?`} description={`${changing ? FLAGS[changing]?.[1] ?? "" : ""} The change starts within a minute.`} destructive={state?.enabled} confirmLabel={state?.enabled ? "Turn off" : "Turn on"} busy={save.isPending} disabled={reason.trim().length < 10} onClose={() => setChanging(null)} onConfirm={() => save.mutate()} testId="dialog-flag">
      <div className="space-y-1.5"><Label htmlFor="flag-reason">Why are you changing this?</Label><Textarea id="flag-reason" className="text-base" rows={3} value={reason} onChange={e => setReason(e.target.value)} aria-describedby="flag-reason-note" data-testid="input-flag-reason" /><p id="flag-reason-note" className="text-sm text-muted-foreground">At least 10 letters. It is kept in the audit log.</p></div>
    </ConfirmDialog>
  </div>;
}

/** The sequences prepared for going live. Their names all start with W6 on the server. */
function SequenceSwitches() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const intents = useRetainedLocalIntent();
  const [asking, setAsking] = useState<Sequence[] | null>(null);
  const query = useCrmQuery<Sequence[] | { sequences?: Sequence[]; data?: Sequence[] }>({ queryKey: SEQUENCES_KEY });
  const rows = (Array.isArray(query.data) ? query.data : query.data?.sequences ?? query.data?.data ?? []).filter(s => s.name?.startsWith("W6") && !s.retiredAt);
  const change = useMutation({
    mutationFn: async (list: Sequence[]) => {
      let done = 0;
      for (const row of list) {
        if (!row.version) throw new Error("This sequence changed. Refresh the page and try again.");
        await apiRequest("PUT", `/api/sequences/${row.id}/toggle-status`, intents.payload(`toggle:${row.id}`, { expectedVersion: row.version }));
        intents.accepted(`toggle:${row.id}`); done += 1;
      }
      return done;
    },
    onSuccess: (done, list) => toast({ title: list.length > 1 ? `${plural(done, "sequence")} turned on` : list[0].status === "active" ? "Sequence paused" : "Sequence turned on" }),
    onError: error => toast({ title: requestProblem(error, "The change was not made. Check the list and try again."), variant: "destructive" }),
    onSettled: () => { setAsking(null); void qc.invalidateQueries({ queryKey: SEQUENCES_KEY }); },
  });
  const paused = rows.filter(row => row.status !== "active"), one = asking?.length === 1 ? asking[0] : null, pausing = one?.status === "active";
  return <section aria-label="Go-live sequences" className="space-y-3">
    <Heading title="Go-live sequences" action={paused.length > 1 ? <Button variant="outline" className={BUTTON} onClick={() => setAsking(paused)} data-testid="button-activate-all-sequences">Turn on all {paused.length}</Button> : undefined}>The follow-up sequences prepared for launch.</Heading>
    <Loaded query={query} what="the sequences">{() => rows.length ? <Rows>{rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid={`row-sequence-${row.id}`}>
      <p className="min-w-0 flex-1 basis-44"><span className="font-medium">{row.name.replace(/^W6\s*[—:-]?\s*/, "")}</span>: {row.status === "active" ? "on" : "paused"}{typeof row.stepCount === "number" && <span className="block text-muted-foreground">{plural(row.stepCount, "step")}</span>}</p>
      <Button variant="outline" className={BUTTON} disabled={change.isPending} onClick={() => setAsking([row])} data-testid={`button-toggle-sequence-${row.id}`}>{row.status === "active" ? "Pause" : "Turn on"}</Button></li>)}</Rows>
      : <Empty>No go-live sequences to show. You see the ones you may change; the others are under Marketing.</Empty>}</Loaded>
    <ConfirmDialog open={!!asking} title={pausing ? "Pause this sequence?" : one ? "Turn on this sequence?" : `Turn on ${plural(asking?.length ?? 0, "sequence")}?`} description={pausing ? "People in it stop getting messages until you turn it on again." : "People in it get its messages whenever outreach is on."} confirmLabel={pausing ? "Pause sequence" : one ? "Turn on sequence" : "Turn on sequences"} busy={change.isPending} onClose={() => setAsking(null)} onConfirm={() => change.mutate(asking!)} testId="dialog-sequence-switch" />
  </section>;
}

type Rep = { id: string; email: string | null; firstName: string | null; lastName: string | null; role: string | null; inPilot: boolean };
const TRIAL_KEY = ["/api/admin/field-sales-pilot"];
const ROLE: Record<string, string> = { admin: "Admin", manager: "Manager", agent: "Rep" };
function FieldTrial({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const query = useCrmQuery<{ reps: Rep[] }>({ queryKey: TRIAL_KEY, staleTime: 30_000 });
  const change = useMutation({
    mutationFn: (rep: Rep) => apiRequest("PUT", `/api/admin/field-sales-pilot/${rep.id}`, { enabled: !rep.inPilot }),
    onSuccess: (_, rep) => { void qc.invalidateQueries({ queryKey: TRIAL_KEY }); toast({ title: rep.inPilot ? "Removed from the field sales trial" : "Added to the field sales trial" }); },
    onError: error => toast({ title: requestProblem(error, "The change was not saved. Try again."), variant: "destructive" }),
  });
  return <section aria-label="Field sales trial" className="space-y-3"><Heading title="Field sales trial">Reps in the trial can use the field visit pages while Field sales is on. Admins and managers always can.{!isAdmin && " Only an admin can change this list."}</Heading>
    <Loaded query={query} what="the reps">{data => data.reps.length ? <Rows>{data.reps.map(rep => {
      const name = [rep.firstName, rep.lastName].filter(Boolean).join(" ") || rep.email || "No name";
      return <li key={rep.id}><label className="flex min-h-14 items-center justify-between gap-3 px-4 py-2"><span className="min-w-0"><span className="block font-medium">{name}</span><span className="block break-words text-muted-foreground">{[rep.email, ROLE[rep.role ?? ""]].filter(Boolean).join(", ")}</span></span>
        <Switch checked={rep.inPilot} disabled={!isAdmin || change.isPending} onCheckedChange={() => change.mutate(rep)} aria-label={`${name} is in the field sales trial`} /></label></li>;
    })}</Rows> : <Empty>There are no rep accounts yet.</Empty>}</Loaded>
  </section>;
}
