import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import type { CollateralPacket, Workflow as WorkflowType, MessageTemplate } from "@shared/schema";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { WorkflowSmsStepEditor, type WorkflowSmsStepTarget } from "@/components/dashboard/WorkflowSmsStepEditor";
import { WorkflowEmailStepEditor, type WorkflowEmailStepTarget } from "@/components/dashboard/WorkflowEmailStepEditor";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { workflowDisplayName, workflowTriggerLabel } from "@/lib/automation-labels";
import { countText, plainLabel } from "@/lib/plain-label";

export function Section({ title, description, action, children }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section className="space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="text-sm text-muted-foreground">{description}</p>}</div>
      {action}
    </div>
    {children}
  </section>;
}

const ACTION_LABELS: Record<string, string> = {
  send_ghl_email: "Send an email", send_ghl_sms: "Send a text message", send_packet: "Send a sales packet", create_task: "Create a task",
  send_notification: "Notify staff", update_deal: "Update the deal", update_contact_tags: "Change contact tags", generate_proposal: "Prepare a proposal",
  request_review: "Ask for a review", create_audit_log: "Write to the audit log", wait: "Wait",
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
  const target = (stepIndex: number) => ({ workflowId: workflow.id, workflowName: workflowDisplayName(workflow.name), workflowVersion: workflow.version, workflowEnabled: workflow.enabled, stepIndex });
  return <Expandable testId={`card-workflow-${workflow.id}`} toggleTestId={`button-expand-workflow-${workflow.id}`} title={workflowDisplayName(workflow.name)}
    note={`${workflow.retiredAt ? "Retired" : workflow.enabled ? "On" : "Paused"}. ${workflowTriggerLabel(workflow.triggerType)}${config?.toStage ? `, to ${config.toStage}` : ""}. ${plural(actions.length, "step")}.`}>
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
  const names = new Map((workflows ?? []).map((workflow) => [workflow.id, workflowDisplayName(workflow.name)]));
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

/** One closed list. Its count shows a dash until it is known, so a failed read never looks like an empty list. */
function Library<T>({ title, query, testId, empty, emptyTestId, children }: { title: string; query: { data?: T[]; isLoading: boolean; isError: boolean; refetch: () => unknown }; testId: string; empty: string; emptyTestId: string; children: (row: T) => ReactNode }) {
  return <TechnicalSection title={`${title} (${countText(query.isError ? null : query.data?.length)})`} testId={testId}>
    {query.isLoading ? <CrmDataState state="loading" /> : query.isError ? <CrmDataState state="unavailable" message="This list could not be read. Try again." onRetry={() => void query.refetch()} />
      : !query.data?.length ? <p className="text-sm text-muted-foreground" data-testid={emptyTestId}>{empty}</p>
      : <ul className="-mx-4 -my-4 divide-y">{query.data.map(children)}</ul>}
  </TechnicalSection>;
}

/** The latest runs, and the exact steps and messages the automations use. */
export function AutomationHistory({ workflows }: { workflows: { data?: WorkflowType[]; isLoading: boolean; isError: boolean; refetch: () => unknown } }) {
  const packets = useCrmQuery<CollateralPacket[]>({ queryKey: ["/api/collateral-packets"] });
  const templates = useCrmQuery<MessageTemplate[]>({ queryKey: ["/api/message-templates"] });
  return <>
    <RecentRuns workflows={workflows.data} />
    <Section title="What the automations use" description="Open a list to read every step and message in full.">
      <Library title="Workflow steps" query={workflows} testId="workflow-list" emptyTestId="text-workflows-empty" empty="No workflows yet.">{(row) => <WorkflowRow key={row.id} workflow={row} />}</Library>
      <Library title="Saved messages" query={templates} testId="template-list" emptyTestId="text-templates-empty" empty="No saved messages yet. They appear here once added in GoHighLevel settings.">{(row) => <TemplateRow key={row.id} template={row} />}</Library>
      <Library title="Sales packets" query={packets} testId="packet-list" emptyTestId="text-packets-empty" empty="No sales packets yet. A packet is a set of pages matched to a merchant's offer or industry.">{(row) => <PacketRow key={row.id} packet={row} />}</Library>
    </Section>
  </>;
}
