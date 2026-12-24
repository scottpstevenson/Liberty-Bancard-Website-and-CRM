import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { plural } from "@shared/crm-format";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { DealPicker, useDealNames } from "@/components/crm/DealPicker";
import { RowMenu } from "@/components/crm/RowMenu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCompanySearch } from "@/hooks/use-company-search";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { LINK_KINDS, linkedHref, linkedName, linkNote, linkReason, mayBeChance, riskWords, type LinkedRecord } from "@/lib/contact-section-words";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, sectionButton, textLink } from "./shared";

const field = "block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base lg:min-h-9 lg:text-sm";
type Kind = "contact" | "company" | "deal";

function CompanyChoice({ value, onSelect }: { value: { id: number; name: string } | null; onSelect: (value: { id: number; name: string } | null) => void }) {
  const [search, setSearch] = useState("");
  const companies = useCompanySearch({ enabled: !value, query: search });
  if (value) return <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3"><span className="min-w-0 break-words">{value.name}</span><Button type="button" variant="ghost" className="min-h-11" onClick={() => onSelect(null)}>Change</Button></div>;
  return (
    <div className="space-y-2">
      <Input aria-label="Search companies" placeholder="Search by company name" className="min-h-11 text-base lg:text-sm" value={search} onChange={event => setSearch(event.target.value)} data-testid="input-link-company-search" />
      {companies.status === "error" ? <p role="alert" className="text-sm">Companies could not be loaded. <button type="button" className="min-h-11 underline" onClick={companies.retry}>Try again</button></p>
        : companies.status !== "ready" ? <p role="status" className="text-sm text-muted-foreground">Loading companies…</p>
        : <div className="max-h-48 overflow-y-auto rounded-md border">
          {!companies.items.length ? <p className="p-3 text-sm text-muted-foreground">No company you can open has that name.</p> : companies.items.map(company => (
            <button key={company.id} type="button" className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => onSelect({ id: company.id, name: company.legalName })} data-testid={`option-company-${company.id}`}>
              <span className="block break-words">{company.legalName}</span>{company.dba && company.dba !== company.legalName && <span className="block break-words text-muted-foreground">Trades as {company.dba}</span>}
            </button>))}
          {companies.hasMore && <p className="border-t p-3 text-sm text-muted-foreground">More companies match. Type more of the name.</p>}
        </div>}
    </div>
  );
}

function AddLinkDialog({ contactId, onClose, onSaved }: { contactId: number; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<Kind>("contact"), [person, setPerson] = useState<ContactChoice | null>(null), [company, setCompany] = useState<{ id: number; name: string } | null>(null), [deal, setDeal] = useState<number | null>(null);
  const [reason, setReason] = useState("same_owner"), [note, setNote] = useState("");
  const targetId = kind === "contact" ? person?.id : kind === "company" ? company?.id : deal, itself = kind === "contact" && person?.id === contactId;
  const save = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/relationships", {
      sourceEntityType: "contact", sourceEntityId: contactId, targetEntityType: kind, targetEntityId: targetId, relationshipType: reason, note: note.trim() || undefined, source: "manual",
    })).json() as Promise<{ dismissedAt?: string | null }>,
    onSuccess: saved => {
      onSaved();
      // Saving a link that was removed earlier succeeds on the server but leaves it removed. Do not call that added.
      if (saved?.dismissedAt) return;
      toast({ title: "Link added" }); onClose();
    },
  });
  const earlier = save.data?.dismissedAt ? "This link was removed earlier, so it stays under Removed links. Choose a different reason to add it again." : "";
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent data-testid="dialog-add-relationship" aria-busy={save.isPending}>
        <DialogHeader className="text-left"><DialogTitle>Link a Record</DialogTitle><DialogDescription>Show that this contact is connected to another person, company or deal.</DialogDescription></DialogHeader>
        <form id="add-link-form" className="space-y-4" onSubmit={event => { event.preventDefault(); if (targetId && !itself) save.mutate(); }}>
          <div className="space-y-2">
            <Label htmlFor="link-kind">Link to a</Label>
            <select id="link-kind" className={field} value={kind} onChange={event => { setKind(event.target.value as Kind); save.reset(); }} data-testid="select-target-entity-type">
              <option value="contact">Person</option><option value="company">Company</option><option value="deal">Deal</option>
            </select>
          </div>
          {kind === "contact" ? <AuthorizedContactPicker value={person} onSelect={value => { setPerson(value); save.reset(); }} testId="link-contact" />
            : kind === "company" ? <CompanyChoice value={company} onSelect={value => { setCompany(value); save.reset(); }} />
            : <DealPicker value={deal} onChange={value => { setDeal(value); save.reset(); }} testId="link-deal" />}
          {itself && <p role="alert" className="text-sm text-destructive">This is the contact you are on. Choose someone else.</p>}
          <div className="space-y-2">
            <Label htmlFor="link-reason">How they are connected</Label>
            <select id="link-reason" className={field} value={reason} onChange={event => { setReason(event.target.value); save.reset(); }} data-testid="select-relationship-type">
              {LINK_KINDS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-note">Note (optional)</Label>
            <Textarea id="link-note" rows={2} className="text-base lg:text-sm" value={note} onChange={event => setNote(event.target.value)} data-testid="input-relationship-note" />
          </div>
          {(save.isError || earlier) && <p role="alert" className="text-sm text-destructive">{earlier || humanErrorMessage(save.error, "The link was not saved. Try again.")}</p>}
        </form>
        <DialogFooter className="crm-dialog-footer gap-2">
          <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" form="add-link-form" disabled={!targetId || itself || save.isPending} data-testid="button-confirm-add-relationship">{save.isPending ? "Saving…" : "Add link"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RelationshipsTab({ contactId }: { contactId: number }) {
  const { user } = useAuth(), { toast } = useToast(), queryClient = useQueryClient();
  const canManage = user?.role === "admin" || user?.role === "manager";
  const [adding, setAdding] = useState(false), [removing, setRemoving] = useState<LinkedRecord | null>(null);
  const read = useQuery<LinkedRecord[]>({
    queryKey: ["/api/contacts", contactId, "relationships"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/relationships`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Relationships unavailable");
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error("Relationships unavailable");
      return rows;
    },
    enabled: !!contactId && canManage,
  });
  const links = read.data ?? [], active = links.filter(link => !link.dismissedAt), removed = links.filter(link => link.dismissedAt);
  // Only this read knows a partner's name and the last digits of a merchant account.
  const names = useQuery<{ nodes: { id: string; label: string }[] }>({
    queryKey: ["/api/relationships/graph/contact", contactId],
    enabled: canManage && links.some(link => ["mid", "iso_partner"].includes(link.targetEntityType)),
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/relationships/graph/contact/${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Relationship names unavailable");
      return res.json();
    },
  });
  const deals = useDealNames(canManage && links.some(link => link.targetEntityType === "deal"));
  const nameOf = (link: LinkedRecord) => linkedName(link, link.targetEntityType === "deal" ? deals.data?.find(deal => deal.id === link.targetEntityId)?.name
    : ["mid", "iso_partner"].includes(link.targetEntityType) ? names.data?.nodes?.find(node => node.id === `${link.targetEntityType}_${link.targetEntityId}`)?.label : null);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "relationships"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/relationships/graph/contact", contactId] });
  };
  const scan = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/contacts/${contactId}/relationships/scan`)).json(),
    onSuccess: async () => {
      const before = new Set(active.map(link => link.id));
      refresh();
      const found = (await read.refetch()).data?.filter(link => !link.dismissedAt && !before.has(link.id)).length;
      toast({ title: found === undefined ? "Search finished" : found ? `${plural(found, "new link")} found` : "No new links found" });
    },
    onError: error => toast({ title: "Search did not finish", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const riskScan = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/contacts/${contactId}/relationships/risk-scan`)).json() as Promise<{ hasRisk: boolean; relationships: unknown[] }>,
    onSuccess: result => {
      refresh();
      toast(result.hasRisk ? { title: `${plural(result.relationships.length, "link")} to check`, description: "They are listed first.", variant: "destructive" } : { title: "No risky links found" });
    },
    onError: error => toast({ title: "Risk check did not finish", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: async (link: LinkedRecord) => { await apiRequest("DELETE", `/api/relationships/${link.id}`); },
    onSuccess: () => { refresh(); setRemoving(null); toast({ title: "Link removed" }); },
  });

  if (!canManage) return <div data-testid="relationships-tab"><EmptyPanel title="Ask a manager about linked records" testId="relationships-managers-only">Only managers can see which people, companies and deals share a phone number, address or owner with this contact.</EmptyPanel></div>;

  const busy = scan.isPending || riskScan.isPending;
  const actions: ReactNode = <>
    <Button variant="outline" size="sm" className={sectionButton} onClick={() => scan.mutate()} disabled={busy} data-testid="button-scan-relationships"><Search className="h-4 w-4" aria-hidden="true" />{scan.isPending ? "Looking…" : "Find matches"}</Button>
    <Button variant="outline" size="sm" className={sectionButton} onClick={() => riskScan.mutate()} disabled={busy} data-testid="button-risk-scan">{riskScan.isPending ? "Checking…" : "Check for risk"}</Button>
    <Button size="sm" className={sectionButton} onClick={() => setAdding(true)} data-testid="button-add-relationship"><Plus className="h-4 w-4" aria-hidden="true" />Link a record</Button>
  </>;
  const row = (link: LinkedRecord) => {
    const href = linkedHref(link), name = nameOf(link), note = linkNote(link.note);
    return (
      <li key={link.id} className="flex items-start justify-between gap-2 py-3 text-sm" data-testid={`relationship-item-${link.id}`}>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {href ? <Link href={href} className={`-my-3 inline-block break-words py-3 font-medium ${textLink}`} data-testid={`link-relationship-target-${link.id}`}>{name}</Link> : <span className="break-words font-medium">{name}</span>}
            {link.riskFlag && <Chip tone="bad" testId={`badge-risk-${link.id}`}>Check first</Chip>}
          </div>
          <p className="text-muted-foreground">{linkReason(link)}{mayBeChance(link) ? ". This could be chance, so check before you rely on it." : ""}</p>
          {link.riskFlag && <p className="max-w-[70ch] break-words text-destructive" data-testid={`text-risk-reason-${link.id}`}>{riskWords(link.riskReason)}</p>}
          {note && <p className="max-w-[70ch] break-words">{note}</p>}
        </div>
        <RowMenu label={`Actions for ${name}`} testId={`button-relationship-menu-${link.id}`}>
          {href && <DropdownMenuItem asChild><Link href={href}>Open</Link></DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => { remove.reset(); window.setTimeout(() => setRemoving(link), 0); }} data-testid={`button-dismiss-relationship-${link.id}`}>Remove link</DropdownMenuItem>
        </RowMenu>
      </li>
    );
  };
  const risky = active.filter(link => link.riskFlag), rest = active.filter(link => !link.riskFlag);

  return (
    <div className="space-y-4" data-testid="relationships-tab">
      {read.isError ? <LoadProblem what="Linked records" onRetry={() => void read.refetch()} testId="relationships-error" />
        : !read.data ? <SectionLoading label="Loading linked records" />
        : <>
          {risky.length > 0 && <Panel className="border-destructive/50" testId="risk-banner" title="Check these before you send an application" note="They connect this contact to a record with a problem."><ul className="divide-y">{risky.map(row)}</ul></Panel>}
          {active.length === 0 ? <EmptyPanel title="No linked records yet" testId="relationships-empty" action={actions}>Find matches looks for other people and companies with the same phone number, address, owner or tax ID.</EmptyPanel>
            : <Panel title="Linked people and companies" action={actions} testId="relationships-list">
              {rest.length ? <ul className="divide-y">{rest.map(row)}</ul> : <p className="text-sm text-muted-foreground">Every link is in the list above.</p>}
            </Panel>}
          {removed.length > 0 && <details className="rounded-lg border bg-card px-4" data-testid="dismissed-relationships">
            <summary className="cursor-pointer py-3 text-sm font-medium">Removed links ({removed.length})</summary>
            <ul className="divide-y border-t text-sm">{removed.map(link => <li key={link.id} className="py-3 text-muted-foreground" data-testid={`dismissed-item-${link.id}`}>{nameOf(link)}. {linkReason(link)}.</li>)}</ul>
          </details>}
        </>}
      {adding && <AddLinkDialog contactId={contactId} onClose={() => setAdding(false)} onSaved={refresh} />}
      <ConfirmDialog open={!!removing} title={removing ? `Remove the link to ${nameOf(removing)}?` : ""} description="Neither record is deleted. The link moves to Removed links and will not come back the next time you look for matches."
        confirmLabel="Remove link" destructive busy={remove.isPending} problem={remove.isError ? humanErrorMessage(remove.error, "The link was not removed. Try again.") : undefined}
        onConfirm={() => { if (removing) remove.mutate(removing); }} onClose={() => setRemoving(null)} testId="dialog-dismiss-relationship" />
    </div>
  );
}
