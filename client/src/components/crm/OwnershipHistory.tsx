import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { apiRequest } from "@/lib/queryClient";
import { readSaveProblem, type SaveProblem } from "@/lib/record-save-error";
import { calendarDay, ownershipEventLabel, ownershipEventTypes, todayForInput } from "@/lib/ownership-events";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { RecordEditDrawer, SaveProblemNotice } from "@/components/crm/RecordEditDrawer";
import { RowMenu } from "@/components/crm/RowMenu";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Panel, sectionButton } from "@/pages/dashboard/contact-detail-tabs/shared";

type OwnershipEvent = { id: number; eventType: string; counterpartyName: string | null; eventDate: string | null; note: string | null };
const ids = {
  company: { card: "card-company-ma-events", add: "btn-add-company-ma-event", none: "no-company-ma-events", row: "company-ma-event-", remove: "btn-delete-company-ma-event-", save: "btn-submit-company-ma-event", type: "select-company-event-type", party: "input-company-counterparty", date: "input-company-event-date", note: "input-company-event-note" },
  contact: { card: "card-ma-events", add: "btn-add-ma-event", none: "no-ma-events", row: "ma-event-", remove: "btn-delete-ma-event-", save: "btn-submit-ma-event", type: "select-event-type", party: "input-counterparty-name", date: "input-event-date", note: "input-event-note" },
} as const;
const blank = () => ({ eventType: "acquired", counterpartyName: "", eventDate: todayForInput(), note: "" });

/** Sales, mergers, rebrands and closures. Everyone who can open the record reads them; managers add and delete. */
export function OwnershipHistory({ entity, entityId }: { entity: "company" | "contact"; entityId: number }) {
  const { user } = useAuth(), canManage = user?.role === "admin" || user?.role === "manager";
  const { toast } = useOwnedToast(), qc = useQueryClient(), id = ids[entity];
  const [open, setOpen] = useState(false), [problem, setProblem] = useState<SaveProblem | null>(null);
  const [party, setParty] = useState<ContactChoice | null>(null), [form, setForm] = useState(blank);
  const queryKey = ["/api/ma-events", entity, entityId];
  const { data, isLoading, isError, refetch } = useQuery<OwnershipEvent[]>({
    queryKey,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/ma-events?entityType=${entity}&entityId=${entityId}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Ownership history is unavailable");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Ownership history is incomplete");
      return rows;
    },
  });
  const create = useMutation({
    // The server refuses an empty value, so a blank answer is left out.
    mutationFn: () => apiRequest("POST", "/api/ma-events", { entityType: entity, entityId, eventType: form.eventType, eventDate: form.eventDate,
      counterpartyName: (party?.name ?? form.counterpartyName.trim()) || undefined, counterpartyContactId: party?.id, note: form.note.trim() || undefined }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey }); setOpen(false); setParty(null); setForm(blank()); toast({ title: "Ownership event saved" }); },
    onError: (error) => setProblem(readSaveProblem(error, "event")),
  });
  const remove = useMutation({
    mutationFn: (eventId: number) => apiRequest("DELETE", `/api/ma-events/${eventId}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey }); toast({ title: "Event deleted" }); },
    onError: (error) => toast({ title: "Event not deleted", description: readSaveProblem(error, "event").message, variant: "destructive" }),
  });
  return (
    <Panel title="Ownership history" testId={id.card} action={canManage && <Button size="sm" variant="outline" className={sectionButton} onClick={() => { setProblem(null); setOpen(true); }} data-testid={id.add}>Add event</Button>}>
      {isLoading ? <p className="text-sm text-muted-foreground" role="status">Loading ownership history…</p>
        : isError || !data ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm"><p>Ownership history could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void refetch()}>Try again</Button></div>
        : !data.length ? <p className="text-sm text-muted-foreground" data-testid={id.none}>No sale, merger or rebrand is recorded.</p>
        : <ul className="divide-y text-sm">{data.map(event => (
          <li key={event.id} className="flex items-start justify-between gap-2 py-3 first:pt-0" data-testid={`${id.row}${event.id}`}>
            <div className="min-w-0 break-words"><p className="font-medium">{ownershipEventLabel(event.eventType)}{event.counterpartyName && `: ${event.counterpartyName}`}</p><p className="text-muted-foreground">{calendarDay(event.eventDate)}</p>{event.note && <p>{event.note}</p>}</div>
            {canManage && <RowMenu label={`Actions for ${ownershipEventLabel(event.eventType).toLowerCase()}, ${calendarDay(event.eventDate)}`}><DropdownMenuItem className="text-destructive" disabled={remove.isPending} data-testid={`${id.remove}${event.id}`} onSelect={() => { if (window.confirm("Delete this ownership event? This cannot be undone.")) remove.mutate(event.id); }}>Delete event</DropdownMenuItem></RowMenu>}
          </li>))}</ul>}
      <RecordEditDrawer open={open} onOpenChange={setOpen} title="Add ownership event" description="A sale, merger, rebrand or closure of this business." dirty={!!(party || form.counterpartyName || form.note)} saving={create.isPending}
        onSubmit={() => { setProblem(null); create.mutate(); }} submitLabel="Save" submitDisabled={!form.eventDate} submitTestId={id.save}>
        <SaveProblemNotice problem={problem} />
        <div className="space-y-1.5"><Label htmlFor="ma-event-type">What happened</Label><select id="ma-event-type" data-testid={id.type} className="h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm" value={form.eventType} onChange={(e) => setForm((f) => ({ ...f, eventType: e.target.value }))}>{Object.entries(ownershipEventTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-1.5"><Label>Other party (contact)</Label><AuthorizedContactPicker value={party} onSelect={setParty} label="Other party" testId="counterparty" /><p className="text-sm text-muted-foreground">Optional. Leave blank if they are not a contact here.</p></div>
        {!party && <div className="space-y-1.5"><Label htmlFor="ma-event-party">Other party (name)</Label><Input id="ma-event-party" maxLength={250} value={form.counterpartyName} onChange={(e) => setForm((f) => ({ ...f, counterpartyName: e.target.value }))} data-testid={id.party} /></div>}
        <div className="space-y-1.5"><Label htmlFor="ma-event-date">Date</Label><Input id="ma-event-date" type="date" value={form.eventDate} onChange={(e) => setForm((f) => ({ ...f, eventDate: e.target.value }))} data-testid={id.date} /></div>
        <div className="space-y-1.5"><Label htmlFor="ma-event-note">Note</Label><Textarea id="ma-event-note" rows={3} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} data-testid={id.note} /></div>
      </RecordEditDrawer>
    </Panel>
  );
}
