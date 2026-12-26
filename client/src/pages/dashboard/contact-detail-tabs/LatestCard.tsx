import { useState } from "react";
import { FileText, Mail, MessageCircle, MessageSquare, Phone, Users } from "lucide-react";
import type { LatestEvent } from "@shared/latest-event";
import { callOutcomeLabel } from "@shared/call-outcomes";
import { eventTimeText } from "@/lib/event-time";
import { formatBusinessDateTime } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { OverviewCard } from "./OverviewTab";

const icons = { note: FileText, call: Phone, meeting: Users, text: MessageSquare, email: Mail, message: MessageCircle };

/** "You called", "Text from Sofia", "Note, Riley Santos": who did it and what it was, in one phrase. */
export function eventTitle(event: Pick<LatestEvent, "kind" | "who">, firstName: string): string {
  const { kind, who } = event, name = who === "you" ? "You" : who;
  if (who === "them") return kind === "call" ? `${firstName} called` : kind === "text" ? `Text from ${firstName}` : kind === "email" ? `Email from ${firstName}` : `Message from ${firstName}`;
  if (kind === "note") return name ? `Note, ${who === "you" ? "you" : name}` : "Note";
  if (kind === "call") return name ? `${name} called` : "Call";
  if (kind === "meeting") return name ? `${name} met them` : "Meeting";
  if (name && (kind === "text" || kind === "email")) return `${name} ${kind === "text" ? "texted" : "emailed"} them`;
  return kind === "text" ? "Text sent" : kind === "email" ? "Email sent" : "Message sent";
}

/** The last few things said to or about this person. On a desk a note can be added right here. */
export function LatestCard({ contactId, firstName, noteContent, setNoteContent, addNote, noteBox, onLogCall, onAll }: {
  contactId: number; firstName: string; noteContent: string; setNoteContent: (text: string) => void; addNote: () => Promise<void>;
  noteBox: boolean; onLogCall: () => void; onAll: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const { data, isLoading, isError, refetch } = useCrmQuery<{ events: LatestEvent[] }>({
    queryKey: ["/api/contacts", contactId, "latest"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/contacts/${contactId}/latest`, undefined, undefined, signal)).json(),
  });
  const save = async () => { setSaving(true); try { await addNote(); } finally { setSaving(false); } };
  return (
    <OverviewCard title={noteBox ? "Activity" : "Latest"} testId="contact-latest" action={noteBox ? undefined : <Button size="sm" variant="ghost" className="min-h-11 px-2 text-blue-700 dark:text-blue-400" onClick={onLogCall} data-testid="button-latest-log-call">Log a call</Button>}>
      {noteBox && <form className="mb-3 space-y-2" onSubmit={event => { event.preventDefault(); if (noteContent.trim()) void save(); }}>
        <Textarea aria-label="New note" placeholder="Add a note…" rows={noteContent ? 3 : 1} className="!min-h-11 text-base lg:text-sm" value={noteContent} onChange={event => setNoteContent(event.target.value)} data-testid="textarea-quick-note" />
        {noteContent.trim() && <Button type="submit" size="sm" className="min-h-11 lg:min-h-9" disabled={saving} data-testid="button-save-quick-note">{saving ? "Saving…" : "Save note"}</Button>}
      </form>}
      {isLoading ? <p className="text-sm text-muted-foreground" role="status">Loading…</p>
        : isError || !data ? <div role="alert" className="text-sm">The latest calls, notes and messages could not be loaded. <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => void refetch()}>Try again</Button></div>
        : !data.events.length ? <p className="text-sm text-muted-foreground" data-testid="contact-latest-empty">No calls, notes or messages yet.</p>
        : <ul className="space-y-4 text-sm">{data.events.map(event => {
          const Icon = icons[event.kind];
          return <li key={event.id} className="flex gap-3" data-testid={`latest-${event.id}`}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0"><p className="text-muted-foreground" title={formatBusinessDateTime(event.at)}>{eventTitle(event, firstName)}, {eventTimeText(event.at)}</p>
              <p className="line-clamp-4 break-words text-base lg:text-sm">{[event.outcome && callOutcomeLabel(event.outcome), event.text].filter(Boolean).join(". ") || "Nothing was written down."}</p></div>
          </li>;
        })}</ul>}
      {!!data?.events.length && <Button size="sm" variant="ghost" className="mt-3 min-h-11 px-0 text-blue-700 dark:text-blue-400 hover:bg-transparent hover:underline lg:min-h-9" onClick={onAll} data-testid="button-all-activity">See all activity</Button>}
    </OverviewCard>
  );
}
