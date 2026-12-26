import { mayDiscard } from "@/lib/discard-changes";
import { useState, useEffect, useMemo } from "react";
import { useMutation, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { trackPhoneCallClick } from "@/lib/analytics";
import { ArrowUpRight, ChevronDown, ChevronRight, Loader2, Mail, Phone, Plus, RefreshCw, Search, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NextStepText, dealNames } from "@/components/pipeline/DealBoard";
import { SelectField } from "@/components/pipeline/PipelineFilters";
import { DealCompanyPicker, MonthlyVolumeField, keepDialogForPicker, volumeInputValue, type LinkedCompany } from "@/components/pipeline/deal-fields";
import { DealChangedError, currentDealVersion, dealCreatedToast, dealSaveError, readDeal, saveDealFields, type DealRow } from "@/lib/save-deal";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import { businessInputToInstant, instantToBusinessInput } from "@shared/business-time";
import { formatPhone, plural } from "@shared/crm-format";
import { dealSummary, dealVolumeTotals, parseMonthlyVolume, wonDealGaps, wonGapMessage } from "@shared/deal-summary";
import { SALES_STAGES } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import {useRetainedLocalIntent} from "@/hooks/use-retained-local-intent";
import { useToast } from "@/hooks/use-toast";
import { stopped } from "@/components/crm/ReachLinks";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";

const CACHE_KEY = "mobile_deals_cache";
function getCached(actorId: string) {
  if (!actorId) return null;
  try { return JSON.parse(localStorage.getItem(`${CACHE_KEY}_${actorId}`) || "null"); } catch { return null; }
}
function setCached(actorId: string, data: any) {
  if (!actorId) return;
  try { localStorage.setItem(`${CACHE_KEY}_${actorId}`, JSON.stringify(data)); } catch {}
}

const EMPTY_DRAFT = { contactId: null as number | null, title: "", volume: "", nextAction: "", owner: "" };
const contactLabel = (contact: any): string => `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || contact.companyName || "Name not recorded";
const sheet = "flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0";
const footer = "shrink-0 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]";

/** Active team members who can own a deal. The stored owner is an email address; people see the name. */
function useOwnerChoices(enabled: boolean, current?: { owner?: string | null; ownerName?: string | null }) {
  const team = useQuery<any[]>({
    queryKey: ["/api/agents"], enabled,
    queryFn: async ({ signal }) => {
      const rows = await (await apiRequest("GET", "/api/agents", undefined, undefined, signal)).json();
      if (!Array.isArray(rows)) throw new Error("The team list could not be read.");
      return rows;
    },
  });
  const options = (team.data ?? []).filter((agent) => agent.status === "active" && agent.email)
    .map((agent) => ({ value: String(agent.email).toLowerCase(), label: `${agent.firstName || ""} ${agent.lastName || ""}`.trim() || agent.name || agent.email }));
  const owner = current?.owner?.toLowerCase();
  if (owner && !options.some((option) => option.value === owner)) options.push({ value: owner, label: dealSummary({ owner, ownerName: current?.ownerName }).owner.name });
  return { options, failed: team.isError };
}

// ─── New Deal ────────────────────────────────────────────────────────────────

function CreateDealSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const rep = useAuth().user?.role === "agent";
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [pipeline, setPipeline] = useState<"sales" | "onboarding">("sales");
  const [contactSearch, setContactSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showContactList, setShowContactList] = useState(false);
  const [error, setError] = useState("");
  const owners = useOwnerChoices(open && !rep);
  const edit = (change: Partial<typeof EMPTY_DRAFT>) => { setError(""); setDraft((current) => ({ ...current, ...change })); };

  useEffect(() => {
    if (!open) return;
    setDraft(EMPTY_DRAFT); setPipeline("sales"); setContactSearch(""); setDebouncedSearch(""); setShowContactList(false); setError("");
  }, [open]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(contactSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [contactSearch]);

  const { data: contactResults, isFetching: searchingContacts, isError: contactsError, refetch: retryContacts } = useQuery<{ data: any[] }>({
    queryKey: ["/api/contacts", { search: debouncedSearch, newDeal: true }],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/contacts?search=${encodeURIComponent(debouncedSearch)}&limit=10`, undefined, undefined, signal)).json(),
    enabled: open && showContactList && debouncedSearch.length > 0,
    staleTime: 30000,
  });
  const contacts = contactResults?.data ?? [];

  const createMutation = useMutation({
    mutationFn: async () => {
      const volume = parseMonthlyVolume(draft.volume);
      if (!volume.ok) throw new Error(volume.message);
      if (rep && !draft.contactId) throw new Error("Choose one of your contacts first. A deal you create has to belong to a contact assigned to you.");
      return (await apiRequest("POST", "/api/deals", {
        name: draft.title.trim(), pipeline, stage: pipeline === "sales" ? "New Lead" : "Contract Sent",
        contactId: draft.contactId ?? undefined, totalVolume: volume.value ?? undefined, nextAction: draft.nextAction.trim() || undefined,
        // The server records a rep as the owner of the deals they create.
        ...(rep || !draft.owner ? {} : { owner: draft.owner }),
      })).json();
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast(dealCreatedToast(created));
      onClose();
    },
    onError: (err: Error) => setError(getApiErrorMessage(err, "The deal was not created. Check your connection, then try again.")),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !createMutation.isPending && mayDiscard(JSON.stringify(draft) !== JSON.stringify(EMPTY_DRAFT))) onClose(); }}>
      <DialogContent className={sheet} data-testid="mobile-dialog-create-deal">
        <DialogHeader className="shrink-0 border-b px-4 py-6 pr-14 text-left">
          <DialogTitle>New deal</DialogTitle>
          <DialogDescription className="sr-only">Choose a contact, then add what you know about the deal.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="mobile-deal-contact">Contact</Label>
            <div className="relative">
              <Input id="mobile-deal-contact" data-testid="input-deal-contact-search" value={contactSearch} placeholder="Search contacts" autoComplete="off"
                onChange={(e) => { setContactSearch(e.target.value); setShowContactList(true); edit({ contactId: null }); }} />
              {searchingContacts && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
            </div>
            {contactsError && <p className="text-sm" role="alert">Contacts could not be searched. <button type="button" className="min-h-11 font-medium underline" onClick={() => void retryContacts()}>Try again</button></p>}
            {showContactList && debouncedSearch && !searchingContacts && !contactsError && (contacts.length ? (
              <ul className="max-h-56 overflow-y-auto rounded-md border" aria-label="Matching contacts">
                {contacts.map((contact: any) => (
                  <li key={contact.id}>
                    <button type="button" className="flex min-h-11 w-full flex-col justify-center px-3 py-1.5 text-left text-sm hover:bg-muted" data-testid={`option-deal-contact-${contact.id}`}
                      onClick={() => { edit({ contactId: contact.id, title: draft.title || contact.companyName || contactLabel(contact) }); setContactSearch(contactLabel(contact)); setShowContactList(false); }}>
                      <span className="font-medium">{contactLabel(contact)}</span>
                      {contact.companyName && contact.companyName !== contactLabel(contact) && <span className="text-xs text-muted-foreground">{contact.companyName}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground" role="status">No contact you can open matches "{debouncedSearch}".</p>)}
            {draft.contactId && <p className="text-xs text-muted-foreground" role="status">This contact will be linked to the deal.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mobile-deal-title">Deal name</Label>
            <Input id="mobile-deal-title" data-testid="input-deal-title" value={draft.title} onChange={(e) => edit({ title: e.target.value })} placeholder="e.g. Acme Bakery" />
          </div>
          <MonthlyVolumeField value={draft.volume} onChange={(volume) => edit({ volume })} testId="input-deal-volume-new" />
          <div className="space-y-1.5">
            <Label htmlFor="mobile-deal-next">Next step</Label>
            <Input id="mobile-deal-next" data-testid="input-deal-next-new" value={draft.nextAction} onChange={(e) => edit({ nextAction: e.target.value })} placeholder="Call to ask for a statement" />
          </div>
          {!rep && <>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Pipeline</p>
              <div className="grid grid-cols-2 gap-2">
                {(["sales", "onboarding"] as const).map((value) => (
                  <Button key={value} type="button" variant={pipeline === value ? "default" : "outline"} aria-pressed={pipeline === value} data-testid={`button-pipeline-${value}`} onClick={() => setPipeline(value)}>
                    {value === "sales" ? "Sales" : "Onboarding"}
                  </Button>
                ))}
              </div>
            </div>
            <SelectField label="Owner" value={draft.owner} onChange={(owner) => edit({ owner })} empty="Not assigned" options={owners.options} testId="input-deal-owner-new" />
            {owners.failed && <p className="text-xs text-muted-foreground">The team list did not load. You can set the owner later.</p>}
          </>}
        </div>
        <div className={footer}>
          {error && <p className="mb-2 text-sm text-destructive" role="alert">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={createMutation.isPending} onClick={onClose}>Cancel</Button>
            <Button data-testid="button-submit-new-deal" disabled={!draft.title.trim() || createMutation.isPending} onClick={() => createMutation.mutate()}>{createMutation.isPending ? "Creating" : "Create deal"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Cards ───────────────────────────────────────────────────────────────────

function DealCard({ deal, onTap }: { deal: DealRow; onTap: () => void }) {
  const { title, subtitle } = dealNames(deal);
  const { owner, next, volume, warning } = dealSummary(deal);
  return (
    <button type="button" data-testid={`card-deal-${deal.id}`} onClick={onTap} className="block w-full rounded-lg border bg-card p-3 text-left text-card-foreground active:bg-muted">
      <span className="block break-words text-sm font-semibold">{title}</span>
      {subtitle && <span className="block break-words text-xs text-muted-foreground">{subtitle}</span>}
      <span className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <span className="text-muted-foreground">{volume.label}</span><span className={volume.kind === "none" ? "text-muted-foreground" : "font-medium tabular-nums"}>{volume.text}</span>
        <span className="text-muted-foreground">Owner</span><span className={owner.state === "none" ? "text-muted-foreground" : ""}>{owner.name}</span>
        {next.state !== "closed" && <><span className="text-muted-foreground">Next step</span><NextStepText next={next} dealId={deal.id} /></>}
      </span>
      {warning && <span className="mt-2 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">{warning}</span>}
    </button>
  );
}

function StageSection({ stage, deals, onDealTap }: { stage: string; deals: DealRow[]; onDealTap: (deal: DealRow) => void }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="mb-3 px-4">
      <button type="button" data-testid={`button-stage-${stage.replace(/\s+/g, "-").toLowerCase()}`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="flex min-h-11 w-full items-center gap-2 text-left">
        <span className="text-sm font-semibold">{stage}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{dealVolumeTotals(deals).label}</span>
        {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      </button>
      {expanded && <div className="space-y-2">{deals.map((deal) => <DealCard key={deal.id} deal={deal} onTap={() => onDealTap(deal)} />)}</div>}
    </section>
  );
}

// ─── Deal record ─────────────────────────────────────────────────────────────

type RecordDraft = { nextAction: string; nextFollowUp: string; company: LinkedCompany | null; volume: string; owner: string; notes: string };
const recordDraft = (deal: DealRow): RecordDraft => ({
  nextAction: deal.nextAction ?? "", nextFollowUp: instantToBusinessInput(deal.nextFollowUp), volume: volumeInputValue(deal.totalVolume),
  company: deal.companyId ? { id: deal.companyId, name: deal.linkedCompanyName || "Linked company" } : null,
  owner: deal.owner?.toLowerCase() ?? "", notes: deal.notes ?? "",
});
const sameValue = (key: keyof RecordDraft, a: RecordDraft, b: RecordDraft) => key === "company" ? a.company?.id === b.company?.id : a[key] === b[key];

function DealSheet({ deal, onClose, onSaved }: { deal: DealRow; onClose: () => void; onSaved: (deal: DealRow) => void }) {
  const outbound = useOutboundPauseObservation(), may = stopped(deal.contactReach ?? {}, outbound);
  const { user } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const noteIntents = useRetainedLocalIntent();
  const manages = user?.role === "admin" || user?.role === "manager";
  const [draft, setDraft] = useState(() => recordDraft(deal));
  const [error, setError] = useState("");
  const [noteText, setNoteText] = useState("");
  /** Winning or losing a deal is confirmed first; every other stage moves on one tap. */
  const [closing, setClosing] = useState<string | null>(null);
  const owners = useOwnerChoices(manages, deal);
  const edit = (change: Partial<RecordDraft>) => { setError(""); setDraft((current) => ({ ...current, ...change })); };
  const { title } = dealNames(deal);
  const { owner, next } = dealSummary(deal);
  const before = recordDraft(deal);
  const dirty = (Object.keys(before) as Array<keyof RecordDraft>).some((key) => !sameValue(key, draft, before));

  /** Shows the latest saved values, keeping whatever this person has typed. */
  const rebase = (latest: DealRow) => {
    const fresh = recordDraft(latest), previous = recordDraft(deal);
    setDraft((current) => ({ ...fresh, ...Object.fromEntries((Object.keys(fresh) as Array<keyof RecordDraft>).filter((key) => !sameValue(key, current, previous)).map((key) => [key, current[key]])) }) as RecordDraft);
    onSaved({ ...deal, ...latest });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const updates: Record<string, unknown> = {};
      const changed = (key: keyof RecordDraft) => !sameValue(key, draft, before);
      if (changed("volume")) {
        const volume = parseMonthlyVolume(draft.volume);
        if (!volume.ok) throw new Error(volume.message);
        updates.totalVolume = volume.value;
      }
      if (changed("nextFollowUp")) {
        const due = draft.nextFollowUp ? businessInputToInstant(draft.nextFollowUp) : null;
        if (draft.nextFollowUp && !due) throw new Error("Enter the follow-up as a full date and time, or clear it.");
        updates.nextFollowUp = due?.toISOString() ?? null;
      }
      if (changed("nextAction")) updates.nextAction = draft.nextAction.trim() || null;
      if (changed("company")) updates.companyId = draft.company?.id ?? null;
      if (changed("notes")) updates.notes = draft.notes;
      const ownerChanged = manages && changed("owner") && !!draft.owner;
      let opened = deal;
      if (ownerChanged) {
        const { latest } = await currentDealVersion(deal, [...Object.keys(updates), "owner"]);
        await apiRequest("POST", "/api/records/deal-owners", {
          commandId: crypto.randomUUID(), expectedActorId: user?.id, expectedAccountVersion: user?.accountVersion, owner: draft.owner,
          items: [{ id: deal.id, owner: latest.owner ?? null, updatedAt: latest.updatedAt ? new Date(latest.updatedAt).toISOString() : null }],
        });
        opened = { ...deal, owner: draft.owner };
      }
      if (Object.keys(updates).length) await saveDealFields(opened, updates);
      return readDeal(deal.id);
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      const latest = { ...deal, ...saved };
      onSaved(latest); setDraft(recordDraft(latest));
      toast({ title: "Deal saved" });
    },
    onError: (err: Error) => {
      if (err instanceof DealChangedError) rebase(err.latest);
      setError(err instanceof DealChangedError ? err.message : dealSaveError(err));
    },
  });

  const transitions = useQuery<{ dealId: number; stage: string; stages: string[]; capability: string }>({
    queryKey: ["/api/deals", deal.id, "transition-options", deal.stage],
    queryFn: async ({ signal }) => {
      const value = await (await apiRequest("GET", `/api/deals/${deal.id}/transition-options`, undefined, undefined, signal)).json();
      if (value.dealId !== deal.id || value.stage !== deal.stage || !Array.isArray(value.stages) || value.stages.some((stage: unknown) => typeof stage !== "string") || value.capability !== "structural_policy_observation_only")
        throw new Error("The stages this deal can move to could not be read.");
      return value;
    },
  });
  const stageChoices = SALES_STAGES.filter((stage) => stage !== deal.stage && transitions.data?.stages.includes(stage));

  const stageMutation = useMutation({
    mutationFn: async (stage: string) => (await apiRequest("PUT", `/api/deals/${deal.id}`, { stage, expectedStage: deal.stage })).json(),
    onSuccess: (updated: DealRow) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      rebase({ ...deal, ...updated });
      toast({ title: `Moved to ${updated.stage}` });
    },
    onError: async (err: Error) => {
      const reason = getApiErrorMessage(err, "The deal was not moved.");
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      try {
        const latest = await readDeal(deal.id);
        rebase(latest);
        setError(`${reason} The deal is in ${latest.stage}.`);
      } catch {
        setError(`${reason} Its current stage could not be confirmed. Check your connection, then reopen the deal.`);
      }
    },
  });

  const noteMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/notes", noteIntents.payload(`create:${deal.id}`, { entityType: "deal", entityId: deal.id, content: noteText }));
      noteIntents.accepted(`create:${deal.id}`);
      return res.json();
    },
    onSuccess: () => { setNoteText(""); setError(""); void queryClient.invalidateQueries({ queryKey: ["/api/deals"] }); toast({ title: "Note added" }); },
    onError: (err: Error) => setError(getApiErrorMessage(err, "The note was not saved. Check your connection, then try again.")),
  });
  const busy = saveMutation.isPending || stageMutation.isPending;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy && mayDiscard(noteText.trim() !== "" || JSON.stringify(draft) !== JSON.stringify(recordDraft(deal)))) onClose(); }}>
      <DialogContent className={sheet} onEscapeKeyDown={keepDialogForPicker} data-testid="mobile-dialog-deal">
        <DialogHeader className="shrink-0 border-b px-4 py-3 pr-14 text-left">
          <DialogTitle className="break-words text-lg leading-6" data-testid="text-deal-name">{title}</DialogTitle>
          <DialogDescription>{deal.stage}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {wonDealGaps(deal).length > 0 && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200" data-testid="notice-won-gaps">{wonGapMessage(deal)}</p>}
          <section className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="mobile-next-step">Next step</Label>
              <Input id="mobile-next-step" data-testid="input-deal-next" value={draft.nextAction} onChange={(e) => edit({ nextAction: e.target.value })} placeholder="What happens next?" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between"><Label htmlFor="mobile-follow-up">Due</Label>
                {draft.nextFollowUp && <Button type="button" size="sm" variant="ghost" data-testid="button-clear-followup" onClick={() => edit({ nextFollowUp: "" })}>Clear</Button>}</div>
              <Input id="mobile-follow-up" type="datetime-local" data-testid="input-deal-followup" value={draft.nextFollowUp} onChange={(e) => edit({ nextFollowUp: e.target.value })} />
              {next.due && <p className={`text-xs ${next.state === "overdue" ? "text-destructive" : "text-muted-foreground"}`}>Saved as {next.due.toLowerCase()}. Times are Eastern.</p>}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Contact</h3>
            {deal.contactId ? <p className="text-sm">{deal.contactName || "Name not recorded"}
              {(deal.contactPhone || deal.contactEmail) && <span className="block break-words text-muted-foreground">{[deal.contactPhone && formatPhone(deal.contactPhone), deal.contactEmail].filter(Boolean).join(", ")}</span>}
            </p> : <p className="text-sm text-muted-foreground">No contact is linked</p>}
            {may.reasons.length > 0 && <p className="text-sm font-medium text-destructive" data-testid="deal-contact-stops">{may.reasons.join(". ")}</p>}
            <div className="flex flex-wrap gap-2">
              {deal.contactPhone && (
                <Button asChild variant="outline"><a href={may.call.blocked ? undefined : `tel:${deal.contactPhone}`} aria-disabled={may.call.blocked} title={may.call.reason} className={`min-h-11 ${may.call.blocked ? "opacity-60" : ""}`}
                  onClick={(event) => { if (may.call.blocked) { event.preventDefault(); return; } trackPhoneCallClick({ contactId: deal.contactId ?? undefined, dealId: deal.id, sourcePage: "/mobile/pipeline" }); }}>
                  <Phone className="h-4 w-4" aria-hidden="true" />Call</a></Button>
              )}
              {deal.contactEmail && (
                <Button asChild variant="outline"><a href={may.email.blocked ? undefined : `mailto:${deal.contactEmail}`} aria-disabled={may.email.blocked} title={may.email.reason} className={`min-h-11 ${may.email.blocked ? "opacity-60" : ""}`}
                  onClick={(event) => { if (may.email.blocked) event.preventDefault(); }}>
                  <Mail className="h-4 w-4" aria-hidden="true" />Email</a></Button>
              )}
              {deal.contactId && <Button type="button" variant="outline" data-testid="button-open-contact" onClick={() => { onClose(); setLocation(`/mobile/contacts/${deal.contactId}`); }}><ArrowUpRight className="h-4 w-4" aria-hidden="true" />Open contact</Button>}
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold">Company</h3>
            <p className={`text-sm ${draft.company || deal.companyName ? "" : "text-muted-foreground"}`} data-testid="text-detail-company">{draft.company?.name || deal.companyName || "Not recorded"}</p>
            {!draft.company && <p className="text-xs text-muted-foreground">{deal.companyName ? "From the contact. No company record is linked to this deal yet." : "No company record is linked to this deal yet."}</p>}
            {draft.company?.id !== (deal.companyId ?? undefined) && <p className="text-xs text-muted-foreground">Not saved yet.</p>}
            <DealCompanyPicker showName={false} value={draft.company} onChange={(company) => edit({ company })} disabled={busy} />
          </section>

          <MonthlyVolumeField value={draft.volume} onChange={(volume) => edit({ volume })} disabled={busy} statedVolumeBand={deal.statedVolumeBand} testId="input-deal-volume" />

          {manages
            ? <SelectField label="Owner" value={draft.owner} onChange={(value) => edit({ owner: value })} options={owners.options} testId="input-deal-owner" />
            : <div className="space-y-1.5"><h3 className="text-sm font-semibold">Owner</h3><p className="text-sm">{owner.name}</p></div>}
          {manages && owners.failed && <p className="text-xs text-muted-foreground">The team list did not load, so the owner cannot be changed right now.</p>}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Move to another stage</h3>
            <p className="text-xs text-muted-foreground" role="status">{transitions.isError ? "The stages this deal can move to could not be read, so it cannot be moved right now."
              : transitions.isLoading ? "Checking where this deal can move" : dirty ? "Save your changes first, then move the deal."
              : stageChoices.length ? `In ${deal.stage} now. Moving saves straight away.` : `This deal cannot move on from ${deal.stage}.`}</p>
            {transitions.isError && <Button type="button" variant="outline" onClick={() => void transitions.refetch()}>Try again</Button>}
            <div className="flex flex-wrap gap-2">
              {stageChoices.map((stage) => (
                <Button key={stage} type="button" variant="outline" disabled={busy || dirty} data-testid={`button-move-stage-${stage.replace(/\s+/g, "-").toLowerCase()}`} onClick={() => { setError(""); if (stage.startsWith("Closed")) setClosing(stage); else { setClosing(null); stageMutation.mutate(stage); } }}>{stage}</Button>
              ))}
            </div>
            {closing && !dirty && (
              <div className="space-y-2 rounded-md border p-3" role="group" aria-label={`Confirm ${closing}`} data-testid="confirm-close-stage">
                <p className="text-sm">Mark this deal as {closing}?</p>
                {closing === "Closed Won" && wonGapMessage(deal) && <p className="text-sm text-muted-foreground">{wonGapMessage(deal)}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setClosing(null)}>Not yet</Button>
                  <Button type="button" disabled={busy} data-testid="button-confirm-close-stage" onClick={() => stageMutation.mutate(closing, { onSettled: () => setClosing(null) })}>{closing}</Button>
                </div>
              </div>
            )}
          </section>

          <div className="space-y-1.5">
            <Label htmlFor="mobile-deal-notes">Notes on this deal</Label>
            <Textarea id="mobile-deal-notes" data-testid="input-deal-notes" rows={3} value={draft.notes} onChange={(e) => edit({ notes: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mobile-deal-note">Add to the activity history</Label>
            <Textarea id="mobile-deal-note" data-testid="input-deal-note" rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="What happened?" />
            <Button type="button" variant="outline" data-testid="button-save-note" disabled={!noteText.trim() || noteMutation.isPending} onClick={() => noteMutation.mutate()}>{noteMutation.isPending ? "Adding" : "Add note"}</Button>
          </div>
        </div>
        <div className={footer}>
          {error && <p className="mb-2 text-sm text-destructive" role="alert" data-testid="text-deal-save-error">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose} data-testid="button-close-deal">{dirty ? "Cancel" : "Close"}</Button>
            <Button data-testid="button-save-deal-edits" disabled={!dirty || busy} onClick={() => { setError(""); saveMutation.mutate(); }}>{saveMutation.isPending ? "Saving" : "Save changes"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function MobilePipeline() {
  const { user } = useAuth();
  const cached = getCached(user?.id ?? "");
  const [selectedDeal, setSelectedDeal] = useState<DealRow | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [myDealsOnly, setMyDealsOnly] = useState(false);
  const [showCreateDeal, setShowCreateDeal] = useState(false);

  type MobileDealPage = { data: DealRow[]; total: number };
  const {
    data: dealPages,
    isLoading,
    isError,
    isFetching: dealsFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch: refetchDeals,
    dataUpdatedAt,
  } = useCrmInfiniteQuery<MobileDealPage, Error, InfiniteData<MobileDealPage>, QueryKey, number>({
    queryKey: ["/api/deals", { mobilePipeline: true, pipeline: "sales" }],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const response = await fetch(`/api/deals?pipeline=sales&limit=250&offset=${pageParam}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Deals could not be loaded.");
      return response.json();
    },
    getNextPageParam: (lastPage, pages) => {
      const offset = pages.reduce((total, page) => total + page.data.length, 0);
      return offset < lastPage.total ? offset : undefined;
    },
    staleTime: 1000 * 60 * 3,
    retry: false,
  });
  const data = dealPages?.pages.length ? {
    data: dealPages.pages.flatMap(page => page.data),
    total: dealPages.pages[dealPages.pages.length - 1].total,
  } : undefined;
  const dealsError = isError || isFetchNextPageError;

  useEffect(() => {
    if (data && data.data.length === data.total) setCached(user?.id ?? "", data);
  }, [data, user?.id]);
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, dealPages?.pages.length]);

  // When the API fails: show cached data (labeled stale) rather than silent zero.
  // When the API is loading for the first time and there's no cache: show spinner.
  // Never render zero deals from a failed fetch.
  const completeSnapshot = Boolean(data && data.data.length === data.total);
  const isUsingCachedData = dealsError && !completeSnapshot && cached?.data;
  const deals: DealRow[] | null = completeSnapshot
    ? data!.data
    : isUsingCachedData ? cached!.data : data?.data ?? null;
  const salesDeals = useMemo(() => (deals ?? []).filter((d) => d.pipeline === "sales" || !d.pipeline), [deals]);

  const myEmail = user?.email?.toLowerCase();
  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return salesDeals.filter((d) => {
      if (myDealsOnly && (!myEmail || d.owner?.trim().toLowerCase() !== myEmail)) return false;
      if (!q) return true;
      const { title, subtitle } = dealNames(d);
      return [title, subtitle, d.name, d.linkedCompanyName, d.companyName, d.contactName, dealSummary(d).owner.name, d.contactEmail].filter(Boolean).join(" ").toLowerCase().includes(q);
    });
  }, [salesDeals, searchQuery, myDealsOnly, myEmail]);

  // Every deal is shown somewhere: a stage outside the usual list still gets its own section.
  const stages = [...SALES_STAGES, ...new Set(filteredDeals.map((d) => d.stage).filter((stage) => !(SALES_STAGES as readonly string[]).includes(stage)))];
  const sections = stages.map((stage) => ({ stage, deals: filteredDeals.filter((d) => d.stage === stage) })).filter((section) => section.deals.length);
  // The same count as Home: open sales deals. Won and lost deals stay listed below, and are counted apart.
  const openDeals = salesDeals.filter((deal) => !["Closed Won", "Closed Lost"].includes(deal.stage)), closedDeals = salesDeals.length - openDeals.length;
  const openLabel = `${plural(openDeals.length, "open deal")}${closedDeals ? `, ${closedDeals} closed` : ""}`;
  const narrowed = myDealsOnly || !!searchQuery.trim();

  // Only admin/manager/agent can create deals
  const canCreateDeal = user && ["admin", "manager", "agent"].includes(user.role ?? "");

  return (
    <div>
      <div className="border-b bg-background px-4 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        <div className="flex min-h-11 items-center gap-2 pr-14">
          <h1 className="text-xl font-bold">Pipeline</h1>
          <span className="flex-1 text-sm text-muted-foreground" data-testid="text-deal-count">
            {deals === null ? "" : narrowed ? `${filteredDeals.length} of ${plural(salesDeals.length, "deal")}` : openLabel}
          </span>
        </div>
        <div className="mt-2 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input data-testid="input-search-deals" aria-label="Search deals" className="pl-9 pr-11" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search deals" />
            {searchQuery && (
              <button type="button" data-testid="button-clear-search" aria-label="Clear search" onClick={() => setSearchQuery("")} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>
            )}
          </div>
          <Button type="button" variant={myDealsOnly ? "default" : "outline"} aria-pressed={myDealsOnly} data-testid="button-toggle-my-deals" disabled={!user} onClick={() => setMyDealsOnly((v) => !v)}>My deals</Button>
          {canCreateDeal && <Button type="button" size="icon" aria-label="New deal" data-testid="button-new-deal" onClick={() => setShowCreateDeal(true)}><Plus className="h-4 w-4" aria-hidden="true" /></Button>}
        </div>
      </div>

      {/* Stale-cache banner */}
      {isUsingCachedData && (
        <div className="mx-4 mt-2 flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2">
          <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-xs text-amber-700 dark:text-amber-300 flex-1">
            Showing the last saved copy
            {dataUpdatedAt ? ` — last updated ${new Date(dataUpdatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
          </span>
          <button
            data-testid="button-retry-deals"
            onClick={() => refetchDeals()}
            disabled={dealsFetching}
            className="min-h-11 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1 active:opacity-70 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${dealsFetching ? "animate-spin" : ""}`} />
            Retry
          </button>
        </div>
      )}
      {dealsError && !isUsingCachedData && deals !== null && (
        <div className="mx-4 mt-2 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
          <span className="flex-1">Only {data?.data.length ?? 0} of {data?.total ?? "all"} deals loaded, so this list is not complete.</span>
          <button type="button" className="min-h-11 font-semibold underline" disabled={dealsFetching}
            onClick={() => isFetchNextPageError ? void fetchNextPage() : void refetchDeals()}>
            {dealsFetching ? "Loading…" : "Retry"}
          </button>
        </div>
      )}

      {/* List */}
      <div className="py-4">
        {isLoading && deals === null ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        ) : dealsError && deals === null ? (
          <div className="flex flex-col items-center justify-center py-16 px-8 text-center gap-4">
            <WifiOff className="w-10 h-10 text-gray-300 dark:text-gray-600" />
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Deals could not be loaded</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Check your connection and try again.</p>
            <button
              data-testid="button-retry-pipeline"
              onClick={() => refetchDeals()}
              disabled={dealsFetching}
              className="flex min-h-11 items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold active:scale-95 transition-transform disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${dealsFetching ? "animate-spin" : ""}`} />
              Try again
            </button>
          </div>
        ) : (
          sections.length ? sections.map(({ stage, deals: stageDeals }) => (
            <StageSection key={stage} stage={stage} deals={stageDeals} onDealTap={setSelectedDeal} />
          )) : (
            <div className="px-8 py-12 text-center text-sm text-muted-foreground" role="status">
              {!narrowed ? "You have no sales deals yet. Add one with the plus button."
                : searchQuery.trim() ? `No deals match "${searchQuery.trim()}"${myDealsOnly ? " among your deals" : ""}.` : "None of these deals are assigned to you."}
            </div>
          )
        )}
      </div>

      {selectedDeal && <DealSheet key={selectedDeal.id} deal={selectedDeal} onClose={() => setSelectedDeal(null)} onSaved={setSelectedDeal} />}
      <CreateDealSheet open={showCreateDeal} onClose={() => setShowCreateDeal(false)} />
    </div>
  );
}
