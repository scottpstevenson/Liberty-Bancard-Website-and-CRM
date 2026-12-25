import { useState, useRef, useEffect } from "react";
import { protectedScope } from "@/lib/queryClient";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOfflineQueue, WORK_ACKNOWLEDGED_EVENT } from "@/hooks/use-offline-queue";
import { CheckSquare, Plus, Loader2, AlertTriangle, Clock } from "lucide-react";
import { CompleteButton, MobileHeader } from "./mobile-parts";
import { useStaffNames } from "@/hooks/use-staff-names";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Task } from "@shared/schema";
import { useWorkCommands, invalidateWorkFacts } from "@/hooks/use-work-commands";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { decodeTaskRows, isPendingTask, taskPresentationState } from "@/lib/task-source";
import { Link } from "wouter";
import { taskRelatedLinks } from "@/lib/task-presentation";
import { plainTaskText, taskTextLinks } from "@shared/task-text";
import { isDueBusinessToday, formatBusinessDateTime, businessZoneNote, businessZoneAbbreviation, businessInputToInstant } from "@shared/business-time";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const linkStyle = "inline-flex min-h-11 items-center text-xs font-medium text-blue-700 underline dark:text-blue-400";

function isOverdue(task: Task): boolean {
  if (!task.dueDate || !isPendingTask(task)) return false;
  return new Date() > new Date(task.dueDate);
}

// "Today" is the business day (America/New_York), the same day desktop Work and the briefing use.
function isToday(dateStr: string | null | undefined): boolean {
  return isDueBusinessToday(dateStr);
}

function formatDue(dateStr: string | null | undefined, pending: boolean): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return `${pending && d < new Date() ? "Overdue" : "Due"} ${formatBusinessDateTime(d)}`;
}

const PRIORITY_LABEL: Record<string, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
const TASK_STATE_LABEL = { open: "Open", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" } as const;

const PRIORITY_OPTIONS = ["normal", "high", "urgent"] as const;

export default function MobileTasks() {
  const workCommands = useWorkCommands("task");
  const { user } = useAuth();
  const staffName = useStaffNames();
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [filter, setFilter] = useState<"today" | "all" | "completed" | "cancelled">("today");
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [newDueDate, setNewDueDate] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const addButtonRef = useRef<HTMLButtonElement>(null);

  const { data: tasks, isLoading, isError, refetch } = useQuery<Task[]>({
    queryKey: ["/api/tasks"],
    queryFn: async ({ signal }) => decodeTaskRows(await (await apiRequest("GET", "/api/tasks", undefined, undefined, signal)).json()),
    staleTime: 1000 * 30,
  });

  const { executeOrQueue } = useOfflineQueue();
  const [completingIds, setCompletingIds] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const taskCreateCommand = useRef<{ key: string; commandId: string } | null>(null);
  const actorContext=JSON.stringify(protectedScope(user));
  const actorRef=useRef(actorContext);actorRef.current=actorContext;
  useEffect(()=>{
    taskCreateCommand.current=null;setCompletingIds(new Set());setCreating(false);
    setAddOpen(false);setNewTitle("");setNewPriority("normal");setNewDueDate("");setNewDesc("");
  },[actorContext]);
  useEffect(()=>{
    const acknowledged=(event:Event)=>{
      const receipt=(event as CustomEvent).detail;
      if(receipt?.actorId===user?.id && receipt.commandId===taskCreateCommand.current?.commandId)taskCreateCommand.current=null;
    };
    window.addEventListener(WORK_ACKNOWLEDGED_EVENT,acknowledged);
    return ()=>window.removeEventListener(WORK_ACKNOWLEDGED_EVENT,acknowledged);
  },[user?.id]);

  async function completeTask(id: number) {
    const submittedActor=actorContext;
    const task = tasks?.find(t => t.id === id);
    if (!task || !Number.isInteger(task.authorityFence)) {
      return toast({ title: "Task not completed", description: "Reload the page, then try again.", variant: "destructive" });
    }
    setCompletingIds(prev => new Set(prev).add(id));
    try {
      const result = await executeOrQueue("PUT", `/api/tasks/${id}`, workCommands.edit(task, { status: "completed" }), invalidateWorkFacts);
      if(actorRef.current!==submittedActor)return;
      toast({ title: result.ok ? "Task completed" : result.queued ? "Kept on this phone, not saved yet" : "Task not completed",
        description: result.ok ? undefined : result.reason || "Check your connection, then try again.", variant: result.ok || result.queued ? "default" : "destructive" });
    } catch (error) {
      if(actorRef.current!==submittedActor)return;
      toast({ title: "Task not completed", description: (error as Error).message, variant: "destructive" });
    } finally {
      if(actorRef.current===submittedActor)setCompletingIds(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }

  async function createTask(data: { title: string; priority: string; dueDate?: string; description?: string }) {
    const submittedActor=actorContext;
    if (!user?.id) {
      toast({ title: "Task not saved", description: "Your sign-in could not be read. Reload the page, then try again.", variant: "destructive" });
      return;
    }
    const due=data.dueDate ? businessInputToInstant(data.dueDate) : null;
    if(data.dueDate && !due) {
      toast({title:"Task not saved",description:"Choose a valid due date and time.",variant:"destructive"});
      return;
    }
    setCreating(true);
    const body = {
      title: data.title,
      priority: data.priority,
      dueDate: due?.toISOString(),
      description: data.description || undefined,
      status: "pending",
      expectedActorId: user.id,
      expectedAccountVersion:user.accountVersion,
      recordClass: "production",
    };
    const key = JSON.stringify([user.id, body]);
    if (taskCreateCommand.current?.key !== key) taskCreateCommand.current = { key, commandId: crypto.randomUUID() };
    const commandBody = { ...body, commandId: taskCreateCommand.current.commandId };
    try {
      const { ok, queued, reason } = await executeOrQueue("POST", "/api/tasks", commandBody);
      if(actorRef.current!==submittedActor)return;
      if (ok || queued) {
        if (ok) taskCreateCommand.current = null;
        void invalidateWorkFacts();
        setAddOpen(false);
        setNewTitle("");
        setNewPriority("normal");
        setNewDueDate("");
        setNewDesc("");
      }
      toast({ title: ok ? "Task created" : queued ? "Task queued for sync" : "Task not saved",
        description: ok ? undefined : reason || (queued ? "It will be saved when this phone is back online." : "Check your connection, then try again."),
        variant: ok || queued ? "default" : "destructive" });
    } catch (error) {
      if(actorRef.current!==submittedActor)return;
      toast({ title: "Task not saved", description: (error as Error).message, variant: "destructive" });
    } finally {
      if(actorRef.current===submittedActor)setCreating(false);
    }
  }

  const allTasks = tasks || [];
  const todayTasks = allTasks.filter(t => isPendingTask(t) && (isToday(t.dueDate as any) || isOverdue(t)));
  const pendingTasks = allTasks.filter(isPendingTask);
  const completedTasks = allTasks.filter(t => taskPresentationState(t) === "completed");
  const cancelledTasks = allTasks.filter(t => taskPresentationState(t) === "cancelled");

  const displayTasks = filter === "today" ? todayTasks : filter === "completed" ? completedTasks :
    filter === "cancelled" ? cancelledTasks : pendingTasks;

  return (
    <div>
      <MobileHeader title="Tasks" action={
        <Button ref={addButtonRef} type="button" size="icon" className="h-11 w-11" aria-label="New task" data-testid="button-add-task" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" aria-hidden="true" /></Button>}>
        <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Show tasks">
          {([["today", "Due", todayTasks.length], ["all", "Open", pendingTasks.length], ["completed", "Done", completedTasks.length], ["cancelled", "Cancelled", cancelledTasks.length]] as const).map(([key, label, count]) => (
            <button key={key} type="button" data-testid={`filter-${key}`} aria-pressed={filter===key} onClick={() => setFilter(key)}
              className={`min-h-11 rounded-md px-1 text-xs font-medium ${filter === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
              <span className="block text-sm font-semibold tabular-nums">{tasks ? count : "–"}</span>{label}
            </button>
          ))}
        </div>
      </MobileHeader>
      {!isError && !isLoading && <p className="px-4 pt-3 text-xs text-muted-foreground" data-testid="text-task-scope">
        Due means due today or overdue. {businessZoneNote()}
      </p>}

      <div className="py-2">
        {isLoading ? (
          <div className="px-4 space-y-3 py-4" role="status" aria-label="Loading tasks">
            {[1, 2, 3].map(index => <div key={index} className="h-20 animate-pulse rounded-2xl bg-muted" />)}
          </div>
        ) : isError ? (
          <div className="mx-4 my-8 rounded-xl border p-4 text-center" role="alert">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-destructive" />
            <p className="text-sm">Tasks could not be loaded.</p>
            <button type="button" className="min-h-11 mt-3 text-sm font-semibold underline" onClick={() => void refetch()}>Try again</button>
          </div>
        ) : displayTasks.length === 0 ? (
          allTasks.length === 0 ? (
            <div className="text-center py-12 px-4" data-testid="empty-tasks" data-empty-kind="none_exist">
              <CheckSquare className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
              <p className="text-gray-900 dark:text-white text-sm font-medium">No tasks yet</p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Tasks assigned to you show up here.</p>
              <button type="button" data-testid="button-empty-create-task" onClick={() => setAddOpen(true)}
                className="min-h-11 mt-3 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">Create a task</button>
            </div>
          ) : (
            <div className="text-center py-12 px-4" data-testid="empty-tasks" data-empty-kind="no_match">
              <CheckSquare className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
              <p className="text-gray-900 dark:text-white text-sm font-medium">
                {filter === "today" ? "Nothing due today" : filter === "completed" ? "No completed tasks" :
                  filter === "cancelled" ? "No cancelled tasks" : "No open tasks"}
              </p>
              {filter !== "all" && (
                <button type="button" data-testid="button-clear-task-filters" onClick={() => setFilter("all")}
                  className="min-h-11 mt-3 rounded-xl border border-gray-300 px-4 text-sm font-semibold text-gray-900 dark:border-gray-600 dark:text-white">Show open tasks</button>
              )}
            </div>
          )
        ) : (
          <div className="px-4 space-y-2">
            {displayTasks.map(task => {
              const description = plainTaskText(task.description), related = taskRelatedLinks(task), written = taskTextLinks(task.description);
              return (
              <div
                key={task.id}
                data-testid={`card-task-${task.id}`}
                className={`bg-white dark:bg-gray-800 rounded-2xl border p-4 flex items-start gap-3 ${
                  isOverdue(task) ? "border-red-200 dark:border-red-800" : "border-gray-200 dark:border-gray-700"
                }`}
              >
                <CompleteButton testId={`button-complete-${task.id}`} onClick={() => completeTask(task.id)} disabled={!isPendingTask(task) || completingIds.has(task.id)}
                  done={taskPresentationState(task) === "completed"} overdue={isOverdue(task)}
                  label={isPendingTask(task) ? `Mark complete: ${task.title}` : `${task.title} is ${TASK_STATE_LABEL[taskPresentationState(task)].toLowerCase()}`} />

                <div className="flex-1 min-w-0">
                  <div className={`font-medium text-sm break-words ${!isPendingTask(task) ? "line-through text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-white"}`}>
                    {task.title}
                  </div>
                  {description && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2" data-testid={`text-task-description-${task.id}`}>{description}</div>
                  )}
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {task.dueDate && (
                      <span className={`text-xs flex items-center gap-1 ${isOverdue(task) ? "text-red-700 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}>
                        {isOverdue(task) ? <AlertTriangle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {formatDue(task.dueDate as any,isPendingTask(task))}
                      </span>
                    )}
                    {(task.priority === "high" || task.priority === "urgent") && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                        task.priority === "urgent"
                          ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                          : "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400"
                      }`}>
                        {PRIORITY_LABEL[task.priority ?? ""] ?? task.priority}
                      </span>
                    )}
                    <span className="text-xs text-gray-700 dark:text-gray-300" data-testid={`text-task-state-${task.id}`}>
                      {TASK_STATE_LABEL[taskPresentationState(task)]}
                    </span>
                    <span className="text-xs text-gray-600 dark:text-gray-400" data-testid={`text-task-owner-${task.id}`}>
                      {staffName(task.assignedTo)}
                    </span>
                  </div>
                  {related.length + written.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-4" data-testid={`task-related-${task.id}`}>
                      {related.map(link => (
                        <Link key={link.kind} href={link.href} className={linkStyle}
                          data-testid={`link-task-${task.id}-${link.kind}`}>{link.label}</Link>
                      ))}
                      {written.map(link => link.internal
                        ? <Link key={link.href} href={link.href} className={linkStyle} data-testid={`link-task-${task.id}-written`}>{link.label}</Link>
                        : <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className={linkStyle} data-testid={`link-task-${task.id}-written`}>{link.label}</a>)}
                    </div>
                  )}
                </div>
              </div>
            );})}
          </div>
        )}
      </div>

      <Sheet open={addOpen} onOpenChange={setAddOpen}>
          <SheetContent side="bottom"
            aria-describedby={undefined}
            data-testid="mobile-task-editor"
            onCloseAutoFocus={event => { event.preventDefault(); addButtonRef.current?.focus(); }}
            className="rounded-t-xl w-full p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto [&>button]:min-h-11 [&>button]:min-w-11"
          >
            <SheetTitle className="mb-4 text-lg font-semibold">New task</SheetTitle>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="mobile-task-title">Task</Label>
                <Input id="mobile-task-title" data-testid="input-task-title" required maxLength={500} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Call back about the statement" />
              </div>
              <div role="group" aria-label="Priority">
                <p className="mb-1.5 text-sm font-medium">Priority</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                  {PRIORITY_OPTIONS.map(p => (
                    <button key={p} type="button" data-testid={`button-priority-${p}`} aria-pressed={newPriority===p} onClick={() => setNewPriority(p)}
                      className={`min-h-11 rounded-md text-sm font-medium ${newPriority === p ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>{p === "normal" ? "Normal" : PRIORITY_LABEL[p]}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mobile-task-due">Due ({businessZoneAbbreviation()}, optional)</Label>
                <Input id="mobile-task-due" data-testid="input-task-due-date" type="datetime-local" value={newDueDate} onChange={(e) => setNewDueDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mobile-task-notes">Notes (optional)</Label>
                <Textarea id="mobile-task-notes" data-testid="input-task-notes" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} rows={2} />
              </div>
              <Button type="button" className="min-h-11 w-full" data-testid="button-create-task" disabled={!newTitle.trim() || creating}
                onClick={() => createTask({ title: newTitle.trim(), priority: newPriority, dueDate: newDueDate, description: newDesc })}>
                {creating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{creating ? "Creating…" : "Create task"}
              </Button>
            </div>
          </SheetContent>
      </Sheet>
    </div>
  );
}
