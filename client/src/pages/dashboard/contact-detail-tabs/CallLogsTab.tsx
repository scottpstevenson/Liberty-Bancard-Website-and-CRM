import { callOutcomeLabel, otherContact } from "@shared/call-outcomes";
// #460 + #1475 — Call Log & Voicemails tab on contact detail
import { Mail, MessageSquare, Phone, PhoneMissed, Users, Voicemail } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useStaffNames } from "@/hooks/use-staff-names";
import { Chip, durationText, EmptyPanel, LoadProblem, Panel, SectionLoading, textLink, words, type Tone } from "./shared";

interface CallLog {
  id: number;
  direction: string;
  outcome: string | null;
  duration: number | null;
  notes: string | null;
  summary: string | null;
  nextSteps: string | null;
  calledAt: string | null;
  createdAt: string;
  agentEmail: string | null;
}

interface VoicemailEvent {
  id: number;
  contactId: number;
  channel: string;
  direction: string;
  body: string | null;
  createdAt: string;
  externalMessageId: string | null;
  metadata: {
    callerName?: string;
    mediaUrl?: string;
    duration?: number;
    transcript?: string;
    receivedAt?: string;
  } | null;
}

function outcomeTone(outcome: string): Tone {
  if (/not a fit|no.?show/i.test(outcome)) return "bad";
  if (/connected|answered/i.test(outcome) && !/no.?answer/i.test(outcome)) return "good";
  return /no.?answer|busy|missed/i.test(outcome) ? "warn" : "plain";
}

function VoicemailRow({ vm }: { vm: VoicemailEvent }) {
  const meta = vm.metadata || {}, said = meta.transcript || vm.body;
  return (
    <li className="flex gap-3 py-3 text-sm first:pt-0 last:pb-0" data-testid={`voicemail-event-${vm.id}`}>
      <Voicemail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">Voicemail{meta.callerName ? ` from ${meta.callerName}` : ""}</p>
        {said && <p className="max-w-[75ch] whitespace-pre-line break-words">{said}</p>}
        <p className="text-muted-foreground">{formatBusinessDateTime(meta.receivedAt || vm.createdAt)}{meta.duration ? `, ${durationText(meta.duration)}` : ""}</p>
        {meta.mediaUrl && <a href={meta.mediaUrl} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center lg:min-h-9 ${textLink}`} data-testid={`link-voicemail-play-${vm.id}`}>Play recording</a>}
      </div>
    </li>
  );
}

export function CallLogsTab({ contactId }: { contactId: number }) {
  const { data: callLogs, isLoading: loadingCalls, isError:callsError, refetch:retryCalls } = useQuery<CallLog[]>({
    queryKey: ["/api/call-logs/contact", contactId],
    queryFn: async () => {
      const res = await fetch(`/api/call-logs/contact/${contactId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Call logs unavailable");
      return res.json();
    },
  });

  const { data: voicemails, isLoading: loadingVms, isError:vmsError, refetch:retryVms } = useQuery<VoicemailEvent[]>({
    queryKey: ["/api/contacts", contactId, "voicemails"],
    queryFn: async () => {
      const res = await fetch(`/api/contacts/${contactId}/voicemails`, { credentials: "include" });
      if (!res.ok) throw new Error("Voicemails unavailable");
      return res.json();
    },
  });

  const nameOf = useStaffNames();
  if (loadingCalls && loadingVms) return <SectionLoading label="Loading calls" />;
  const nothing = !callLogs?.length && !voicemails?.length;
  if (nothing && !callsError && !vmsError && !loadingCalls && !loadingVms) return <EmptyPanel title="No calls yet" testId="call-logs-empty">After a call, choose Log call at the top of the page to save how it went.</EmptyPanel>;

  const at = (value: string) => new Date(value).getTime();
  const entries = [
    ...(callLogs ?? []).map(call => ({ kind: "call" as const, item: call, time: at(call.calledAt || call.createdAt) })),
    ...(voicemails ?? []).map(vm => ({ kind: "voicemail" as const, item: vm, time: at(vm.metadata?.receivedAt || vm.createdAt) })),
  ].sort((a, b) => b.time - a.time);

  return (
    <div className="space-y-4">
      {callsError && <LoadProblem what="Calls" onRetry={() => void retryCalls()} />}
      {vmsError && <LoadProblem what="Voicemails" onRetry={() => void retryVms()} />}
      {!nothing && <Panel title="Calls, meetings and voicemails">
        <ul className="divide-y" data-testid="call-log-list">
          {entries.map(entry => {
            if (entry.kind === "voicemail") return <VoicemailRow key={`vm-${entry.item.id}`} vm={entry.item} />;
            const log = entry.item, other = otherContact(log.outcome), missed = /no.?answer|busy|missed/i.test(log.outcome ?? ""), Icon = other ? { meeting: Users, email: Mail, text: MessageSquare }[other.kind] : missed ? PhoneMissed : Phone;
            return (
              <li key={`call-${log.id}`} className="flex gap-3 py-3 text-sm first:pt-0 last:pb-0" data-testid={`call-log-${log.id}`}>
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{log.direction === "inbound" ? "They called us" : `We ${other?.did ?? "called"} them`}</p>{log.outcome && !other && <Chip tone={outcomeTone(log.outcome)}>{callOutcomeLabel(log.outcome)}</Chip>}</div>
                  {(log.summary || log.notes) && <p className="max-w-[75ch] whitespace-pre-line break-words">{log.summary || log.notes}</p>}
                  {log.nextSteps && <p className="break-words"><span className="font-medium">Next:</span> {log.nextSteps}</p>}
                  <p className="text-muted-foreground">{formatBusinessDateTime(log.calledAt || log.createdAt)}{log.duration ? `, ${durationText(log.duration)}` : ""}{log.agentEmail ? `, ${nameOf(log.agentEmail)}` : ""}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>}
      {(loadingCalls || loadingVms) && <p role="status" className="text-sm text-muted-foreground">{loadingCalls ? "Still loading calls…" : "Still loading voicemails…"}</p>}
    </div>
  );
}
