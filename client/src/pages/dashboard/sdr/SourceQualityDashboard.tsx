import { leadSourceLabel } from "@/lib/outreach-labels";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, BarChart3 } from "lucide-react";
import type { SourceQualityData } from "./types";

export function SourceQualityDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery<SourceQualityData[]>({
    queryKey: ["/api/sdr/source-quality"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="Lead sources" onRetry={() => void refetch()} testId="sdr-sources-problem" />;

  const sources = data || [];

  return (
    <Card data-testid="card-source-quality">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="w-5 h-5" />
          Results by lead source, last 30 days
        </CardTitle>
      </CardHeader>
      <CardContent>
        {sources.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No results yet. They appear once leads from a source have been contacted.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-source-quality">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 px-3 font-medium">Source</th>
                  <th className="text-right py-2 px-3 font-medium">Leads</th>
                  <th className="text-right py-2 px-3 font-medium">Details found</th>
                  <th className="text-right py-2 px-3 font-medium">Replied</th>
                  <th className="text-right py-2 px-3 font-medium">Met</th>
                  <th className="text-right py-2 px-3 font-medium">Sent a statement</th>
                  <th className="text-right py-2 px-3 font-medium">Won</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((src) => (
                  <tr key={src.sourceType} className="border-b border-muted" data-testid={`row-source-${src.sourceType}`}>
                    <td className="py-2 px-3 font-medium">{leadSourceLabel(src.sourceType)}</td>
                    <td className="text-right py-2 px-3">{src.totalLeads}</td>
                    <td className="text-right py-2 px-3">{src.enrichmentRate}%</td>
                    <td className="text-right py-2 px-3">{src.replyRate}%</td>
                    <td className="text-right py-2 px-3">{src.meetingRate}%</td>
                    <td className="text-right py-2 px-3">{src.statementRate}%</td>
                    <td className="text-right py-2 px-3">
                      <span className={"font-medium"}>{src.closeRate}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
