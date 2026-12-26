import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { TaskPicker } from "@/components/work/TaskPicker";
import { taskPriorityLabel } from "@/lib/task-presentation";
import { businessInputToInstant, businessZoneAbbreviation } from "@shared/business-time";

export type TaskFields = { title: string; description: string; assignedTo: string; dueDate: string; priority: string };
export type TaskLinks = { dealId: string; contactId: string; ticketId: string };
export type TaskFormProblem = { field: "title" | "due" | "picker"; text: string };

const PRIORITY_OPTIONS = ["low", "normal", "high", "urgent"] as const;

/** What stops this form from being saved. A half-typed date and a name that was never picked both read as empty, so the boxes are asked. */
export function taskFormProblem(fields: Pick<TaskFields, "title" | "dueDate">): TaskFormProblem | null {
  if (!fields.title.trim()) return { field: "title", text: "Give the task a title." };
  const halfTyped = document.querySelector<HTMLInputElement>('[role="dialog"] [data-testid$="-task-duedate"]')?.validity.badInput;
  if (halfTyped || (fields.dueDate && !businessInputToInstant(fields.dueDate))) return { field: "due", text: "Finish the due date and time, or clear it." };
  if (document.querySelector('[role="dialog"] input[data-unpicked]')) return { field: "picker", text: "You typed a name but did not pick one. Choose it from the list, or clear the box." };
  return null;
}

/** The one form for a new task and for changing one, wherever it is opened. */
export function TaskFormDrawer({ open, onClose, editing = false, about, fields, onChange, links, onLinkChange, ownerName, ownerPlaceholder, problem, error, dirty, saving, onSubmit, onCloseAutoFocus }: {
  open: boolean;
  onClose: () => void;
  editing?: boolean;
  /** Who or what the task is already for, when that is fixed. */
  about?: string;
  fields: TaskFields;
  onChange: (fields: Partial<TaskFields>) => void;
  /** Records the person may link. Left out when the page has already decided. */
  links?: TaskLinks;
  onLinkChange?: (links: Partial<TaskLinks>) => void;
  ownerName?: string;
  ownerPlaceholder?: string;
  problem: TaskFormProblem | null;
  error?: string | null;
  dirty: boolean;
  saving: boolean;
  onSubmit: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  // A refused save takes the person to the field that needs fixing, even when it has scrolled out of view.
  useEffect(() => {
    if (open && problem) document.querySelector<HTMLElement>(`[role="dialog"] ${problem.field === "picker" ? "input[data-unpicked]" : '[aria-invalid="true"]'}`)?.focus();
  }, [open, problem]);
  const id = editing ? "edit-task" : "new-task", testId = editing ? "input-edit-task" : "input-task";
  const message = (field: TaskFormProblem["field"]) => problem?.field === field && <p role="alert" className="text-sm text-destructive">{problem.text}</p>;
  return <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={editing ? "Edit task" : "New task"}
    description={about ? `For ${about}. Only the title is required.` : editing ? "Changes are saved to the task history." : "Only the title is required."}
    testId={editing ? "dialog-edit-task" : "dialog-create-task"} dirty={dirty} saving={saving} onSubmit={onSubmit} submitLabel={editing ? "Save changes" : "Create task"}
    submitTestId={editing ? "button-save-edit-task" : "button-submit-task"} cancelTestId={editing ? "button-cancel-edit-task" : "button-cancel-task"} onCloseAutoFocus={onCloseAutoFocus}>
    {error && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm" data-testid="task-save-error">{error}</p>}
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-title`}>Title</Label>
      <Input id={`${id}-title`} className="min-h-11" maxLength={500} value={fields.title} placeholder="What needs to be done?" aria-invalid={problem?.field === "title" || undefined}
        onChange={(event) => onChange({ title: event.target.value })} data-testid={`${testId}-title`} />
      {message("title")}
    </div>
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-due`}>Due</Label>
      <Input id={`${id}-due`} type="datetime-local" className="min-h-11" value={fields.dueDate} aria-invalid={problem?.field === "due" || undefined} aria-describedby={`${id}-due-help`}
        onChange={(event) => onChange({ dueDate: event.target.value })} data-testid={`${testId}-duedate`} />
      <p id={`${id}-due-help`} className="text-sm text-muted-foreground">Eastern time ({businessZoneAbbreviation()}).</p>
      {message("due")}
    </div>
    <TaskPicker kind="owner" label="Assigned to" placeholder={ownerPlaceholder ?? "Nobody yet. Type a name"} value={fields.assignedTo} currentName={ownerName} choose={(assignedTo) => onChange({ assignedTo })} />
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-priority`}>Priority</Label>
      <Select value={fields.priority} onValueChange={(priority) => onChange({ priority })}>
        <SelectTrigger id={`${id}-priority`} className="min-h-11" data-testid={editing ? "select-edit-task-priority" : "select-task-priority"}><SelectValue /></SelectTrigger>
        <SelectContent>{PRIORITY_OPTIONS.map((value) => <SelectItem key={value} value={value}>{taskPriorityLabel(value)}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-description`}>Details</Label>
      <Textarea id={`${id}-description`} rows={4} value={fields.description} placeholder="Anything the person doing it should know"
        onChange={(event) => onChange({ description: event.target.value })} data-testid={`${testId}-description`} />
    </div>
    {links && onLinkChange && (["contact", "deal", "ticket"] as const).map((kind) => {
      const key = `${kind}Id` as const;
      return <TaskPicker key={kind} kind={kind} label={kind[0].toUpperCase() + kind.slice(1)} value={links[key]} choose={(value) => onLinkChange({ [key]: value })} />;
    })}
    {message("picker")}
  </RecordEditDrawer>;
}
