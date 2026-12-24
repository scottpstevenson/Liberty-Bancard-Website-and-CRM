import { useId } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type StaffOption = { id: string; email: string; role: string; name: string; eligible: boolean };
type StaffOptions = { items: StaffOption[]; restricted: boolean; linkedOwner: string | null; reason: string | null };
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Choose a person, not an address. Lists active staff only; the server checks the choice again when it is saved.
 *  Work linked to a contact or opportunity belongs to that record's owner, so only that person is offered. */
export function StaffPicker({ value, onChange, label = "Assigned to", contactId, dealId, allowUnassigned = true, disabled = false, testId, enabled = true }: {
  value: string; onChange: (email: string) => void; label?: string; contactId?: number | null; dealId?: number | null;
  allowUnassigned?: boolean; disabled?: boolean; testId?: string; enabled?: boolean;
}) {
  const id = useId();
  const params = new URLSearchParams();
  if (contactId) params.set("contactId", String(contactId));
  if (dealId) params.set("dealId", String(dealId));
  const query = useCrmQuery<StaffOptions>({ queryKey: [`/api/operations/staff-options${params.size ? `?${params}` : ""}`], enabled });
  const items = query.data?.items ?? [];
  const current = items.find(person => same(person.email, value));
  const choices = items.filter(person => person.eligible || person === current);
  const note = query.data?.reason ?? (query.data?.restricted && query.data.linkedOwner ? `Linked work stays with the record's owner, ${query.data.linkedOwner}.` : null);
  return <div className="min-w-0 space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <select id={id} data-testid={testId} value={current?.email ?? value} disabled={disabled || !query.data} aria-describedby={note || query.isError ? `${id}-note` : undefined}
      onChange={event => onChange(event.target.value)} className="block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base disabled:opacity-60 sm:text-sm">
      {!query.data && <option value={value}>{query.isError ? "Staff list unavailable" : "Loading staff…"}</option>}
      {query.data && (allowUnassigned || !value) && <option value="">{allowUnassigned ? "Unassigned" : "Choose a person"}</option>}
      {query.data && value && !current && <option value={value} disabled>Former owner, no active login</option>}
      {choices.map(person => <option key={person.id} value={person.email}>{person.name}</option>)}
    </select>
    {query.isError ? <p id={`${id}-note`} role="alert" className="text-xs">The staff list could not be loaded. <Button type="button" variant="ghost" size="sm" className="h-auto p-0 underline" onClick={() => void query.refetch()}>Try again</Button></p>
      : note && <p id={`${id}-note`} className="text-xs text-muted-foreground">{note}</p>}
  </div>;
}
