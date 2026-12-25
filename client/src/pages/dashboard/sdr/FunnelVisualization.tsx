import { sdrStageLabel } from "./labels";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, BarChart3 } from "lucide-react";

interface FunnelStageData {
  stage: string;
  count: number;
}

export function FunnelVisualization() {
  const { data, isLoading, isError, error, refetch } = useQuery<FunnelStageData[]>({
    queryKey: ["/api/sdr/dashboard/funnel"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="Lead stages" onRetry={() => void refetch()} testId="sdr-stages-problem" />;

  const stages = data || [];
  const total = stages.reduce((sum, s) => sum + s.count, 0);
  const maxCount = Math.max(...stages.map(s => s.count), 1);

  return (
    <Card data-testid="card-sdr-funnel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="w-5 h-5" />
          Leads by stage
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">Where each lead is now, and its share of all leads.</p>
        {stages.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No leads yet. They appear here as they move from one stage to the next.
          </div>
        ) : (
          <div className="space-y-2">
            {stages.map((stage) => (
              <div key={stage.stage} className="flex items-center gap-3" data-testid={`funnel-stage-${stage.stage}`}>
                <div className="w-28 text-sm text-muted-foreground sm:w-44">{sdrStageLabel(stage.stage)}</div>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max((stage.count / maxCount) * 100, 2)}%` }} />
                </div>
                <div className="w-20 text-right text-sm">
                  <span className="font-medium">{stage.count}</span>
                  <span className="ml-1 text-xs text-muted-foreground">({Math.round((stage.count / Math.max(total, 1)) * 100)}%)</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
