import { plainLabel } from "@/lib/plain-label";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Mail, AlertTriangle } from "lucide-react";
import { formatRate } from "@shared/rate-evidence";

export interface IdentityHealthData {
  id: number;
  label: string;
  domain: string;
  emailAddress: string;
  isActive: boolean;
  warmupStatus: string;
  dailyLimit: number;
  sentToday: number;
  healthScore: number | null;
  // null = no sends in the 7-day window, so there is no evidence for a rate (not 0%).
  bounceRate: number | null;
  replyRate: number | null;
  complaintRate: number | null;
  openRate: number | null;
  weekSent: number;
  evidence?: { basis: string; denominator: number; sufficient: boolean };
  alert: string | null;
}

export interface IdentityHealthViewProps {
  data?: IdentityHealthData[] | null;
  error?: Error | null;
  isLoading?: boolean;
  onRetry?: () => void;
}

/** Pure view: loading, denied, unavailable and a successful empty list are four different states. */
export function IdentityHealthView({ data, error, isLoading, onRetry }: IdentityHealthViewProps) {
  if (isLoading && !data && !error) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  const denied = !!error && /^(401|403)\b/.test(error.message);
  const identities = data || [];

  return (
    <Card data-testid="card-identity-health">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="w-5 h-5" />
          Health of the inboxes we send from
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error && !data ? (
          <div className="text-center py-8 text-muted-foreground space-y-3" data-testid={denied ? "identity-health-denied" : "identity-health-unavailable"}>
            <p>{denied ? "You do not have permission to see inbox health. Ask an administrator." : "Inbox health could not be loaded, so we do not know how the inboxes are doing."}</p>
            {!denied && onRetry && <Button variant="outline" size="sm" onClick={onRetry} data-testid="button-identity-health-retry">Try again</Button>}
          </div>
        ) : identities.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground" data-testid="identity-health-empty">
            No sending inboxes yet. Add one under Deliverability.
          </div>
        ) : (
          <div className="space-y-3">
            {identities.map((identity) => (
              <div key={identity.id} className="flex flex-col gap-3 rounded-lg bg-muted/50 p-4 lg:flex-row lg:items-center lg:justify-between" data-testid={`identity-${identity.id}`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{identity.label}</span>
                    <Badge variant={identity.isActive ? "secondary" : "outline"} className="text-xs">
                      {plainLabel(identity.warmupStatus)}
                    </Badge>
                    {identity.alert && (
                      <Badge variant="destructive" className="text-xs">
                        <AlertTriangle className="w-3 h-3 mr-1" />
                        {identity.alert}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">{identity.emailAddress}</div>
                  {identity.evidence && !identity.evidence.sufficient && (
                    <div className="text-xs text-muted-foreground mt-1" data-testid={`identity-${identity.id}-no-evidence`}>
                      Nothing sent in the last 7 days, so there are no bounce, reply or open rates (n/a).
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                  <div className="text-center">
                    <div className={`font-medium ${identity.healthScore == null ? "text-muted-foreground" : identity.healthScore >= 80 ? "text-green-700 dark:text-green-400" : identity.healthScore >= 50 ? "text-amber-700 dark:text-amber-300" : "text-destructive"}`}>
                      {identity.healthScore != null ? `${identity.healthScore}%` : "Not known"}
                    </div>
                    <div className="text-xs text-muted-foreground">Health</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{identity.sentToday} of {identity.dailyLimit}</div>
                    <div className="text-xs text-muted-foreground">Sent today</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{formatRate(identity.bounceRate)}</div>
                    <div className="text-xs text-muted-foreground">Bounced</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{formatRate(identity.replyRate)}</div>
                    <div className="text-xs text-muted-foreground">Replied</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{formatRate(identity.openRate)}</div>
                    <div className="text-xs text-muted-foreground">Opened</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function IdentityHealthDashboard() {
  const { data, error, isLoading, refetch } = useQuery<IdentityHealthData[]>({
    queryKey: ["/api/sdr/identity-health"],
  });
  return <IdentityHealthView data={data} error={error as Error | null} isLoading={isLoading} onRetry={() => { void refetch(); }} />;
}
