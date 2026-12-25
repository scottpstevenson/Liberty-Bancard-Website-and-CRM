import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { formatBusinessDate } from "@shared/crm-format";
import { RFI_CATEGORIES, RFI_STATUSES, type Rfi as StoredRfi } from "@shared/schema";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { RowMenu } from "@/components/crm/RowMenu";
import { StaffPicker } from "@/components/crm/StaffPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCrmActorIdentity, useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useRfiCommand } from "@/hooks/use-rfi-command";
import { useStaffNames } from "@/hooks/use-staff-names";
import { useToast } from "@/hooks/use-toast";
import { errorStatus } from "@/lib/api-error";
import { requestProblem } from "@/lib/request-problem";
import { workDueDateChange, workDueDay } from "@/lib/work-due-date";
import { Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, sectionButton, textLink, type Tone } from "@/pages/dashboard/contact-detail-tabs/shared";

/** Dates arrive as text. */
type Rfi = Omit<StoredRfi, "dueDate" | "respondedAt" | "createdAt"> & { dueDate: string | null; respondedAt: string | null; createdAt: string | null };
const statusWords: Record<string, { label: string; tone: Tone }> = {
  Open: { label: "Not started", tone: "plain" }, "In Progress": { label: "In progress", tone: "plain" }, "Waiting on Merchant": { label: "Waiting on merchant", tone: "warn" },
  Responded: { label: "Answered", tone: "good" }, Closed: { label: "Closed", tone: "plain" },
};
const statusOf = (rfi: Rfi) => statusWords[rfi.status ?? ""] ?? { label: rfi.status || "Status not recorded", tone: "plain" as const };
const isClosed = (rfi: Rfi) => rfi.status === "Closed";
const blank = { subject: "", description: "", category: "General", priority: "Normal", status: "Open", dueDate: "", assignedTo: "", response: "" };
const field = "block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base lg:min-h-9 lg:text-sm";

export default function RfiTab({ contactId }: { contactId: number }) {
  const { toast } = useToast(), staffName = useStaffNames();
  const commands = useRfiCommand(`contact:${contactId}`), actor = useCrmActorIdentity(), savingRef = useRef(false);
  const read = useQuery<Rfi[]>({
    queryKey: ["/api/rfis", "contact", contactId],
    enabled: Number.isSafeInteger(contactId) && contactId > 0,
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/rfis?contactId=${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}: Contact RFIs unavailable`);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error("RFI response shape unavailable");
      return rows;
    },
    staleTime: 30_000,
  });
  const [open, setOpen] = useState(false), [editing, setEditing] = useState<Rfi | null>(null), [form, setForm] = useState({ ...blank });
  const [saving, setSaving] = useState(false), [subjectProblem, setSubjectProblem] = useState(""), [saveProblem, setSaveProblem] = useState("");
  const set = (change: Partial<typeof blank>) => setForm(current => ({ ...current, ...change }));
  useEffect(() => { setOpen(false); setEditing(null); setForm({ ...blank }); setSubjectProblem(""); setSaveProblem(""); }, [actor, contactId]);

  const original = useRef({ ...blank }), [discarding, setDiscarding] = useState(false);
  const leave = () => { if (saving) return; if (JSON.stringify(form) !== JSON.stringify(original.current)) setDiscarding(true); else setOpen(false); };
  const start = (rfi: Rfi | null) => {
    setEditing(rfi); setSubjectProblem(""); setSaveProblem("");
    const opened = rfi ? { subject: rfi.subject || "", description: rfi.description || "", category: rfi.category || "General", priority: rfi.priority || "Normal", status: rfi.status ?? "", dueDate: workDueDay(rfi.dueDate), assignedTo: rfi.assignedTo || "", response: rfi.response || "" } : { ...blank };
    original.current = opened; setForm(opened);
    setOpen(true);
  };
  const save = async () => {
    if (savingRef.current || !read.data) return;
    if (!form.subject.trim()) { setSubjectProblem("Enter what you need from them."); document.getElementById("rfi-subject")?.focus(); return; }
    savingRef.current = true; setSaving(true); setSaveProblem("");
    const answer = form.response.trim(), answered = !!editing && answer !== (editing.response ?? "").trim();
    // An answer marks the request as answered, unless another status was chosen. The RFIs page does the same.
    const status = answered && answer && form.status === (editing?.status ?? "") && !["Responded", "Closed"].includes(form.status) ? "Responded" : form.status;
    try {
      // Send explicit null for cleared optional fields so the server persists the clear.
      await commands.execute({
        contactId, subject: form.subject.trim(), description: form.description.trim() || null, category: form.category || null, priority: form.priority || null, status: status || null,
        ...workDueDateChange(form.dueDate, editing?.dueDate),
        ...(answered ? { response: answer || null } : {}),
        // Send the assignee only when it changed, so saving another field never re-checks an old assignment.
        ...(form.assignedTo.trim().toLowerCase() === (editing?.assignedTo ?? "").trim().toLowerCase() ? {} : { assignedTo: form.assignedTo || null }),
      }, editing ?? undefined);
      toast({ title: editing ? "Request updated" : "Request added" });
      setOpen(false);
    } catch (error) {
      setSaveProblem(requestProblem(error, "This was not confirmed. Close this window and choose Check again."));
    } finally { setSaving(false); savingRef.current = false; }
  };
  const move = async (rfi: Rfi, status: string, done: string) => {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true);
    try { await commands.execute({ status }, rfi); toast({ title: done }); }
    catch (error) { toast({ title: "The request was not changed", description: requestProblem(error, "This was not confirmed. Choose Check again above the list."), variant: "destructive" }); }
    finally { setSaving(false); savingRef.current = false; }
  };

  const newButton = <Button size="sm" className={sectionButton} disabled={!read.data} onClick={() => start(null)} data-testid="button-create-rfi"><Plus className="h-4 w-4" aria-hidden="true" />New request</Button>;
  const row = (rfi: Rfi) => {
    const status = statusOf(rfi), late = !!rfi.dueDate && !isClosed(rfi) && rfi.status !== "Responded" && new Date(rfi.dueDate).getTime() < Date.now() && workDueDay(rfi.dueDate) !== workDueDay(new Date().toISOString());
    return (
      <li key={rfi.id} className="flex items-start justify-between gap-2 py-3 text-sm" data-testid={`row-rfi-${rfi.id}`}>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" className={`-my-3 break-words py-3 text-left font-medium ${textLink}`} onClick={() => start(rfi)} data-testid={`button-edit-rfi-${rfi.id}`}>{rfi.subject}</button>
            <Chip tone={status.tone}>{status.label}</Chip>
            {["High", "Urgent"].includes(rfi.priority ?? "") && !isClosed(rfi) && <Chip tone={rfi.priority === "Urgent" ? "bad" : "warn"}>{rfi.priority} priority</Chip>}
          </div>
          {rfi.response?.trim() ? <p className="max-w-[70ch] break-words"><span className="font-medium">Answer:</span> {rfi.response}</p> : rfi.description && <p className="line-clamp-2 max-w-[70ch] break-words">{rfi.description}</p>}
          {!isClosed(rfi) && rfi.status !== "Responded" && <p className={late ? "font-medium text-destructive" : "text-muted-foreground"}>{rfi.dueDate ? `${late ? "Overdue since" : "Due"} ${formatBusinessDate(rfi.dueDate)}` : "No due date"}</p>}
          <p className="text-muted-foreground">{rfi.assignedTo ? `Assigned to ${staffName(rfi.assignedTo)}` : "No one is assigned"}{rfi.category && rfi.category !== "General" ? `. About ${rfi.category.toLowerCase()}` : ""}</p>
        </div>
        <RowMenu label={`Actions for ${rfi.subject}`} testId={`button-rfi-menu-${rfi.id}`}>
          <DropdownMenuItem onSelect={() => window.setTimeout(() => start(rfi), 0)}>{isClosed(rfi) ? "Edit" : "Edit or add the answer"}</DropdownMenuItem>
          {rfi.status === "Open" && <DropdownMenuItem disabled={saving} onSelect={() => void move(rfi, "In Progress", "Request started")}>Start work</DropdownMenuItem>}
          {isClosed(rfi) ? <DropdownMenuItem disabled={saving} onSelect={() => void move(rfi, "Open", "Request reopened")}>Reopen</DropdownMenuItem>
            : <DropdownMenuItem disabled={saving} onSelect={() => void move(rfi, "Closed", "Request closed")}>Close</DropdownMenuItem>}
        </RowMenu>
      </li>
    );
  };
  // Late and soonest first, then the ones without a date.
  const due = (rfi: Rfi) => rfi.dueDate ? new Date(rfi.dueDate).getTime() : Infinity;
  const active = (read.data ?? []).filter(rfi => !isClosed(rfi)).sort((a, b) => Number(a.status === "Responded") - Number(b.status === "Responded") || (due(a) === due(b) ? 0 : due(a) - due(b))), closed = (read.data ?? []).filter(isClosed);

  return (
    <div className="space-y-4" data-testid="rfi-tab">
      {commands.uncertain.map(key => <div key={key} role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm"><p className="min-w-0 flex-1 basis-60">We could not confirm your last change to a request. Checking again will not save it twice.</p>
        <Button size="sm" className={sectionButton} onClick={() => void commands.retry(key).then(() => toast({ title: "Change confirmed" })).catch(error => toast({ title: "Still not confirmed", description: requestProblem(error, "Check your connection, then try again."), variant: "destructive" }))}>Check again</Button></div>)}
      {read.isError ? (errorStatus(read.error) === 403 ? <CrmDataState state="denied" message="Your account cannot see information requests for this contact." /> : <LoadProblem what="Information requests" onRetry={() => void read.refetch()} testId="rfis-error" />)
        : !read.data ? <SectionLoading label="Loading information requests" />
        : read.data.length === 0 ? <EmptyPanel title="No information requests yet" action={newButton} testId="rfis-empty">Add one when you are waiting for something from this merchant, such as a voided check.</EmptyPanel>
        : <>
          <Panel title="Waiting for information" action={newButton} testId="table-rfis">{active.length ? <ul className="divide-y">{active.map(row)}</ul> : <p className="text-sm text-muted-foreground">Every request for this contact is closed.</p>}</Panel>
          {closed.length > 0 && <Panel title="Closed requests"><ul className="divide-y">{closed.map(row)}</ul></Panel>}
        </>}

      <Dialog open={open} onOpenChange={next => { if (!next) leave(); }}>
        <DialogContent data-testid="dialog-rfi-form" aria-busy={saving}>
          <DialogHeader className="text-left"><DialogTitle>{editing ? "Edit request" : "New request"}</DialogTitle><DialogDescription>Only your team sees this. Nothing is emailed to the merchant.</DialogDescription></DialogHeader>
          <form id="rfi-form" className="space-y-4" noValidate onSubmit={event => { event.preventDefault(); void save(); }}>
            <div className="space-y-2">
              <Label htmlFor="rfi-subject">What do you need?</Label>
              <Input id="rfi-subject" className="min-h-11 text-base lg:text-sm" value={form.subject} onChange={event => { set({ subject: event.target.value }); setSubjectProblem(""); }} placeholder="Voided check" aria-invalid={!!subjectProblem} aria-describedby={subjectProblem ? "rfi-subject-problem" : undefined} data-testid="input-rfi-subject" />
              {subjectProblem && <p id="rfi-subject-problem" className="text-sm text-destructive" data-testid="error-rfi-subject">{subjectProblem}</p>}
            </div>
            <div className="space-y-2"><Label htmlFor="rfi-details">Details (optional)</Label><Textarea id="rfi-details" rows={3} className="text-base lg:text-sm" value={form.description} onChange={event => set({ description: event.target.value })} data-testid="input-rfi-description" /></div>
            {editing && <div className="space-y-2"><Label htmlFor="rfi-answer">Their answer (optional)</Label><Textarea id="rfi-answer" rows={3} className="text-base lg:text-sm" value={form.response} onChange={event => set({ response: event.target.value })} data-testid="input-rfi-response" /></div>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="rfi-status">Status</Label><select id="rfi-status" className={field} value={form.status} onChange={event => set({ status: event.target.value })} data-testid="select-rfi-status">
                {!(RFI_STATUSES as readonly string[]).includes(form.status) && <option value={form.status}>{form.status || "Not recorded"}</option>}{RFI_STATUSES.map(status => <option key={status} value={status}>{statusWords[status]?.label ?? status}</option>)}</select></div>
              <div className="space-y-2"><Label htmlFor="rfi-due">Due date (optional)</Label><Input id="rfi-due" type="date" className="min-h-11 text-base lg:text-sm" value={form.dueDate} onChange={event => set({ dueDate: event.target.value })} data-testid="input-rfi-due-date" /></div>
              <div className="space-y-2"><Label htmlFor="rfi-priority">Priority</Label><select id="rfi-priority" className={field} value={form.priority} onChange={event => set({ priority: event.target.value })} data-testid="select-rfi-priority">{["Low", "Normal", "High", "Urgent"].map(value => <option key={value}>{value}</option>)}</select></div>
              <div className="space-y-2"><Label htmlFor="rfi-category">About</Label><select id="rfi-category" className={field} value={form.category} onChange={event => set({ category: event.target.value })} data-testid="select-rfi-category">
                {!(RFI_CATEGORIES as readonly string[]).includes(form.category) && <option>{form.category}</option>}{RFI_CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></div>
            </div>
            <StaffPicker value={form.assignedTo} onChange={assignedTo => set({ assignedTo })} contactId={contactId} dealId={editing?.dealId} disabled={saving} enabled={open} testId="select-rfi-assignee" />
            {saveProblem && <p role="alert" className="text-sm text-destructive" data-testid="error-rfi-save">{saveProblem}</p>}
          </form>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={leave} data-testid="button-cancel-rfi">Cancel</Button>
            <Button type="submit" form="rfi-form" disabled={saving} data-testid="button-save-rfi">{saving ? "Saving…" : editing ? "Save changes" : "Add request"}</Button>
          </DialogFooter>
          <ConfirmDialog open={discarding} title="Discard this request?" description="What you typed will not be saved." confirmLabel="Discard" cancelLabel="Keep writing" destructive onConfirm={() => { setDiscarding(false); setOpen(false); }} onClose={() => setDiscarding(false)} testId="dialog-discard-rfi" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
