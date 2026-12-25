import { plural } from "@shared/crm-format";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Target, BarChart3, Cpu, Megaphone, PieChart } from "lucide-react";

interface ProcessorDistItem {
  vendor: string;
  count: number;
}

interface AdDistItem {
  platform: string;
  running: number;
  notRunning: number;
}

interface ConversionByProcessorItem {
  vendor: string;
  total: number;
  converted: number;
  conversionRate: number;
}

interface ProcessorIntelData {
  processorDistribution: ProcessorDistItem[];
  coverage: { total: number; detected: number; coverageRate: number };
  adDistribution: AdDistItem[];
  conversionByProcessor: ConversionByProcessorItem[];
}

export function ProcessorIntelligence() {
  const { data, isLoading, isError, error, refetch } = useQuery<ProcessorIntelData>({
    queryKey: ["/api/sdr/processor-intelligence"],
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="Card processors" onRetry={() => void refetch()} testId="sdr-processors-problem" />;

  const coverage = data?.coverage || { total: 0, detected: 0, coverageRate: 0 };
  const processors = data?.processorDistribution || [];
  const adDist = data?.adDistribution || [];
  const totalProcessorDetections = processors.reduce((sum, p) => sum + p.count, 0);


  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card data-testid="card-processor-coverage">
          <CardContent className="p-4 flex items-center gap-3">
            <PieChart className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Businesses with a processor found</div>
              <div className="text-xl font-bold" data-testid="value-processor-coverage">{coverage.total > 0 ? `${coverage.coverageRate}%` : "—"}</div>
              <div className="text-xs text-muted-foreground">{coverage.detected} of {coverage.total} businesses</div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-processor-detections">
          <CardContent className="p-4 flex items-center gap-3">
            <Cpu className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Processors seen</div>
              <div className="text-xl font-bold" data-testid="value-processor-detections">{totalProcessorDetections}</div>
              <div className="text-xs text-muted-foreground">{plural(processors.length, "different processor")}</div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-ad-signals">
          <CardContent className="p-4 flex items-center gap-3">
            <Megaphone className="w-5 h-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Running ads</div>
              <div className="text-xl font-bold" data-testid="value-ads-running">{adDist.reduce((sum, a) => sum + a.running, 0)}</div>
              <div className="text-xs text-muted-foreground">{plural(adDist.length, "ad platform")}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card data-testid="card-processor-distribution">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="w-4 h-4" />
              Which card processors they use
            </CardTitle>
          </CardHeader>
          <CardContent>
            {processors.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No processors found yet. They appear when a business website is checked.</p>
            ) : (
              <div className="space-y-3">
                {processors.map((p) => {
                  const pct = totalProcessorDetections > 0 ? Math.round((p.count / totalProcessorDetections) * 100) : 0;
                  return (
                    <div key={p.vendor} data-testid={`processor-row-${p.vendor.toLowerCase()}`}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium">{p.vendor}</span>
                        <span className="text-muted-foreground">{p.count} ({pct}%)</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-2">
                        <div
                          className="h-2 rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-ad-distribution">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Megaphone className="w-4 h-4" />
              Where they advertise
            </CardTitle>
          </CardHeader>
          <CardContent>
            {adDist.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No ads found yet.</p>
            ) : (
              <div className="space-y-3">
                {adDist.map((a) => (
                  <div key={a.platform} className="p-3 bg-muted/50 rounded-lg" data-testid={`ad-row-${a.platform}`}>
                    <div className="flex justify-between items-center">
                      <span className="font-medium capitalize">{a.platform}</span>
                      <div className="flex gap-2">
                        <Badge variant="default" data-testid={`badge-ads-running-${a.platform}`}>{a.running} running</Badge>
                        <Badge variant="outline">{a.notRunning} not running</Badge>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {(data?.conversionByProcessor || []).length > 0 && (
        <Card data-testid="card-conversion-by-processor">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="w-4 h-4" />
              Won, by processor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {(data?.conversionByProcessor || []).map((c) => (
                <div key={c.vendor} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg" data-testid={`conversion-row-${c.vendor.toLowerCase()}`}>
                  <div>
                    <span className="font-medium">{c.vendor}</span>
                    <span className="text-sm text-muted-foreground ml-2">({plural(c.total, "lead")})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm">{c.converted} won</span>
                    <Badge variant={c.conversionRate >= 20 ? "default" : "outline"} data-testid={`badge-conversion-${c.vendor.toLowerCase()}`}>
                      {c.conversionRate}%
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card data-testid="card-switchable-targets">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="w-4 h-4" />
            Easiest to switch
          </CardTitle>
        </CardHeader>
        <CardContent>
          {processors.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No processors found yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {processors.filter(p => ["Square", "Stripe", "Toast", "Clover", "PayPal", "Shopify"].includes(p.vendor)).map((p) => (
                <div key={p.vendor} className="p-3 bg-muted/50 rounded-lg text-center" data-testid={`switchable-target-${p.vendor.toLowerCase()}`}>
                  <div className="text-lg font-bold">{p.count}</div>
                  <div className="text-sm text-muted-foreground">{p.vendor}</div>
                    </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
