import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PauseCircle, RefreshCw } from "lucide-react";
import {
  BACKLOG_PROCESS_LIMITS, BACKLOG_STAGE_ORDER,
  type BacklogFamily, type BacklogProcessRequest, type BacklogProcessResponse, type BacklogState,
  type BacklogStageSummary, type CanonicalEnrichmentBacklog,
} from "@shared/canonical-enrichment-backlog";
import {
  EXACT_RELEASE_JOURNEY_DAYS, EXACT_RELEASE_MAX_RECIPIENTS,
  type LaunchInventoryPopulation, type LaunchInventoryProgress, type SfpLaunchInventory,
} from "@shared/sfp-launch-inventory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { ReleaseRecipientReview, type ReleaseReviewRecipient } from "@/components/dashboard/ReleaseRecipientReview";
import { Textarea } from "@/components/ui/textarea";
import { parseEnrollmentIds, TargetedHeldRefresh } from "@/components/dashboard/TargetedHeldRefresh";
import { ReadProgress } from "@/components/crm/ReadProgress";
import { describeInventoryProgress } from "@/lib/read-progress";
import { NamedDisclosure, PopulationStagesGuide } from "@/components/crm/CountContractCard";

const numberFormat = new Intl.NumberFormat("en-US");
const n = (value: number) => numberFormat.format(value);
const OLDER_RUN = "Unavailable for this older run";
/** Finite counts only; anything else is explicitly unavailable, never NaN and never a fabricated zero. */
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? n(value) : OLDER_RUN);
const humanize = (value: string) => value.replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
const when = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Timestamp unavailable"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
};

const STATE_COLUMNS: { key: BacklogState; label: string; hint: string }[] = [
  { key: "eligible_now", label: "Eligible now", hint: "Can be worked by the next ordinary pass" },
  { key: "waiting", label: "Waiting", hint: "Already in progress or inside a remembered interval" },
  { key: "retryable", label: "Retryable", hint: "An earlier attempt expired or failed and will run again" },
  { key: "held", label: "Held", hint: "A specific blocker must clear first" },
];

const COST_LABEL = { retained_evidence: "Uses retained evidence", free: "No provider cost", provider: "Provider work" } as const;

function Funnel({ data }: { data: CanonicalEnrichmentBacklog }) {
  const f = data.funnel;
  const steps = [
    { label: "Supported business links", value: f.supportedBusinessLinks.contacts, note: `${n(f.supportedBusinessLinks.businesses)} businesses · contacts independently linked to a business` },
    { label: "Current accepted verticals", value: f.currentAcceptedVerticals.businesses, note: `${n(f.currentAcceptedVerticals.withSupportedLinkedContact)} have a supported linked contact` },
    { label: "Selected recipients", value: f.selectedRecipients, note: "Chosen by recipient preparation" },
    { label: "Pending validation", value: f.pendingValidation, note: "Selected; waiting for a validation answer" },
    { label: "Ready, held", value: f.readyHeld, note: "Prepared and held; outbound is paused" },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {steps.map((step, index) => (
        <div key={step.label} className="rounded-xl border border-border/70 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{index + 1}. {step.label}</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight">{n(step.value)}</p>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">{step.note}</p>
        </div>
      ))}
    </div>
  );
}

function FamilyCard({ family }: { family: BacklogFamily }) {
  const stages = BACKLOG_STAGE_ORDER
    .map(key => family.stages.find(s => s.stage === key))
    .filter((s): s is BacklogStageSummary => !!s);
  const totals = STATE_COLUMNS.map(col => ({ ...col, value: stages.reduce((sum, s) => sum + s[col.key], 0) }));
  const done = stages.reduce((sum, s) => sum + s.done, 0);
  const blockers = family.reasons.filter(r => r.state === "held").sort((a, b) => b.count - a.count).slice(0, 5);
  return (
    <details className="rounded-xl border border-border/70 bg-card p-4" data-testid={`backlog-family-${family.key}`}>
      <summary className="cursor-pointer">
        <span className="font-semibold">{family.label}</span>
        <span className="ml-2 font-mono text-sm text-muted-foreground">{n(family.total)} {family.unit}</span>
        <span className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          {totals.map(t => <span key={t.key}><span className="font-mono text-foreground">{n(t.value)}</span> {t.label.toLowerCase()}</span>)}
          <span><span className="font-mono text-foreground">{n(done)}</span> done</span>
        </span>
      </summary>
      <p className="mt-3 text-sm text-muted-foreground">{family.handoff}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.1em] text-muted-foreground">
              <th className="py-1 pr-3 font-semibold">Next step</th>
              {STATE_COLUMNS.map(c => <th key={c.key} className="px-2 py-1 text-right font-semibold" title={c.hint}>{c.label}</th>)}
              <th className="px-2 py-1 text-right font-semibold">Done</th>
            </tr>
          </thead>
          <tbody>
            {stages.map(s => (
              <tr key={s.stage} className="border-t border-border/50">
                <td className="py-1.5 pr-3">{s.label}</td>
                {STATE_COLUMNS.map(c => <td key={c.key} className="px-2 py-1.5 text-right font-mono">{s[c.key] ? n(s[c.key]) : "–"}</td>)}
                <td className="px-2 py-1.5 text-right font-mono">{s.done ? n(s.done) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {blockers.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Largest specific blockers</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {blockers.map(r => (
              <li key={`${r.stage}|${r.code}`} className="flex items-baseline justify-between gap-4">
                <span className="text-muted-foreground">{r.label}</span>
                <span className="font-mono">{n(r.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}

/** HTTP 4xx means the server rejected the request; anything else leaves the effect unconfirmed. */
const definitivelyRejected = (error: unknown) => error instanceof Error && /^4\d\d:/.test(error.message);
const auditNote = (result: any) => result?.audit === "failed"
  ? " The change is committed, but its audit record could not be written; tell an administrator." : "";

export function ProcessPanel({ isAdmin, last, lastUnavailable = false }: { isAdmin: boolean; last: CanonicalEnrichmentBacklog["lastPriorityRun"]; lastUnavailable?: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<BacklogProcessRequest["scope"]>("local_only");
  const [maxRows, setMaxRows] = useState<number>(BACKLOG_PROCESS_LIMITS.maxRows.default);
  const [timeBudgetSeconds, setTimeBudgetSeconds] = useState<number>(BACKLOG_PROCESS_LIMITS.timeBudgetSeconds.default);
  const limits = BACKLOG_PROCESS_LIMITS;
  const valid = Number.isInteger(maxRows) && maxRows >= limits.maxRows.min && maxRows <= limits.maxRows.max
    && Number.isInteger(timeBudgetSeconds) && timeBudgetSeconds >= limits.timeBudgetSeconds.min
    && timeBudgetSeconds <= limits.timeBudgetSeconds.max;
  // One request ID per normalized payload, kept across an unconfirmed outcome so a repeat is recognized by the
  // server instead of queueing a second pass. A changed payload gets a new ID; a settled outcome clears it.
  const intent = useRef<{ key: string; id: string } | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      const key = JSON.stringify({ scope, maxRows, timeBudgetSeconds });
      if (intent.current?.key !== key) intent.current = { key, id: crypto.randomUUID() };
      return (await apiRequest("POST", "/api/canonical-enrichment/backlog/process",
        { scope, maxRows, timeBudgetSeconds, commandId: intent.current.id })).json() as Promise<BacklogProcessResponse>;
    },
    onSuccess: (result) => {
      intent.current = null;
      toast({ title: result.alreadyQueued ? "Already requested" : "Queued", description: result.message + auditNote(result) });
      queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/backlog"] });
      queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/backlog-process-history"] });
    },
    onError: (error: Error) => {
      if (/QUEUE_UNAVAILABLE/.test(error.message)) {
        intent.current = null;
        toast({ title: "Nothing was queued", description: "The background worker queue is not available from this server. Ordinary scheduled passes continue.", variant: "destructive" });
      } else if (definitivelyRejected(error)) {
        intent.current = null;
        toast({ title: "Request rejected", description: error.message, variant: "destructive" });
      } else {
        // Unknown outcome: the pass may have been queued. Repeating the same request is recognized, not queued twice.
        toast({ title: "Request not confirmed", variant: "destructive",
          description: "The pass may have been queued. Check the last requested pass below, or repeat the same request: it is recognized and cannot be queued twice." });
        queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/backlog"] });
        queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/backlog-process-history"] });
      }
    },
  });
  return (
    <section className="rounded-xl border border-border/70 bg-card p-5" data-testid="backlog-process-panel">
      <h3 className="font-semibold">Process highest-priority backlog (optional)</h3>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
        Ordinary scheduled passes already work this backlog automatically; you never need this button. It asks the
        same background worker for a larger pass now: a staged-email batch of up to the row limit below, repeated
        recipient-selection passes, and nothing that sends. The time budget applies to the staged-email stage and,
        separately, to starting further recipient-selection passes; a pass already started finishes. Work already stored is reused, and nothing is bought twice.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Scope</span>
          <select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={scope}
            onChange={e => setScope(e.target.value as BacklogProcessRequest["scope"])} disabled={!isAdmin}>
            <option value="local_only">Local work only (no provider calls)</option>
            <option value="local_and_governed_providers">Local work, then provider passes under existing limits</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Max staged emails ({limits.maxRows.min}–{limits.maxRows.max})
          </span>
          <input type="number" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={maxRows} min={limits.maxRows.min} max={limits.maxRows.max} step={100}
            onChange={e => setMaxRows(Number(e.target.value))} disabled={!isAdmin} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Time budget, seconds ({limits.timeBudgetSeconds.min}–{limits.timeBudgetSeconds.max})
          </span>
          <input type="number" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={timeBudgetSeconds} min={limits.timeBudgetSeconds.min} max={limits.timeBudgetSeconds.max} step={30}
            onChange={e => setTimeBudgetSeconds(Number(e.target.value))} disabled={!isAdmin} />
        </label>
      </div>
      {scope === "local_and_governed_providers" && (
        <p className="mt-3 text-sm text-muted-foreground">
          Provider passes still obey the existing pauses, allowances and approvals. If one is closed, it does not run and
          nothing is queued around it.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => mutation.mutate()} disabled={!isAdmin || !valid || mutation.isPending}>
          {mutation.isPending ? "Requesting…" : "Process highest-priority backlog"}
        </Button>
        {!isAdmin && <span className="text-sm text-muted-foreground">Only administrators can request a pass.</span>}
        {isAdmin && !valid && <span className="text-sm text-destructive">Enter whole numbers within the ranges shown.</span>}
      </div>
      {lastUnavailable && (
        <p role="alert" className="mt-4 text-sm text-destructive" data-testid="backlog-last-run-unavailable">
          The last requested pass could not be read. That is unknown, not "no previous run".
        </p>
      )}
      {last && (
        <div className="mt-4 rounded-lg border border-border/60 bg-muted/30 p-3 text-sm" data-testid="backlog-last-run">
          <p className="font-medium">Last requested pass · finished {when(last.finishedAt)}</p>
          <p className="mt-1 text-muted-foreground">
            {last.staged
              ? `Staged emails: ${count(last.staged.examined)} examined, ${
                  typeof last.staged.created === "number" && typeof last.staged.linkedExisting === "number"
                    ? n(last.staged.created + last.staged.linkedExisting) : OLDER_RUN} linked to contacts, ${count(last.staged.held)} held, ${count(last.staged.failed)} failed. `
              : "Staged emails were not processed in that pass. "}
            Recipient selection: {typeof last.preparationPasses === "number" && Number.isFinite(last.preparationPasses)
              ? `${last.preparationPasses} pass${last.preparationPasses === 1 ? "" : "es"}` : OLDER_RUN}, {count(last.prepared)} recipients prepared.
            {" "}Provider passes: {humanize(last.providerTicks)}.
          </p>
        </div>
      )}
    </section>
  );
}

function PopulationCard({ title, note, pop }: { title: string; note: string; pop: LaunchInventoryPopulation }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight">{n(pop.qualified)} <span className="text-sm font-normal text-muted-foreground">of {n(pop.recorded)} pass every check now</span></p>
      <p className="mt-1 text-xs text-muted-foreground">
        {n(pop.qualifiedBusinesses)} businesses · {n(pop.primaryRecipients)} primary recipients · {n(pop.alternates)} alternates
      </p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{note}</p>
      {pop.blocked.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs">
          {pop.blocked.slice(0, 6).map(r => (
            <li key={`${r.gate}-${r.code}`} className="flex justify-between gap-3">
              <span>{r.label}</span><span className="font-mono">{n(r.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface ReleaseRecordView {
  releaseId: string; releasedAt: string; admissionClosesAt: string; journeyExpiresAt: string;
  admissionClosedAt: string | null; journeyEndedAt: string | null; revokedAt: string | null; enrollmentIds: number[];
}
interface ReleaseStatus {
  releases: ReleaseRecordView[]; latest: ReleaseRecordView | null; admissionOpen: boolean; live: boolean;
  sequenceReleasePending?: boolean;
  retryableFirstTouches?: number[];
  journeys: Record<string, number>; holds: Record<string, number>;
  heldEnrollments: Array<{ id: number; hold: string; holdAt: string | null }>;
  policy: { maxRecipientsPerRelease: number; maxAdmissionWindowHours: number; journeyDays: number };
  capacity: { identityRemaining: number | null; identityLimit: number | null; globalRemaining: number; globalCeiling: number; committedNext24h: number; committedFirstEmails: number; remaining: number; limitedBy: string; sender: { emailAddress: string; usable: boolean } | null; scheduledByDay?: Array<{ day: string; nextSteps: number }> } | null;
}
interface ReleasePreview {
  commandKey?: string; snapshotHash: string; size: number; dailyCapacityRemaining: number; qualifiedPrimaryRecipients: number;
  continuations: number; notes: string[]; reviewRecipients?: ReleaseReviewRecipient[];
  additionalBatch?: { expiresInHours: number; journeyDays: number; excludedEnrollmentIds: number[] };
  exactRelease?: { enrollmentIds: number[]; expiresInHours: number; journeyDays: number };
}
const JOURNEY_LABELS: Record<string, string> = {
  in_progress: "In progress", journey_expired: "Journey period ended (can be continued)", package_content_changed: "Held: content changed (can be continued)",
  validation_not_current: "Held: validation lapsed (can be continued)", revoked: "Revoked", recipient_facts_changed: "Stopped: recipient facts changed",
  binding_changed: "Stopped: approved binding changed", duplicate_journey: "Stopped: duplicate address or business", completed: "Completed", paused: "Paused", cancelled: "Cancelled",
};
const HOLD_LABELS: Record<string, string> = {
  UNCERTAIN_DELIVERY: "Delivery outcome unknown", REPEATED_UNSENT: "Repeated send failures", SEND_ATTEMPT_FAILED: "Send attempt failed",
};

const releaseDayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export function ReleasePanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(50);
  const [hours, setHours] = useState(24);
  const [useExactIds, setUseExactIds] = useState(false);
  const [idText, setIdText] = useState("");
  const [excludedIdText, setExcludedIdText] = useState("");
  const [preview, setPreview] = useState<ReleasePreview | null>(null);
  // A repeated request is answered with the release it already created. That is shown as its own persistent
  // state (not only a toast) so it is never read as a second, new release.
  const [replayed, setReplayed] = useState(false);
  const { data: status, isLoading, isError, error: statusError, refetch: refetchStatus, isFetching: statusFetching } = useQuery<ReleaseStatus>({
    queryKey: ["/api/canonical-enrichment/release"], staleTime: 60_000, refetchOnWindowFocus: false,
  });
  const statusDenied = isError && statusError instanceof Error && /^40[13]\b/.test(statusError.message);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/release"] });
    queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/launch-inventory"] });
  };
  const fail = (error: unknown) => {
    if (definitivelyRejected(error)) {
      toast({ title: "Release request rejected", variant: "destructive",
        description: error instanceof Error ? error.message : "The server rejected the request." });
      return;
    }
    // Outcome unknown: it may have committed. Re-read the state; the preview and its request key are kept so a
    // repeat replays the same release instead of starting another.
    refresh();
    toast({ title: "Release not confirmed", variant: "destructive",
      description: "The request may have committed. Check the release status above. Repeating the same request is safe; it replays the same release." });
  };
  const previewMutation = useMutation({
    mutationFn: async (request: { limit: number; enrollmentIds?: number[]; expiresInHours?: number; additionalBatch?: boolean; excludedEnrollmentIds?: number[] }) =>
      (await apiRequest("POST", "/api/canonical-enrichment/release/preview", request)).json() as Promise<ReleasePreview>,
    onSuccess: p => { setReplayed(false); setPreview({ ...p, commandKey: crypto.randomUUID() }); }, onError: fail,
  });
  const executeMutation = useMutation({
    mutationFn: async (approved: ReleasePreview) => (await apiRequest("POST", "/api/canonical-enrichment/release/execute", {
      limit: approved.exactRelease?.enrollmentIds.length ?? (approved.additionalBatch ? approved.size : limit),
      snapshotHash: approved.snapshotHash,
      expiresInHours: approved.exactRelease?.expiresInHours ?? approved.additionalBatch?.expiresInHours ?? hours,
      additionalBatch: approved.additionalBatch ? true : undefined,
      excludedEnrollmentIds: approved.additionalBatch?.excludedEnrollmentIds,
      enrollmentIds: approved.exactRelease?.enrollmentIds,
    }, { "Idempotency-Key": approved.commandKey! })).json(),
    onSuccess: (result: any) => { setPreview(null); setReplayed(result?.replayed === true); refresh(); toast({ title: result?.replayed ? "Replayed: this release was already committed" : "Recipients released", description: "They are active inside paused sequences and still need every send check; the outbound pause is unchanged." + auditNote(result) }); },
    onError: fail,
  });
  const revokeMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/canonical-enrichment/release/revoke")).json(),
    onSuccess: (result: any) => { setReplayed(false); refresh(); toast({ title: "Release revoked", description: "Unsent recipients returned to held; started journeys stopped where they are." + auditNote(result) }); },
    onError: fail,
  });
  const approveSequenceMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/admin/queue-holds/release-approval", {
      logical_job_keys: ["sequences"],
    })).json(),
    onSuccess: () => { refresh(); toast({ title: "Sending approved" }); },
    onError: fail,
  });
  const retryUnsent = useMutation({
    mutationFn: async (request: { releaseId: string; enrollmentIds: number[] }) =>
      (await apiRequest("POST", "/api/canonical-enrichment/release/retry-unsent", request)).json(),
    onSuccess: (result: { enrollmentIds: number[] }) => {
      refresh();
      toast({ title: `${n(result.enrollmentIds.length)} unsent emails queued`, description: auditNote(result).trim() || undefined });
    },
    onError: (error: Error) => {
      refresh();
      toast({ title: "Retry could not be confirmed", description: error.message, variant: "destructive" });
    },
  });
  const resolveMutation = useMutation({
    mutationFn: async (v: { id: number; resolution: string }) =>
      (await apiRequest("POST", `/api/canonical-enrichment/release/enrollments/${v.id}/resolve`, { resolution: v.resolution })).json(),
    onSuccess: (result: any) => { refresh(); toast({ title: "Hold resolved", description: auditNote(result).trim() || undefined }); }, onError: fail,
  });
  const maxSize = status?.policy.maxRecipientsPerRelease ?? 1;
  const maxHours = status?.policy.maxAdmissionWindowHours ?? 72;
  const exactMax = Math.min(maxSize, EXACT_RELEASE_MAX_RECIPIENTS);
  const exactIds = useExactIds ? parseEnrollmentIds(idText) : null;
  const exactInputValid = Boolean(exactIds?.length && exactIds.length <= exactMax && Number.isInteger(hours) && hours >= 1 && hours <= maxHours);
  const releaseBusy = previewMutation.isPending || executeMutation.isPending;
  const exactPreview = preview?.exactRelease;
  const exactPreviewMatches = Boolean(preview && exactPreview && exactIds &&
    exactPreview.journeyDays === EXACT_RELEASE_JOURNEY_DAYS && exactPreview.expiresInHours === hours &&
    preview.size === exactIds.length && exactPreview.enrollmentIds.length === exactIds.length &&
    preview.reviewRecipients?.length === exactIds.length && exactIds.every(id =>
      exactPreview.enrollmentIds.includes(id) && preview.reviewRecipients?.some(recipient => recipient.enrollmentId === id)));
  const cap = status?.capacity ?? null;
  const nextBatchSize = Math.min(maxSize, cap?.remaining ?? 0);
  const excludedIds = excludedIdText.trim() ? parseEnrollmentIds(excludedIdText) : [];
  const mailboxCapacity = cap?.identityLimit === null ? "no mailbox limit"
    : cap ? `${n(cap.identityRemaining ?? 0)} of ${n(cap.identityLimit ?? 0)} mailbox sends left` : "";
  const latest = status?.latest ?? null;
  const retryableFirstTouches = status?.retryableFirstTouches ?? [];
  return (
    <div className="mt-3 rounded-xl border bg-card p-4 sm:p-6" data-testid="release-panel">
      <h2 className="text-xl font-semibold tracking-tight">Review & release</h2>
      <p className="mt-1 text-sm text-muted-foreground">Preview recipients and their emails before approving a batch. The sending controls apply at dispatch.</p>
      {isLoading && <p className="mt-3 text-sm text-muted-foreground" data-testid="release-loading">Reading release state…</p>}
      {isError && (
        <p role="alert" className="mt-3 text-sm text-destructive" data-testid={statusDenied ? "release-denied" : "release-error"}>
          {statusDenied
            ? "Your account is not permitted to read or change releases."
            : "The release state could not be read. Nothing is shown as released, and release controls stay off until it loads."}
          {!statusDenied && <Button className="ml-3" variant="outline" size="sm" onClick={() => void refetchStatus()} disabled={statusFetching}>Retry</Button>}
        </p>
      )}
      {replayed && (
        <p className="mt-3 text-sm" role="status" data-testid="release-replayed">
          Replayed: this request matched a release that was already committed. No new release was created.
        </p>
      )}
      {status && (() => {
        // Exactly one authoritative state is named so expired, revoked and open are never confused.
        const state = !latest ? "none" : latest.revokedAt ? "revoked" : status.admissionOpen ? "open"
          : status.live ? "admission_closed" : "expired";
        const copy = {
          none: "No release has been made.",
          open: `Release open: admission closes ${(latest?.admissionClosesAt ? when(latest?.admissionClosesAt) : "an unknown time")}.`,
          admission_closed: `Admission window closed; journeys run until ${(latest?.journeyExpiresAt ? when(latest?.journeyExpiresAt) : "an unknown time")}. A new release is allowed.`,
          expired: `Release expired: the journey period ended ${(latest?.journeyExpiresAt ? when(latest?.journeyExpiresAt) : "an unknown time")}. A new release is allowed.`,
          revoked: `Release revoked ${(latest?.revokedAt ? when(latest?.revokedAt) : "an unknown time")}. Unsent recipients returned to held.`,
        }[state];
        return <p className="mt-3 text-sm font-medium" role="status" data-testid={`release-state-${state}`}>{copy}</p>;
      })()}
      {status && (
        <>
          {cap && <div className="mt-5 overflow-hidden rounded-xl bg-primary text-primary-foreground">
            <dl className="grid grid-cols-1 gap-px bg-primary-foreground/20 sm:grid-cols-3">
              {[
                { label: "Follow-ups due in the next 24 hours", value: cap.committedNext24h - cap.committedFirstEmails },
                { label: "Room for new contacts today", value: cap.remaining },
                { label: "Daily new-contact limit", value: cap.globalCeiling },
              ].map(metric => <div key={metric.label} className="bg-primary px-5 py-4">
                <dt className="text-sm font-medium">{metric.label}</dt>
                <dd className="mt-1 text-3xl font-semibold tabular-nums">{n(metric.value)}</dd>
              </div>)}
            </dl>
          </div>}
          {cap?.scheduledByDay && <details className="mt-4 rounded-lg border px-4">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Scheduled next steps · 7 days</summary>
            <p className="pb-2 text-sm text-muted-foreground">Currently queued steps, including overdue steps under today. Future steps enter this view as each journey advances.</p>
            {cap.scheduledByDay.length ? <dl className="grid gap-2 pb-4 sm:grid-cols-4">
              {cap.scheduledByDay.map(day => <div key={day.day} className="rounded-md bg-muted/50 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{releaseDayFormat.format(new Date(day.day + "T12:00:00Z"))}</dt>
                <dd className="font-semibold tabular-nums">{n(day.nextSteps)}</dd>
              </div>)}
            </dl> : <p className="pb-4 text-sm">No scheduled steps in this window.</p>}
          </details>}
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="release-status">
            <div><dt className="inline text-muted-foreground">Admission window: </dt>
              <dd className="inline">{status.admissionOpen && latest ? `open until ${when(latest.admissionClosesAt)}` : latest ? `closed${latest.revokedAt ? " (revoked)" : ""}` : "no release yet"}</dd></div>
            <div><dt className="inline text-muted-foreground">Journey period: </dt>
              <dd className="inline">{latest ? (latest.revokedAt ? "revoked" : status.live ? `ends ${when(latest.journeyExpiresAt)}` : `ended ${when(latest.journeyExpiresAt)}`) : "none"} ({status.policy.journeyDays} days for count-based releases)</dd></div>
            <div><dt className="inline text-muted-foreground">Sender capacity today: </dt>
              <dd className="inline">{cap ? `${n(cap.remaining)} new contacts can be released (${cap.sender?.emailAddress ?? "no sender"}: ${mailboxCapacity}; ${n(cap.globalRemaining)} of ${n(cap.globalCeiling)} first emails left, ${n(cap.committedFirstEmails)} already queued)` : "unavailable"}</dd></div>
            <div><dt className="inline text-muted-foreground">Journeys: </dt>
              <dd className="inline">{Object.keys(status.journeys).length === 0 ? "none" : Object.entries(status.journeys).map(([k, v]) => `${JOURNEY_LABELS[k] ?? k}: ${n(v)}`).join(" · ")}</dd></div>
          </dl>
          {status.admissionOpen && status.sequenceReleasePending && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">The released emails are waiting for approval to send.</p>
              <Button size="sm" variant="outline" disabled={approveSequenceMutation.isPending || revokeMutation.isPending}
                onClick={() => approveSequenceMutation.mutate()}>Start sending</Button>
            </div>
          )}
          {latest && retryableFirstTouches.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">
                {n(retryableFirstTouches.length)} approved emails stopped before a send was attempted.
              </p>
              <Button size="sm" variant="outline" disabled={retryUnsent.isPending || revokeMutation.isPending || statusFetching}
                onClick={() => retryUnsent.mutate({ releaseId: latest.releaseId, enrollmentIds: retryableFirstTouches })}>
                Retry {n(retryableFirstTouches.length)} unsent emails
              </Button>
            </div>
          )}
          {status.heldEnrollments.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm" data-testid="release-holds">
              {status.heldEnrollments.map(h => (
                <li key={h.id} className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{HOLD_LABELS[h.hold] ?? h.hold}</Badge><span className="font-mono text-xs">enrollment {h.id}</span>
                  {h.hold === "UNCERTAIN_DELIVERY" ? (<>
                    <Button size="sm" variant="outline" disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: h.id, resolution: "delivered" })}>Confirmed delivered</Button>
                    <Button size="sm" variant="outline" disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: h.id, resolution: "not_delivered" })}>Confirmed not delivered</Button>
                  </>) : (
                    <Button size="sm" variant="outline" disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: h.id, resolution: "clear_hold" })}>Resume</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!status.admissionOpen && (
            <div className="mt-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={useExactIds} disabled={releaseBusy}
                  onChange={e => { setUseExactIds(e.target.checked); setPreview(null); }} />
                Release exact enrollment IDs
              </label>
              {useExactIds && (
                <label className="mt-2 block text-sm">
                  Release enrollment IDs
                  <Textarea className="mt-1" rows={3} maxLength={560} value={idText} disabled={releaseBusy}
                    onChange={e => { setIdText(e.target.value); setPreview(null); }} />
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Enter up to {exactMax} unique IDs separated by commas or spaces. Every recipient must pass. The journey lasts {EXACT_RELEASE_JOURNEY_DAYS} days.
                  </span>
                </label>
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-3">
            {status.live && (
              <Button variant="outline" size="sm" onClick={() => revokeMutation.mutate()} disabled={revokeMutation.isPending}>Revoke and re-hold</Button>
            )}
            {!status.admissionOpen && (<>
              {!useExactIds && <label className="text-sm"><span className="mb-1 block text-xs text-muted-foreground">Recipients (1–{maxSize})</span>
                <input type="number" min={1} max={maxSize} value={limit} disabled={releaseBusy} onChange={e => { setLimit(Number(e.target.value)); setPreview(null); }}
                  className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-sm" /></label>}
              <label className="text-sm"><span className="mb-1 block text-xs text-muted-foreground">Admission window, hours (1–{maxHours})</span>
                <input type="number" min={1} max={maxHours} value={hours} disabled={releaseBusy}
                  onChange={e => { setHours(Number(e.target.value)); if (useExactIds) setPreview(null); }}
                  className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-sm" /></label>
              <Button variant="outline" size="sm" onClick={() => {
                setPreview(null);
                previewMutation.mutate(useExactIds && exactIds ? { limit: exactIds.length, enrollmentIds: exactIds, expiresInHours: hours } : { limit });
              }} disabled={releaseBusy || (useExactIds && !exactInputValid)}>Preview</Button>
              {preview && !preview.additionalBatch && (!useExactIds || exactPreviewMatches) && (
                <Button size="sm" onClick={() => executeMutation.mutate(preview)} disabled={releaseBusy || preview.size === 0}>
                  Release {n(preview.size)} recipient{preview.size === 1 ? "" : "s"}
                </Button>
              )}
            </>)}
          </div>
          {nextBatchSize > 0 && !useExactIds && (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Skip flagged recipients (optional)</span>
                <input type="text" className="w-60 rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                  value={excludedIdText} placeholder="Recipient IDs, separated by commas" maxLength={560} disabled={releaseBusy} aria-invalid={excludedIds === null}
                  onChange={e => { setExcludedIdText(e.target.value); setPreview(null); }} />
              </label>
              <Button variant="outline" size="sm" disabled={releaseBusy || statusFetching || excludedIds === null} onClick={() => {
                if (!excludedIds) return;
                setPreview(null);
                previewMutation.mutate({ limit: nextBatchSize, expiresInHours: Math.min(24, maxHours), additionalBatch: true,
                  ...(excludedIds.length ? { excludedEnrollmentIds: excludedIds } : {}) });
              }}>
                Preview next {n(nextBatchSize)} recipients
              </Button>
              {preview?.additionalBatch && (
                <Button size="sm" disabled={releaseBusy || statusFetching} onClick={() => executeMutation.mutate(preview)}>
                  Release {n(preview.size)} new recipients
                </Button>
              )}
            </div>
          )}
          {preview && (!status.admissionOpen || preview.additionalBatch) && (
            <>
              <p className="mt-2 text-xs text-muted-foreground" data-testid="release-preview">
                {exactPreview ? `${n(preview.size)} exact enrollment IDs · ${exactPreview.journeyDays}-day journey`
                  : preview.additionalBatch ? `${n(preview.size)} new recipients · ${preview.additionalBatch.journeyDays}-day sequence`
                    : `${n(preview.size)} selected of ${n(preview.qualifiedPrimaryRecipients)} primary candidates`}
                {preview.continuations > 0 ? ` (${n(preview.continuations)} continuing an earlier journey)` : ""}; room for {n(preview.dailyCapacityRemaining)} new contacts today.
              </p>
              {preview.reviewRecipients && <ReleaseRecipientReview key={preview.commandKey} recipients={preview.reviewRecipients} />}
            </>
          )}
          <TargetedHeldRefresh onStart={() => setPreview(null)} />
        </>
      )}
    </div>
  );
}

/** Splits an apiRequest-style "503: {json}" error into a short typed code and its raw text for diagnostics. */
function readErrorDetail(error: unknown): { code: string | null; raw: string; progress: { evaluated: number; total: number } | null } {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const json = raw.slice(raw.indexOf("{"));
  try {
    const parsed = JSON.parse(json);
    const p = parsed?.progress;
    const progress = p && Number.isSafeInteger(p.evaluated) && Number.isSafeInteger(p.total) && p.total > 0 ? { evaluated: p.evaluated, total: p.total } : null;
    return { code: typeof parsed?.code === "string" ? parsed.code : null, raw, progress };
  }
  catch { return { code: null, raw, progress: null }; }
}

function ReadFailureNotice({ code, raw, headline, onRetry, busy, testId }:
  { code: string | null; raw: string; headline: string; onRetry: () => void; busy: boolean; testId: string }) {
  return <div role="alert" className="rounded-xl border border-destructive/25 bg-card p-4 text-sm text-muted-foreground" data-testid={testId}>
    <span>{headline}</span>
    <Button className="ml-3" variant="outline" size="sm" onClick={onRetry} disabled={busy}>Retry</Button>
    <details className="mt-2 text-xs" data-testid={`${testId}-diagnostics`}>
      <summary className="cursor-pointer">Diagnostics{code ? `: ${code}` : ""}</summary>
      <pre className="mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-words font-mono">{raw || "No response body."}</pre>
    </details>
  </div>;
}

/**
 * The release panel is its own read (`/api/canonical-enrichment/release`). It is mounted once, as a sibling of the
 * inventory section, so it is present while the inventory loads, fails or times out.
 */
function LaunchInventory({ isAdmin }: { isAdmin: boolean }) {
  return <div data-testid="launch-inventory-and-release">
    <LaunchInventorySection />
    {isAdmin && <ReleasePanel />}
  </div>;
}

function LaunchInventorySection() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<SfpLaunchInventory>({
    queryKey: ["/api/canonical-enrichment/launch-inventory"],
    // No background recount: the aggregate refreshes only on entry or an explicit refresh.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  // Progress is an in-memory report from the server about the read already running; it never starts or recounts one.
  // It is watched only while this read is busy, at a slow fixed cadence, and a failed progress read is simply not shown.
  const busy = isLoading || isFetching;
  const progress = useQuery<LaunchInventoryProgress>({
    queryKey: ["/api/canonical-enrichment/launch-inventory/progress"],
    enabled: busy, refetchInterval: busy ? 3000 : false, staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const progressDetail = describeInventoryProgress(progress.data);
  const progressNotice = <ReadProgress active={busy} label="Reading the launch inventory." deadlineMs={progress.data?.deadlineMs}
    detail={progressDetail} testId="launch-inventory-progress" />;
  if (isLoading) return <div className="space-y-2" data-testid="launch-inventory-loading" aria-busy="true">
    <div className="h-40 animate-pulse rounded-xl border border-border/60 bg-card" />
    {progressNotice}
  </div>;
  if (isError || !data) {
    const detail = readErrorDetail(error);
    const timedOut = detail.code === "LAUNCH_INVENTORY_DEADLINE_EXCEEDED";
    return <ReadFailureNotice testId="launch-inventory-unavailable" code={detail.code} raw={detail.raw}
      headline={timedOut
        ? `The launch inventory took too long and was stopped, so nothing is shown.${detail.progress
          ? ` ${n(detail.progress.evaluated)} of ${n(detail.progress.total)} contact checks had finished and are kept.`
          : " Checks already finished are kept."} Retry to continue from them. Release state below is a separate read.`
        : "The launch inventory could not be read, so nothing is shown. Nothing has been inferred. Release state below is a separate read."}
      onRetry={() => refetch()} busy={isFetching} />;
  }
  return (
    <section data-testid="launch-inventory">
      <h2 className="text-xl font-semibold tracking-tight">Launch inventory</h2>
      <p className="mb-4 mt-1 max-w-3xl text-sm text-muted-foreground">
        Prepared recipients re-checked now against every launch requirement. A recipient that passes is not authorized to send;
        sending stays held until an operator releases it. Observed {when(data.observedAt)}.
        <Button className="ml-3" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} data-testid="button-refresh-launch-inventory">
          Refresh inventory
        </Button>
      </p>
      {isFetching && <div className="-mt-2 mb-3">{progressNotice}</div>}
      <div className="grid gap-3 lg:grid-cols-2">
        <PopulationCard title="Ready, held" pop={data.readyHeld}
          note="Validated, owned paused membership in place." />
        <PopulationCard title="Pending validation" pop={data.pendingValidation}
          note="Checked on every rule except validation and membership." />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Before anything can send</p>
          <ul className="mt-3 space-y-2 text-sm">
            {data.releaseBlockers.map(b => (
              <li key={b.key}>
                <span className="font-medium">{b.label}</span>{" "}
                <Badge variant={b.state === "ok" ? "outline" : "secondary"}>{b.state === "ok" ? "Clear" : b.state === "blocked" ? "Blocked" : "Unknown"}</Badge>
                <p className="text-xs leading-5 text-muted-foreground">{b.detail}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {data.sender.daysOfFirstTouches === null
              ? "No daily sending capacity, so the time to send first touches cannot be estimated."
              : `At ${n(data.sender.dailyCapacity)} messages per day, ${n(data.readyHeld.primaryRecipients)} primary recipients are about ${data.sender.daysOfFirstTouches} days of first touches.`}
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Qualified ready-held businesses by county and vertical</p>
          {data.byCountyAndVertical.length === 0
            ? <p className="mt-3 text-sm text-muted-foreground">No ready-held recipient currently passes every check.</p>
            : <table className="mt-3 w-full text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-1 font-medium">County</th><th className="pb-1 font-medium">Vertical</th><th className="pb-1 text-right font-medium">Businesses</th></tr></thead>
                <tbody>{data.byCountyAndVertical.map(c => (
                  <tr key={`${c.county}-${c.vertical}`}><td>{c.county}</td><td>{humanize(c.vertical)}</td><td className="text-right font-mono">{n(c.businesses)}</td></tr>
                ))}</tbody>
              </table>}
        </div>
      </div>
    </section>
  );
}

/** Process controls with their own history read, so they never wait for or fail with the aggregate count. */
function IndependentProcessPanel({ isAdmin }: { isAdmin: boolean }) {
  const { data, isLoading, isError } = useQuery<{ lastPriorityRun: CanonicalEnrichmentBacklog["lastPriorityRun"] }>({
    queryKey: ["/api/canonical-enrichment/backlog-process-history"],
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  return <div aria-busy={isLoading} data-testid="independent-process-panel">
    {isLoading && <p className="mb-2 text-xs text-muted-foreground" role="status">Loading last process run…</p>}
    <ProcessPanel isAdmin={isAdmin} last={data?.lastPriorityRun ?? null} lastUnavailable={isError} />
  </div>;
}

/**
 * The launch inventory and the process panel are separate reads that sit at different positions while the backlog
 * aggregate is loading, failed or loaded. Each carries a stable `key` in every state, so the backlog changing state
 * never remounts them: a remount of a failed inventory read would start the heavy read again (one aggregate request
 * per entrance or explicit retry, never a restart caused by a sibling).
 */
export function CanonicalBacklog({ isAdmin }: { isAdmin: boolean }) {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<CanonicalEnrichmentBacklog>({
    queryKey: ["/api/canonical-enrichment/backlog"],
    // No background recount: the aggregate refreshes only on entry or an explicit refresh.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (isLoading) {
    // Only the aggregate is pending. Launch inventory and process controls are separate reads and mount now.
    return <div className="space-y-8" data-testid="canonical-backlog-loading">
      <div className="space-y-4" aria-busy="true" aria-label="Loading enrichment backlog counts">
        <div className="h-24 animate-pulse rounded-xl border border-border/60 bg-card" />
        <div className="h-64 animate-pulse rounded-xl border border-border/60 bg-card" />
        <ReadProgress active label="Counting the enrichment backlog." testId="backlog-progress" />
      </div>
      <NamedDisclosure testId="disclosure-population-words" title="What each population word means"
        summary="Discovered, linked, classified, selected, validated, prepared-held, admitted and sent are different units counted on different screens.">
        <PopulationStagesGuide testId="backlog-population-stages" />
      </NamedDisclosure>

      <LaunchInventory key="launch-inventory" isAdmin={isAdmin} />
      <IndependentProcessPanel key="independent-process-panel" isAdmin={isAdmin} />
    </div>;
  }
  if (isError || !data) {
    const backlogDetail = readErrorDetail(error);
    // The backlog aggregate failed. Launch inventory, release and process are separate readers and stay visible.
    return <div className="space-y-8" data-testid="canonical-backlog">
      <section className="rounded-2xl border border-destructive/25 bg-card p-6" role="alert" data-testid="backlog-unavailable">
        <h2 className="font-semibold">The backlog could not be counted</h2>
        <p className="mt-2 text-sm text-muted-foreground" data-testid="backlog-unavailable-summary">
          {backlogDetail.code === "BACKLOG_DEADLINE_EXCEEDED"
            ? "The count took too long and was stopped."
            : "The backlog service returned an error."} Nothing has been inferred; the funnel and
          family counts are unavailable, not zero. The launch inventory, release and process controls are separate reads.
        </p>
        <details className="mt-2 text-xs" data-testid="backlog-unavailable-diagnostics">
          <summary className="cursor-pointer">Diagnostics{backlogDetail.code ? `: ${backlogDetail.code}` : ""}</summary>
          <pre className="mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-words font-mono">{backlogDetail.raw || "No response body."}</pre>
        </details>
        <Button className="mt-4" onClick={() => refetch()} disabled={isFetching}>Retry backlog</Button>
        {isFetching && <div className="mt-2"><ReadProgress active label="Retrying the backlog count." testId="backlog-progress" /></div>}
      </section>
      <LaunchInventory key="launch-inventory" isAdmin={isAdmin} />
      <IndependentProcessPanel key="independent-process-panel" isAdmin={isAdmin} />
    </div>;
  }
  return (
    <div className="space-y-8" data-testid="canonical-backlog">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Every record waits on exactly one next step. Counts are record counts read when the page opened or was last refreshed
          (the server may serve a result up to {Math.round(data.maxAgeSeconds / 60)} minutes old); they are not guaranteed results,
          forecasts or provider charges. Observed {when(data.observedAt)}. Nothing refreshes in the background.
        </p>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-2 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />Refresh
        </Button>
      </div>
      {isFetching && <ReadProgress active label="Recounting the enrichment backlog; the previous counts stay visible until it finishes." testId="backlog-progress" />}

      <div className="flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-900/70 dark:bg-amber-950/20">
        <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <p className="text-sm leading-6">
          <span className="font-semibold">Sending authority: {humanize(data.separate.sendingAuthority.state)}.</span>{" "}
          {data.separate.sendingAuthority.note}
        </p>
      </div>

      <LaunchInventory key="launch-inventory" isAdmin={isAdmin} />

      <section>
        <h2 className="text-xl font-semibold tracking-tight">Funnel</h2>
        <p className="mb-4 mt-1 max-w-3xl text-sm text-muted-foreground">
          Supported business links to recipients that are ready and held. These are separate from original-row receipts,
          provider operations and sending authority, shown below.
        </p>
        <Funnel data={data} />
      </section>

      <section>
        <h2 className="text-xl font-semibold tracking-tight">What to work next</h2>
        <p className="mb-4 mt-1 max-w-3xl text-sm text-muted-foreground">
          Retained evidence first, then free work, then provider work. Counts are in different units and are not added together.
          Provider rows show what was measured so far, never a prediction.
        </p>
        <ol className="space-y-2">
          {data.priority.map(item => (
            <li key={`${item.rank}-${item.label}`} className="rounded-xl border border-border/70 bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{item.rank}. {item.label}</span>
                <span className="flex items-center gap-2">
                  <Badge variant="outline">{COST_LABEL[item.cost]}</Badge>
                  <span className="font-mono text-sm">{n(item.eligibleNow)} {item.unit} eligible now</span>
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{item.rationale}</p>
              {item.observed && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Measured so far: {item.observed.description} ({n(item.observed.numerator)} of {n(item.observed.denominator)}). This is history, not a forecast.
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>

      <IndependentProcessPanel key="independent-process-panel" isAdmin={isAdmin} />

      <section>
        <h2 className="text-xl font-semibold tracking-tight">By intake family</h2>
        <p className="mb-4 mt-1 max-w-3xl text-sm text-muted-foreground">
          Open a family to see its next steps and the specific blockers behind its held records.
        </p>
        <div className="space-y-2">{data.families.map(f => <FamilyCard key={f.key} family={f} />)}</div>
      </section>

      <NamedDisclosure testId="disclosure-raw-receipts" title="Raw receipts and provider operations"
        summary="Original-row receipts and provider operation states. History and diagnostics, counted in their own units; not part of the funnel above.">
      <section className="grid gap-3 lg:grid-cols-3" data-testid="raw-receipts-and-provider-operations">
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <h3 className="font-semibold">Original-row receipts</h3>
          <dl className="mt-3 space-y-1 text-sm">
            {Object.entries(data.separate.originalRowReceipts).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{humanize(k)}</dt><dd className="font-mono">{n(v)}</dd></div>
            ))}
          </dl>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4 lg:col-span-2">
          <h3 className="font-semibold">Provider operations</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {Object.entries(data.separate.providerOperations).map(([provider, states]) => (
              <div key={provider}>
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{humanize(provider)}</p>
                <dl className="mt-2 space-y-1 text-sm">
                  {Object.entries(states).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{humanize(k)}</dt><dd className="font-mono">{n(v)}</dd></div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>
      </NamedDisclosure>

      {data.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {data.notes.map(note => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  );
}
