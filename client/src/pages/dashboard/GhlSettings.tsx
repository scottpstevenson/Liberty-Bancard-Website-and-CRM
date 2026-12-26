import { useEffect, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { formatBusinessDateTime, formatDurationMinutes, plural } from "@shared/crm-format";
import type { GhlActivityLog, MessageTemplate, SlaConfig } from "@shared/schema";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { ContentWorkspace } from "@/components/dashboard/ContentWorkspace";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { GhlCommandAction } from "@/components/dashboard/GhlCommandAction";
import { GhlInboundSyncCard } from "@/components/dashboard/GhlInboundSyncCard";
import { GhlSyncControlCard } from "@/components/dashboard/GhlSyncControlCard";
import { InboundAcknowledgementCard } from "@/components/dashboard/InboundAcknowledgementCard";
import { MessageTemplateEditor, ReceiptWordingPreview } from "@/components/dashboard/MessageTemplateEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage, toReadableText } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface PipelineStagesResult {
  matchingPolicy: "explicit_ids_only";
  /** null: GoHighLevel has not been read, or could not be. */
  pipelines: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }> | null;
  pipelinesAsOf?: string | null;
  pipelinesStatus?: string;
  localStages: Array<{ id: number; pipeline: string; stageName: string }>;
}

interface SemanticStageMapping {
  localPipelineId: string;
  localStageId: number;
  ghlPipelineId: string;
  ghlStageId: string;
}

interface StageMapResult {
  version: 2;
  mappings: SemanticStageMapping[];
  legacyStageMap?: Record<string, string>;
  legacyDeprecated?: boolean;
}

interface GhlStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasPrivateToken: boolean;
  hasLocationId: boolean;
  hasCalendarId: boolean;
}

interface HealthCheckResult {
  connected: boolean;
  latencyMs: number;
  locationName?: string;
  error?: string;
}

interface AdminHealthResult {
  status: "ok" | "expired" | "unconfigured" | "slow" | string;
  failureCount: number;
  lastSync: string | null;
  latencyMs?: number;
  locationName?: string;
  error?: string;
  checkedAt?: string;
  cached?: boolean;
}

interface SyncStatus {
  configured: boolean;
  totalContacts: number | null;
  syncedToGhl: number | null;
  unsyncedToGhl: number | null;
  lastSyncTo: any;
  lastSyncFrom: any;
  hotLeadSync?: { timestamp: string; synced: number; failed: number; total: number };
  hotLeadEnrollment?: { timestamp: string; enrolled: number; skipped: number; blocked: number; total: number };
}

interface EntitySyncStatus {
  entityType: string;
  lastSyncAt: string | null;
  lastSyncDirection: string | null;
  syncedCount: number;
  errorCount: number;
  lastError: string | null;
  localCount: number;
  ghlCount: number;
}

interface SyncDashboard {
  configured: boolean;
  totalContacts: number | null;
  syncedToGhl: number | null;
  unsyncedToGhl: number | null;
  totalDeals: number | null;
  entitySyncStatuses: EntitySyncStatus[];
  entityStatuses: Record<string, {
    lastSyncAt: string | null;
    lastSyncDirection: string | null;
    syncedCount: number;
    errorCount: number;
    lastError: string | null;
    localCount?: number;
    ghlSyncedCount?: number;
  }>;
  // Wave 7: Sync Authority Guard fields
  circuitState?: {
    open: boolean;
    consecutiveFailures: number;
    threshold: number;
    lastTripAt: string | null;
    /** Latest circuit event of any kind (including a later close), so a recovery is not hidden by an older trip. */
    lastEvent?: { action: string; at: string } | null;
  };
  /** One window/scope for every 24h count below; a section with availability false is unavailable, not zero. */
  activityWindow?: { asOf: string; since: string; hours: number; availability: { audit: boolean; activity: boolean; circuit: boolean } };
  // null = that read failed and the value is unavailable (never shown as zero).
  failedSyncsLast24h?: number | null;
  missingGhlContactId?: number | null;
  fieldWriteErrors422?: number | null;
  emailValidation422Count?: number | null;
  unclassified422Count?: number | null;
  recent422Errors?: Array<{ contactId: number | null; operation: string | null; httpStatus: number | null; createdAt: string | null; kind?: "field_write" | "email_validation" | "unclassified" }>;
  webhookEventsLast24h?: number | null;
  permissionCheckCallsLast24h?: number | null;
  optOutEventsLast24h?: number | null;
  hasPermissionFieldGap?: boolean | null;
}

interface CircuitStatus {
  circuitOpen: boolean;
  consecutiveFailures: number;
  threshold: number;
  lastTripAt: string | null;
  lastTripReason: string | null;
  lastResetAt: string | null;
  ghlWebhookSecretConfigured: boolean;
}

interface BackfillStatus {
  totalContacts: number | null;
  missingGhlId: number | null;
}

type Section = "connection" | "sync" | "activity" | "messages" | "stages" | "times";
const SECTIONS: Array<[Section, string]> = [
  ["connection", "Connection"], ["sync", "Sync"], ["activity", "Activity"], ["messages", "Messages"], ["stages", "Stage mapping"], ["times", "Response times"],
];

/** Nothing has loaded yet: say whether it is on its way or what went wrong. */
function Waiting({ query, subject }: { query: { isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown }; subject: string }) {
  return query.isError
    ? <ReadProblem error={query.error} subject={subject} onRetry={() => void query.refetch()} retrying={query.isFetching} />
    : <div className="space-y-2" role="status" aria-label={`Loading ${subject.toLowerCase()}`}>{[1, 2, 3].map((n) => <div key={n} className="h-10 animate-pulse rounded-md bg-muted" />)}</div>;
}
function Fact({ label, children, testId, attention = false }: { label: string; children: ReactNode; testId?: string; attention?: boolean }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`mt-0.5 font-medium tabular-nums ${attention ? "text-amber-700 dark:text-amber-400" : ""}`} data-testid={testId}>{children}</dd></div>;
}
const when = (value: string | null | undefined, empty = "Never") => (value ? formatBusinessDateTime(value) : empty);
const setText = (value: boolean | null | undefined) => (value === true ? "Set" : value === false ? "Not set" : "Could not be checked");
const DIRECTIONS: Record<string, string> = { inbound: "Received", outbound: "Sent", to_ghl: "To GoHighLevel", from_ghl: "From GoHighLevel" };

export default function GhlSettings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canEditTemplates = isAdmin || user?.role === "manager";
  // Each section reads only what it shows, once it is opened.
  // The section is in the address, so a refresh or a shared link opens the same one.
  const search = useSearch();
  const [, navigate] = useLocation();
  const address = new URLSearchParams(search);
  // Links to one piece of content carry no section; the content workspace is under Messages.
  const contentLink = address.has("content") || address.has("package");
  const [openedOn] = useState<Section>(contentLink ? "messages" : "connection");
  const section: Section = SECTIONS.find(([value]) => value === address.get("section"))?.[0] ?? (contentLink ? "messages" : openedOn);
  const setSection = (value: Section) => {
    const params = new URLSearchParams(search);
    params.set("section", value);
    navigate(`${window.location.pathname}${params.size ? `?${params}` : ""}`, { replace: true });
  };
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [draftStageMappings, setDraftStageMappings] = useState<SemanticStageMapping[]>([]);
  const [selectedLocalPipeline, setSelectedLocalPipeline] = useState("");
  const [draftExternalPipelineIds, setDraftExternalPipelineIds] = useState<Record<string, string>>({});
  const [outboundControlsOpen, setOutboundControlsOpen] = useState(false);

  const statusRead = useCrmQuery<GhlStatus>({ queryKey: ["/api/ghl/status"] });
  const healthRead = useCrmQuery<AdminHealthResult>({ queryKey: ["/api/admin/ghl-health"], refetchInterval: 60_000, retry: false, staleTime: 25_000 });
  const syncRead = useCrmQuery<SyncDashboard>({ queryKey: ["/api/ghl/sync-dashboard"], refetchInterval: 30_000, enabled: section === "sync" });
  const syncStatusRead = useCrmQuery<SyncStatus>({ queryKey: ["/api/ghl/sync-status"], refetchInterval: 30_000, enabled: section === "sync" });
  const backfillRead = useCrmQuery<BackfillStatus>({ queryKey: ["/api/admin/backfill-ghl-contacts/status"], enabled: section === "sync" });
  const circuitRead = useCrmQuery<CircuitStatus>({ queryKey: ["/api/ghl/circuit-status"], refetchInterval: 30_000, retry: false, enabled: section === "sync" });
  const activityRead = useCrmQuery<GhlActivityLog[]>({ queryKey: ["/api/ghl/activity"], enabled: section === "activity" });
  const templatesRead = useCrmQuery<MessageTemplate[]>({ queryKey: ["/api/message-templates"], enabled: section === "messages" });
  const slaRead = useCrmQuery<SlaConfig[]>({ queryKey: ["/api/sla-configs"], enabled: section === "times" });
  const stagesRead = useCrmQuery<PipelineStagesResult>({
    queryKey: ["/api/admin/ghl/pipeline-stages"], retry: false, enabled: section === "stages",
    refetchInterval: (query) => query.state.data?.pipelinesStatus === "preparing" ? 5_000 : false,
  });
  const stageMapRead = useCrmQuery<StageMapResult>({ queryKey: ["/api/admin/ghl/stage-map"], retry: false, enabled: section === "stages" });

  const { data: status } = statusRead;
  const { data: adminHealth } = healthRead;
  const { data: syncDashboard } = syncRead;
  const { data: syncStatus } = syncStatusRead;
  const { data: backfillStatus } = backfillRead;
  const { data: circuitStatus } = circuitRead;
  const { data: activity } = activityRead;
  const { data: templates } = templatesRead;
  const { data: slaConfigs } = slaRead;
  const { data: pipelineStages, isLoading: stagesLoading, isError: stagesError, refetch: refetchStages } = stagesRead;
  const { data: savedStageMap, isError: stageMapError } = stageMapRead;

  const testConnectionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ghl/test-connection");
      return res.json() as Promise<HealthCheckResult>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl-health"] });
      if (data.connected) {
        toast({ title: "GoHighLevel is connected", description: data.locationName ? `Location: ${data.locationName}` : undefined });
      } else {
        toast({ title: "GoHighLevel did not answer", description: data.error || "Check the connection settings, then test again.", variant: "destructive" });
      }
    },
    onError: (error: unknown) => toast({
      title: "Connection test failed",
      description: humanErrorMessage(error, "The connection could not be tested."),
      variant: "destructive",
    }),
  });

  useEffect(() => {
    if (savedStageMap?.version === 2 && Array.isArray(savedStageMap.mappings)) {
      setDraftStageMappings(savedStageMap.mappings);
      setDraftExternalPipelineIds(Object.fromEntries(
        savedStageMap.mappings.map((mapping) => [`${mapping.localPipelineId}:${mapping.localStageId}`, mapping.ghlPipelineId]),
      ));
    }
  }, [savedStageMap]);

  useEffect(() => {
    if (!selectedLocalPipeline && pipelineStages?.localStages?.length) {
      setSelectedLocalPipeline(pipelineStages.localStages[0].pipeline);
    }
  }, [pipelineStages?.localStages, selectedLocalPipeline]);

  const saveStageMapMutation = useMutation({
    mutationFn: async (mappings: SemanticStageMapping[]) => {
      const res = await apiRequest("POST", "/api/admin/ghl/stage-map", { version: 2, mappings });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/stage-map"] });
      toast({ title: "Stage mapping saved" });
    },
    onError: (error: unknown) => toast({
      title: "Stage mapping was not saved",
      description: humanErrorMessage(error, "The server rejected the stage mapping."),
      variant: "destructive",
    }),
  });

  const localPipelineOptions = Array.from(new Set((pipelineStages?.localStages ?? []).map((stage) => stage.pipeline)));
  const visibleLocalStages = (pipelineStages?.localStages ?? []).filter((stage) => stage.pipeline === selectedLocalPipeline);
  const stageMapChanged = JSON.stringify(draftStageMappings) !== JSON.stringify(savedStageMap?.mappings ?? []);
  const connection = !adminHealth ? "unknown" : adminHealth.status === "ok" ? "connected" : adminHealth.status === "unconfigured" ? "unconfigured"
    : ["expired", "slow"].includes(adminHealth.status) ? "failing" : "unknown";
  const connectionText = { connected: "Connected", unconfigured: "Not set up", failing: adminHealth?.status === "expired" ? "Access has expired" : "Not answering", unknown: healthRead.isLoading ? "Checking" : "Could not be checked" }[connection];
  const windowed = syncDashboard?.activityWindow;

  return (
    <div className="space-y-4" data-testid="ghlsettings-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" data-testid="text-ghlsettings-title">GoHighLevel settings</h2>
        <Button variant="outline" onClick={() => testConnectionMutation.mutate()} disabled={testConnectionMutation.isPending} className="min-h-11 gap-2" data-testid="button-test-connection">
          {testConnectionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {testConnectionMutation.isPending ? "Testing" : "Test connection"}
        </Button>
      </div>

      <Tabs value={section} onValueChange={(value) => setSection(value as Section)}>
        <ViewSelect label="GoHighLevel settings sections" value={section} options={SECTIONS.map(([value, label]) => ({ value, label }))} onChange={(value) => setSection(value as Section)} testId="select-ghl-section" />
        <div className="hidden md:block"><TabsList className="h-auto flex-wrap justify-start gap-1" aria-label="GoHighLevel settings sections">
          {SECTIONS.map(([value, label]) => <TabsTrigger key={value} value={value} className="min-h-11" data-testid={`tab-ghl-section-${value}`}>{label}</TabsTrigger>)}
        </TabsList></div>

        <TabsContent value="connection" className="space-y-4">
          <Card data-testid="card-ghl-admin-health">
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-semibold" data-testid="card-ghl-connection">
                  {connection === "connected" ? <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" aria-hidden="true" />
                    : connection === "failing" ? <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden="true" />
                    : <AlertTriangle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
                  <span data-testid="text-ghl-connection-status">{connectionText}</span>
                  {adminHealth?.locationName && <span className="font-normal text-muted-foreground" data-testid="text-ghl-location-name">{adminHealth.locationName}</span>}
                </p>
                <ReadAge asOf={adminHealth?.checkedAt} failed={healthRead.isError} refreshing={healthRead.isFetching} onRefresh={() => void healthRead.refetch()} testId="ghl-health-age" />
              </div>
              <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
                <Fact label="Access token" testId="text-ghl-apikey-status">{setText(status && Boolean(status.hasApiKey || status.hasPrivateToken))}</Fact>
                <Fact label="Location" testId="text-ghl-locationid-status">{setText(status?.hasLocationId)}</Fact>
                <Fact label="Calendar" testId="text-ghl-calendarid-status">{setText(status?.hasCalendarId)}</Fact>
                <Fact label="Last successful sync">{adminHealth ? when(adminHealth.lastSync) : "—"}</Fact>
                <Fact label="Failures, last 24 hours" attention={(adminHealth?.failureCount ?? 0) > 0}>{countText(adminHealth?.failureCount)}</Fact>
              </dl>
              {connection === "unconfigured" && <p className="text-sm text-muted-foreground">The CRM works without it, using the contacts it already has. A developer adds the connection on the server; the steps are at the bottom of this page.</p>}
              {connection === "failing" && <p className="text-sm text-muted-foreground">{adminHealth?.status === "expired" ? "GoHighLevel refused the access token. Replace it in the server settings, then test the connection." : "GoHighLevel did not answer in time. The CRM keeps working with the contacts it already has."}</p>}
            </CardContent>
          </Card>

          <GhlInboundSyncCard canControl={isAdmin} />

          <details className="rounded-lg border p-4" data-testid="card-ghl-instructions">
            <summary className="cursor-pointer text-sm font-medium">How to set up the connection</summary>
            <p className="mt-3 text-sm text-muted-foreground" data-testid="text-ghl-instructions">A developer sets these values in the server's private settings. They are never entered or shown here.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              <li>Private integration token: <code className="text-xs">GHL_PRIVATE_INTEGRATION_TOKEN</code>, or the older <code className="text-xs">GHL_API_KEY</code></li>
              <li>Location: <code className="text-xs">GHL_LOCATION_ID</code></li>
              <li>Calendar: <code className="text-xs">GHL_CALENDAR_ID</code></li>
            </ul>
          </details>
        </TabsContent>

        <TabsContent value="sync" className="space-y-4">
          <Card data-testid="card-sync-dashboard">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-base">Contacts and deals</CardTitle>
              {syncDashboard && <ReadAge asOf={syncRead.dataUpdatedAt} failed={syncRead.isError} refreshing={syncRead.isFetching} onRefresh={() => { void syncRead.refetch(); void syncStatusRead.refetch(); void circuitRead.refetch(); }} testId="ghl-sync-age" />}
            </CardHeader>
            <CardContent className="space-y-4">
              {!syncDashboard ? <div data-testid="alert-ghl-sync-dashboard-unavailable"><Waiting query={syncRead} subject="Sync totals" /></div> : <>
                <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5" data-testid="card-ghl-sync-status">
                  <Fact label="Contacts" testId="text-sync-total">{countText(syncDashboard.totalContacts)}</Fact>
                  <Fact label="In GoHighLevel" testId="text-sync-synced">{countText(syncDashboard.syncedToGhl)}</Fact>
                  <Fact label="Not in GoHighLevel" testId="text-sync-unsynced">{countText(syncDashboard.unsyncedToGhl)}</Fact>
                  <Fact label="Deals" testId="text-dashboard-deals">{countText(syncDashboard.totalDeals)}</Fact>
                  <Fact label="Contacts last sent" testId="text-sync-last">{syncStatus ? when(syncStatus.lastSyncTo?.timestamp) : "—"}</Fact>
                </dl>
                {syncStatus?.hotLeadSync && <p className="text-sm text-muted-foreground" data-testid="text-hot-lead-sync-result">&quot;Contact first&quot; leads last sent {when(syncStatus.hotLeadSync.timestamp)}: {syncStatus.hotLeadSync.synced} sent and {syncStatus.hotLeadSync.failed} failed of {syncStatus.hotLeadSync.total}.</p>}
                {syncStatus?.hotLeadEnrollment && <p className="text-sm text-muted-foreground" data-testid="text-hot-lead-enrollment-result">&quot;Contact first&quot; leads last added to a sequence {when(syncStatus.hotLeadEnrollment.timestamp)}: {syncStatus.hotLeadEnrollment.enrolled} added, {syncStatus.hotLeadEnrollment.skipped} skipped, {syncStatus.hotLeadEnrollment.blocked} blocked.</p>}
                {Object.keys(syncDashboard.entityStatuses ?? {}).length === 0
                  ? <p className="text-sm text-muted-foreground" data-testid="text-no-entity-sync">Nothing has been synced yet. Each kind of record appears here after its first sync.</p>
                  : (
                    <Table data-testid="table-entity-sync-status">
                      <TableHeader><TableRow><TableHead>Records</TableHead><TableHead>Last sync</TableHead><TableHead>Direction</TableHead><TableHead>Synced</TableHead><TableHead>Errors</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {Object.entries(syncDashboard.entityStatuses).map(([entityType, entry]) => (
                          <TableRow key={entityType} data-testid={`row-sync-entity-${entityType}`}>
                            <TableCell className="font-medium">{plainLabel(entityType)}</TableCell>
                            <TableCell>{when(entry.lastSyncAt)}</TableCell>
                            <TableCell>{entry.lastSyncDirection ? DIRECTIONS[entry.lastSyncDirection] ?? plainLabel(entry.lastSyncDirection) : "—"}</TableCell>
                            <TableCell data-testid={`text-sync-count-${entityType}`}>{countText(entry.syncedCount)}{entry.syncedCount != null && entry.localCount != null && ` of ${countText(entry.localCount)}`}</TableCell>
                            <TableCell data-testid={`text-error-count-${entityType}`} className={entry.errorCount > 0 ? "font-medium text-destructive" : undefined}>{countText(entry.errorCount)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
              </>}
            </CardContent>
          </Card>

          {syncDashboard && (
            <Card data-testid="section-sync-authority-guard">
              <CardHeader className="pb-2"><CardTitle className="text-base">Last {windowed?.hours ?? 24} hours</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                  <Fact label="Automatic pause" testId="text-circuit-state" attention={syncDashboard.circuitState?.open === true}>
                    {syncDashboard.circuitState?.open === true ? "On, sync is paused" : syncDashboard.circuitState?.open === false ? `Off (${syncDashboard.circuitState.consecutiveFailures} of ${syncDashboard.circuitState.threshold} failures)` : "—"}
                  </Fact>
                  <Fact label="Failed syncs" testId="text-failed-syncs-24h" attention={(syncDashboard.failedSyncsLast24h ?? 0) > 0}>{countText(syncDashboard.failedSyncsLast24h)}</Fact>
                  <Fact label="Contacts with an email but no GoHighLevel match" testId="text-missing-ghl-ids">{countText(syncDashboard.missingGhlContactId)}</Fact>
                  <Fact label="Opt-outs received" testId="text-optout-events">{countText(syncDashboard.optOutEventsLast24h)}</Fact>
                  <Fact label="Updates received" testId="text-webhook-events">{countText(syncDashboard.webhookEventsLast24h)}</Fact>
                </dl>
                <TechnicalSection keepMounted>
                  <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                    <Fact label="Permission checks" testId="text-perm-checks">{countText(syncDashboard.permissionCheckCallsLast24h)}</Fact>
                    <Fact label="Custom field errors" testId="text-field-write-errors" attention={(syncDashboard.fieldWriteErrors422 ?? 0) > 0}>{countText(syncDashboard.fieldWriteErrors422)}</Fact>
                    <Fact label="Email addresses refused" testId="text-email-validation-422">{countText(syncDashboard.emailValidation422Count)}</Fact>
                    <Fact label="Other refused updates" testId="text-unclassified-422">{countText(syncDashboard.unclassified422Count)}</Fact>
                    <Fact label="Secret for incoming updates" testId="text-webhook-secret-status">{setText(circuitStatus?.ghlWebhookSecretConfigured)}</Fact>
                  </dl>
                </TechnicalSection>
                {syncDashboard.hasPermissionFieldGap && (
                  <Alert data-testid="alert-permission-field-gap">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>GoHighLevel refused the contact permission fields, so its workflows may not see who can be contacted. In GoHighLevel, open Settings, then Custom Fields, add the fields whose names start with lb_, then update a contact's permissions below.</AlertDescription>
                  </Alert>
                )}
                {windowed && !Object.values(windowed.availability).every(Boolean) && <p className="text-xs text-muted-foreground" data-testid="text-activity-window">Some of these counts could not be read. They show a dash.</p>}
                {syncDashboard.circuitState?.lastTripAt && (
                  <p className="text-xs text-muted-foreground">Last paused {when(syncDashboard.circuitState.lastTripAt)}.
                    {syncDashboard.circuitState.lastEvent?.action === "GHL_CIRCUIT_CLOSED" && <span data-testid="text-circuit-last-event"> Resumed {when(syncDashboard.circuitState.lastEvent.at)}.</span>}
                    {circuitStatus?.lastTripReason && <span data-testid="text-circuit-trip-reason"> Reason: {toReadableText(circuitStatus.lastTripReason, { fallback: "GoHighLevel kept refusing updates" })}</span>}
                  </p>
                )}
                {(syncDashboard.recent422Errors?.length ?? 0) > 0 && (
                  <details>
                    <summary className="cursor-pointer text-sm font-medium">Recent refused updates ({syncDashboard.recent422Errors!.length})</summary>
                    <Table data-testid="table-recent-422-errors">
                      <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Contact</TableHead><TableHead>What was refused</TableHead></TableRow></TableHeader>
                      <TableBody>{syncDashboard.recent422Errors!.map((row, i) => (
                        <TableRow key={i}>
                          <TableCell>{when(row.createdAt, "—")}</TableCell>
                          <TableCell>{row.contactId ? <a className="font-medium text-primary hover:underline" href={`/dashboard/contacts/${row.contactId}`}>Open contact</a> : "—"}</TableCell>
                          <TableCell>{row.kind === "field_write" ? "Custom field" : row.kind === "email_validation" ? "Email address" : "Other"}</TableCell>
                        </TableRow>))}</TableBody>
                    </Table>
                  </details>
                )}
              </CardContent>
            </Card>
          )}

          <Card data-testid="card-ghl-backfill">
            <CardHeader className="pb-2"><CardTitle className="text-base">Match existing contacts</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Finds the GoHighLevel contact with the same email for contacts that are not matched yet.</p>
              {backfillStatus && <p className="text-sm"><span data-testid="text-backfill-missing">{countText(backfillStatus.missingGhlId)}</span> of <span data-testid="text-backfill-total">{countText(backfillStatus.totalContacts)}</span> contacts are not matched.</p>}
              {isAdmin && <GhlCommandAction title="Match contacts" description="Runs in the background. Progress and any problem appear here." endpoint="/api/admin/backfill-ghl-contacts" testId="ghl-backfill-command" statusEndpointToInvalidate="/api/admin/backfill-ghl-contacts/status" />}
            </CardContent>
          </Card>

      {user?.role === "admin" && <details
        className="rounded-lg border p-4"
        open={outboundControlsOpen}
        data-testid="section-ghl-outgoing-controls"
        onToggle={event => setOutboundControlsOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium">Sending contacts to GoHighLevel</summary>
        {outboundControlsOpen && <div className="mt-4 space-y-4">
        <Alert><AlertDescription>These controls only cover changes this CRM makes in GoHighLevel. Bringing contacts in does not depend on them.</AlertDescription></Alert>
        <GhlSyncControlCard canControl />
        <Card data-testid="card-force-permission-sync">
        <CardHeader>
          <CardTitle className="text-base">Update contact permissions for one contact</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <GhlCommandAction
            title="Update contact permissions"
            description="Sends one contact's permission settings to GoHighLevel. The result appears here when it finishes."
            endpoint="/api/ghl/sync-contact"
            contactIdRequired
            testId="ghl-permission-command"
            statusEndpointToInvalidate="/api/ghl/sync-dashboard"
          />
        </CardContent>
       </Card>
       </div>}
       </details>}

        </TabsContent>

        <TabsContent value="activity">
          <Card data-testid="card-ghl-activity">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-base">Latest messages and changes</CardTitle>
              {activity && <ReadAge asOf={activityRead.dataUpdatedAt} failed={activityRead.isError} refreshing={activityRead.isFetching} onRefresh={() => void activityRead.refetch()} testId="ghl-activity-age" />}
            </CardHeader>
            <CardContent>
              {!activity ? <Waiting query={activityRead} subject="Activity" />
                : activity.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground" data-testid="text-ghl-activity-empty">No GoHighLevel activity yet. Messages and changes appear here once it is connected.</p>
                : (
                  <Table data-testid="table-ghl-activity">
                    <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Direction</TableHead><TableHead>Channel</TableHead><TableHead>Subject</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {activity.map((entry) => (
                        <TableRow key={entry.id} data-testid={`row-ghl-activity-${entry.id}`}>
                          <TableCell className="whitespace-nowrap">{when(entry.createdAt as unknown as string, "—")}</TableCell>
                          <TableCell>{DIRECTIONS[entry.direction] ?? plainLabel(entry.direction)}</TableCell>
                          <TableCell>{plainLabel(entry.channel)}</TableCell>
                          <TableCell>{entry.subject || "No subject"}</TableCell>
                          <TableCell><Badge variant="outline">{plainLabel(entry.status)}</Badge></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="messages" className="space-y-4">
      <Card data-testid="card-message-templates">
        <CardHeader>
          <CardTitle className="text-base">Message templates</CardTitle>
        </CardHeader>
        <CardContent>
          {!templates ? <Waiting query={templatesRead} subject="Message templates" />
          : templates.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground" data-testid="text-templates-empty">No message templates yet. They appear here once a developer adds them.</p>
          ) : (
            <Table data-testid="table-message-templates">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Wording</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((t) => (
                  <TableRow key={t.id} data-testid={`row-template-${t.id}`}>
                    <TableCell className="text-sm font-medium">{t.name}</TableCell>
                    <TableCell className="text-sm">{plainLabel(t.category)}</TableCell>
                    <TableCell className="text-sm">{plainLabel(t.channel)}</TableCell>
                    <TableCell>
                      <Badge variant={t.isActive ? "default" : "secondary"} className="text-xs">
                        {t.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {canEditTemplates ? (
                        <Button variant="outline" size="sm" className="min-h-11" onClick={() => setEditingTemplateId(t.id)} data-testid={`button-edit-template-${t.id}`}>
                          Edit and preview
                        </Button>
                      ) : <span className="text-xs text-muted-foreground">Admin or manager</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <ReceiptWordingPreview canView={canEditTemplates} />
        </CardContent>
      </Card>
      <MessageTemplateEditor
        templateId={editingTemplateId}
        canEdit={canEditTemplates}
        canActivate={user?.role === "admin"}
        onClose={() => setEditingTemplateId(null)}
      />

      <ContentWorkspace canView={canEditTemplates} canPublish={user?.role === "admin"} />

      <InboundAcknowledgementCard canControl={user?.role === "admin"} />

        </TabsContent>

        <TabsContent value="stages">
      <Card data-testid="card-ghl-stage-map">
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">Pipeline stage mapping</CardTitle>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetchStages()}
                disabled={stagesLoading}
                className="gap-2"
                data-testid="button-refresh-stages"
              >
                {stagesLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Read GoHighLevel stages again
              </Button>
              {user?.role === "admin" && (
                <Button
                  size="sm"
                  onClick={() => saveStageMapMutation.mutate(draftStageMappings)}
                  disabled={saveStageMapMutation.isPending || !stageMapChanged || !savedStageMap}
                  className="gap-2"
                  data-testid="button-save-stage-map"
                >
                  {saveStageMapMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Save mapping
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Choose which GoHighLevel stage each CRM stage matches. Nothing is matched by name, and nothing changes in GoHighLevel.
          </p>

          {stageMapError && (
            <Alert variant="destructive">
              <AlertTriangle className="w-4 h-4" />
              <AlertDescription>The saved mapping could not be read. Saving is off until it loads.</AlertDescription>
            </Alert>
          )}
          {stagesError && (
            <Alert variant="destructive" data-testid="alert-stage-discovery-unavailable">
              <AlertTriangle className="w-4 h-4" />
              <AlertDescription>
                The CRM stages could not be read. Try again in a moment.
              </AlertDescription>
            </Alert>
          )}
          {savedStageMap?.legacyDeprecated && Object.keys(savedStageMap.legacyStageMap ?? {}).length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-100" data-testid="text-legacy-stage-map">
              An older mapping by stage name ({plural(Object.keys(savedStageMap.legacyStageMap ?? {}).length, "entry", "entries")}) is kept for reference only. It is not used.
            </div>
          )}
          {pipelineStages && !pipelineStages.pipelines?.length && (
            <p className="rounded-md border p-3 text-sm" role="status" data-testid="text-ghl-stages-unavailable">
              {pipelineStages.pipelinesStatus === "preparing" ? "Reading the GoHighLevel stages now." : connection === "unconfigured" ? "GoHighLevel is not connected, so there are no stages to match yet. Connect it first, then read the stages." : "The GoHighLevel stages could not be read, so mapping is off. Check the connection, then read them again."}
            </p>
          )}
          {pipelineStages?.pipelinesAsOf && <ReadAge asOf={pipelineStages.pipelinesAsOf} failed={pipelineStages.pipelinesStatus === "stale"} testId="ghl-stages-age" />}
          {localPipelineOptions.length > 1 && (
            <div className="max-w-xs space-y-1" data-testid="text-pipeline-id">
              <div className="text-xs text-muted-foreground">CRM pipeline</div>
              <Select value={selectedLocalPipeline} onValueChange={setSelectedLocalPipeline}>
                <SelectTrigger aria-label="CRM pipeline" className="min-h-11"><SelectValue placeholder="Choose a pipeline" /></SelectTrigger>
                <SelectContent>{localPipelineOptions.map((pipelineId) => <SelectItem key={pipelineId} value={pipelineId}>{plainLabel(pipelineId)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}

          {stagesLoading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading stages
            </div>
          )}
          {!stagesLoading && pipelineStages && visibleLocalStages.length === 0 && Boolean(pipelineStages.pipelines?.length) && (
            <p className="py-4 text-sm text-muted-foreground">The CRM has no pipeline stages to match yet. They appear here once a pipeline has stages.</p>
          )}
          {!stagesLoading && visibleLocalStages.length > 0 && (
            <div className="space-y-3" data-testid="table-stage-map">
              {visibleLocalStages.map((localStage) => {
                const current = draftStageMappings.find((mapping) =>
                  mapping.localPipelineId === localStage.pipeline && mapping.localStageId === localStage.id
                );
                const mappingKey = `${localStage.pipeline}:${localStage.id}`;
                const externalPipelineId = draftExternalPipelineIds[mappingKey] ?? current?.ghlPipelineId ?? pipelineStages?.pipelines?.[0]?.id ?? "";
                const selectedExternalPipeline = pipelineStages?.pipelines?.find((pipeline) => pipeline.id === externalPipelineId);
                return (
                  <div key={`${localStage.pipeline}-${localStage.id}`} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{localStage.stageName}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="mb-2">
                        <Select
                          value={externalPipelineId || "__unavailable"}
                          disabled={user?.role !== "admin" || !(pipelineStages?.pipelines?.length ?? 0)}
                          onValueChange={(ghlPipelineId) => {
                            setDraftExternalPipelineIds((previous) => ({ ...previous, [mappingKey]: ghlPipelineId }));
                            setDraftStageMappings((previous) => previous.filter((mapping) =>
                              !(mapping.localPipelineId === localStage.pipeline && mapping.localStageId === localStage.id)
                            ));
                          }}
                        >
                          <SelectTrigger aria-label={`GoHighLevel pipeline for ${localStage.stageName}`} data-testid={`select-ghl-pipeline-${localStage.id}`}>
                            <SelectValue placeholder="Choose a pipeline" />
                          </SelectTrigger>
                          <SelectContent>
                            {pipelineStages?.pipelines?.length
                              ? pipelineStages.pipelines.map((pipeline) => (
                                  <SelectItem key={pipeline.id} value={pipeline.id}>{pipeline.name}</SelectItem>
                                ))
                              : <SelectItem value="__unavailable" disabled>GoHighLevel pipelines not read</SelectItem>}
                          </SelectContent>
                        </Select>
                      </div>
                      <Select
                        value={current?.ghlPipelineId === externalPipelineId ? current.ghlStageId : "__unmapped"}
                        disabled={user?.role !== "admin" || !selectedExternalPipeline}
                        onValueChange={(ghlStageId) => {
                          setDraftStageMappings((previous) => {
                            const withoutCurrent = previous.filter((mapping) =>
                              !(mapping.localPipelineId === localStage.pipeline && mapping.localStageId === localStage.id)
                            );
                            if (ghlStageId === "__unmapped") return withoutCurrent;
                            return [...withoutCurrent, {
                              localPipelineId: localStage.pipeline,
                              localStageId: localStage.id,
                              ghlPipelineId: externalPipelineId,
                              ghlStageId,
                            }];
                          });
                        }}
                      >
                        <SelectTrigger aria-label={`GoHighLevel stage for ${localStage.stageName}`} data-testid={`select-ghl-stage-${localStage.id}`}>
                          <SelectValue placeholder="Choose a stage" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__unmapped">Not mapped</SelectItem>
                          {(selectedExternalPipeline?.stages ?? []).map((ghlStage) => (
                            <SelectItem key={ghlStage.id} value={ghlStage.id}>
                              {ghlStage.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

        </TabsContent>

        <TabsContent value="times">
          <Card data-testid="card-sla-configs">
            <CardHeader className="pb-2"><CardTitle className="text-base">Response time limits</CardTitle></CardHeader>
            <CardContent>
              {!slaConfigs ? <Waiting query={slaRead} subject="Response time limits" />
                : slaConfigs.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground" data-testid="text-sla-empty">No response time limits yet. Work is not timed until one is added.</p>
                : (
                  <Table data-testid="table-sla-configs">
                    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Applies to</TableHead><TableHead>Stage</TableHead><TableHead>Time allowed</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                    <TableBody>{slaConfigs.map((sla) => (
                      <TableRow key={sla.id} data-testid={`row-sla-${sla.id}`}>
                        <TableCell className="font-medium">{sla.name}</TableCell>
                        <TableCell>{plainLabel(sla.entityType)}</TableCell>
                        <TableCell>{sla.stage ? plainLabel(sla.stage) : "Any"}</TableCell>
                        <TableCell>{formatDurationMinutes(sla.maxDurationMinutes)}</TableCell>
                        <TableCell><Badge variant="outline">{sla.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                      </TableRow>))}</TableBody>
                  </Table>
                )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
