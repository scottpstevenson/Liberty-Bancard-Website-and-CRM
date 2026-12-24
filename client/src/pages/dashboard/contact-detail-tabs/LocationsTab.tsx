import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import type { Contact } from "@shared/schema";
import { formatMoney, NOT_RECORDED } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { RowMenu } from "@/components/crm/RowMenu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useContacts } from "@/hooks/use-contacts";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { EmptyPanel, FactItem, Facts, LoadProblem, Panel, SectionLoading, sectionButton, textLink } from "./shared";

interface GroupTotals { locationCount: number; totalDeals: number; closedWonCount: number; totalVolume: number }

const nameOf = (contact: Pick<Contact, "companyName" | "firstName" | "lastName">) =>
  contact.companyName?.trim() || [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim() || "Contact without a name";
const placeOf = (contact: Pick<Contact, "city" | "state">) => [contact.city, contact.state].filter(Boolean).join(", ");

function LinkLocationDialog({ contact, linked, onClose, onLinked }: { contact: Contact; linked: Contact[]; onClose: () => void; onLinked: () => void }) {
  const { toast } = useToast();
  const [search, setSearch] = useState(""), [chosen, setChosen] = useState<Contact | null>(null), [label, setLabel] = useState("");
  const results = useContacts({ limit: 50, offset: 0, search: search.trim() || undefined });
  const linkedIds = new Set(linked.map(location => location.id));
  const matches = ((results.data?.data ?? []) as Contact[]).filter(item => item.id !== contact.id && !linkedIds.has(item.id) && !item.archivedAt);
  const save = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/contacts/${contact.id}/locations`, { contactId: chosen!.id, locationName: label.trim() || undefined }); },
    onSuccess: () => { onLinked(); toast({ title: "Location added" }); onClose(); },
  });
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent data-testid="dialog-link-location" aria-busy={save.isPending}>
        <DialogHeader className="text-left"><DialogTitle>Add a Location</DialogTitle><DialogDescription>Choose the contact for that location. It must already be in the CRM.</DialogDescription></DialogHeader>
        <form id="link-location-form" className="space-y-4" onSubmit={event => { event.preventDefault(); if (chosen) save.mutate(); }}>
          {chosen ? <div className="space-y-2">
            <p className="text-sm font-medium">Location</p>
            <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3" data-testid="chosen-location"><span className="min-w-0 break-words py-1">{nameOf(chosen)}</span><Button type="button" variant="ghost" className="min-h-11" onClick={() => { setChosen(null); save.reset(); }}>Change</Button></div>
          </div> : <div className="space-y-2">
            <Label htmlFor="location-search">Location</Label>
            <Input id="location-search" className="min-h-11 text-base lg:text-sm" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name or company" autoComplete="off" data-testid="input-link-contact-search" />
            {results.isError ? <p role="alert" className="text-sm">Contacts could not be searched. <button type="button" className="min-h-11 underline" onClick={() => void results.refetch()}>Try again</button></p>
              : results.isLoading ? <p role="status" className="text-sm text-muted-foreground">Searching…</p>
              : <div className="max-h-56 divide-y overflow-y-auto rounded-md border">
                {matches.length === 0 ? <p role="status" className="p-3 text-sm text-muted-foreground">{search.trim() ? "No other contact you can open has that name." : "There are no other contacts to add."}</p> : matches.map(item => {
                  const person = [item.firstName, item.lastName].filter(Boolean).join(" ").trim(), details = [person !== nameOf(item) ? person : "", placeOf(item)].filter(Boolean).join(", ");
                  return <button key={item.id} type="button" disabled={!!item.parentContactId} className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:bg-transparent" onClick={() => setChosen(item)} data-testid={`option-contact-${item.id}`}>
                    <span className="block break-words font-medium">{nameOf(item)}</span>
                    {(details || item.parentContactId) && <span className="block break-words text-muted-foreground">{item.parentContactId ? "Already a location of another business" : details}</span>}
                  </button>;
                })}
                {(results.data?.data?.length ?? 0) >= 50 && <p className="p-3 text-sm text-muted-foreground">Showing the first 50. Type more of the name.</p>}
              </div>}
          </div>}
          <div className="space-y-2">
            <Label htmlFor="location-label">Name for this location (optional)</Label>
            <Input id="location-label" className="min-h-11 text-base lg:text-sm" placeholder="Downtown" value={label} onChange={event => setLabel(event.target.value)} data-testid="input-location-name" />
          </div>
          {save.isError && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(save.error, "The location was not added. Try again.")}</p>}
        </form>
        <DialogFooter className="crm-dialog-footer gap-2">
          <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose} data-testid="button-cancel-link">Cancel</Button>
          <Button type="submit" form="link-location-form" disabled={!chosen || save.isPending} data-testid="button-confirm-link">{save.isPending ? "Adding…" : "Add location"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** This contact is itself one location of a larger business. The server allows only one level, so nothing can be added under it. */
function MainBusiness({ contact }: { contact: Contact }) {
  const read = useQuery<(Contact & { restricted?: boolean }) | null>({ queryKey: [`/api/contacts/${contact.id}/parent`] });
  if (read.isError) return <LoadProblem what="The main business" onRetry={() => void read.refetch()} testId="parent-error" />;
  if (read.isPending) return <SectionLoading label="Loading the main business" />;
  return (
    <Panel title="Part of a larger business" testId="location-parent">
      <p className="text-sm">{contact.locationName ? `This is the ${contact.locationName} location of ` : "This is one location of "}
        {read.data?.restricted ? <span className="font-medium">{nameOf(read.data)}</span> : read.data ? <Link href={`/dashboard/contacts/${read.data.id}?section=locations`} className={`-my-3 inline-block break-words py-3 font-medium ${textLink}`} data-testid="link-parent-business">{nameOf(read.data)}</Link> : "a business that is no longer in the CRM"}.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">Add or remove locations from the main business.</p>
    </Panel>
  );
}

export function LocationsTab({ contact }: { contact: Contact }) {
  return <div className="space-y-4" data-testid="locations-tab">{contact.parentContactId ? <MainBusiness contact={contact} /> : <LocationList contact={contact} />}</div>;
}

function LocationList({ contact }: { contact: Contact }) {
  const { toast } = useToast(), queryClient = useQueryClient();
  const [adding, setAdding] = useState(false), [removing, setRemoving] = useState<Contact | null>(null);
  const read = useQuery<Contact[]>({
    queryKey: ["/api/contacts", contact.id, "locations"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contact.id}/locations`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Linked locations could not be loaded.");
      return res.json();
    },
    enabled: !!contact.id,
  });
  const locations = read.data ?? [];
  const totals = useQuery<GroupTotals>({
    queryKey: ["/api/contacts", contact.id, "group-kpis"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contact.id}/group-kpis`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Group totals could not be loaded.");
      return res.json();
    },
    enabled: !!contact.id && locations.length > 0,
  });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["/api/contacts", contact.id] }); };
  const remove = useMutation({
    mutationFn: async (location: Contact) => { await apiRequest("DELETE", `/api/contacts/${contact.id}/locations/${location.id}`); },
    onSuccess: () => { refresh(); setRemoving(null); toast({ title: "Location removed from this business" }); },
  });
  const several = useMutation({
    mutationFn: async (isParentAccount: boolean) => { await apiRequest("PUT", `/api/contacts/${contact.id}`, { isParentAccount, expectedVersion: contact.editVersion, expectedValues: { isParentAccount: contact.isParentAccount ?? null } }); },
    onSuccess: (_, on) => { refresh(); toast({ title: on ? "Marked as having several locations" : "Marked as a single location" }); },
    onError: error => { refresh(); toast({ title: "This was not saved", description: humanErrorMessage(error), variant: "destructive" }); },
  });
  const addButton = <Button size="sm" variant="outline" className={sectionButton} onClick={() => setAdding(true)} data-testid="button-link-location"><Plus className="h-4 w-4" aria-hidden="true" />Add a location</Button>;

  if (read.isError) return <LoadProblem what="Locations" onRetry={() => void read.refetch()} testId="locations-error" />;
  if (!read.data) return <SectionLoading label="Loading locations" />;
  return <>
    {locations.length === 0 ? <EmptyPanel title="No other locations yet" testId="empty-locations" action={addButton}>If this business has more than one shop, add the contact for each one. You can then see their deals together.</EmptyPanel>
      : <Panel title={<>Locations <span className="font-normal text-muted-foreground" data-testid="badge-location-count">{locations.length}</span></>} action={addButton}>
        <ul className="divide-y">{locations.map(location => {
          const name = nameOf(location), person = [location.firstName, location.lastName].filter(Boolean).join(" ").trim(), place = placeOf(location);
          return (
            <li key={location.id} className="flex items-start justify-between gap-2 py-3 text-sm" data-testid={`location-row-${location.id}`}>
              <div className="min-w-0 flex-1 space-y-1">
                <Link href={`/dashboard/contacts/${location.id}`} className={`-my-3 inline-block break-words py-3 font-medium ${textLink}`} data-testid={`link-location-name-${location.id}`}>{name}</Link>
                {location.locationName && <p className="break-words" data-testid={`badge-location-label-${location.id}`}>{location.locationName}</p>}
                <p className="break-words text-muted-foreground">{[person && person !== name ? person : "", place || "No city recorded"].filter(Boolean).join(", ")}</p>
              </div>
              <RowMenu label={`Actions for ${name}`} testId={`button-location-menu-${location.id}`}>
                <DropdownMenuItem asChild data-testid={`button-open-location-${location.id}`}><Link href={`/dashboard/contacts/${location.id}`}>Open contact</Link></DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { remove.reset(); window.setTimeout(() => setRemoving(location), 0); }} data-testid={`button-unlink-location-${location.id}`}>Remove from this business</DropdownMenuItem>
              </RowMenu>
            </li>
          );
        })}</ul>
      </Panel>}
    {locations.length > 0 && (totals.isError ? <LoadProblem what="Totals for all locations" onRetry={() => void totals.refetch()} testId="group-kpi-error" />
      : !totals.data ? <SectionLoading label="Loading totals" />
      : <Panel title="All locations together" note="This contact and its locations." testId="group-kpi-summary">
        <Facts className="lg:grid-cols-3">
          <FactItem label="Deals" testId="kpi-deals">{totals.data.totalDeals}</FactItem>
          <FactItem label="Deals won" testId="kpi-closed-won">{totals.data.closedWonCount}</FactItem>
          {/* Zero is also what an unrecorded amount adds up to, so it is never shown as a real total. */}
          <FactItem label="Card volume written on deals" testId="kpi-volume">{totals.data.totalVolume > 0 ? formatMoney(totals.data.totalVolume) : NOT_RECORDED}</FactItem>
        </Facts>
      </Panel>)}
    {(locations.length === 0 || !contact.isParentAccount) && <div className="flex items-center justify-between gap-4 rounded-lg border bg-card p-4">
      <div className="min-w-0"><Label htmlFor="several-locations" className="text-sm font-medium">This business has several locations</Label><p className="text-sm text-muted-foreground">Turns on by itself when you add a location.</p></div>
      <span className="flex min-h-11 min-w-11 items-center justify-end"><Switch id="several-locations" checked={!!contact.isParentAccount} disabled={several.isPending} onCheckedChange={on => several.mutate(on)} data-testid="switch-parent-account" /></span>
    </div>}
    {adding && <LinkLocationDialog contact={contact} linked={locations} onClose={() => setAdding(false)} onLinked={refresh} />}
    <ConfirmDialog open={!!removing} title={removing ? `Remove ${nameOf(removing)} from this business?` : ""} description="The contact stays in the CRM with its deals and notes. It just stops being listed as a location here." confirmLabel="Remove location" destructive
      busy={remove.isPending} problem={remove.isError ? humanErrorMessage(remove.error, "The location was not removed. Try again.") : undefined} onConfirm={() => { if (removing) remove.mutate(removing); }} onClose={() => setRemoving(null)} testId="dialog-unlink-location" />
  </>;
}
