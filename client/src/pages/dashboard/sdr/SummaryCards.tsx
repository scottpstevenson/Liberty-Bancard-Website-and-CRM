import { countText } from "@/lib/plain-label";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Users, Target, MessageSquare, Calendar, FileText, Send, TrendingUp, UserCheck } from "lucide-react";

interface SdrSummaryData {
  newToday: number;
  qualifiedToday: number;
  contactedToday: number;
  repliedToday: number;
  meetingsToday: number;
  statementsToday: number;
  proposalsToday: number;
  totalMerchants: number;
  closedWonToday: number;
  humanOwnedCount: number;
}

export function SummaryCards() {
  const { data, isLoading, isError, error, refetch } = useQuery<SdrSummaryData>({
    queryKey: ["/api/sdr/dashboard/summary"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="The lead summary" onRetry={() => void refetch()} testId="sdr-summary-problem" />;

  const cards = [
    { label: "New today", value: data?.newToday, icon: Users },
    { label: "Qualified", value: data?.qualifiedToday, icon: Target },
    { label: "Contacted", value: data?.contactedToday, icon: Send },
    { label: "Replied", value: data?.repliedToday, icon: MessageSquare },
    { label: "Meetings set", value: data?.meetingsToday, icon: Calendar },
    { label: "Statements", value: data?.statementsToday, icon: FileText },
    { label: "Proposals", value: data?.proposalsToday, icon: FileText },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Today so far.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} data-testid={`card-sdr-${card.label.toLowerCase().replace(/\s+/g, "-")}`}>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="text-xs text-muted-foreground">{card.label}</span>
                </div>
                <div className="text-2xl font-bold" data-testid={`value-sdr-${card.label.toLowerCase().replace(/\s+/g, "-")}`}>
                  {countText(card.value)}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card data-testid="card-sdr-total-merchants">
          <CardContent className="p-4 flex items-center gap-3">
            <Users className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">All businesses</div>
              <div className="text-xl font-bold">{countText(data?.totalMerchants)}</div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-sdr-closed-won">
          <CardContent className="p-4 flex items-center gap-3">
            <TrendingUp className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Won today</div>
              <div className="text-xl font-bold">{countText(data?.closedWonToday)}</div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-sdr-human-owned">
          <CardContent className="p-4 flex items-center gap-3">
            <UserCheck className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Leads a person is handling</div>
              <div className="text-xl font-bold">{countText(data?.humanOwnedCount)}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
