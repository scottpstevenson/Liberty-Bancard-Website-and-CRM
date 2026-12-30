import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban, Check, Mail, Pencil, Phone } from "lucide-react";
import type { Contact, Deal, Task } from "@shared/schema";
import { formatBusinessDate, formatMoney, formatPhone, plural } from "@shared/crm-format";
import { DueText } from "@/components/crm/DueText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import type { HomeStep } from "@shared/home-queue";
import { useNextSteps } from "@/hooks/use-next-steps";
import { moveLaterLabel } from "@shared/follow-up-at";
import { humanErrorMessage } from "@/lib/api-error";
import { consentState } from "@/lib/contact-header-presentation";
import { contactReach, reachReasons, optOutSource } from "@shared/contact-reach";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { readableCode, recordedEmail, volumeText } from "@/lib/record-text";
import { Chip, type FollowUp } from "./shared";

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
  const change = useNextSteps();
  const [all, setAll] = useState(false);
  const steps = [
    ...(followUps ?? []).map(followUp => ({ key: `deal-${followUp.dealId}`, id: followUp.dealId, due: at(followUp.at), at: followUp.at as string | Date | null, title: followUp.name ? `Follow up on ${followUp.name}` : "Follow up on their deal",
      href: `/dashboard/pipeline?id=${followUp.dealId}`, ref: { kind: "follow-up", dealId: followUp.dealId, at: followUp.at } as HomeStep, ready: true })),
    ...(tasks ?? []).map(task => ({ key: `task-${task.id}`, id: task.id, due: at(task.dueDate), at: task.dueDate as string | Date | null, title: task.title || "Untitled task",
      href: taskSelectionHref(task.id), ref: { kind: "task", id: task.id, authorityFence: task.authorityFence } as HomeStep, ready: Number.isInteger(task.authorityFence) })),
  ].sort((a, b) => { const left = a.due ?? Infinity, right = b.due ?? Infinity; return left === right ? a.id - b.id : left - right; });
  const shown = all ? steps : steps.slice(0, STEPS_SHOWN);
  return (
    <section className="rounded-lg border border-l-4 border-l-primary bg-card p-4" aria-label="Next steps" data-testid="contact-next-steps">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{steps.length === 1 ? "Next step" : "Next steps"}</h3>
        {onFollowUp && <Button size="sm" variant="ghost" className="min-h-11 px-2 text-blue-700 dark:text-blue-400 lg:min-h-9" onClick={onFollowUp} aria-label="Add a follow-up" data-testid="button-overview-follow-up">Add</Button>}
      </div>
      {tasks === undefined ? <p role="alert" className="text-sm">Tasks could not be loaded. Reload the page to try again.</p>
        : !steps.length ? <p className="py-2 text-sm text-muted-foreground" data-testid="contact-next-steps-empty">Nothing is planned for this contact.{onFollowUp && " Add a follow-up so they are not missed."}</p>
        : <ul className="divide-y">
          {shown.map((step, index) => {
            // The first step is the one to act on, so it gets the full buttons. The rest stay one line each.
            const first = index === 0, busy = change.isPending || !step.ready;
            const done = <Button size="sm" variant="outline" className={cn("min-h-11 gap-2 lg:min-h-9", first && "flex-1 md:flex-none")} disabled={busy} onClick={() => change.mutate({ step: step.ref, change: "done" })} aria-label={`Done: ${step.title}`}
              data-testid={step.ref.kind === "task" ? `button-contact-task-done-${step.id}` : `button-contact-follow-up-done-${step.id}`}><Check className="h-4 w-4" aria-hidden="true" />Done</Button>;
            return <li key={step.key} className={cn("py-3 text-sm last:pb-0", !first && "flex items-center justify-between gap-3")} data-testid={step.ref.kind === "task" ? `contact-open-task-${step.id}` : "contact-follow-up"}>
              <div className="min-w-0"><Link href={step.href} className="break-words text-base font-medium underline-offset-4 hover:underline lg:text-sm">{step.title}</Link>
                <p><DueText at={step.at} /></p></div>
              {!first ? done : <div className="mt-2 flex gap-2">{done}
                <Button size="sm" variant="outline" className="min-h-11 flex-1 md:flex-none lg:min-h-9" disabled={busy} onClick={() => change.mutate({ step: step.ref, change: "tomorrow" })} aria-label={`${moveLaterLabel()}: ${step.title}`} data-testid="button-next-step-later">{moveLaterLabel()}</Button></div>}
            </li>;
          })}
        </ul>}
      {steps.length > STEPS_SHOWN && <Button size="sm" variant="ghost" className="mt-2 min-h-11 px-0 text-blue-700 dark:text-blue-400 hover:bg-transparent hover:underline lg:min-h-9" onClick={() => setAll(!all)} aria-expanded={all}>{all ? "Show fewer" : `Show all ${steps.length}`}</Button>}
    </section>
  );
}

const STEPS_SHOWN = 4;

function DealsCard({ deals, onboarding, onDeals }: { deals: OpenDeal[] | undefined; onboarding: number; onDeals: () => void }) {
  const known = (deals ?? []).map(deal => Number.parseFloat(String(deal.totalVolume ?? ""))), total = known.length && known.every(Number.isFinite) ? known.reduce((sum, value) => sum + value, 0) : null;
  return (
    <OverviewCard title={total ? `Deals, ${formatMoney(total, { cents: false })} a month` : "Deals"} testId="contact-work-summary" action={<Button size="sm" variant="ghost" className="min-h-11 px-2 text-blue-700 dark:text-blue-400 lg:min-h-9" onClick={onDeals}>Open deals</Button>}>
      {deals === undefined ? <p role="alert" className="text-sm">Deals could not be loaded.</p>
        : !deals.length ? <p className="text-sm text-muted-foreground" data-testid="text-deal-count">{onboarding ? "No open sales deals. This merchant is in onboarding." : "No open deals."}</p>
        : <ul className="divide-y text-sm">{deals.map(deal => <li key={deal.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
          <Link href={`/dashboard/pipeline?id=${deal.id}`} className="min-w-0 break-words font-medium underline-offset-4 hover:underline">{deal.name || "Unnamed deal"}</Link><Chip>{deal.stage}</Chip></li>)}</ul>}
      {!!deals?.length && onboarding > 0 && <p className="border-t pt-3 text-sm text-muted-foreground">Also in onboarding.</p>}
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

  const [link, setLink] = useState<string | null>(null);
  const copyLink = useMutation({
    mutationFn: async () => (await (await apiRequest("POST", `/api/contacts/${contact.id}/email-preferences-link`)).json()).url as string,
    onSuccess: async (url) => {
      try { await navigator.clipboard.writeText(url); toast({ title: "Link copied", description: "Send it only to this person. They choose, not you." }); }
      catch { setLink(url); }
    },
    onError: (err: any) => toast({ title: "Link not copied", description: humanErrorMessage(err, "Try again."), variant: "destructive" }),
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
      {contact.email && !isLoading && !s?.doNotContact && answer("email") !== "Yes" && <>
        <Button size="sm" variant="outline" className="mr-2 mt-3 min-h-11 lg:min-h-9" disabled={copyLink.isPending} onClick={() => copyLink.mutate()} data-testid="btn-copy-email-choices">Copy email choices link</Button>
        {link && <Input readOnly aria-label="Email choices link" className="mt-2" value={link} onFocus={e => e.target.select()} />}
      </>}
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
    ["Status", contact.status], ["Relationship", contact.lifecycleState && readableCode(contact.lifecycleState) !== contact.status ? readableCode(contact.lifecycleState) : null], ["Title", contact.title], ["Industry", contact.vertical && readableCode(contact.vertical)], ["Monthly volume", contact.monthlyVolume && volumeText(contact.monthlyVolume)],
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

type OpenDeal = Pick<Deal, "id" | "name" | "stage" | "totalVolume">;
export type OverviewTabProps = {
  followUps: FollowUp[] | undefined;
  openTasks: OpenTask[] | undefined;
  openDeals: OpenDeal[] | undefined;
  onboarding: number;
  /** What was said last, and the note box. */
  latest: ReactNode;
  /** Who they are. A phone keeps this under Details. */
  about?: ReactNode;
  /** A suggested action sits under the next steps. */
  children?: ReactNode;
  onFollowUp?: () => void;
  onDeals: () => void;
};

/** What to do, what was said, and who they are: three columns on a wide screen, in that order on a phone. */
export function OverviewTab({ followUps, openTasks, openDeals, onboarding, latest, about, children, onFollowUp, onDeals }: OverviewTabProps) {
  return (
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_340px]">
      <div className="min-w-0 space-y-4">
        <NextSteps followUps={followUps} tasks={openTasks} onFollowUp={onFollowUp} />
        {children}
        <div className="hidden md:block"><DealsCard deals={openDeals} onboarding={onboarding} onDeals={onDeals} /></div>
      </div>
      <div className="min-w-0 space-y-4">{latest}</div>
      <div className="md:hidden"><DealsCard deals={openDeals} onboarding={onboarding} onDeals={onDeals} /></div>
      {about && <aside className="min-w-0 space-y-4 md:col-span-2 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 xl:col-span-1 xl:block xl:space-y-4">{about}</aside>}
    </div>
  );
}

/** Contact details, their business, and whether we may reach out. */
export function AboutContact({ contact, ownerName, business, onEdit }: { contact: Contact; ownerName: string | null; business: ReactNode; onEdit: () => void }) {
  return <>
    <div className="space-y-4"><ContactDetails contact={contact} ownerName={ownerName} onEdit={onEdit} /><OutreachTotals contact={contact} /></div>
    <div className="space-y-4">{business}<SuppressionStatusCard contact={contact} /></div>
  </>;
}

function OutreachTotals({ contact }: { contact: Contact }) {
  const totals = contact as Contact & { totalCalls?: number | null; totalEmails?: number | null; totalSms?: number | null };
  const parts = [totals.totalCalls != null && plural(totals.totalCalls, "call"), totals.totalEmails != null && plural(totals.totalEmails, "email"), totals.totalSms != null && plural(totals.totalSms, "text")].filter(Boolean);
  return parts.length ? <p className="px-1 text-sm text-muted-foreground" data-testid="stat-outreach-summary">So far: {parts.join(", ")}</p> : null;
}
