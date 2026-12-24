import { useAuth } from "@/hooks/use-auth";
import { businessZoneAbbreviation } from "@shared/business-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2 } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import type { ContactCompany } from "@shared/schema";
import type { CompanySearchItem, CompanySearchState } from "@/hooks/use-company-search";
import { VERTICALS } from "@shared/schema";
import { Label } from "@/components/ui/label";
import { plural } from "@shared/crm-format";

type DealForm = { pipeline: string; stage: string; offerPath: string; totalVolume: string; notes: string };
type TicketForm = { subject: string; description: string; priority: string; category: string };
type TaskForm = { title: string; description: string; dueDate: string };
type NewCompanyForm = { legalName: string; dba: string; vertical: string; website: string };

interface Props {
  showDealDialog: boolean;
  setShowDealDialog: Dispatch<SetStateAction<boolean>>;
  dealForm: DealForm;
  setDealForm: Dispatch<SetStateAction<DealForm>>;
  createDeal: () => void;
  dealSaving?: boolean;
  dealError?: string | null;
  onDealCloseAutoFocus?: (event: Event) => void;

  showTicketDialog: boolean;
  setShowTicketDialog: Dispatch<SetStateAction<boolean>>;
  ticketForm: TicketForm;
  setTicketForm: Dispatch<SetStateAction<TicketForm>>;
  createTicket: () => void;
  ticketSaving?:boolean;
  ticketUnconfirmed?:boolean;
  retryTicketCreation?:()=>void;
  onTicketCloseAutoFocus?: (event: Event) => void;

  showTaskDialog: boolean;
  setShowTaskDialog: Dispatch<SetStateAction<boolean>>;
  taskForm: TaskForm;
  setTaskForm: Dispatch<SetStateAction<TaskForm>>;
  createTask: () => void;
  taskSaving?: boolean;
  taskSaveError?: string|null;
  onTaskCloseAutoFocus?: (event: Event) => void;

  showCompanyDialog: boolean;
  setShowCompanyDialog: Dispatch<SetStateAction<boolean>>;
  companyMode: "existing" | "new";
  setCompanyMode: (mode: "existing" | "new") => void;
  companySearch: string;
  setCompanySearch: Dispatch<SetStateAction<string>>;
  selectedCompanyId: string;
  setSelectedCompanyId: Dispatch<SetStateAction<string>>;
  newCompanyForm: NewCompanyForm;
  setNewCompanyForm: Dispatch<SetStateAction<NewCompanyForm>>;
  companyRole: string;
  setCompanyRole: Dispatch<SetStateAction<string>>;
  companyIsPrimary: boolean;
  setCompanyIsPrimary: Dispatch<SetStateAction<boolean>>;
  companySearchState: CompanySearchState;
  selectedCompany: CompanySearchItem | null;
  selectCompany: (company: CompanySearchItem | null) => void;
  contactCompanies: ContactCompany[];
  addCompanyAssociation: { mutate: (v: { companyId: number; role?: string; isPrimary: boolean }) => void; isPending: boolean };
  createAndLinkCompany: { mutate: () => void; isPending: boolean };
}

export function CreateDialogs(p: Props) {
  const { user } = useAuth();
  const cs = p.companySearchState;
  const linkCompany = () => (p.companyMode === "existing"
    ? p.addCompanyAssociation.mutate({ companyId: Number(p.selectedCompanyId), role: p.companyRole || undefined, isPrimary: p.companyIsPrimary })
    : p.createAndLinkCompany.mutate());
  return (
    <>
      <RecordEditDrawer open={p.showDealDialog} onOpenChange={p.setShowDealDialog} title="Create deal" testId="dialog-create-deal" onCloseAutoFocus={p.onDealCloseAutoFocus}
        dirty={!!(p.dealForm.totalVolume || p.dealForm.offerPath || p.dealForm.notes)} saving={p.dealSaving} onSubmit={p.createDeal} submitLabel="Create deal" submitTestId="button-submit-deal" cancelTestId="button-cancel-deal">
        {p.dealError && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm" data-testid="deal-save-error">{p.dealError}</p>}
        <div className="space-y-1.5">
          <Label htmlFor="deal-volume">Monthly volume</Label>
          <Input id="deal-volume" inputMode="decimal" className="min-h-11" value={p.dealForm.totalVolume} onChange={e => p.setDealForm(prev => ({ ...prev, totalVolume: e.target.value }))} placeholder="25000" aria-describedby="deal-volume-help" data-testid="input-deal-volume" />
          <p id="deal-volume-help" className="text-sm text-muted-foreground">Card sales a month, in dollars. Leave it empty if you do not know yet.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-pipeline">Pipeline</Label>
          <Select value={p.dealForm.pipeline} onValueChange={v => p.setDealForm(prev => ({ ...prev, pipeline: v,stage:v==="onboarding"?"Application Started":"New Lead" }))}>
            <SelectTrigger id="deal-pipeline" className="min-h-11" data-testid="select-deal-pipeline"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="sales">Sales</SelectItem>
              {user && user.role !== "agent" && <><SelectItem value="onboarding">Onboarding</SelectItem>
              <SelectItem value="retention">Retention</SelectItem></>}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground" data-testid="input-deal-stage">Starts at {p.dealForm.stage}.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-offer">Offer</Label>
          <Input id="deal-offer" className="min-h-11" value={p.dealForm.offerPath} onChange={e => p.setDealForm(prev => ({ ...prev, offerPath: e.target.value }))} placeholder="Cash discount, flat rate" data-testid="input-deal-offerpath" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-notes">Notes</Label>
          <Textarea id="deal-notes" value={p.dealForm.notes} onChange={e => p.setDealForm(prev => ({ ...prev, notes: e.target.value }))} rows={4} data-testid="textarea-deal-notes" />
        </div>
      </RecordEditDrawer>

      <RecordEditDrawer open={p.showTicketDialog} onOpenChange={p.setShowTicketDialog} title="Create ticket" testId="dialog-create-ticket" onCloseAutoFocus={p.onTicketCloseAutoFocus}
        dirty={!!(p.ticketForm.subject || p.ticketForm.description)} saving={p.ticketSaving} onSubmit={p.createTicket} submitLabel="Create ticket" submitTestId="button-submit-ticket" cancelTestId="button-cancel-ticket"
        submitDisabled={p.ticketUnconfirmed||!p.ticketForm.subject.trim()||!p.ticketForm.description.trim()}>
        {p.ticketUnconfirmed&&<div role="alert" className="space-y-2 rounded-md border p-3 text-sm">
          <p>We could not confirm that your ticket was saved. Checking again sends the same ticket, never a second one.</p>
          <Button type="button" variant="outline" className="min-h-11" disabled={p.ticketSaving} onClick={p.retryTicketCreation} data-testid="button-retry-contact-ticket">Check again</Button>
        </div>}
        <div className="space-y-1.5">
          <Label htmlFor="ticket-subject">Subject *</Label>
          <Input id="ticket-subject" className="min-h-11" value={p.ticketForm.subject} onChange={e => p.setTicketForm(prev => ({ ...prev, subject: e.target.value }))} data-testid="input-ticket-subject" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ticket-description">Description *</Label>
          <Textarea id="ticket-description" value={p.ticketForm.description} onChange={e => p.setTicketForm(prev => ({ ...prev, description: e.target.value }))} rows={5} data-testid="textarea-ticket-description" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ticket-priority">Priority</Label>
          <Select value={p.ticketForm.priority} onValueChange={v => p.setTicketForm(prev => ({ ...prev, priority: v }))}>
            <SelectTrigger id="ticket-priority" className="min-h-11" data-testid="select-ticket-priority"><SelectValue /></SelectTrigger>
            <SelectContent>{["Low", "Normal", "High", "Urgent"].map(level => <SelectItem key={level} value={level}>{level}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </RecordEditDrawer>

      <RecordEditDrawer open={p.showTaskDialog} onOpenChange={p.setShowTaskDialog} title="Create task" testId="dialog-create-task" onCloseAutoFocus={p.onTaskCloseAutoFocus}
        dirty={!!(p.taskForm.title || p.taskForm.description || p.taskForm.dueDate)} saving={p.taskSaving} onSubmit={p.createTask} submitLabel="Create task" submitTestId="button-submit-task" cancelTestId="button-cancel-task" submitDisabled={!p.taskForm.title.trim()}>
        {p.taskSaveError&&<p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm" data-testid="contact-task-save-error">{p.taskSaveError}</p>}
        <div className="space-y-1.5">
          <Label htmlFor="task-title">Title *</Label>
          <Input id="task-title" className="min-h-11" value={p.taskForm.title} onChange={e => p.setTaskForm(prev => ({ ...prev, title: e.target.value }))} data-testid="input-task-title" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-description">Description</Label>
          <Textarea id="task-description" value={p.taskForm.description} onChange={e => p.setTaskForm(prev => ({ ...prev, description: e.target.value }))} rows={5} data-testid="textarea-task-description" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-due">Due</Label>
          <Input id="task-due" type="datetime-local" className="min-h-11" value={p.taskForm.dueDate} onChange={e => p.setTaskForm(prev => ({ ...prev, dueDate: e.target.value }))} aria-describedby="task-due-help" data-testid="input-task-duedate" />
          <p id="task-due-help" className="text-sm text-muted-foreground">Eastern time ({businessZoneAbbreviation()}).</p>
        </div>
      </RecordEditDrawer>

      <RecordEditDrawer open={p.showCompanyDialog} onOpenChange={p.setShowCompanyDialog} title="Link a company" testId="dialog-link-company"
        dirty={!!(p.selectedCompanyId || p.newCompanyForm.legalName || p.newCompanyForm.dba || p.newCompanyForm.website)} saving={p.addCompanyAssociation.isPending || p.createAndLinkCompany.isPending}
        onSubmit={linkCompany} submitLabel={p.companyMode === "existing" ? "Link company" : "Create and link"} submitDisabled={p.companyMode === "existing" ? !p.selectedCompanyId : !p.newCompanyForm.legalName.trim()}
        submitTestId={p.companyMode === "existing" ? "button-submit-link-company" : "button-submit-create-company"} cancelTestId="button-cancel-company">
          <div className="space-y-4">
            <div className="flex gap-2">
              <Button
                variant={p.companyMode === "existing" ? "default" : "outline"}
                type="button" className="min-h-11" aria-pressed={p.companyMode === "existing"}
                onClick={() => p.setCompanyMode("existing")}
                data-testid="button-mode-existing"
              >
                Choose existing
              </Button>
              <Button
                variant={p.companyMode === "new" ? "default" : "outline"}
                type="button" className="min-h-11" aria-pressed={p.companyMode === "new"}
                onClick={() => p.setCompanyMode("new")}
                data-testid="button-mode-new"
              >
                Create new
              </Button>
            </div>

            {p.companyMode === "existing" ? (
              <div className="space-y-2">
                <label htmlFor="input-company-search" className="text-sm font-medium">Search companies</label>
                <Input
                  id="input-company-search"
                  value={p.companySearch}
                  onChange={e => p.setCompanySearch(e.target.value)}
                  placeholder="Name or DBA"
                  autoComplete="off"
                  maxLength={100}
                  onKeyDown={e => {
                    if (e.key !== "ArrowDown") return;
                    const first = document.querySelector<HTMLButtonElement>('[data-testid="company-results"] button[data-company-option]');
                    if (first) { e.preventDefault(); first.focus(); }
                  }}
                  data-testid="input-company-search"
                />
                {p.selectedCompany && (
                  <p className="flex items-center justify-between gap-2 rounded-md border bg-accent/40 px-3 py-2 text-sm" data-testid="company-selected-summary">
                    <span className="min-w-0 truncate">Selected: <strong>{p.selectedCompany.legalName}</strong>{p.selectedCompany.dba ? ` (DBA: ${p.selectedCompany.dba})` : ""}</span>
                    <button type="button" className="shrink-0 underline" onClick={() => p.selectCompany(null)} data-testid="button-clear-company">Clear</button>
                  </p>
                )}
                <p className="text-xs text-muted-foreground" role="status" aria-live="polite" data-testid="company-search-status">
                  {cs.status === "loading" ? "Searching…"
                    : cs.status === "error" ? ""
                    : cs.status === "ready" ? (cs.total === 0 ? "No match" : `${cs.items.length} of ${plural(cs.total ?? cs.items.length, "company", "companies")}${cs.settledQuery ? ` matching “${cs.settledQuery}”` : ""}`)
                    : ""}
                </p>
                <div className="max-h-48 overflow-y-auto border rounded-md" data-testid="company-results"
                  onKeyDown={e => {
                    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                    const options = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-company-option]")];
                    const at = options.indexOf(document.activeElement as HTMLButtonElement);
                    if (at < 0) return;
                    e.preventDefault();
                    if (e.key === "ArrowDown") options[Math.min(at + 1, options.length - 1)]?.focus();
                    else if (at === 0) document.getElementById("input-company-search")?.focus();
                    else options[at - 1]?.focus();
                  }}>
                  {cs.status === "error" ? <p className="p-3 text-sm text-destructive" role="alert">Company search unavailable. <button type="button" className="underline" onClick={cs.retry} data-testid="button-company-search-retry">Retry</button></p> : null}
                  {cs.status === "ready" && cs.items.length === 0 ? <p className="text-sm text-muted-foreground p-3 text-center" data-testid="company-no-match">No companies found</p> : null}
                  {cs.items.map(c => (
                    <button
                      type="button"
                      key={c.id}
                      className={`flex min-h-11 w-full items-center gap-2 p-2 text-left hover-elevate ${p.selectedCompanyId === String(c.id) ? "bg-accent" : ""}`}
                      onClick={() => p.selectCompany(c)}
                      aria-pressed={p.selectedCompanyId === String(c.id)}
                      data-company-option
                      aria-label={`${c.legalName}${c.dba ? `, DBA ${c.dba}` : ""}, company ID ${c.id}`}
                      data-testid={`company-option-${c.id}`}
                    >
                      <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{c.legalName}</p>
                        {c.dba && <p className="text-xs text-muted-foreground truncate">DBA: {c.dba}</p>}
                      </div>
                    </button>
                  ))}
                  {cs.hasMore ? (
                    <div className="p-2 text-center">
                      <Button type="button" variant="outline" size="sm" onClick={cs.loadMore} disabled={cs.loadingMore} data-testid="button-company-load-more">
                        {cs.loadingMore ? "Loading…" : "Show more"}
                      </Button>
                      {cs.moreError ? <p className="pt-1 text-sm text-destructive" role="alert">Could not load more. Try again.</p> : null}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Legal name *</label>
                  <Input
                    value={p.newCompanyForm.legalName}
                    onChange={e => p.setNewCompanyForm(prev => ({ ...prev, legalName: e.target.value }))}
                    placeholder="Company legal name"
                    data-testid="input-new-company-name"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">DBA</label>
                  <Input
                    value={p.newCompanyForm.dba}
                    onChange={e => p.setNewCompanyForm(prev => ({ ...prev, dba: e.target.value }))}
                    placeholder="Doing business as"
                    data-testid="input-new-company-dba"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Industry</label>
                  <Select value={p.newCompanyForm.vertical} onValueChange={v => p.setNewCompanyForm(prev => ({ ...prev, vertical: v }))}>
                    <SelectTrigger data-testid="select-new-company-vertical">
                      <SelectValue placeholder="Choose an industry" />
                    </SelectTrigger>
                    <SelectContent>
                      {VERTICALS.map((v) => (
                        <SelectItem key={v} value={v}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Website</label>
                  <Input
                    value={p.newCompanyForm.website}
                    onChange={e => p.setNewCompanyForm(prev => ({ ...prev, website: e.target.value }))}
                    placeholder="https://..."
                    data-testid="input-new-company-website"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Role</label>
              <Select value={p.companyRole} onValueChange={p.setCompanyRole}>
                <SelectTrigger data-testid="select-company-role">
                  <SelectValue placeholder="Choose a role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Owner">Owner</SelectItem>
                  <SelectItem value="Manager">Manager</SelectItem>
                  <SelectItem value="Employee">Employee</SelectItem>
                  <SelectItem value="Partner">Partner</SelectItem>
                  <SelectItem value="Consultant">Consultant</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="company-primary"
                checked={p.companyIsPrimary}
                onChange={e => p.setCompanyIsPrimary(e.target.checked)}
                className="rounded border-input"
                data-testid="checkbox-company-primary"
              />
              <label htmlFor="company-primary" className="text-sm font-medium cursor-pointer">
                Main company for this contact
              </label>
            </div>
          </div>
      </RecordEditDrawer>
    </>
  );
}
