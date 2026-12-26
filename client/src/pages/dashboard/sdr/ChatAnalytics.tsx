import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, MessageSquare, MessageCircle, UserCheck, Calendar, ArrowRightLeft, Bot } from "lucide-react";

interface ChatAnalyticsData {
  chatsInitiated: number;
  chatMessages: number;
  chatLeadsCaptured: number;
  chatBookings: number;
  chatHandoffs: number;
  handoffRate: number;
}

export function ChatAnalytics() {
  const { data, isLoading, isError, error, refetch } = useQuery<ChatAnalyticsData>({
    queryKey: ["/api/sdr/dashboard/chat-analytics"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="Website chat numbers" onRetry={() => void refetch()} testId="sdr-chat-problem" />;

  const metrics = [
    { id: "chats-initiated", label: "Chats started", value: data?.chatsInitiated || 0, icon: MessageSquare },
    { id: "messages", label: "Messages", value: data?.chatMessages || 0, icon: MessageCircle },
    { id: "leads-captured", label: "Leads captured", value: data?.chatLeadsCaptured || 0, icon: UserCheck },
    { id: "bookings", label: "Bookings", value: data?.chatBookings || 0, icon: Calendar },
    { id: "handoffs", label: "Passed to a person", value: data?.chatHandoffs || 0, icon: ArrowRightLeft },
  ];

  return (
    <Card data-testid="card-sdr-chat-analytics">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bot className="w-5 h-5" />
          Website chat today
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div key={metric.label} className="p-4 bg-muted/50 rounded-lg" data-testid={`chat-metric-${metric.id}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="text-sm font-medium">{metric.label}</span>
                </div>
                <div className="text-2xl font-bold">{metric.value}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex items-center gap-4 text-sm">
          <div className="flex items-center gap-1">
            <span className="text-muted-foreground">Share passed to a person:</span>
            <span className="font-medium" data-testid="text-chat-handoff-rate">{(data?.chatsInitiated || 0) > 0 ? `${data?.handoffRate ?? 0}%` : "—"}</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-muted-foreground">Share that became a lead:</span>
            <span className="font-medium" data-testid="text-chat-conversion">
              {(data?.chatsInitiated || 0) > 0
                ? `${Math.round(((data?.chatLeadsCaptured || 0) / (data?.chatsInitiated || 1)) * 100)}%`
                : "—"}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
