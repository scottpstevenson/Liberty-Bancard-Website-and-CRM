import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import type { CollateralPacket, Workflow as WorkflowType, MessageTemplate } from "@shared/schema";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { WorkflowSmsStepEditor, type WorkflowSmsStepTarget } from "@/components/dashboard/WorkflowSmsStepEditor";
import { WorkflowEmailStepEditor, type WorkflowEmailStepTarget } from "@/components/dashboard/WorkflowEmailStepEditor";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface AIAction {
  key: string;
  label: string;
  actionType: string;
  totalRuns: number;
  lastRun: string | null;
}

interface AiHealth {
  status: "healthy" | "credential_error" | "quota_exceeded" | "not_configured";
  configured: boolean;
  message: string | null;
}

interface KillSwitchState {
  paused: boolean;
  pausedReason: string | null;
  dailySpendCents: number;
  spendCapCents: number | null;
}

interface CommandCenterData {
  aiActions: AIAction[];
  workflowStats: { totalRuns: number; last24h: number };
  health?: AiHealth;
  killSwitch: KillSwitchState;
}

const COMMAND_CENTER = "/api/ai/command-center";
type AiJob = { label: string; text: string; endpoint?: string; when?: string; question?: string };
const AI_JOBS: Record<string, AiJob> = {
  generate_tasks: { label: "Suggest tasks", text: "Creates follow-up tasks for quiet deals, late tickets and overdue work.", endpoint: "/api/ai/generate-tasks" },
  auto_progress: { label: "Move deals forward", text: "Moves a deal to its next stage when the paperwork for this one is done.", endpoint: "/api/ai/auto-progress-deals", question: "Deals that are ready move to their next stage now. Any stage rule that is on can then create tasks." },
  route_prospects: { label: "Assign new leads", text: "Gives up to 50 unassigned leads an owner.", endpoint: "/api/ai/route-prospects-bulk", question: "Up to 50 leads without an owner are assigned now." },
  insights: { label: "Business summary", text: "Writes three to five suggestions from today's numbers. Uses paid AI.", endpoint: "/api/ai/insights" },
  classify_tickets: { label: "Sort new tickets", text: "Sets the topic and urgency of a ticket.", when: "Runs when a ticket arrives" },
  statement_analysis: { label: "Read statements", text: "Reads the fees on a merchant's statement.", when: "Runs when a statement is uploaded" },
};
const AI_HEALTH: Record<string, string> = {
  not_configured: "AI is not connected. Everything else in the CRM works without it.",
  credential_error: "The AI account did not accept the CRM's sign-in in the last day. Ask your administrator to renew it.",
  quota_exceeded: "The AI account reached its usage limit in the last day. AI work may fail until it resets.",
};

function resultText(data: any): string {
  if (typeof data?.reason === "string") return data.reason;
  if (typeof data?.generated === "number") return `${plural(data.generated, "task")} created.`;
  if (typeof data?.routed === "number") return `${plural(data.routed, "lead")} assigned.`;
  if (typeof data?.progressed === "number") return `${plural(data.progressed, "deal")} moved.`;
  return "Done.";
}

function Section({ title, description, action, children }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section className="space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="text-sm text-muted-foreground">{description}</p>}</div>
      {action}
    </div>
    {children}
  </section>;
}

function AiControls() {
  const { toast } = useToast();
  const isAdmin = useAuth().user?.role === "admin";
  const [asking, setAsking] = useState<string | null>(null);
  const [capOpen, setCapOpen] = useState(false);
  const [capInput, setCapInput] = useState("");
  const [capProblem, setCapProblem] = useState("");
  const [insights, setInsights] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useCrmQuery<CommandCenterData>({ queryKey: [COMMAND_CENTER] });
  const refresh = () => queryClient.invalidateQueries({ queryKey: [COMMAND_CENTER] });

  const pause = useMutation({
    mutationFn: async (paused: boolean) => (await apiRequest("POST", `/api/ai/kill-switch/${paused ? "pause" : "resume"}`)).json(),
    onSuccess: (_result, paused) => { setAsking(null); refresh(); toast({ title: paused ? "AI paused" : "AI resumed" }); },
  });
  const cap = useMutation({
    mutationFn: async (capDollars: number | null) => (await apiRequest("POST", "/api/ai/kill-switch/spend-cap", { capDollars })).json(),
    onSuccess: (_result, capDollars) => { setCapOpen(false); refresh(); toast({ title: capDollars === null ? "Daily limit removed" : "Daily limit saved" }); },
    onError: (error: Error) => setCapProblem(requestProblem(error, "The limit was not saved. Try again.")),
  });
  const run = useMutation({
    mutationFn: async (key: string) => (await apiRequest("POST", AI_JOBS[key].endpoint!, key === "route_prospects" ? {} : undefined)).json(),
    onSuccess: (result, key) => {
      refresh(); setAsking(null);
      // An AI account problem comes back as a normal answer with an error inside it.
      if (result?.error) return toast({ title: `${AI_JOBS[key].label} did not finish`, description: AI_HEALTH[result.errorType === "quota" ? "quota_exceeded" : result.errorType === "credential" ? "credential_error" : ""] ?? "AI is not available right now. Try again later.", variant: "destructive" });
      if (typeof result?.insights === "string") return setInsights(result.insights);
      toast({ title: `${AI_JOBS[key].label} finished`, description: resultText(result) });
    },
    onError: (error: Error, key) => { setAsking(null); toast({ title: `${AI_JOBS[key].label} did not finish`, description: requestProblem(error, "AI could not be reached. Try again later."), variant: "destructive" }); },
  });

  if (isLoading) return <Section title="AI"><CrmDataState state="loading" message="Loading AI controls…" /></Section>;
  if (isError || !data) return <Section title="AI"><CrmDataState state="unavailable" message="The AI controls could not be read, so it is not known whether AI is running. Try again." onRetry={() => void refetch()} /></Section>;

  const { paused, pausedReason, dailySpendCents, spendCapCents } = data.killSwitch;
  const job = asking ? AI_JOBS[asking] : undefined;
  const health = data.health && data.health.status !== "healthy" ? AI_HEALTH[data.health.status] : null;
  return (
    <Section title={paused ? "AI is paused" : "AI is on"}
      description={paused ? pausedReason === "daily_spend_cap" ? "It stopped by itself because today's spending limit was reached." : "An administrator paused it. Nothing in the CRM uses AI until it is resumed." : "Pause it to stop all AI work in the CRM straight away."}
      action={isAdmin && (paused
        ? <Button className="min-h-11" onClick={() => { pause.reset(); setAsking("resume"); }} data-testid="button-resume-ai">Resume AI</Button>
        : <Button variant="outline" className="min-h-11" onClick={() => { pause.reset(); setAsking("pause"); }} data-testid="button-pause-ai">Pause AI</Button>)}>
      <div className="rounded-lg border bg-card" data-testid="card-ai-command-center">
        {health && <p role="status" className="border-b px-4 py-3 text-sm" data-testid="ai-health-banner">{health}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-b px-4 py-2 text-sm" data-testid="kill-switch-spend-panel">
          <p>Spent today: <span className="font-semibold tabular-nums" data-testid="text-daily-spend">{formatMoney(dailySpendCents / 100, { cents: true })}</span>. Daily limit: <span className="font-semibold tabular-nums" data-testid="text-spend-cap">{spendCapCents == null ? "none" : formatMoney(spendCapCents / 100, { cents: true })}</span></p>
          {isAdmin && <Button variant="outline" className="min-h-11" onClick={() => { setCapProblem(""); setCapInput(spendCapCents == null ? "" : (spendCapCents / 100).toFixed(2)); setCapOpen(true); }} data-testid="button-edit-spend-cap">Change limit</Button>}
        </div>
        <ul className="divide-y" data-testid="ai-actions-grid">
          {data.aiActions.map((action) => {
            const item = AI_JOBS[action.key] ?? { label: action.label, text: "" };
            return <li key={action.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 text-sm" data-testid={`card-ai-action-${action.key}`}>
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-medium">{item.label}</p>
                <p className="text-muted-foreground">{item.text}</p>
                <p className="text-muted-foreground"><span data-testid={`text-runs-${action.key}`}>{action.totalRuns ? `Ran ${plural(action.totalRuns, "time")}` : "Has not run yet"}</span>{action.lastRun && <>, last on <span data-testid={`text-last-run-${action.key}`}>{formatBusinessDateTime(action.lastRun)}</span></>}</p>
              </div>
              {item.endpoint
                ? <Button variant="outline" className="min-h-11" disabled={paused || run.isPending} aria-label={`Run: ${item.label}`} onClick={() => item.question ? setAsking(action.key) : run.mutate(action.key)} data-testid={`button-run-${action.key}`}>{run.isPending && run.variables === action.key ? "Running…" : "Run now"}</Button>
                : item.when && <span className="text-muted-foreground" data-testid={`badge-auto-${action.key}`}>{item.when}</span>}
            </li>;
          })}
        </ul>
      </div>

      <ConfirmDialog open={asking === "pause"} title="Pause all AI?" description="Suggestions, statement reading and written summaries stop straight away for everyone, until an administrator resumes them." confirmLabel="Pause AI"
        busy={pause.isPending} problem={pause.isError ? requestProblem(pause.error, "AI was not paused. Try again.") : undefined} onClose={() => setAsking(null)} onConfirm={() => pause.mutate(true)} testId="dialog-pause-ai" />
      <ConfirmDialog open={asking === "resume"} title="Resume AI?" description="All AI work starts again, including scheduled work, and counts toward today's spending. Resume only when the reason it was paused is dealt with." confirmLabel="Resume AI"
        busy={pause.isPending} problem={pause.isError ? requestProblem(pause.error, "AI was not resumed. If today's limit is still reached, raise the limit first.") : undefined} onClose={() => setAsking(null)} onConfirm={() => pause.mutate(false)} testId="dialog-resume-ai" />
      <ConfirmDialog open={Boolean(job?.question)} title={`${job?.label ?? "Run"} now?`} description={job?.question ?? ""} confirmLabel={job?.label ?? "Run"}
        busy={run.isPending} onClose={() => setAsking(null)} onConfirm={() => asking && run.mutate(asking)} testId="dialog-run-ai" />
      <RecordEditDrawer open={capOpen} onOpenChange={setCapOpen} title="Daily AI spending limit" description="AI pauses by itself for the rest of the day when this is reached." saving={cap.isPending} submitLabel="Save limit" submitTestId="button-save-spend-cap"
        dirty={capInput !== (spendCapCents == null ? "" : (spendCapCents / 100).toFixed(2))}
        extraActions={spendCapCents != null && <Button type="button" variant="ghost" className="min-h-11" disabled={cap.isPending} onClick={() => cap.mutate(null)} data-testid="button-remove-spend-cap">Remove limit</Button>}
        onSubmit={() => {
          const dollars = Number(capInput);
          if (!capInput.trim() || !Number.isFinite(dollars) || dollars < 0 || dollars > 100_000) return setCapProblem("Enter an amount from 0 to 100,000.");
          setCapProblem(""); cap.mutate(dollars);
        }}>
        <div className="space-y-1"><Label htmlFor="ai-cap">Limit in dollars</Label><Input id="ai-cap" className="min-h-11" inputMode="decimal" value={capInput} onChange={(e) => { setCapProblem(""); setCapInput(e.target.value); }} data-testid="input-spend-cap" /></div>
        {capProblem && <p role="alert" className="text-sm text-destructive">{capProblem}</p>}
      </RecordEditDrawer>
      <RecordEditDrawer open={insights !== null} onOpenChange={(open) => { if (!open) setInsights(null); }} title="Business summary" description="Written by AI from today's numbers. Check it before acting on it." cancelLabel="Close" testId="drawer-ai-insights">
        <p className="whitespace-pre-wrap text-sm">{insights?.replaceAll("**", "")}</p>
      </RecordEditDrawer>
    </Section>
  );
}

const ACTION_LABELS: Record<string, string> = {
  send_ghl_email: "Send an email", send_ghl_sms: "Send a text message", send_packet: "Send a sales packet", create_task: "Create a task",
  send_notification: "Notify staff", update_deal: "Update the deal", update_contact_tags: "Change contact tags", generate_proposal: "Prepare a proposal",
  request_review: "Ask for a review", create_audit_log: "Write to the audit log", wait: "Wait",
};
const TRIGGER_LABELS: Record<string, string> = {
  contact_created: "A contact is added", deal_created: "A deal is added", deal_stage_changed: "A deal changes stage", ticket_created: "A support ticket is opened", form_submitted: "A website form is sent in",
  deal_sla_breach: "A deal misses its response time", ticket_sla_breach: "A ticket misses its response time", go_live_milestone: "A merchant reaches a go-live step",
  scheduled: "On a schedule", manual: "Only when someone presses Run", application_reminder: "An application reminder is due", inbound_message: "A message arrives",
};
const RUN_STATUS: Record<string, string> = { running: "Running", waiting: "Waiting for its next step", completed: "Finished", failed: "Did not finish", blocked: "Blocked" };

function stripHtml(html: string): string {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent || div.innerText || "";
}

const hoursText = (hours: number) => hours < 1 ? plural(Math.round(hours * 60), "minute") : hours < 24 ? plural(hours, "hour") : plural(Math.round(hours / 24), "day");

/** A row that opens to show what is inside it. The contents mount only once opened. */
function Expandable({ title, note, testId, toggleTestId, children }: { title: ReactNode; note: ReactNode; testId: string; toggleTestId: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <li data-testid={testId}><details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm" data-testid={toggleTestId}><span className="font-medium">{title}</span><span className="block pl-4 text-muted-foreground">{note}</span></summary>
    {open && <div className="space-y-3 px-4 pb-4 pl-8 text-sm">{children}</div>}
  </details></li>;
}

function StepDetail({ action, index, onEditEmail, onEditSms }: { action: any; index: number; onEditEmail?: () => void; onEditSms?: () => void }) {
  const message = action.type === "send_ghl_email" ? stripHtml(action.body || "") : action.type === "send_ghl_sms" ? action.body || "" : null;
  const onEdit = action.type === "send_ghl_email" ? onEditEmail : onEditSms;
  const facts = [
    action.type === "wait" && action.hours != null && hoursText(action.hours),
    action.type !== "send_ghl_email" && action.title,
    action.type === "send_notification" && action.message,
    action.type === "create_task" && action.dueHours != null && `Due in ${hoursText(action.dueHours)}`,
    action.type === "create_task" && action.assignedTo && `For ${action.assignedTo}`,
    action.type === "update_deal" && action.stage && `Move to ${action.stage}`,
    action.type === "update_deal" && action.notes,
    action.type === "update_contact_tags" && action.addTags?.length && `Add ${action.addTags.join(", ")}`,
    action.type === "update_contact_tags" && action.removeTags?.length && `Remove ${action.removeTags.join(", ")}`,
    action.type === "send_packet" && "Chosen to match the deal's offer or industry",
  ].filter(Boolean) as string[];
  return <li className="space-y-1" data-testid={`action-detail-${index}`}>
    <p><span className="font-medium">{index + 1}. {ACTION_LABELS[action.type] ?? plainLabel(action.type)}</span>{facts.length > 0 && <span className="text-muted-foreground">: {facts.join(". ")}</span>}</p>
    {message !== null && <div className="space-y-2 border-l-2 pl-3">
      {action.subject && <p>Subject: {action.subject}</p>}
      <p className="whitespace-pre-wrap break-words text-muted-foreground" data-testid={`action-${action.type === "send_ghl_email" ? "email" : "sms"}-body-${index}`}>{message || "No message written."}</p>
      {action.templateId ? <p className="text-muted-foreground">Uses a saved message. Change its wording under Messages in GoHighLevel settings.</p>
        : onEdit && <Button variant="outline" className="min-h-11" onClick={onEdit} data-testid={`button-edit-${action.type === "send_ghl_email" ? "email" : "sms"}-wording-${index}`}>Edit wording</Button>}
    </div>}
  </li>;
}

function WorkflowRow({ workflow }: { workflow: WorkflowType }) {
  const [emailTarget, setEmailTarget] = useState<WorkflowEmailStepTarget | null>(null);
  const [smsTarget, setSmsTarget] = useState<WorkflowSmsStepTarget | null>(null);
  const actions: any[] = Array.isArray(workflow.actions) ? workflow.actions : [];
  const config = workflow.triggerConfig as Record<string, any> | null;
  const target = (stepIndex: number) => ({ workflowId: workflow.id, workflowName: workflow.name, workflowVersion: workflow.version, workflowEnabled: workflow.enabled, stepIndex });
  return <Expandable testId={`card-workflow-${workflow.id}`} toggleTestId={`button-expand-workflow-${workflow.id}`} title={workflow.name}
    note={`${workflow.retiredAt ? "Retired" : workflow.enabled ? "On" : "Paused"}. ${TRIGGER_LABELS[workflow.triggerType] ?? plainLabel(workflow.triggerType)}${config?.toStage ? `, to ${config.toStage}` : ""}. ${plural(actions.length, "step")}.`}>
    {actions.length === 0 ? <p>No steps, so this workflow does nothing.</p> : <ol className="space-y-3">{actions.map((action, i) => <StepDetail key={i} action={action} index={i}
      onEditEmail={workflow.retiredAt ? undefined : () => setEmailTarget({ ...target(i), subject: action.subject ?? null, body: action.body ?? "" })}
      onEditSms={workflow.retiredAt ? undefined : () => setSmsTarget({ ...target(i), body: action.body ?? "" })} />)}</ol>}
    <WorkflowEmailStepEditor target={emailTarget} onClose={() => setEmailTarget(null)} />
    <WorkflowSmsStepEditor target={smsTarget} onClose={() => setSmsTarget(null)} />
  </Expandable>;
}

function PacketRow({ packet }: { packet: CollateralPacket }) {
  return <Expandable testId={`card-packet-${packet.id}`} toggleTestId={`button-expand-packet-${packet.id}`} title={packet.name}
    note={`${packet.isActive ? "In use" : "Not in use"}. ${packet.offerPath ? `For the ${plainLabel(packet.offerPath).toLowerCase()} offer` : packet.vertical ? `For ${plainLabel(packet.vertical).toLowerCase()} businesses` : "For any business"}.`}>
    {packet.description && <p>{packet.description}</p>}
    {packet.tags && packet.tags.length > 0 && <p className="text-muted-foreground">Tags: {packet.tags.join(", ")}</p>}
    {packet.pages && packet.pages.length > 0 && <div><p className="font-medium">Pages in this packet</p><ul>{packet.pages.map((page) => <li key={page}><Link href={page} className="inline-flex min-h-6 items-center text-primary underline underline-offset-4 max-md:min-h-11" data-testid={`link-packet-page-${page}`}>{plainLabel(page.split("/").pop())}</Link></li>)}</ul></div>}
  </Expandable>;
}

function TemplateRow({ template }: { template: MessageTemplate }) {
  const isEmail = template.channel === "email";
  return <Expandable testId={`card-template-${template.id}`} toggleTestId={`button-expand-template-${template.id}`} title={template.name}
    note={`${isEmail ? "Email" : template.channel === "sms" ? "Text message" : plainLabel(template.channel)}. ${plainLabel(template.category)}. ${template.isActive ? "In use" : "Not in use"}.`}>
    {template.subject && <p>Subject: {template.subject}</p>}
    <p className="whitespace-pre-wrap break-words text-muted-foreground" data-testid={`template-body-${template.id}`}>{isEmail ? stripHtml(template.body) : template.body}</p>
    {template.mergeFields && template.mergeFields.length > 0 && <p className="text-muted-foreground">Filled in for each person: {template.mergeFields.map((field) => plainLabel(field).toLowerCase()).join(", ")}</p>}
  </Expandable>;
}

interface WorkflowRun {
  id: number;
  workflowId: number;
  entityType?: string | null;
  entityId?: number | null;
  status: string;
  currentStep?: number | null;
  log: any;
  completedAt?: string | null;
  nextRunAt?: string | null;
  createdAt: string;
}

function RecentRuns({ workflows }: { workflows: WorkflowType[] | undefined }) {
  const { data: runs, isLoading, isError, refetch } = useCrmQuery<WorkflowRun[]>({ queryKey: ["/api/workflow-runs"], refetchInterval: 15000 });
  const names = new Map((workflows ?? []).map((workflow) => [workflow.id, workflow.name]));
  const latest = [...(runs ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 5);
  return <Section title="Latest workflow runs" action={<Link href="/dashboard/workflows?wf_tab=runs" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4" data-testid="button-toggle-all-runs">See run history</Link>}>
    <div data-testid="card-recent-runs">
      {isLoading ? <CrmDataState state="loading" message="Loading runs…" />
        : isError || !runs ? <CrmDataState state="unavailable" message="Workflow runs could not be read. Try again." onRetry={() => void refetch()} />
        : latest.length === 0 ? <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="text-no-runs">No workflow has run yet. Each run appears here with its result.</p>
        : <ul className="divide-y rounded-lg border bg-card">{latest.map((run) => {
          const failed = (Array.isArray(run.log) ? run.log : []).filter((step: any) => step.status === "failed").length;
          return <li key={run.id} className="flex flex-wrap justify-between gap-x-6 px-4 py-2.5 text-sm" data-testid={`run-item-${run.id}`}>
            <span className="font-medium">{names.get(run.workflowId) ?? "A workflow no longer listed"}</span>
            <span className={run.status === "failed" ? "text-destructive" : "text-muted-foreground"}>{RUN_STATUS[run.status] ?? plainLabel(run.status)}{failed > 0 && `, ${plural(failed, "step")} failed`}. {formatBusinessDateTime(run.createdAt)}</span>
          </li>;
        })}</ul>}
    </div>
  </Section>;
}

function ProposalSending() {
  const { toast } = useToast();
  const canChange = ["admin", "manager"].includes(useAuth().user?.role ?? "");
  const [asking, setAsking] = useState(false);
  const { data, isLoading, isError, refetch } = useCrmQuery<{ enabled: boolean }>({ queryKey: ["/api/settings/proposal-auto-send"] });
  const change = useMutation({
    mutationFn: async (enabled: boolean) => (await apiRequest("PUT", "/api/settings/proposal-auto-send", { enabled })).json(),
    onSuccess: (result) => { setAsking(false); queryClient.invalidateQueries({ queryKey: ["/api/settings/proposal-auto-send"] }); toast({ title: result.enabled ? "Proposals will be emailed automatically" : "Proposals will wait for a review" }); },
    onError: (error: Error, enabled) => { if (!enabled) toast({ title: "The setting was not changed", description: requestProblem(error, "Try again."), variant: "destructive" }); },
  });
  const on = data?.enabled === true;
  return <Section title="Proposals from statements">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border bg-card px-4 py-3 text-sm" data-testid="card-proposal-settings">
      {isError ? <CrmDataState state="unavailable" message="This setting could not be read. Try again." onRetry={() => void refetch()} /> : <>
        <div className="min-w-0 flex-1 basis-48"><p className="font-medium">{isLoading ? "Loading…" : on ? "Emailed to the merchant automatically" : "Held for your team to check first"}</p><p className="text-muted-foreground">{on ? "A proposal is emailed as soon as a statement has been read." : "Someone reviews each proposal before it goes to the merchant."}</p></div>
        <label className="flex min-h-11 items-center gap-2"><Switch checked={on} disabled={!canChange || isLoading || change.isPending} aria-label="Email proposals automatically" onCheckedChange={(next) => { change.reset(); if (next) setAsking(true); else change.mutate(false); }} data-testid="button-toggle-auto-send" />Email automatically</label>
      </>}
    </div>
    <ConfirmDialog open={asking} title="Email proposals automatically?" description="Merchants will receive each proposal without anyone on your team checking it first." confirmLabel="Email automatically" busy={change.isPending}
      problem={change.isError ? requestProblem(change.error, "The setting was not changed. Try again.") : undefined} onClose={() => setAsking(false)} onConfirm={() => change.mutate(true)} testId="dialog-auto-send" />
  </Section>;
}

/** One closed list. Its count shows a dash until it is known, so a failed read never looks like an empty list. */
function Library<T>({ title, query, testId, empty, emptyTestId, children }: { title: string; query: { data?: T[]; isLoading: boolean; isError: boolean; refetch: () => unknown }; testId: string; empty: string; emptyTestId: string; children: (row: T) => ReactNode }) {
  return <TechnicalSection title={`${title} (${countText(query.isError ? null : query.data?.length)})`} testId={testId}>
    {query.isLoading ? <CrmDataState state="loading" /> : query.isError ? <CrmDataState state="unavailable" message="This list could not be read. Try again." onRetry={() => void query.refetch()} />
      : !query.data?.length ? <p className="text-sm text-muted-foreground" data-testid={emptyTestId}>{empty}</p>
      : <ul className="-mx-4 -my-4 divide-y">{query.data.map(children)}</ul>}
  </TechnicalSection>;
}

export default function Automation() {
  const packets = useCrmQuery<CollateralPacket[]>({ queryKey: ["/api/collateral-packets"] });
  const workflows = useCrmQuery<WorkflowType[]>({ queryKey: ["/api/workflows"] });
  const templates = useCrmQuery<MessageTemplate[]>({ queryKey: ["/api/message-templates"] });
  return (
    <CrmPage className="space-y-6" data-testid="automation-page">
      <CrmPageHeader title="Automation controls" titleTestId="text-automation-title" description="Turn AI and automatic sending on or off, and read exactly what the CRM sends." />
      <AiControls />
      <ProposalSending />
      <RecentRuns workflows={workflows.data} />
      <Section title="What the CRM uses" description="Open a list to read every step and message in full.">
        <Library title="Workflow steps" query={workflows} testId="workflow-list" emptyTestId="text-workflows-empty" empty="No workflows yet. Create one under Workflow automation.">{(row) => <WorkflowRow key={row.id} workflow={row} />}</Library>
        <Library title="Saved messages" query={templates} testId="template-list" emptyTestId="text-templates-empty" empty="No saved messages yet. They appear here once added in GoHighLevel settings.">{(row) => <TemplateRow key={row.id} template={row} />}</Library>
        <Library title="Sales packets" query={packets} testId="packet-list" emptyTestId="text-packets-empty" empty="No sales packets yet. A packet is a set of pages matched to a merchant's offer or industry.">{(row) => <PacketRow key={row.id} packet={row} />}</Library>
      </Section>
    </CrmPage>
  );
}
