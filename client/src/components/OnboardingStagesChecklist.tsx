import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDate } from "@shared/crm-format";
import { MERCHANT_ONBOARDING_STAGE_KEYS, type MerchantOnboardingStage, type MerchantOnboardingStageKey, type MerchantOnboardingStageStatus } from "@shared/schema";
import { MERCHANT_STEPS, MERCHANT_STEP_LABEL, STEP_OF_TASK, showSetupChecklist, type MerchantProgress as Progress } from "@shared/merchant-progress";
import { MerchantProgress } from "@/components/crm/MerchantProgress";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { StaffPicker } from "@/components/crm/StaffPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useStaffNames } from "@/hooks/use-staff-names";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { dayIsPast, ONBOARDING_STATUS, ONBOARDING_STEP, storedDay } from "@/lib/contact-section-words";
import { calendarDay } from "@/lib/ownership-events";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, sectionButton } from "@/pages/dashboard/contact-detail-tabs/shared";

type Step = Omit<MerchantOnboardingStage, "dueDate" | "completedAt"> & { dueDate: string | null; completedAt: string | null };
const statuses = Object.keys(ONBOARDING_STATUS) as MerchantOnboardingStageStatus[];
const statusOf = (step: Step | undefined): MerchantOnboardingStageStatus => statuses.includes(step?.status as MerchantOnboardingStageStatus) ? step!.status as MerchantOnboardingStageStatus : "pending";

function useStepSave(dealId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, changes }: { key: MerchantOnboardingStageKey; changes: Record<string, unknown> }) => { await apiRequest("PATCH", `/api/deals/${dealId}/onboarding-stages/${key}`, changes); },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: [`/api/deals/${dealId}/onboarding-stages`] }); void queryClient.invalidateQueries({ queryKey: [`/api/deals/${dealId}/merchant-milestones`] }); },
  });
}

function StepDialog({ dealId, stepKey, step, onClose }: { dealId: number; stepKey: MerchantOnboardingStageKey; step: Step | undefined; onClose: () => void }) {
  const { toast } = useToast(), save = useStepSave(dealId), equipment = stepKey === "equipment_terminal";
  const before = { owner: step?.owner ?? "", dueDate: storedDay(step?.dueDate), notes: step?.notes ?? "", equipmentOrderRef: step?.equipmentOrderRef ?? "" };
  const [form, setForm] = useState(before);
  // Older steps hold a typed name instead of a staff member. Show it, so it is not lost without anyone noticing.
  const typedOwner = before.owner && !before.owner.includes("@") ? before.owner : "";
  const [owner, setOwner] = useState(typedOwner ? "" : before.owner), [ownerTouched, setOwnerTouched] = useState(false);
  const changes: Record<string, unknown> = {};
  if (ownerTouched && owner !== before.owner) changes.owner = owner || null;
  if (form.dueDate !== before.dueDate) changes.dueDate = form.dueDate || null;
  if (form.notes.trim() !== before.notes.trim()) changes.notes = form.notes.trim() || null;
  if (equipment && form.equipmentOrderRef.trim() !== before.equipmentOrderRef.trim()) changes.equipmentOrderRef = form.equipmentOrderRef.trim() || null;
  const submit = () => {
    if (!Object.keys(changes).length) { onClose(); return; }
    save.mutate({ key: stepKey, changes }, { onSuccess: () => { toast({ title: "Step updated" }); onClose(); } });
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent data-testid={`stage-detail-${stepKey}`} aria-busy={save.isPending}>
        <DialogHeader className="text-left"><DialogTitle>{ONBOARDING_STEP[stepKey]}</DialogTitle><DialogDescription>Who is doing it, when it is due and anything the team should know.</DialogDescription></DialogHeader>
        <form id="onboarding-step-form" className="space-y-4" onSubmit={event => { event.preventDefault(); submit(); }}>
          <div className="space-y-2">
            <StaffPicker label="Person responsible" value={owner} onChange={value => { setOwner(value); setOwnerTouched(true); }} disabled={save.isPending} testId={`input-owner-${stepKey}`} />
            {typedOwner && !ownerTouched && <p className="text-sm text-muted-foreground">Recorded now as {typedOwner}. It stays unless you choose someone.</p>}
          </div>
          <div className="space-y-2"><Label htmlFor="step-due">Due date (optional)</Label><Input id="step-due" type="date" className="min-h-11 text-base lg:text-sm" value={form.dueDate} onChange={event => setForm({ ...form, dueDate: event.target.value })} data-testid={`input-due-date-${stepKey}`} /></div>
          {equipment && <div className="space-y-2"><Label htmlFor="step-equipment">Order or tracking number (optional)</Label><Input id="step-equipment" className="min-h-11 text-base lg:text-sm" value={form.equipmentOrderRef} onChange={event => setForm({ ...form, equipmentOrderRef: event.target.value })} data-testid={`input-equipment-ref-${stepKey}`} /></div>}
          <div className="space-y-2"><Label htmlFor="step-notes">Note (optional)</Label><Textarea id="step-notes" rows={3} className="text-base lg:text-sm" value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} data-testid={`textarea-notes-${stepKey}`} /></div>
          {save.isError && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(save.error, "The step was not saved. Try again.")}</p>}
        </form>
        <DialogFooter className="crm-dialog-footer gap-2">
          <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" form="onboarding-step-form" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save step"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function OnboardingStagesChecklist({ dealId }: { dealId: number }) {
  const { toast } = useToast(), queryClient = useQueryClient(), nameOf = useStaffNames();
  const [editing, setEditing] = useState<MerchantOnboardingStageKey | null>(null), [surveyAsk, setSurveyAsk] = useState(false);
  const read = useCrmQuery<Step[]>({ queryKey: [`/api/deals/${dealId}/onboarding-stages`] });
  // The four steps come from the deal, the application and the processor. Ticking a task below never moves them.
  const milestones = useCrmQuery<{ progress: Progress | null }>({ queryKey: [`/api/deals/${dealId}/merchant-milestones`] });
  const progress = milestones.data?.progress ?? null;
  const begin = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/deals/${dealId}/onboarding-stages/initialize`); },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: [`/api/deals/${dealId}/onboarding-stages`] }); toast({ title: "Checklist started" }); },
  });
  const save = useStepSave(dealId);
  const setStatus = (key: MerchantOnboardingStageKey, status: MerchantOnboardingStageStatus) => {
    save.reset();
    // Marking this step done emails the merchant a survey, so ask first.
    if (key === "first_batch_processed" && status === "complete") { setSurveyAsk(true); return; }
    save.mutate({ key, changes: { status } }, { onSuccess: () => toast({ title: `${ONBOARDING_STEP[key]}: ${ONBOARDING_STATUS[status].label.toLowerCase()}` }), onError: error => toast({ title: "The step was not changed", description: humanErrorMessage(error), variant: "destructive" }) });
  };
  if (read.isError) return <LoadProblem what="The onboarding checklist" onRetry={() => void read.refetch()} testId="onboarding-error" />;
  if (!read.data) return <SectionLoading label="Loading the onboarding checklist" />;
  const stepsBar = progress ? <MerchantProgress progress={progress} /> : milestones.isError ? <p role="status" className="text-sm">The merchant steps could not be loaded. The checklist below is still correct.</p> : null;
  if (!read.data.length && progress && !showSetupChecklist(progress)) return <div data-testid="card-onboarding-stages">{stepsBar}</div>;
  if (!read.data.length) return <div data-testid="card-onboarding-stages" className="space-y-4">{stepsBar}<EmptyPanel title="Onboarding checklist not started" testId="text-no-stages" action={<Button size="sm" className={sectionButton} onClick={() => begin.mutate()} disabled={begin.isPending} data-testid="button-init-stages">{begin.isPending ? "Starting…" : "Start checklist"}</Button>}>
    It has {MERCHANT_ONBOARDING_STAGE_KEYS.length} steps, from the application to the first card batch.</EmptyPanel>
    {begin.isError && <p role="alert" className="mt-2 text-sm text-destructive">{humanErrorMessage(begin.error, "The checklist was not started. Try again.")}</p>}</div>;

  const steps = new Map(read.data.map(step => [step.stageKey, step]));
  const doneCount = MERCHANT_ONBOARDING_STAGE_KEYS.filter(key => statusOf(steps.get(key)) === "complete").length;
  const stuck = MERCHANT_ONBOARDING_STAGE_KEYS.filter(key => statusOf(steps.get(key)) === "blocked"), next = MERCHANT_ONBOARDING_STAGE_KEYS.find(key => !["complete", "blocked"].includes(statusOf(steps.get(key))));
  const checklist = (
    <Panel title="Onboarding checklist" note={<span data-testid="badge-progress">{doneCount} of {MERCHANT_ONBOARDING_STAGE_KEYS.length} steps done</span>} testId="card-onboarding-stages">
      <div className="mb-3 space-y-3">
        <div role="progressbar" aria-label="Onboarding steps done" aria-valuemin={0} aria-valuenow={doneCount} aria-valuemax={MERCHANT_ONBOARDING_STAGE_KEYS.length} className="h-2 w-full overflow-hidden rounded-full bg-muted" data-testid="progress-bar-stages">
          <div className="h-full rounded-full bg-green-700 dark:bg-green-500" style={{ width: `${doneCount / MERCHANT_ONBOARDING_STAGE_KEYS.length * 100}%` }} />
        </div>
        {stuck.length > 0 ? <p className="text-sm font-medium text-destructive" data-testid="text-stuck-steps">Stuck: {stuck.map(key => ONBOARDING_STEP[key]).join(", ")}. Sort this out first.</p>
          : next ? <p className="text-sm" data-testid="text-next-step"><span className="font-medium">Next step:</span> {ONBOARDING_STEP[next]}</p> : <p className="text-sm">Every step is done.</p>}
      </div>
      {MERCHANT_STEPS.map(group => <section key={group} aria-labelledby={`tasks-${dealId}-${group}`} data-testid={`task-group-${group}`}>
      <h3 id={`tasks-${dealId}-${group}`} className="border-t pt-3 text-sm font-semibold">{MERCHANT_STEP_LABEL[group]}</h3>
      <ol className="divide-y">{MERCHANT_ONBOARDING_STAGE_KEYS.filter(key => STEP_OF_TASK[key] === group).map(key => {
        const step = steps.get(key), status = statusOf(step), late = status !== "complete" && dayIsPast(step?.dueDate);
        const facts = [step?.owner ? (step.owner.includes("@") ? nameOf(step.owner) : step.owner) : "", step?.equipmentOrderRef && key === "equipment_terminal" ? `order ${step.equipmentOrderRef}` : ""].filter(Boolean).join(", ");
        return (
          <li key={key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm" data-testid={`stage-row-${key}`}>
            <div className="min-w-0 flex-1 basis-52 space-y-1">
              <p className="flex flex-wrap items-center gap-2"><span className="font-medium" data-testid={`stage-label-${key}`}>{ONBOARDING_STEP[key]}</span>{late && <Chip tone="bad" testId={`badge-overdue-${key}`}>Overdue</Chip>}{status === "blocked" && <Chip tone="bad">Stuck</Chip>}</p>
              {status === "complete" ? <p className="text-muted-foreground">{step?.completedAt ? `Done ${formatBusinessDate(step.completedAt)}` : "Done, date not recorded"}</p> : step?.dueDate && <p className={late ? "font-medium text-destructive" : "text-muted-foreground"}>{late ? "Was due" : "Due"} {calendarDay(step.dueDate)}</p>}
              {facts && <p className="break-words text-muted-foreground">{facts}</p>}
              {step?.notes?.trim() && <p className="max-w-[70ch] whitespace-pre-line break-words">{step.notes}</p>}
            </div>
            <div className="flex items-center gap-2 max-sm:w-full">
              <select aria-label={`Status of ${ONBOARDING_STEP[key]}`} className="block min-h-11 rounded-md border border-input bg-background px-3 text-base max-sm:flex-1 lg:min-h-9 lg:text-sm" value={status} disabled={save.isPending} onChange={event => setStatus(key, event.target.value as MerchantOnboardingStageStatus)} data-testid={`select-status-${key}`}>
                {statuses.map(value => <option key={value} value={value}>{ONBOARDING_STATUS[value].label}</option>)}
              </select>
              <Button variant="outline" size="sm" className={sectionButton} aria-label={`Edit ${ONBOARDING_STEP[key]}`} onClick={() => setEditing(key)} data-testid={`button-expand-${key}`}>Edit</Button>
            </div>
          </li>
        );
      })}</ol></section>)}
      {editing && <StepDialog key={editing} dealId={dealId} stepKey={editing} step={steps.get(editing)} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={surveyAsk} title="Mark the first card batch as processed?" description="This emails the merchant a short survey, unless they already got it." confirmLabel="Mark done" busy={save.isPending} problem={save.isError ? humanErrorMessage(save.error, "The step was not changed. Try again.") : undefined}
        onConfirm={() => save.mutate({ key: "first_batch_processed", changes: { status: "complete" } }, { onSuccess: () => { setSurveyAsk(false); toast({ title: "First card batch marked done" }); } })} onClose={() => setSurveyAsk(false)} testId="dialog-first-batch" />
    </Panel>
  );
  return <div className="space-y-4">{stepsBar}{progress && !showSetupChecklist(progress)
    ? <details className="rounded-lg border bg-card" data-testid="finished-checklist"><summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">Setup checklist, {doneCount} of {MERCHANT_ONBOARDING_STAGE_KEYS.length} done</summary><div className="p-3">{checklist}</div></details>
    : checklist}</div>;
}
