import {useEffect,useRef} from 'react';
import {plainTaskText,taskTextLinks} from '@shared/task-text';
import {useOwnerNames} from '@/hooks/use-owner-names';
import {workOwner} from '@/lib/unassigned-work';
import {WorkTrashAction} from '@/components/crm/WorkTrashPanel';
import {OperationsTaskContext} from "@/components/crm/OperationsTaskContext";
import {statementReviewProgress} from '@shared/statement-review-progress';
import {TaskRecordedRelationships} from './TaskRecordedRelationships';
import {OwnershipReviewRequest} from "@/components/work/OwnershipReviewRequest";
import { Link, useLocation, useSearch } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Pencil, X } from "lucide-react";
import type { Task } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isOverdueTask } from "@/lib/crm-destination-state";
import { taskActionVerb, taskRelatedLinks } from "@/lib/task-presentation";
import { formatBusinessDateTime } from "@shared/business-time";
import { useAuth } from "@/hooks/use-auth";
import { ANALYSIS_LABEL } from "@shared/statement-chain-state";
import { parseTaskEvidence, safeWorkReturn, taskEvidenceActions, withWorkReturn, taskEvidenceNotice, type TaskEvidence } from "@shared/task-evidence";

/** "name (12.3 KB)" without ever showing a size the server did not record. */
function fileSizeLabel(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "size not recorded";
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
        The website request for this task could not be read. Nothing is guessed.{" "}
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
      <p data-testid="task-typed-source"><span className="text-muted-foreground">Source: </span>{evidence.typedSource&&evidence.typedSource.kind!=="unrecorded"?evidence.typedSource.label:"Not recorded (needs review)"}</p>
      {evidence.request && (
        <p data-testid="task-evidence-request">
          <span className="text-muted-foreground">Website request: </span>
          <span className="tabular-nums">reference {evidence.request.shortRef}</span>
        </p>
      )}
      {file&&<p data-testid="statement-review-progress"><span className="text-muted-foreground">Statement: </span>{statementReviewProgress(file).label} · Analyst: {file.review.analystName||"Not assigned"}</p>}
      {file && file.state === "retained" && (
        <p data-testid="task-evidence-file">
          <span className="text-muted-foreground">Retained file: </span>
          <span className="break-all">{file.fileName ?? "File name not recorded"}</span>
          <span className="text-muted-foreground"> · {fileSizeLabel(file.fileSize)}</span>
          {file.analysis && <span className="block text-muted-foreground" data-testid="task-evidence-analysis">{ANALYSIS_LABEL[file.analysis]}</span>}
        </p>
      )}
      {file?.state==="retained" && file.documentId && file.review.state==="none" &&
        (user?.role==="admin"||user?.role==="manager") && <div>
          <Button variant="outline" disabled={review.isPending||query.isFetching}
            onClick={()=>review.mutate(file.documentId!)}>Send to analyst queue</Button>
          {review.isError&&<p role="alert">Review could not be confirmed. Refresh the file status before retrying.</p>}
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
function TaskLinks({ task, workReturn }: { task: Task; workReturn: string | null }) {
  const evidence = useTaskEvidence(task.id);
  const links = taskRelatedLinks(task), written = taskTextLinks(task.description);
  const none = links.length === 0 && written.length === 0;
  if (none && (!evidence.data || evidence.data.state !== "none_recorded")) return null;
  const style = "text-blue-600 hover:underline dark:text-blue-400 inline-flex items-center min-h-11 lg:min-h-0";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-testid="selected-task-links">
      {none && <span className="text-muted-foreground">No linked records</span>}
      {links.map(link => (
        <Link key={link.kind} href={link.kind === "contact" ? withWorkReturn(link.href, workReturn) : link.href} className={style} data-testid={`selected-task-link-${link.kind}`}>
          Open {link.label}
        </Link>
      ))}
      {written.map(link => link.internal
        ? <Link key={link.href} href={link.href} className={style} data-testid="selected-task-link-written">{link.label}</Link>
        : <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className={style} data-testid="selected-task-link-written">{link.label}</a>)}
    </div>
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
 * The exact task named by `taskId`, read through the actor-scoped single-task
 * authority. It is independent of the list filters, and an unavailable id shows
 * an honest state rather than the nearest or first task.
 */
export function SelectedTaskPanel({ selection, statusLabel, priorityLabel, onClear, onEdit, onAdvance, busy }: {
  selection: SelectedTaskRead;
  statusLabel: (status: string | null) => string;
  priorityLabel: (priority: string | null) => string;
  onClear: () => void;
  onEdit: (task: Task) => void;
  onAdvance: (task: Task) => void;
  busy: boolean;
}) {
  const [pathname] = useLocation();
  const search = useSearch();
  // The Work list the operator is on (filters included), offered back from the request/review it opens. Validated: any
  // other address is dropped rather than carried.
  const workReturn = safeWorkReturn(`${pathname}${search ? `?${search}` : ""}`);
  const staffName = useOwnerNames();
  const top = useRef<HTMLElement>(null);
  const shown = selection.data?.id;
  // Opening a row far down the list brings the task into view instead of leaving it above the screen.
  useEffect(() => { if (shown) top.current?.scrollIntoView?.({ block: "nearest" }); }, [shown]);
  if (!selection.invalid && selection.id === null) return null;

  const clear = (
    <Button size="sm" variant="ghost" className="gap-1 min-h-11 lg:min-h-0" onClick={onClear} data-testid="button-clear-selected-task">
      <X className="w-3 h-3" /> Close
    </Button>
  );

  if (selection.invalid) {
    return (
      <section role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:bg-amber-950/30" data-testid="selected-task-invalid">
        <p className="font-medium">This task link is not valid, so no task is selected.</p>
        <div className="mt-2">{clear}</div>
      </section>
    );
  }

  if (selection.isLoading) {
    return <div role="status" className="rounded-md border p-4 text-sm text-muted-foreground" data-testid="selected-task-loading">Loading task…</div>;
  }

  if (selection.isError || !selection.data) {
    const message = selection.error instanceof Error ? selection.error.message : "";
    const unavailable = /^(403|404):/.test(message);
    return (
      <section role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:bg-amber-950/30" data-testid="selected-task-unavailable">
        <p className="font-medium">
          {unavailable
            ? "This task was not found, or you do not have access to it."
            : "This task could not be loaded."}
        </p>
        <p className="mt-1 text-muted-foreground">{unavailable?<>This task may have been deleted or reassigned. <Link className="underline" href="/dashboard/trash?section=work">Check your Trash</Link></>:"Try loading this task again."}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {!unavailable && <Button size="sm" variant="outline" className="min-h-11 lg:min-h-0" onClick={() => selection.refetch()} data-testid="button-retry-selected-task">Retry</Button>}
          {clear}
        </div>
      </section>
    );
  }

  const task = selection.data;
  const action = taskActionVerb(task.status);
  const overdue = isOverdueTask(task, new Date());
  const description = plainTaskText(task.description), owner = workOwner(task);
  return (
    <section ref={top} aria-label={`Task: ${task.title || "Untitled task"}`} className="scroll-mt-20 rounded-md border border-blue-300 bg-blue-50/40 p-4 space-y-3 dark:bg-blue-950/20" data-testid="selected-task-panel" data-task-id={task.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold break-words" data-testid="selected-task-title">{task.title || "Untitled task"}</h3>
        </div>
        {clear}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="outline" data-testid="selected-task-status">{statusLabel(task.status)}</Badge>
        <Badge variant="secondary">{priorityLabel(task.priority)}</Badge>
        {overdue && <Badge variant="destructive" data-testid="selected-task-overdue">Overdue</Badge>}
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div><dt className="inline text-muted-foreground">Due: </dt><dd className="inline" data-testid="selected-task-due">{task.dueDate ? formatBusinessDateTime(task.dueDate, { invalid: "Invalid due date" }) : "Not recorded"}</dd></div>
        <div><dt className="inline text-muted-foreground">Owner: </dt><dd className="inline" data-testid="selected-task-owner">{owner ? staffName(owner) : "Unassigned"}</dd></div>
      </dl>
      {description && <p className="max-w-[75ch] text-sm whitespace-pre-wrap break-words" data-testid="selected-task-description">{description}</p>}
      <TaskLinks key={"links:"+task.id} task={task} workReturn={workReturn} />
      <TaskRecordedRelationships key={task.id} taskId={task.id}/><OperationsTaskContext key={"operations:"+task.id} taskId={task.id} linkedOnly/>
      <TaskEvidenceSection taskId={task.id} workReturn={workReturn} />
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {action && (
          <Button size="sm" variant="outline" className="gap-1 min-h-11 lg:min-h-0" disabled={busy} onClick={() => onAdvance(task)} data-testid="button-selected-task-advance">
            <ArrowRight className="w-3 h-3" /> {action.verb}
          </Button>
        )}
        <Button size="sm" variant="outline" className="gap-1 min-h-11 lg:min-h-0" onClick={() => onEdit(task)} data-testid="button-selected-task-edit">
          <Pencil className="w-3 h-3" /> Edit task
        </Button>
        {!owner && ["open","in_progress"].includes(task.authorityState??"")&&<OwnershipReviewRequest key={task.id+"."+task.authorityFence} taskId={task.id} expectedFence={task.authorityFence}/>}
        <span className="ml-auto"><WorkTrashAction kind="task" items={()=>[task]}/></span>
      </div>
    </section>
  );
}
