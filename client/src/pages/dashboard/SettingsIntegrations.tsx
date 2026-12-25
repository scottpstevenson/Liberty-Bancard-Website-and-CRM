import { useState, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Loader2, Plus } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { decodeJsonResponse, isRecord } from "@/lib/decode-json-response";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { isReferenceOnly, workflowDescription, workflowName } from "@/lib/ghl-workflow-words";
import { integrationsViews } from "@/lib/crm-destination-state";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useDeveloperTools } from "@/hooks/use-developer-tools";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { safeProcessorError, processorCardMetadata, type ProcessorCardMetadata as ProcessorMetadata } from "@shared/processor-card-metadata";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { IntegrationCardEvidence } from "@/components/crm/IntegrationCardEvidence";
import { ProcessorCardMetadata } from "@/components/crm/ProcessorCardMetadata";
import { CommunicationSyncHealth } from "@/components/communications/CommunicationSyncHealth";
import { IntegrationLaneGuide } from "@/components/dashboard/IntegrationLaneGuide";
import { StatusSummary, TechnicalSection, type StatusItem } from "@/components/operator/StatusSummary";

interface WorkflowEnvEntry {
  id: string;
  name: string;
  category: string;
  envKey: string;
  description: string;
  triggerType: string;
  value: string | null;
  isSet: boolean;
}

interface SendingIdentity {
  id: number;
  label: string;
  domain: string;
  emailAddress: string;
  mailboxType: string | null;
  isActive: boolean | null;
  warmupStatus: string | null;
  dailyLimit: number | null;
  healthScore: number | null;
  verticalAssignment: string | null;
  sentToday: number | null;
}

const isSeedReceipt = (v: unknown): v is { created: boolean; message?: string } =>
  isRecord(v) && typeof v.created === "boolean" && (v.message === undefined || typeof v.message === "string");

/** Admin-only writes: the workflow-ID, sending-identity, seed and auto-run endpoints reject managers. */
const ADMIN_ONLY_REASON = "Only administrators can change this. Managers can view it.";
const MAIN_SENDER = "Scott@mail.libertybancard.com";
const linkClass = "font-medium text-primary underline underline-offset-4";

function Section({ title, description, action, children }: { title: string; description: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <div className="space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-64"><h2 className="text-base font-semibold">{title}</h2><p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{description}</p></div>
      {action}
    </div>
    {children}
  </div>;
}

// ── GoHighLevel workflow IDs ──

function WorkflowEnvRow({ entry, canEdit }: { entry: WorkflowEnvEntry; canEdit: boolean }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  const name = workflowName(entry.name), inputId = `workflow-id-${entry.id}-${entry.envKey}`;
  const save = useMutation({
    mutationFn: async (value: string | null) => { await apiRequest("PUT", `/api/ghl/workflow-env-ids/${entry.envKey}`, { value }); return value; },
    onSuccess: (value) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/ghl/workflow-env-ids"] });
      toast({ title: value ? "Workflow ID saved" : "Workflow ID removed" });
      setDraft(null);
    },
  });
  const close = () => { setDraft(null); save.reset(); };
  return <li className="grid items-center gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]" data-testid={`row-workflow-env-${entry.envKey}`}>
    <div className="min-w-0"><p className="font-medium">{name}</p><p className="text-muted-foreground">{workflowDescription(entry.description)}</p></div>
    {draft !== null ? <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); save.mutate(draft.trim() || null); }}>
      <Label htmlFor={inputId}>GoHighLevel workflow ID</Label>
      <Input id={inputId} autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") close(); }} aria-describedby={`${inputId}-help`} autoComplete="off" spellCheck={false} data-testid={`input-workflow-id-${entry.envKey}`} />
      <p id={`${inputId}-help`} className="text-xs text-muted-foreground">Leave empty to remove the ID.</p>
      {save.error && <p role="alert" className="text-destructive">{humanErrorMessage(save.error, "The ID was not saved. Try again.")}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={save.isPending} data-testid={`button-save-workflow-${entry.envKey}`}>{save.isPending ? "Saving…" : "Save ID"}</Button><Button type="button" variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button></div>
    </form> : <div className="flex items-center justify-between gap-3">
      <div className="min-w-0"><p>{entry.isSet ? "ID saved" : "No ID saved"}</p>{entry.value && <p className="break-all text-xs text-muted-foreground">{entry.value}</p>}</div>
      {canEdit ? <Button variant="outline" aria-label={`${entry.isSet ? "Change" : "Add"} the workflow ID for ${name}`} onClick={() => setDraft(entry.value ?? "")} data-testid={`button-edit-workflow-${entry.envKey}`}>{entry.isSet ? "Change" : "Add ID"}</Button>
        : <span className="text-xs text-muted-foreground" data-testid={`text-readonly-workflow-${entry.envKey}`}>Read only</span>}
    </div>}
  </li>;
}

function GhlWorkflowSetupGuide() {
  return <TechnicalSection title="Historical reference: the old confirmation workflow in GoHighLevel" testId="button-toggle-workflow-setup-guide">
    <div className="space-y-3 text-sm text-muted-foreground" data-testid="section-historical-workflow-reference">
      <p>An earlier setup used a workflow inside GoHighLevel to send a welcome email and text. Requests are no longer confirmed that way, so its steps and wording are not kept here.</p>
    <ul className="list-disc space-y-1 pl-5">
            <li>Submitted requests get one receipt, sent by the CRM with the reviewed wording and controlled under <Link href="/dashboard/ghl-integration?tab=settings&section=messages" className="underline">GoHighLevel settings, under Messages</Link>.</li>
            <li>Do not publish a second confirmation workflow in GoHighLevel while request receipts are on. It would send the same person two confirmations.</li>
            <li>A GHL workflow ID saved on this page is a record of the workflow. It does not start enrollment, authorize a message or bypass the outbound pause, approvals or consent checks.</li>
            <li>Customer-facing wording, response times and savings claims come from the reviewed message wording and the approved claims process, not from this page.</li>
          </ul>
    </div>
  </TechnicalSection>;
}

function GhlWorkflowEnvTab() {
  const { user } = useAuth();
  const isAdminUser = user?.role === "admin";
  const { data: registry, isError, refetch } = useQuery<WorkflowEnvEntry[]>({ queryKey: ["/api/ghl/workflow-env-ids"] });
  // These explain how sending works and need no data, so they stay readable when the list does not load.
  const guides = <><TechnicalSection title="What sends, and where each part is controlled" testId="technical-integration-lanes"><IntegrationLaneGuide /></TechnicalSection><GhlWorkflowSetupGuide /></>;
  if (!registry) return <div className="space-y-4">
    {isError ? <CrmDataState state="unavailable" message="The workflow list did not load." onRetry={() => void refetch()} /> : <CrmDataState state="loading" message="Loading workflows…" />}
    {guides}
  </div>;
  // The CRM runs outreach itself, so those entries never take an ID here.
  const crmRun = registry.filter((entry) => entry.category === "sdr_outbound"), rest = registry.filter((entry) => entry.category !== "sdr_outbound");
  const used = rest.filter((entry) => !isReferenceOnly(entry.description)), reference = rest.filter((entry) => isReferenceOnly(entry.description));
  return <Section title="Work passed to GoHighLevel" description="When one of these things happens, the CRM can start a matching workflow in GoHighLevel. Save that workflow's ID here. Saving an ID sends nothing by itself, and with no ID the step is skipped.">
    <p className="text-sm" data-testid="panel-operator-readiness"><strong>{used.filter((entry) => entry.isSet).length} of {used.length}</strong> have an ID saved. The CRM decides who is contacted and when; GoHighLevel delivers the message.</p>
    <ul className="divide-y rounded-lg border bg-card" data-testid="section-required-handoffs">{used.map((entry) => <WorkflowEnvRow key={entry.id} entry={entry} canEdit={isAdminUser} />)}</ul>
    <TechnicalSection title={`Kept for reference (${reference.length})`} hint="The CRM handles these itself. A saved ID is only a note." testId="section-optional-handoffs">
      <ul className="-mx-4 divide-y">{reference.map((entry) => <WorkflowEnvRow key={entry.id} entry={entry} canEdit={isAdminUser} />)}</ul>
    </TechnicalSection>
    <TechnicalSection title={`Outreach and voice (${crmRun.length})`} hint="Not set on this page." testId="section-replit-owned-slots">
      <p className="text-sm text-muted-foreground">The CRM decides timing, limits and do-not-contact for these, so no ID is needed here.</p>
      <ul className="list-disc pl-5 text-sm">{crmRun.map((entry) => <li key={entry.id} data-testid={`row-replit-owned-${entry.envKey}`}>{workflowName(entry.name)}</li>)}</ul>
    </TechnicalSection>
    {guides}
    <TechnicalSection testId="technical-ghl-integration"><IntegrationCardEvidence kind="ghl" /></TechnicalSection>
  </Section>;
}

// ── Sender addresses ──

const MAILBOX_TYPES = [["google_workspace", "Google Workspace"], ["microsoft_365", "Microsoft 365"], ["smtp", "Other mail server (SMTP)"], ["other", "Something else"]] as const;
const WARMUP: Record<string, string> = { warm: "Ready", warming: "Warming up", paused: "Paused" };
const NEW_SENDER = { label: "", emailAddress: "", domain: "", mailboxType: "google_workspace", dailyLimit: "30", warmupStatus: "warming", vertical: "" };
type SenderForm = typeof NEW_SENDER;
/** One problem per field, so the message sits beside the box that needs fixing. */
function senderProblems(form: SenderForm): Partial<Record<keyof SenderForm, string>> {
  const limit = Number(form.dailyLimit);
  return {
    ...(!form.label.trim() && { label: "Enter a name for this sender." }),
    ...(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.emailAddress.trim()) && { emailAddress: "Enter a full email address, such as name@example.com." }),
    ...(!/^[^\s@]+\.[^\s@]+$/.test(form.domain.trim()) && { domain: "Enter the part after the @, such as example.com." }),
    ...(!(Number.isInteger(limit) && limit >= 20 && limit <= 35) && { dailyLimit: "Enter a whole number from 20 to 35." }),
  };
}

function AddIdentityDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState<SenderForm>(NEW_SENDER);
  const [checked, setChecked] = useState(false);
  const problems = senderProblems(form);
  const done = () => { setForm(NEW_SENDER); setChecked(false); create.reset(); onClose(); };
  const create = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/sdr/sending-identities", {
        label: form.label.trim(), emailAddress: form.emailAddress.trim(), domain: form.domain.trim(), mailboxType: form.mailboxType, isActive: true,
        warmupStatus: form.warmupStatus, // the server records when warming up started
        dailyLimit: Number(form.dailyLimit), verticalAssignment: form.vertical.trim() || null,
      });
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] }); toast({ title: "Sender added", description: "Nothing was sent." }); done(); },
  });
  const set = (key: keyof SenderForm, value: string) => setForm((now) => ({ ...now, [key]: value }));
  const field = (key: keyof SenderForm, label: string, testId: string, help?: string, props: Record<string, unknown> = {}) => {
    const id = `sender-${key}`, problem = checked ? problems[key] : undefined;
    return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
      <Input id={id} value={form[key]} onChange={(event) => set(key, event.target.value)} aria-invalid={!!problem} aria-describedby={problem || help ? `${id}-note` : undefined} data-testid={testId} {...props} />
      {(problem || help) && <p id={`${id}-note`} className={`text-sm ${problem ? "text-destructive" : "text-muted-foreground"}`} role={problem ? "alert" : undefined}>{problem ?? help}</p>}
    </div>;
  };
  const select = (key: keyof SenderForm, label: string, testId: string, options: readonly (readonly [string, string])[]) => <div className="space-y-1.5"><Label htmlFor={`sender-${key}`}>{label}</Label>
    <select id={`sender-${key}`} value={form[key]} onChange={(event) => set(key, event.target.value)} data-testid={testId} className="block min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground md:text-sm">{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>;
  return <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) done(); }} title="Add a sender" description="Adding an address does not start any sending." testId="dialog-add-identity"
    dirty={JSON.stringify(form) !== JSON.stringify(NEW_SENDER)} saving={create.isPending} submitLabel="Add sender" submitTestId="button-submit-add-identity"
    onSubmit={() => { setChecked(true); if (Object.keys(problems).length) { document.getElementById(`sender-${Object.keys(problems)[0]}`)?.focus(); return; } create.mutate(); }}>
    {field("label", "Name", "input-identity-label", "Only staff see this.")}
    {field("emailAddress", "Email address", "input-identity-email", undefined, { type: "email", autoComplete: "off", onBlur: () => { const domain = form.emailAddress.split("@")[1]?.trim(); if (!form.domain && domain) set("domain", domain); } })}
    {field("domain", "Domain", "input-identity-domain", "The part after the @. Filled in for you.")}
    {select("mailboxType", "Mailbox type", "select-identity-mailbox-type", MAILBOX_TYPES)}
    {field("dailyLimit", "Most emails a day", "input-identity-daily-limit", "20 to 35. The limits for each sender and the whole account still apply.", { type: "number", inputMode: "numeric", min: 20, max: 35 })}
    {select("warmupStatus", "Is it ready to send?", "select-identity-warmup-status", [["warming", "Warming up"], ["warm", "Ready"], ["paused", "Paused"]])}
    {field("vertical", "Business type (optional)", "input-identity-vertical", "Leave empty to use it for every business type.")}
    {create.error && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(create.error, "The sender was not added. Try again.")}</p>}
  </RecordEditDrawer>;
}

function SendingIdentitiesTab() {
  const { user } = useAuth();
  // The sending-identity endpoints are administrator-only. Managers get a read-only
  // explanation and no request is made.
  if (user?.role !== "admin") {
    return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground" role="status" data-testid="text-sending-identities-readonly">Administrators manage the addresses outreach is sent from. Ask one if you need to see or change them.</p>;
  }
  return <SendingIdentitiesAdminTab />;
}

function SendingIdentitiesAdminTab() {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<SendingIdentity | null>(null);
  const { data: identities, isError, refetch } = useQuery<SendingIdentity[]>({ queryKey: ["/api/sdr/sending-identities"] });
  const seed = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/seed-scott-identity", {});
      return decodeJsonResponse(res, isSeedReceipt, "Seed");
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: data.created ? "Main sender added" : "The main sender is already here", description: "Nothing was sent." });
    },
    onError: (error) => toast({ title: "The main sender was not added", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/sdr/sending-identities/${id}`); },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] }); toast({ title: "Sender removed" }); setRemoving(null); },
  });
  const hasMain = identities?.some((identity) => identity.emailAddress === MAIN_SENDER);
  return <Section title="Addresses outreach is sent from" description="The CRM picks the healthiest ready address for each message. Adding one does not start sending."
    action={<Button onClick={() => setAdding(true)} data-testid="button-add-identity"><Plus className="h-4 w-4" aria-hidden="true" />Add sender</Button>}>
    {isError && !identities ? <CrmDataState state="unavailable" message="The senders did not load." onRetry={() => void refetch()} />
      : !identities ? <CrmDataState state="loading" message="Loading senders…" />
      : <>
        {!identities.length ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No senders yet. Outreach cannot send until there is one.</p>
          : <ul className="divide-y rounded-lg border bg-card">{identities.map((identity) => <li key={identity.id} className="grid items-center gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" data-testid={`row-identity-${identity.id}`}>
            <div className="min-w-0"><p className="font-medium">{identity.label}{identity.emailAddress === MAIN_SENDER && <span className="font-normal text-muted-foreground" data-testid="banner-scott-exists"> (main sender)</span>}</p><p className="break-all text-muted-foreground">{identity.emailAddress}</p></div>
            <div><p>{identity.isActive === false ? "Turned off" : WARMUP[identity.warmupStatus ?? ""] ?? "Readiness not recorded"}, {identity.sentToday ?? "—"} of {identity.dailyLimit ?? "—"} sent today</p>
              <p className="text-muted-foreground">Health {identity.healthScore == null ? "not recorded" : <span className={identity.healthScore < 60 ? "font-medium text-destructive" : undefined}>{identity.healthScore.toFixed(0)} out of 100</span>}. {identity.verticalAssignment ? `Used for ${identity.verticalAssignment}.` : "Used for every business type."}</p></div>
            <Button variant="outline" className="justify-self-start text-destructive" aria-label={`Remove ${identity.label}`} onClick={() => { remove.reset(); setRemoving(identity); }} data-testid={`button-delete-identity-${identity.id}`}>Remove</Button>
          </li>)}</ul>}
        {!hasMain && <p className="text-sm text-muted-foreground">The usual main sender, {MAIN_SENDER}, is not in the list. <Button variant="outline" className="ml-1" disabled={seed.isPending} onClick={() => seed.mutate()} data-testid="button-seed-scott">{seed.isPending ? "Adding…" : "Add main sender"}</Button></p>}
      </>}
    <TechnicalSection testId="technical-senders"><IntegrationCardEvidence kind="sending" /></TechnicalSection>
    <AddIdentityDrawer open={adding} onClose={() => setAdding(false)} />
    <ConfirmDialog open={!!removing} title={`Remove ${removing?.emailAddress ?? "this sender"}?`} description="Outreach can no longer be sent from this address. Messages already sent stay in the record. To use it again you would add it back." confirmLabel="Remove sender" destructive
      busy={remove.isPending} problem={remove.error ? humanErrorMessage(remove.error, "The sender was not removed. Try again.") : undefined} onClose={() => setRemoving(null)} onConfirm={() => removing && remove.mutate(removing.id)} testId="dialog-remove-sender" />
  </Section>;
}

// ── Card processors ──

type ProcessorHealthState =
  | "disabled"
  | "missing_contract"
  | "missing_credentials"
  | "configured_unverified"
  | "sandbox_verified"
  | "production_authorized"
  | "expired_or_drifted"
  | "held";

interface AdapterStatus {
  id?:string;metadata?:ProcessorMetadata;
  name: string;
  enabled: boolean;
  configured: boolean;
  healthState?: ProcessorHealthState;
  connectionEnvironment?: "sandbox" | "production" | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  callCount: number;
  errorCount: number;
  errorRate: number;
}

const PROCESSOR_STATE: Record<ProcessorHealthState, { status: string; next: string; tone: StatusItem["tone"] }> = {
  disabled: { status: "Turned off", next: "Applications are not sent to it.", tone: "off" },
  missing_contract: { status: "Agreement not recorded", next: "An administrator records what this processor allows before it can be used.", tone: "off" },
  missing_credentials: { status: "Not connected", next: "Its sign-in details have not been added. Applications stay in the CRM.", tone: "off" },
  configured_unverified: { status: "Set up, not tested", next: "Use Test connections to check it.", tone: "off" },
  sandbox_verified: { status: "Working in test mode", next: "No real application is sent.", tone: "ok" },
  production_authorized: { status: "Connected", next: "Approved for real applications.", tone: "ok" },
  expired_or_drifted: { status: "Needs attention", next: "Its access has expired or its settings changed. Ask your processor contact to renew it.", tone: "attention" },
  held: { status: "On hold", next: "Someone paused it. Applications wait.", tone: "attention" },
};
/** The server keeps connection mode apart from its check result: a processor verified on its live address is connected, not in test mode. */
function processorState(adapter: AdapterStatus) {
  if (adapter.connectionEnvironment === "production" && adapter.healthState === "sandbox_verified") return { status: "Connected", next: "Verified on the processor's live address.", tone: "ok" as const };
  return PROCESSOR_STATE[adapter.healthState ?? (adapter.configured ? "configured_unverified" : "missing_credentials")] ?? PROCESSOR_STATE.configured_unverified;
}
const processorName = (adapter: AdapterStatus) => adapter.id === "mock" ? "Practice processor" : adapter.name;

function ProcessorAdaptersTab() {
  const { toast } = useToast();
  const { data, isError, refetch } = useQuery<{ adapters: AdapterStatus[] }>({ queryKey: ["/api/admin/processor-adapters"] });
  const ping = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/admin/processor-adapters/ping", {}),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/admin/processor-adapters"] }); toast({ title: "Connections tested", description: "The list below shows each result." }); },
    onError: (error) => toast({ title: "The test did not run", description: humanErrorMessage(error), variant: "destructive" }),
  });
  return <div data-testid="section-processor-adapters"><Section title="Card processors" description="The companies that approve merchant applications and run card payments."
    action={<Button variant="outline" disabled={ping.isPending} onClick={() => ping.mutate()} data-testid="button-ping-adapters">{ping.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{ping.isPending ? "Testing" : "Test connections"}</Button>}>
    {isError && !data ? <CrmDataState state="unavailable" message="Processor status did not load." onRetry={() => void refetch()} />
      : !data ? <CrmDataState state="loading" message="Loading processors…" />
      : <ul className="divide-y rounded-lg border bg-card">{data.adapters.map((adapter) => { const state = processorState(adapter); return <li key={adapter.name} className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm md:grid-cols-2" data-testid={`row-adapter-${adapter.name.replace(/\s+/g, "-").toLowerCase()}`}>
        <div><p className="font-medium">{processorName(adapter)}: <span className="font-normal">{state.status}</span></p><p className="text-muted-foreground">{adapter.id === "mock" ? "For trying the application steps. It never contacts a real processor." : state.next}</p></div>
        <div className="text-muted-foreground"><p>{adapter.lastSuccessAt ? `Last answered ${formatRelativeTime(adapter.lastSuccessAt)}.` : "No answer recorded since the server last started."}</p>
          {adapter.lastError && <p className="text-destructive">Last problem {formatRelativeTime(adapter.lastErrorAt)}: {safeProcessorError(adapter.lastError)}</p>}</div>
      </li>; })}</ul>}
    <TechnicalSection testId="technical-processors">
      {data?.adapters.map((adapter) => <div key={adapter.name} className="text-sm"><p className="font-medium">{adapter.name}</p><p className="text-muted-foreground">{adapter.callCount > 0 ? `${plural(adapter.callCount, "call")} since the server started, ${adapter.errorRate}% failed` : "No calls since the server started"}</p>
        <ProcessorCardMetadata metadata={adapter.metadata ?? processorCardMetadata(adapter.id ?? "")} lastSuccess={adapter.lastSuccessAt && formatBusinessDateTime(adapter.lastSuccessAt)} lastError={adapter.lastErrorAt && formatBusinessDateTime(adapter.lastErrorAt)} /></div>)}
      <div className="space-y-2 text-sm"><h3 className="font-medium">Adding another processor (for a developer)</h3>
        <ol className="list-inside list-decimal space-y-1.5 text-muted-foreground [&_code]:break-all [&_code]:rounded [&_code]:bg-muted [&_code]:px-1">
          <li>Create <code>server/services/processors/yourprocessor.adapter.ts</code> implementing <code>IProcessorAdapter</code>.</li>
          <li>Register the adapter in <code>server/services/processors/registry.ts</code> with its environment flag.</li>
          <li>Set <code>ENABLED_PROCESSORS=nmi,yourprocessor</code> in the environment secrets.</li>
          <li>The application flow picks it up through <code>getDefaultProcessor()</code>.</li>
        </ol></div>
    </TechnicalSection>
  </Section></div>;
}

// ── LinkedIn lookup ──

function ProxycurlTab() {
  const { data: status, isError, refetch, dataUpdatedAt } = useQuery<{ configured: boolean; enabled?: boolean }>({ queryKey: ["/api/proxycurl/status"] });
  return <div data-testid="section-proxycurl"><Section title="LinkedIn lookup" description="Fills in a contact's name, job title, company and location from their LinkedIn page, one contact at a time.">
    {isError && !status ? <CrmDataState state="unavailable" message="The LinkedIn lookup status did not load." onRetry={() => void refetch()} />
      : !status ? <CrmDataState state="loading" message="Checking LinkedIn lookup…" />
      : <div className="rounded-lg border bg-card px-4 py-3 text-sm" data-testid="banner-proxycurl-status"><p className="font-medium">{!status.configured ? "Not set up" : status.enabled === false ? "Account added, but turned off" : "Set up"}</p>
        <p className="text-muted-foreground">{!status.configured ? "Contacts work normally without it. Job titles and companies are entered by hand." : status.enabled === false ? "Lookups stay off until the CRM's safe version of this step is approved." : "Open a contact that has a LinkedIn address and choose Enrich from LinkedIn."}</p></div>}
    <TechnicalSection title="How to set it up" testId="technical-proxycurl">
      <ol className="list-inside list-decimal space-y-2 text-sm text-muted-foreground">
        <li>Get an API key from <a href="https://nubela.co/proxycurl" target="_blank" rel="noopener noreferrer" className={linkClass}>nubela.co/proxycurl</a>.</li>
        <li>In the hosting project, add a secret named <code className="break-all rounded bg-muted px-1">PROXYCURL_API_KEY</code> with that key.</li>
        <li>Restart the CRM.</li>
      </ol>
      <IntegrationCardEvidence kind="proxycurl" configured={status?.configured} observedAt={dataUpdatedAt ? new Date(dataUpdatedAt).toISOString() : null} />
    </TechnicalSection>
  </Section></div>;
}

// ── Email address checking ──

type ZeroBounceSafety = {
  enabled: boolean; circuitState: string; autoRunEnabled: boolean | null; autoRunState?: "disabled" | "scheduled" | "schedule_unresolved" | "unavailable";
  autoRunSchedule?: string; nextAutomaticRunAt: string | null; authorizedPurposes: string[]; authorizedCallers: string[];
};

function ZeroBounceSafetyTab() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canToggleAutoRun = user?.role === "admin";
  const [confirming, setConfirming] = useState(false);
  const { data: usage, isError: usageError } = useQuery<{ usedToday: number }>({ queryKey: ["/api/admin/settings/zerobounce-usage"] });
  const { data: safety, isError, refetch } = useQuery<ZeroBounceSafety>({ queryKey: ["/api/admin/settings/zerobounce-safety"] });
  const autoRun = useMutation({
    mutationFn: async (enabled: boolean) => { await apiRequest("PUT", "/api/admin/settings/zerobounce-auto-run", { enabled }); return enabled; },
    onSuccess: (enabled) => { toast({ title: `Automatic checking turned ${enabled ? "on" : "off"}` }); setConfirming(false); void queryClient.invalidateQueries({ queryKey: ["/api/admin/settings/zerobounce-safety"] }); },
  });
  const on = safety?.autoRunEnabled === true;
  return <Section title="Email address checking" description="ZeroBounce checks that an address exists before anyone emails it. Each check is paid for with ZeroBounce credits.">
    {isError && !safety ? <CrmDataState state="unavailable" message="The email checking status did not load." onRetry={() => void refetch()} />
      : !safety ? <CrmDataState state="loading" message="Loading email checking…" />
      : <div className="rounded-lg border bg-card" data-testid="panel-zerobounce-safety"><dl className="divide-y text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-4 [&>div]:px-4 [&>div]:py-3 [&_dt]:text-muted-foreground">
        <div><dt>Paid checking</dt><dd>{!safety.enabled ? "Off" : safety.circuitState === "closed" ? "On" : "Stopped after repeated errors"}</dd></div>
        <div><dt>Checked today</dt><dd>{usageError || !usage ? "—" : usage.usedToday.toLocaleString("en-US")}</dd></div>
        <div><dt>Automatic checking</dt><dd>{safety.autoRunEnabled === null ? "Not known" : on ? "On" : "Off"}</dd></div>
        <div><dt>Next automatic check</dt><dd>{safety.nextAutomaticRunAt ? formatBusinessDateTime(safety.nextAutomaticRunAt) : on ? "Time not known" : "None while this is off"}</dd></div>
      </dl>
      <div className="flex flex-wrap items-center gap-3 border-t px-4 py-3"><Button variant="outline" disabled={!canToggleAutoRun || safety.autoRunEnabled === null} onClick={() => { autoRun.reset(); setConfirming(true); }} data-testid="button-toggle-zerobounce-auto-run">{on ? "Turn off automatic checking" : "Turn on automatic checking"}</Button>
        {!canToggleAutoRun && <span className="text-sm text-muted-foreground">{ADMIN_ONLY_REASON}</span>}</div></div>}
    <p className="text-sm text-muted-foreground">This CRM does not set a daily limit on ZeroBounce credits. Set one in your ZeroBounce account.</p>
    <TechnicalSection testId="technical-zerobounce">
      <IntegrationCardEvidence kind="zerobounce" />
      {safety && <dl className="space-y-1 break-words text-sm text-muted-foreground"><div>Allowed uses: {safety.authorizedPurposes.join(", ") || "none"}</div><div>Allowed callers: {safety.authorizedCallers.join(", ") || "none"}</div><div>Schedule: {safety.autoRunSchedule ?? "not recorded"}</div><div>Error stop: {safety.circuitState}</div></dl>}
    </TechnicalSection>
    <ConfirmDialog open={confirming} title={on ? "Turn off automatic checking?" : "Turn on automatic checking?"} description={on ? "No address is checked automatically until someone turns it back on. Results already saved are kept." : "The CRM can then check addresses on its schedule and use paid ZeroBounce credits. Paid checking must also be on. It does not send any message."}
      confirmLabel={on ? "Turn off" : "Turn on"} busy={autoRun.isPending} problem={autoRun.error ? humanErrorMessage(autoRun.error, "Nothing was changed. Try again.") : undefined} onClose={() => setConfirming(false)} onConfirm={() => autoRun.mutate(!on)} testId="dialog-zerobounce-auto-run" />
  </Section>;
}

/** Per browser and off by default. It only changes the menu: every page still checks its own role. */
function DeveloperToolsSetting() {
  const [on, setOn] = useDeveloperTools();
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4" aria-label="Developer tools">
      <div className="min-w-0">
        <Label htmlFor="developer-tools" className="font-semibold">Developer tools</Label>
        <p className="mt-1 text-sm text-muted-foreground">Adds the older page links and the release pages to the menu, on this browser only.</p>
      </div>
      <Switch id="developer-tools" checked={on} onCheckedChange={setOn} data-testid="switch-developer-tools" />
    </section>
  );
}

// ── Page ──

const VIEW_LABELS: Record<typeof integrationsViews[number], { label: string; testId: string }> = {
  "ghl-workflows": { label: "GoHighLevel workflows", testId: "tab-ghl-workflows" },
  "sending-identities": { label: "Email senders", testId: "tab-sending-identities" },
  "processor-adapters": { label: "Card processors", testId: "tab-processor-adapters" },
  linkedin: { label: "LinkedIn lookup", testId: "tab-linkedin-enrichment" },
  zerobounce: { label: "Email checking", testId: "tab-zerobounce" },
};

/** Every outside service in one place, from the same reads the tabs use. A service that is not set up is off, not broken. */
function ServicesSummary() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const ghl = useQuery<{ status: string }>({ queryKey: ["/api/admin/ghl-health"], retry: false, staleTime: 25_000 });
  const processors = useQuery<{ adapters: AdapterStatus[] }>({ queryKey: ["/api/admin/processor-adapters"] });
  const linkedin = useQuery<{ configured: boolean; enabled?: boolean }>({ queryKey: ["/api/proxycurl/status"] });
  const zerobounce = useQuery<ZeroBounceSafety>({ queryKey: ["/api/admin/settings/zerobounce-safety"] });
  const senders = useQuery<SendingIdentity[]>({ queryKey: ["/api/sdr/sending-identities"], enabled: isAdmin });
  const reads = [ghl, processors, linkedin, zerobounce, ...(isAdmin ? [senders] : [])];
  if (reads.some((read) => read.isLoading)) return <div role="status" className="rounded-lg border bg-card px-4 py-6 text-sm text-muted-foreground">Checking each service…</div>;
  const unread = { tone: "unknown", status: "Could not be checked", text: "Refresh the page to try again." } as const;
  const real = processors.data?.adapters.filter((adapter) => adapter.id !== "mock") ?? [];
  const items: StatusItem[] = [
    { id: "ghl", label: "GoHighLevel", href: isAdmin ? "/dashboard/ghl-integration?tab=settings" : undefined, linkLabel: "Open GoHighLevel settings",
      ...(!ghl.data ? unread : ghl.data.status === "ok" ? { tone: "ok", status: "Connected" } as const : ghl.data.status === "unconfigured" ? { tone: "off", status: "Not connected" } as const : { tone: "attention", status: ghl.data.status === "expired" ? "Access has expired" : "Not answering" } as const), text: ghl.data ? "Delivers email and texts, and brings replies back." : unread.text },
    ...(!processors.data ? [{ id: "processors", label: "Card processors", ...unread }] : real.map((adapter): StatusItem => { const state = processorState(adapter); return { id: adapter.name, label: adapter.name, tone: state.tone, status: state.status, text: state.next }; })),
    ...(isAdmin ? [{ id: "senders", label: "Email senders", ...(!senders.data ? unread : senders.data.length ? { tone: "ok", status: plural(senders.data.length, "address", "addresses") } as const : { tone: "off", status: "None added", text: "Outreach cannot send until there is one." } as const) }] : []),
    { id: "zerobounce", label: "Email checking", ...(!zerobounce.data ? unread : !zerobounce.data.enabled ? { tone: "off", status: "Off", text: "New addresses are not checked with ZeroBounce." } as const : zerobounce.data.circuitState !== "closed" ? { tone: "attention", status: "Stopped after repeated errors", text: "Check your ZeroBounce account." } as const : { tone: "ok", status: "On" } as const) },
    { id: "linkedin", label: "LinkedIn lookup", ...(!linkedin.data ? unread : !linkedin.data.configured ? { tone: "off", status: "Not set up" } as const : linkedin.data.enabled === false ? { tone: "off", status: "Turned off" } as const : { tone: "ok", status: "Set up" } as const) },
  ];
  return <StatusSummary items={items} testId="summary-integrations" label="Connected services" />;
}

export default function SettingsIntegrations() {
  const { user } = useAuth();
  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  // Mounted standalone (/dashboard/settings/integrations) or inside Administration (admin-hub?tab=integrations).
  const selectorPath = pathname.startsWith("/dashboard/settings/integrations") ? "/dashboard/settings/integrations" : "/dashboard/admin-hub";
  const view = useC4RetainedSelection(selectorPath, "integrationsView", integrationsViews, "ghl-workflows");
  const choose = (value: string) => view.setValue(value as typeof integrationsViews[number]);
  return (
    <div className="space-y-4" data-testid="page-settings-integrations">
      <CrmPageHeader title="Integrations" description="The outside services this CRM works with, and whether each one is connected." />
      <ServicesSummary />
      {view.issues.length > 0 && <p role="status" className="text-sm text-muted-foreground" data-testid="text-integrations-selection-issue">That link did not match a service here, so you see the first one.</p>}
      <Tabs value={view.value} onValueChange={choose} data-testid="tabs-integrations">
        <ViewSelect label="Choose a service" value={view.value} onChange={choose} options={integrationsViews.map((value) => ({ value, label: VIEW_LABELS[value].label }))} testId="select-integrations-view" />
        <div className="hidden md:block"><TabsList aria-label="Services">
          {integrationsViews.map((value) => <TabsTrigger key={value} value={value} className="min-h-11" data-testid={VIEW_LABELS[value].testId}>{VIEW_LABELS[value].label}</TabsTrigger>)}
        </TabsList></div>
        <TabsContent value="ghl-workflows" className="pt-2"><GhlWorkflowEnvTab /></TabsContent>
        <TabsContent value="sending-identities" className="pt-2"><SendingIdentitiesTab /></TabsContent>
        <TabsContent value="processor-adapters" className="pt-2"><ProcessorAdaptersTab /></TabsContent>
        <TabsContent value="linkedin" className="pt-2"><ProxycurlTab /></TabsContent>
        <TabsContent value="zerobounce" className="pt-2"><ZeroBounceSafetyTab /></TabsContent>
      </Tabs>
      {user?.role === "admin" && <div id="communication-health"><TechnicalSection title="Message copying from mailboxes" hint="See each mailbox, and fix or pause one." testId="technical-communication-health"><CommunicationSyncHealth /></TechnicalSection></div>}
      {(user?.role === "admin" || user?.role === "manager") && <DeveloperToolsSetting />}
    </div>
  );
}
