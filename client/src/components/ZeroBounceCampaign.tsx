import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { BUTTON } from "@/components/operator/GoLiveControls";
import { Figures, Heading, Loaded } from "@/components/operator/MonitorPanels";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

// Mirrors GET /api/contacts/validate-emails-campaign.
interface CampaignCounts { providerCompleted: number; retryableFailed: number; skippedPlaceholders: number; errors: number; pending: number; valid: number; blocked: number; remainingEligible: number }
interface CampaignRun { id: string; state: "running" | "budget_stopped" | "interrupted" | "completed"; cancelRequested: boolean; lastHeartbeatAt: string | null; finishedAt: string | null }
export interface CampaignResponse { active: boolean; campaign: { id: string; initialEligibleTotal: number } | null; counts?: CampaignCounts; latestRun?: CampaignRun | null }
/** The server answers 503 when the paid checker is not connected. That is a setting, not a fault, so say so instead of "try again". */
export const emailCheckProblem = (error: unknown) => (error instanceof Error && error.message.startsWith("503:") ? "Email checking is not connected. Nothing was charged." : requestProblem(error, "The email check did not start. Try again."));
export const CAMPAIGN_KEY = ["/api/contacts/validate-emails-campaign"];
const STALE_HEARTBEAT_MS = 5 * 60 * 1000, RUN_LIMIT = 500;

type CardState = "not_started" | "running" | "paused" | "interrupted" | "run_finished" | "completed" | "cancelled";
const STATUS: Record<CardState, string> = {
  not_started: "Not started.", running: "Checking now.", paused: "Paused. Carry on when you are ready.", interrupted: "It stopped before the end. Carry on to finish it.",
  run_finished: "This part is done. Carry on for the rest.", completed: "Every email is checked.", cancelled: "Stopped. You can start again.",
};

/** The paid check of email addresses, over as many days as it takes. It asks again only while a run is working. */
export function ZeroBounceCampaign({ fallbackEligible }: { /** How many emails were never checked, used before the first run. */ fallbackEligible: number | undefined }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [stopped, setStopped] = useState(false);
  const [asking, setAsking] = useState<"start" | "stop" | null>(null);
  const query = useCrmQuery<CampaignResponse>({ queryKey: CAMPAIGN_KEY, refetchInterval: q => (q.state.data?.latestRun?.state === "running" ? 10_000 : false) });
  const settle = () => { setAsking(null); void qc.invalidateQueries({ queryKey: CAMPAIGN_KEY }); };
  const startMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/contacts/validate-emails-batch", { issue: "unvalidated_email", limit: RUN_LIMIT })).json() as Promise<{ alreadyRunning?: boolean }>,
    onSuccess: res => { setStopped(false); toast({ title: res.alreadyRunning ? "An email check is already running" : "Email check started" }); },
    onError: error => toast({ title: emailCheckProblem(error), variant: "destructive" }), onSettled: settle,
  });
  const cancelMutation = useMutation({
    mutationFn: (runId: string) => apiRequest("DELETE", `/api/contacts/validate-emails-batch/${runId}`),
    onSuccess: () => { setStopped(true); toast({ title: "Email check stopped" }); },
    onError: error => toast({ title: requestProblem(error, "The email check was not stopped. Try again."), variant: "destructive" }), onSettled: settle,
  });
  return <section aria-label="Check email addresses" className="space-y-3" data-testid="zb-campaign-card"><Loaded query={query} what="the email check">{data => {
    const run = data.latestRun ?? null, counts = data.counts, total = data.campaign?.initialEligibleTotal ?? 0, remaining = counts?.remainingEligible ?? 0;
    const heartbeatStale = run?.state === "running" && run.lastHeartbeatAt != null && Date.now() - new Date(run.lastHeartbeatAt).getTime() > STALE_HEARTBEAT_MS;
    let cardState: CardState = "not_started";
    if (stopped && !data.active) cardState = "cancelled";
    else if (!data.active || !data.campaign) cardState = "not_started";
    else if (run?.state === "running") cardState = heartbeatStale ? "interrupted" : "running";
    else if (remaining === 0 && (counts?.pending ?? 0) === 0) cardState = "completed";
    else if (run?.state === "budget_stopped") cardState = "paused";
    else if (run?.state === "interrupted") cardState = "interrupted";
    else if (run?.state === "completed") cardState = "run_finished";
    const isRunning = cardState === "running", begun = cardState === "paused" || cardState === "interrupted" || cardState === "run_finished";
    const left = data.active ? remaining : fallbackEligible, next = left === undefined ? undefined : Math.min(left, RUN_LIMIT);
    return <><Heading title="Check email addresses" action={<div className="flex flex-wrap gap-2">
        {cardState !== "completed" && left !== 0 && <Button variant="outline" className={BUTTON} disabled={isRunning || startMutation.isPending} onClick={() => setAsking("start")} data-testid="zb-campaign-start">{startMutation.isPending ? "Starting…" : isRunning ? "Checking…" : begun ? "Carry on" : "Start checking"}</Button>}
        {user?.role === "admin" && data.active && run && (isRunning || begun) && <Button variant="ghost" className={BUTTON} disabled={cancelMutation.isPending} onClick={() => setAsking("stop")} data-testid="zb-campaign-cancel">Stop the check</Button>}
      </div>}><span data-testid="zb-campaign-state">{cardState === "not_started" && left === 0 ? "Every email is checked." : STATUS[cardState]}</span>{cardState === "not_started" && !!left && ` ${plural(left, "email")} never checked.`}{cardState === "completed" && run?.finishedAt && ` Finished ${formatBusinessDateTime(run.finishedAt)}.`}{isRunning && run?.cancelRequested && " Stopping after the current email."}</Heading>
      {data.active && counts && <Figures testId="zb-campaign-counters" items={[{ label: "Checked", value: counts.providerCompleted.toLocaleString("en-US"), note: `of ${total.toLocaleString("en-US")}` }, { label: "Left to check", value: remaining.toLocaleString("en-US") }, { label: "Good", value: counts.valid.toLocaleString("en-US") }, { label: "Not safe to use", value: counts.blocked.toLocaleString("en-US") },
        ...(counts.skippedPlaceholders ? [{ label: "Made up, skipped", value: counts.skippedPlaceholders.toLocaleString("en-US") }] : []), ...(counts.retryableFailed + counts.errors ? [{ label: "Will be tried again", value: (counts.retryableFailed + counts.errors).toLocaleString("en-US") }] : [])]} />}
      <ConfirmDialog open={asking === "start"} title="Check email addresses?" description={`This is a paid check: one credit for each email${next ? `, up to ${next.toLocaleString("en-US")} now` : ""}. It tells you which ones work. Nobody is emailed.`} confirmLabel={begun ? "Carry on checking" : "Start checking"} busy={startMutation.isPending} onClose={() => setAsking(null)} onConfirm={() => startMutation.mutate()} testId="dialog-start-email-check" />
      <ConfirmDialog open={asking === "stop"} title="Stop the email check?" description="Emails already checked keep their result. The next check starts a new count." destructive confirmLabel="Stop the check" cancelLabel="Keep checking" busy={cancelMutation.isPending} onClose={() => setAsking(null)} onConfirm={() => run && cancelMutation.mutate(run.id)} testId="dialog-stop-email-check" />
    </>;
  }}</Loaded></section>;
}
