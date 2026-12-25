import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { formatBusinessDateTime } from "@shared/business-time";
import { readNpsStats, readNpsRecords } from "@/lib/nps-observation-reader";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { formatBusinessDate } from "@shared/crm-format";
import { Link } from "wouter";

function ScoreBar({ label, count, total, color }: { label: string; count: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{count} <span className="text-muted-foreground text-xs">({pct}%)</span></span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={`h-full ${color} transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function NpsDashboard() {
  const { data: stats, isLoading: statsLoading, isError:statsError, refetch:retryStats } = useQuery({
    queryKey: ["/api/nps/stats"],
    queryFn: ({signal}) => readNpsStats(signal),
  });

  const { data: responses = [], isLoading: responsesLoading, isError:responsesError, refetch:retryResponses } = useQuery({
    queryKey: ["/api/nps"],
    queryFn: ({signal}) => readNpsRecords(signal),
  });

  const recentSubmitted = responses.filter(r => r.submittedAt)
    .sort((a, b) => new Date(b.submittedAt!).getTime() - new Date(a.submittedAt!).getTime()).slice(0, 10);

  const getScoreCategory = (score: number | null) => {
    if (score === null || score < 0 || score > 10) return { label: "No score", variant: "secondary" as const };
    if (score >= 9) return { label: "Happy", variant: "default" as const };
    if (score >= 7) return { label: "Neutral", variant: "secondary" as const };
    return { label: "Unhappy", variant: "destructive" as const };
  };

  return (
    <div className="space-y-4" data-testid="nps-dashboard-page">
      <PageHeader
        title="Merchant survey scores"
        subtitle="How likely merchants are to recommend Liberty, from 0 to 10."
      />

      {statsError && <CrmDataState state="unavailable" message="The survey score could not be loaded." onRetry={()=>void retryStats()}/>}
      {statsLoading && <p role="status">Loading survey scores…</p>}
      {!statsError && !statsLoading && stats && <>
      <p className="text-sm text-muted-foreground">Based on {stats.scored} scored {stats.scored === 1 ? "response" : "responses"} up to {formatBusinessDateTime(stats.metadata.asOf)}. A merchant who answered twice is counted twice.{stats.invalidSubmitted > 0 && ` ${stats.invalidSubmitted} ${stats.invalidSubmitted === 1 ? "response has" : "responses have"} no valid score and ${stats.invalidSubmitted === 1 ? "is" : "are"} left out.`}</p>

      <MerchantStatLine label="Survey totals" items={[
        { label: "recommendation score (−100 to +100)", value: stats.npsScore ?? "No score yet", testId: "text-nps-score", itemTestId: "card-nps-score" },
        { label: "average out of 10", value: stats.avgScore ?? "—", testId: "text-avg-score", itemTestId: "card-avg-score" },
        { label: `of ${stats.total} surveys answered`, value: stats.submitted, testId: "text-submitted", itemTestId: "card-submitted" },
        { label: "scored 9 or 10", value: stats.promoters, testId: "text-promoters", itemTestId: "card-promoters" },
      ]} />

      </>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {!statsError && !statsLoading && stats && <Card data-testid="card-score-breakdown">
          <CardHeader>
            <CardTitle className="text-base">Scores</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ScoreBar label="Happy (9 or 10)" count={stats.promoters} total={stats.scored} color="bg-green-500" />
            <ScoreBar label="Neutral (7 or 8)" count={stats.passives} total={stats.scored} color="bg-amber-400" />
            <ScoreBar label="Unhappy (0 to 6)" count={stats.detractors} total={stats.scored} color="bg-red-500" />
          </CardContent>
        </Card>}

        <Card data-testid="card-recent-responses">
          <CardHeader>
            <CardTitle className="text-base">Recent responses</CardTitle>
          </CardHeader>
          <CardContent>
            {responsesError ? <CrmDataState state="unavailable" message="Recent responses could not be loaded." onRetry={()=>void retryResponses()}/> : responsesLoading ? <p role="status">Loading responses…</p> : recentSubmitted.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No responses yet. Answers appear here after a merchant completes the survey we email them.</p>
            ) : (
              <div className="space-y-3">
                {recentSubmitted.map((r) => {
                  const category = getScoreCategory(r.score);
                  return (
                    <div key={r.id} className="flex items-start gap-3 p-3 rounded-md border" data-testid={`nps-response-${r.id}`}>
                      <div className="shrink-0">
                        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center font-bold text-sm">
                          {r.score ?? "?"}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        {r.merchantName && (r.contactId ? <Link href={`/dashboard/contacts/${r.contactId}`} className="inline-flex min-h-11 items-center break-words font-medium underline-offset-4 hover:underline md:min-h-0">{r.merchantName}</Link> : <p className="font-medium">{r.merchantName}</p>)}
                        <div className="flex items-center gap-2 flex-wrap text-sm">
                          <Badge variant={category.variant} className="text-xs">{category.label}</Badge>
                          <span className="text-muted-foreground">Day {r.dayTrigger} survey</span>
                          {r.submittedAt && (
                            <span className="text-muted-foreground">
                              {formatBusinessDate(r.submittedAt)}
                            </span>
                          )}
                        </div>
                        {r.comment && (
                          <p className="mt-1 break-words text-sm">{r.comment}</p>
                        )}
                        <div className="mt-1 flex flex-wrap gap-3 text-sm text-muted-foreground">
                          {r.reviewRequestQueued && <span>Review requested</span>}
                          {r.healthAlertCreated && <span>Alert raised</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
