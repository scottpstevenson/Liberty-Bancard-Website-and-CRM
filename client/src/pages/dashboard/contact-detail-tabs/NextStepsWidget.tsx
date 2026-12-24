/** Schedule a follow-up for a contact: how, when, and an optional reminder. It saves one task for the contact's owner. */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { businessInputToInstant, businessZoneAbbreviation, formatBusinessDateTime, instantToBusinessInput } from "@shared/business-time";
import { apiRequest } from "@/lib/queryClient";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { useRetainedLocalIntent } from "@/hooks/use-retained-local-intent";
import { useToast } from "@/hooks/use-toast";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ACTION_TYPES = ["Call", "Email", "Text", "Meeting"];

/** 9:00 AM business time, the given number of days from now; a weekend moves to Monday. */
export function followUpAt(days: number, now = new Date()): string {
  const day = new Date(`${instantToBusinessInput(now).slice(0, 10)}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
  return `${day.toISOString().slice(0, 10)}T09:00`;
}
const QUICK: Array<[string, number]> = [["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7]];

/**
 * Save a task for this contact with its owner, so it shows up in that person's list. The server refuses an owner who is no
 * longer active or who does not own the linked deal; nothing was saved then, so the task is saved without an owner instead.
 */
export async function saveContactTask(fields: Record<string, unknown>, owner: string | null | undefined, payload: (fields: Record<string, unknown>) => unknown) {
  const send = async (body: Record<string, unknown>) => (await apiRequest("POST", "/api/tasks", payload(body))).json();
  if (!owner?.trim()) return send(fields);
  try { return await send({ ...fields, assignedTo: owner.trim() }); }
  catch (error) {
    if (error instanceof ApiRequestError && error.status === 409) return send(fields);
    throw error;
  }
}

export function NextStepsWidget({ contactId, dealId, owner, ownerName, open, onOpenChange, onCloseAutoFocus }: {
  contactId: number;
  dealId?: number | null;
  owner?: string | null;
  ownerName?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { toast } = useToast(), queryClient = useQueryClient(), intents = useRetainedLocalIntent();
  const [action, setAction] = useState("Call"), [when, setWhen] = useState(""), [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const due = businessInputToInstant(when);
      if (!due) throw new Error("Choose a date and time.");
      const text = note.trim();
      return saveContactTask({
        contactId, dealId: dealId ?? undefined, title: text ? `${action}: ${text.slice(0, 80)}` : `${action} follow-up`,
        description: text || undefined, dueDate: due.toISOString(), status: "pending", priority: "normal",
      }, owner, (fields) => intents.payload("follow-up", fields));
    },
    onSuccess: (task: { assignedTo?: string | null; dueDate?: string }) => {
      intents.accepted("follow-up");
      void queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      toast({ title: "Follow-up scheduled", description: `${action}, ${formatBusinessDateTime(task.dueDate)}. ${task.assignedTo ? `Assigned to ${ownerName || "the owner"}.` : "It has no owner yet."}` });
      setAction("Call"); setWhen(""); setNote("");
      onOpenChange(false);
    },
  });
  return (
    <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) save.reset(); onOpenChange(next); }} title="Schedule a follow-up" testId="next-steps-scheduler-dialog"
      description={owner?.trim() ? `It goes on ${ownerName ? `${ownerName}’s` : "the owner’s"} task list.` : "This contact has no owner, so the task will need one."}
      dirty={!!(when || note)} saving={save.isPending} onSubmit={() => save.mutate()} submitLabel="Schedule follow-up" submitDisabled={!when}
      submitTestId="button-save-next-step" cancelTestId="button-cancel-next-step" onCloseAutoFocus={onCloseAutoFocus}>
      {save.isError && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{humanErrorMessage(save.error)}</p>}
      <div className="space-y-1.5">
        <Label htmlFor="follow-up-action">How</Label>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger id="follow-up-action" className="min-h-11" data-testid="select-next-action-type"><SelectValue /></SelectTrigger>
          <SelectContent>{ACTION_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="follow-up-when">When</Label>
        <Input id="follow-up-when" type="datetime-local" className="min-h-11" value={when} onChange={(event) => setWhen(event.target.value)} aria-describedby="follow-up-zone" data-testid="input-next-step-datetime" />
        <div className="flex flex-wrap gap-2 pt-1">
          {QUICK.map(([label, days]) => <Button key={label} type="button" variant="outline" size="sm" className="min-h-11 lg:min-h-9" aria-pressed={when === followUpAt(days)} onClick={() => setWhen(followUpAt(days))}>{label}</Button>)}
        </div>
        <p id="follow-up-zone" className="text-sm text-muted-foreground">Eastern time ({businessZoneAbbreviation()}).</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="follow-up-note">Reminder (optional)</Label>
        <Input id="follow-up-note" className="min-h-11" placeholder="What to talk about" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} data-testid="input-next-step-note" />
      </div>
    </RecordEditDrawer>
  );
}
