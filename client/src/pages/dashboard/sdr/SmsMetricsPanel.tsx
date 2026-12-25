import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Smartphone } from "lucide-react";

export function SmsMetricsPanel() {
  const { data, isLoading, isError, error, refetch } = useQuery<{
    smsEnabled: boolean;
    today: { total: number; sent: number; failed: number; replied: number; replyRate: number };
  }>({
    queryKey: ["/api/sdr/sms-metrics"],
  });

  if (isLoading) return <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" role="status"><Loader2 className="w-6 h-6 animate-spin" aria-hidden />Loading…</div>;
  if (isError) return <ReadProblem error={error} subject="Text message numbers" onRetry={() => void refetch()} testId="sdr-texts-problem" />;

  if (!data?.smsEnabled) {
    return (
      <Card data-testid="card-sms-disabled">
        <CardContent className="p-6 text-center">
          <Smartphone className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
          <div className="font-medium text-muted-foreground">Text messages are off</div>
          <div className="text-xs text-muted-foreground mt-1">No texts are sent. An administrator turns this on in the server settings.</div>
        </CardContent>
      </Card>
    );
  }

  const stats = data.today;
  return (
    <div className="space-y-4" data-testid="panel-sms-metrics">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card data-testid="card-sms-total">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Tried</div>
            <div className="text-xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-sms-sent">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Sent</div>
            <div className="text-xl font-bold">{stats.sent}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-sms-failed">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Failed</div>
            <div className="text-xl font-bold">{stats.failed}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-sms-replied">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Replied</div>
            <div className="text-xl font-bold">{stats.replied}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-sms-reply-rate">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground mb-1">Reply rate</div>
            <div className="text-xl font-bold">{stats.sent > 0 ? `${stats.replyRate}%` : "—"}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
