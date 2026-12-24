import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { reachReasons, type ContactReach } from "@shared/contact-reach";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { Chip, FactItem, Facts, LoadProblem, Panel, SectionLoading, words, type Tone } from "./shared";

interface CommHealthData {
  contactId: number;
  email: { status: string; bouncedAt: string | null };
  sms: { status: string };
  call: { attempts: number; lastVoicemailAt: string | null };
  engagementScore: number;
  reachabilityScore: number;
  preferredChannel: string | null;
  doNotAutoContact: boolean;
  allChannelsFailed: boolean;
  reach?: ContactReach;
  nextRecommendedAction: string;
  recentEvents: Array<{
    id: number;
    action: string;
    details: Record<string, unknown> | null;
    createdAt: string | null;
  }>;
}

const EMAIL: Record<string, [string, Tone]> = {
  active: ["Working", "good"], valid: ["Working", "good"], ok: ["Working", "good"], unvalidated: ["Not checked", "plain"], bounced: ["Bounced", "bad"],
  invalid: ["Address does not work", "bad"], opted_out: ["Asked us not to email", "bad"], undeliverable: ["Cannot be delivered", "bad"], failed: ["Not working", "bad"],
};
const TEXT: Record<string, [string, Tone]> = { ...EMAIL, opted_out: ["Asked us not to text", "bad"], invalid: ["Number does not work", "bad"] };
const channelName = (channel: string) => channel.toLowerCase() === "sms" ? "Text" : words(channel) ?? channel;
/** The recommendation is written by the server; these are the same choices in everyday words. */
function advice(data: CommHealthData): string {
  const { call, email, text: texts } = data.reach ?? {};
  // A refusal always comes before any suggestion.
  if (call && email && texts) return "Do not call, email or text them.";
  const open = [!call && "call", !email && "email", !texts && "text"].filter(Boolean);
  if (call || email || texts) return `You may still ${open.join(" or ")} them.`;
  const text = data.nextRecommendedAction;
  if (/^Manual review/i.test(text)) return "Find another way to reach them. Automatic messages are paused.";
  if (text === "Escalate to SMS") return "Try a text. Email is not getting through.";
  if (text === "Escalate to email") return "Try email. Texts are not getting through.";
  if (/email-first/i.test(text)) return "Try email first. They have not been answering calls.";
  if (/^Prioritize/i.test(text) && data.preferredChannel) return `Use ${channelName(data.preferredChannel).toLowerCase()} first. They prefer it.`;
  return text === "Continue outreach" ? "Keep following up as planned." : text;
}
function eventLabel(action: string): string {
  const text = action.replace("comm_event_", "").replace(/^sms/, "text");
  return ({ email_bounce: "Email bounced", text_undeliverable: "Text could not be delivered", call_no_answer: "Call not answered", call_busy: "Line was busy", voicemail_left: "Voicemail left" } as Record<string, string>)[text] ?? words(text) ?? "Update";
}
function Alert({ children, bad, testId }: { children: ReactNode; bad?: boolean; testId: string }) {
  return <div role="status" className={`flex items-start gap-3 rounded-lg border bg-card p-4 text-sm ${bad ? "border-destructive/50" : "border-amber-500/60"}`} data-testid={testId}>
    <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${bad ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`} aria-hidden="true" /><div>{children}</div></div>;
}

export function CommunicationHealthTab({ contactId }: { contactId: number }) {
  const { data, isLoading, isError, refetch } = useQuery<CommHealthData>({
    queryKey: ["/api/contacts", contactId, "communication-health"],
    queryFn: async () => {
      const res = await fetch(`/api/contacts/${contactId}/communication-health`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch communication health");
      return res.json();
    },
  });

  if (isLoading) return <SectionLoading label="Loading contact methods" testId="comm-health-loading" />;
  if (isError || !data) return <LoadProblem what="How to reach this contact" onRetry={() => void refetch()} testId="comm-health-error" retryTestId="btn-retry-comm-health-contact" />;

  const stops = data.reach ?? { call: null, email: null, text: null }, reasons = reachReasons(stops), stopped = !!(stops.call && stops.email && stops.text);
  const attempts = data.call.attempts, email = stops.email ? [stops.email.reason, "bad"] : EMAIL[data.email.status] ?? [words(data.email.status) ?? "Not checked", "plain"], text = stops.text ? [stops.text.reason, "bad"] : TEXT[data.sms.status] ?? [words(data.sms.status) ?? "Not checked", "plain"];
  return (
    <div className="space-y-4" data-testid="comm-health-panel">
      {data.allChannelsFailed && <Alert bad testId="all-channels-failed-alert"><p className="font-semibold">We cannot reach this contact</p><p>Email bounced, texts are not delivered and at least 5 calls went unanswered. Automatic messages are paused. Look for a new number or address.</p></Alert>}
      {data.doNotAutoContact && !data.allChannelsFailed && <Alert testId="do-not-auto-contact-alert"><p>Automatic messages are paused for this contact.</p></Alert>}

      <Panel title="Best way to reach them">
        <p className="mb-4 text-base" data-testid="next-recommended-action">{advice(data)}</p>
        {reasons.length > 0 && <p className="-mt-2 mb-4 text-sm font-medium text-destructive" data-testid="reach-stops">{reasons.join(". ")}</p>}
        <Facts>
          <FactItem label="Email" testId="channel-status-email"><Chip tone={email[1] as Tone}>{email[0]}</Chip>{data.email.bouncedAt && <span className="block font-normal text-muted-foreground" data-testid="bounced-at">{formatBusinessDate(data.email.bouncedAt)}</span>}</FactItem>
          <FactItem label="Text" testId="channel-status-sms"><Chip tone={text[1] as Tone}>{text[0]}</Chip></FactItem>
          {stops.call && <FactItem label="Calls" testId="channel-status-call"><Chip tone="bad">{stops.call.reason}</Chip></FactItem>}
          <FactItem label="Calls tried" testId="call-attempts-badge">{attempts ? plural(attempts, "call") : "None yet"}{data.call.lastVoicemailAt && <span className="block font-normal text-muted-foreground" data-testid="last-voicemail-at">Voicemail left {formatBusinessDate(data.call.lastVoicemailAt)}</span>}</FactItem>
          {data.preferredChannel && <FactItem label="They prefer" testId="preferred-channel-badge">{channelName(data.preferredChannel)}</FactItem>}
          {!stopped && <FactItem label="Reachability" testId="score-value-reachability-score">{data.reachabilityScore} out of 100</FactItem>}
          <FactItem label="Interest" testId="score-value-engagement-score">{data.engagementScore} out of 100</FactItem>
        </Facts>
      </Panel>

      <Panel title="Recent results">
        {data.recentEvents.length === 0 ? <p className="text-sm text-muted-foreground" data-testid="no-comm-events">No bounces, missed calls or replies recorded yet.</p> : (
          <ul className="divide-y text-sm" data-testid="comm-events-list">
            {data.recentEvents.map(event => <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2" data-testid={`comm-event-${event.id}`}>
              <span className="font-medium">{eventLabel(event.action)}</span><span className="text-muted-foreground">{event.createdAt ? formatBusinessDateTime(event.createdAt) : "Date not recorded"}</span></li>)}
          </ul>
        )}
      </Panel>
    </div>
  );
}
