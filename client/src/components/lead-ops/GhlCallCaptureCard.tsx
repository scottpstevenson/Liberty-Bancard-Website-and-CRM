import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface GhlCallStatus {
  number: string;
  state: "not_configured" | "not_checked" | "poll_failing" | "connected_unverified" | "verified";
  working: boolean;
  summary: string;
  setupSteps: string[];
  realtimeNote: string;
  separateNumberNote: string;
  lastPollAt: string | null;
  lastCallAt: string | null;
  callsRecorded: number;
}

const STATE_TEXT: Record<GhlCallStatus["state"], string> = {
  not_configured: "Not connected",
  not_checked: "Not checked yet",
  poll_failing: "Needs attention",
  connected_unverified: "Connected, not yet verified",
  verified: "Working",
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : "never");

/** Truthful status of incoming-call capture for the website number. "Working" only appears after a real call was recorded. */
export function GhlCallCaptureCard() {
  const status = useQuery<GhlCallStatus>({ queryKey: ["/api/admin/ghl-calls/status"], staleTime: 30_000 });
  if (status.isLoading) return null;
  if (status.isError || !status.data) {
    return (
      <Card data-testid="ghl-call-status-unavailable"><CardContent className="py-3 text-sm text-destructive" role="alert">
        Incoming-call capture status for the website number could not be loaded, so it is not confirmed as working.
      </CardContent></Card>
    );
  }
  const s = status.data;
  return (
    <Card data-testid="ghl-call-status">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">Incoming calls to {s.number} (website number, GoHighLevel)</CardTitle>
          <Badge variant={s.working ? "default" : "secondary"} data-testid="ghl-call-state">{STATE_TEXT[s.state]}</Badge>
        </div>
        <CardDescription>{s.summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {s.setupSteps.length > 0 && (
          <div data-testid="ghl-call-setup">
            <p className="font-medium">Still required</p>
            <ol className="list-decimal pl-5 space-y-1">{s.setupSteps.map((step) => <li key={step}>{step}</li>)}</ol>
          </div>
        )}
        <p className="text-muted-foreground">Calls recorded: {s.callsRecorded} · last call: {when(s.lastCallAt)} · last check: {when(s.lastPollAt)}</p>
        <p className="text-muted-foreground">{s.realtimeNote} {s.separateNumberNote}</p>
      </CardContent>
    </Card>
  );
}
