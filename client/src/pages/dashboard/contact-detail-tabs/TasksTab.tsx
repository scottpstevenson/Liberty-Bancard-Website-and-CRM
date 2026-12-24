import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Check, Pencil } from "lucide-react";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import type { Task as TaskType } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { useStaffNames } from "@/hooks/use-staff-names";
import { invalidateWorkFacts, useWorkCommands } from "@/hooks/use-work-commands";
import { humanErrorMessage } from "@/lib/api-error";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, Panel, sectionButton, words } from "./shared";

const stateOf = (task: TaskType) => (task as TaskType & { effectiveState?: string }).effectiveState ?? task.status ?? "open";
const finished = (task: TaskType) => ["completed", "cancelled"].includes(stateOf(task));
const due = (task: TaskType) => { const time = task.dueDate ? new Date(task.dueDate).getTime() : NaN; return Number.isNaN(time) ? Infinity : time; };

function TaskActions({ task }: { task: TaskType }) {
  const commands = useWorkCommands("task");
  const { toast } = useOwnedToast();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [displayed, setDisplayed] = useState(task);
  const save = useMutation({
    mutationFn: async (intent: { record: TaskType; fields: Record<string, unknown> }) => {
      const result = await (await apiRequest("PUT", `/api/tasks/${task.id}`, commands.edit(intent.record, intent.fields))).json();
      if (result?.id !== task.id) throw new Error("The change could not be confirmed.");
      return result;
    },
    onSuccess: (_saved, intent) => { invalidateWorkFacts(); setEditing(false); toast({ title: intent.fields.status === "completed" ? "Task done" : "Task saved" }); },
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Dialog open={editing} onOpenChange={open => { setEditing(open); if (open) { setTitle(task.title); setDisplayed(task); save.reset(); } }}>
          <DialogTrigger asChild><Button size="sm" variant="outline" className={sectionButton} disabled={save.isPending} aria-label={`Rename: ${task.title}`} data-testid={`button-edit-record-task-${task.id}`}><Pencil className="h-4 w-4" aria-hidden="true" />Rename</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Rename task</DialogTitle><DialogDescription>To change the date, the owner or the details, open the task.</DialogDescription></DialogHeader>
            <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (title.trim() && !save.isPending) save.mutate({ record: displayed, fields: { title: title.trim() } }); }}>
              <div className="space-y-2">
                <Label htmlFor={`task-title-${task.id}`}>Task name</Label>
                <Input id={`task-title-${task.id}`} className="min-h-11 text-base lg:min-h-9 lg:text-sm" value={title} onChange={event => setTitle(event.currentTarget.value)} data-testid={`input-record-task-title-${task.id}`} maxLength={500} />
              </div>
              {save.isError && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(save.error)} Your new name may not be saved. Try again, or reload to check.</p>}
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" data-testid={`button-cancel-record-task-${task.id}`} onClick={() => setEditing(false)}>Cancel</Button>
                <Button type="submit" className="min-h-11 lg:min-h-9" disabled={save.isPending || !title.trim()} data-testid={`button-save-record-task-${task.id}`}>{save.isPending ? "Saving…" : "Save name"}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        {!finished(task) && <Button size="sm" variant="outline" className={sectionButton} disabled={save.isPending || !Number.isInteger(task.authorityFence)} aria-label={`Mark done: ${task.title}`}
          data-testid={`button-complete-record-task-${task.id}`} onClick={() => save.mutate({ record: task, fields: { status: "completed" } })}>
          <Check className="h-4 w-4" aria-hidden="true" />{save.isPending ? "Saving…" : "Mark done"}
        </Button>}
      </div>
      {!editing && save.isError && <p role="alert" className="max-w-xs text-sm text-destructive">{humanErrorMessage(save.error)} The task may not be marked done. Reload to check.</p>}
    </div>
  );
}

function TaskRow({ task, person }: { task: TaskType; person: string }) {
  const state = stateOf(task), done = finished(task), time = due(task), late = !done && time < Date.now();
  const priority = task.priority?.toLowerCase();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3 text-sm" data-testid={`card-task-${task.id}`}>
      <div className="min-w-0 flex-1 basis-60 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={taskSelectionHref(task.id)} className="-my-3 inline-block break-words py-3 font-medium underline-offset-4 hover:underline" data-testid={`text-task-title-${task.id}`}>{task.title || "Untitled task"}</Link>
          {/* "Open" is what the list already says, so only a different state is named. */}
          {!["open", "pending"].includes(state) && <Chip tone={state === "completed" ? "good" : "plain"} testId={`badge-task-status-${task.id}`}>{state === "completed" ? "Done" : words(state)}</Chip>}
          {!done && (priority === "urgent" || priority === "high") && <Chip tone={priority === "urgent" ? "bad" : "warn"}>{words(priority)} priority</Chip>}
        </div>
        <p className="text-muted-foreground">
          {done ? (state === "completed" && task.completedAt ? `Done ${formatBusinessDate(task.completedAt)}` : time === Infinity ? "No due date" : `Was due ${formatBusinessDate(task.dueDate)}`)
            : time === Infinity ? "No due date" : <span className={late ? "font-medium text-destructive" : undefined}>{late ? "Overdue since" : "Due"} {formatBusinessDateTime(task.dueDate!)}</span>}
          , <span className="inline-block max-w-full break-words" data-testid={`text-task-assignee-${task.id}`}>{person}</span>
        </p>
      </div>
      <TaskActions task={task} />
    </li>
  );
}

export function TasksTab({ tasks }: { tasks: TaskType[] }) {
  const nameOf = useStaffNames();
  if (tasks.length === 0) return <EmptyPanel title="No tasks yet">Use New task at the top of the page to plan the next step for this contact.</EmptyPanel>;

  const open = tasks.filter(task => !finished(task)).sort((a, b) => due(a) - due(b) || a.id - b.id);
  const done = tasks.filter(finished).sort((a, b) => new Date(b.completedAt ?? b.dueDate ?? 0).getTime() - new Date(a.completedAt ?? a.dueDate ?? 0).getTime());
  const late = open.filter(task => due(task) < Date.now()).length;
  const rows = (list: TaskType[]) => <ul className="divide-y">{list.map(task => <TaskRow key={task.id} task={task} person={nameOf(task.assignedTo)} />)}</ul>;
  return (
    <div className="space-y-4">
      <Panel title="Open tasks" note={open.length ? `${plural(open.length, "open task")}${late ? `, ${late} overdue` : ""}` : undefined}>
        {open.length ? rows(open) : <p className="text-sm text-muted-foreground">Every task for this contact is finished.</p>}
      </Panel>
      {done.length > 0 && <details className="rounded-lg border bg-card px-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Finished tasks ({done.length})</summary>
        <div className="border-t">{rows(done)}</div>
      </details>}
    </div>
  );
}
