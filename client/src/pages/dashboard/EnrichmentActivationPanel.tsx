import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ReadProblem } from "@/components/crm/ReadAge";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SubsystemStatus {
  key: string;
  label: string;
  status: "active" | "inactive" | "pending";
  detail: string;
}

interface ActivationStatus {
  subsystems: SubsystemStatus[];
  canary: {
    completed: boolean;
    lastCompletedAt: string | null;
  };
}

interface CanaryResult {
  entityId: number;
  entityName: string;
  outcome: string;
  contactId?: number;
  recordClass?: string;
  vertical?: string;
  error?: string;
}

interface CanaryResponse {
  candidateCount: number;
  promoted: number;
  productionClassified: number;
  withVertical: number;
  summary: Record<string, number>;
  results: CanaryResult[];
  recommendation: string;
}

interface ContactEnrichProgress {
  status: "idle" | "running" | "complete" | "blocked" | "failed";
  total?: number;
  processed?: number;
  emailsFound?: number;
  phonesFound?: number;
  websitesFound?: number;
  errors?: number;
  backlogRemaining: number;
  gatewayBlocked?: boolean;
  startedAt?: string;
  completedAt?: string;
  lastUpdate?: string;
  error?: string;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

/** What each part does, in the words an owner would use. The server's own label and detail go in the closed technical section. */
const PART_WORDS: Record<string, { name: string; does: string }> = {
  sunbiz_enrichment_enabled: { name: "Florida state filings", does: "Turns new state filings into prospects on its own." },
  orchestrator_enabled: { name: "Background scheduler", does: "Runs the regular background jobs." },
  legacy_outreach_enabled: { name: "Older outreach engine", does: "The earlier sending system." },
  cro03_transport: { name: "Outside lookup services", does: "Lets the CRM call paid services that find business details." },
  serper_gateway: { name: "Web search", does: "Finds emails, phones and websites by searching the web. Each search costs money." },
  zerobounce: { name: "Email address checks", does: "Checks that an address works before it is used." },
  vertical_resolver: { name: "Industry matching", does: "Fills in the industry of a state filing." },
  auto_convert: { name: "State filings to prospects", does: "Moved at least one filing across in the last 7 days." },
  classification: { name: "Real or test record", does: "Marks imported contacts as real, not test, records." },
  contact_backlog_enrichment: { name: "Filling in missing contact details", does: "Looks up contacts with no email, phone or website, a few every 10 minutes." },
};
const PART_STATUS: Record<SubsystemStatus["status"], string> = { active: "On", inactive: "Off", pending: "Not seen working yet" };

function Numbers({ items }: { items: { label: string; value: number | null }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{value === null ? "—" : value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}

// Existing-contact backlog enrichment card (task #1943) — surfaces the same
// progress data enrichContactBatch() already writes to system_settings, plus
// a manual "run now" trigger for admins who don't want to wait for the
// recurring queue-manager tick.
function ContactBacklogEnrichmentCard({ lookupsOn }: { lookupsOn: boolean }) {
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);

  const { data: progress, error, isLoading, refetch, isFetching } = useQuery<ContactEnrichProgress>({
    queryKey: ["/api/contacts/enrich-progress"],
    refetchInterval: (query) => (query.state.data?.status === "running" ? 5_000 : 30_000),
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/contacts/enrich-batch", { limit: 100 });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts/enrich-progress"] });
      toast({
        title: data.total ? "Lookup started" : "Nothing to look up",
        description: data.total ? `Looking up ${plural(data.total, "contact")}.` : "No contact is missing an email, phone or website.",
      });
    },
    onError: (err: Error) => {
      toast({ title: "Lookup not started", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const status = progress?.status ?? "idle";
  const isRunning = status === "running";
  // Counts from a run only exist once there has been a run; before that they are not zero, they are unknown.
  const lastRun = (value: number | undefined) => (status === "idle" ? null : value ?? null);

  return (
    <Card data-testid="card-contact-lookup">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Fill in missing contact details</CardTitle>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className="mr-1 h-4 w-4" />
            Refresh
          </Button>
        </div>
        <CardDescription>Searches the web for contacts with no email, phone or website. Each search costs money.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!progress ? (
          isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading…</p> : <ReadProblem error={error} subject="The lookup progress" onRetry={() => void refetch()} testId="contact-lookup-problem" />
        ) : (
          <>
            {isRunning && <p role="status" className="text-sm">Looking up now: {progress.processed ?? 0} of {progress.total ?? 0} done.</p>}
            {status === "failed" && <p role="alert" className="text-sm text-destructive">The last run failed. Nothing more was looked up.</p>}
            {status === "blocked" && <p className="text-sm">The last run stopped early because web search was off. The contacts it did not reach are still waiting.</p>}
            <Numbers items={[
              { label: "Still missing details", value: progress.backlogRemaining },
              { label: "Looked up, last run", value: lastRun(progress.processed) },
              { label: "Emails found", value: lastRun(progress.emailsFound) },
              { label: "Phones found", value: lastRun(progress.phonesFound) },
              { label: "Websites found", value: lastRun(progress.websitesFound) },
            ]} />
            {(progress.errors ?? 0) > 0 && <p className="text-sm text-destructive">{plural(progress.errors ?? 0, "contact")} could not be looked up in the last run.</p>}
            {progress.lastUpdate && <p className="text-xs text-muted-foreground">Last run {formatBusinessDateTime(progress.lastUpdate)}</p>}
            <TechnicalDetails testId="details-contact-lookup" label="Technical details" text={progress.error} />
          </>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setConfirming(true)} disabled={!lookupsOn || !progress || isRunning || runMutation.isPending} aria-describedby={lookupsOn ? undefined : "contact-lookup-off"} data-testid="button-contact-lookup-run">
            {(isRunning || runMutation.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isRunning ? "Looking up…" : "Look up 100 contacts"}
          </Button>
          {!lookupsOn && <p id="contact-lookup-off" className="text-sm text-muted-foreground">Web search is off, so nothing can be looked up or charged.</p>}
        </div>
        <ConfirmDialog
          open={confirming}
          title="Look up 100 contacts?"
          description="This runs paid web searches for up to 100 contacts. It contacts nobody."
          confirmLabel="Look up contacts"
          busy={runMutation.isPending}
          onConfirm={() => runMutation.mutate(undefined, { onSettled: () => setConfirming(false) })}
          onClose={() => setConfirming(false)}
          testId="dialog-contact-lookup"
        />
      </CardContent>
    </Card>
  );
}

// ─── Main Panel ───────────────────────────────────────────────────────────────

export function EnrichmentActivationPanel() {
  const { toast } = useToast();
  const [confirmTrial, setConfirmTrial] = useState(false);

  const { data: status, isLoading, error, refetch, isFetching } = useQuery<ActivationStatus>({
    queryKey: ["/api/admin/enrichment/activation-status"],
    refetchInterval: 60_000,
  });

  const canaryMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/enrichment/canary");
      return res.json() as Promise<CanaryResponse>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/enrichment/activation-status"] });
      toast({ title: "Trial run finished", description: `${plural(data.promoted, "business", "businesses")} added to contacts.` });
    },
    onError: (err: Error) => {
      toast({ title: "Trial run did not pass", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const canaryData = canaryMutation.data;

  if (isLoading) return <p role="status" className="py-8 text-sm text-muted-foreground">Loading…</p>;
  if (!status) return <ReadProblem error={error} subject="The lookup settings" onRetry={() => void refetch()} retrying={isFetching} testId="enrichment-activation-problem" />;

  const isOn = (key: string) => status.subsystems.some((part) => part.key === key && part.status === "active");
  const activeCount = status.subsystems.filter((part) => part.status === "active").length;
  const filingsOn = isOn("sunbiz_enrichment_enabled");

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Finding business details</CardTitle>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className="mr-1 h-4 w-4" />
              Refresh
            </Button>
          </div>
          <CardDescription>{activeCount} of {status.subsystems.length} parts are on. A developer turns them on or off on the server.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {status.subsystems.map((part) => (
              <li key={part.key} className="flex items-start justify-between gap-3 py-3 text-sm" data-testid={`row-enrichment-part-${part.key}`}>
                <span className="min-w-0">
                  <span className="block font-medium">{PART_WORDS[part.key]?.name ?? plainLabel(part.key)}</span>
                  <span className="block text-xs text-muted-foreground">{PART_WORDS[part.key]?.does}</span>
                </span>
                <Badge variant={part.status === "active" ? "secondary" : "outline"} className="shrink-0">{PART_STATUS[part.status] ?? plainLabel(part.status)}</Badge>
              </li>
            ))}
          </ul>
          <TechnicalDetails testId="details-enrichment-parts" label="Technical details" text={[
            ...status.subsystems.map((part) => `${part.label}: ${part.detail}`),
            "Outside lookup services are switched by CRO03_PROVIDER_TRANSPORT_ENABLED after the signed approval run (scripts/cro03d-run-ceremony.ts). Turning it on starts real provider spend at once.",
          ].join("\n")} />
        </CardContent>
      </Card>

      <ContactBacklogEnrichmentCard lookupsOn={isOn("contact_backlog_enrichment")} />

      <Card data-testid="card-enrichment-trial">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Trial run with 20 businesses</CardTitle>
          <CardDescription>Turns 20 state filings into contacts and checks that each has an industry and counts as a real record. Do this before turning on outside lookup services.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {status.canary.completed ? `Last passed ${status.canary.lastCompletedAt ? formatBusinessDateTime(status.canary.lastCompletedAt) : "on a date that was not recorded"}.` : "It has not passed yet."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => setConfirmTrial(true)} disabled={!filingsOn || canaryMutation.isPending} variant="outline" aria-describedby={filingsOn ? undefined : "enrichment-trial-off"} data-testid="button-enrichment-trial">
              {canaryMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {canaryMutation.isPending ? "Running…" : "Start the trial run"}
            </Button>
            {!filingsOn && <p id="enrichment-trial-off" className="text-sm text-muted-foreground">Florida state filings are off, so a trial cannot run.</p>}
          </div>
          <ConfirmDialog
            open={confirmTrial}
            title="Start the trial run?"
            description="This adds up to 20 businesses to your contacts. It sends nothing."
            confirmLabel="Start the trial run"
            busy={canaryMutation.isPending}
            onConfirm={() => canaryMutation.mutate(undefined, { onSettled: () => setConfirmTrial(false) })}
            onClose={() => setConfirmTrial(false)}
            testId="dialog-enrichment-trial"
          />

          {canaryData && (
            <div className="space-y-3 rounded-md border p-4">
              <Numbers items={[
                { label: "Businesses tried", value: canaryData.candidateCount },
                { label: "Added to contacts", value: canaryData.promoted },
                { label: "Count as real records", value: canaryData.productionClassified },
                { label: "Have an industry", value: canaryData.withVertical },
              ]} />
              <ul className="max-h-60 divide-y overflow-y-auto text-sm">
                {canaryData.results.map((r) => (
                  <li key={r.entityId} className="py-2">
                    <span className="block font-medium">{r.entityName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {r.outcome === "promoted" ? "Added to contacts" : plainLabel(r.outcome)}. Industry: {r.vertical ? plainLabel(r.vertical) : "Not recorded"}.
                    </span>
                  </li>
                ))}
              </ul>
              <TechnicalDetails testId="details-enrichment-trial" label="Technical details" text={canaryData.recommendation} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
