/** Log a call from a contact or from Home: the shared form in the standard side panel. */
import { useEffect, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { LogCallFields, callIsDirty, callNotSaved, callPayload, emptyCall, saveCallLabel, useSaveCall } from "@/components/crm/LogCallForm";

export function LogCallSheet({ open, onClose, contactId, contactName, detail, dealId, canAddTask = true, onCloseAutoFocus }: {
  open: boolean;
  onClose: () => void;
  contactId: number;
  contactName?: string;
  /** Business and stage, so the person can see they are on the right record. */
  detail?: string;
  dealId?: number | null;
  canAddTask?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { toast } = useToast(), { save, saving } = useSaveCall();
  const [draft, setDraft] = useState(emptyCall), [problem, setProblem] = useState("");
  const reset = () => { setDraft(emptyCall); setProblem(""); };
  // Notes belong to one person, so opening someone else's record starts empty.
  useEffect(reset, [contactId]);
  const submit = async () => {
    setProblem("");
    try {
      const saved = await save(contactId, { dealId: dealId ?? undefined, ...callPayload(draft) });
      if (!saved) return;
      toast({ title: draft.followUp ? "Call and follow-up task saved" : "Call saved" });
      reset(); onClose();
    } catch (error) { setProblem(callNotSaved(error)); }
  };
  return <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) { reset(); onClose(); } }} title="Log a call" description={[contactName, detail].filter(Boolean).join(", ") || "Save how the call went and what happens next."} testId="dialog-log-call"
    dirty={callIsDirty(draft)} saving={saving} onSubmit={() => void submit()} submitLabel={saveCallLabel(draft)} submitDisabled={!draft.outcome}
    submitTestId="button-save-call-log" cancelTestId="button-cancel-call-log" onCloseAutoFocus={onCloseAutoFocus}>
    {problem && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{problem}</p>}
    <LogCallFields draft={draft} onChange={setDraft} canFollowUp={canAddTask} />
  </RecordEditDrawer>;
}
