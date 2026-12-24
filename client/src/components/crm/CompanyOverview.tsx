import type { ReactNode } from "react";
import { Link } from "wouter";
import { AlertTriangle, Mail, Phone } from "lucide-react";
import { formatBusinessDateTime, formatPhone, plural } from "@shared/crm-format";
import { contactReach, reachReasons, type ReachFacts } from "@shared/contact-reach";
import { dealNextStep, dealVolume } from "@shared/deal-summary";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { plainLabel } from "@/lib/plain-label";
import { recordedEmail } from "@/lib/record-text";
import { Button } from "@/components/ui/button";
import { Chip, LoadProblem, Panel, sectionButton, SectionLoading, textLink } from "@/pages/dashboard/contact-detail-tabs/shared";
import { companyChangeLabel } from "@/lib/company-changes";

export type CompanyMainContact = ReachFacts & { id: number; name: string | null; phone: string | null; email: string | null; title?: string | null };
export type CompanyPerson = { id: number; firstName: string | null; lastName: string | null; email: string | null; emailStatus: string | null; isDecisionMaker: boolean | null; title: string | null };
type Deal = { id: number; stage: string | null; pipeline: string | null; name?: string | null; nextFollowUp?: string | null; totalVolume?: string | null };
type Related = { id: number; title: string | null; status: string | null; dueDate?: string | null };
type Conversation = { id: number; channel: string; direction: string; occurredAt: string; contactId: number | null; contactName: string | null };
export type CompanyWork = { opportunities: Deal[]; work: Related[]; service: Related[] | null; conversations?: Conversation[] };

const EMAIL_PROBLEM: Record<string, string> = { bounced: "Email bounced", invalid: "Email does not work", opted_out: "Unsubscribed", "opted-out": "Unsubscribed", unsubscribed: "Unsubscribed" };
const rowLink = "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 hover:underline underline-offset-4";
const personName = (person: CompanyPerson) => [person.firstName, person.lastName].filter(Boolean).join(" ") || recordedEmail(person.email) || "Name not recorded";

/** One person to reach first, with the buttons that are allowed, then everyone else at the company. */
export function WhoToContact({ companyId, main, people, loading, failed, onRetry }: { companyId: number; main: CompanyMainContact | null | undefined; people: CompanyPerson[] | undefined; loading: boolean; failed: boolean; onRetry: () => void }) {
  const others = (people ?? []).filter(person => person.id !== main?.id), self = people?.find(person => person.id === main?.id);
  const reach = contactReach(main ?? {}), reasons = main ? reachReasons(reach) : [], email = recordedEmail(main?.email);
  const role = [self?.title || main?.title, self?.isDecisionMaker && "Decision maker"].filter(Boolean).join(", ");
  return (
    <Panel title="Who to contact" testId="card-company-contacts" note={people && !failed && people.length > 0 && !people.some(person => person.isDecisionMaker) ? "No decision maker is marked yet." : undefined}>
      {main ? <div className="space-y-3 text-sm" data-testid={`company-main-contact-${main.id}`}>
        <div><Link href={`/dashboard/contacts/${main.id}`} className={`${textLink} inline-block break-words py-2.5 -my-2.5 text-base font-medium`} data-testid={`link-contact-${main.id}`}>{main.name ?? "Name not recorded"}</Link>
          <p className="text-muted-foreground">{["Main contact", role].filter(Boolean).join(", ")}</p></div>
        {reasons.length > 0 && <div className="flex items-start gap-2 rounded-md border border-destructive/40 p-3" data-testid="company-contact-stops">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>{reasons.map(reason => <p key={reason} className="font-medium">{reason}</p>)}{main.doNotContact && main.dncReason && <p className="text-muted-foreground">{main.dncReason}</p>}</div>
        </div>}
        <div className="flex flex-wrap gap-2">
          {!main.phone ? <p className="flex min-h-11 items-center pr-4 text-muted-foreground lg:min-h-9">No phone number recorded</p> : reach.call ? <p className="flex min-h-11 items-center pr-4 lg:min-h-9">{formatPhone(main.phone)}</p>
            : <Button asChild size="sm" className={sectionButton}><a href={`tel:${main.phone.replace(/[^+\d]/g, "")}`} data-testid="company-call"><Phone className="h-4 w-4" aria-hidden="true" />Call {formatPhone(main.phone)}</a></Button>}
          {!email ? <p className="flex min-h-11 items-center text-muted-foreground lg:min-h-9">No email address recorded</p> : reach.email ? <p className="flex min-h-11 min-w-0 items-center break-all lg:min-h-9">{email}</p>
            : <Button asChild size="sm" variant="outline" className={`${sectionButton} h-auto min-w-0 max-w-full whitespace-normal`}><a href={`mailto:${email}`} data-testid="company-email"><Mail className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-all">{email}</span></a></Button>}
        </div>
      </div> : !loading && !failed && <p className="text-sm text-muted-foreground">No contact you can open is linked to this company. Open a contact and link them to this company to see them here.</p>}
      {loading ? <p className="mt-3 text-sm text-muted-foreground" role="status">Loading the other contacts…</p>
        : failed ? <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"><p>The full list of contacts could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={onRetry}>Try again</Button></div>
        : others.length > 0 && <div className="mt-4 border-t pt-3 text-sm">
          <h4 className="font-medium">Also at this company</h4>
          <ul className="divide-y">{others.slice(0, 4).map(person => {
            const note = [person.title, person.isDecisionMaker && "Decision maker"].filter(Boolean).join(", "), problem = EMAIL_PROBLEM[person.emailStatus ?? ""];
            return <li key={person.id}><Link href={`/dashboard/contacts/${person.id}`} className={rowLink} data-testid={`link-contact-${person.id}`}>
              <span className="min-w-0 break-words"><span className="font-medium">{personName(person)}</span>{note && <span className="text-muted-foreground">, {note}</span>}</span>
              {problem && <span data-testid={`badge-email-status-${person.id}`}><Chip tone="warn">{problem}</Chip></span>}
            </Link></li>;
          })}</ul>
          {others.length > 4 && <Link href={`/dashboard/companies/${companyId}?facet=contacts`} className={`${textLink} flex min-h-11 items-center`}>See all {plural(others.length + (main ? 1 : 0), "contact")}</Link>}
        </div>}
    </Panel>
  );
}

const time = (value: string | null | undefined) => { const at = value ? new Date(value).getTime() : NaN; return Number.isNaN(at) ? null : at; };
function Due({ at }: { at: number | null }) {
  if (at === null) return <span className="text-muted-foreground">No due date</span>;
  const late = at < Date.now();
  return <span className={late ? "font-medium text-destructive" : "text-muted-foreground"}>{late ? "Overdue since" : "Due"} {formatBusinessDateTime(new Date(at))}</span>;
}

/** Open tasks and the follow-ups set on open deals, soonest first. */
function NextSteps({ work, main }: { work: CompanyWork; main: CompanyMainContact | null | undefined }) {
  const steps = [
    ...work.work.map(task => ({ key: `task-${task.id}`, href: taskSelectionHref(task.id), title: task.title || "Untitled task", at: time(task.dueDate) })),
    ...work.opportunities.filter(deal => !["closed", "none"].includes(dealNextStep({ stage: deal.stage, nextFollowUp: deal.nextFollowUp }).state))
      .map(deal => ({ key: `deal-${deal.id}`, href: `/dashboard/pipeline?id=${deal.id}`, title: `Follow up on ${deal.name || "their deal"}`, at: time(deal.nextFollowUp) })),
  ].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const row = (step: typeof steps[number]) => <li key={step.key}><Link href={step.href} className={rowLink} data-testid={`company-next-${step.key}`}><span className="min-w-0 break-words font-medium">{step.title}</span><Due at={step.at} /></Link></li>;
  return (
    <section className="rounded-lg border border-l-4 border-l-primary bg-card p-4" aria-label="Next steps" data-testid="company-next-steps">
      <h3 className="text-base font-semibold">Next steps</h3>
      {!steps.length ? <p className="mt-1 text-sm text-muted-foreground">Nothing is planned for this company. {main ? <><Link href={`/dashboard/contacts/${main.id}`} className={textLink}>Open {main.name ?? "the main contact"}</Link> to schedule a follow-up.</> : "Link a contact first, then schedule a follow-up with them."}</p>
        : <><ul className="divide-y text-sm">{steps.slice(0, 5).map(row)}</ul>
          {steps.length > 5 && <details className="border-t text-sm"><summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground lg:min-h-9">{steps.length - 5} more</summary><ul className="divide-y">{steps.slice(5).map(row)}</ul></details>}</>}
    </section>
  );
}

function DealsPanel({ companyId, deals }: { companyId: number; deals: Deal[] }) {
  return (
    <Panel title="Deals" testId="company-deals" action={deals.length > 4 && <Link href={`/dashboard/companies/${companyId}?facet=opportunities`} className={`${textLink} inline-flex min-h-11 items-center text-sm lg:min-h-9`}>All deals</Link>}>
      {!deals.length ? <p className="text-sm text-muted-foreground">No deals yet.</p>
        : <ul className="divide-y text-sm">{deals.map(deal => {
          const volume = dealVolume({ totalVolume: deal.totalVolume }), kind = deal.pipeline && deal.pipeline !== "sales" ? plainLabel(deal.pipeline) : null;
          return <li key={deal.id}><Link href={`/dashboard/pipeline?id=${deal.id}`} className={rowLink} data-testid={`company-deal-${deal.id}`}>
            <span className="min-w-0"><span className="block break-words font-medium">{deal.name || "Unnamed deal"}</span><span className="text-muted-foreground">{[kind, volume.kind === "monthly" ? `${volume.text} a month` : null].filter(Boolean).join(", ")}</span></span>
            <Chip tone={deal.stage === "Closed Won" ? "good" : "plain"}>{deal.stage || "No stage"}</Chip>
          </Link></li>;
        })}</ul>}
    </Panel>
  );
}

function TicketsPanel({ tickets }: { tickets: Related[] | null }) {
  // null means this account cannot open tickets; an empty list is not worth a card. The Tickets tab says both in words.
  if (!tickets?.length) return null;
  return (
    <Panel title="Support tickets" testId="company-tickets">
      <ul className="divide-y text-sm">{tickets.map(ticket => <li key={ticket.id}><Link href={`/dashboard/support-hub?tab=tickets&id=${ticket.id}`} className={rowLink}><span className="min-w-0 break-words font-medium">{ticket.title || "Untitled ticket"}</span><Chip>{plainLabel(ticket.status, "No status")}</Chip></Link></li>)}</ul>
    </Panel>
  );
}

function conversationText(event: Conversation): string {
  const who = event.contactName ?? "a contact", start = event.contactName ?? "A contact", inbound = event.direction === "inbound";
  switch (event.channel) {
    case "call": return inbound ? `${start} called` : `Called ${who}`;
    case "voicemail": case "rvm": return inbound ? `${start} left a voicemail` : `Left ${who} a voicemail`;
    case "email": return inbound ? `${start} sent an email` : `Emailed ${who}`;
    case "sms": return inbound ? `${start} sent a text` : `Texted ${who}`;
    case "form": return `${start} sent a form`;
    default: return inbound ? `Message from ${who}` : `Message to ${who}`;
  }
}
type Change = { id: number; title: string; occurredAt?: string | null };

function RecentActivity({ companyId, conversations }: { companyId: number; conversations: Conversation[] }) {
  // The tabs above already read this; the same key shares one request.
  const read = useQuery<{ facets: { activity?: { items: Change[] } } }>({ queryKey: [`/api/records/companies/${companyId}/facets`], staleTime: 0, retry: false });
  const changes = read.data?.facets.activity?.items ?? [];
  const rows: Array<{ key: string; text: ReactNode; at: number | null }> = [
    ...conversations.map(event => ({ key: `talk-${event.id}`, at: time(event.occurredAt), text: event.contactId ? <Link href={`/dashboard/contacts/${event.contactId}?section=comm-timeline`} className="inline-block py-3 -my-3 underline-offset-4 hover:underline">{conversationText(event)}</Link> : conversationText(event) })),
    ...changes.slice(0, 5).map(change => ({ key: `change-${change.id}`, at: time(change.occurredAt), text: companyChangeLabel(change.title) })),
  ].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 6);
  return (
    <Panel title="Recent activity" testId="company-recent-activity">
      {read.isError && <div role="alert" className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm"><p>Changes to this company could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void read.refetch()}>Try again</Button></div>}
      {rows.length ? <ul className="divide-y text-sm">{rows.map(row => <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"><span className="min-w-0 break-words font-medium">{row.text}</span><span className="text-muted-foreground">{row.at === null ? "Date not recorded" : formatBusinessDateTime(new Date(row.at))}</span></li>)}</ul>
        : read.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>
        : !read.isError && <p className="text-sm text-muted-foreground">No calls, messages or changes are recorded yet.</p>}
    </Panel>
  );
}

export function CompanyWorkPanels({ companyId, main, read, children }: { companyId: number; main: CompanyMainContact | null | undefined; read: { data?: CompanyWork; isLoading: boolean; isError: boolean; refetch: () => unknown }; children?: ReactNode }) {
  if (read.isError) return <><LoadProblem what="Next steps, deals and activity" onRetry={() => void read.refetch()} testId="company-work-error" />{children}</>;
  if (read.isLoading || !read.data) return <><SectionLoading label="Loading next steps and deals" />{children}</>;
  return <>
    <NextSteps work={read.data} main={main} />
    <DealsPanel companyId={companyId} deals={read.data.opportunities} />
    {children}
    <RecentActivity companyId={companyId} conversations={read.data.conversations ?? []} />
    <TicketsPanel tickets={read.data.service} />
  </>;
}
