/**
 * LogCallSheet — slide-in sheet for reps to log a call recap.
 * Saves to /api/call-logs and optionally creates a Task for the next step.
 */
import { businessInputToInstant } from "@shared/business-time";
import { useEffect, useState, type ComponentPropsWithoutRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { saveContactTask } from "./NextStepsWidget";
import { useToast } from "@/hooks/use-toast";
import {
  Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

// The value is what reports count; the label is what the rep reads.
const OUTCOMES = [
  { value: "Connected", label: "We spoke" },
  { value: "Connected - Interested", label: "We spoke, they are interested" },
  { value: "Connected - Needs Proposal", label: "We spoke, they need a proposal" },
  { value: "Connected - Send Review Summary", label: "We spoke, send the review summary" },
  { value: "Connected - Not a Fit", label: "We spoke, not a fit" },
  { value: "No Answer", label: "No answer" },
  { value: "Left VM", label: "Left a voicemail" },
  { value: "Callback Scheduled", label: "Call back scheduled" },
  { value: "Not Now (Nurture)", label: "Not now, check in later" },
  { value: "No Show", label: "They missed the meeting" },
];

const NEXT_ACTION_TYPES = ["Call", "Email", "Text", "Meeting"];
const field = "min-h-11 text-base lg:min-h-9 lg:text-sm";

interface LogCallSheetProps {
  open: boolean;
  onClose: () => void;
  contactId: number;
  dealId?: number | null;
  owner?: string | null;
  onCloseAutoFocus?: ComponentPropsWithoutRef<typeof SheetContent>["onCloseAutoFocus"];
}

export function LogCallSheet({ open, onClose, contactId, dealId, owner, onCloseAutoFocus }: LogCallSheetProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [outcome, setOutcome] = useState("");
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [createTask, setCreateTask] = useState(false);
  const [taskType, setTaskType] = useState("Call");
  const [taskDue, setTaskDue] = useState("");
  const [taskNote, setTaskNote] = useState("");

  function reset() {
    setOutcome("");
    setDuration("");
    setNotes("");
    setNextSteps("");
    setCreateTask(false);
    setTaskType("Call");
    setTaskDue("");
    setTaskNote("");
  }

  // Notes belong to one person. Closing the sheet keeps them; opening someone else's record does not.
  useEffect(reset, [contactId]);

  const wantsTask = createTask && !!(taskNote.trim() || nextSteps.trim());

  const logMutation = useMutation({
    mutationFn: async () => {
      // 1. Create call log
      await apiRequest("POST", "/api/call-logs", {
        contactId,
        dealId: dealId ?? undefined,
        direction: "outbound",
        outcome,
        duration: duration ? Number(duration) * 60 : undefined, // convert minutes to seconds
        summary: notes || undefined,
        nextSteps: nextSteps || undefined,
      });

      // 2. Optionally create a task for the next step. The call is already saved, so a task problem is
      // reported on its own; failing the whole save here would lead the rep to log the same call twice.
      if (!wantsTask) return { taskProblem: null };
      try {
        await saveContactTask({
          contactId,
          dealId: dealId ?? undefined,
          title: `${taskType}: ${(taskNote || nextSteps).slice(0, 100)}`,
          description: taskNote || nextSteps || undefined,
          dueDate: taskDue ? businessInputToInstant(taskDue) : undefined,
          status: "pending",
          priority: "normal",
        }, owner, fields => fields);
        return { taskProblem: null };
      } catch (error) { return { taskProblem: humanErrorMessage(error) }; }
    },
    onSuccess: ({ taskProblem }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/call-logs/contact", contactId] });
      // Covers the page itself, so its next step, task count and activity follow the call.
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      if (taskProblem) toast({ title: "Call logged, but the follow-up task was not created", description: `${taskProblem} Use New task to add it.`, variant: "destructive" });
      else toast({ title: "Call logged", description: wantsTask ? "The follow-up task was created too." : undefined });
      reset();
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Call not logged", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <SheetHeader className="pb-4">
          <SheetTitle>Log a call</SheetTitle>
          <SheetDescription>Save how the call went and what happens next.</SheetDescription>
        </SheetHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-4">
          <div className="space-y-2">
            <Label htmlFor="call-outcome">How did it go?</Label>
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger id="call-outcome" className={field} data-testid="select-call-outcome"><SelectValue placeholder="Choose a result" /></SelectTrigger>
              <SelectContent>{OUTCOMES.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="call-notes">What was said (optional)</Label>
            <Textarea id="call-notes" rows={4} className="text-base lg:text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="textarea-call-notes" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="call-next-steps">What happens next (optional)</Label>
            <Textarea id="call-next-steps" rows={2} className="text-base lg:text-sm" value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} data-testid="textarea-call-next-steps" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="call-duration">Length in minutes (optional)</Label>
            <Input id="call-duration" type="number" inputMode="numeric" min="0" step="1" className={`max-w-32 ${field}`} value={duration} onChange={(e) => setDuration(e.target.value)} data-testid="input-call-duration" />
          </div>

          <Label htmlFor="create-task-toggle" className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
            <Checkbox id="create-task-toggle" checked={createTask} onCheckedChange={(checked) => setCreateTask(checked === true)} data-testid="checkbox-create-task" />
            Also create a follow-up task
          </Label>

          {createTask && <>
            <div className="space-y-2">
              <Label htmlFor="task-type">What to do</Label>
              <Select value={taskType} onValueChange={setTaskType}>
                <SelectTrigger id="task-type" className={field} data-testid="select-task-type"><SelectValue /></SelectTrigger>
                <SelectContent>{NEXT_ACTION_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-note">Task name</Label>
              <Input id="task-note" className={field} value={taskNote} onChange={(e) => setTaskNote(e.target.value)} placeholder={nextSteps ? "Uses what happens next if left empty" : undefined} aria-describedby={!wantsTask ? "task-note-help" : undefined} data-testid="input-task-note" />
              {!wantsTask && <p id="task-note-help" className="text-sm text-muted-foreground">Enter a task name, or fill in what happens next.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-due">Due (optional)</Label>
              <Input id="task-due" type="datetime-local" className={field} value={taskDue} onChange={(e) => setTaskDue(e.target.value)} data-testid="input-task-due" />
            </div>
          </>}
        </div>

        <SheetFooter className="gap-2">
          <Button variant="outline" className="min-h-11 lg:min-h-9" onClick={() => { reset(); onClose(); }} data-testid="button-cancel-call-log">Cancel</Button>
          <Button className="min-h-11 lg:min-h-9" disabled={!outcome || (createTask && !wantsTask) || logMutation.isPending} onClick={() => logMutation.mutate()} data-testid="button-save-call-log">{logMutation.isPending ? "Saving…" : "Save call"}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
