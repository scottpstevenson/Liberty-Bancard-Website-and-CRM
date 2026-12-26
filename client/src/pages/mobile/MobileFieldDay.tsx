import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Navigation } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { formatBusinessDate } from "@shared/crm-format";
import { ChoiceList, MobileHeader, MobileSheet } from "./mobile-parts";

const OUTCOMES = [
  { value: "visited_owner_spoke", label: "Spoke with the owner" },
  { value: "visited_owner_absent", label: "Owner was not there" },
  { value: "left_materials", label: "Left materials" },
  { value: "follow_up_requested", label: "Wants a follow-up", hint: "Creates a follow-up task" },
  { value: "statement_requested", label: "Will share a statement", hint: "Starts a statement request" },
  { value: "do_not_visit", label: "Do not visit again", hint: "Takes this business off future routes" },
  { value: "no_answer", label: "No answer" },
] as const;
type Outcome = (typeof OUTCOMES)[number]["value"];
const outcomeLabel = (code: string) => OUTCOMES.find((outcome) => outcome.value === code)?.label ?? plainLabel(code);
const STOP_STATUS: Record<string, string> = { available: "Not started", claimed: "Yours", completed: "Done", released: "Released" };

function buildMapsUrl(lat?: number | null, lng?: number | null, address?: string): string | null {
  if (lat != null && lng != null) {
    const url = `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
    if (!url.startsWith("https://maps.google.com/")) return null;
    return url;
  }
  if (address) {
    const url = `https://maps.google.com/?q=${encodeURIComponent(address)}`;
    if (!url.startsWith("https://maps.google.com/")) return null;
    return url;
  }
  return null;
}

interface Stop {
  id: string;
  businessId: number;
  businessName: string;
  address: string;
  mapsUrl: string | null;
  status: "available" | "claimed" | "completed" | "released";
  plannedOrder: number;
  lastVisit: { visitedAt: string; outcomeCode: string } | null;
}

function VisitSheet({ stop, onClose, onComplete }: { stop: Stop; onClose: () => void; onComplete: () => void }) {
  const { toast } = useToast();
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One key per answer: trying again after a lost connection records the same visit, not a second one.
  const idempotencyKey = useMemo(() => crypto.randomUUID(), [outcome, note]);

  async function save() {
    setBusy(true); setError("");
    try {
      const data = await (await apiRequest("POST", "/api/field-visits", { stopId: stop.id, idempotencyKey, outcomeCode: outcome, note: note.trim() || undefined })).json();
      toast({ title: "Visit recorded", description: outcome === "follow_up_requested" && data.task_id ? "A follow-up task was created."
        : outcome === "statement_requested" && data.statement_acquisition_started ? "The statement request was started." : `${stop.businessName}: ${outcomeLabel(outcome)}` });
      onComplete();
    } catch (err) {
      setError(getApiErrorMessage(err as Error, "The visit was not recorded. Check your connection, then try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <MobileSheet open onClose={onClose} title={stop.businessName} description={stop.address} dirty={!!outcome || !!note.trim()} busy={busy} error={error}
      saveLabel="Record visit" saveDisabled={!outcome} onSave={save} saveTestId="button-record-visit" testId="mobile-dialog-visit">
      <ChoiceList label="How did it go?" value={outcome} onChange={setOutcome} options={OUTCOMES} testId={(value) => `button-visit-${value}`} />
      <div className="space-y-1.5">
        <Label htmlFor="visit-note">Note (optional)</Label>
        <Textarea id="visit-note" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
        <p className="text-right text-xs text-muted-foreground">{note.length} of 280</p>
      </div>
    </MobileSheet>
  );
}

function StopRow({ stop, routeId, onRefresh }: { stop: Stop; routeId: string; onRefresh: () => void }) {
  const { toast } = useToast();
  const [recording, setRecording] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const mapsUrl = stop.mapsUrl ?? buildMapsUrl(null, null, stop.address);

  async function claim() {
    setClaiming(true);
    try {
      await apiRequest("POST", `/api/field-routes/${routeId}/stops/${stop.id}/claim`, {});
      onRefresh();
    } catch (err: any) {
      toast({ title: "Stop not claimed", description: err.status === 409 ? "Someone else already has this stop." : getApiErrorMessage(err, "Check your connection, then try again."), variant: "destructive" });
    } finally {
      setClaiming(false);
    }
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{stop.plannedOrder}. {stop.businessName}</h2>
          <p className="text-xs text-muted-foreground">{stop.address}</p>
          {stop.lastVisit && <p className="text-xs text-muted-foreground">Last visit {formatBusinessDate(stop.lastVisit.visitedAt)}: {outcomeLabel(stop.lastVisit.outcomeCode)}</p>}
          <Badge variant={stop.status === "completed" ? "default" : "outline"} className="mt-1.5">{STOP_STATUS[stop.status] ?? plainLabel(stop.status)}</Badge>
        </div>
        {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${stop.businessName}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-primary"><Navigation className="h-4 w-4" aria-hidden="true" /></a>}
      </div>
      {stop.status === "available" && <Button type="button" className="mt-3 min-h-11 w-full" onClick={claim} disabled={claiming}>{claiming ? "Claiming…" : "Claim this stop"}</Button>}
      {stop.status === "claimed" && <Button type="button" className="mt-3 min-h-11 w-full" onClick={() => setRecording(true)}>Record visit</Button>}
      {recording && <VisitSheet stop={stop} onClose={() => setRecording(false)} onComplete={() => { setRecording(false); onRefresh(); }} />}
    </li>
  );
}

export default function MobileFieldDay() {
  const [, setLocation] = useLocation();
  const status = useCrmQuery<{ enabled: boolean; eligible: boolean }>({ queryKey: ["/api/field-sales/status"], retry: false });
  const today = useCrmQuery<{ route: any; stops: Stop[] }>({ queryKey: ["/api/field-routes/my-today"], enabled: !!status.data?.eligible, retry: false });
  const available = !!status.data?.enabled && !!status.data?.eligible;
  const failed = status.isError || today.isError;
  const { route, stops = [] } = today.data ?? { route: null, stops: [] };

  return (
    <div>
      <MobileHeader title="Field day" back="More" onBack={() => setLocation("/mobile/more")}>
        {route && <p className="text-sm text-muted-foreground">{stops.filter((stop) => stop.status === "completed").length} of {stops.length} stops done</p>}
      </MobileHeader>
      {status.isLoading || (available && today.isLoading) ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading your route">{[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>
      ) : failed ? (
        <p className="m-4 rounded-lg border p-4 text-sm" role="alert">Your route could not be loaded. <button type="button" className="min-h-11 font-medium underline" onClick={() => void (status.isError ? status.refetch() : today.refetch())}>Try again</button></p>
      ) : !available ? (
        <p className="p-4 text-sm" role="status">Field day is not turned on for your account. An administrator can turn it on.</p>
      ) : !route ? (
        <p className="px-4 py-12 text-center text-sm text-muted-foreground" role="status">You have no route today. Ask your manager for one.</p>
      ) : stops.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-muted-foreground" role="status">Today's route has no stops yet.</p>
      ) : (
        <ul className="divide-y bg-card">{stops.map((stop) => <StopRow key={stop.id} stop={stop} routeId={route.id} onRefresh={() => void today.refetch()} />)}</ul>
      )}
    </div>
  );
}
