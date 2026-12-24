import { OriginalRequestCard } from "@/components/crm/OriginalRequestCard";
import {CompanyPartnerReferrals} from '@/components/crm/CompanyPartnerReferrals';
import {RecordChangeDrawer,type MasterAction} from '@/components/crm/RecordChangeActions';
import {companyReturn} from "@/lib/company-return";
import {CompanyWorkspaceFacets} from "@/components/crm/CompanyWorkspaceFacets";
import {CompanyRecordEditor} from "@/components/crm/CompanyRecordEditor";
import "@/styles/crm-domain-design.css";
import {ShareRecord} from "@/components/crm/Collaboration";
import { Link, useParams, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest, protectedContextToken } from "@/lib/queryClient";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { useHeadingLevel } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CrmPage, RecordHeader } from "@/components/crm/CrmPresentation";
import { AuthorizedContactPicker } from "@/components/crm/AuthorizedContactPicker";
import { CompanyOwnerDrawer } from "@/components/crm/CompanyOwnerDrawer";
import { RecordEditDrawer, SaveProblemNotice } from "@/components/crm/RecordEditDrawer";
import { RowMenu } from "@/components/crm/RowMenu";
import { readSaveProblem, type SaveProblem } from "@/lib/record-save-error";
import { recordedEmail, volumeText } from "@/lib/record-text";
import { formatBusinessDate, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";

interface Company {
  editVersion:number;
  recordClass?: string;
  id: number;
  legalName: string;
  dba: string | null;
  vertical: string | null;
  address: string | null;
  website: string | null;
  volumeRange: string | null;
  currentProvider: string | null;
  notes: string | null;
  managementType: string;
  localState?: "active" | "archived" | "trashed";
  stewardUserId?: string | null;
  stewardName?: string | null;
  mainContact?: { id: number; name: string | null; phone: string | null; email: string | null } | null;
  monthlyVolume?: { value: string; source: keyof typeof VOLUME_SOURCE } | null;
}

interface CompanyContact {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  emailStatus: string | null;
  isDecisionMaker: boolean;
  decisionMakerConfidence: number;
  title: string | null;
  companyName: string | null;
  bouncedAt: string | null;
}

interface MaEvent {
  id: number;
  entityType: string;
  entityId: number;
  eventType: string;
  counterpartyName: string | null;
  counterpartyContactId: number | null;
  eventDate: string;
  note: string | null;
  createdBy: string | null;
}

const MA_EVENT_LABELS: Record<string, string> = {
  acquired: "Acquired",
  merged_into: "Merged",
  rebranded: "Rebranded",
  closed: "Closed down",
  ownership_change: "Ownership change",
};

const EMAIL_STATUS: Record<string, string> = { active: "Email active", bounced: "Email bounced", invalid: "Email invalid", opted_out: "Opted out", "opted-out": "Opted out", unvalidated: "Email not checked", unknown: "Email not checked", "role-based": "Shared mailbox" };
const PURCHASING: Record<string, string> = { unified: "One buyer for every location", per_location: "Each location decides", unknown: "Not recorded" };
const VOLUME_SOURCE = { opportunity: "from the latest deal", company: "from company details", contact: "from the main contact" } as const;

function CounterpartyPicker({
  value,
  onSelect,
}: {
  value: { id: number; name: string } | null;
  onSelect: (c: { id: number; name: string } | null) => void;
}) {
  return (
    <div className="space-y-1">
      <Label>Other party (contact)</Label>
      <AuthorizedContactPicker value={value} onSelect={onSelect} label="Other party" testId="counterparty"/>
      <p className="text-sm text-muted-foreground">Optional. Leave blank if they are not a contact here.</p>
    </div>
  );
}

export default function CompanyDetail() {
  useAuth();
  const params=useParams<{id:string}>();
  return <CompanyWorkspace key={`${params.id}:${protectedContextToken()}`} />;
}

function CompanyWorkspace() {
  const {user}=useAuth(), Title=useHeadingLevel()===2?"h2" as const:"h1" as const;
  const canManageMa=user?.role==="admin" || user?.role==="manager";
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const companyId = Number(id);
  const validCompanyId = Number.isSafeInteger(companyId) && companyId > 0;

  const [maOpen, setMaOpen] = useState(false);
  const [maProblem, setMaProblem] = useState<SaveProblem | null>(null);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [change, setChange] = useState<MasterAction | null>(null);
  const [counterparty, setCounterparty] = useState<{ id: number; name: string } | null>(null);
  const [maForm, setMaForm] = useState({
    eventType: "acquired",
    counterpartyName: "",
    eventDate: new Date().toISOString().slice(0, 10),
    note: "",
  });

  const { data: company, isLoading, isError: companyError, refetch: retryCompany } = useQuery<Company>({
    queryKey: [`/api/companies/${companyId}`],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/companies/${companyId}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Company record is unavailable");
      return response.json();
    },
    enabled: validCompanyId,
  });

  type Related={id:number;title:string;status:string};
  const related=useQuery<{opportunities:{id:number;stage:string;pipeline:string}[];work:Related[];service:Related[]|null}>({
    queryKey:[`/api/companies/${companyId}/work`],enabled:validCompanyId&&!!company&&!companyError,staleTime:0,refetchOnWindowFocus:true,
  });
  const groups=related.data?[
    {name:"Recent deals",empty:"No deals yet",href:"/dashboard/pipeline?id=",items:related.data.opportunities.map(d=>({id:d.id,title:d.stage,status:d.pipeline}))},
    {name:"Open tasks",empty:"No open tasks",href:"/dashboard/tasks-appointments?tab=tasks&taskId=",items:related.data.work},
    ...(related.data.service?[{name:"Recent tickets",empty:"No tickets",href:"/dashboard/support-hub?tab=tickets&id=",items:related.data.service}]:[]),
  ]:[];
  const { data: linkedContacts, isLoading: contactsLoading, isError: contactsError, refetch: retryContacts } = useQuery<CompanyContact[]>({
    queryKey: [`/api/companies/${companyId}/contacts`],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/companies/${companyId}/contacts`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Company contacts are unavailable");
      return response.json();
    },
    enabled: validCompanyId && !!company && !companyError,
  });

  const { data: events, isLoading: eventsLoading, isError: eventsError, refetch: retryEvents } = useQuery<MaEvent[]>({
    queryKey: ["/api/ma-events", "company", companyId],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/ma-events?entityType=company&entityId=${companyId}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Company M&A history is unavailable");
      return response.json();
    },
    enabled: validCompanyId && !!company && !companyError,
  });

  const setMgmtType = useMutation({
    mutationFn: (managementType: string) =>
      apiRequest("PATCH", `/api/companies/${companyId}/management-type`, { managementType,expectedVersion:company?.editVersion }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`/api/companies/${companyId}`] });
      qc.invalidateQueries({ queryKey: ["/api/companies"] });
      toast({ title: "Purchasing saved" });
    },
    onError: (error) => toast({ title: "Purchasing not saved", description: readSaveProblem(error, "company").message, variant: "destructive" }),
  });

  const createMaEvent = useMutation({
    mutationFn: () => apiRequest("POST", "/api/ma-events", {
      entityType: "company",
      entityId: companyId,
      eventType: maForm.eventType,
      counterpartyName: (counterparty?.name ?? maForm.counterpartyName) || null,
      counterpartyContactId: counterparty?.id ?? null,
      eventDate: maForm.eventDate,
      note: maForm.note || null,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/ma-events", "company", companyId] });
      setMaOpen(false);
      setCounterparty(null);
      setMaForm({ eventType: "acquired", counterpartyName: "", eventDate: new Date().toISOString().slice(0, 10), note: "" });
      toast({ title: "Ownership event saved" });
    },
    onError: (error) => setMaProblem(readSaveProblem(error, "event")),
  });

  const deleteMaEvent = useMutation({
    mutationFn: (eventId: number) => apiRequest("DELETE", `/api/ma-events/${eventId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/ma-events", "company", companyId] });
      toast({ title: "Event deleted" });
    },
    onError: (error) => toast({ title: "Event not deleted", description: readSaveProblem(error, "event").message, variant: "destructive" }),
  });

  if (!validCompanyId) {
    return <div className="container max-w-4xl mx-auto py-6" role="alert">This link does not point to a company.</div>;
  }
  if (isLoading) {
    return (
      <div className="container max-w-4xl mx-auto py-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (companyError || !company) {
    return (
      <div className="container max-w-4xl mx-auto py-6">
        <p className="text-muted-foreground" role="alert">This company could not be opened. It may not exist, or your account may not have access.</p>
        <Button className="mt-3" variant="outline" onClick={() => void retryCompany()}>Try again</Button>
      </div>
    );
  }

  const people = linkedContacts ?? [], safeEvents = events ?? [];
  const state = company.localState ?? "active", latest = related.data?.opportunities[0], task = related.data?.work[0];
  const bounced = people.filter((c) => c.emailStatus === "bounced").length, deciders = people.filter((c) => c.isDecisionMaker).length;
  const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;
  const link = "underline underline-offset-2 max-md:inline-flex max-md:min-h-11 max-md:items-center";
  const main = company.mainContact, email = recordedEmail(main?.email);
  const facts: Array<[string, ReactNode]> = [
    ["Owner", <>{company.stewardName ?? muted("No owner")}{canManageMa && state === "active" && <button type="button" className={`${link} ml-2 font-normal`} onClick={() => setOwnerOpen(true)} data-testid="change-company-owner">{company.stewardUserId || company.stewardName ? "Change" : "Set owner"}</button>}</>],
    ["Main contact", main ? <Link href={`/dashboard/contacts/${main.id}`} className={link}>{main.name ?? "Name not recorded"}</Link> : muted(NOT_RECORDED)],
    ["Phone", main?.phone ? <a href={`tel:${main.phone}`} className={link}>{formatPhone(main.phone)}</a> : muted(NOT_RECORDED)],
    ["Email", email ? <a href={`mailto:${email}`} title={email} className={`${link} block truncate`}>{email}</a> : muted(NOT_RECORDED)],
    ["Monthly volume", company.monthlyVolume ? <>{volumeText(company.monthlyVolume.value)}<span className="block text-xs font-normal text-muted-foreground">{VOLUME_SOURCE[company.monthlyVolume.source]}</span></> : muted(NOT_RECORDED)],
    ["Lifecycle", related.isError ? muted("Could not be loaded") : related.isLoading ? muted("Loading…") : latest?.stage ?? muted("No deal yet")],
    ["Next step", state !== "active" ? muted("Restore this company first") : related.isError ? muted("Could not be loaded") : related.isLoading ? muted("Loading…") : task ? <Link className={link} href={`/dashboard/tasks-appointments?taskId=${task.id}`}>{task.title}</Link> : latest ? <Link className={link} href={`/dashboard/pipeline?id=${latest.id}`}>Open the latest deal</Link> : muted("No open task")],
  ];

  return (
    <CrmPage className="space-y-4 crm-domain-design crm-company-record">
      <RecordHeader>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-72 items-center gap-2">
            <Button variant="ghost" className="h-11 w-11 shrink-0 p-0 md:w-auto md:px-3" aria-label="Back to companies" onClick={() => setLocation(companyReturn(window.history.state),{replace:true})} data-testid="btn-back-company"><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-md:sr-only">Back</span></Button>
            <div className="min-w-0"><Title className="break-words text-xl font-semibold leading-tight">{company.legalName}</Title>{company.dba && <p className="break-words text-sm text-muted-foreground">DBA {company.dba}</p>}</div>
          </div>
          <div className="flex items-center gap-2">
            <CompanyRecordEditor company={company}/>
            <ShareRecord kind="company" recordId={companyId}/>
            {canManageMa && <RowMenu label={`More actions for ${company.legalName}`} testId="company-more-actions">
              {state === "active" && <DropdownMenuItem onSelect={() => setOwnerOpen(true)}>{company.stewardName ? "Change owner" : "Set owner"}</DropdownMenuItem>}
              {state === "trashed" ? <DropdownMenuItem onSelect={() => setChange("restore")}>Restore from Trash</DropdownMenuItem> : <>
                <DropdownMenuItem onSelect={() => setChange(state === "archived" ? "activate" : "archive")}>{state === "archived" ? "Restore" : "Archive"}</DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onSelect={() => setChange("trash")}>Delete to Trash</DropdownMenuItem></>}
            </RowMenu>}
          </div>
        </div>
        {state !== "active" && <p role="status" className="mt-3 rounded-md border border-amber-500 p-3 text-sm">{state === "archived" ? "This company is archived. Restore it to make changes." : "This company is in Trash. It stays there until an administrator removes it, and it can be restored."}</p>}
        {company.recordClass === "unknown" && <p role="status" className="mt-3 rounded-md border p-3 text-sm">This company has not been checked yet. Confirm it is a real business before onboarding.</p>}
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-3 xl:grid-cols-7">
          {facts.map(([label, value]) => <div key={label} className="min-w-0 max-sm:last:col-span-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>)}
        </dl>
      </RecordHeader>
      <OriginalRequestCard companyId={companyId} />
      <CompanyWorkspaceFacets companyId={companyId}>
      <section aria-label="Related work" className="crm-related-work space-y-2">
        <h2 className="text-base font-semibold">Related work</h2>
        {related.isError?<div role="alert" className="rounded-lg border p-4 text-sm"><p>Related work could not be loaded.</p><Button variant="outline" className="mt-2 min-h-11" onClick={()=>related.refetch()}>Try again</Button></div>:related.isLoading?<Skeleton className="h-24"/>:
        <div className={canManageMa?"grid gap-3 lg:grid-cols-3":"grid gap-3 md:grid-cols-2"}>
          {groups.map(group=><Card key={group.name} className="min-w-0">
            <h3 className="border-b p-3 text-sm font-semibold">{group.name}</h3>
            {group.items.length?group.items.map(item=><Link key={item.id} href={group.href+item.id}
              className="flex min-h-11 items-center justify-between gap-2 border-b px-3 py-1.5 text-sm last:border-0 hover:bg-muted">
              <span className="min-w-0 truncate" title={item.title}>{item.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground first-letter:uppercase">{item.status.replaceAll("_"," ")}</span>
            </Link>):<p className="p-3 text-sm text-muted-foreground">{group.empty}</p>}
          </Card>)}
        </div>}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Company details</CardTitle></CardHeader>
          <CardContent className="text-sm">
            <dl className="grid grid-cols-[minmax(110px,auto)_minmax(0,1fr)] gap-x-4 gap-y-2">
              {([["Industry", company.vertical], ["Address", company.address], ["Website", company.website && <a href={`https://${company.website.replace(/^https?:\/\//, "")}`} target="_blank" rel="noopener noreferrer" className={link}>{company.website}</a>], ["Current processor", company.currentProvider]] as Array<[string, ReactNode]>).map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words">{value || muted(NOT_RECORDED)}</dd></div>)}
              <dt className="self-center text-muted-foreground"><Label htmlFor="company-purchasing" className="font-normal">Who buys</Label></dt>
              <dd className="min-w-0" data-testid="card-company-management-type">
                <Select value={company.managementType && company.managementType in PURCHASING ? company.managementType : "unknown"} onValueChange={(v) => setMgmtType.mutate(v)} disabled={setMgmtType.isPending || state !== "active"}>
                  <SelectTrigger id="company-purchasing" className="h-11 w-full max-w-64" data-testid="select-company-mgmt-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PURCHASING).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                </Select>
              </dd>
            </dl>
          </CardContent>
        </Card>
        <Card data-testid="card-company-contacts">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Contacts{linkedContacts && ` (${people.length.toLocaleString("en-US")})`}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {contactsLoading ? <p className="text-muted-foreground" role="status">Loading contacts…</p>
              : contactsError ? <p role="alert">Contacts could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryContacts()}>Try again</Button></p>
              : people.length === 0 ? <p className="text-muted-foreground">No contacts you can open are linked to this company.</p>
              : <>
                <p className="text-muted-foreground">{deciders ? `${plural(deciders, "decision maker")} marked.` : "No decision maker marked."} {bounced > 0 ? `${plural(bounced, "email")} bounced, so outreach may be blocked.` : "No bounced email."}</p>
                <ul className="divide-y rounded-md border">{people.slice(0, 5).map((c) => <li key={c.id} data-testid={`company-contact-row-${c.id}`}>
                  <Link href={`/dashboard/contacts/${c.id}`} className="flex min-h-11 items-center justify-between gap-2 px-3 py-1.5 hover:bg-muted" data-testid={`link-contact-${c.id}`}>
                    <span className="min-w-0"><span className="block truncate font-medium">{[c.firstName, c.lastName].filter(Boolean).join(" ") || recordedEmail(c.email) || "Name not recorded"}</span>{(c.title || c.isDecisionMaker) && <span className="block truncate text-xs text-muted-foreground">{[c.title, c.isDecisionMaker && "Decision maker"].filter(Boolean).join(", ")}</span>}</span>
                    <span className="shrink-0 text-xs text-muted-foreground" data-testid={`badge-email-status-${c.id}`}>{EMAIL_STATUS[c.emailStatus ?? "unknown"] ?? "Email not checked"}</span>
                  </Link></li>)}</ul>
                {people.length > 5 && <Link href={`/dashboard/companies/${companyId}?facet=contacts`} className={link}>See all {people.length.toLocaleString("en-US")} contacts</Link>}
              </>}
          </CardContent>
        </Card>
      </div>

      {company.notes && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap break-words text-sm">{company.notes}</p>
          </CardContent>
        </Card>
      )}

      <Card data-testid="card-company-ma-events">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Ownership history</CardTitle>
            {canManageMa && <Button variant="outline" className="min-h-11" onClick={() => { setMaProblem(null); setMaOpen(true); }} data-testid="btn-add-company-ma-event">Add event</Button>}
          </div>
        </CardHeader>
        <CardContent className="text-sm">
          {eventsLoading ? <p className="text-muted-foreground" role="status">Loading ownership history…</p>
            : eventsError ? <p role="alert">Ownership history could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryEvents()}>Try again</Button></p>
            : safeEvents.length === 0 ? <p className="text-muted-foreground" data-testid="no-company-ma-events">No sale, merger or rebrand is recorded.</p>
            : <ul className="divide-y rounded-md border">{safeEvents.map(event => (
                <li key={event.id} className="flex items-center justify-between gap-2 px-3 py-2" data-testid={`company-ma-event-${event.id}`}>
                  <div className="min-w-0 break-words"><p className="font-medium">{MA_EVENT_LABELS[event.eventType] ?? "Ownership event"}{event.counterpartyName && `: ${event.counterpartyName}`}</p><p className="text-xs text-muted-foreground">{formatBusinessDate(event.eventDate)}{event.note && `, ${event.note}`}</p></div>
                  {canManageMa && <RowMenu label="Actions for this event"><DropdownMenuItem className="text-destructive" disabled={deleteMaEvent.isPending} data-testid={`btn-delete-company-ma-event-${event.id}`} onSelect={() => { if (window.confirm("Delete this ownership event?")) deleteMaEvent.mutate(event.id); }}>Delete event</DropdownMenuItem></RowMenu>}
                </li>))}</ul>}
        </CardContent>
      </Card>
      {canManageMa && <CompanyPartnerReferrals companyId={companyId}/>}
      </CompanyWorkspaceFacets>
      {ownerOpen && <CompanyOwnerDrawer open onOpenChange={setOwnerOpen} company={{ id: company.id, legalName: company.legalName, ownerId: company.stewardUserId ?? null, ownerName: company.stewardName ?? null, editVersion: company.editVersion }} />}
      {change && <RecordChangeDrawer kind="company" ids={[company.id]} masterAction={change} open onOpenChange={(open) => { if (!open) setChange(null); }} />}
      <RecordEditDrawer open={maOpen} onOpenChange={setMaOpen} title="Add ownership event" description="A sale, merger, rebrand or closure of this company." dirty={!!(counterparty || maForm.counterpartyName || maForm.note)} saving={createMaEvent.isPending}
        onSubmit={() => { setMaProblem(null); createMaEvent.mutate(); }} submitLabel="Save" submitDisabled={!maForm.eventDate} submitTestId="btn-submit-company-ma-event">
        <SaveProblemNotice problem={maProblem} />
        <div className="space-y-1.5"><Label htmlFor="ma-event-type">What happened</Label><select id="ma-event-type" data-testid="select-company-event-type" className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={maForm.eventType} onChange={(e) => setMaForm((f) => ({ ...f, eventType: e.target.value }))}>{Object.entries(MA_EVENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <CounterpartyPicker value={counterparty} onSelect={setCounterparty} />
        {!counterparty && <div className="space-y-1.5"><Label htmlFor="ma-event-party">Other party (name)</Label><Input id="ma-event-party" maxLength={250} value={maForm.counterpartyName} onChange={(e) => setMaForm((f) => ({ ...f, counterpartyName: e.target.value }))} data-testid="input-company-counterparty" /></div>}
        <div className="space-y-1.5"><Label htmlFor="ma-event-date">Date</Label><Input id="ma-event-date" type="date" value={maForm.eventDate} onChange={(e) => setMaForm((f) => ({ ...f, eventDate: e.target.value }))} data-testid="input-company-event-date" /></div>
        <div className="space-y-1.5"><Label htmlFor="ma-event-note">Note</Label><Textarea id="ma-event-note" rows={3} value={maForm.note} onChange={(e) => setMaForm((f) => ({ ...f, note: e.target.value }))} data-testid="input-company-event-note" /></div>
      </RecordEditDrawer>
    </CrmPage>
  );
}
