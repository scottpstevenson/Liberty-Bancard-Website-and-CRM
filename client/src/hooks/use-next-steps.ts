import { useMutation } from "@tanstack/react-query";
import type { Task } from "@shared/schema";
import { businessInputToInstant } from "@shared/business-time";
import { invalidateWorkFacts, useWorkCommands } from "@/hooks/use-work-commands";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { followUpAt } from "@shared/follow-up-at";
import { apiRequest } from "@/lib/queryClient";
import { currentDealVersion, readDeal } from "@/lib/save-deal";

export type StepRef = { kind: "task"; task: Pick<Task, "id" | "authorityFence"> } | { kind: "follow-up"; dealId: number; at: string } | { kind: "suggestion"; contactId: number };
export type StepChange = "done" | "tomorrow";

/** Finish a next step, or move it to the next working morning. A task and a deal follow-up behave the same to the person using them. */
export function useNextSteps() {
  const commands = useWorkCommands("task"), { toast } = useOwnedToast();
  return useMutation({
    mutationFn: async ({ step, change }: { step: StepRef; change: StepChange }) => {
      const later = businessInputToInstant(followUpAt(1))!.toISOString();
      if (step.kind === "task") {
        const saved = await (await apiRequest("PUT", `/api/tasks/${step.task.id}`, commands.edit(step.task as { id: number; authorityFence: number }, change === "done" ? { status: "completed" } : { dueDate: later }))).json();
        if (saved?.id !== step.task.id) throw new Error("The change was not confirmed. Reload the page to check it.");
        return;
      }
      if (step.kind === "suggestion") { await apiRequest("POST", change === "done" ? `/api/contacts/${step.contactId}/nba/execute` : `/api/home/suggestions/${step.contactId}/later`); return; }
      // The date on screen must still be the one on the deal, or someone has already moved it.
      const opened = { ...(await readDeal(step.dealId)), nextFollowUp: step.at as unknown as Date };
      const { expectedUpdatedAt } = await currentDealVersion(opened, ["nextFollowUp"]);
      const saved = await (await apiRequest("PUT", `/api/deals/${step.dealId}`, { nextFollowUp: change === "done" ? null : later, expectedUpdatedAt })).json();
      if (saved?.id !== step.dealId) throw new Error("The change was not confirmed. Reload the page to check it.");
    },
    onSuccess: (_saved, { change }) => { void invalidateWorkFacts(); toast({ title: change === "done" ? "Marked done" : "Moved to the next working day, 9:00 AM" }); },
    onError: (error) => toast({ title: "Not saved", description: humanErrorMessage(error), variant: "destructive" }),
  });
}
