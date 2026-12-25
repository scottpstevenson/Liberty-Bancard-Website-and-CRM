import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { humanErrorMessage } from "@/lib/api-error";
import { formatBusinessDateTime } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import {
  Loader2, PlayCircle, XCircle, AlertTriangle, CheckCircle2, CalendarClock, Ban,
} from "lucide-react";

// ── Types (mirror GET /api/contacts/validate-emails-campaign) ────────────────

interface CampaignCounts {
  claimed: number;
  providerCompleted: number;
  retryableFailed: number;
  skippedPlaceholders: number;
  errors: number;
  pending: number;
  valid: number;
  blocked: number;
  remainingEligible: number;
}

interface CampaignRun {
  id: string;
  state: "running" | "budget_stopped" | "interrupted" | "completed";
  stopReason: string | null;
  cancelRequested: boolean;
  contactLimit: number;
  lastHeartbeatAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

interface CampaignResponse {
  active: boolean;
  campaign: {
    id: string;
    initialEligibleTotal: number;
    status: string;
    createdAt: string;
  } | null;
  counts?: CampaignCounts;
  latestRun?: CampaignRun | null;
}

const STALE_HEARTBEAT_MS = 5 * 60 * 1000;

function relativeTime(iso: string | null): string {
  if (!iso) return "never";
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 0) return "just now";
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec} seconds ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

type CardState =
  | "not_started"
  | "running"
  | "paused"
  | "interrupted"
  | "run_finished" // day's run done (contact limit / cohort pass), campaign not complete
  | "completed"
  | "cancelled";

/**
 * Persistent multi-day ZeroBounce validation campaign tracker (task 1540C).
 * Polls the campaign summary every 10s ONLY while a run is in 'running' state;
 * otherwise fetches once on load and stays quiet.
 */
export function ZeroBounceCampaign({
  fallbackEligible,
}: {
  /** Eligible-contact count from quality-summary, used before a campaign exists. */
  fallbackEligible: number | undefined;
}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = (user as any)?.role === "admin";
  const [locallyCancelled, setLocallyCancelled] = useState(false);
  const [ask, setAsk] = useState<"start" | "cancel" | null>(null);

  const { data, isLoading, error } = useQuery<CampaignResponse>({
    queryKey: ["/api/contacts/validate-emails-campaign"],
    queryFn: () =>
      apiRequest("GET", "/api/contacts/validate-emails-campaign").then((r) => r.json()),
    // Poll every 10s ONLY while a run is actively running — never when no
    // campaign exists or the latest run is in a terminal state.
    refetchInterval: (query) =>
      (query.state.data as CampaignResponse | undefined)?.latestRun?.state === "running"
        ? 10_000
        : false,
  });

  const startMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/contacts/validate-emails-batch", {
        issue: "unvalidated_email",
        limit: 500,
      }).then((r) => r.json()),
    onSuccess: (res: any) => {
      setLocallyCancelled(false);
      toast({
        title: res.alreadyRunning ? "Email check already running" : "Email check started",
        description: res.message,
      });
      qc.invalidateQueries({ queryKey: ["/api/contacts/validate-emails-campaign"] });
    },
    onError: (err: any) =>
      toast({ title: "Email check not started", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const cancelMutation = useMutation({
    mutationFn: (runId: string) =>
      apiRequest("DELETE", `/api/contacts/validate-emails-batch/${runId}`).then((r) => r.json()),
    onSuccess: (res: any) => {
      setLocallyCancelled(true);
      toast({ title: "Email check cancelled", description: res.message });
      qc.invalidateQueries({ queryKey: ["/api/contacts/validate-emails-campaign"] });
    },
    onError: (err: any) =>
      toast({ title: "Email check not cancelled", description: humanErrorMessage(err), variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the email check…
        </CardContent>
      </Card>
    );
  }
  if (error || !data) {
    return (
      <Card>
        <CardContent className="py-6 text-sm" role="alert">
          The email check could not be loaded. Refresh the page to try again.
        </CardContent>
      </Card>
    );
  }

  const run = data.latestRun ?? null;
  const counts = data.counts;
  const initialTotal = data.campaign?.initialEligibleTotal ?? 0;
  const remaining = counts?.remainingEligible ?? 0;

  // Heartbeat staleness (client-side display guard; the server also marks
  // stale runs interrupted on every read).
  const heartbeatStale =
    run?.state === "running" &&
    run.lastHeartbeatAt != null &&
    Date.now() - new Date(run.lastHeartbeatAt).getTime() > STALE_HEARTBEAT_MS;

  let cardState: CardState;
  if (locallyCancelled && !data.active) cardState = "cancelled";
  else if (!data.active || !data.campaign) cardState = "not_started";
  else if (run?.state === "running" && !heartbeatStale) cardState = "running";
  else if (run?.state === "running" && heartbeatStale) cardState = "interrupted";
  else if (remaining === 0 && (counts?.pending ?? 0) === 0) cardState = "completed";
  else if (run?.state === "budget_stopped") cardState = "paused";
  else if (run?.state === "interrupted") cardState = "interrupted";
  else if (run?.state === "completed") cardState = "run_finished";
  else cardState = "not_started";

  const isRunning = cardState === "running";
  const progressPct =
    initialTotal > 0 ? Math.min(100, ((counts?.providerCompleted ?? 0) / initialTotal) * 100) : 0;

  const stateBadge: Record<CardState, { label: string; cls: string }> = {
    not_started:   { label: "Not started",        cls: "text-muted-foreground" },
    running:       { label: "Running",            cls: "text-foreground" },
    paused:        { label: "Paused",              cls: "text-amber-800 dark:text-amber-300" },
    interrupted:   { label: "Stopped early",         cls: "text-destructive" },
    run_finished:  { label: "Part finished",        cls: "text-amber-800 dark:text-amber-300" },
    completed:     { label: "Completed",           cls: "text-green-800 dark:text-green-300" },
    cancelled:     { label: "Cancelled",           cls: "text-muted-foreground" },
  };

  const startLabel =
    cardState === "paused" ? "Continue checking"
    : cardState === "interrupted" ? "Continue checking"
    : cardState === "run_finished" ? "Continue checking"
    : "Check emails";

  return (
    <Card data-testid="zb-campaign-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarClock className="h-4 w-4" /> Email check
            </CardTitle>
            <CardDescription>
              Checks that contact emails work, up to 500 at a time. This is a paid ZeroBounce check. Nobody is contacted.
            </CardDescription>
          </div>
          <Badge variant="outline" className={`text-xs ${stateBadge[cardState].cls}`} data-testid="zb-campaign-state">
            {stateBadge[cardState].label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* State-specific banner */}
        {cardState === "not_started" && (
          <p className="text-sm text-muted-foreground">
            No check has been run yet. {fallbackEligible != null ? (
              <>
                <span className="font-medium text-foreground">{fallbackEligible.toLocaleString()}</span>{" "}
                contacts have an email that has not been checked.
              </>
            ) : ""}
          </p>
        )}
        {cardState === "cancelled" && (
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">
            <Ban className="h-4 w-4 shrink-0" />
            The check was cancelled. You can start a new one.
          </div>
        )}
        {cardState === "paused" && (
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            The last check is paused. You can continue it when ready.
          </div>
        )}
        {cardState === "run_finished" && (
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            The last check finished its share. More contacts still need checking.
          </div>
        )}
        {cardState === "interrupted" && (
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm" data-testid="zb-campaign-stalled">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              The last check stopped before it finished. It last made progress {relativeTime(run?.lastHeartbeatAt ?? null)}. Choose Continue checking to carry on.
            </span>
          </div>
        )}
        {cardState === "completed" && (
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Every contact that needed it was checked
            {run?.finishedAt ? ` on ${formatBusinessDateTime(run.finishedAt)}` : ""}.
          </div>
        )}

        {/* Progress + counters (any state with a campaign) */}
        {data.active && counts && (
          <>
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  {counts.providerCompleted.toLocaleString()} of {initialTotal.toLocaleString()} checked
                </span>
                <span>{Math.floor(progressPct)}%</span>
              </div>
              <Progress value={progressPct} className="h-2" />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" data-testid="zb-campaign-counters">
              <span>Checked: <span className="font-medium text-foreground">{counts.providerCompleted.toLocaleString()}</span></span>
              <span>To try again: <span className="font-medium text-foreground">{counts.retryableFailed.toLocaleString()}</span></span>
              <span>Skipped, not real addresses: <span className="font-medium text-foreground">{counts.skippedPlaceholders.toLocaleString()}</span></span>
              <span>Left to check: <span className="font-medium text-foreground">{counts.remainingEligible.toLocaleString()}</span></span>
              {cardState === "completed" && (
                <>
                  <span>Good: <span className="font-medium text-green-700 dark:text-green-400">{counts.valid.toLocaleString()}</span></span>
                  <span>Blocked: <span className="font-medium text-destructive">{counts.blocked.toLocaleString()}</span></span>
                  <span>Errors: <span className="font-medium text-foreground">{counts.errors.toLocaleString()}</span></span>
                </>
              )}
            </div>

            {/* Heartbeat while running */}
            {isRunning && (
              <p className="text-xs text-muted-foreground">
                Last progress: {relativeTime(run?.lastHeartbeatAt ?? null)}
                {run?.cancelRequested && ". Stopping after the current contact."}
              </p>
            )}
          </>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {cardState !== "completed" && (
            <Button
              size="sm"
              onClick={() => setAsk("start")}
              disabled={isRunning || startMutation.isPending}
              data-testid="zb-campaign-start"
            >
              {startMutation.isPending
                ? <Loader2 className="h-3 w-3 animate-spin mr-1" />
                : <PlayCircle className="h-3 w-3 mr-1" />}
              {startLabel}
            </Button>
          )}
          {isAdmin && data.active && run && (cardState === "running" || cardState === "paused" || cardState === "interrupted" || cardState === "run_finished") && (
            <Button
              size="sm"
              variant="outline"
              className="text-destructive"
              onClick={() => setAsk("cancel")}
              disabled={cancelMutation.isPending}
              data-testid="zb-campaign-cancel"
            >
              {cancelMutation.isPending
                ? <Loader2 className="h-3 w-3 animate-spin mr-1" />
                : <XCircle className="h-3 w-3 mr-1" />}
              Cancel check
            </Button>
          )}
        </div>
        <ConfirmDialog
          open={ask !== null}
          title={ask === "cancel" ? "Cancel this email check?" : "Check contact emails?"}
          description={ask === "cancel" ? "It stops after the current contact. Results so far are kept, and the next check starts over." : "This checks up to 500 contact emails with ZeroBounce, which costs money. The spending limits still apply. Nobody is contacted."}
          confirmLabel={ask === "cancel" ? "Cancel check" : "Check emails"}
          cancelLabel={ask === "cancel" ? "Keep checking" : "Not now"}
          destructive={ask === "cancel"}
          onConfirm={() => { if (ask === "cancel") { if (run) cancelMutation.mutate(run.id); } else startMutation.mutate(); setAsk(null); }}
          onClose={() => setAsk(null)}
          testId="dialog-email-check"
        />
      </CardContent>
    </Card>
  );
}
