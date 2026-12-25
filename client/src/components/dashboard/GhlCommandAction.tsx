import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { formatBusinessDateTime } from "@shared/crm-format";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { getApiErrorMessage, getSameOriginCommandUrl, isGhlCommandActive, type GhlCommandStatus } from "@/lib/ghlTruth";
import { useToast } from "@/hooks/use-toast";

interface GhlCommandActionProps {
  title: string;
  description: string;
  endpoint: string;
  contactIdRequired?: boolean;
  testId: string;
  statusEndpointToInvalidate?: string;
}

function stateTone(state: string) {
  const normalized = state.toLowerCase();
  if (["succeeded", "completed", "complete"].includes(normalized)) return "text-green-700 dark:text-green-400";
  if (["failed", "error", "blocked", "needs_identity_backfill", "cancelled", "canceled"].includes(normalized)) return "text-destructive";
  return "text-amber-700 dark:text-amber-400";
}

export function GhlCommandAction({
  title,
  description,
  endpoint,
  contactIdRequired = false,
  testId,
  statusEndpointToInvalidate,
}: GhlCommandActionProps) {
  const { toast } = useToast();
  const [contactId, setContactId] = useState("");
  const [command, setCommand] = useState<GhlCommandStatus | null>(null);
  const pollingUrl = command?.pollingUrl ?? null;
  const commandStatusQuery = useQuery<GhlCommandStatus>({
    queryKey: ["ghl-durable-command", pollingUrl],
    enabled: !!pollingUrl,
    queryFn: async () => {
      const safeUrl = getSameOriginCommandUrl(pollingUrl!);
      const response = await apiRequest("GET", safeUrl);
      const status = await response.json();
      return {
        ...(command ?? {}),
        ...status,
        pollingUrl: status.pollingUrl ?? command?.pollingUrl,
        stepUrl: status.stepUrl ?? command?.stepUrl,
        complete: status.complete ?? ["succeeded", "completed", "complete", "failed", "error", "blocked", "needs_identity_backfill", "cancelled", "canceled"].includes(String(status.state ?? "").toLowerCase()),
      } as GhlCommandStatus;
    },
    refetchInterval: (query) => isGhlCommandActive(query.state.data ?? command) ? 2_000 : false,
    retry: false,
  });
  const currentCommand = commandStatusQuery.data ?? command;

  const startCommand = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {};
      if (contactIdRequired) body.contactId = Number(contactId);
      body.idempotencyKey = crypto.randomUUID();
      const response = await apiRequest("POST", endpoint, body);
      if (response.status !== 202) {
        const details = await response.json().catch(() => ({}));
        throw new Error(`Expected HTTP 202 durable-command acceptance; received ${response.status}: ${JSON.stringify(details)}`);
      }
      const accepted = await response.json() as GhlCommandStatus;
      if (accepted.accepted !== true || !accepted.runId || !accepted.pollingUrl || !accepted.state) {
        throw new Error("The server accepted an HTTP 202 response without a complete durable-command status projection.");
      }
      return accepted;
    },
    onSuccess: (accepted) => {
      setCommand(accepted);
      if (statusEndpointToInvalidate) queryClient.invalidateQueries({ queryKey: [statusEndpointToInvalidate] });
      toast({ title: `${title}: started`, description: "The result appears on this page when it finishes." });
    },
    onError: (error) => toast({
      title: `${title}: did not start`,
      description: getApiErrorMessage(error, "Nothing was changed. Try again."),
      variant: "destructive",
    }),
  });

  const runStep = useMutation({
    mutationFn: async () => {
      if (!currentCommand?.stepUrl) throw new Error("The server has not provided a bounded-step URL.");
      if (!isGhlCommandActive(currentCommand)) throw new Error("This command is terminal; it will not be restarted automatically.");
      const response = await apiRequest("POST", getSameOriginCommandUrl(currentCommand.stepUrl), {});
      if (response.status !== 200 && response.status !== 202) {
        const details = await response.json().catch(() => ({}));
        throw new Error(`Expected HTTP 200 or 202 bounded-step status; received ${response.status}: ${JSON.stringify(details)}`);
      }
      return response.json() as Promise<GhlCommandStatus>;
    },
    onSuccess: (next) => setCommand(next),
    onError: (error) => toast({
      title: `${title}: stopped`,
      description: getApiErrorMessage(error, "The next part could not be started. Try again."),
      variant: "destructive",
    }),
  });

  const active = isGhlCommandActive(currentCommand);
  const commandError = startCommand.error || runStep.error || commandStatusQuery.error;
  const validContactId = /^\d+$/.test(contactId.trim()) && Number(contactId) > 0;

  return (
    <section className="space-y-3" data-testid={testId}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {contactIdRequired && (
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Contact number"
            placeholder="Contact number, from the end of the contact's web address"
            value={contactId}
            onChange={(event) => setContactId(event.target.value)}
            className="max-w-md"
            inputMode="numeric"
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => startCommand.mutate()}
          disabled={startCommand.isPending || active || (contactIdRequired && !validContactId)}
          className="gap-2"
          data-testid={`${testId}-start`}
        >
          {startCommand.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {active ? "Working" : title}
        </Button>
        {active && currentCommand?.stepUrl && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => runStep.mutate()}
            disabled={runStep.isPending}
            className="gap-2"
            data-testid={`${testId}-step`}
          >
            {runStep.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Continue
          </Button>
        )}
      </div>

      {commandError && (
        <Alert variant="destructive" data-testid={`${testId}-error`}>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{getApiErrorMessage(commandError, "The result could not be read. Refresh the page to try again.")}</AlertDescription>
        </Alert>
      )}
      {currentCommand && (
        <div className="rounded-md border p-3 space-y-2" data-testid={`${testId}-status`}>
          <div className={`flex flex-wrap items-center gap-2 text-sm font-medium ${stateTone(currentCommand.state)}`}>
            {["succeeded", "completed", "complete"].includes(currentCommand.state.toLowerCase())
              ? <CheckCircle2 className="h-4 w-4" />
              : active
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <AlertCircle className="h-4 w-4" />}
            <span>{["succeeded", "completed", "complete"].includes(currentCommand.state.toLowerCase())
              ? "Finished"
              : ["failed", "error", "blocked", "needs_identity_backfill", "cancelled", "canceled"].includes(currentCommand.state.toLowerCase())
                ? (currentCommand.state.toLowerCase() === "blocked" ? "Blocked" : "Did not finish")
                : active ? "Working" : "Not known"}</span>
          </div>
          <p className="text-sm">{currentCommand.processed ?? "—"} checked, {currentCommand.matched ?? "—"} matched, {currentCommand.notFound ?? "—"} not found, {currentCommand.skipped ?? "—"} skipped, {currentCommand.errors ?? "—"} failed.</p>
          {currentCommand.lastError && (
            <div className="text-sm text-destructive" data-testid={`${testId}-last-error`}>
              {getApiErrorMessage(new Error(currentCommand.lastError), "The server reported a problem.")}
            </div>
          )}
          <TechnicalSection className="border-0 bg-transparent [&>summary]:px-0">
            <dl className="space-y-1 break-all text-sm text-muted-foreground">
              <div>Run: {currentCommand.runId} ({currentCommand.state})</div>
              {currentCommand.kind && <div>Kind: {currentCommand.kind}</div>}
              <div>Position: {currentCommand.cursor ?? "not recorded"}, {currentCommand.watermark ?? "not recorded"}</div>
              <div>Last sign of life: {formatBusinessDateTime(currentCommand.heartbeatAt, { empty: "not recorded" })}</div>
              {currentCommand.lastError && <div>Server message: {currentCommand.lastError}</div>}
              {contactIdRequired && <div>GoHighLevel contact ID: {currentCommand.ghlContactId ?? "not recorded"}. Field result: {(currentCommand.actualFieldResult ?? currentCommand.fieldProjection) == null ? "not recorded" : JSON.stringify(currentCommand.actualFieldResult ?? currentCommand.fieldProjection)}</div>}
            </dl>
          </TechnicalSection>
          {commandStatusQuery.isError && <p className="text-xs text-destructive">The latest result could not be read. What you see may be out of date.</p>}
        </div>
      )}
    </section>
  );
}