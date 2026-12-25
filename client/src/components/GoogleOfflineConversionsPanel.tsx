import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { DealPicker, useDealNames } from "@/components/crm/DealPicker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { plural } from "@shared/crm-format";

type Status = {
  credentialsConfigured: boolean;
  mappingsConfigured: boolean;
  uploadsEnabled: boolean;
  encryptionAvailable: boolean;
  states: { state: string; count: number }[];
  recent: { id: string; kind: string; deal_id: number; state: string; provider_status: string | null; last_error: string | null }[];
};
const STATUS_KEY = ["/api/acquisition/offline-conversions/status"];
const STATE: Record<string, string> = {
  pending: "Waiting to be sent", attempting: "Being sent", submitted: "Sent, waiting for Google", processed: "Accepted by Google", processed_with_warnings: "Accepted by Google, with warnings",
  failed: "Refused by Google", uncertain: "Not known if Google got it", revoked: "Not sent, permission withdrawn",
};
const stateName = (state: string) => STATE[state] ?? "Needs a check";
const WHY: Record<string, string> = {
  OFFLINE_DEAL_STAGE_CHANGED: "This deal has just moved to another stage. Choose it again, then save.",
  OFFLINE_SALES_DEAL_REQUIRED: "Choose an active deal in the sales pipeline.",
  OFFLINE_CONSENTED_OCCURRENCE_REQUIRED: "This deal has no website form where the person agreed to ad measurement, so it cannot be used.",
};
const HELD: Record<string, string> = {
  CONFIGURATION_REQUIRED: "Google Ads is not set up yet, so nothing was sent.",
  UPLOADS_DISABLED: "Sending to Google is turned off, so nothing was sent.",
  AUTHORIZATION_REQUIRED: "Google did not accept the sign-in, so nothing was sent.",
};
const whyNot = (error: unknown) => WHY[/OFFLINE_[A-Z_]+/.exec(error instanceof Error ? error.message : "")?.[0] ?? ""] ?? "The lead was not marked. Your text is still here. Try again.";

export function GoogleOfflineConversionsPanel() {
  const { user } = useAuth();
  const [dealId, setDealId] = useState<number | null>(null), [reason, setReason] = useState("");
  const [message, setMessage] = useState(""), [confirming, setConfirming] = useState(false);
  const { data, error, refetch } = useQuery<Status>({ queryKey: STATUS_KEY, refetchInterval: 30_000 });
  const deals = useDealNames();
  const deal = deals.data?.find(d => d.id === dealId);
  const dealName = (id: number) => deals.data?.find(d => d.id === id)?.name ?? "Deal";
  const refresh = () => queryClient.invalidateQueries({ queryKey: STATUS_KEY });

  const qualify = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/acquisition/offline-conversions/qualify", {
      dealId, expectedStage: deal?.stage, reason, confirm: "RECORD REVIEWED QUALIFIED LEAD",
    })).json() as Promise<{ state: string }>,
    onSuccess: r => { setMessage(`Marked as a good lead. ${stateName(r.state)}.`); setDealId(null); setReason(""); void refresh(); },
    onError: e => { setMessage(whyNot(e)); void deals.refetch(); },
  });
  const send = useMutation({
    mutationFn: async (mode: "validate" | "send") => (await apiRequest("POST", "/api/acquisition/offline-conversions/process", {
      mode, confirm: mode === "send" ? "UPLOAD CONSENTED CRM OUTCOMES" : "VALIDATE CONSENTED CRM OUTCOMES",
    })).json() as Promise<{ processed: number; held: string | null }>,
    onSuccess: (r, mode) => {
      setConfirming(false);
      setMessage(r.held ? HELD[r.held] ?? "Nothing was sent." : `${plural(r.processed, "result")} ${mode === "send" ? "handled" : "checked"}. See the list below.`);
      void refresh();
    },
    onError: () => { setConfirming(false); setMessage("This could not be finished. Check the list below before you try again."); void refresh(); },
  });

  if (error) return <CrmDataState state="unavailable" message="The Google Ads results could not be loaded." onRetry={() => void refetch()} />;
  if (!data) return <CrmDataState state="loading" message="Loading the Google Ads results…" />;
  const ready = data.credentialsConfigured && data.mappingsConfigured && data.encryptionAvailable;
  const waiting = data.states.find(s => s.state === "pending")?.count ?? 0;
  const missing = [!data.credentialsConfigured && "the Google sign-in", !data.mappingsConfigured && "the matching conversion actions in Google Ads", !data.encryptionAvailable && "the key that protects ad click records"].filter(Boolean);
  return (
    <div className="space-y-5 text-sm" data-testid="google-offline-measurement">
      <div className="space-y-1">
        <p>Tells Google Ads which website leads turned out good and which were won, so its reports can show them. Only people who agreed to ad measurement are included. No names, contact details or amounts are sent.</p>
        <p className="font-medium" data-testid="text-google-setup">{!ready ? "Google Ads is not set up. Nothing can be sent." : data.uploadsEnabled ? "Google Ads is set up and sending is on." : "Google Ads is set up. Sending is turned off."}</p>
        {!ready && <p className="text-muted-foreground">Still needed on the server: {missing.join(", ")}.</p>}
      </div>

      {user?.role === "admin" && ready && <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={send.isPending} onClick={() => send.mutate("validate")}>{send.isPending && send.variables === "validate" ? "Checking…" : "Check without sending"}</Button>
        <Button variant="outline" className="min-h-11" disabled={!data.uploadsEnabled || !waiting || send.isPending} onClick={() => setConfirming(true)} data-testid="button-send-google">Send to Google</Button>
      </div>}

      <fieldset className="space-y-3 border-t pt-4">
        <legend className="sr-only">Mark a good lead</legend>
        <p className="font-medium" aria-hidden="true">Mark a good lead</p>
        <DealPicker value={dealId} onChange={setDealId} testId="offline-deal" />
        {deal && <p className="text-muted-foreground">Stage now: {deal.stage}</p>}
        <div className="space-y-2">
          <Label htmlFor="offline-reason">Why it is a good lead</Label>
          <Textarea id="offline-reason" className="text-base" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} aria-describedby="offline-reason-help" />
          <p id="offline-reason-help" className="text-xs text-muted-foreground">At least 10 characters. A score alone is not a reason.</p>
        </div>
        <Button variant="outline" className="min-h-11" disabled={!deal || reason.trim().length < 10 || qualify.isPending} onClick={() => qualify.mutate()} data-testid="button-mark-good-lead">{qualify.isPending ? "Saving…" : "Mark as a good lead"}</Button>
      </fieldset>
      {message && <p role="status">{message}</p>}

      <div className="border-t pt-4">
        <p className="font-medium">Results</p>
        {data.recent.length === 0 ? <p className="mt-1 text-muted-foreground">Nothing is waiting or sent yet.</p> : <>
          <p className="mt-1 text-muted-foreground">{data.states.map(s => `${stateName(s.state)}: ${s.count}`).join(" · ")}</p>
          <ul className="mt-2 divide-y">{data.recent.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
            <Link href={`/dashboard/pipeline?id=${r.deal_id}`} className="inline-flex min-h-11 min-w-0 items-center underline underline-offset-2">{dealName(r.deal_id)}</Link>
            <span>{r.kind === "closed_won" ? "Won" : "Good lead"} · {stateName(r.state)}</span>
          </li>)}</ul>
          {data.recent.some(r => r.last_error || r.provider_status) && <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted-foreground">Technical details</summary>
            <ul className="space-y-1 break-words text-xs text-muted-foreground">{data.recent.filter(r => r.last_error || r.provider_status).map(r => <li key={r.id}>Deal {r.deal_id}: {[r.provider_status, r.last_error].filter(Boolean).join(", ")}</li>)}</ul></details>}
        </>}
      </div>
      <ConfirmDialog open={confirming} title="Send to Google?" testId="dialog-send-google" confirmLabel="Send to Google" busy={send.isPending}
        description={`${plural(waiting, "waiting result")} will be sent to Google Ads. This cannot be taken back.`} onConfirm={() => send.mutate("send")} onClose={() => setConfirming(false)} />
    </div>
  );
}
