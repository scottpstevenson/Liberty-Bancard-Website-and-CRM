import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { formatBusinessDateTime } from "@shared/crm-format";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, XCircle } from "lucide-react";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";

/**
 * Read-only history of the retired paid-pilot ceremony. It only issues GET requests, renders no buttons, inputs or
 * confirmations, and never calls a mutation endpoint. The current paid-provider emergency stop lives in Program Health
 * (PaidProviderControlsPanel), not here.
 */

type Section<T> = { data: T | undefined; isLoading: boolean; error: Error | null };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { credentials: "include" });
  if (r.status === 401 || r.status === 403) throw new Error("Only an administrator can see this.");
  if (!r.ok) throw new Error("The server did not answer.");
  return r.json();
}

function useHistoryQuery<T>(url: string): Section<T> {
  const q = useQuery<T>({ queryKey: [url], queryFn: () => getJson<T>(url), staleTime: 30_000, retry: false });
  return { data: q.data, isLoading: q.isLoading, error: q.error as Error | null };
}

function StateBadge({ state }: { state: string }) {
  const cls =
    state === "completed" ? "bg-green-100 text-green-800" :
    state === "running"   ? "bg-blue-100 text-blue-800" :
    state === "stopped"   ? "bg-red-100 text-red-800" :
    state === "paused"    ? "bg-yellow-100 text-yellow-800" :
    "bg-gray-100 text-gray-800";
  return <span className={`px-1.5 py-0.5 rounded-full font-medium text-xs ${cls}`}>{plainLabel(state)}</span>;
}

function SectionShell({ title, testId, children, section }: {
  title: string; testId: string; children: React.ReactNode; section: Section<unknown>;
}) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3" data-testid={testId} aria-label={title}>
      <h3 className="font-semibold text-sm">{title}</h3>
      {section.isLoading && <p className="text-sm text-muted-foreground" data-testid={`${testId}-loading`}>Loading…</p>}
      {section.error && (
        <p className="text-sm text-destructive" role="alert" data-testid={`${testId}-error`}>
          This history could not be loaded, so nothing is shown. {humanErrorMessage(section.error)}
        </p>
      )}
      {!section.isLoading && !section.error && children}
    </section>
  );
}

const when = (v?: string | null) => (v ? formatBusinessDateTime(v) : "a time that was not recorded");

const CHECK_LABELS: Record<string, string> = {
  noInterruptedEnrichment: "No lookup was cut off part-way",
  minTenBusinesses: "At least 10 businesses are in the CRM",
  minHundredEligibleNonDbprBusinesses: "At least 100 businesses that did not come from Florida license records",
  qualificationRunWithHandoffs: "The qualification check passed at least one business",
  minFiveWithFreeEnrichment: "At least 5 businesses have finished free lookups",
  migrationHeadUpdated: "The database is up to date",
  zeroOpenConflicts: "No conflicting business details are waiting for review",
  poolAuthorityDecided: "Someone chose which list to use",
  outboundPaused: "Outreach is paused",
  releaseSha: "The app version is known",
};
const POOL_LABELS: Record<string, string> = { master_leads: "The older lead list", businesses: "The business directory", canonical_businesses: "The business directory" };
const SCHEDULE_LABELS: Record<string, [string, string]> = {
  candidate_enrichment: ["Find missing details", "Looks up missing emails and phone numbers for leads, every 4 hours."],
  candidate_freshness_refresh: ["Check details are still current", "Checks saved emails again once a day. It does not look for new ones."],
};
/** Who made the choice. An automatic one is stored with a "system:" prefix. */
const decidedBy = (who: string | null | undefined) => (!who ? "someone who was not recorded" : who.startsWith("system:") ? "the system" : who);

export function PilotHistoryPanel() {
  const preflight = useHistoryQuery<{ passed: boolean; checks: Record<string, { passed: boolean; detail?: string }> }>("/api/lead-ops/pilot/preflight");
  const runs = useHistoryQuery<any[]>("/api/lead-ops/pilot/runs");
  const defs = useHistoryQuery<any[]>("/api/lead-ops/pilot/definitions");
  const pool = useHistoryQuery<{ decision: { pool: string; decidedBy: string; decidedAt: string; revision: number } | null }>("/api/lead-ops/pilot/pool-authority");
  const paid = useHistoryQuery<{ authorization: any }>("/api/lead-ops/pilot/paid-provider-approval");
  const schedules = useHistoryQuery<any[]>("/api/admin/cro08a/schedule-definitions");

  const checks = preflight.data ? Object.entries(preflight.data.checks) : [];
  const runList = runs.data ?? [];
  const defList = defs.data ?? [];
  const scheduleList = schedules.data ?? [];
  const approval = paid.data?.authorization;

  return (
    <div className="space-y-4" data-testid="pilot-history-panel">
      <SectionShell title="What the paid pilot needed before it could start" testId="pilot-history-checklist" section={preflight}>
        {checks.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="pilot-history-checklist-empty">No checks were recorded.</p>
        ) : (
          <>
            <ul className="space-y-1.5">
              {checks.map(([key, check]) => (
                <li key={key} className="flex items-start gap-2 text-sm">
                  {check.passed ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />}
                  <span>{CHECK_LABELS[key] ?? plainLabel(key)} <span className="text-muted-foreground">{check.passed ? "(met)" : "(not met)"}</span></span>
                </li>
              ))}
            </ul>
            <TechnicalDetails testId="technical-pilot-history-panel-1" label="Technical details" text={checks.map(([key, check]) => `${key}: ${check.passed ? "passed" : "failed"}${check.detail ? ` (${check.detail})` : ""}`).join("\n")} />
          </>
        )}
      </SectionShell>

      <SectionShell title="Which list the pilot used" testId="pilot-history-pool" section={pool}>
        {pool.data?.decision ? (
          <p className="text-sm">
            {POOL_LABELS[pool.data.decision.pool] ?? plainLabel(pool.data.decision.pool)}, chosen by {decidedBy(pool.data.decision.decidedBy)} on {when(pool.data.decision.decidedAt)}.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No choice was recorded.</p>
        )}
      </SectionShell>

      <SectionShell title="Approval to use paid lookups" testId="pilot-history-approval" section={paid}>
        {approval ? (
          <p className="text-sm text-muted-foreground">
            Approved by {approval.authorizedBy} on {when(approval.authorizedAt)}{approval.revokedAt ? `, then withdrawn on ${when(approval.revokedAt)}` : ""}.
            This is history only. The current switches are under Program health.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No approval was recorded.</p>
        )}
      </SectionShell>

      <SectionShell title={`Pilot plans (${defList.length})`} testId="pilot-history-definitions" section={defs}>
        {defList.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="pilot-history-definitions-empty">No pilot plans were recorded.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {defList.map((d: any) => (
              <li key={d.id}>Level {d.level}</li>
            ))}
          </ul>
        )}
      </SectionShell>

      <SectionShell title={`Pilot runs (${runList.length})`} testId="pilot-history-runs" section={runs}>
        {runList.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="pilot-history-runs-empty">The pilot never ran.</p>
        ) : (
          runList.map((r: any) => (
            <div key={r.id} className="rounded border p-3 text-xs space-y-1" data-testid="pilot-history-run">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Level {r.level}</span>
                <StateBadge state={String(r.state)} />
              </div>
              <div className="text-muted-foreground">Started: {when(r.started_at)}</div>
              <TechnicalDetails testId="technical-pilot-history-panel-2" label="Technical details" text={r.release_sha ? `App version ${r.release_sha}` : null} />
              {r.cohort_frozen_hash && <div className="text-muted-foreground">The group of businesses was fixed for this run.</div>}
              {r.stop_reason && <div className="text-red-600">Stopped because: {plainLabel(r.stop_reason)}</div>}
            </div>
          ))
        )}
      </SectionShell>

      <SectionShell title={`Schedules set up for the pilot (${scheduleList.length})`} testId="pilot-history-schedules" section={schedules}>
        {scheduleList.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="pilot-history-schedules-empty">No schedules were recorded.</p>
        ) : (
          scheduleList.map((s: any) => (
            <div key={s.id} className="flex items-start justify-between gap-3 rounded border p-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">{SCHEDULE_LABELS[s.logical_key]?.[0] ?? plainLabel(s.logical_key)}</div>
                {SCHEDULE_LABELS[s.logical_key] && <p className="text-sm text-muted-foreground">{SCHEDULE_LABELS[s.logical_key][1]}</p>}
                <TechnicalDetails testId="technical-pilot-history-panel-3" label="Technical details" text={`${s.logical_key} v${s.definition_version}\n${s.purpose ?? ""}`} />
              </div>
              <span className={`shrink-0 px-1.5 py-0.5 rounded-full text-xs ${s.active ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}`}>
                {s.active ? "On" : "Off"}
              </span>
            </div>
          ))
        )}
      </SectionShell>

    </div>
  );
}
