/** Record a meeting, email or text that happened outside the CRM. Calls have their own form. */
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { OTHER_CONTACT } from "@shared/call-outcomes";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest, queryClient } from "@/lib/queryClient";

export function LogContactSheet({ open, onClose, contactId, contactName, onCloseAutoFocus }: {
  open: boolean; onClose: () => void; contactId: number; contactName?: string; onCloseAutoFocus?: (event: Event) => void;
}) {
  const { toast } = useToast(), [type, setType] = useState(""), [notes, setNotes] = useState("");
  // The same entry keeps its key, so saving again after a lost answer never adds it twice.
  const attempt = useRef({ entry: "", key: "" });
  const close = () => { setType(""); setNotes(""); save.reset(); onClose(); };
  const save = useMutation({
    mutationFn: async () => {
      const entry = JSON.stringify([contactId, type, notes.trim()]);
      if (attempt.current.entry !== entry) attempt.current = { entry, key: crypto.randomUUID() };
      await apiRequest("POST", "/api/my-day/log-activity", { contactId, type, notes: notes.trim() }, { "Idempotency-Key": attempt.current.key });
    },
    onSuccess: () => {
      attempt.current = { entry: "", key: "" };
      for (const queryKey of [["/api/call-logs"], ["/api/contacts", contactId], ["/api/my-day"]]) void queryClient.invalidateQueries({ queryKey });
      invalidateWorkFacts();
      toast({ title: `${OTHER_CONTACT.find((item) => item.value === type)?.label} saved` });
      close();
    },
  });
  return <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) close(); }} title="Log a meeting, email or text" testId="dialog-log-contact"
    description={`Adds to the history${contactName ? ` of ${contactName}` : ""} and updates when you were last in touch. Nothing is sent.`}
    dirty={!!type || !!notes.trim()} saving={save.isPending} onSubmit={() => { if (type && !save.isPending) save.mutate(); }} submitLabel="Save" submitDisabled={!type}
    submitTestId="button-save-contact-log" cancelTestId="button-cancel-contact-log" onCloseAutoFocus={onCloseAutoFocus}>
    {save.isError && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{humanErrorMessage(save.error)} Your text is still here.</p>}
    <fieldset className="space-y-2"><legend className="text-sm font-medium">What was it?</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{OTHER_CONTACT.map((item) => <Button key={item.value} type="button" variant={type === item.value ? "default" : "outline"} className="min-h-11" aria-pressed={type === item.value}
        onClick={() => setType(item.value)} data-testid={`contact-log-${item.value}`}>{item.label}</Button>)}</div></fieldset>
    <div className="space-y-2"><Label htmlFor="contact-log-notes">What happened? (optional)</Label>
      <Textarea id="contact-log-notes" rows={4} maxLength={1000} className="text-base lg:text-sm" value={notes} onChange={(event) => setNotes(event.target.value)} data-testid="textarea-contact-log-notes" /></div>
  </RecordEditDrawer>;
}
