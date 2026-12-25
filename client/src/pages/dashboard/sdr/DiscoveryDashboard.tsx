import { SEARCH_OFF_REASON } from "./labels";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { leadSourceLabel } from "@/lib/outreach-labels";
import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, AlertTriangle, BarChart3, Search, MapPin, Building2, Zap, Settings, Play, Square, CheckCircle2, XCircle, RefreshCw, Clock, TrendingUp, Mail, Key, FlaskConical } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useState } from "react";
import { DiscoveryConfigCard, type SearchMatrixConfig, type SourceStatusData } from "./DiscoveryConfigCard";
import { SourcePerformancePanel } from "./SourcePerformancePanel";

interface DiscoveryStatsData {
  today: {
    rawFound: number;
    newInserted: number;
    duplicatesSkipped: number;
    enrichmentQueued: number;
    jobCount: number;
    dedupRate: number;
  };
  week: {
    rawFound: number;
    newInserted: number;
    duplicatesSkipped: number;
    enrichmentQueued: number;
    jobCount: number;
  };
  byVertical: { vertical: string; count: number; newCount: number }[];
  byMetro: { metro: string; count: number; newCount: number }[];
  bySource: { source: string; count: number; newCount: number }[];
}

interface DiscoveryStatusData {
  discoveryRunning: boolean;
  nightlySchedulerActive: boolean;
}

interface DiscoveryJob {
  id: number;
  status: string;
  triggerType: string;
  rawFound: number;
  newInserted: number;
  duplicatesSkipped: number;
  errorsCount: number;
  enrichmentQueued: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  searchVerticals: string[] | null;
  searchMetros: string[] | null;
  dataSources: string[] | null;
}

interface KeyStatusData {
  serper: boolean;
  outscraper: boolean;
  apify: boolean;
  apollo: boolean;
  zeroBounce: boolean;
}

const PAID_SOURCES = [
  { key: "serper", label: "Serper" },
  { key: "outscraper", label: "Outscraper" },
  { key: "apify", label: "Apify" },
];
const FREE_SOURCES = [
  { key: "osm", label: "OpenStreetMap" },
  { key: "yellowpages", label: "Yellow Pages" },
  { key: "bbb", label: "BBB" },
];

export function DiscoveryDashboard() {
  const { toast } = useToast();
  const [showConfig, setShowConfig] = useState(false);
  const [pilotLimit, setPilotLimit] = useState(25);
  const [pilotSources, setPilotSources] = useState<string[]>(["osm"]);

  const { data: stats, isLoading: statsLoading, isError: statsError, refetch: refetchStats } = useQuery<DiscoveryStatsData>({
    queryKey: ["/api/sdr/discovery/stats"],
  });

  const { data: status } = useQuery<DiscoveryStatusData>({
    queryKey: ["/api/sdr/discovery/status"],
    refetchInterval: 5000,
  });

  const { data: config } = useQuery<SearchMatrixConfig>({
    queryKey: ["/api/sdr/discovery/config"],
  });

  const { data: sourceStatus } = useQuery<SourceStatusData>({
    queryKey: ["/api/sdr/discovery/source-status"],
  });

  const { data: ownerCoverage } = useQuery<{ totalMerchants: number; merchantsWithEmail: number; coveragePct: number }>({
    queryKey: ["/api/sdr/discovery/owner-coverage"],
    refetchInterval: 60000,
  });

  const { data: jobs, isError: jobsError, refetch: refetchJobs } = useQuery<DiscoveryJob[]>({
    queryKey: ["/api/sdr/discovery/jobs"],
    refetchInterval: 10000,
  });

  const { data: keyStatus } = useQuery<KeyStatusData>({
    queryKey: ["/api/sdr/discovery/key-status"],
  });

  const toggleNightlyMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/sdr/discovery/nightly/stop", {});
    },
    onSuccess: () => {
      toast({ title: "Night search stopped" });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/discovery/status"] });
    },
    onError: (err: any) => {
      toast({ title: "Night search not stopped", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const updateConfigMutation = useMutation({
    mutationFn: async (updates: Partial<SearchMatrixConfig>) => {
      return apiRequest("PUT", "/api/sdr/discovery/config", updates);
    },
    onSuccess: () => {
      toast({ title: "Places to look saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/discovery/config"] });
    },
    onError: (err: any) => {
      toast({ title: "Places to look not saved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const togglePilotSource = (src: string) => {
    setPilotSources(prev =>
      prev.includes(src) ? prev.filter(s => s !== src) : [...prev, src]
    );
  };

  if (statsLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }

  if (statsError) {
    return (
      <Card data-testid="card-discovery-error">
        <CardContent className="p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-2" />
          <p className="text-sm text-muted-foreground mb-3">Search results could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => refetchStats()} data-testid="btn-retry-discovery">
            <RefreshCw className="w-4 h-4 mr-1" /> Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const todayStats = stats?.today || { rawFound: 0, newInserted: 0, duplicatesSkipped: 0, enrichmentQueued: 0, jobCount: 0, dedupRate: 0 };
  const weekStats = stats?.week || { rawFound: 0, newInserted: 0, duplicatesSkipped: 0, enrichmentQueued: 0, jobCount: 0 };

  const pilotJobs = (jobs || []).filter(j => j.triggerType === "pilot");

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" id="search-off-reason" data-testid="text-search-off">
        {SEARCH_OFF_REASON} <Link href="/dashboard/lead-ops" className="font-medium text-primary underline underline-offset-2">Open Lead Ops</Link>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {status?.discoveryRunning && (
            <Badge variant="secondary"  data-testid="badge-discovery-running">
              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
              Searching now
            </Badge>
          )}
          {status?.nightlySchedulerActive && (
            <Badge variant="outline" data-testid="badge-nightly-active">
              <Clock className="w-3 h-3 mr-1" />
              Night search on
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={showConfig}
            onClick={() => setShowConfig(!showConfig)}
            data-testid="btn-toggle-config"
          >
            <Settings className="w-4 h-4 mr-1" />
            Where to look
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toggleNightlyMutation.mutate()}
            disabled={toggleNightlyMutation.isPending || !status?.nightlySchedulerActive}
            aria-describedby="search-off-reason"
            data-testid="btn-toggle-nightly"
          >
            {status?.nightlySchedulerActive ? (
              <><Square className="w-4 h-4 mr-1" />Stop night search</>
            ) : (
              <><Clock className="w-4 h-4 mr-1" />Start night search</>
            )}
          </Button>
          <Button
            size="sm"
            disabled
            aria-describedby="search-off-reason"
            data-testid="btn-run-discovery"
          >
            <Play className="w-4 h-4 mr-1" />Search now
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card data-testid="card-discovery-raw">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Search className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Found today</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-raw">{todayStats.rawFound}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-discovery-new">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Building2 className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">New today</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-new">{todayStats.newInserted}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-discovery-dupes">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <XCircle className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Already known</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-dupes">{todayStats.duplicatesSkipped}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-discovery-dedup-rate">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <RefreshCw className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Share already known</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-dedup-rate">{todayStats.rawFound > 0 ? `${todayStats.dedupRate}%` : "—"}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-discovery-enrichment">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Waiting for details</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-enrichment">{todayStats.enrichmentQueued}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-discovery-week">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">New this week</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-discovery-week">{weekStats.newInserted}</div>
          </CardContent>
        </Card>
        <Card data-testid="card-owner-coverage">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Mail className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">With an email</span>
            </div>
            <div className="text-2xl font-bold" data-testid="value-owner-coverage">
              {ownerCoverage && ownerCoverage.totalMerchants > 0 ? `${ownerCoverage.coveragePct}%` : "—"}
            </div>
            {ownerCoverage && (
              <div className="text-xs text-muted-foreground mt-0.5" data-testid="value-owner-coverage-detail">
                {ownerCoverage.merchantsWithEmail} of {ownerCoverage.totalMerchants}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {showConfig && config && (
        <DiscoveryConfigCard
          config={config}
          sourceStatus={sourceStatus}
          updateDataSources={(next) => updateConfigMutation.mutate({ dataSources: next })}
          saving={updateConfigMutation.isPending}
        />
      )}

      <Card data-testid="card-key-status">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Key className="w-4 h-4" />
            Connected services
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { key: "serper", label: "Serper" },
              { key: "outscraper", label: "Outscraper" },
              { key: "apify", label: "Apify" },
              { key: "apollo", label: "Apollo" },
              { key: "zeroBounce", label: "ZeroBounce" },
              { key: "osm", label: "OpenStreetMap (free)", alwaysGreen: true },
            ].map(({ key, label, alwaysGreen }) => {
              const active = alwaysGreen || (keyStatus ? (keyStatus as any)[key] === true : false);
              return (
                <div key={key} className="flex items-center gap-2 text-sm" data-testid={`key-status-${key}`}>
                  {active ? (
                    <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-muted-foreground shrink-0" />
                  )}
                  <span className={active ? "text-foreground" : "text-muted-foreground"}>{label}{active ? "" : keyStatus ? ": not connected" : ": not known"}</span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-3" data-testid="text-key-restart-note">
            An administrator connects these in the server settings.
          </p>
        </CardContent>
      </Card>

      {/* Test search */}
      <Card data-testid="card-run-pilot">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <FlaskConical className="w-4 h-4" />
            Test search
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pilot-limit" className="text-xs">Most results, up to 50</Label>
              <Input
                id="pilot-limit"
                type="number"
                min={1}
                max={50}
                value={pilotLimit}
                onChange={e => setPilotLimit(Math.min(50, Math.max(1, Number(e.target.value))))}
                className="w-24"
                data-testid="input-pilot-limit"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Paid</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {PAID_SOURCES.map(({ key, label }) => (
                <div key={key} className="flex items-center gap-2" data-testid={`checkbox-source-${key}`}>
                  <Checkbox
                    id={`pilot-src-${key}`}
                    checked={pilotSources.includes(key)}
                    onCheckedChange={() => togglePilotSource(key)}
                  />
                  <Label htmlFor={`pilot-src-${key}`} className="text-sm cursor-pointer">{label}</Label>
                  {keyStatus && !(keyStatus as any)[key] && (
                    <Badge variant="outline" className="text-xs px-1">Not connected</Badge>
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2 col-span-full" data-testid="checkbox-source-apollo-note">
                <span className="text-xs text-muted-foreground ">Apollo finds people at a business you already have, so it is not listed here.</span>
              </div>
            </div>

            <p className="text-xs font-medium text-muted-foreground mt-3">Free</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FREE_SOURCES.map(({ key, label }) => (
                <div key={key} className="flex items-center gap-2" data-testid={`checkbox-source-${key}`}>
                  <Checkbox
                    id={`pilot-src-${key}`}
                    checked={pilotSources.includes(key)}
                    onCheckedChange={() => togglePilotSource(key)}
                  />
                  <Label htmlFor={`pilot-src-${key}`} className="text-sm cursor-pointer">{label}</Label>
                  <Badge variant="secondary" className="text-xs px-1">Free</Badge>
                </div>
              ))}
            </div>
          </div>

          <Button
            size="sm"
            disabled
            aria-describedby="search-off-reason"
            data-testid="btn-run-pilot"
          >
            <FlaskConical className="w-4 h-4 mr-1" />Run test search
          </Button>

          {pilotJobs.length > 0 && (
            <div className="space-y-2 mt-3">
              <p className="text-xs font-medium text-muted-foreground">Past test searches</p>
              {pilotJobs.slice(0, 5).map((job) => (
                <div key={job.id} className="border rounded-lg p-3 space-y-1" data-testid={`pilot-job-${job.id}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">Test search {job.id}</span>
                    <Badge variant={
                      job.status === "completed" ? "secondary" :
                      job.status === "running" ? "outline" :
                      job.status === "failed" ? "destructive" : "secondary"
                    } className="text-xs">
                      {job.status === "running" && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}
                      {plainLabel(job.status)}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      Needs review
                    </Badge>
                  </div>
                  {job.dataSources && job.dataSources.length > 0 && (
                    <p className="text-xs text-muted-foreground">Looked in: {job.dataSources.map(leadSourceLabel).join(", ")}</p>
                  )}
                  <div className="flex gap-4 text-xs text-muted-foreground">
                    <span>{job.rawFound ?? 0} found</span>
                    <span >{job.newInserted ?? 0} new</span>
                    <span >{job.duplicatesSkipped ?? 0} already known</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Source Performance Panel */}
      <SourcePerformancePanel />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card data-testid="card-discovery-by-vertical">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              By industry, today
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(stats?.byVertical || []).length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4">Nothing found today</div>
            ) : (
              <div className="space-y-2">
                {(stats?.byVertical || []).map((v) => (
                  <div key={v.vertical} className="flex items-center justify-between text-sm" data-testid={`row-vertical-${v.vertical}`}>
                    <span className="text-muted-foreground">{plainLabel(v.vertical)}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{v.newCount} new</span>
                      <span className="text-xs text-muted-foreground">of {v.count}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-discovery-by-metro">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <MapPin className="w-4 h-4" />
              By city, today
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(stats?.byMetro || []).length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4">Nothing found today</div>
            ) : (
              <div className="space-y-2">
                {(stats?.byMetro || []).map((m) => (
                  <div key={m.metro} className="flex items-center justify-between text-sm" data-testid={`row-metro-${m.metro}`}>
                    <span className="text-muted-foreground">{m.metro}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{m.newCount} new</span>
                      <span className="text-xs text-muted-foreground">of {m.count}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-discovery-sources">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Zap className="w-4 h-4" />
              Services used
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {(["serper", "outscraper", "apify", "apollo"] as const).map((src) => {
                const srcData = sourceStatus?.[src as keyof SourceStatusData] as { configured: boolean; usage: any } | undefined;
                const usage = srcData?.usage;
                const calls = src === "apify" ? usage?.totalRuns : usage?.totalCalls;
                const records = src === "apify" ? usage?.businessesFound : src === "apollo" ? usage?.contactsFound : usage?.businessesFound;
                const cost = usage?.estimatedCost;
                return (
                  <div key={src} className="space-y-1" data-testid={`row-source-${src}`}>
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        {srcData?.configured ? (
                          <CheckCircle2 className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <XCircle className="w-4 h-4 text-muted-foreground" />
                        )}
                        <span className="capitalize font-medium">{src}</span>
                        {src === "apollo" && <span className="text-xs text-muted-foreground">(people)</span>}
                      </div>
                      <Badge variant={srcData?.configured ? "secondary" : "outline"} className="text-xs">
                        {srcData?.configured ? "Connected" : "Not connected"}
                      </Badge>
                    </div>
                    {usage && (
                      <div className="flex gap-3 text-xs text-muted-foreground pl-6">
                        <span data-testid={`stat-${src}-calls`}>{plural(calls ?? 0, "lookup")}</span>
                        <span data-testid={`stat-${src}-records`}>{plural(records ?? 0, "result")}</span>
                        <span data-testid={`stat-${src}-cost`}>{cost == null ? "Cost not recorded" : `About $${Number(cost).toFixed(2)}`}</span>
                      </div>
                    )}
                    {src === "apollo" && (
                      <div className="pl-6 flex flex-col gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-fit"
                          data-testid="btn-test-apollo-card"
                          disabled
                          aria-describedby="apollo-test-off"
                        >
                          <Zap className="w-3 h-3 mr-1" />Test Apollo
                        </Button>
                        <p id="apollo-test-off" className="text-xs text-muted-foreground">Connection tests are turned off here.</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card data-testid="card-discovery-jobs">
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <BarChart3 className="w-4 h-4" />
            Past searches
          </CardTitle>
        </CardHeader>
        <CardContent>
          {jobsError ? (
            <div className="text-center py-4" data-testid="panel-discovery-jobs-error">
              <AlertTriangle className="w-5 h-5 text-destructive mx-auto mb-1" />
              <p className="text-sm text-muted-foreground mb-2">Past searches could not be loaded.</p>
              <Button variant="outline" size="sm" onClick={() => refetchJobs()} data-testid="btn-retry-discovery-jobs">
                <RefreshCw className="w-3 h-3 mr-1" /> Try again
              </Button>
            </div>
          ) : (!jobs || jobs.length === 0) ? (
            <div className="text-sm text-muted-foreground text-center py-4">
              No searches have been run from here.
            </div>
          ) : (
            <div className="space-y-2">
              {jobs.slice(0, 10).map((job) => (
                <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 bg-muted/50 p-3 rounded-lg" data-testid={`job-${job.id}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">Search {job.id}</span>
                      <Badge variant={
                        job.status === "completed" ? "secondary" :
                        job.status === "running" ? "outline" :
                        job.status === "failed" ? "destructive" : "secondary"
                      } className="text-xs" data-testid={`badge-job-status-${job.id}`}>
                        {job.status === "running" && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}
                        {plainLabel(job.status)}
                      </Badge>
                      <Badge variant="outline" className="text-xs">{plainLabel(job.triggerType)}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {job.createdAt ? formatBusinessDateTime(job.createdAt) : "Date not recorded"}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <div className="text-center">
                      <div className="font-medium">{job.rawFound || 0}</div>
                      <div className="text-xs text-muted-foreground">Found</div>
                    </div>
                    <div className="text-center">
                      <div className="font-medium">{job.newInserted || 0}</div>
                      <div className="text-xs text-muted-foreground">New</div>
                    </div>
                    <div className="text-center">
                      <div className="font-medium">{job.duplicatesSkipped || 0}</div>
                      <div className="text-xs text-muted-foreground">Already known</div>
                    </div>
                    {(job.errorsCount || 0) > 0 && (
                      <div className="text-center">
                        <div className="font-medium">{job.errorsCount}</div>
                        <div className="text-xs text-muted-foreground">Errors</div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
