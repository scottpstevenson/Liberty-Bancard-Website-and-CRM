import { leadNextStep } from "@/lib/lead-next-step";
import { formatBusinessDate } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import type { SourceQualityData } from "./types";

interface WeeklyKpiData {
  period: { start: string; end: string };
  topFunnel: { leadsFound: number; leadsEnriched: number; enrichmentRate: number; hotCreated: number; warmCreated: number };
  outreach: { emailsSent: number; smsSent: number; callsMade: number; replies: number; replyRate: number; meetingsBooked: number };
  midFunnel: { statementsReceived: number; proposalsSent: number };
  bottomFunnel: { closedWon: number; closedLost: number; winRate: number };
  verticalPerformance: { vertical: string; leads: number; replies: number; meetings: number; closedWon: number }[];
  sourceQuality: SourceQualityData[];
  identityHealth: { label: string; domain: string; healthScore: number; alert: string | null }[];
  expansionSuggestions: { reason: string }[];
}

export function WeeklyKpiReport() {
  const { data, isLoading, isError, error, refetch } = useQuery<WeeklyKpiData>({
    queryKey: ["/api/sdr/weekly-kpi"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="The weekly report" onRetry={() => void refetch()} testId="sdr-weekly-problem" />;

  if (!data) return null;

  // A rate needs something to measure: nothing counted shows the count alone, not 0%.
  const withRate = (count: number, rate: number, of: number) => (of > 0 ? `${count} (${rate}%)` : String(count));
  const sections = [
    { id: "top-of-funnel", title: "New leads", items: [
      { label: "Leads found", value: data.topFunnel.leadsFound },
      { label: "Details found", value: withRate(data.topFunnel.leadsEnriched, data.topFunnel.enrichmentRate, data.topFunnel.leadsFound) },
      { label: `New leads to ${leadNextStep("hot").toLowerCase()}`, value: data.topFunnel.hotCreated },
      { label: `New leads to ${leadNextStep("warm").toLowerCase()}`, value: data.topFunnel.warmCreated },
    ]},
    { id: "outreach", title: "Outreach", items: [
      { label: "Emails sent", value: data.outreach.emailsSent },
      { label: "Texts sent", value: data.outreach.smsSent },
      { label: "Calls made", value: data.outreach.callsMade },
      { label: "Replies", value: withRate(data.outreach.replies, data.outreach.replyRate, data.outreach.emailsSent + data.outreach.smsSent + data.outreach.callsMade) },
      { label: "Meetings booked", value: data.outreach.meetingsBooked },
    ]},
    { id: "mid-funnel", title: "Statements and proposals", items: [
      { label: "Statements received", value: data.midFunnel.statementsReceived },
      { label: "Proposals sent", value: data.midFunnel.proposalsSent },
    ]},
    { id: "bottom-funnel", title: "Results", items: [
      { label: "Won", value: data.bottomFunnel.closedWon },
      { label: "Lost", value: data.bottomFunnel.closedLost },
      { label: "Win rate", value: data.bottomFunnel.closedWon + data.bottomFunnel.closedLost > 0 ? `${data.bottomFunnel.winRate}%` : "—" },
    ]},
  ];

  return (
    <div className="space-y-4" data-testid="section-weekly-kpi">
      <div className="text-sm text-muted-foreground" data-testid="text-kpi-period">
        {formatBusinessDate(`${data.period.start}T12:00:00Z`)} to {formatBusinessDate(`${data.period.end}T12:00:00Z`)}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {sections.map((section) => (
          <Card key={section.title} data-testid={`card-kpi-${section.id}`}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {section.items.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="font-medium">{item.value}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {data.verticalPerformance.length > 0 && (
        <Card data-testid="card-kpi-verticals">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Results by industry</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 px-3 font-medium">Industry</th>
                    <th className="text-right py-2 px-3 font-medium">Leads</th>
                    <th className="text-right py-2 px-3 font-medium">Replies</th>
                    <th className="text-right py-2 px-3 font-medium">Meetings</th>
                    <th className="text-right py-2 px-3 font-medium">Won</th>
                  </tr>
                </thead>
                <tbody>
                  {data.verticalPerformance.map((v) => (
                    <tr key={v.vertical} className="border-b border-muted" data-testid={`kpi-vertical-${v.vertical}`}>
                      <td className="py-2 px-3">{plainLabel(v.vertical)}</td>
                      <td className="text-right py-2 px-3">{v.leads}</td>
                      <td className="text-right py-2 px-3">{v.replies}</td>
                      <td className="text-right py-2 px-3">{v.meetings}</td>
                      <td className="text-right py-2 px-3 font-medium">{v.closedWon}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
