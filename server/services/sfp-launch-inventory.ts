import { createHash } from "node:crypto";
import { websiteSourceNeedsOwnershipReview } from "@shared/source-domain-provenance";
import { websiteOwnershipSourceTypesSql } from "./website-ownership-evidence-sql";
import { sfpLaunchPresentationFingerprint } from "./cro03/sfp-launch-presentation";
import { sql } from "drizzle-orm";
import { ACTIVE_PIPELINE_TAG } from "@shared/schema";
import { db } from "../db";
import { effectiveBusinessVerticalSql, effectiveBusinessVerticalStatusSql } from "@shared/effective-vertical";
import { identityDomainSql } from "@shared/relationship-evidence-sql";
import {
  LAUNCH_GATE_LABELS,
  type LaunchCountyVerticalCell, type LaunchGateKey, type LaunchInventoryPopulation, type LaunchInventoryProgress,
  type LaunchReasonCount, type LaunchReleaseBlocker, type SfpLaunchInventory,
} from "@shared/sfp-launch-inventory";
import { boundVerticalsCte, resolveBusinessCounty } from "./canonical-enrichment-backlog";
import { getActiveSfpOutreachPolicy } from "./cro03/sfp-outreach-policy";
import { evaluateContactDecisions } from "./contactability";
import { loadContactPolicySnapshot, withContactPolicySnapshot } from "./contact-policy-read-snapshot";
import { preparedFactsCurrentSql, type PreparedFactsReadOptions } from "./canonical-recipient-preparation";
import { decideCr06PromotionalLifecycle } from "./cr06-promotional-lifecycle-decision";
import { isUsableSenderIdentity } from "./sdr/sender-identity-state";
import { readSenderCapacity } from "./sfp-sender-capacity";

const rows = (result: any): any[] => result?.rows ?? result ?? [];
export const LAUNCH_INVENTORY_CACHE_SECONDS = 600;
const COUNTY_NAMES: Record<string, string> = { "12011": "Broward", "12086": "Miami-Dade", "12099": "Palm Beach" };
const POLICY_CONCURRENCY = 4;

const CODE_LABELS: Record<string, string> = {
  contact_unavailable: "Contact is archived, suppressed, opted out or not a production contact",
  active_sales_pipeline: "Active sales pipeline hold",
  address_marked_undeliverable: "The contact's email is already marked invalid, bounced, unsafe or opted out",
  address_changed: "The email address changed after it was prepared",
  link_not_current: "The contact no longer has a current verified link to this business",
  business_not_current: "The business is no longer a current canonical business",
  website_source_unreviewed: "The business website is a directory or government host and no independent ownership evidence exists; it stays in review",
  vertical_not_accepted: "The business has no current accepted vertical in the program",
  no_live_sequence: "No live sequence is bound to the business's vertical",
  outside_territory: "The business is outside the three program counties",
  location_unresolved: "The business location cannot be resolved to a county",
  no_fresh_validation: "No fresh valid address validation is on file (expired or never completed)",
  validation_not_valid: "The latest validation answer is not valid",
  membership_missing: "The owned sequence membership is missing",
  already_released: "Already released by an operator; it is no longer held",
  membership_not_paused: "The owned sequence membership is not paused",
  membership_not_owned: "The sequence membership does not belong to this preparation",
  package_content_changed: "The package content changed after this recipient was prepared; the normal preparation pass will refresh it",
  prepared_facts_stale: "The recipient's recorded facts no longer match current records; the normal preparation pass will refresh them",
  binding_changed: "The approved recipient, address, business, sequence or package changed since release",
};
const labelFor = (code: string) => CODE_LABELS[code]
  ?? (code.charAt(0).toUpperCase() + code.slice(1).toLowerCase().replace(/[_-]+/g, " "));

interface Row {
  id: string; state: "ready_held" | "pending_validation"; contactId: number; businessId: number;
  sequenceId: number | null; enrollmentId: number | null;
  failure: { gate: LaunchGateKey; code: string } | null;
  county: string | null; vertical: string | null;
  kind: "new" | "continuation"; currentStep: number; emailHash: string; previouslyReleased: boolean;
  freshValidated: boolean;
  binding: RecipientBinding; bindingHash: string; evidence: RecipientEvidence;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; out[index] = await fn(items[index]); }
  }));
  return out;
}

/** What an administrator approves for one recipient. Recomputed from live facts at release and at every dispatch. */
export interface RecipientBinding {
  intentId: string; contactId: number; emailHash: string; emailGeneration: number | null;
  businessId: number; programId: string | null; sequenceId: number | null; vertical: string | null; county: string | null;
  packageVersionId: string | null; contentHash: string | null; policyVersion: string | null; businessFingerprint: string | null;
}
/** Evidence recorded next to the binding but deliberately not part of its hash (it can change benignly). */
export interface RecipientEvidence { validationOperationId: string | null; linkDecisionId: string | null }

export function computeBindingHash(binding: RecipientBinding): string {
  const b = binding;
  return createHash("sha256").update(JSON.stringify([
    b.intentId, b.contactId, b.emailHash, b.emailGeneration, b.businessId, b.programId, b.sequenceId, b.vertical,
    b.county, b.packageVersionId, b.contentHash, b.policyVersion, b.businessFingerprint,
    // Rendered presentation is part of what the administrator approves; a change invalidates approvals and held releases.
    sfpLaunchPresentationFingerprint()])).digest("hex");
}

/** Reasons a held, ended journey may be continued by an explicit new release. Revoked journeys are not listed. */
export const CONTINUABLE_ENDED_REASONS = ["journey_expired", "package_content_changed", "validation_not_current"] as const;

export const LAUNCH_INVENTORY_DEADLINE_MS = 25_000;
export class LaunchInventoryDeadlineError extends Error {
  readonly code = "LAUNCH_INVENTORY_DEADLINE_EXCEEDED";
  constructor(readonly phase: string = "unknown", readonly progress: { evaluated: number; total: number } | null = null) {
    super("LAUNCH_INVENTORY_DEADLINE_EXCEEDED");
  }
}

export interface LaunchBackendHandle { pid: number; xactStart: string }
export interface LaunchPhaseTimings {
  current: "policy_read" | "recorded_facts" | "contact_policy" | "sender_and_pause" | "done";
  recordedMs: number | null; recordedRows: number | null;
  policyMs: number | null; policyTotal: number; policyEvaluated: number; policyReused: number;
  senderMs: number | null;
}
const newPhases = (): LaunchPhaseTimings => ({
  current: "policy_read", recordedMs: null, recordedRows: null, policyMs: null,
  policyTotal: 0, policyEvaluated: 0, policyReused: 0, senderMs: null,
});

/** A contact-policy answer reused for at most the inventory's own freshness window. Never read by a mutation boundary. */
type PolicyMemo = Map<string, { at: number; failure: Row["failure"] }>;
interface LaunchReadContext {
  /** True once the whole-read deadline passed or the read was superseded: no further work may start. */
  isExpired: () => boolean;
  onBackend: (backend: LaunchBackendHandle) => void;
  memo: PolicyMemo;
  phases: LaunchPhaseTimings;
}
const policyKey = (row: Row) =>
  `${row.contactId}|${row.businessId}|${row.emailHash}|${row.binding.emailGeneration ?? "-"}`;

/** Applies the shared contact/promotion/hygiene/send decision to one row that passed every recorded-fact gate. */
async function applyContactPolicy(row: Row, ctx?: LaunchReadContext): Promise<void> {
  const key = ctx ? policyKey(row) : null;
  if (ctx && key) {
    const hit = ctx.memo.get(key);
    if (hit && Date.now() - hit.at < LAUNCH_INVENTORY_CACHE_SECONDS * 1000) {
      row.failure = hit.failure; ctx.phases.policyReused++;
      return;
    }
    // Late work is fenced before it starts: an expired read opens no further policy evaluation.
    if (ctx.isExpired()) throw new LaunchInventoryDeadlineError("contact_policy",
      { evaluated: ctx.phases.policyEvaluated + ctx.phases.policyReused, total: ctx.phases.policyTotal });
  }
  let transient = false;
  try {
    const decisions = await evaluateContactDecisions(
      { contactId: row.contactId, businessId: row.businessId, channel: "email", mode: "dryRun" });
    const blocked = [decisions.promotion, decisions.dataHygiene, decisions.send]
      .find(d => d && d.status !== "eligible");
    if (blocked) row.failure = { gate: "contact_policy", code: blocked.reasonCodes[0] ?? "CONTACT_POLICY_HOLD" };
  } catch {
    transient = true;
    row.failure = { gate: "contact_policy", code: "contact_policy_unreadable" };
  }
  if (ctx && key) {
    ctx.phases.policyEvaluated++;
    // An unreadable answer is never retained: it must be asked again.
    if (!transient) ctx.memo.set(key, { at: Date.now(), failure: row.failure });
  }
}

/**
 * A whole-population read does not need a full pass over the canonical businesses and their locations for every
 * recipient. These one-pass lookups return the same values the per-row correlated forms return (identical normalization,
 * identical "exactly one canonical business" test, identical location text), so the read is cheaper, never different.
 * A read of a few recipients (dispatch verification) keeps the per-row forms. Parity is asserted row for row by
 * `scripts/test-phase6-inventory-set-reads.ts` and was measured against production data before release.
 */
const SET_READ_MIN_RECIPIENTS = 50;
export function launchSetReadCtes() {
  const phone = (v: string) => `right(regexp_replace(coalesce(${v},''),'[^0-9]','','g'),10)`;
  return sql`
    launch_unique_phones AS MATERIALIZED (
      SELECT phone FROM (SELECT ${sql.raw(phone("main_phone"))} AS phone, count(*) AS n FROM businesses
        WHERE record_class='canonical' GROUP BY 1) g WHERE n=1),
    launch_unique_domains AS MATERIALIZED (
      SELECT domain FROM (SELECT ${sql.raw(identityDomainSql("website_domain"))} AS domain, count(*) AS n FROM businesses
        WHERE record_class='canonical' GROUP BY 1) g WHERE n=1 AND domain IS NOT NULL),
    launch_location_rows AS MATERIALIZED (
      SELECT bl.business_id,
        jsonb_agg(to_jsonb(bl) ORDER BY bl.id)::text AS fingerprint,
        jsonb_agg(jsonb_build_object('id',bl.id,'is_primary',bl.is_primary,'city',bl.city,'state',bl.state,
          'postal_code',bl.postal_code,'county_fips',bl.county_fips) ORDER BY bl.id)::text AS glocs
      FROM business_locations bl GROUP BY bl.business_id)`;
}
export const SET_READ_FACTS_OPTIONS: PreparedFactsReadOptions = {
  relationship: {
    canonicalPhoneIsUnique: value => `COALESCE((${value}) IN (SELECT phone FROM launch_unique_phones),FALSE)`,
    canonicalDomainIsUnique: value => `COALESCE((${value}) IN (SELECT domain FROM launch_unique_domains),FALSE)`,
  },
  locationsFingerprintSql: "launch_loc.fingerprint",
};

/** The recorded-facts read, one row per prepared recipient. Exported so cost can be measured on exact SQL. */
export function buildRecordedLaunchQuery(
  validationTtlDays: number, intentIds?: string[], readMode: "per_row" | "set" = "per_row",
  businessIds?: number[],
) {
  const VERT = effectiveBusinessVerticalSql("b");
  const STATUS = effectiveBusinessVerticalStatusSql("b");
  const setReads = readMode === "set";
  const intentFilter = intentIds
    ? sql`AND i.id IN (${sql.join(intentIds.map(id => sql`${id}::uuid`), sql`,`)})` : sql``;
  const businessFilter = businessIds
    ? sql`AND i.business_id IN (${sql.join(businessIds.map(id => sql`${id}::integer`), sql`,`)})` : sql``;
  const glocs = setReads
    ? sql`launch_loc.glocs AS glocs,`
    : sql`(SELECT jsonb_agg(jsonb_build_object('id',bl.id,'is_primary',bl.is_primary,'city',bl.city,'state',bl.state,
          'postal_code',bl.postal_code,'county_fips',bl.county_fips) ORDER BY bl.id)
         FROM business_locations bl WHERE bl.business_id=b.id)::text AS glocs,`;

  const recordedQuery = sql`
    WITH ${boundVerticalsCte()}${setReads ? sql`, ${launchSetReadCtes()}` : sql``},
    mailforge_failed_addresses AS MATERIALIZED (
      SELECT DISTINCT lower(trim(to_address)) AS address
      FROM outbound_send_log WHERE channel='email_smtp' AND status='bounced'
        AND failure_reason IN ('Mailforge permanent delivery failure (5.1.1)',
          'Mailforge permanent delivery failure (5.1.3)', 'Mailforge permanent delivery failure (5.1.6)')
    )
    SELECT i.id::text AS id, i.preparation_state AS state, i.contact_id, i.business_id, i.sequence_id, i.enrollment_id,
      i.normalized_email_hash AS email_hash, i.program_id::text AS program_id, i.preparation_snapshot AS snapshot,
      c.email_mutation_generation AS email_generation, p.county_fips AS program_counties,
      COALESCE((${sql.raw(preparedFactsCurrentSql(setReads ? SET_READ_FACTS_OPTIONS : undefined))}), FALSE) AS facts_ok,
      (SELECT pkg.content_hash FROM sfp_campaign_package_versions pkg
        WHERE pkg.sequence_id=i.sequence_id AND pkg.lifecycle_state='current' ORDER BY pkg.id LIMIT 1) AS current_content_hash,
      (SELECT d.id::text FROM contact_business_link_decisions d
        WHERE d.contact_id=i.contact_id AND d.business_id=i.business_id AND d.decision='verified' AND d.superseded_at IS NULL
        ORDER BY d.id DESC LIMIT 1) AS link_decision_id,
      (c.id IS NOT NULL AND c.record_class='production' AND c.archived_at IS NULL
        AND COALESCE(c.do_not_contact,FALSE)=FALSE AND COALESCE(c.do_not_auto_contact,FALSE)=FALSE
        AND COALESCE(c.opted_out_email,FALSE)=FALSE AND COALESCE(c.bounce_status,'none')<>'hard'
        AND c.suppression_reason IS NULL AND c.email IS NOT NULL) AS contact_ok,
      (COALESCE(c.email_status,'unvalidated') NOT IN ('invalid','bounced','unsafe','opted_out')
        AND undeliverable.address IS NULL) AS status_ok,
      COALESCE(${ACTIVE_PIPELINE_TAG} = ANY(c.tags), FALSE) AS active_pipeline_hold,
      (encode(sha256(convert_to(lower(trim(c.email)),'UTF8')),'hex') = i.normalized_email_hash) AS address_ok,
      (c.business_id IS NOT DISTINCT FROM i.business_id AND EXISTS(SELECT 1 FROM contact_business_link_decisions d
         WHERE d.contact_id=i.contact_id AND d.business_id=i.business_id
           AND d.decision='verified' AND d.superseded_at IS NULL)) AS link_ok,
      (b.id IS NOT NULL AND b.record_class='canonical' AND COALESCE(b.do_not_visit,FALSE)=FALSE) AS business_ok,
      (${sql.raw(STATUS)}='mapped' AND EXISTS(SELECT 1 FROM sfp_programs p WHERE p.is_active AND p.taxonomy_version=2
         AND ${sql.raw(VERT)}=ANY(p.vertical_ids))) AS vertical_ok,
      ${sql.raw(VERT)} AS vertical,
      (${sql.raw(VERT)} IN (SELECT vertical FROM bound_verticals)
        AND EXISTS(SELECT 1 FROM follow_up_sequences s WHERE s.id=i.sequence_id AND s.retired_at IS NULL)) AS sequence_ok,
      b.state AS gstate, b.postal_code AS gzip, b.city AS gcity, b.website_domain AS gwebsite,
      ${sql.raw(websiteOwnershipSourceTypesSql("sl", "b"))} AS gsource_types,
      ${glocs}
      obs.outcome AS obs_outcome, obs.operation_id::text AS obs_operation_id,
      e.id AS enrollment_found, e.status AS enrollment_status, e.current_step AS enrollment_step,
      (e.metadata->>'canonicalPreparationId' = i.id::text) AS enrollment_owned,
      (COALESCE(e.metadata,'{}'::jsonb) ? 'canonicalRelease') AS enrollment_released,
      e.metadata->'canonicalRelease'->>'endedReason' AS ended_reason,
      (COALESCE(e.metadata,'{}') ? 'canonicalRelease' OR COALESCE(e.metadata->'canonicalReleaseHistory','[]') <> '[]') AS previously_released
    FROM cr04_enrollment_intents i
    LEFT JOIN contacts c ON c.id=i.contact_id
    LEFT JOIN mailforge_failed_addresses undeliverable ON undeliverable.address=lower(trim(c.email))
    LEFT JOIN businesses b ON b.id=i.business_id
    LEFT JOIN sfp_programs p ON p.id=i.program_id
    LEFT JOIN follow_up_sequences seq ON seq.id=i.sequence_id
    LEFT JOIN sequence_enrollments e ON e.id=i.enrollment_id
    ${setReads ? sql`LEFT JOIN launch_location_rows launch_loc ON launch_loc.business_id=b.id` : sql``}
    LEFT JOIN LATERAL (
      SELECT po.outcome, po.operation_id FROM provider_observations po
        JOIN provider_operations op ON op.id=po.operation_id AND op.state='completed' AND op.provider='zerobounce'
       WHERE po.subject_type IN ('business','contact') AND po.email_token_hash=i.normalized_email_hash
         AND po.provider='zerobounce' AND po.retryable=FALSE AND po.outcome IN ('valid','invalid')
         AND po.observed_at > now() - (${validationTtlDays}::text||' days')::interval AND po.observed_at <= now()
         AND LEAST(COALESCE(po.expires_at, po.observed_at + (${validationTtlDays}::text||' days')::interval),
                   po.observed_at + (${validationTtlDays}::text||' days')::interval) > now()
       ORDER BY po.observed_at DESC LIMIT 1) obs ON TRUE
    WHERE i.program_id IS NOT NULL AND i.preparation_state IN ('ready_held','pending_validation') ${intentFilter} ${businessFilter}`;
  return recordedQuery;
}

async function evaluateLaunchRows(
  opts: { intentIds?: string[]; businessIds?: number[]; mode?: "release" | "dispatch"; deferPolicy?: boolean; ctx?: LaunchReadContext } = {},
): Promise<{ results: Row[] }> {
  const mode = opts.mode ?? "release";
  const ctx = opts.ctx;
  if (ctx) ctx.phases.current = "policy_read";
  const policy = await getActiveSfpOutreachPolicy({ bypassCache: true });
  const recordedQuery = buildRecordedLaunchQuery(policy.validationTtlDays, opts.intentIds,
    !opts.intentIds || opts.intentIds.length >= SET_READ_MIN_RECIPIENTS ? "set" : "per_row", opts.businessIds);
  const recordedStarted = Date.now();
  if (ctx) ctx.phases.current = "recorded_facts";
  // A bounded read runs in one identified transaction so its deadline can cancel the exact backend (pid + xact_start)
  // and a transaction acquired after expiry never reaches its value query.
  const recorded = ctx
    ? await db.transaction(async tx => {
        await tx.execute(sql.raw(`SET LOCAL statement_timeout='${LAUNCH_INVENTORY_DEADLINE_MS}ms'`));
        const identity = rows(await tx.execute(sql`SELECT pg_backend_pid()::int AS pid, now()::text AS started`))[0];
        if (identity) ctx.onBackend({ pid: Number(identity.pid), xactStart: String(identity.started) });
        if (ctx.isExpired()) throw new LaunchInventoryDeadlineError("recorded_facts");
        return rows(await tx.execute(recordedQuery));
      })
    : rows(await db.execute(recordedQuery));
  if (ctx) { ctx.phases.recordedMs = Date.now() - recordedStarted; ctx.phases.recordedRows = recorded.length; }

  const results: Row[] = recorded.map(r => {
    const state = r.state as Row["state"];
    const geo = resolveBusinessCounty({ gstate: r.gstate, gzip: r.gzip, gcity: r.gcity, glocs: r.glocs });
    const county = geo.countyFips;
    const counties: string[] = (r.program_counties ?? []).map(String);
    const snapshot = (r.snapshot && typeof r.snapshot === "object" ? r.snapshot : {}) as Record<string, any>;
    let failure: Row["failure"] = null;
    const fail = (gate: LaunchGateKey, code: string) => { failure ??= { gate, code }; };
    if (!r.contact_ok) fail("contact_current", "contact_unavailable");
    else if (!r.address_ok) fail("address_unchanged", "address_changed");
    else if (!r.status_ok) fail("contact_current", "address_marked_undeliverable");
    if (!r.link_ok) fail("business_link_current", "link_not_current");
    if (!r.business_ok) fail("business_current", "business_not_current");
    else if (websiteSourceNeedsOwnershipReview(r.gwebsite, (r.gsource_types ?? []) as string[])) fail("business_current", "website_source_unreviewed");
    if (!r.vertical_ok) fail("accepted_vertical", "vertical_not_accepted");
    else if (!r.sequence_ok) fail("sequence_bound", "no_live_sequence");
    if (geo.outcome !== "resolved") fail("in_territory", "location_unresolved");
    else if (!counties.includes(String(county))) fail("in_territory", "outside_territory");
    // The recorded preparation must still describe today's facts, including the package pin. A stale pin is
    // refreshed by the ordinary preparation worker; until then the recipient is not releasable.
    const packageChanged = !!snapshot.contentHash && !!r.current_content_hash && snapshot.contentHash !== r.current_content_hash;
    if (!r.facts_ok) fail("prepared_facts_current", packageChanged ? "package_content_changed" : "prepared_facts_stale");
    let kind: Row["kind"] = "new";
    const step = r.enrollment_step == null ? 0 : Number(r.enrollment_step);
    if (state === "ready_held") {
      if (!r.obs_outcome) fail("fresh_validation", "no_fresh_validation");
      else if (r.obs_outcome !== "valid") fail("fresh_validation", "validation_not_valid");
      if (mode === "release") {
        if (step === 0 && r.active_pipeline_hold) fail("contact_policy", "active_sales_pipeline");
        if (!r.enrollment_found) fail("paused_membership", "membership_missing");
        else if (r.enrollment_released) {
          // A journey held for a reason that is not the recipient's fault may be released again by an explicit new
          // release: mid-journey it continues at the next touch; never sent, it is released like a new recipient.
          const continuable = r.enrollment_status === "paused"
            && (CONTINUABLE_ENDED_REASONS as readonly string[]).includes(String(r.ended_reason ?? ""));
          if (continuable) kind = step > 0 ? "continuation" : "new"; else fail("paused_membership", "already_released");
        }
        else if (r.enrollment_status !== "paused") fail("paused_membership", "membership_not_paused");
        else if (!r.enrollment_owned) fail("paused_membership", "membership_not_owned");
      }
    }
    const binding: RecipientBinding = {
      intentId: String(r.id), contactId: Number(r.contact_id), emailHash: String(r.email_hash),
      emailGeneration: r.email_generation == null ? null : Number(r.email_generation),
      businessId: Number(r.business_id), programId: r.program_id ? String(r.program_id) : null,
      sequenceId: r.sequence_id === null ? null : Number(r.sequence_id), vertical: r.vertical ?? null,
      county: county ? String(county) : null,
      packageVersionId: snapshot.packageVersionId ?? null, contentHash: snapshot.contentHash ?? null,
      policyVersion: snapshot.policyVersion == null ? null : String(snapshot.policyVersion),
      businessFingerprint: snapshot.businessSourceFingerprint ?? null,
    };
    return { id: String(r.id), state, contactId: Number(r.contact_id), businessId: Number(r.business_id),
      sequenceId: r.sequence_id === null ? null : Number(r.sequence_id),
      enrollmentId: r.enrollment_id === null ? null : Number(r.enrollment_id),
      failure, county: county ? String(county) : null, vertical: r.vertical ?? null,
      previouslyReleased: Boolean(r.previously_released), kind, currentStep: step, emailHash: String(r.email_hash), binding, bindingHash: computeBindingHash(binding),
      freshValidated: Boolean(r.contact_ok && r.address_ok && r.status_ok && r.link_ok && r.obs_outcome === "valid"),
      evidence: { validationOperationId: r.obs_operation_id ?? null, linkDecisionId: r.link_decision_id ?? null } };
  });

  // Consent, hygiene and promotion rules come from the same authority recipient preparation uses. Evaluating them
  // costs a few hundred milliseconds per recipient, so callers that only need the first N recipients defer it and
  // apply it row by row (`applyContactPolicy`); the full inventory count still evaluates every remaining row.
  if (!opts.deferPolicy) {
    const pending = results.filter(r => !r.failure);
    const policyStarted = Date.now();
    if (ctx) { ctx.phases.current = "contact_policy"; ctx.phases.policyTotal = pending.length; }
    const evaluate = () => mapWithConcurrency(pending, POLICY_CONCURRENCY, r => applyContactPolicy(r, ctx));
    if (ctx || opts.businessIds) {
      // The aggregate read loads, in a few set queries, what the shared policy authority reads for every recipient that
      // is not already answered by the memo. A gap or a failed load only means the authority reads per contact, as before.
      const unanswered = pending.filter(r => {
        const hit = ctx?.memo.get(policyKey(r));
        return !(hit && Date.now() - hit.at < LAUNCH_INVENTORY_CACHE_SECONDS * 1000);
      });
      const snapshot = unanswered.length === 0 ? undefined
        : await loadContactPolicySnapshot(unanswered.map(r => ({ contactId: r.contactId, businessId: r.businessId })))
          .catch(() => undefined);
      if (ctx?.isExpired()) throw new LaunchInventoryDeadlineError("contact_policy",
        { evaluated: ctx.phases.policyEvaluated + ctx.phases.policyReused, total: ctx.phases.policyTotal });
      if (snapshot) await withContactPolicySnapshot(snapshot, evaluate); else await evaluate();
    } else {
      await evaluate();
    }
    if (ctx) ctx.phases.policyMs = Date.now() - policyStarted;
  }

  return { results };
}

/**
 * Re-derives one prepared recipient's binding from live facts. Used inside release execution and at final
 * dispatch authorization. `ok` is false when any launch requirement fails or the binding no longer matches.
 */
export async function verifyRecipientBinding(
  intentId: string, expectedBindingHash: string,
): Promise<{ ok: boolean; reason: string | null; bindingHash: string | null; binding: RecipientBinding | null; evidence: RecipientEvidence | null }> {
  const { results } = await evaluateLaunchRows({ intentIds: [intentId], mode: "dispatch" });
  const row = results[0];
  if (!row) return { ok: false, reason: "prepared_facts_stale", bindingHash: null, binding: null, evidence: null };
  if (row.failure) return { ok: false, reason: row.failure.code, bindingHash: row.bindingHash, binding: row.binding, evidence: row.evidence };
  if (row.bindingHash !== expectedBindingHash) {
    return { ok: false, reason: "binding_changed", bindingHash: row.bindingHash, binding: row.binding, evidence: row.evidence };
  }
  return { ok: true, reason: null, bindingHash: row.bindingHash, binding: row.binding, evidence: row.evidence };
}

/** Read-only counterpart for readiness. Failure to load the snapshot is not
 * allowed to fall back to a policy path that records commercial observations. */
export async function readRecipientBinding(intentId:string,expectedBindingHash:string){
 const {results}=await evaluateLaunchRows({intentIds:[intentId],mode:'dispatch',deferPolicy:true});
 const row=results[0];
 if(!row)return {ok:false,reason:'prepared_facts_stale'};
 if(row.failure)return {ok:false,reason:row.failure.code};
 if(row.bindingHash!==expectedBindingHash)return {ok:false,reason:'binding_changed'};
 const snapshot=await loadContactPolicySnapshot([{contactId:row.contactId,businessId:row.businessId}]);
 return withContactPolicySnapshot(snapshot,async()=>{
   await applyContactPolicy(row);
   return {ok:!row.failure,reason:row.failure?.code??null};
 });
}

/** Review one existing held membership without selecting a substitute for its business or address. */
export async function readHeldRecipientForReview(intentId: string, enrollmentId: number) {
  const { results } = await evaluateLaunchRows({ intentIds: [intentId] });
  const row = results[0];
  if (!row || row.state !== "ready_held" || row.enrollmentId !== enrollmentId || row.sequenceId === null) {
    return { recipient: null, reason: "This enrollment no longer has an owned, ready-held preparation." };
  }
  if (row.failure) return { recipient: null, reason: labelFor(row.failure.code) };
  return { recipient: qualifiedRecipient(row), reason: null };
}

function qualifiedRecipient(row: Row): QualifiedReadyHeldRecipient {
  return { intentId: row.id, enrollmentId: row.enrollmentId!, contactId: row.contactId,
    businessId: row.businessId, sequenceId: row.sequenceId!, county: row.county ? (COUNTY_NAMES[row.county] ?? row.county) : null,
    vertical: row.vertical, kind: row.kind, currentStep: row.currentStep, emailHash: row.emailHash,
    binding: row.binding, bindingHash: row.bindingHash, evidence: row.evidence };
}

/** Read the current release gates for one retained discovery cohort without changing eligibility. */
export async function readDiscoveryRecipientYield(businessIds: number[]) {
  const { results } = businessIds.length ? await evaluateLaunchRows({ businessIds }) : { results: [] };
  const qualified = new Set(results.filter(row => row.state === "ready_held" && !row.failure).map(row => row.businessId));
  const prepared = new Set(results.map(row => row.businessId));
  const blockers = new Map<string, { label: string; businesses: Set<number> }>();
  for (const row of results) {
    if (qualified.has(row.businessId)) continue;
    const code = row.failure?.code ?? "no_fresh_validation";
    const entry = blockers.get(code) ?? { label: labelFor(code), businesses: new Set<number>() };
    entry.businesses.add(row.businessId);
    blockers.set(code, entry);
  }
  return {
    preparedBusinesses: prepared.size,
    validatedBusinesses: new Set(results.filter(row => row.freshValidated).map(row => row.businessId)).size,
    qualifiedPrimaries: qualified.size,
    blocked: [...blockers].map(([code, entry]) => ({ code, label: entry.label, businesses: entry.businesses.size }))
      .sort((a, b) => b.businesses - a.businesses || a.code.localeCompare(b.code)),
  };
}

export async function computeSfpLaunchInventory(ctx?: LaunchReadContext): Promise<SfpLaunchInventory> {
  const { results } = await evaluateLaunchRows({ ctx });
  const summarize = (state: Row["state"]): LaunchInventoryPopulation => {
    const all = results.filter(r => r.state === state);
    const qualified = all.filter(r => !r.failure);
    const byBusiness = new Map<number, number>();
    for (const r of qualified) byBusiness.set(r.businessId, (byBusiness.get(r.businessId) ?? 0) + 1);
    const counts = new Map<string, LaunchReasonCount>();
    for (const r of all) if (r.failure) {
      const key = `${r.failure.gate}|${r.failure.code}`;
      const entry = counts.get(key) ?? { gate: r.failure.gate, code: r.failure.code, label: labelFor(r.failure.code), count: 0 };
      entry.count++; counts.set(key, entry);
    }
    return {
      recorded: all.length, qualified: qualified.length, qualifiedBusinesses: byBusiness.size,
      primaryRecipients: byBusiness.size, alternates: qualified.length - byBusiness.size,
      blocked: [...counts.values()].sort((a, b) => b.count - a.count),
    };
  };

  // County by vertical for qualified businesses (one primary recipient per business).
  const cells = new Map<string, { county: string; vertical: string; businesses: Set<number>; recipients: number }>();
  for (const r of results.filter(x => x.state === "ready_held" && !x.failure)) {
    const key = `${r.county}|${r.vertical}`;
    const cell = cells.get(key) ?? { county: COUNTY_NAMES[String(r.county)] ?? String(r.county), vertical: String(r.vertical),
      businesses: new Set<number>(), recipients: 0 };
    cell.businesses.add(r.businessId); cell.recipients++; cells.set(key, cell);
  }
  const byCountyAndVertical: LaunchCountyVerticalCell[] = [...cells.values()]
    .map(c => ({ county: c.county, vertical: c.vertical, businesses: c.businesses.size, recipients: c.recipients }))
    .sort((a, b) => a.county.localeCompare(b.county) || b.businesses - a.businesses);

  // Sender state: the same capacity definition preview, release execution and dispatch reserve against.
  const senderStarted = Date.now();
  if (ctx) {
    ctx.phases.current = "sender_and_pause";
    if (ctx.isExpired()) throw new LaunchInventoryDeadlineError("sender_and_pause");
  }
  const identities = rows(await db.execute(sql`SELECT is_active AS "isActive", warmup_status AS "warmupStatus",
    daily_limit AS "dailyLimit", sent_today AS "sentToday" FROM sending_identities`));
  const usable = identities.filter(isUsableSenderIdentity);
  const senderCapacity = await readSenderCapacity();
  const capacity = senderCapacity.sender?.usable
    ? Math.min(senderCapacity.identityLimit ?? senderCapacity.globalCeiling, senderCapacity.globalCeiling) : 0;
  const sentToday = senderCapacity.identityUsedElsewhere + senderCapacity.identityUsedByLaunch;
  const remainingCapacity = senderCapacity.remaining;
  const readyPopulation = summarize("ready_held");

  const releaseBlockers: LaunchReleaseBlocker[] = [];
  const lifecycle = decideCr06PromotionalLifecycle({ boundary: "sequence_transport" });
  releaseBlockers.push({
    key: "promotional_execution", label: "Promotional delivery authority",
    state: lifecycle.allowed ? "ok" : "blocked",
    detail: lifecycle.allowed ? "Promotional execution is admitted by the lifecycle authority."
      : "The lifecycle authority refuses all promotional execution, so the sequence worker will not claim a promotional step, except for held recipients an administrator releases through the operator release (bounded by policy and actual sender capacity, a finite admission window and journey period, revocable).",
  });
  try {
    const { getPauseState } = await import("./outbound-pause-authority");
    const pause = await getPauseState();
    releaseBlockers.push({ key: "outbound_pause", label: "Outbound pause", state: pause.state === "paused" ? "blocked" : "ok",
      detail: pause.state === "paused" ? "Outbound is paused. It stays paused until an operator releases it." : `Outbound pause state: ${pause.state}.` });
  } catch {
    releaseBlockers.push({ key: "outbound_pause", label: "Outbound pause", state: "unknown", detail: "The pause state could not be read." });
  }
  releaseBlockers.push({
    key: "sender_capacity", label: "Sending identity and daily capacity",
    state: !senderCapacity.sender?.usable || remainingCapacity <= 0 ? "blocked" : "ok",
    detail: !senderCapacity.sender
      ? "The selected sending address has no sending identity."
      : !senderCapacity.sender.usable
        ? "The selected sending identity is not switched on with a warm or warming state."
        : `${senderCapacity.sender.emailAddress}: ${senderCapacity.identityLimit === null ? "no mailbox limit"
          : `${senderCapacity.identityRemaining} of ${senderCapacity.identityLimit} remain for the mailbox`}. ${remainingCapacity} new contacts can be released. ${senderCapacity.committedFirstEmails} first emails and ${senderCapacity.committedNext24h - senderCapacity.committedFirstEmails} follow-ups are due in the next 24 hours.`,
  });

  if (ctx) { ctx.phases.senderMs = Date.now() - senderStarted; ctx.phases.current = "done"; }
  return {
    observedAt: new Date().toISOString(),
    maxAgeSeconds: LAUNCH_INVENTORY_CACHE_SECONDS,
    readyHeld: readyPopulation,
    pendingValidation: summarize("pending_validation"),
    byCountyAndVertical,
    sender: {
      usableIdentities: usable.length, totalIdentities: identities.length, dailyCapacity: capacity, sentToday,
      daysOfFirstTouches: capacity > 0 ? Math.round((readyPopulation.primaryRecipients / capacity) * 10) / 10 : null,
    },
    releaseBlockers,
    notes: [
      "Each recorded recipient is re-checked now against the current rules; the stored state alone is not trusted.",
      "A qualified recipient is not authorized to send. Sending stays held until an operator releases it.",
      "Pending-validation recipients are checked on every rule except validation and membership, which they do not have yet.",
      "One primary recipient per business is counted first; other qualified recipients are kept as alternates.",
    ],
  };
}

interface InventoryFlight {
  generation: number;
  startedAt: number;
  backend: LaunchBackendHandle | null;
  expired: boolean;
  phases: LaunchPhaseTimings;
  expire: () => void;
  promise: Promise<SfpLaunchInventory>;
}

// Generation fence, as for the backlog: a fresh recount opens a new generation. A computation from an older
// generation can neither populate the cache nor be joined, and its policy answers go to its own orphaned memo.
let generation = 0;
let cache: { at: number; generation: number; value: SfpLaunchInventory } | null = null;
let inflight: InventoryFlight | null = null;
// Contact-policy answers survive an expired read, so a retry continues instead of repeating work.
let policyMemo: PolicyMemo = new Map();

/** Cancels only the exact transaction identified at start, so a recycled backend pid is never touched. */
async function cancelInventoryBackend(backend: LaunchBackendHandle | null): Promise<void> {
  if (!backend) return;
  try {
    await db.execute(sql`SELECT pg_cancel_backend(pid) FROM pg_stat_activity
      WHERE pid=${backend.pid} AND xact_start=${backend.xactStart}::timestamptz`);
  } catch (error: any) {
    console.error(`[launch-inventory] cancel request failed sqlstate=${error?.cause?.code ?? error?.code ?? "n/a"}`);
  }
}

function logInventoryPhases(outcome: string, phases: LaunchPhaseTimings, totalMs: number) {
  console.log(`[launch-inventory] ${outcome} totalMs=${totalMs} phase=${phases.current} recordedMs=${phases.recordedMs} `
    + `recordedRows=${phases.recordedRows} policyMs=${phases.policyMs} policyTotal=${phases.policyTotal} `
    + `policyEvaluated=${phases.policyEvaluated} policyReused=${phases.policyReused} senderMs=${phases.senderMs}`);
}

/** Test seam: the computation a flight runs. Production uses the default. */
export const launchInventoryDeps = {
  compute: (ctx: LaunchReadContext) => computeSfpLaunchInventory(ctx),
};

function startInventoryFlight(deadlineMs: number): InventoryFlight {
  const startedAt = Date.now();
  const phases = newPhases();
  const flight = { generation, startedAt, backend: null, expired: false, phases } as InventoryFlight;
  const flightMemo = policyMemo;
  let timer: NodeJS.Timeout | null = null;
  let retry: NodeJS.Timeout | null = null;
  let rejectCaller: (error: Error) => void = () => undefined;
  const stop = () => { if (timer) clearTimeout(timer); if (retry) clearInterval(retry); };
  const callerBound = new Promise<never>((_, reject) => { rejectCaller = reject; });
  callerBound.catch(() => undefined);
  const deadlineError = () => new LaunchInventoryDeadlineError(phases.current,
    phases.policyTotal ? { evaluated: phases.policyEvaluated + phases.policyReused, total: phases.policyTotal } : null);
  flight.expire = () => {
    if (flight.expired) return;
    flight.expired = true;
    logInventoryPhases("deadline", phases, Date.now() - startedAt);
    rejectCaller(deadlineError());
    void cancelInventoryBackend(flight.backend);
    if (!retry) retry = setInterval(() => { void cancelInventoryBackend(flight.backend); }, 1000);
    if (inflight === flight) inflight = null;
  };
  const ctx: LaunchReadContext = {
    isExpired: () => flight.expired || flight.generation !== generation,
    onBackend: (backend) => { flight.backend = backend; if (flight.expired) void cancelInventoryBackend(backend); },
    memo: flightMemo, phases,
  };
  const computation = launchInventoryDeps.compute(ctx)
    .then((value) => {
      stop();
      if (flight.expired) throw deadlineError();
      logInventoryPhases("ok", phases, Date.now() - startedAt);
      if (flight.generation === generation) cache = { at: Date.now(), generation: flight.generation, value };
      return value;
    }, (error) => {
      stop();
      if (flight.expired) throw deadlineError();
      logInventoryPhases("error", phases, Date.now() - startedAt);
      // A cancelled statement surfaced after expiry is the deadline, not a database fault.
      throw error;
    })
    .finally(() => { if (inflight === flight) inflight = null; });
  computation.catch(() => undefined);
  flight.promise = Promise.race([computation, callerBound]);
  timer = setTimeout(() => flight.expire(), deadlineMs);
  timer.unref?.();
  flight.promise.catch(() => undefined);
  return flight;
}

/** Cached, single-flight read with a whole-read deadline. A failed or late read never serves a made-up number. */
export async function readSfpLaunchInventory(opts: { fresh?: boolean; deadlineMs?: number } = {}): Promise<SfpLaunchInventory> {
  if (!opts.fresh && cache && cache.generation === generation && Date.now() - cache.at < LAUNCH_INVENTORY_CACHE_SECONDS * 1000) {
    return cache.value;
  }
  if (opts.fresh) {
    generation += 1;
    cache = null;
    policyMemo = new Map();
    if (inflight) { const older = inflight; inflight = null; older.expire(); }
  }
  if (!inflight || inflight.expired) inflight = startInventoryFlight(opts.deadlineMs ?? LAUNCH_INVENTORY_DEADLINE_MS);
  return inflight.promise;
}

/**
 * What the current read is doing, for an operator waiting on it. In-memory only: it never starts, joins or extends a read and
 * never touches the database, so watching it cannot add load. `idle` means no read is running (not that a count is current).
 */
export function readLaunchInventoryProgress(now: number = Date.now()): LaunchInventoryProgress {
  const flight = inflight;
  if (!flight || flight.expired) {
    return { state: "idle", elapsedMs: null, deadlineMs: LAUNCH_INVENTORY_DEADLINE_MS, phase: null, evaluated: null, total: null };
  }
  const total = flight.phases.policyTotal;
  return {
    state: "running", elapsedMs: Math.max(0, now - flight.startedAt), deadlineMs: LAUNCH_INVENTORY_DEADLINE_MS,
    phase: flight.phases.current,
    evaluated: total ? flight.phases.policyEvaluated + flight.phases.policyReused : null, total: total || null,
  };
}

/** Test seam: drops cache, memo and any flight so suites start from a known state. */
export function resetLaunchInventoryForTests(): void {
  generation += 1; cache = null; policyMemo = new Map();
  if (inflight) { const older = inflight; inflight = null; older.expire(); }
}

export { LAUNCH_GATE_LABELS };

export interface QualifiedReadyHeldRecipient {
  intentId: string; enrollmentId: number; contactId: number; businessId: number; sequenceId: number;
  county: string | null; vertical: string | null;
  kind: "new" | "continuation"; currentStep: number; emailHash: string;
  binding: RecipientBinding; bindingHash: string; evidence: RecipientEvidence;
}

/**
 * Recipients that pass every launch requirement right now (including the package pin and current facts).
 * Continuations of ended journeys come first, then new recipients. At most one recipient per business and
 * one per normalized address; a business or address that already has a journey in flight is skipped. Distinct
 * businesses and people are never merged: the others simply stay held.
 */
export async function listQualifiedPrimaryRecipients(
  opts: { limit?: number; accept?: (row: { sequenceId: number }) => Promise<boolean> | boolean } = {},
): Promise<QualifiedReadyHeldRecipient[]> {
  return (await selectPrimaryRecipients(opts)).chosen;
}

/**
 * With a limit or an accept filter the shared contact policy is applied only to the recipients actually considered
 * for selection (in order), not to every candidate, so selection cost follows the release size rather than the
 * whole prepared population. `primaryCandidates` counts distinct primary recipients that pass every recorded-fact
 * gate before that policy check.
 */
export async function selectPrimaryRecipients(
  opts: { limit?: number; newRecipientLimit?: number; enrollmentIds?: ReadonlySet<number>; newBatch?: { previousIds: number[] };
    accept?: (row: { sequenceId: number }) => Promise<boolean> | boolean } = {},
): Promise<{ chosen: QualifiedReadyHeldRecipient[]; primaryCandidates: number }> {
  const lazy = opts.limit !== undefined || opts.enrollmentIds !== undefined || opts.accept !== undefined;
  const { results } = await evaluateLaunchRows({ deferPolicy: lazy });
  const priorIds = new Set(opts.newBatch?.previousIds);
  const inFlight = rows(await db.execute(sql`
    SELECT i.business_id, i.normalized_email_hash AS email_hash
      FROM sequence_enrollments e JOIN cr04_enrollment_intents i ON i.id::text=e.metadata->>'canonicalPreparationId'
     WHERE (e.status='active' AND COALESCE(e.metadata,'{}'::jsonb) ? 'canonicalRelease')
        ${priorIds.size ? sql`OR e.id IN (${sql.join([...priorIds].map(id => sql`${id}`), sql`,`)})` : sql``}`));
  const attemptedIds = opts.newBatch ? new Set(rows(await db.execute(sql`
    SELECT DISTINCT l.sequence_enrollment_id AS id FROM outbound_send_log l
    JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id
    WHERE e.current_step=0 AND e.metadata ? 'canonicalPreparationId'`)).map(row => Number(row.id))) : new Set<number>();
  const busyBusinesses = new Set(inFlight.map(r => Number(r.business_id)));
  const busyAddresses = new Set(inFlight.map(r => String(r.email_hash)));
  const candidates = results
    .filter(r => r.state === "ready_held" && !r.failure && r.enrollmentId !== null && r.sequenceId !== null)
    .filter(r => !opts.newBatch || (r.currentStep === 0 && !r.previouslyReleased
      && !priorIds.has(r.enrollmentId!) && !attemptedIds.has(r.enrollmentId!)))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "continuation" ? -1 : 1) || a.enrollmentId! - b.enrollmentId!);
  const businesses = new Set<number>(busyBusinesses);
  const addresses = new Set<string>(busyAddresses);
  const chosen: Row[] = [];
  let newRecipientsChosen = 0;
  const accepted = new Map<number, boolean>();
  const seenBusinesses = new Set<number>(busyBusinesses), seenAddresses = new Set<string>(busyAddresses);
  let primaryCandidates = 0;
  for (const r of candidates) {
    if (seenBusinesses.has(r.businessId) || seenAddresses.has(r.emailHash)) continue;
    seenBusinesses.add(r.businessId); seenAddresses.add(r.emailHash); primaryCandidates++;
  }
  const select = async () => {
    for (const r of candidates) {
      if (opts.limit !== undefined && chosen.length >= opts.limit) break;
      if (opts.enrollmentIds && !opts.enrollmentIds.has(r.enrollmentId!)) continue;
      if (r.kind === "new" && opts.newRecipientLimit !== undefined && newRecipientsChosen >= opts.newRecipientLimit) continue;
      if (businesses.has(r.businessId) || addresses.has(r.emailHash)) continue;
      if (opts.accept) {
        if (!accepted.has(r.sequenceId!)) accepted.set(r.sequenceId!, await opts.accept({ sequenceId: r.sequenceId! }));
        if (!accepted.get(r.sequenceId!)) continue;
      }
      // A recipient the shared policy refuses must not consume its business or address: an alternate may still qualify.
      if (lazy) { await applyContactPolicy(r); if (r.failure) continue; }
      businesses.add(r.businessId); addresses.add(r.emailHash); chosen.push(r);
      if (r.kind === "new") newRecipientsChosen++;
    }
  };
  // Keep large first-touch previews on a fresh set of policy facts, using the
  // same per-contact authority as smaller releases.
  const snapshot = opts.newBatch && lazy
    ? await loadContactPolicySnapshot(candidates).catch(() => undefined) : undefined;
  if (snapshot) await withContactPolicySnapshot(snapshot, select); else await select();
  return { primaryCandidates, chosen: chosen.map(qualifiedRecipient) };
}
