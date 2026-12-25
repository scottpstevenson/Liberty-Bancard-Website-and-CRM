/**
 * Best-first email checks for the whole country: a free estimate, and a paid runner that is closed by default and
 * bound by a per-run and a per-day credit limit. It checks addresses. It never sends, enrolls or changes a send limit.
 */
import { sql } from "drizzle-orm";
import { relationshipReasonsSql } from "@shared/relationship-evidence-sql";
import { estimateCreditCost, ZEROBOUNCE_PRICES_READ_ON } from "@shared/email-check-labels";
import { db } from "../db";
import { lockCommercialGraph } from "./commercial-graph-locks";
import { evaluateContactDecisions } from "./contactability";
import { getActiveSfpOutreachPolicy, isCanonicallySuppressed } from "./cro03/sfp-outreach-policy";
import { checkableLead, nationwideLeadsCte } from "./nationwide-lead-facts";
import {
  EMAIL_VALIDATION_POLICY_VERSION, NATIONWIDE_CHECK_PURPOSE, processNationwideCheckIntent, type ValidationIntentWorkerDeps,
} from "./provider-readiness-control";
import { initializeNationalAddress } from "./sfp-national-scope";

const rows = (result: any): any[] => result?.rows ?? result ?? [];

export const NATIONWIDE_SETTINGS_KEY = "nationwide_email_checks";
export const NATIONWIDE_CONCURRENCY = 3;
/** Ceilings on what a setting may say. A larger number is treated as a mistake and keeps the runner closed. */
export const MAX_PER_RUN_CREDITS = 5_000;
export const MAX_PER_DAY_CREDITS = 25_000;
/** The job shares a one-at-a-time queue with the existing program, so a run gives way after this long. */
const RUN_TIME_LIMIT_MS = 10 * 60_000;
const FAILURES_BEFORE_STOP = 3;

export interface NationwideCheckSettings {
  enabled: boolean; perRunCredits: number; perDayCredits: number; includeSharedInboxes: boolean;
}
const CLOSED: NationwideCheckSettings = { enabled: false, perRunCredits: 0, perDayCredits: 0, includeSharedInboxes: false };

export function parseNationwideCheckSettings(value: unknown): NationwideCheckSettings | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const credits = (n: unknown, max: number) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= max;
  if (typeof v.enabled !== "boolean" || !credits(v.perRunCredits, MAX_PER_RUN_CREDITS) || !credits(v.perDayCredits, MAX_PER_DAY_CREDITS)) return null;
  if (v.includeSharedInboxes !== undefined && typeof v.includeSharedInboxes !== "boolean") return null;
  return { enabled: v.enabled, perRunCredits: v.perRunCredits as number, perDayCredits: v.perDayCredits as number,
    includeSharedInboxes: v.includeSharedInboxes === true };
}

/** Missing or unreadable settings are closed. */
export async function readNationwideCheckSettings(executor: { execute(q: any): Promise<any> } = db): Promise<NationwideCheckSettings> {
  const row = rows(await executor.execute(sql`SELECT value FROM system_settings WHERE key=${NATIONWIDE_SETTINGS_KEY}`))[0];
  return parseNationwideCheckSettings(row?.value) ?? CLOSED;
}

export async function saveNationwideCheckSettings(value: unknown): Promise<NationwideCheckSettings> {
  const settings = parseNationwideCheckSettings(value);
  if (!settings) throw new Error("NATIONWIDE_SETTINGS_INVALID");
  await db.execute(sql`INSERT INTO system_settings(key,value) VALUES(${NATIONWIDE_SETTINGS_KEY},${JSON.stringify(settings)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`);
  return settings;
}

export const EMAIL_CHECK_GROUPS: ReadonlyArray<{ group: number; name: string; payable: "yes" | "shared_setting" | "no" }> = [
  { group: 1, name: "Linked business, industry known, email matches its website", payable: "yes" },
  { group: 2, name: "Linked business, industry known, Gmail-type email", payable: "yes" },
  { group: 3, name: "Linked business, industry known, other named email", payable: "yes" },
  { group: 4, name: "Linked business, no industry yet, email matches its website", payable: "yes" },
  { group: 5, name: "Linked business, no industry yet, Gmail-type email", payable: "yes" },
  { group: 6, name: "Linked business, no industry yet, other named email", payable: "yes" },
  { group: 7, name: "Linked business, state not known", payable: "yes" },
  { group: 8, name: "Linked business, shared inbox (info@, office@)", payable: "shared_setting" },
  { group: 9, name: "Not linked to a business yet", payable: "no" },
  { group: 10, name: "Not linked to a business yet, shared inbox", payable: "no" },
];
const lastPayableGroup = (settings: NationwideCheckSettings) => settings.includeSharedInboxes ? 8 : 7;

/** Every ZeroBounce call since midnight UTC, the existing program included. Calls that were never made do not count. */
async function creditsUsedToday(executor: { execute(q: any): Promise<any> } = db): Promise<number> {
  return Number(rows(await executor.execute(sql`SELECT count(*)::int AS n FROM provider_operations
    WHERE provider='zerobounce' AND state<>'cancelled'
      AND created_at>=(date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`))[0].n);
}

/** Read only: how many addresses each group holds, and what checking them would cost at published prices. */
export async function estimateNationwideEmailChecks() {
  const [policy, settings, usedToday] = await Promise.all([getActiveSfpOutreachPolicy(), readNationwideCheckSettings(), creditsUsedToday()]);
  const found = rows(await db.execute(sql`WITH ${nationwideLeadsCte({ ttlDays: policy.validationTtlDays })}
    SELECT grp,region,industry,count(*)::int AS emails FROM leads WHERE ${checkableLead} GROUP BY 1,2,3 ORDER BY 1,2,3`));
  let running = 0;
  const groups = EMAIL_CHECK_GROUPS.map(g => {
    const emails = found.filter(r => Number(r.grp) === g.group).reduce((sum, r) => sum + Number(r.emails), 0);
    const allowed = g.payable === "yes" || (g.payable === "shared_setting" && settings.includeSharedInboxes);
    running += emails;
    return { ...g, payableNow: allowed, emails, credits: emails, usd: estimateCreditCost(emails).usd,
      emailsSoFar: running, usdSoFar: estimateCreditCost(running).usd };
  });
  const cost = (emails: number) => ({ emails, ...estimateCreditCost(emails) });
  return {
    pricesReadOn: ZEROBOUNCE_PRICES_READ_ON, settings, usedToday, groups,
    payableNow: cost(groups.filter(g => g.payableNow).reduce((sum, g) => sum + g.emails, 0)),
    everything: cost(running),
    byStateAndIndustry: found.map(r => ({ group: Number(r.grp), state: r.region as string | null, industry: r.industry as string | null, emails: Number(r.emails) })),
  };
}

export type StopReason = "nothing_left" | "lineup_done" | "run_limit" | "day_limit" | "turned_off" | "provider_off" | "provider_failing" | "time_limit" | "error";
export interface NationwideRunResult {
  outcome: "finished" | "off" | "provider_off" | "balance_unavailable" | "no_credits" | "day_limit" | "already_running";
  runId?: string; creditsUsed: number; processed: number; stopReason?: StopReason;
}
export interface NationwideRunDeps extends Pick<ValidationIntentWorkerDeps, "verifyEmail"> { readCredits?: () => Promise<number | null> }

/** Is this still a lead worth one credit? Asked again, under locks, in the transaction that releases the call. */
async function stillCheckable(contactId: number, tokenHash: string, ttlDays: number, maxGroup: number, tx: any = db): Promise<boolean> {
  if (tx !== db) {
    const linked = rows(await tx.execute(sql`SELECT business_id FROM contacts WHERE id=${contactId}`))[0]?.business_id;
    if (!linked) return false;
    await lockCommercialGraph(tx, [{ type: "business", id: Number(linked) }, { type: "contact", id: contactId }], ["contact_business", "relationship"]);
    await tx.execute(sql`SELECT id FROM contacts WHERE id=${contactId} FOR UPDATE`);
  }
  // Our own open claim reads as in progress, and a receipt that arrived meanwhile is reused, not bought.
  const lead = rows(await tx.execute(sql`WITH ${nationwideLeadsCte({ ttlDays, contactId })}
    SELECT address,linked_business FROM leads WHERE id=${contactId} AND token=${tokenHash} AND linked AND blocked IS NULL
      AND grp<=${maxGroup} AND checked IS DISTINCT FROM 'unknown'`))[0];
  if (!lead) return false;
  const linkHolds = rows(await tx.execute(sql`SELECT 1 FROM contact_business_link_decisions d
    LEFT JOIN contact_business_system_link_evidence proof ON proof.id=d.system_evidence_id
    WHERE d.contact_id=${contactId} AND d.business_id=${Number(lead.linked_business)} AND d.decision='verified' AND d.superseded_at IS NULL
      AND (d.system_evidence_id IS NULL OR (proof.id IS NOT NULL AND
        ${sql.raw(relationshipReasonsSql(String(contactId), "d.business_id", "proof.source_link_id", "proof.source_entity_id"))}
          <@ ARRAY['current_link_decision_exists']::text[]))`)).length === 1;
  if (!linkHolds) return false;
  const decisions = await evaluateContactDecisions({ contactId, businessId: Number(lead.linked_business) }, tx);
  if (decisions.dataHygiene.status !== "eligible" || decisions.promotion.status !== "eligible") return false;
  return !await isCanonicallySuppressed([tokenHash], tx, [String(lead.address)]);
}

async function createIntent(lead: any): Promise<string | null> {
  return db.transaction(async tx => {
    let generation = Number(lead.generation);
    if (generation === 0) {
      generation = Number(rows(await tx.execute(initializeNationalAddress(Number(lead.id), Number(lead.linked_business), String(lead.token))))[0]?.email_mutation_generation ?? 0);
      if (!generation) return null;
    }
    return rows(await tx.execute(sql`INSERT INTO validation_intents
      (contact_id,normalized_email_token_hash,subject_generation,policy_version,purpose)
      VALUES(${lead.id},${lead.token},${generation},${EMAIL_VALIDATION_POLICY_VERSION},${NATIONWIDE_CHECK_PURPOSE})
      ON CONFLICT (contact_id,normalized_email_token_hash,subject_generation,purpose) DO UPDATE
        SET state='pending',terminal_code=NULL,completed_at=NULL,next_attempt_at=now(),updated_at=now()
        WHERE validation_intents.state<>'processing'
      RETURNING id`))[0]?.id ?? null;
  });
}

export async function runNationwideEmailChecks(input: { startedBy: string }, deps: NationwideRunDeps = {}): Promise<NationwideRunResult> {
  const nothing = (outcome: NationwideRunResult["outcome"]): NationwideRunResult => ({ outcome, creditsUsed: 0, processed: 0 });
  const settings = await readNationwideCheckSettings();
  if (!settings.enabled || settings.perRunCredits < 1 || settings.perDayCredits < 1) return nothing("off");
  const control = rows(await db.execute(sql`SELECT 1 FROM provider_controls WHERE provider='zerobounce' AND enabled AND circuit_state='closed'`));
  if (!control.length) return nothing("provider_off");
  const dayLeft = settings.perDayCredits - await creditsUsedToday();
  if (dayLeft < 1) return nothing("day_limit");
  const balance = deps.readCredits ? await deps.readCredits()
    : await (await import("./sdr/zerobounce")).readZeroBounceCredits(process.env.ZEROBOUNCE_API_KEY ?? process.env.ZEROBOUNCE_APi_KEY ?? "");
  if (balance === null) return nothing("balance_unavailable");
  if (balance < 1) return nothing("no_credits");

  await db.execute(sql`UPDATE nationwide_email_check_runs SET state='stopped',stop_reason='interrupted',finished_at=now(),updated_at=now()
    WHERE state='running' AND updated_at<now()-interval '30 minutes'`);
  const creditLimit = Math.min(settings.perRunCredits, Math.floor(balance));
  const runId = rows(await db.execute(sql`INSERT INTO nationwide_email_check_runs(credit_limit,started_by)
    VALUES(${creditLimit},${input.startedBy}) ON CONFLICT DO NOTHING RETURNING id`))[0]?.id as string | undefined;
  if (!runId) return nothing("already_running");

  let stop: StopReason | null = null, failures = 0, processed = 0;
  const intents: string[] = [];
  try {
    const { validationTtlDays: ttlDays } = await getActiveSfpOutreachPolicy({ bypassCache: true });
    const maxGroup = lastPayableGroup(settings);
    // Some leads fall out at the free checks and cost nothing, so a few more than the limit are lined up.
    const lineup = Math.ceil(Math.min(creditLimit, dayLeft) * 1.25) + 10;
    const leads = rows(await db.execute(sql`WITH ${nationwideLeadsCte({ ttlDays })}
      SELECT id,linked_business,token,generation FROM leads WHERE ${checkableLead} AND grp<=${maxGroup}
      ORDER BY grp,weak_domain,has_sequence DESC,industry_has_sequence DESC,id LIMIT ${lineup}`));
    const deadline = Date.now() + RUN_TIME_LIMIT_MS;
    const lane = {
      selectCurrent: (contactId: number, tokenHash: string, tx?: any) => stillCheckable(contactId, tokenHash, ttlDays, maxGroup, tx),
      takeCredit: async (tx: any) => {
        // One credit decision at a time, so parallel calls cannot pass a limit together.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('nationwide-email-check-credit',0))`);
        const now = await readNationwideCheckSettings(tx);
        if (!now.enabled) { stop ??= "turned_off"; return false; }
        if (await creditsUsedToday(tx) >= now.perDayCredits) { stop ??= "day_limit"; return false; }
        const taken = rows(await tx.execute(sql`UPDATE nationwide_email_check_runs SET credits_used=credits_used+1,updated_at=now()
          WHERE id=${runId}::uuid AND state='running' AND credits_used<LEAST(credit_limit,${now.perRunCredits}) RETURNING id`));
        if (!taken.length) { stop ??= "run_limit"; return false; }
        return true;
      },
      returnCredit: async () => {
        await db.execute(sql`UPDATE nationwide_email_check_runs SET credits_used=GREATEST(0,credits_used-1),updated_at=now() WHERE id=${runId}::uuid`);
      },
    };
    const checkOne = async (lead: any) => {
      const intentId = await createIntent(lead);
      if (!intentId) return;
      intents.push(intentId);
      await processNationwideCheckIntent(intentId, lane, { verifyEmail: deps.verifyEmail });
      processed++;
      const state = rows(await db.execute(sql`SELECT i.terminal_code,op.state AS operation FROM validation_intents i
        LEFT JOIN provider_operations op ON op.id=i.operation_id WHERE i.id=${intentId}::uuid`))[0];
      if (["provider_control_unavailable", "provider_not_configured", "predispatch_authority_unavailable"].includes(state?.terminal_code)) stop ??= "provider_off";
      failures = state?.operation === "failed" ? failures + 1 : state?.operation === "completed" ? 0 : failures;
      if (failures >= FAILURES_BEFORE_STOP) stop ??= "provider_failing";
    };
    // Never more calls at once than credits left, so a worse address cannot overtake a better one at the limit.
    for (let next = 0; !stop && next < leads.length;) {
      if (Date.now() > deadline) { stop = "time_limit"; break; }
      const run = rows(await db.execute(sql`UPDATE nationwide_email_check_runs SET processed=${processed},updated_at=now()
        WHERE id=${runId}::uuid RETURNING credit_limit-credits_used AS credits_left`))[0];
      const left = Math.min(Number(run.credits_left), (await readNationwideCheckSettings()).perDayCredits - await creditsUsedToday());
      const batch = leads.slice(next, next += Math.min(NATIONWIDE_CONCURRENCY, Math.max(1, left)));
      const results = await Promise.allSettled(batch.map(checkOne));
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed) throw failed.reason;
    }
    stop ??= leads.length < lineup ? "nothing_left" : "lineup_done";
  } catch (error) {
    stop = "error";
    throw error;
  } finally {
    // Nothing waits after a run. An address the paid step asked to retry is held back; one that was never tried is not.
    if (intents.length) await db.execute(sql`UPDATE validation_intents SET
        state=CASE WHEN terminal_code IN ('nationwide_credit_limit_reached','provider_control_unavailable','provider_not_configured','predispatch_authority_unavailable')
          THEN 'cancelled' ELSE 'blocked' END,completed_at=now(),updated_at=now()
      WHERE id IN (${sql.join(intents.map(id => sql`${id}::uuid`), sql`,`)}) AND state='pending'`);
    await db.execute(sql`UPDATE nationwide_email_check_runs SET state=${stop === "error" ? "stopped" : "finished"},stop_reason=${stop},processed=${processed},
      finished_at=now(),updated_at=now() WHERE id=${runId}::uuid AND state='running'`);
  }
  const used = Number(rows(await db.execute(sql`SELECT credits_used FROM nationwide_email_check_runs WHERE id=${runId}::uuid`))[0].credits_used);
  return { outcome: "finished", runId, creditsUsed: used, processed, stopReason: stop! };
}
