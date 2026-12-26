import { sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { isNotSetUpFinding, isOptionalService, type SystemFacts } from "@shared/system-status";
import { processorState } from "@shared/processor-state";
import { isUsableSenderIdentity } from "./sdr/sender-identity-state";

export const NOT_USED_SETTING = "system_status_not_used";
const iso = (value: unknown) => { const at = value instanceof Date ? value : typeof value === "string" && value ? new Date(/([zZ]|[+-]\d\d(:?\d\d)?)$/.test(value) ? value : `${value.replace(" ", "T")}Z`) : typeof value === "number" ? new Date(value) : null; return at && Number.isFinite(at.getTime()) ? at.toISOString() : null; };
const latest = (values: Array<string | null>) => values.filter((value): value is string => !!value).sort().at(-1) ?? null;
const rowsOf = async (query: ReturnType<typeof sql>) => ((await db.execute(query)) as any).rows as Array<Record<string, any>>;
/** A fact that cannot be read becomes null, so its row says "Could not be checked" and the others still show. */
const read = async <T>(load: () => Promise<T>): Promise<T | null> => { try { return await load(); } catch { return null; } };

async function readJobs(): Promise<SystemFacts["jobs"]> {
  const { QUEUE_CONFIGS, getEffectiveQueueIntervals, getWorkerCapabilityStatus, getQueueManagerProducers, deriveQueueFreshness } = await import("./queue-manager");
  const live = getEffectiveQueueIntervals(), now = Date.now(), manager = getQueueManagerProducers();
  const beats = new Map((await rowsOf(sql`SELECT key, value FROM system_settings WHERE key LIKE 'worker_heartbeat_%'`)).map(row => [String(row.key).slice("worker_heartbeat_".length), typeof row.value === "number" ? row.value : null]));
  let selected = 0, running = 0, quiet = 0, failed: number | null = 0;
  await Promise.all(QUEUE_CONFIGS.map(async config => {
    const capability = getWorkerCapabilityStatus(config.name), seen = beats.get(config.name) ?? null, every = live[config.name] ?? config.repeatEveryMs;
    if (!capability.selected) return;
    selected++;
    if (!capability.workerActive) return;
    running++;
    const { model } = deriveQueueFreshness({ hasCron: Boolean(config.cronPattern), repeatEveryMs: every, runtimeState: "active", paused: null, probeOk: true, lastObservedAt: iso(seen), nowMs: now });
    // Never seen is not "gone quiet": a job that has just started has nothing to show yet.
    if (model === "interval" && seen !== null && now - seen > every * 2) quiet++;
    const counts = await read(async () => manager!.getQueue(config.name)!.getJobCounts("failed"));
    if (counts === null) failed = null; else if (failed !== null) failed += counts.failed ?? 0;
  }));
  return { connected: !!process.env.REDIS_URL, selected, running, quiet, failed, lastSeenAt: latest([...beats.values()].map(iso)) };
}

/** Saved facts and existing health reads only. Nothing here sends, starts a job or uses a paid service. */
export async function readSystemFacts(): Promise<SystemFacts> {
  const [{ crmProtection }, { isSmtpConfigured, getSmtpStatus }] = await Promise.all([import("./crm-protection"), import("./smtp-email")]);
  const provider = read(async () => new Map((await rowsOf(sql`SELECT provider, enabled, circuit_state, last_completed_at, last_outcome FROM provider_controls WHERE provider IN ('zerobounce','openai','serper')`)).map(row => [String(row.provider), row])));
  const [ghl, outreach, inboxes, texts, processors, controls, workflows, jobs, automations, heldWork, weeklyCheck] = await Promise.all([
    read<SystemFacts["ghl"]>(async () => {
      const [{ ghlHealthSection }, { getGhlCircuitStatus }] = await Promise.all([import("./ghl-live-reads"), import("./ghl-sync")]);
      const { value } = await ghlHealthSection.read(5_000), replyChecks = !!(process.env.GHL_WEBHOOK_SIGNATURE_PUBLIC_KEY || process.env.GHL_WEBHOOK_SECRET), stopped = getGhlCircuitStatus().circuitOpen === true;
      return value ? { status: value.status as "ok", lastSync: value.lastSync, failures: value.failureCount, replyChecks, stopped } : { status: "slow", lastSync: null, failures: null, replyChecks, stopped };
    }),
    read<SystemFacts["outreach"]>(async () => { const { getPauseState } = await import("./outbound-pause-authority"); const pause = await getPauseState(); return { state: pause.state as "paused", byDefault: pause.source !== "database" }; }),
    read<SystemFacts["inboxes"]>(async () => {
      const [identities, sent] = await Promise.all([storage.getSendingIdentities(), rowsOf(sql`SELECT max(sent_at) AS at FROM outbound_messages`)]);
      return { total: identities.length, ready: identities.filter(isUsableSenderIdentity).length, lastSentAt: iso(sent[0]?.at) };
    }),
    read<SystemFacts["texts"]>(async () => { 
      // The same confirmation the Sending page saves and reads. Read here directly, so a failed read is not taken for "no".
      const [row] = await rowsOf(sql`SELECT EXISTS (SELECT 1 FROM outbound_admin_attestations WHERE gate_key IN ('ghl_sms_a2p_approved','a2p_campaign_approved') AND superseded = FALSE AND (expires_at IS NULL OR expires_at > now())) AS approved`);
      return { approved: row.approved === true, connected: !!(process.env.A2P_REGISTRATION_ID && process.env.GHL_PHONE_NUMBER_ID) };
    }),
    read<SystemFacts["processors"]>(async () => {
      const { getAllAdapterStatuses } = await import("./processors/registry");
      return getAllAdapterStatuses().filter(adapter => adapter.id !== "mock").map(adapter => ({ id: String(adapter.id), name: adapter.name, ...processorState(adapter), lastSuccessAt: iso(adapter.lastSuccessAt) }));
    }),
    provider,
    read<SystemFacts["workflows"]>(async () => {
      const [{ GHL_WORKFLOW_REGISTRY }, { summarizeGhlWorkflowReadiness }, saved] = await Promise.all([import("./ghl-workflows"), import("@shared/ghl-ownership-guidance"), rowsOf(sql`SELECT key, value FROM system_settings WHERE key LIKE 'ghl_workflow_env_%'`)]);
      const keys = new Set(saved.filter(row => row.value).map(row => String(row.key).slice("ghl_workflow_env_".length)));
      const summary = summarizeGhlWorkflowReadiness(GHL_WORKFLOW_REGISTRY.map(w => w.id), new Set(GHL_WORKFLOW_REGISTRY.filter(w => process.env[w.envKey] || keys.has(w.envKey)).map(w => w.id)));
      return { missing: summary.missingSupported.length, total: summary.supportedTotal };
    }),
    read(readJobs),
    read<SystemFacts["automations"]>(async () => {
      const [row] = await rowsOf(sql`SELECT count(*) FILTER (WHERE NOT kill_switch_enabled)::int AS allowed, count(*) FILTER (WHERE kill_switch_enabled)::int AS stopped,
        count(*) FILTER (WHERE NOT kill_switch_enabled AND (coalesce(last_run_errors,0) > 0 OR status = 'error'))::int AS failing, max(last_run_at) AS at FROM automation_registry`);
      return { allowed: row.allowed, stopped: row.stopped, failing: row.failing, lastRunAt: iso(row.at) };
    }),
    read<SystemFacts["heldWork"]>(async () => {
      const { outboundQueueCoordinator } = await import("./outbound-queue-coordinator");
      const status = await outboundQueueCoordinator.getStatus();
      if (status.status !== "ok") throw new Error("held work unavailable");
      return { active: Object.values(status.desiredLogicalHolds).filter(entries => entries.length > 0).length };
    }),
    read<SystemFacts["weeklyCheck"]>(async () => {
      const [run] = await rowsOf(sql`SELECT ran_at, probe_results FROM system_audit_runs ORDER BY ran_at DESC LIMIT 1`);
      const probes = Array.isArray(run?.probe_results) ? run.probe_results as Array<{ status: string; summary: string }> : [];
      return { ranAt: iso(run?.ran_at), hasResults: probes.length > 0, problems: probes.filter(probe => probe.status !== "ok" && !isNotSetUpFinding(probe.summary ?? "")).length };
    }),
  ]);
  const smtp = getSmtpStatus(), done = (name: string) => iso(controls?.get(name)?.last_completed_at), zb = controls?.get("zerobounce");
  return {
    changesPaused: crmProtection().state === "changes_blocked", ghl, outreach, inboxes, texts, processors, workflows, jobs, automations, heldWork, weeklyCheck,
    crmEmail: { configured: isSmtpConfigured(), passwordMissing: !isSmtpConfigured() && !!smtp.host },
    emailChecking: controls ? { enabled: zb?.enabled === true, stopped: zb?.enabled === true && !!zb.circuit_state && zb.circuit_state !== "closed", lastSuccessAt: done("zerobounce") } : null,
    ai: { configured: !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY, lastSuccessAt: done("openai") },
    businessSearch: { configured: !!process.env.SERPER_API_KEY, lastSuccessAt: done("serper") },
    summaryEmails: { hasRecipient: !!process.env.ADMIN_DIGEST_EMAIL },
  };
}

export async function readNotUsed(): Promise<string[]> {
  const saved = await storage.getSystemSetting(NOT_USED_SETTING);
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string" && isOptionalService(id)) : [];
}

/** One statement, so two administrators marking different services at once cannot undo each other. */
export async function setNotUsed(id: string, notUsed: boolean): Promise<void> {
  await db.execute(notUsed
    ? sql`INSERT INTO system_settings (key, value, updated_at) VALUES (${NOT_USED_SETTING}, jsonb_build_array(${id}::text), now())
        ON CONFLICT (key) DO UPDATE SET value = CASE WHEN jsonb_typeof(system_settings.value) = 'array' THEN (system_settings.value - ${id}::text) || jsonb_build_array(${id}::text) ELSE jsonb_build_array(${id}::text) END, updated_at = now()`
    : sql`UPDATE system_settings SET value = value - ${id}::text, updated_at = now() WHERE key = ${NOT_USED_SETTING} AND jsonb_typeof(value) = 'array'`);
}
