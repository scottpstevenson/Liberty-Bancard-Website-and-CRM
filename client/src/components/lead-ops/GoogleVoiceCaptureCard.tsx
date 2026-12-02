import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface VoiceStatus {
  number: string;
  state: "not_connected" | "connected_unverified" | "verified" | "poll_failing";
  working: boolean;
  summary: string;
  setupSteps: string[];
  answeredCallNote: string;
  separateNumberNote: string;
  lastPollAt: string | null;
  lastCallAt: string | null;
  callsRecorded: number;
}

const STATE_TEXT: Record<VoiceStatus["state"], string> = {
  not_connected: "Not connected",
  connected_unverified: "Connected, not yet verified",
  verified: "Working",
  poll_failing: "Needs attention",
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : "never");

/** Truthful status of incoming-call capture. "Working" only appears after a real call notification was recorded. */
export function GoogleVoiceCaptureCard() {
  const status = useQuery<VoiceStatus>({ queryKey: ["/api/admin/google-voice/status"], staleTime: 30_000 });
  if (status.isLoading) return null;
  if (status.isError || !status.data) {
    return (
      <Card data-testid="google-voice-status-unavailable"><CardContent className="py-3 text-sm text-destructive" role="alert">
        Incoming-call capture status could not be loaded, so it is not confirmed as working.
      </CardContent></Card>
    );
  }
  const s = status.data;
  return (
    <Card data-testid="google-voice-status">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">Incoming calls to {s.number} (Google Voice)</CardTitle>
          <Badge variant={s.working ? "default" : "secondary"} data-testid="google-voice-state">{STATE_TEXT[s.state]}</Badge>
        </div>
        <CardDescription>{s.summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {s.setupSteps.length > 0 && (
          <div data-testid="google-voice-setup">
            <p className="font-medium">Still required</p>
            <ol className="list-decimal pl-5 space-y-1">{s.setupSteps.map((step) => <li key={step}>{step}</li>)}</ol>
          </div>
        )}
        <p className="text-muted-foreground">Calls recorded: {s.callsRecorded} · last call: {when(s.lastCallAt)} · last mailbox check: {when(s.lastPollAt)}</p>
        <p className="text-muted-foreground">{s.answeredCallNote} {s.separateNumberNote}</p>
      </CardContent>
    </Card>
  );
}
