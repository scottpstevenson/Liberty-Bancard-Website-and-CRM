import { plainLabel } from "@/lib/plain-label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MapPin, Settings, CheckCircle2, XCircle } from "lucide-react";

export interface SearchMatrixConfig {
  verticals: string[];
  metros: string[];
  dataSources: string[];
  state: string;
  limitPerSearch: number;
  enabled: boolean;
  schedule: string;
}

export interface SourceStatusData {
  serper: { configured: boolean; usage: any };
  outscraper: { configured: boolean; usage: any };
  apify: { configured: boolean; usage: any };
  apollo: { configured: boolean; usage: any };
}

interface Props {
  config: SearchMatrixConfig;
  sourceStatus: SourceStatusData | undefined;
  updateDataSources: (next: string[]) => void;
  saving: boolean;
}

export function DiscoveryConfigCard({ config, sourceStatus, updateDataSources, saving }: Props) {
  return (
    <Card data-testid="card-discovery-config">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Settings className="w-5 h-5" />
          Where to look
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="text-sm font-medium mb-2">Industries</h4>
            <div className="flex flex-wrap gap-1.5">
              {config.verticals.map((v) => (
                <Badge key={v} variant="secondary" className="text-xs" data-testid={`badge-vertical-${v}`}>
                  {plainLabel(v)}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <h4 className="text-sm font-medium mb-2">Cities</h4>
            <div className="flex flex-wrap gap-1.5">
              {config.metros.map((m) => (
                <Badge key={m} variant="secondary" className="text-xs" data-testid={`badge-metro-${m}`}>
                  <MapPin className="w-3 h-3 mr-0.5" />
                  {m}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <h4 className="text-sm font-medium mb-2">Places to look</h4>
            <div className="flex flex-wrap gap-2">
              {["serper", "outscraper", "apify", "apollo"].map((s) => {
                const active = config.dataSources.includes(s);
                const srcStatus = sourceStatus?.[s as keyof SourceStatusData];
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    disabled={saving}
                    data-testid={`btn-toggle-source-${s}`}
                    onClick={() => {
                      const next = active
                        ? config.dataSources.filter(x => x !== s)
                        : [...config.dataSources, s];
                      updateDataSources(next);
                    }}
                    className={`flex items-center min-h-11 gap-1.5 rounded border px-3 text-sm transition-colors ${active ? "bg-primary/10 border-primary text-primary font-medium" : "bg-muted/50 border-muted text-muted-foreground"}`}
                  >
                    {active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                    <span className="capitalize">{s}</span>
                    {!srcStatus?.configured && <span className="text-xs ">(not connected)</span>}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">Choose which services a search uses. Saved for when searches run; choosing one does not start a search.</p>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Most results per search</span>
              <span className="font-medium">{config.limitPerSearch}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Runs</span>
              <span className="font-medium">{plainLabel(config.schedule)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">State</span>
              <span className="font-medium">{config.state}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
