import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { knownCount } from "@/lib/outreach-labels";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { Link as DashboardLink } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { NamedDisclosure } from "@/components/crm/CountContractCard";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { apiRequest, queryClient } from "@/lib/queryClient";

const PROVIDERS: Record<string, string> = { serper: "Serper", outscraper: "Outscraper", apollo: "Apollo", openai: "OpenAI", zerobounce: "ZeroBounce", clearbit: "Clearbit" };

function Facts({ items }: { items: Array<readonly [string, unknown]> }) {
  return (
    <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col justify-between rounded border p-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-base font-semibold">{knownCount(value)}</dd></div>
      ))}
    </dl>
  );
}

/**
 * Current Program Health location of the paid-provider control state and the emergency stop.
 * The stop calls the live, admin-gated POST /api/lead-ops/pilot/emergency-stop-paid; the route and its behavior are
 * unchanged by the pilot-history retirement. Nothing here calls a retired entrance. Never click it in production
 * tests: it disables provider controls, ZeroBounce auto-run and CRO-08A recurrence.
 */
export function PaidProviderControlsPanel() {
  const { toast } = useToast();
  const errToast = (err: unknown) => {
    toast({ title: "Paid lookups may still be on. Try the emergency stop again.", description: humanErrorMessage(err), variant: "destructive" });
  };

  const statusOverviewQuery = useQuery<any>({
    queryKey: ["/api/lead-ops/pilot/status-overview"],
    queryFn: async () => {
      const r = await fetch("/api/lead-ops/pilot/status-overview", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const outscraperBudgetQuery = useQuery<{limitMicros:number;committedMicros:number;remainingMicros:number|null;unknownOperations:number;enrichmentPricingReady:boolean}>({
    queryKey:["/api/outscraper-budget"],staleTime:20_000,refetchInterval:30_000,
  });

  const emergencyStopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/lead-ops/pilot/emergency-stop-paid", { reason: "operator_emergency_stop" });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "All paid lookups stopped",
        description: `${plural(data.providersDisabled ?? 0, "paid service")} switched off. ${(data.inFlightCount ?? 0) > 0 ? `${plural(data.inFlightCount, "lookup")} had already started and need their cost checked.` : "No lookup was part-way through."}`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/pilot/status-overview"] });
    },
    onError: errToast,
  });

  const overview = statusOverviewQuery.data;
  const funnel = overview?.funnel;

  return (
    <div className="space-y-4" data-testid="paid-provider-controls-panel">
    <section className="rounded-lg border bg-card p-4 space-y-2 text-sm" aria-label="Outscraper monthly budget">
      <h3 className="font-semibold">Outscraper budget for the whole CRM</h3>
      {outscraperBudgetQuery.isLoading&&<p role="status">Loading the budget…</p>}
      {outscraperBudgetQuery.isError&&<p role="alert">The budget could not be loaded. New purchases stay blocked until it can be checked.</p>}
      {outscraperBudgetQuery.data&&<>
        <p>${(outscraperBudgetQuery.data.limitMicros/1000000).toFixed(2)} a month at most, counted from the 1st in Eastern time.</p>
        <p>${(outscraperBudgetQuery.data.committedMicros/1000000).toFixed(2)} set aside so far this month; {outscraperBudgetQuery.data.remainingMicros==null?"the amount left is not known":`$${(outscraperBudgetQuery.data.remainingMicros/1000000).toFixed(2)} left`}.</p>
        {outscraperBudgetQuery.data.unknownOperations>0&&<p role="alert">New purchases blocked: {outscraperBudgetQuery.data.unknownOperations} earlier purchases still need their cost confirmed.</p>}
        {!outscraperBudgetQuery.data.enrichmentPricingReady&&<p>Contact lookups cannot be bought until their price is confirmed.</p>}
      </>}
      <p className="text-xs text-muted-foreground">Searches, previews and lookups share this budget. The amount is what has been set aside, not what was billed.</p>
      <DashboardLink className="inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0" href="/dashboard/lead-ops?tab=imports">Change the budget in Lead imports</DashboardLink>
    </section>
    {/* Full telemetry snapshot */}
    <div className="rounded-lg border bg-card p-4 space-y-3">
      <h3 className="font-semibold text-sm">Stop all paid lookups</h3>
      <p className="text-xs text-muted-foreground">
        Switches off every paid service at once, including automatic email checks and scheduled lookups. An administrator has to switch each one back on.
      </p>
      <Button
        size="sm"
        className="min-h-11 md:min-h-9"
        variant="destructive"
        disabled={emergencyStopMutation.isPending}
        onClick={() => emergencyStopMutation.mutate()}
        data-testid="button-paid-provider-emergency-stop"
      >
        <ShieldAlert className="h-3.5 w-3.5 mr-1" />
        Emergency stop
      </Button>
      {statusOverviewQuery.isError && (
        <div className="space-y-1" data-testid="paid-provider-controls-error">
          <p className="text-xs text-red-600" role="status">Provider control state could not be read. The emergency stop remains available.</p>
          <Button size="sm" variant="outline" className="min-h-11" onClick={() => void statusOverviewQuery.refetch()} disabled={statusOverviewQuery.isFetching} data-testid="button-paid-provider-controls-retry">
            {statusOverviewQuery.isFetching ? "Retrying…" : "Retry"}
          </Button>
          <TechnicalDetails testId="paid-provider-controls-technical-details" text={statusOverviewQuery.error instanceof Error ? statusOverviewQuery.error.message : "request failed"} />
        </div>
      )}
      {statusOverviewQuery.isLoading && <p className="text-xs text-muted-foreground" role="status">Loading the paid service status…</p>}
      <NamedDisclosure testId="disclosure-provider-controls" title="Provider controls and state (administrators)"
        summary="Which paid services are on, what they have used, and the counts behind them. For viewing only.">
      {overview && (
        <Facts items={[
          ["Businesses", overview.eligibleCounts?.canonical_businesses],
          ["Businesses not from Florida licenses", overview.eligibleCounts?.canonical_non_dbpr_businesses],
          ["Businesses left out", overview.eligibleCounts?.excluded_businesses],
          ["Free lookups finished", overview.eligibleCounts?.free_enrichment_complete],
          ["On the older lead list", overview.eligibleCounts?.master_leads_count],
        ]} />
      )}
      {funnel && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Lookup progress <span className="text-xs font-normal text-muted-foreground">as of {formatBusinessDateTime(funnel.snapshotAt)}</span></p>
          {funnel.available === false && <p className="text-xs text-amber-800 dark:text-amber-300" role="status">Some of these counts could not be loaded. A dash means not known, not zero.</p>}
          <Facts items={[
            ["Florida registry records (estimate)", funnel.sunbiz_source_rows],
            ["Contacts linked to a business", funnel.contacts_linked_to_business],
            ["Businesses without a website", funnel.canonical_missing_domain],
            ["Free lookups waiting", funnel.free_enrichment_queued],
            ["Businesses ready, on hold", funnel.current?.readyHeldBusinesses],
            ["Contacts with a confirmed business", funnel.current?.verifiedLinkContacts],
            ["Held for an identity check", funnel.identity_quarantined],
            ["Contacts held back from outreach", funnel.contacts_suppressed],
          ]} />
          <p className="text-sm font-medium">Earlier paid lookups</p>
          <Facts items={[
            ["Details found", funnel.paid_discovered_evidence_rows],
            ["Passed the rules", funnel.policy_eligible],
            ["Did not pass", funnel.policy_ineligible],
            ["Held back", funnel.policy_suppressed],
            ["Waiting for a decision", funnel.policy_pending],
            ["Address accepts any name, needs review", funnel.policy_catch_all_review],
            ["Ready, on hold", funnel.ready_held_enrollments],
          ]} />
        </div>
      )}
      {overview && overview.crosswalkOnlyExcluded == null && (
        <p className="text-xs text-muted-foreground" data-testid="crosswalk-excluded-unavailable">Contacts without a confirmed business could not be counted. That is not zero.</p>
      )}
      {overview?.crosswalkOnlyExcluded && (
        <p className="text-sm">
          {knownCount(overview.crosswalkOnlyExcluded.crosswalk_only_excluded_count)} contacts have no confirmed business: {knownCount(overview.crosswalkOnlyExcluded.ambiguous_match_count)} could
          match more than one, and {knownCount(overview.crosswalkOnlyExcluded.insufficient_evidence_count)} have too little to go on. They stay in review.
        </p>
      )}
      {overview?.zbOutcomes?.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Email check results (ZeroBounce)</p>
          <Facts items={overview.zbOutcomes.map((o: any) => [plainLabel(o.email_status), o.cnt])} />
        </div>
      )}
      {overview?.providerControls?.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Paid services</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {overview.providerControls.map((p: any) => {
              const working = p.enabled && p.circuitState === "closed";
              return (
              <div key={p.provider} className="space-y-1 rounded border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{PROVIDERS[p.provider] ?? plainLabel(p.provider)}</span>
                  <span className={`text-xs ${working ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}`}>
                    {working ? "On" : p.enabled ? "Stopped after failures" : "Off"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {p.credentialPresent ? "Account connected" : "Account not connected"}. {knownCount(p.consumedUnits)} credits used, {knownCount(p.reservedUnits)} set aside.{" "}
                  {p.lastCallAt ? `Last used ${formatBusinessDateTime(p.lastCallAt)}.` : "Never used."}
                </p>
                <TechnicalDetails testId="technical-paid-provider-controls-panel-1" label="Technical details" text={[`Failure protection: ${p.circuitState}`, `Price reference: ${p.currentPriceArtifactReference ?? "none"}`, `Last result: ${p.lastOutcome ?? "none"}`,
                  `Purposes: ${(p.authorizedPurposes ?? []).join(", ") || "none"}`, `Callers: ${(p.authorizedCallers ?? []).join(", ") || "none"}`].join("\n")} />
              </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Lookups that started and still need their cost checked: <span className="font-semibold">{knownCount(overview.paidInFlightCount)}</span>
            {overview.paidInFlightSample?.truncated && (
              <span data-testid="in-flight-sample-label"> (the oldest {overview.paidInFlightSample.returned} of {overview.paidInFlightSample.total} are listed)</span>
            )}
          </p>
        </div>
      )}
      {overview?.zeroBounceSafety && (
        <p className="text-sm">
          Automatic email checks are {overview.zeroBounceSafety.autoRunEnabled === true ? "on" : overview.zeroBounceSafety.autoRunEnabled === false ? "off" : "not known"}.{" "}
          {overview.zeroBounceSafety.nextAutomaticRunAt ? `The next one runs ${formatBusinessDateTime(overview.zeroBounceSafety.nextAutomaticRunAt)}.`
            : overview.zeroBounceSafety.autoRunState === "disabled" ? "None is scheduled."
            : "The next run time is not known."}
        </p>
      )}
      <TechnicalDetails testId="technical-paid-provider-controls-panel-2" label="Technical details" text={overview ? [`App version: ${overview.releaseSha ?? "not recorded"}`, `Background jobs: ${overview.backgroundJobProfile ?? "not recorded"}`,
        overview.zeroBounceSafety?.autoRunSchedule && `Automatic check schedule: ${overview.zeroBounceSafety.autoRunSchedule}`].filter(Boolean).join("\n") : null} />
      </NamedDisclosure>
    </div>
    </div>
  );
}
