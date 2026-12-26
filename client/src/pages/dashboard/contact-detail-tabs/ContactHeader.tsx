import type { ReactNode, RefObject } from "react";
import { Link } from "wouter";
import { ArrowLeft, Ban, Mail, MessageSquare, Phone, PhoneCall, StickyNote } from "lucide-react";
import type { ReachFacts } from "@shared/contact-reach";
import { contactReach } from "@shared/contact-reach";
import { formatPhone, plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { buildContactWorkspaceHref, type ContactSection } from "@/lib/crm-destination-state";
import { contactTabsFor, contactViewLabels, type ContactTab } from "@/lib/contact-tabs";
import { getCsrfToken } from "@/lib/queryClient";
import { recordedEmail } from "@/lib/record-text";
import { cn } from "@/lib/utils";

/** Back, the person's name and the menu share one row, so the page starts with who this is. */
export function ContactHeading({ label, onBack, title, children, menu }: { label: string; onBack: () => void; title: string; children?: ReactNode; menu?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-1 lg:flex-1">
      <Button variant="ghost" className="-ml-2 h-11 w-11 shrink-0 p-0" onClick={onBack} aria-label={label} title={label} data-testid="button-back"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Button>
      <div className="min-w-0 flex-1 pt-1.5"><CrmPageHeader title={title} titleTestId="text-contact-name" />{children}</div>
      {menu}
    </div>
  );
}

const dialled = (contactId: number) => {
  const token = getCsrfToken();
  fetch("/api/analytics/phone-call-click", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", ...(token ? { "X-CSRF-Token": token } : {}) }, body: JSON.stringify({ contactId, sourcePage: "contact_detail" }) }).catch(() => {});
};

type Reachable = ReachFacts & { id: number; phone?: string | null; email?: string | null };

/**
 * Call, Text, Email and Note (or Log call on a desk). A button that cannot be used says why instead of going quiet. Calling
 * goes through the person's own phone, so only the contact's own refusal stops it, never the sending pause.
 */
export function ContactActions({ contact, phone, textsPaused, onEmail, onNote, onLogCall, logCallRef, emailRef, menu }: {
  contact: Reachable; phone: boolean; textsPaused: string | null;
  onEmail: () => void; onNote: () => void; onLogCall: () => void;
  logCallRef: RefObject<HTMLButtonElement>; emailRef: RefObject<HTMLButtonElement>; menu?: ReactNode;
}) {
  const reach = contactReach(contact), email = recordedEmail(contact.email), digits = contact.phone?.replace(/[^+\d]/g, "");
  const callStop = !digits ? "No phone number" : reach.call?.reason, textStop = !digits ? "No phone number" : reach.text?.reason ?? textsPaused, emailStop = !email ? "No email address" : reach.email?.reason;
  const shape = cn("min-h-11 min-w-0 gap-2", phone ? "w-full gap-1.5 !px-1" : "px-4");
  return (
    <div className={phone ? "grid grid-cols-4 gap-2" : "flex w-full items-center gap-2 lg:w-auto lg:justify-end"} data-testid="contact-primary-actions">
      {callStop
        ? <Button className={cn(shape, reach.call && "border-destructive/40 disabled:opacity-100 text-destructive")} variant="outline" disabled title={callStop} data-outbound-blocked="true" data-testid="contact-action-call">
          {reach.call ? <Ban className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />}<span className={cn(phone && reach.call && "whitespace-normal text-left text-xs leading-tight")}>{reach.call ? "Do not call" : "Call"}</span><span className="sr-only">. {callStop}</span></Button>
        : <Button asChild className={shape} data-outbound-blocked="false"><a href={`tel:${digits}`} title={formatPhone(contact.phone)} onClick={() => dialled(contact.id)} data-testid="contact-action-call"><Phone className="h-4 w-4 shrink-0" aria-hidden="true" />Call</a></Button>}
      {textStop
        ? <Button className={shape} variant="outline" disabled title={textStop} data-testid="contact-action-text"><MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />Text<span className="sr-only">. {textStop}</span></Button>
        : <Button asChild className={shape} variant="outline"><a href={`sms:${digits}`} data-testid="contact-action-text"><MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />Text</a></Button>}
      <Button ref={emailRef} className={shape} variant="outline" disabled={!!emailStop} title={emailStop} onClick={onEmail} data-testid="contact-action-email"><Mail className="h-4 w-4 shrink-0" aria-hidden="true" />Email{emailStop && <span className="sr-only">. {emailStop}</span>}</Button>
      {phone
        ? <Button className={shape} variant="outline" onClick={onNote} data-testid="contact-action-note"><StickyNote className="h-4 w-4 shrink-0" aria-hidden="true" />Note</Button>
        : <Button ref={logCallRef} className={shape} variant="outline" onClick={onLogCall} data-testid="contact-primary-action"><PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />Log call</Button>}
      {menu}
    </div>
  );
}

/** "2 open deals", with onboarding named on its own because the Pipeline counts it on its own. */
export function openDealsText(sales: number | undefined, onboarding: number | undefined): string | null {
  if (sales === undefined) return null;
  const parts = [sales || !onboarding ? (sales ? plural(sales, "open deal") : "no open deals") : null, onboarding ? "in onboarding" : null].filter(Boolean);
  return parts.join(", ");
}

/** One row of tabs, then the views inside the open tab. A phone gets a list for a tab with many views. */
export function ContactTabBar({ view, permitted, phone, counts, onView }: {
  view: ContactSection; permitted: readonly ContactSection[]; phone: boolean; counts: Partial<Record<ContactTab, number>>; onView: (view: ContactSection) => void;
}) {
  const tabs = contactTabsFor(phone, permitted), open = tabs.find(tab => tab.views.includes(view)) ?? tabs[0];
  const label = (item: ContactSection) => contactViewLabels[item];
  return (
    <div className="space-y-3">
      <nav aria-label="Contact sections" className="border-b" data-testid="contact-tabs-list">
        <ul className="flex justify-between gap-x-1 sm:justify-start sm:gap-x-6">
          {tabs.map(tab => {
            const current = tab.key === open.key, count = counts[tab.key];
            return <li key={tab.key}><Link href={contactViewHref(tab.views[0])} aria-current={current ? "page" : undefined} data-testid={`contact-tab-${tab.key}`}
              className={cn("-mb-px inline-flex min-h-11 items-center gap-1 whitespace-nowrap border-b-[3px] px-0.5 text-sm font-medium sm:text-base", current ? "border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {tab.label}{count ? <span className="tabular-nums">{" "}{count}</span> : null}</Link></li>;
          })}
        </ul>
      </nav>
      {open.views.length > 1 && (phone && open.views.length > 3
        ? <label className="flex items-center gap-3 text-sm text-muted-foreground">Show
          <select className="h-11 min-w-0 flex-1 rounded-md border bg-card px-3 text-base font-medium text-foreground" value={view} onChange={event => onView(event.target.value as ContactSection)} data-testid="contact-section-picker">
            {open.views.map(item => <option key={item} value={item}>{label(item)}</option>)}
          </select></label>
        : <nav aria-label={`${open.label} views`} className="flex flex-wrap gap-x-1 gap-y-1">
          {open.views.map(item => <Link key={item} href={contactViewHref(item)} aria-current={item === view ? "page" : undefined} data-testid={`tab-${item}`}
            className={cn("inline-flex min-h-11 items-center rounded-md px-3 text-sm lg:min-h-9", item === view ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>{label(item)}</Link>)}
        </nav>)}
    </div>
  );
}

/** Activity and History keep the address they had as drawers, so links to them still work. */
export function contactViewHref(view: ContactSection): string {
  const here = window.location.href;
  return view === "activity" || view === "history" ? buildContactWorkspaceHref(here, { drawer: view }) : buildContactWorkspaceHref(here, { section: view, drawer: null });
}
