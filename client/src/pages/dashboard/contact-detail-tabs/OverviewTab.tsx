import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban, CalendarPlus, Check, Mail, Pencil, Phone } from "lucide-react";
import type { Contact, Note, Task } from "@shared/schema";
import { formatBusinessDate, formatBusinessDateTime, formatMoney, formatPhone, plural } from "@shared/crm-format";
import { DueText } from "@/components/crm/DueText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { invalidateWorkFacts, useWorkCommands } from "@/hooks/use-work-commands";
import { humanErrorMessage } from "@/lib/api-error";
import { consentState } from "@/lib/contact-header-presentation";
import { contactReach, reachReasons, optOutSource } from "@shared/contact-reach";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { apiRequest } from "@/lib/queryClient";
import { readableCode, recordedEmail, volumeText } from "@/lib/record-text";
import type { FollowUp } from "./shared";

const card = "rounded-lg border bg-card p-4";
const link = "inline-flex min-h-11 items-center gap-2 break-all text-blue-700 underline-offset-4 hover:underline dark:text-blue-400 lg:min-h-8";
export function OverviewCard({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className={card} aria-label={title} data-testid={testId}>
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">{title}</h3>{action}</div>
      {children}
    </section>
  );
}
function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return <div className="flex items-baseline justify-between gap-4 py-2"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium" data-testid={testId}>{children}</dd></div>;
}

type OpenTask = Task & { effectiveState?: string };
const at = (value: Date | string | null | undefined) => { const time = value ? new Date(value).getTime() : NaN; return Number.isNaN(time) ? null : time; };

/** What to do next for this person: every scheduled deal follow-up and open task, soonest first. */
function NextSteps({ followUps, tasks, onFollowUp }: { followUps: FollowUp[] | undefined; tasks: OpenTask[] | undefined; onFollowUp?: () => void }) {
  const commands = useWorkCommands("task"), { toast } = useOwnedToast();
  const complete = useMutation({
    mutationFn: async (task: OpenTask) => {
      const saved = await (await apiRequest("PUT", `/api/tasks/${task.id}`, commands.edit(task, { status: "completed" }))).json();
      if (saved?.id !== task.id) throw new Error("The task could not be confirmed as done.");
    },
    onSuccess: () => { invalidateWorkFacts(); toast({ title: "Task done" }); },
    onError: (error) => toast({ title: "Task not saved", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const steps = [
    ...(followUps ?? []).map(followUp => ({ kind: "follow-up" as const, id: followUp.dealId, due: at(followUp.at), followUp })),
    ...(tasks ?? []).map(task => ({ kind: "task" as const, id: task.id, due: at(task.dueDate), task })),
  ].sort((a, b) => { const left = a.due ?? Infinity, right = b.due ?? Infinity; return left === right ? a.id - b.id : left - right; });
  const taskStep = (task: OpenTask) => (
    <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm" data-testid={`contact-open-task-${task.id}`}>
      <div className="min-w-0 flex-1 basis-40">
        <Link href={taskSelectionHref(task.id)} className="break-words font-medium underline-offset-4 hover:underline">{task.title || "Untitled task"}</Link>
        <p><DueText at={task.dueDate} /></p>
      </div>
      <Button size="sm" variant="outline" className="min-h-11 gap-2 lg:min-h-9" disabled={complete.isPending || !Number.isInteger(task.authorityFence)} onClick={() => complete.mutate(task)}
        aria-label={`Mark done: ${task.title}`} data-testid={`button-contact-task-done-${task.id}`}><Check className="h-4 w-4" aria-hidden="true" />Mark done</Button>
    </li>
  );
  return (
    <section className="rounded-lg border border-l-4 border-l-primary bg-card p-4" aria-label="Next steps" data-testid="contact-next-steps">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Next steps</h3>
          {onFollowUp && <Button size="sm" variant="outline" className="min-h-11 gap-2 lg:min-h-9" onClick={onFollowUp} data-testid="button-overview-follow-up"><CalendarPlus className="h-4 w-4" aria-hidden="true" />Schedule follow-up</Button>}
      </div>
      {tasks === undefined ? <p role="alert" className="text-sm">Tasks could not be loaded. Reload the page to try again.</p>
        : !steps.length ? <p className="py-2 text-sm text-muted-foreground" data-testid="contact-next-steps-empty">Nothing is planned for this contact.{onFollowUp && " Schedule a follow-up so they are not missed."}</p>
        : <ul className="divide-y">
          {steps.map(step => step.kind === "follow-up" ? <li key={`deal-${step.id}`} className="py-3 text-sm" data-testid="contact-follow-up">
            <Link href={`/dashboard/pipeline?id=${step.id}`} className="break-words font-medium underline-offset-4 hover:underline">{step.followUp.name ? `Follow up on ${step.followUp.name}` : "Follow up on their deal"}</Link>
            <p><DueText at={step.followUp.at} /></p>
          </li> : taskStep(step.task))}
        </ul>}
    </section>
  );
}

function LatestNotes({ notes, onAll }: { notes: Note[] | undefined; onAll: () => void }) {
  return (
    <OverviewCard title="Latest notes" testId="contact-latest-notes" action={<Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={onAll}>{notes?.length ? "All notes" : "Add note"}</Button>}>
      {notes === undefined ? <p role="alert" className="text-sm">Notes could not be loaded.</p> : !notes.length ? <p className="text-sm text-muted-foreground">No notes yet.</p>
        : <ul className="divide-y text-sm">{notes.slice(0, 3).map(note => <li key={note.id} className="py-3 first:pt-0">
          <p className="line-clamp-4 max-w-[70ch] whitespace-pre-wrap break-words">{note.content}</p>
          <p className="mt-1 text-muted-foreground">{formatBusinessDateTime(note.createdAt)}</p>
        </li>)}</ul>}
    </OverviewCard>
  );
}

// ── Suppression Status Card ───────────────────────────────────────────────────
interface SuppressionStatus {
  isSuppressed: boolean;
  optOuts?: Array<{ channel: string; source: string | null; at: string | null; method?: string | null }>;
  suppressionReasons: string[];
  doNotContact: boolean;
  dncReason?: string;
  dncDate?: string;
  dncSource?: string;
  optOutStatus?: string;
  optOutDate?: string;
  unsubscribeStatus?: string;
  unsubscribeDate?: string;
  bounceStatus?: string;
  bounceReason?: string;
  complaintStatus?: string;
  emailStatus?: string;
  smsConsentStatus?: string;
  suppressionHistory?: Array<{ reason: string; source: string; date: string }>;
}

function SuppressionStatusCard({ contact }: { contact: Contact }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [dncReason, setDncReason] = useState("");
  const [showDncForm, setShowDncForm] = useState(false);

  const { data: suppression, isLoading, isError } = useQuery<SuppressionStatus>({
    queryKey: [`/api/contacts/${contact.id}/suppression-status`],
    staleTime: 30_000,
  });

  // The form goes away when it is saved or cancelled, so the keyboard moves to what took its place.
  const status = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null), moveTo = useRef<"status" | "opener" | null>(null);
  useEffect(() => {
    const target = moveTo.current === "status" ? status.current : moveTo.current === "opener" ? opener.current : null;
    if (target) { moveTo.current = null; target.focus(); }
  });

  const markDnc = useMutation({
    mutationFn: () => apiRequest("POST", `/api/contacts/${contact.id}/mark-dnc`, { reason: dncReason, source: "manual_crm" }),
    onSuccess: () => {
      // The page reads the record under this key, so its call and email links follow the change at once.
      qc.invalidateQueries({ queryKey: ["/api/contacts", contact.id] });
      qc.invalidateQueries({ queryKey: [`/api/contacts/${contact.id}`] });
      qc.invalidateQueries({ queryKey: [`/api/contacts/${contact.id}/suppression-status`] });
      toast({ title: "Marked do not contact", description: dncReason });
      setDncReason("");
      moveTo.current = "status";
      setShowDncForm(false);
    },
    onError: (err: any) => toast({ title: "Not marked do not contact", description: humanErrorMessage(err, "Your reason is still here. Try again."), variant: "destructive" }),
  });

  const s = suppression;

  // Only what is true of this person is listed; a wall of unticked boxes says nothing.
  // The page record and the live status are read separately; a stop in either one counts.
  const blocks = [...new Set([...reachReasons(contactReach(contact)), ...(s ? reachReasons(contactReach(s)) : [])])];
  const answer = (channel: "email" | "sms") => { const { state } = consentState(contact, channel); return state === "recorded" ? "Yes" : state === "denied" ? "No" : "Not asked yet"; };
  return (
    <OverviewCard title="Contact permission" testId="card-suppression-status">
      {isError && <p role="alert" className="mb-2 text-sm">Do-not-contact status could not be loaded. Check before you reach out.</p>}
      {(s?.isSuppressed || blocks.length > 0) && <div ref={status} tabIndex={-1} className="mb-2 flex items-start gap-2 rounded-md border border-destructive/40 p-3 text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <div><p className="font-medium">Automatic messages are off for this contact.</p>{blocks.map(block => <p key={block}>{block}</p>)}
          {s?.doNotContact && s.dncReason && <p className="text-muted-foreground">{s.dncReason}{s.dncDate ? `, ${formatBusinessDate(s.dncDate)}` : ""}</p>}
          {s?.optOuts?.filter(entry => blocks.some(block => entry.channel === "email" ? /email|do not contact|opted out$/i.test(block) : /text|do not contact|opted out$/i.test(block))).map(entry =>
            <p key={entry.channel} className="text-muted-foreground" data-testid={`opt-out-source-${entry.channel}`}>{entry.channel === "email" ? "Email" : entry.channel === "sms" ? "Texts" : "Phone"}: {optOutSource(entry.source, entry.method)}{entry.at ? `, ${formatBusinessDate(entry.at)}` : ""}.</p>)}</div>
      </div>}
      <dl className="divide-y text-sm">
        <Fact label="Agreed to email" testId="overview-consent-email">{answer("email")}</Fact>
        <Fact label="Agreed to texts" testId="overview-consent-sms">{answer("sms")}</Fact>
      </dl>
      {!isLoading && !s?.doNotContact && (showDncForm ? (
        <div className="mt-3 space-y-2">
          <Label htmlFor="dnc-reason" className="text-sm">What did they say? This is kept as proof of the request.</Label>
          <Input id="dnc-reason" autoFocus value={dncReason} onChange={e => setDncReason(e.target.value)} placeholder="Example: asked us to stop calling" data-testid="input-dnc-reason" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="destructive" className="min-h-11 lg:min-h-9" disabled={dncReason.trim().length < 3 || markDnc.isPending} onClick={() => markDnc.mutate()} data-testid="btn-confirm-dnc">Mark do not contact</Button>
            <Button size="sm" variant="ghost" className="min-h-11 lg:min-h-9" onClick={() => { moveTo.current = "opener"; setShowDncForm(false); setDncReason(""); }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button ref={opener} size="sm" variant="outline" className="mt-3 min-h-11 gap-2 text-destructive lg:min-h-9" onClick={() => setShowDncForm(true)} data-testid="btn-mark-dnc"><Ban className="h-4 w-4" aria-hidden="true" />Mark do not contact</Button>
      ))}
    </OverviewCard>
  );
}

function DecisionMaker({ contact }: { contact: Contact }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  // The server keeps this as a manager's review of one person at one linked location, so both are needed to change it.
  const canChange = (user?.role === "admin" || user?.role === "manager") && Number.isInteger(contact.businessId);

  const toggleDm = useMutation({
    mutationFn: (isDecisionMaker: boolean) =>
      apiRequest("PATCH", `/api/contacts/${contact.id}/decision-maker`, { businessId: contact.businessId, decision: isDecisionMaker ? "decision_maker" : "not_decision_maker" }, { "Idempotency-Key": crypto.randomUUID() }),
    onSuccess: (_saved, marked) => {
      qc.invalidateQueries({ queryKey: ["/api/contacts", contact.id] });
      qc.invalidateQueries({ queryKey: [`/api/contacts/${contact.id}`] });
      toast({ title: marked ? "Marked as decision maker" : "Decision maker mark removed" });
    },
    onError: () => toast({ title: "The decision maker mark was not saved", description: "Try again.", variant: "destructive" }),
  });

  return (
    <Fact label="Decision maker" testId={contact.isDecisionMaker ? "badge-is-dm" : "badge-not-dm"}>
      <span className="inline-flex flex-wrap items-center justify-end gap-2">{contact.isDecisionMaker ? "Yes" : "Not marked"}
        {canChange && <Button variant="ghost" size="sm" className="min-h-11 px-2 text-blue-700 dark:text-blue-400 lg:min-h-8" onClick={() => toggleDm.mutate(!contact.isDecisionMaker)} disabled={toggleDm.isPending} data-testid="btn-toggle-dm">{contact.isDecisionMaker ? "Undo" : "Mark yes"}</Button>}
      </span>
    </Fact>
  );
}

/** Only details someone has recorded. Missing ones are offered once, as a way to add them, instead of a column of dashes. */
function ContactDetails({ contact, ownerName, onEdit }: { contact: Contact; ownerName: string | null; onEdit: () => void }) {
  const reach = contactReach(contact), email = recordedEmail(contact.email), yes = (value: boolean | null | undefined) => value ? "Yes" : null;
  const paidSearch = contact.utmSource?.toLowerCase() === "google" && contact.utmMedium?.toLowerCase() === "cpc";
  const facts: Array<[string, ReactNode]> = [
    ["Title", contact.title], ["Industry", contact.vertical && readableCode(contact.vertical)], ["Monthly volume", contact.monthlyVolume && volumeText(contact.monthlyVolume)],
    ["Current provider", contact.currentProvider], ["Best way to reach them", contact.preferredChannel && readableCode(contact.preferredChannel)],
    ["Employees", contact.employeeCount], ["Offer discussed", contact.primaryOfferPath && readableCode(contact.primaryOfferPath)], ["Interested in 0% processing", yes(contact.interestedIn0Percent)],
    ["Needs a terminal", yes(contact.needTerminal)], ["Referred by", contact.referralSource], ["Came from", paidSearch ? "Google Ads" : contact.leadSource && readableCode(contact.leadSource)],
    ["Time zone", contact.timezone], ["Last contacted", contact.lastContactedAt && formatBusinessDate(contact.lastContactedAt)], ["Owner", ownerName], ["Added", contact.createdAt && formatBusinessDate(contact.createdAt)],
  ];
  const social = ([["LinkedIn", contact.linkedinUrl], ["Facebook", contact.facebookUrl]] as const).filter(([, href]) => /^https?:\/\//i.test(href ?? ""));
  return (
    <OverviewCard title="Contact details" testId="card-contact-details" action={<Button size="sm" variant="outline" className="min-h-11 gap-2 lg:min-h-9" onClick={onEdit} data-testid="button-overview-edit"><Pencil className="h-4 w-4" aria-hidden="true" />Edit</Button>}>
      <div className="mb-2 flex flex-col items-start text-sm">
        {contact.phone ? (reach.call ? <span className="py-1">{formatPhone(contact.phone)}</span> : <a className={link} href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}><Phone className="h-4 w-4 shrink-0" aria-hidden="true" />{formatPhone(contact.phone)}</a>) : <span className="py-1 text-muted-foreground">No phone number</span>}
        {email ? (reach.email ? <span className="break-all py-1">{email}</span> : <a className={link} href={`mailto:${email}`}><Mail className="h-4 w-4 shrink-0" aria-hidden="true" />{email}</a>) : <span className="py-1 text-muted-foreground">No email address</span>}
      </div>
      <dl className="divide-y border-t text-sm">
        {facts.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false).map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
        <DecisionMaker contact={contact} />
        {social.map(([label, href]) => <Fact key={label} label={label}><a href={href!} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline-offset-4 hover:underline dark:text-blue-400">Open profile</a></Fact>)}
      </dl>
    </OverviewCard>
  );
}

export type OverviewTabProps = {
  contact: Contact;
  ownerName: string | null;
  followUps: FollowUp[] | undefined;
  openTasks: OpenTask[] | undefined;
  notes: Note[] | undefined;
  dealsCount: number | null;
  totalDealVolume: number | null;
  openTicketsCount: number | null;
  /** The business card, kept by the page because it owns the linking dialog. */
  business: ReactNode;
  /** A suggested action and the original request sit under the next steps. */
  children?: ReactNode;
  onFollowUp?: () => void;
  onEdit: () => void;
  onSection: (section: "deals" | "tickets" | "notes" | "tasks") => void;
};

export function OverviewTab({ contact, ownerName, followUps, openTasks, notes, dealsCount, totalDealVolume, openTicketsCount, business, children, onFollowUp, onEdit, onSection }: OverviewTabProps) {
  const row = "flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left hover:underline underline-offset-4";
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <NextSteps followUps={followUps} tasks={openTasks} onFollowUp={onFollowUp} />
        {children}
        <LatestNotes notes={notes} onAll={() => onSection("notes")} />
        <OverviewCard title="Deals and support" testId="contact-work-summary">
          <div className="divide-y text-sm">
            <button type="button" className={row} onClick={() => onSection("deals")}><span>Deals{totalDealVolume !== null && <span className="text-muted-foreground" data-testid="text-total-deal-volume">, {formatMoney(totalDealVolume, { cents: false })} a month</span>}</span><span className="font-medium tabular-nums" data-testid="text-deal-count">{dealsCount ?? "Not available"}</span></button>
            <button type="button" className={row} onClick={() => onSection("tasks")}><span>Open tasks</span><span className="font-medium tabular-nums" data-testid="text-pending-tasks">{openTasks?.length ?? "Not available"}</span></button>
            <button type="button" className={row} onClick={() => onSection("tickets")}><span>Open support tickets</span><span className="font-medium tabular-nums" data-testid="text-open-tickets">{openTicketsCount ?? "Not available"}</span></button>
          </div>
          <OutreachTotals contact={contact} />
        </OverviewCard>
      </div>
      <aside className="min-w-0 space-y-4">
        <ContactDetails contact={contact} ownerName={ownerName} onEdit={onEdit} />
        {business}
        <SuppressionStatusCard contact={contact} />
      </aside>
    </div>
  );
}

function OutreachTotals({ contact }: { contact: Contact }) {
  const totals = contact as Contact & { totalCalls?: number | null; totalEmails?: number | null; totalSms?: number | null };
  const parts = [totals.totalCalls != null && plural(totals.totalCalls, "call"), totals.totalEmails != null && plural(totals.totalEmails, "email"), totals.totalSms != null && plural(totals.totalSms, "text")].filter(Boolean);
  return parts.length ? <p className="border-t pt-3 text-sm text-muted-foreground" data-testid="stat-outreach-summary">So far: {parts.join(", ")}</p> : null;
}
