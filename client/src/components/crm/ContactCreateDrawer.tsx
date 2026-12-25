import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreateContact } from "@/hooks/use-contacts";
import { toast } from "@/hooks/use-toast";
import { readSaveProblem, type SaveProblem } from "@/lib/record-save-error";
import { VERTICALS } from "@shared/schema";
import { RecordEditDrawer, SaveProblemNotice } from "./RecordEditDrawer";

const fields = [
  { key: "firstName", label: "First name", required: true, testId: "input-create-contact-first-name", autoComplete: "off" },
  { key: "lastName", label: "Last name", required: true, testId: "input-create-contact-last-name", autoComplete: "off" },
  { key: "phone", label: "Phone", required: true, type: "tel", testId: "input-create-contact-phone", autoComplete: "off" },
  { key: "email", label: "Email", required: true, type: "email", testId: "input-create-contact-email", autoComplete: "off" },
  { key: "companyName", label: "Company", required: true, wide: true, testId: "input-create-contact-company", autoComplete: "off" },
] as const;
type Key = typeof fields[number]["key"] | "vertical" | "notes";
const blank: Record<Key, string> = { firstName: "", lastName: "", phone: "", email: "", companyName: "", vertical: "", notes: "" };

function fieldError(key: Key, value: string): string | null {
  const field = fields.find((item) => item.key === key);
  if (field?.required && !value.trim()) return `Enter ${field.label.toLowerCase()}.`;
  if (key === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "Enter a full email address, such as name@company.com.";
  if (key === "phone" && value && value.replace(/\D/g, "").length < 7) return "Enter a full phone number.";
  return null;
}

export function ContactCreateDrawer({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated?: (contact: { id: number }) => void }) {
  const id = useId(), create = useCreateContact({ quiet: true });
  const [draft, setDraft] = useState(blank), [shown, setShown] = useState<Partial<Record<Key, boolean>>>({}), [problem, setProblem] = useState<SaveProblem | null>(null);
  const reset = () => { setDraft(blank); setShown({}); setProblem(null); };
  const dirty = Object.values(draft).some(Boolean);
  const errorFor = (key: Key) => (shown[key] ? fieldError(key, draft[key]) : null);
  const change = (key: Key, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  async function save() {
    const wrong = fields.find((field) => fieldError(field.key, draft[field.key]));
    if (wrong) {
      setShown(Object.fromEntries(fields.map((field) => [field.key, true])));
      document.getElementById(`${id}-${wrong.key}`)?.focus();
      return;
    }
    setProblem(null);
    try {
      const contact = await create.mutateAsync({ firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), phone: draft.phone.trim(), email: draft.email.trim(), companyName: draft.companyName.trim(), vertical: draft.vertical || undefined, notes: draft.notes || undefined, status: "New" });
      if (contact._intakeOutcome === "matched_existing") {
        // The server opened the saved record and kept it as it was, so what was typed stays on screen.
        setProblem({ status: null, code: null, message: "This person is already in the CRM with the same name and email, so nothing was added or changed.", existingContactId: contact.id, currentVersion: null, conflicts: [] });
        return;
      }
      reset();
      onOpenChange(false);
      toast({ title: "Contact saved", description: [contact.firstName, contact.lastName].filter(Boolean).join(" ") });
      onCreated?.(contact);
    } catch (error) {
      setProblem(readSaveProblem(error, "contact"));
    }
  }
  return <RecordEditDrawer open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }} title="Add contact" description="Fields marked * are required." testId="dialog-create-contact"
    dirty={dirty} saving={create.isPending} onSubmit={() => void save()} submitLabel="Save" submitTestId="button-save-new-contact" cancelTestId="button-cancel-new-contact">
    <SaveProblemNotice problem={problem} />
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => {
        const error = errorFor(field.key), inputId = `${id}-${field.key}`;
        return <div key={field.key} className={"wide" in field ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
          <Label htmlFor={inputId}>{field.label} <span aria-hidden="true" className="text-destructive">*</span></Label>
          <Input id={inputId} data-testid={field.testId} type={"type" in field ? field.type : "text"} autoComplete={field.autoComplete} aria-required="true" maxLength={250} value={draft[field.key]} disabled={create.isPending}
            aria-invalid={!!error} aria-describedby={error ? `${inputId}-error` : undefined}
            onChange={(event) => change(field.key, event.target.value)} onBlur={() => { if (draft[field.key]) setShown((current) => ({ ...current, [field.key]: true })); }} />
          {error && <p id={`${inputId}-error`} className="text-sm text-destructive">{error}</p>}
        </div>;
      })}
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-vertical`}>Industry</Label>
        <select id={`${id}-vertical`} data-testid="select-contact-vertical" className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={draft.vertical} disabled={create.isPending} onChange={(event) => change("vertical", event.target.value)}>
          <option value="">Not recorded</option>
          {VERTICALS.map((vertical) => <option key={vertical} value={vertical}>{vertical}</option>)}
        </select>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-notes`}>Notes</Label>
        <Textarea id={`${id}-notes`} data-testid="input-contact-notes" rows={3} maxLength={10000} value={draft.notes} disabled={create.isPending} onChange={(event) => change("notes", event.target.value)} />
      </div>
    </div>
  </RecordEditDrawer>;
}
