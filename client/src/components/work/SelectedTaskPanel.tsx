import {useEffect,useRef,type ReactNode} from 'react';
import Comments from '@/components/Comments';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useIsMobile} from '@/hooks/use-mobile';
import {formatPhone,formatBusinessDate} from '@shared/crm-format';
import {taskNextStep} from '@shared/task-next-step';
import {plainTaskText,taskTextLinks} from '@shared/task-text';
import {recordedEmail} from '@/lib/record-text';
import {useOwnerNames} from '@/hooks/use-owner-names';
import {workOwner} from '@/lib/unassigned-work';
import {contactReach,reachReasons,type ContactReach,type ReachFacts} from '@shared/contact-reach';
import {WorkTrashAction} from '@/components/crm/WorkTrashPanel';
import {OperationsTaskContext} from "@/components/crm/OperationsTaskContext";
import {statementReviewProgress} from '@shared/statement-review-progress';
import {TaskRecordedRelationships} from './TaskRecordedRelationships';
import {OwnershipReviewRequest} from "@/components/work/OwnershipReviewRequest";
import { Link, useLocation, useSearch } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock, Check, Mail, Pencil, Phone, Play, Plus, RotateCcw } from "lucide-react";
import type { Task } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isOverdueTask } from "@/lib/crm-destination-state";
import { taskActionVerb, taskRelatedLinks } from "@/lib/task-presentation";
import { formatBusinessDateTime } from "@shared/business-time";
import { useAuth } from "@/hooks/use-auth";
import { ANALYSIS_LABEL } from "@shared/statement-chain-state";
import { parseTaskEvidence, safeWorkReturn, taskEvidenceActions, withWorkReturn, taskEvidenceNotice, type TaskEvidence } from "@shared/task-evidence";

/** Null when the server did not record a size, so nothing is shown or guessed. */
function fileSizeLabel(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The website request (and retained file) recorded against ONE task. Read separately from the task so a failed or slow
 * evidence read never hides the task, and keyed by actor so a previous actor's evidence is never reused. Links appear
 * only for recorded identities; every held, missing, ambiguous or restricted state says so in words.
 */
function useTaskEvidence(taskId: number) {
  const { user } = useAuth();
  return useQuery<TaskEvidence>({
    queryKey: ["/api/tasks", "evidence", taskId, user?.id, user?.accountVersion],
    enabled: !!user?.id, staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/tasks/${taskId}/evidence`, { credentials: "include", signal });
      if (!response.ok) throw new Error(`${response.status}: Task request evidence unavailable`);
      const parsed = parseTaskEvidence(await response.json(), taskId);
      if (!parsed) throw new Error("Task request evidence shape unavailable");
      return parsed;
    },
  });
}

export function TaskEvidenceSection({ taskId, workReturn }: { taskId: number; workReturn: string | null }) {
  const { user } = useAuth();
  const query = useTaskEvidence(taskId);
  const review=useMutation({
    mutationFn:async(documentId:number)=>{
      const response=await apiRequest("POST","/api/statement-reviews",{
        documentId,createCommandKey:`intake-statement-document:${documentId}`,
      });
      return response.json();
    },
    onSuccess:async()=>{await query.refetch()},
  });
  if (query.isLoading) {
    return <p role="status" className="text-sm text-muted-foreground" data-testid="task-evidence-loading">Looking up the website request for this task…</p>;
  }
  if (query.isError || !query.data) {
    return (
      <p role="status" className="text-sm text-amber-700 dark:text-amber-400" data-testid="task-evidence-unavailable">
        The website request for this task could not be loaded.{" "}
        <button type="button" className="underline min-h-11 lg:min-h-0" onClick={() => void query.refetch()} data-testid="button-retry-task-evidence">Retry</button>
      </p>
    );
  }
  const evidence = query.data;
  const actions = taskEvidenceActions(evidence, workReturn);
  const notice = taskEvidenceNotice(evidence);
  const file = evidence.file;
  return (
    <div className="space-y-2 text-sm" data-testid="task-evidence" data-evidence-state={evidence.state}>
      {file&&<p data-testid="statement-review-progress"><span className="text-muted-foreground">Statement: </span>{statementReviewProgress(file).label}{file.review.state==="present"&&<><span className="text-muted-foreground"> Analyst: </span>{file.review.analystName||"Not assigned"}</>}</p>}
      {file && file.state === "retained" && (
        <p data-testid="task-evidence-file">
          <span className="text-muted-foreground">File: </span>
          <span className="break-all">{file.fileName ?? "File name not recorded"}</span>
          {fileSizeLabel(file.fileSize) && <span className="text-muted-foreground"> ({fileSizeLabel(file.fileSize)})</span>}
          {/* Held and not recorded are the normal case: the statement line above already says a person reviews it. */}
          {file.analysis && file.analysis !== "held" && file.analysis !== "not_recorded" && <span className="block text-muted-foreground" data-testid="task-evidence-analysis">{ANALYSIS_LABEL[file.analysis]}</span>}
        </p>
      )}
      {file?.state==="retained" && file.documentId && file.review.state==="none" &&
        (user?.role==="admin"||user?.role==="manager") && <div>
          <Button variant="outline" disabled={review.isPending||query.isFetching}
            onClick={()=>review.mutate(file.documentId!)}>Add to review queue</Button>
          {review.isError&&<p role="alert">Review could not be confirmed. Reload the task before trying again.</p>}
        </div>}
      {actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-3" data-testid="task-evidence-actions">
          {actions.map(action => (
            <Link key={action.kind} href={action.href} className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" data-testid={`task-evidence-action-${action.kind}`}>
              {action.label}
            </Link>
          ))}
        </div>
      )}
      {notice && <p className="text-muted-foreground" data-testid="task-evidence-notice">{notice}</p>}
    </div>
  );
}

/**
 * Links to what the task is about: recorded records plus any page written into its text. "No linked records" is only said
 * once the request lookup has also answered with nothing, so it never sits beside a working request link.
 */
function TaskLinks({ task }: { task: Task }) {
  const evidence = useTaskEvidence(task.id);
  // The contact has a card of its own, so only the other records are listed here.
  const links = taskRelatedLinks(task).filter(link => link.kind !== "contact"), written = taskTextLinks(task.description);
  const none = links.length === 0 && written.length === 0;
  if (none && (task.contactId || !evidence.data || evidence.data.state !== "none_recorded")) return null;
  const style = "text-blue-600 hover:underline dark:text-blue-400 inline-flex items-center min-h-11 lg:min-h-0";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-testid="selected-task-links">
      {none && <span className="text-muted-foreground">No linked records</span>}
      {links.map(link => (
        <Link key={link.kind} href={link.href} className={style} data-testid={`selected-task-link-${link.kind}`}>
          {link.label === "View deal" ? "Open deal" : `Open ${link.label}`}
        </Link>
      ))}
      {written.map(link => link.internal
        ? <Link key={link.href} href={link.href} className={style} data-testid="selected-task-link-written">{link.label}</Link>
        : <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className={style} data-testid="selected-task-link-written">{link.label}</a>)}
    </div>
  );
}

type PersonFacts = { name: string | null; business: string | null; phone: string | null; email: string | null; contactId: number | null; reach: ContactReach };
type ContactFacts = ReachFacts & { id: number; firstName?: string | null; lastName?: string | null; companyName?: string | null; phone?: string | null; email?: string | null };
const clean = (value: string | null | undefined) => value?.trim() || null;

/** Who the task is about: the linked contact first, then the details the person typed into the website form. */
function usePerson(task: Task, evidence: TaskEvidence | undefined) {
  const contactId = task.contactId ?? evidence?.request?.contactId ?? null;
  const read = useCrmQuery<ContactFacts>({ queryKey: [`/api/contacts/${contactId}`], enabled: contactId !== null, retry: false });
  const contact = contactId !== null && read.data?.id === contactId ? read.data : null, asked = evidence?.request?.person;
  const person: PersonFacts = {
    name: clean([contact?.firstName, contact?.lastName].filter(Boolean).join(" ")) ?? asked?.contactName ?? null,
    business: clean(contact?.companyName) ?? asked?.businessName ?? null,
    phone: clean(contact?.phone) ?? asked?.phone ?? null,
    email: recordedEmail(clean(contact?.email)) ?? recordedEmail(asked?.email) ?? null,
    contactId, reach: contactReach(contact ?? {}),
  };
  // Without the contact record nobody knows whether this person asked to be left alone, so nothing offers a call or an email.
  return { person, loading: contactId !== null && read.isLoading, unchecked: contactId !== null && !read.isLoading && !contact, known: Boolean(person.name || person.business || person.phone || person.email) };
}

const cardStyle = "rounded-lg border bg-card p-4 space-y-3";
const linkStyle = "inline-flex min-h-11 items-center gap-2 break-all text-blue-700 underline-offset-4 hover:underline dark:text-blue-400 lg:min-h-8";
function Card({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return <section className={cardStyle} aria-label={title} data-testid={testId}><h3 className="text-sm font-semibold">{title}</h3>{children}</section>;
}
function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return <div className="flex items-baseline justify-between gap-4 py-1.5"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium" data-testid={testId}>{children}</dd></div>;
}

function PersonCard({ person, loading, unchecked, known, workReturn }: { person: PersonFacts; loading: boolean; unchecked: boolean; known: boolean; workReturn: string | null }) {
  if (!known && !loading) return null;
  const { call, email } = person.reach, stopped = call?.refused && email?.refused, reasons = reachReasons(person.reach);
  return (
    <Card title="Contact" testId="task-person">
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading…</p> : <div className="text-sm">
        <p className="text-base font-semibold break-words">{person.name ?? person.business}</p>
        {person.name && person.business && <p className="break-words text-muted-foreground">{person.business}</p>}
        {unchecked && <p role="alert" className="mt-2 text-amber-800 dark:text-amber-300" data-testid="task-contact-unchecked">We could not check whether this person can be contacted. Open the contact before you call or email.</p>}
        {stopped ? <p className="mt-2 font-medium text-destructive" data-testid="task-do-not-contact">Do not contact</p> : <div className="mt-2 flex flex-col items-start">
          {reasons.length > 0 && <p className="font-medium text-destructive" data-testid="task-contact-stops">{reasons.join(". ")}</p>}
          {person.phone ? unchecked || call ? <p className="py-1">{formatPhone(person.phone)}</p> : <a className={linkStyle} href={`tel:${person.phone.replace(/[^+\d]/g, "")}`} data-testid="task-person-phone"><Phone className="h-4 w-4 shrink-0" aria-hidden="true" />{formatPhone(person.phone)}</a> : <p className="py-1 text-muted-foreground">No phone number</p>}
          {person.email ? unchecked || email ? <p className="break-all py-1">{person.email}</p> : <a className={linkStyle} href={`mailto:${encodeURIComponent(person.email).replace(/%40/g, "@")}`} data-testid="task-person-email"><Mail className="h-4 w-4 shrink-0" aria-hidden="true" />{person.email}</a> : <p className="py-1 text-muted-foreground">No email</p>}
        </div>}
        {person.contactId !== null && <Link href={withWorkReturn(`/dashboard/contacts/${person.contactId}`, workReturn)} className={`${linkStyle} mt-1 font-medium`} data-testid="selected-task-link-contact">Open contact</Link>}
      </div>}
    </Card>
  );
}

/** What the person wrote on the form. Their name, business and phone already head the page, so they are not repeated here. */
function RequestCard({ evidence }: { evidence: TaskEvidence }) {
  const answers = (evidence.request?.answers ?? []).filter(answer => !["Requester", "Business", "Phone"].includes(answer.label));
  if (!evidence.request?.answers) return null;
  const message = answers.find(answer => answer.label === "Original message"), rest = answers.filter(answer => answer !== message);
  return (
    <Card title="What they asked for" testId="task-request-answers">
      {message && <p className="max-w-[70ch] whitespace-pre-wrap break-words text-base">{message.value}</p>}
      {rest.length > 0 && <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">{rest.map(answer => <div key={answer.label} className="min-w-0"><dt className="text-muted-foreground">{answer.label.replace(" (estimate)", "")}</dt><dd className="break-words font-medium">{answer.value}</dd></div>)}</dl>}
      {!answers.length && <p className="text-sm text-muted-foreground">They did not add a message.</p>}
      <p className="text-sm text-muted-foreground">Sent {formatBusinessDateTime(evidence.request.createdAt)}</p>
    </Card>
  );
}

export type SelectedTaskRead = {
  id: number | null;
  invalid: boolean;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  data?: Task;
  refetch: () => unknown;
};

/**
 * One task as its own page, read through the actor-scoped single-task authority. It is independent of the list filters, and an
 * unavailable id shows an honest state rather than the nearest or first task.
 */
export function SelectedTaskPanel({ selection, statusLabel, priorityLabel, onClear, onEdit, onAdvance, onStatus, onClaim, onFollowUp, otherTasks = [], taskHref, busy }: {
  selection: SelectedTaskRead;
  statusLabel: (status: string | null) => string;
  priorityLabel: (priority: string | null) => string;
  onClear: () => void;
  onEdit: (task: Task) => void;
  onAdvance: (task: Task) => void;
  /** Finish a task that was never marked as started, or put a finished one back to work. */
  onStatus?: (task: Task, status: "pending" | "completed") => void;
  onClaim?: (task: Task) => void;
  onFollowUp?: (task: Task) => void;
  /** Open tasks this person can already see, used to list what else is waiting for the same contact. */
  otherTasks?: Task[];
  taskHref?: (id: number) => string;
  busy: boolean;
}) {
  const [pathname] = useLocation();
  const search = useSearch();
  // The Work list the operator is on (filters included), offered back from the request/review it opens. Validated: any
  // other address is dropped rather than carried.
  const workReturn = safeWorkReturn(`${pathname}${search ? `?${search}` : ""}`);
  const top = useRef<HTMLDivElement>(null);
  const shown = selection.id;
  useEffect(() => { if (shown !== null) top.current?.scrollIntoView?.({ block: "start" }); }, [shown]);
  if (!selection.invalid && selection.id === null) return null;

  const task = selection.data;
  const message = selection.error instanceof Error ? selection.error.message : "";
  const unavailable = /^(403|404):/.test(message);
  return (
    <div ref={top} className="scroll-mt-24 space-y-4">
      <Button variant="ghost" className="min-h-11 gap-2 border-0 px-0 hover:bg-transparent hover:underline text-muted-foreground lg:min-h-9" onClick={onClear} data-testid="button-clear-selected-task">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to tasks
      </Button>
      {selection.invalid ? (
        <section role="alert" className="rounded-lg border p-4 text-sm" data-testid="selected-task-invalid">
          <p className="font-medium">This task link is not valid, so no task is open.</p>
        </section>
      ) : selection.isLoading ? (
        <div role="status" className="rounded-lg border p-4 text-sm text-muted-foreground" data-testid="selected-task-loading">Loading task…</div>
      ) : selection.isError || !task ? (
        <section role="alert" className="rounded-lg border p-4 text-sm" data-testid="selected-task-unavailable">
          <p className="font-medium">{unavailable ? "This task was not found, or you do not have access to it." : "This task could not be loaded."}</p>
          <p className="mt-1 text-muted-foreground">{unavailable?<>This task may have been deleted or reassigned. <Link className="underline" href="/dashboard/trash?section=work">Check your Trash</Link></>:"Try loading this task again."}</p>
          {!unavailable && <Button size="sm" variant="outline" className="mt-3 min-h-11 lg:min-h-0" onClick={() => selection.refetch()} data-testid="button-retry-selected-task">Retry</Button>}
        </section>
      ) : <TaskRecord key={task.id} {...{ task, statusLabel, priorityLabel, onClear, onEdit, onAdvance, onStatus, onClaim, onFollowUp, otherTasks, taskHref, busy, workReturn }} />}
    </div>
  );
}

function TaskRecord({ task, statusLabel, priorityLabel, onClear, onEdit, onAdvance, onStatus, onClaim, onFollowUp, otherTasks, taskHref, busy, workReturn }: {
  task: Task; statusLabel: (status: string | null) => string; priorityLabel: (priority: string | null) => string; onClear: () => void; onEdit: (task: Task) => void;
  onAdvance: (task: Task) => void; onStatus?: (task: Task, status: "pending" | "completed") => void; onClaim?: (task: Task) => void; onFollowUp?: (task: Task) => void; otherTasks: Task[]; taskHref?: (id: number) => string; busy: boolean; workReturn: string | null;
}) {
  const staffName = useOwnerNames(), phone = useIsMobile(), heading = useRef<HTMLHeadingElement>(null);
  // The row or link that opened this is gone from the page, so a keyboard or screen reader starts at the task's own title.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  // Starting or finishing the task swaps the button that was pressed, which drops the keyboard to the top of the page. It goes to the next button instead.
  const actions = useRef<HTMLDivElement>(null), lastStatus = useRef(task.status);
  useEffect(() => {
    if (busy || lastStatus.current === task.status) return;
    lastStatus.current = task.status;
    const lost = !document.activeElement || document.activeElement === document.body || actions.current?.contains(document.activeElement);
    if (lost) (actions.current?.querySelector<HTMLElement>("button:not(:disabled)") ?? heading.current)?.focus({ preventScroll: true });
  }, [task.status, busy]);
  const evidence = useTaskEvidence(task.id);
  const { person, loading, unchecked, known } = usePerson(task, evidence.data);
  const action = taskActionVerb(task.status), overdue = isOverdueTask(task, new Date()), owner = workOwner(task);
  const next = taskNextStep({ status: task.status, evidence: evidence.data ?? null, phone: person.phone, email: person.email, reach: person.reach });
  // Some tasks hold only the address of the page to review.
  const page = taskTextLinks(task.description).find(link => link.internal);
  // The website writes a one-line summary into the task. Once the full submission is shown, repeating it adds nothing.
  const fromWebsite = /^Inbound [a-z_]+ request\b/.test(task.description?.trim() ?? ""), summaryOnly = fromWebsite && Boolean(evidence.data?.request?.answers);
  const description = summaryOnly || evidence.isLoading && /^Inbound /.test(task.description ?? "") ? null : plainTaskText(task.description);
  // That summary carries a reference number and form details, so it is never offered as the instruction itself.
  const reading = evidence.isLoading || loading, canCall = Boolean(person.phone) && !person.reach.call, canEmail = Boolean(person.email) && !person.reach.email;
  const step = reading ? null : unchecked && task.status !== "completed" && task.status !== "cancelled" ? "Open the contact and check that they can be contacted before you do anything else."
    : next ?? (fromWebsite ? `${canCall && canEmail ? "Call or email" : canCall ? "Call" : canEmail ? "Email" : "Contact"} them about their website request.` : description ?? (page ? `Choose ${page.label} to see what needs doing.` : null));
  const more = task.contactId ? otherTasks.filter(other => other.id !== task.id && other.contactId === task.contactId && (other.status === "pending" || other.status === "in_progress")).slice(0, 5) : [];
  return (
    <article aria-label={`Task: ${task.title || "Untitled task"}`} className="space-y-4" data-testid="selected-task-panel" data-task-id={task.id}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-3xl">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold leading-tight break-words outline-none lg:text-2xl" data-testid="selected-task-title">{task.title || "Untitled task"}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline" data-testid="selected-task-status">{statusLabel(task.status)}</Badge>
            {task.priority && !["Normal", "Low"].includes(priorityLabel(task.priority)) && <Badge variant="secondary">{priorityLabel(task.priority)} priority</Badge>}
            {overdue && <Badge variant="destructive" data-testid="selected-task-overdue">Overdue</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11 gap-2 lg:min-h-9" onClick={() => onEdit(task)} data-testid="button-selected-task-edit"><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>
          <WorkTrashAction kind="task" label="Delete" items={() => [task]} onComplete={onClear} />
        </div>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <section className="space-y-4 rounded-lg border-l-4 border-l-primary border bg-card p-4" aria-label="Next step" data-testid="task-next-step">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">Next step</h3>
              <p className="max-w-[65ch] text-base" data-testid="task-next-step-text">{step ?? (reading ? "Loading…" : "No details were added to this task. Choose Edit to add what needs doing.")}</p>
              <p className={`flex items-center gap-2 pt-1 text-sm ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{task.dueDate ? <>{overdue ? "Was due" : "Due"} <span data-testid="selected-task-due">{formatBusinessDateTime(task.dueDate, { invalid: "Invalid due date" })}</span></> : <span data-testid="selected-task-due">No follow-up date set</span>}</span>
              </p>
            </div>
            <div ref={actions} className="flex flex-wrap gap-2">
              {action && <Button className="min-h-11 gap-2 lg:min-h-9" disabled={busy} onClick={() => onAdvance(task)} data-testid="button-selected-task-advance">{action.next === "completed" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}{action.verb}</Button>}
              {onStatus && task.status === "pending" && <Button variant="outline" className="min-h-11 gap-2 lg:min-h-9" disabled={busy} onClick={() => onStatus(task, "completed")} data-testid="button-selected-task-complete"><Check className="h-4 w-4" aria-hidden="true" />Mark complete</Button>}
              {onStatus && (task.status === "completed" || task.status === "cancelled") && <Button variant="outline" className="min-h-11 gap-2 lg:min-h-9" disabled={busy} onClick={() => onStatus(task, "pending")} data-testid="button-selected-task-reopen"><RotateCcw className="h-4 w-4" aria-hidden="true" />Reopen task</Button>}
              {onFollowUp && <Button variant="outline" className="min-h-11 gap-2 lg:min-h-9" onClick={() => onFollowUp(task)} data-testid="button-selected-task-follow-up"><Plus className="h-4 w-4" aria-hidden="true" />Add follow-up</Button>}
            </div>
          </section>
          {phone && <PersonCard {...{ person, loading, unchecked, known, workReturn }} />}
          {evidence.data && <RequestCard evidence={evidence.data} />}
          {description && step !== description && <Card title="Notes"><p className="max-w-[70ch] whitespace-pre-wrap break-words text-sm" data-testid="selected-task-description">{description}</p></Card>}
          <OperationsTaskContext key={"operations:"+task.id} taskId={task.id} linkedOnly/>
          <section className={cardStyle}><Comments entityType="task" entityId={task.id} /></section>
        </div>

        <aside className="min-w-0 space-y-4">
          {!phone && <PersonCard {...{ person, loading, unchecked, known, workReturn }} />}
          <Card title="Details">
            <dl className="divide-y text-sm">
              <Fact label="Owner" testId="selected-task-owner">{owner ? staffName(owner) : <span className="text-amber-800 dark:text-amber-300">Unassigned</span>}</Fact>
              <Fact label="Priority">{priorityLabel(task.priority)}</Fact>
              {task.createdAt && <Fact label="Added">{formatBusinessDate(task.createdAt)}</Fact>}
            </dl>
            {!owner && action && <div className="flex flex-wrap gap-2">
              {onClaim && <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" disabled={busy} onClick={() => onClaim(task)} data-testid="button-selected-task-claim">Assign to me</Button>}
              {["open","in_progress"].includes(task.authorityState??"")&&<OwnershipReviewRequest key={task.id+"."+task.authorityFence} taskId={task.id} expectedFence={task.authorityFence}/>}
            </div>}
            <TaskRecordedRelationships taskId={task.id}/>
            <TaskLinks task={task} />
            <TaskEvidenceSection taskId={task.id} workReturn={workReturn} />
          </Card>
          {more.length > 0 && <Card title="Also open for this contact" testId="task-more-for-contact">
            <ul className="divide-y text-sm">{more.map(other => <li key={other.id} className="py-2"><Link href={taskHref?.(other.id) ?? `/dashboard/tasks-appointments?tab=tasks&taskId=${other.id}`} className="font-medium underline-offset-4 hover:underline">{other.title}</Link><p className="text-muted-foreground">{other.dueDate ? `Due ${formatBusinessDate(other.dueDate)}` : "No follow-up date set"}</p></li>)}</ul>
          </Card>}
        </aside>
      </div>
    </article>
  );
}
