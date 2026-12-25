import { useId, useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { contactLifecycleStates, contactStatuses, readableCode } from "@/lib/record-text";
import { readSaveProblem } from "@/lib/record-save-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VERTICALS } from "@shared/schema";
import { plural } from "@shared/crm-format";
import { toast } from "@/hooks/use-toast";
import { RecordEditDrawer } from "./RecordEditDrawer";

export type ContactChange = "status" | "owner" | "lifecycle" | "vertical";
export type ChangeableContact = { id: number; label: string; editVersion: number; status: string | null; rawVertical?: string | null; assignedTo?: string | null };
type Agent = { id: number; email: string; firstName?: string | null; lastName?: string | null; status?: string };
type Outcome = { id: number; label: string; reason: string | null };

const names: Record<ContactChange, string> = { status: "Status", owner: "Owner", lifecycle: "Lifecycle stage", vertical: "Industry" };
const NO_OWNER = "none";
const select = "h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm";

function send(contact: ChangeableContact, change: ContactChange, value: string) {
  const path = `/api/contacts/${contact.id}`;
  // The value this list showed travels with the change, so a background update passes and a person's edit is never overwritten.
  if (change === "status") return apiRequest("PUT", path, { status: value, expectedVersion: contact.editVersion, expectedValues: { status: contact.status ?? null } });
  if (change === "vertical") return apiRequest("PUT", path, { vertical: value, expectedVersion: contact.editVersion, expectedValues: { vertical: contact.rawVertical ?? null } });
  if (change === "owner") return apiRequest("PATCH", `${path}/assign`, { assignedTo: value === NO_OWNER ? null : value });
  return apiRequest("PUT", `${path}/lifecycle-override`, { targetState: value });
}

/** One change to one or several contacts. Each contact is saved on its own and every refusal is listed with its reason. */
export function ContactChangeDrawer({ contacts, changes, onClose, onSaved }: {
  contacts: ChangeableContact[];
  changes: ContactChange[];
  onClose: () => void;
  /** Contacts that were not saved, so the list can keep them ticked. */
  onSaved: (notSaved: number[]) => void;
}) {
  const id = useId(), [change, setChange] = useState(changes[0]), [value, setValue] = useState("");
  const [done, setDone] = useState<number | null>(null), [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const agents = useCrmQuery<Agent[]>({ queryKey: ["/api/agents"], enabled: changes.includes("owner") });
  const one = contacts.length === 1 ? contacts[0] : null, saving = done !== null && !outcomes;
  const valid = !!value;
  async function save() {
    setDone(0);
    const results: Outcome[] = [], waiting = [...contacts];
    await Promise.all(Array.from({ length: Math.min(4, waiting.length) }, async () => {
      for (let contact = waiting.shift(); contact; contact = waiting.shift()) {
        let reason: string | null = null;
        try { await send(contact, change, value); } catch (error) {
          const problem = readSaveProblem(error, "contact"), other = problem.conflicts[0];
          reason = other ? `${names[change]} was changed to ${other.current ? String(other.current) : "empty"} by someone else.` : problem.message;
        }
        results.push({ id: contact.id, label: contact.label, reason });
        setDone(results.length);
      }
    }));
    const refused = results.filter((row) => row.reason);
    onSaved(refused.map((row) => row.id));
    if (refused.length) setOutcomes(results);
    else { onClose(); toast({ title: one ? `${names[change]} saved` : `${plural(contacts.length, "contact")} saved` }); }
  }
  const refused = outcomes?.filter((row) => row.reason) ?? [];
  const title = outcomes ? "Result" : one ? `Change ${names[change].toLowerCase()}` : `Change ${plural(contacts.length, "contact")}`;
  return <RecordEditDrawer open onOpenChange={(open) => { if (!open) onClose(); }} title={title} description={one?.label} testId="contact-change-drawer"
    dirty={!outcomes && !!value} saving={saving} onSubmit={outcomes ? undefined : () => void save()} submitLabel={one ? "Save" : `Save ${plural(contacts.length, "contact")}`} submitDisabled={!valid}
    submitTestId="save-contact-change" cancelTestId="cancel-contact-change" cancelLabel={outcomes ? "Close" : "Cancel"}>
    {outcomes ? <div role="status" className="space-y-3 text-sm" data-testid="contact-change-result">
      <p className="font-medium">{plural(outcomes.length - refused.length, "contact")} saved. {plural(refused.length, "contact")} not saved.</p>
      <ul className="divide-y">{refused.map((row) => <li key={row.id} className="py-3"><p className="break-words font-medium">{row.label}</p><p>{row.reason}</p></li>)}</ul>
      {!one && <p className="text-muted-foreground">The contacts that were not saved stay ticked in the list.</p>}
    </div> : <fieldset disabled={saving} className="space-y-4">
      {changes.length > 1 && <div className="space-y-1.5"><Label htmlFor={`${id}-what`}>What to change</Label>
        <select id={`${id}-what`} className={select} value={change} onChange={(event) => { setChange(event.target.value as ContactChange); setValue(""); }}>{changes.map((key) => <option key={key} value={key}>{names[key]}</option>)}</select></div>}
      <div className="space-y-1.5"><Label htmlFor={`${id}-value`}>New {names[change].toLowerCase()}</Label>
        <select id={`${id}-value`} className={select} value={value} onChange={(event) => setValue(event.target.value)} data-testid="contact-change-value">
            <option value="">Choose…</option>
            {change === "status" && contactStatuses.map((status) => <option key={status}>{status}</option>)}
            {change === "lifecycle" && contactLifecycleStates.map((state) => <option key={state} value={state}>{readableCode(state)}</option>)}
            {change === "vertical" && VERTICALS.map((vertical) => <option key={vertical} value={vertical}>{readableCode(vertical)}</option>)}
            {change === "owner" && <><option value={NO_OWNER}>No owner</option>{agents.data?.filter((agent) => !agent.status || agent.status === "active").map((agent) => <option key={agent.id} value={agent.email}>{[agent.firstName, agent.lastName].filter(Boolean).join(" ") || agent.email}</option>)}</>}
          </select>
        {change === "owner" && agents.isError && <p role="alert" className="text-sm">Staff could not be loaded. <Button type="button" variant="outline" size="sm" onClick={() => void agents.refetch()}>Try again</Button></p>}
      </div>
      {saving && !one && <p role="status" className="text-sm">{done} of {contacts.length} done</p>}
    </fieldset>}
  </RecordEditDrawer>;
}
