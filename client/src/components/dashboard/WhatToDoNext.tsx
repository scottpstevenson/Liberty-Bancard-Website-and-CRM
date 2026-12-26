import { useState } from "react";
import { Link } from "wouter";
import { Ban, Check, Clock, Mail, Phone, StickyNote } from "lucide-react";
import type { HomeQueue, HomeQueueItem } from "@shared/home-queue";
import { contactReach } from "@shared/contact-reach";
import { formatPhone, plural } from "@shared/crm-format";
import { moveLaterLabel } from "@shared/follow-up-at";
import { Button } from "@/components/ui/button";
import { DueText } from "@/components/crm/DueText";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useNextSteps } from "@/hooks/use-next-steps";
import { recordedEmail } from "@/lib/record-text";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { LogCallSheet } from "@/pages/dashboard/contact-detail-tabs/LogCallSheet";

const PAGE = 25;
const badge = { overdue: ["Overdue", "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"], today: ["Today", "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"], tomorrow: ["Tomorrow", "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200"] } as const;

const openHref = (item: HomeQueueItem) => item.contact ? `/dashboard/contacts/${item.contact.id}` : item.step.kind === "task" ? taskSelectionHref(item.step.id) : item.deal ? `/dashboard/pipeline?id=${item.deal.id}` : "/dashboard/tasks-appointments";
/** Nobody to call or write to: the button opens the work itself. */
const workHref = (item: HomeQueueItem) => item.step.kind === "task" ? taskSelectionHref(item.step.id) : openHref(item);
/** What the main button can really do, so the heading never tells anyone to call or write to a person the button will not reach. */
const mainAction = ({ action, contact }: HomeQueueItem): "call" | "refused" | "email" | "open" => {
  if (!contact) return "open";
  const reach = contactReach(contact);
  if (action === "call" && contact.phone) return reach.call ? "refused" : "call";
  return action === "email" && recordedEmail(contact.email) && !reach.email ? "email" : "open";
};
const verbs = { call: "Call ", refused: "", email: "Email ", open: "" };

/** The one main button of a line. A refusal replaces it with the reason; a paused CRM never stops a phone call. */
function MainButton({ item, first, onCalled }: { item: HomeQueueItem; first: boolean; onCalled: (item: HomeQueueItem) => void }) {
  const { contact } = item, main = mainAction(item), name = contact?.name ?? item.title;
  const shape = cn("gap-2", first ? "h-12 w-full text-base sm:w-auto md:px-6 lg:h-11 lg:text-sm" : "h-11 w-11 shrink-0 p-0 md:w-auto md:min-w-24 md:px-4 lg:h-9");
  const label = (text: string) => <span className={first ? "" : "sr-only md:not-sr-only"}>{text}</span>;
  const variant = first ? "default" : "outline";
  if (main === "refused" && contact) {
    const reason = contactReach(contact).call?.reason;
    return <Button variant="outline" disabled className={cn(shape, "border-destructive/40 text-destructive disabled:opacity-100")} title={reason} data-testid={`queue-call-${item.key}`}><Ban className="h-4 w-4 shrink-0" aria-hidden="true" />{label("Do not call")}<span className="sr-only">. {name}. {reason}</span></Button>;
  }
  if (main === "call" && contact?.phone)
    return <Button asChild variant={variant} className={shape}><a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${name}, ${formatPhone(contact.phone)}`} onClick={() => onCalled(item)} data-testid={`queue-call-${item.key}`}><Phone className="h-4 w-4 shrink-0" aria-hidden="true" />{label(first ? `Call ${formatPhone(contact.phone)}` : "Call")}</a></Button>;
  if (main === "email" && contact)
    return <Button asChild variant={variant} className={shape}><Link href={`/dashboard/contacts/${contact.id}?compose=email`} aria-label={`Email ${name}`} data-testid={`queue-email-${item.key}`}><Mail className="h-4 w-4 shrink-0" aria-hidden="true" />{label("Email")}</Link></Button>;
  return <Button asChild variant={variant} className={cn(shape, !first && "w-auto px-3")}><Link href={workHref(item)} aria-label={`Open ${name}`} data-testid={`queue-open-${item.key}`}>Open</Link></Button>;
}

/**
 * The first screen of the day: the next person, then everyone after them. Each line has one main button, and Done and
 * Later work the same for a task, a deal follow-up and a suggested action.
 */
export function WhatToDoNext({ manager = false }: { manager?: boolean }) {
  const [limit, setLimit] = useState(PAGE), [team, setTeam] = useState(false), [called, setCalled] = useState<HomeQueueItem | null>(null);
  const change = useNextSteps(), path = `/api/home/queue?limit=${limit}${team ? "&scope=team" : ""}`;
  const queue = useCrmQuery<HomeQueue>({
    queryKey: ["/api/home/queue", { limit, team }],
    queryFn: async ({ signal }) => (await apiRequest("GET", path, undefined, undefined, signal)).json(),
    refetchInterval: 60_000,
    placeholderData: (previous: HomeQueue | undefined) => previous?.scope === (team ? "team" : "mine") ? previous : undefined,
  });
  const data = queue.data, [next, ...rest] = data?.items ?? [];

  const later = moveLaterLabel(), busy = change.isPending;
  const act = (item: HomeQueueItem, kind: "done" | "tomorrow") => change.mutate({ step: item.step, change: kind });
  const who = (item: HomeQueueItem) => item.contact?.name ?? item.title;
  const place = (item: HomeQueueItem) => [item.contact && item.contact.company !== item.contact.name ? item.contact.company : null, item.deal?.stage, item.owner].filter(Boolean).join(", ");
  const doneButton = (item: HomeQueueItem) => <Button variant="outline" className="h-11 w-11 shrink-0 gap-2 p-0 md:w-auto md:px-3 lg:h-9" disabled={busy} onClick={() => act(item, "done")} aria-label={`Done: ${item.title}, ${who(item)}`} title="Done" data-testid={`queue-done-${item.key}`}><Check className="h-4 w-4" aria-hidden="true" /><span className="hidden md:inline">Done</span></Button>;
  const laterButton = (item: HomeQueueItem) => <Button variant="ghost" className="h-11 w-11 shrink-0 gap-2 p-0 text-muted-foreground md:w-auto md:px-3 lg:h-9" disabled={busy} onClick={() => act(item, "tomorrow")} aria-label={`${later}: ${item.title}, ${who(item)}`} title={later} data-testid={`queue-later-${item.key}`}><Clock className="h-4 w-4" aria-hidden="true" /><span className="hidden md:inline">Later</span></Button>;
  const reason = (item: HomeQueueItem) => <>{item.contact ? <span className="break-words">{item.title.replace(/\.$/, "")}</span> : null}{item.more > 0 && <span className="text-muted-foreground">{item.contact ? ", " : ""}{plural(item.more, "more step")}</span>}</>;

  return (
    <section aria-label="What to do next" className="space-y-4" data-testid="what-to-do-next">
      {manager && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Whose work to show">
        {([[false, "My work"], [true, "Whole team"]] as const).map(([value, label]) => <Button key={label} size="sm" variant={team === value ? "default" : "outline"} className="min-h-11 lg:min-h-9" aria-pressed={team === value} onClick={() => { setTeam(value); setLimit(PAGE); }} data-testid={value ? "queue-scope-team" : "queue-scope-mine"}>{label}</Button>)}
      </div>}
      {!data ? queue.isError
        ? <div role="alert" className="rounded-lg border bg-card p-4 text-sm" data-testid="queue-problem"><p className="mb-3">Your list could not be loaded. This does not mean you have nothing to do.</p><Button variant="outline" className="min-h-11 lg:min-h-9" onClick={() => void queue.refetch()}>Try again</Button></div>
        : <div role="status" aria-label="Loading your list" className="space-y-3"><div className="h-44 animate-pulse rounded-lg bg-muted" /><div className="h-64 animate-pulse rounded-lg bg-muted" /></div>
      : !next ? <div className="rounded-lg border bg-card p-6" data-testid="queue-empty"><h2 className="text-base font-semibold">You are all caught up</h2><p className="mt-1 text-sm text-muted-foreground">Nothing is due today or tomorrow{team ? " for the team" : ""}.</p>
          <div className="mt-3 flex flex-wrap gap-2"><Button asChild variant="outline" className="min-h-11 lg:min-h-9"><Link href="/dashboard/contacts">Open Contacts</Link></Button><Button asChild variant="outline" className="min-h-11 lg:min-h-9"><Link href="/dashboard/pipeline">Open Pipeline</Link></Button></div></div>
      : <>
        <article className="rounded-lg border border-l-4 border-l-primary bg-card p-4" aria-label="Next" data-testid="queue-next">
          <p className="text-sm font-medium text-muted-foreground">Next</p>
          <h2 className="mt-1 text-xl font-semibold"><Link href={openHref(next)} className="break-words underline-offset-4 hover:underline">{next.contact ? `${verbs[mainAction(next)]}${next.contact.name}` : next.title}</Link></h2>
          {place(next) && <p className="text-sm text-muted-foreground">{place(next)}</p>}
          <p className="mt-2 text-sm">{reason(next)}</p>
          {next.dueAt && <p className="text-sm"><DueText at={next.dueAt} /></p>}
          <div className="mt-4 flex flex-wrap items-center gap-2"><MainButton item={next} first onCalled={setCalled} />
            <Button variant="outline" className="h-12 flex-1 gap-2 px-4 sm:flex-none lg:h-11" disabled={busy} onClick={() => act(next, "done")} data-testid={`queue-done-${next.key}`}><Check className="h-4 w-4" aria-hidden="true" />Done</Button>
            <Button variant="outline" className="h-12 flex-1 gap-2 px-4 sm:flex-none lg:h-11" disabled={busy} onClick={() => act(next, "tomorrow")} title={later} aria-label={later} data-testid={`queue-later-${next.key}`}><Clock className="h-4 w-4" aria-hidden="true" />Later</Button>
          </div>
        </article>
        {rest.length > 0 && <section className="rounded-lg border bg-card" aria-labelledby="queue-after">
          <div className="flex items-center justify-between gap-2 px-4 pt-3"><h2 id="queue-after" className="text-base font-semibold">After that</h2><Button asChild variant="ghost" size="sm" className="min-h-11 px-2 text-blue-700 dark:text-blue-400 lg:min-h-9"><Link href="/dashboard/tasks-appointments" data-testid="link-all-tasks">All tasks</Link></Button></div>
          <ul className="divide-y px-4">{rest.map(item => <li key={item.key} className="flex items-center gap-2 py-3" data-testid={`queue-row-${item.key}`}>
            <div className="min-w-0 flex-1 text-sm">
              <div className="flex flex-wrap items-center gap-x-2"><Link href={openHref(item)} className="break-words text-base font-medium underline-offset-4 hover:underline lg:text-sm">{who(item)}</Link>
                {item.urgency && <span className={cn("rounded px-2 py-0.5 text-xs font-medium", badge[item.urgency][1])} data-testid={`queue-urgency-${item.key}`}>{badge[item.urgency][0]}</span>}</div>
              {place(item) && <p className="truncate text-muted-foreground">{place(item)}</p>}
              <p className="line-clamp-2">{reason(item)}</p>
              {item.dueAt && item.urgency !== "tomorrow" && <p className="hidden md:block"><DueText at={item.dueAt} /></p>}
            </div>
            {laterButton(item)}{doneButton(item)}<MainButton item={item} first={false} onCalled={setCalled} />
          </li>)}</ul>
          {data.total > data.items.length && <div className="border-t p-2"><Button variant="ghost" className="min-h-11 w-full" disabled={queue.isFetching} onClick={() => setLimit(Math.min(200, limit + PAGE))} data-testid="queue-more">Show more, {data.total - data.items.length}{data.capped ? " or more" : ""} left</Button></div>}
        </section>}
      </>}
      {!!data?.colleagues.total && <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground" data-testid="queue-colleagues"><StickyNote className="h-4 w-4 shrink-0" aria-hidden="true" />{plural(data.colleagues.total, "more task")} on your contacts {data.colleagues.total === 1 ? "belongs" : "belong"} to {data.colleagues.names.join(" and ")}.
        <Link href="/dashboard/tasks-appointments?taskState=open&due=all" className="inline-flex min-h-11 items-center font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-400 lg:min-h-8">Show</Link></p>}
      {called?.contact && <LogCallSheet open onClose={() => setCalled(null)} contactId={called.contact.id} contactName={called.contact.name} detail={place(called)} dealId={called.deal?.id ?? null} canAddTask />}
    </section>
  );
}

/** The day at a glance above the list. Each number is counted by the page it opens. */
export function DayCounts({ unread, eventsToday }: { unread: { count: number; href: string } | undefined; eventsToday: number | null }) {
  const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-medium hover:bg-muted lg:min-h-9";
  return <nav aria-label="Today" className="flex flex-wrap gap-2">
    <Link href={unread?.href ?? "/dashboard/comms-hub"} className={chip} data-testid="chip-unread">Unread messages <span className="tabular-nums">{unread ? unread.count : "–"}</span></Link>
    <Link href="/dashboard/tasks-appointments?tab=calendar" className={chip} data-testid="chip-events">Today’s events {eventsToday === null ? null : <span className="tabular-nums">{eventsToday}</span>}</Link>
  </nav>;
}
