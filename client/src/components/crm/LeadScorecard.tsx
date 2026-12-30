import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDurationMinutes, plural } from "@shared/crm-format";
import { LEAD_DEFINITION, SCORECARD_STEPS, type LeadScorecard as Scorecard } from "@shared/lead-scorecard";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";

const PERIODS = { 30: "Last 30 days", 90: "Last 90 days", 365: "Last 12 months" } as const;

/** From request to first settlement, one line for each step. A step nobody records says so instead of showing zero. */
export function LeadScorecard() {
  const [days, setDays] = useState<keyof typeof PERIODS>(90);
  const { data, isLoading, isError, refetch } = useQuery<Scorecard>({
    queryKey: ["/api/analytics/lead-scorecard", days],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/analytics/lead-scorecard?days=${days}`, undefined, undefined, signal)).json(),
  });
  return (
    <Card data-testid="lead-scorecard">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
        <CardTitle className="text-base">Lead scorecard</CardTitle>
        <select aria-label="Leads that came in" className="h-11 rounded-md border bg-card px-3 text-base lg:h-9 lg:text-sm" value={days} data-testid="lead-scorecard-period"
          onChange={event => setDays(Number(event.target.value) as keyof typeof PERIODS)}>{Object.entries(PERIODS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </CardHeader>
      <CardContent className="text-sm">
        {isLoading ? <CrmDataState state="loading" message="Loading the scorecard…" />
          : isError || !data ? <CrmDataState state="unavailable" message="The scorecard could not be loaded." onRetry={() => void refetch()} />
          : <>
            <p className="mb-2" data-testid="lead-scorecard-total"><span className="text-2xl font-bold tabular-nums">{data.leads.toLocaleString("en-US")}</span> {data.leads === 1 ? "lead" : "leads"}</p>
            <table className="w-full">
              <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="px-3 py-2 font-normal">Step</th><th scope="col" className="px-3 py-2 text-right font-normal">Leads</th><th scope="col" className="px-3 py-2 text-right font-normal">Usual time</th></tr></thead>
              <tbody className="divide-y">{data.steps.map(step => (
                <tr key={step.key} data-testid={`scorecard-${step.key}`}>
                  <th scope="row" className="!bg-transparent px-3 py-2.5 text-left font-medium">{SCORECARD_STEPS[step.key]}</th>
                  {step.count === null ? <><td className="px-3 py-2.5 text-right text-muted-foreground">Not recorded</td><td /></> : <>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{step.count.toLocaleString("en-US")}</td>
                    <td className="px-3 py-2.5 text-right text-muted-foreground">{step.medianMinutes !== null ? formatDurationMinutes(step.medianMinutes) : step.count ? "Date not recorded" : ""}</td></>}
                </tr>))}</tbody>
            </table>
            {data.appointmentsWithoutResult > 0 && <p className="mt-3">{plural(data.appointmentsWithoutResult, "lead")} had a call time pass with no result marked in the calendar.</p>}
            <p className="mt-3 max-w-[75ch] text-muted-foreground">{LEAD_DEFINITION} The usual time is the middle one, counted from the request.</p>
          </>}
      </CardContent>
    </Card>
  );
}
