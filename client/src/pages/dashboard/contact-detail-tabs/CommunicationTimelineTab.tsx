import { SCOTT_GMAIL_URL, GMAIL_MESSAGE_ID } from "@shared/scott-gmail";
/** Everything said with one contact, or with everyone at one company: messages, calls and appointments. */
import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Globe, Mail, MessageCircle, MessageSquare, Phone, Radio, Voicemail, type LucideIcon } from "lucide-react";
import { TIMELINE_KINDS, TIMELINE_LIMIT, type TimelineFilter, type TimelineItem } from "@shared/communication-timeline";
import { formatBusinessDateTime } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { Chip, durationText, EmptyPanel, intentLabel, LoadProblem, Panel, SectionLoading, sectionButton, textLink, words, type Tone } from "./shared";

interface TimelineResponse { events: TimelineItem[]; total: number }

const CHANNEL: Record<string, { icon: LucideIcon; sent: string; received: string }> = {
  email: { icon: Mail, sent: "Email sent", received: "Email received" },
  sms: { icon: MessageSquare, sent: "Text sent", received: "Text received" },
  call: { icon: Phone, sent: "Call made", received: "Call received" },
  voicemail: { icon: Voicemail, sent: "Voicemail left", received: "Voicemail received" },
  rvm: { icon: Voicemail, sent: "Voicemail left", received: "Voicemail received" },
  chat: { icon: MessageCircle, sent: "Chat message sent", received: "Chat message received" },
  form: { icon: Globe, sent: "Form sent", received: "Website form received" },
  portal: { icon: Globe, sent: "Merchant portal message sent", received: "Merchant portal message received" },
};
const APPOINTMENT: Record<string, string> = { booked: "Appointment booked", rescheduled: "Appointment moved", updated: "Appointment updated", showed: "They came to the appointment", no_show: "They missed the appointment", canceled: "Appointment canceled" };
/** Only a result the title does not already say. "Sent" on a sent email is not news; "Bounced" is. */
function result(event: TimelineItem): [string, Tone] | null {
  if (event.source !== "message") return null;
  if (event.metadata?.deliveryResult === "complained") return ["Marked as spam", "bad"];
  switch (event.status) {
    case "sent": case "received": return null;
    case "delivered": return ["Delivered", "good"];
    case "opened": case "read": return ["Opened", "good"];
    case "clicked": return ["Link opened", "good"];
    case "replied": return ["They replied", "good"];
    case "failed": return ["Not delivered", "bad"];
    case "bounced": return ["Bounced", "bad"];
    case "complained": return ["Marked as spam", "bad"];
    case "skipped": return ["Not sent", "warn"];
    default: return [words(event.status) ?? "Result not recorded", "plain"];
  }
}
function title(event: TimelineItem): string {
  if (event.source === "appointment") return APPOINTMENT[event.status] ?? "Appointment";
  const outbound = event.direction === "outbound", kind = CHANNEL[event.channel];
  if (outbound && (event.metadata?.history === true && !["sent", "delivered", "read", "opened", "clicked"].includes(event.status) || ["failed", "skipped", "bounced"].includes(event.status))) return event.channel === "sms" ? "Text" : event.channel === "email" ? "Email" : words(event.channel) ?? "Message";
  return kind ? (outbound ? kind.sent : kind.received) : `${words(event.channel) ?? "Message"} ${outbound ? "sent" : "received"}`;
}

function TimelineReview({event}:{event:TimelineItem}) {
  const {user}=useAuth();
  const client=useQueryClient();
  const [commandId]=useState(()=>crypto.randomUUID());
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  if(!event.review || !user || !["admin","manager"].includes(user.role??"")) return null;
  async function prepare(){
    if(!user || busy)return;
    setBusy(true);
    setError(false);
    try {
      await apiRequest("POST",`/api/inbox/timeline/${event.contactId}/${event.id}/review`,{
        commandId,expectedActorId:user.id,expectedAccountVersion:user.accountVersion
      });
    } catch {setError(true)}
    finally {
      await client.invalidateQueries({queryKey:["/api/contacts",event.contactId,"communication-timeline"]});
      setBusy(false);
    }
  }
  return <div className="mt-2 space-y-2 text-sm">
    <details><summary className="flex min-h-11 cursor-pointer items-center lg:min-h-9">Where this message came from</summary>
      <ul className="list-disc pl-5">{event.review.references.map(ref=><li key={ref} className="break-all">{ref}</li>)}</ul>
    </details>
    {event.review.taskId ? <Link className={`inline-flex min-h-11 items-center lg:min-h-9 ${textLink}`} href={`/dashboard/tasks-appointments?tab=tasks&taskId=${event.review.taskId}`}>Open the review task</Link> :
      <><Button size="sm" variant="outline" className={sectionButton} disabled={busy} onClick={prepare}>{busy?"Creating…":"Create a review task"}</Button>
      {error && <p role="alert" className="text-destructive">We could not confirm the task. Try again. It will not be created twice.</p>}</>}
  </div>;
}

/** Who sent it, in the words the record supports. Nothing is said when the record does not name anyone. */
function sender(event: TimelineItem): string | null {
  if (event.source === "appointment" || event.metadata?.history === true) return null;
  if (event.senderName) return event.direction === "outbound" ? `by ${event.senderName}` : `added by ${event.senderName}`;
  return event.direction === "outbound" && event.sentBy === "automation" ? "sent automatically" : null;
}
const LONG_TEXT = 240;

function EventRow({ event, named }: { event: TimelineItem; named: boolean }) {
  const [whole, setWhole] = useState(false), by = sender(event), long = (event.body?.length ?? 0) > LONG_TEXT || (event.body?.split("\n").length ?? 0) > 3;
  const startTime = event.source === "appointment" && typeof event.metadata?.startTime === "string" ? event.metadata.startTime : null;
  const Icon = event.source === "appointment" ? CalendarClock : CHANNEL[event.channel]?.icon ?? Radio, outcome = result(event);
  const callStatus = event.channel === "call" ? event.metadata?.callStatus : undefined;
  const callDuration = event.channel === "call" ? event.metadata?.durationSeconds : undefined;
  return (
    <li className="flex gap-3 py-4 text-sm first:pt-0 last:pb-0" data-testid={`comm-event-row-${event.id}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium" data-testid={`comm-event-direction-${event.id}`}>{title(event)}</p>
          {outcome && <Chip tone={outcome[1]} testId={`comm-event-status-${event.id}`}>{outcome[0]}</Chip>}
          {event.intentClassification && <Chip testId={`comm-event-intent-${event.id}`}>{intentLabel(event.intentClassification)}</Chip>}
          {event.visibility === "Restricted" && <Chip testId={`comm-event-channel-${event.id}`}>{event.channel === "email" ? "Private email" : "Private activity"}</Chip>}
        </div>
        {named && event.contactId && <Link href={`/dashboard/contacts/${event.contactId}?section=comm-timeline`} className={`inline-block py-3 -my-3 !px-0 ${textLink}`}>{event.contactName ?? "Contact without a name"}</Link>}
        {startTime && <p>For {formatBusinessDateTime(startTime)}</p>}
        {event.subject && <p className="break-words" data-testid={`comm-event-subject-${event.id}`}>{event.subject}</p>}
        {event.metadata?.history === true && (
          <div className="text-xs text-muted-foreground">
            {event.provider === "gmail" && typeof event.metadata.threadId === "string" && GMAIL_MESSAGE_ID.test(event.metadata.threadId)
              ? <a className="font-medium underline underline-offset-2" target="_blank" rel="noopener noreferrer" href={SCOTT_GMAIL_URL + "#all/" + event.metadata.threadId}>Open in Gmail</a>
              : event.provider === "gmail" ? "Gmail" : "HighLevel"}
          </div>
        )}
        {event.body && <p className={cn("max-w-[75ch] whitespace-pre-line break-words", !whole && "line-clamp-3")} data-testid={`comm-event-body-${event.id}`}>{event.body}</p>}
        {long && <button type="button" className={`min-h-11 lg:min-h-9 ${textLink}`} aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</button>}
        {(typeof callStatus === "string" || (typeof callDuration === "number" && Number.isFinite(callDuration))) && <p>{[typeof callStatus === "string" ? words(callStatus) : null, typeof callDuration === "number" && Number.isFinite(callDuration) ? durationText(callDuration) : null].filter(Boolean).join(", ")}</p>}
        <p className="text-muted-foreground">
          <span data-testid={`comm-event-ts-${event.id}`}>{startTime ? "Recorded " : ""}{formatBusinessDateTime(event.createdAt)}</span>
          {by && <span data-testid={`comm-event-sent-by-${event.id}`}>, {by}</span>}
        </p>
        {event.automationStopped && <p className="font-medium text-amber-800 dark:text-amber-300" data-testid={`comm-event-auto-stopped-${event.id}`}>Automatic messages stopped{event.automationStopReason ? `: ${stopReason(event.automationStopReason)}` : ""}</p>}
        {event.review && <TimelineReview event={event} />}
      </div>
    </li>
  );
}
const stopReason = (reason: string) => /reply/i.test(reason) ? "they replied" : (words(reason) ?? reason).toLowerCase();

/** #538 — Log inbound SMS received from contact. It records what came in; it never sends anything. */
function LogTextDialog({ contactId }: { contactId: number }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false), [body, setBody] = useState("");
  const save = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/contacts/${contactId}/communication-events`, { direction: "inbound", channel: "sms", provider: "manual", body: body.trim(), status: "received", sentBy: "human" }); },
    onSuccess: () => {
      toast({ title: "Text saved" });
      void queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "communication-timeline"] });
      setOpen(false); setBody("");
    },
  });
  return (
    <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) save.reset(); }}>
      <DialogTrigger asChild><Button variant="outline" size="sm" className={sectionButton} data-testid="btn-log-inbound-sms"><MessageSquare className="h-4 w-4" aria-hidden="true" />Add a text you received</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a text you received</DialogTitle><DialogDescription>For a text this contact sent to your own phone. Nothing is sent to them.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (body.trim() && !save.isPending) save.mutate(); }}>
          <div className="space-y-2"><Label htmlFor="received-text">What did they say?</Label>
            <Textarea id="received-text" rows={4} className="text-base lg:text-sm" value={body} onChange={event => setBody(event.target.value)} data-testid="textarea-inbound-sms" /></div>
          {save.isError && <p role="alert" className="text-sm text-destructive">The text was not saved. {humanErrorMessage(save.error)}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11 lg:min-h-9" disabled={!body.trim() || save.isPending} data-testid="button-save-inbound-sms">{save.isPending ? "Saving…" : "Save text"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const KINDS = { all: "Everything", ...Object.fromEntries(Object.entries(TIMELINE_KINDS).map(([key, kind]) => [key, kind.label])) } as Record<TimelineFilter["kind"], string>;
const FROM: Record<TimelineFilter["from"], string> = { all: "Both ways", them: "From them", us: "From us" };
const PAGE = 50;
const selectShape = "h-11 min-w-0 flex-1 rounded-md border bg-card px-3 text-base text-foreground sm:flex-none lg:h-9 lg:text-sm";

/** One list for a contact or a company. The filters are applied by the server, so they reach past the newest page. */
export function CommunicationTimeline({ of, id }: { of: "contacts" | "companies"; id: number }) {
  const [filter, setFilter] = useState<TimelineFilter>({ kind: "all", from: "all" }), [limit, setLimit] = useState(PAGE);
  const { data, isLoading, isError, isFetching, refetch } = useQuery<TimelineResponse>({
    queryKey: [`/api/${of}`, id, "communication-timeline", filter.kind, filter.from, limit],
    placeholderData: previous => previous,
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/${of}/${id}/communication-timeline?${new URLSearchParams({ kind: filter.kind, from: filter.from, limit: String(limit) })}`, undefined, undefined, signal)).json(),
  });
  const who = of === "companies" ? "this company" : "this contact";
  if (isLoading) return <SectionLoading label="Loading communications" testId="comm-timeline-loading" />;
  if (isError) return <LoadProblem what={`Communications with ${who}`} onRetry={() => void refetch()} testId="comm-timeline-error" retryTestId="btn-retry-comm-timeline" />;

  const events = data?.events ?? [], filtered = filter.kind !== "all" || filter.from !== "all", log = of === "contacts" ? <LogTextDialog contactId={id} /> : undefined;
  if (!events.length && !filtered) return <EmptyPanel title="Nothing here yet" testId="comm-timeline-empty" action={log}>Emails, texts, calls, appointments and website forms appear here as they happen.</EmptyPanel>;
  const choose = (next: Partial<TimelineFilter>) => { setFilter({ ...filter, ...next }); setLimit(PAGE); };
  return (
    <Panel title="Communications" testId="comm-timeline-panel" action={log} note="Newest first">
      <div className="mb-3 flex flex-wrap gap-2">
        <select aria-label="Show" className={selectShape} value={filter.kind} data-testid="comm-filter-kind"
          onChange={event => choose({ kind: event.target.value as TimelineFilter["kind"], ...(event.target.value === "appointment" ? { from: "all" as const } : {}) })}>
          {Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        {filter.kind !== "appointment" && <select aria-label="Direction" className={selectShape} value={filter.from} data-testid="comm-filter-from" onChange={event => choose({ from: event.target.value as TimelineFilter["from"] })}>
          {Object.entries(FROM).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}
      </div>
      {events.length ? <ul className="divide-y" data-testid="comm-timeline-list">{events.map(event => <EventRow key={event.id} event={event} named={of === "companies"} />)}</ul>
        : <p role="status" className="py-3 text-sm text-muted-foreground" data-testid="comm-timeline-no-match">Nothing matches these filters.</p>}
      {events.length >= limit && (limit < TIMELINE_LIMIT
        ? <Button variant="outline" className={`mt-3 ${sectionButton}`} disabled={isFetching} onClick={() => setLimit(Math.min(TIMELINE_LIMIT, limit * 2))} data-testid="comm-show-older">{isFetching ? "Loading…" : "Show older"}</Button>
        : <p className="mt-3 text-sm text-muted-foreground">These are the latest {TIMELINE_LIMIT}. Use the filters to look further back.</p>)}
    </Panel>
  );
}

export function CommunicationTimelineTab({ contactId }: { contactId: number }) {
  return <CommunicationTimeline of="contacts" id={contactId} />;
}
