/**
 * Nationwide Serper lookup for businesses already in the CRM.
 *
 * Finds the website, phone, address and Google category of existing canonical businesses in any US state, with or
 * without an industry. It creates no business, contact, link, industry, enrollment or send.
 *
 *  - Closed unless system_settings.serper_nationwide_lookup is valid (see parseNationwideLookupGate). Every request is
 *    reserved in the credit ledger first and goes through SerperGateway, so the global switch and circuit still apply.
 *  - One SQL expression decides who is eligible; the selector and the per-state count both use it, so they agree.
 *  - A listing is accepted only on evidence it returned itself (serper-nationwide-matcher.ts). Accepted values are kept
 *    as encrypted evidence and copied only into EMPTY business fields, with provenance and an audit entry.
 *  - Every other outcome is remembered for a long but finite time and reopened by a changed name, address or phone.
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { sanitizeAuditPayload } from "./audit-sanitizer";
import type { SerperGateway } from "./serper-gateway";
import { recordAttemptTelemetry, reportedCreditsOf, US_STATE_CODES, type LookupOutcomeKind } from "./serper-business-identity";
import {
  evaluateNationwidePlaces, NATIONWIDE_MATCHER_RULE_VERSION, parseUsAddress, planNationwideRequests,
  type NationwideEvaluation, type NationwideLookupInput, type ParsedUsAddress,
} from "./serper-nationwide-matcher";
import {
  claimSerperLookup, NATIONWIDE_LOOKUP_PROFILE, recordSerperLookupOutcome, releaseSerperLookupClaim,
  serperLookupExclusionSql, serperLookupInputsFingerprint,
} from "./cro03/sfp-serper-lookup-memory";
import {
  createDurableRequestAllowance, readUnlabeledDiscoveryLedgerUsage, type AllowanceScope, type RequestAllowance,
} from "./cro03/sfp-serper-allowance";
import { writeSfpPaidCandidateEvidence } from "./cro03/sfp-paid-evidence-writer";
import { unseal } from "./cro03/candidate-evidence-service";
import { businessHasDbprLineageSql } from "./dbpr";

const rows = (r: any): any[] => r?.rows ?? r ?? [];
type Executor = { execute: (query: any) => Promise<any> };

export const NATIONWIDE_LOOKUP_SETTING_KEY = "serper_nationwide_lookup";
export const NATIONWIDE_ALLOWANCE_KEY = "serper_nationwide_lookup";
export const NATIONWIDE_LOOKUP_CALLER = "server/services/serper-nationwide-lookup.ts";
const STAGE_KEY = "serper_nationwide_lookup";
const ALLOWANCE_SCOPE: AllowanceScope = { allowanceKey: NATIONWIDE_ALLOWANCE_KEY, endpoints: ["/places"] };
const MAX_CONSECUTIVE_FAILURES = 3;
const PROCESSING_ERROR = "processing_error";

// ── Setting ──────────────────────────────────────────────────────────────────

export interface NationwideLookupGate {
  enabled: boolean;
  /** Provider requests one run may send. At least 2, because one business can need two. */
  perRunRequests: number;
  /** Provider requests in any rolling 24 hours, across all runs. Required: there is no "unlimited". */
  dailyRequests: number;
  /** Most credits one request may cost. A higher reported charge closes the lookup until this is raised. */
  maxCreditsPerRequest: number;
  /** Optional extra ceiling on credits in any rolling 24 hours. */
  dailyCredits: number | null;
}
const CLOSED: NationwideLookupGate = { enabled: false, perRunRequests: 0, dailyRequests: 0, maxCreditsPerRequest: 0, dailyCredits: null };

/** Anything missing, malformed or too small to finish one lookup is closed. */
export function parseNationwideLookupGate(value: unknown): NationwideLookupGate {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || Array.isArray(v) || v.enabled !== true) return CLOSED;
  const whole = (n: unknown, min: number): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= min;
  const maxCreditsPerRequest = v.maxCreditsPerRequest ?? 1, dailyCredits = v.dailyCredits ?? null;
  if (!whole(v.perRunRequests, 2) || !whole(v.dailyRequests, 2) || !whole(maxCreditsPerRequest, 1)) return CLOSED;
  if (dailyCredits !== null && !whole(dailyCredits, 2 * maxCreditsPerRequest)) return CLOSED;
  return { enabled: true, perRunRequests: v.perRunRequests, dailyRequests: v.dailyRequests, maxCreditsPerRequest, dailyCredits };
}

export async function readNationwideLookupGate(): Promise<NationwideLookupGate> {
  const row = rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${NATIONWIDE_LOOKUP_SETTING_KEY} LIMIT 1`))[0];
  return parseNationwideLookupGate(row?.value);
}

/** Requests and credits counted against the rolling 24-hour limits. */
export const readNationwideLookupUsage = () => readUnlabeledDiscoveryLedgerUsage(db, NATIONWIDE_ALLOWANCE_KEY);

// ── Eligibility (the only definition) ────────────────────────────────────────

const STATE_LOOKUP_JSON = JSON.stringify(Object.fromEntries(
  Object.entries(US_STATE_CODES).flatMap(([name, code]) => [[name, code], [code, code]])));

/** Why a business is not looked up, most fundamental reason first. NULL means eligible. */
export type NationwideExclusion =
  | "has_website" | "closed_or_suppressed" | "test_or_demo" | "existing_customer" | "do_not_contact" | "quarantined"
  | "state_license_import" | "outside_us_states" | "person_name" | "name_only" | "recently_looked_up";

/**
 * One row per canonical business with its normalized state, search group and exclusion. Mirrors planNationwideRequests:
 * searchable means a phone, a ZIP, or a city with a recognised state. A name alone never is.
 * `onlyBusinessId` narrows it to one business for the re-check made just before spending.
 */
function eligibilitySql(onlyBusinessId?: number) {
  const only = (column: string) => onlyBusinessId === undefined ? sql`TRUE` : sql`${sql.raw(column)}=${onlyBusinessId}`;
  return sql`
    WITH linked AS MATERIALIZED (
      SELECT c.business_id,
             bool_or(c.archived_at IS NULL AND COALESCE(c.existing_merchant_customer,FALSE)) AS customer,
             bool_or(COALESCE(c.do_not_contact,FALSE) OR COALESCE(c.do_not_auto_contact,FALSE)
               OR COALESCE(c.lifecycle_stage,'')='do_not_contact') AS do_not_contact,
             bool_or(c.archived_at IS NULL AND COALESCE(c.record_class,'') IN ('test','demo','synthetic')) AS test_record,
             array_agg(lower(btrim(c.first_name)||' '||btrim(c.last_name)))
               FILTER (WHERE btrim(COALESCE(c.first_name,''))<>'' AND btrim(COALESCE(c.last_name,''))<>'') AS person_names
        FROM contacts c WHERE c.business_id IS NOT NULL AND ${only("c.business_id")} GROUP BY c.business_id
    ), inputs AS (
      SELECT b.*,
             btrim(regexp_replace(regexp_replace(lower(COALESCE(b.state,'')),'[^a-z\\s]','','g'),'\\s+',' ','g')) AS state_text,
             COALESCE(b.postal_code,'') ~ '^\\s*\\d{5}(-?\\d{4})?\\s*$' AS has_zip,
             btrim(COALESCE(b.city,''))<>'' AS has_city,
             (btrim(COALESCE(b.street_address,'')) ~* '^\\d+[a-z]?(-\\d+)?\\s+\\S*[a-z0-9]'
               AND b.street_address !~* '\\mp\\.?\\s*o\\.?\\s*box\\M') AS has_street,
             regexp_replace(regexp_replace(COALESCE(b.main_phone,''),'\\D','','g'),'^1(\\d{10})$','\\1') AS phone_digits
        FROM businesses b WHERE b.record_class='canonical' AND ${only("b.id")}
    ), facts AS (
      SELECT b.*, ${STATE_LOOKUP_JSON}::jsonb->>b.state_text AS state_code,
             (b.phone_digits ~ '^[2-9]\\d{2}[2-9]\\d{6}$' AND b.phone_digits !~ '^(\\d)\\1{9}$') AS has_phone
        FROM inputs b
    ), judged AS (
      SELECT b.*, (b.has_zip OR (b.has_city AND b.state_code IS NOT NULL)) AS has_location, l.customer, l.do_not_contact AS dnc,
             l.test_record, l.person_names
        FROM facts b LEFT JOIN linked l ON l.business_id=b.id
    )
    SELECT b.id, b.canonical_name, b.street_address, b.city, b.state, b.postal_code, b.main_phone, b.state_code,
           (b.google_place_id IS NOT NULL) AS from_google,
           (b.has_phone OR (b.has_street AND b.has_location)) AS address_or_phone,
           (b.has_phone AND b.has_location) AS two_requests_possible,
           CASE
             WHEN btrim(COALESCE(b.website_domain,''))<>'' THEN 'has_website'
             WHEN lower(COALESCE(b.status,'')) IN ('suppressed','inactive','closed','dissolved','revoked','expired','archived') THEN 'closed_or_suppressed'
             WHEN b.canonical_name ~* '\\m(test|demo)\\M|\\minternal\\M(?!\\s+med)' OR b.test_record THEN 'test_or_demo'
             WHEN b.customer OR EXISTS(SELECT 1 FROM sdr_merchants sm WHERE sm.business_id=b.id AND sm.existing_customer_flag) THEN 'existing_customer'
             WHEN b.dnc THEN 'do_not_contact'
             WHEN EXISTS(SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=b.id AND q.cleared_at IS NULL) THEN 'quarantined'
             WHEN ${businessHasDbprLineageSql(sql`b.id`)} THEN 'state_license_import'
             WHEN (b.state_text<>'' AND b.state_code IS NULL)
               OR upper(btrim(COALESCE(b.country,''))) NOT IN ('','US','USA','U.S.','UNITED STATES') THEN 'outside_us_states'
             WHEN lower(btrim(b.canonical_name))=ANY(b.person_names) THEN 'person_name'
             WHEN NOT (b.has_phone OR b.has_location) THEN 'name_only'
             WHEN ${serperLookupExclusionSql("b")} THEN 'recently_looked_up'
           END AS exclusion
      FROM judged b`;
}

export interface NationwideTarget extends NationwideLookupInput { businessId: number }

/**
 * Street address or phone first, then ZIP or city and state; within each, businesses never tried before go first.
 * Businesses that came from Google go last of all: their Google listing is where the missing website was missing.
 */
export async function selectNationwideLookupTargets(limit: number): Promise<NationwideTarget[]> {
  return rows(await db.execute(sql`
    SELECT e.* FROM (${eligibilitySql()}) e
     WHERE e.exclusion IS NULL
     ORDER BY e.from_google, e.address_or_phone DESC,
              EXISTS(SELECT 1 FROM sfp_serper_lookup_memory m WHERE m.business_id=e.id AND m.outcome_class IS NOT NULL),
              e.id
     LIMIT ${Math.max(1, Math.floor(limit))}
  `)).map(r => ({
    businessId: Number(r.id), businessName: String(r.canonical_name), streetAddress: r.street_address ?? null, city: r.city ?? null,
    state: r.state ?? null, postalCode: r.postal_code ?? null, phone: r.main_phone ?? null,
  }));
}

/** True when the last attempt was also bought and then could not be processed. */
async function failedProcessingBefore(businessId: number): Promise<boolean> {
  return rows(await db.execute(sql`SELECT 1 FROM sfp_serper_lookup_memory WHERE business_id=${businessId}
    AND purpose=${NATIONWIDE_LOOKUP_PROFILE.purpose} AND reason_summary=${PROCESSING_ERROR}`)).length > 0;
}

/** Policy exclusions as they stand now. The lookup's own claim and memory are judged by the claim, not here. */
async function currentExclusion(businessId: number): Promise<NationwideExclusion | "missing" | null> {
  const row = rows(await db.execute(sql`SELECT e.exclusion FROM (${eligibilitySql(businessId)}) e`))[0];
  if (!row) return "missing";
  return row.exclusion === "recently_looked_up" ? null : row.exclusion;
}

// ── Per-state count ──────────────────────────────────────────────────────────

export interface NationwideCounts {
  canonicalBusinesses: number;
  eligible: number;
  addressOrPhone: number;
  cityOrZipOnly: number;
  /** One request each: the least the eligible businesses can cost. */
  minSearches: number;
  /** Two requests for every business with both a phone and a location: the most they can cost. */
  maxSearches: number;
  /** Planning figure. Equal to maxSearches: no measured hit rate exists yet, so none is assumed. */
  expectedSearches: number;
  excluded: Partial<Record<NationwideExclusion, number>>;
}
export interface NationwideStateCounts extends NationwideCounts {
  /** Two-letter code, or null when the business has no state. Never defaulted. */
  state: string | null;
}

/** Read-only. Counts who would be looked up and how many searches that means; never calls Serper. */
export async function countNationwideLookupByState() {
  const blank = (): NationwideCounts => ({
    canonicalBusinesses: 0, eligible: 0, addressOrPhone: 0, cityOrZipOnly: 0, minSearches: 0, maxSearches: 0, expectedSearches: 0, excluded: {},
  });
  const totals = blank();
  const byState = new Map<string | null, NationwideCounts>();
  const [groups, setting, usage] = [rows(await db.execute(sql`
    SELECT e.state_code, e.exclusion, e.address_or_phone, e.two_requests_possible, COUNT(*)::int AS n
      FROM (${eligibilitySql()}) e GROUP BY 1,2,3,4`)), await readNationwideLookupGate(), await readNationwideLookupUsage()];
  for (const g of groups) {
    const n = Number(g.n), exclusion = g.exclusion as NationwideExclusion | null;
    const state = g.state_code ? String(g.state_code).toUpperCase() : null;
    // A foreign or unreadable state is not a missing state: it appears in the totals only.
    const into = exclusion === "outside_us_states" ? [totals] : [totals, byState.get(state) ?? byState.set(state, blank()).get(state)!];
    for (const c of into) {
      c.canonicalBusinesses += n;
      if (exclusion) { c.excluded[exclusion] = (c.excluded[exclusion] ?? 0) + n; continue; }
      c.eligible += n;
      if (g.address_or_phone) c.addressOrPhone += n; else c.cityOrZipOnly += n;
      c.minSearches += n;
      c.maxSearches += g.two_requests_possible ? 2 * n : n;
      c.expectedSearches = c.maxSearches;
    }
  }
  const states: NationwideStateCounts[] = [...byState].map(([state, c]) => ({ state, ...c }))
    .sort((a, b) => b.eligible - a.eligible || String(a.state ?? "~").localeCompare(String(b.state ?? "~")));
  return {
    generatedAt: new Date().toISOString(), setting, last24Hours: usage, totals, states,
    daysAtDailyLimit: setting.enabled ? Math.ceil(totals.expectedSearches / setting.dailyRequests) : null,
  };
}

// ── Saving an accepted listing ───────────────────────────────────────────────

type Accepted = Extract<NationwideEvaluation, { kind: "accepted" }>;
interface SaveContext { target: NationwideTarget; pinnedFingerprint: string; claimToken: string; runId: string; strategy: string; requestsUsed: number; actorId: string }
type SaveResult = { saved: false } | { saved: true; websiteSaved: boolean; websiteHeldElsewhere: boolean };

const confidenceOf = (accepted: Accepted): number => {
  const has = (c: string) => accepted.corroboration.includes(c as any);
  return has("phone") && has("street") ? 95 : has("phone") ? 90 : has("street") ? 85 : has("zip") ? 75 : 70;
};
const letters = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z]/g, "");

async function saveAccepted(accepted: Accepted, ctx: SaveContext): Promise<SaveResult> {
  const { listing } = accepted, businessId = ctx.target.businessId, confidence = confidenceOf(accepted);
  return db.transaction(async (tx): Promise<SaveResult> => {
    const current = rows(await tx.execute(sql`
      SELECT b.website_domain, b.main_phone, b.street_address, b.city, b.state, b.postal_code,
             ${sql.raw(NATIONWIDE_LOOKUP_PROFILE.fingerprintSql("b"))} AS fingerprint
        FROM businesses b WHERE b.id=${businessId} FOR UPDATE`))[0];
    // The answer belongs to the inputs it was asked with. If those changed meanwhile, it proves nothing about this row.
    if (!current || current.fingerprint !== ctx.pinnedFingerprint) return { saved: false };

    const metadata = {
      acceptedIdentityMatch: true, source: STAGE_KEY, endpoint: "/places", strategy: ctx.strategy, ruleVersion: NATIONWIDE_MATCHER_RULE_VERSION,
      corroboration: accepted.corroboration, nameScore: Number(accepted.nameScore.toFixed(3)), severalBranches: accepted.branchesMerged,
      listingId: listing.cid, rating: listing.rating, reviewCount: listing.reviewCount, websiteNotUsed: listing.websiteRejected,
      runId: ctx.runId, retrievedAt: new Date().toISOString(),
    };
    const evidence: Record<string, string> = {};
    for (const [field, value] of [["website_domain", listing.websiteDomain], ["phone", listing.phone], ["address", listing.address?.full ?? null], ["listing_category", listing.category]] as const) {
      if (!value) continue;
      evidence[field] = (await writeSfpPaidCandidateEvidence({
        businessId, provider: "serper", field, value, subjectType: "business", confidence, candidateMetadata: metadata,
      }, tx)).id;
    }

    const empty = (v: unknown) => String(v ?? "").trim() === "";
    const fill: Record<string, string> = {};
    if (listing.phone && empty(current.main_phone)) fill.main_phone = listing.phone;
    const a = listing.address;
    const agrees = (mine: unknown, theirs: string | null) => empty(mine) || !theirs || letters(mine) === letters(theirs);
    const zipAgrees = empty(current.postal_code) || !a?.zip || String(current.postal_code).trim().slice(0, 5) === a.zip;
    // Address parts are filled together or not at all: half of one address and half of another is worse than a gap.
    // The state needs no check here; a listing in another state is never accepted.
    if (a?.state && agrees(current.city, a.city) && zipAgrees) {
      if (a.street && empty(current.street_address)) fill.street_address = a.street;
      if (a.city && empty(current.city)) fill.city = a.city;
      if (empty(current.state)) fill.state = a.state.toUpperCase();
      if (a.zip && empty(current.postal_code)) fill.postal_code = a.zip;
    }
    for (const [column, value] of Object.entries(fill)) {
      await tx.execute(sql`UPDATE businesses SET ${sql.identifier(column)}=${value}, updated_at=NOW() WHERE id=${businessId}`);
    }

    let websiteSaved = false, heldBy: number | null = null;
    if (listing.websiteDomain && empty(current.website_domain)) {
      const domain = listing.websiteDomain;
      const holder = async (executor: Executor) => rows(await executor.execute(sql`
        SELECT o.id FROM businesses o WHERE o.id<>${businessId} AND (lower(o.website_domain)=${domain}
          OR (o.record_class='canonical' AND crm_identity_domain(o.website_domain)=${domain})) ORDER BY o.id LIMIT 1`))[0];
      const existing = await holder(tx);
      if (existing) heldBy = Number(existing.id);
      else {
        try {
          // A savepoint, so losing a race for the unique website keeps everything else that was paid for.
          await tx.transaction(async sp => {
            await sp.execute(sql`UPDATE businesses SET website_domain=${domain}, updated_at=NOW() WHERE id=${businessId}`);
          });
          fill.website_domain = domain; websiteSaved = true;
        } catch (error: any) {
          if ((error?.cause?.code ?? error?.code) !== "23505") throw error;
          heldBy = Number((await holder(tx))?.id ?? 0);
        }
      }
    }
    for (const column of Object.keys(fill)) {
      await tx.execute(sql`
        INSERT INTO businesses_enrichment_provenance(business_id,field,generation_id,stage_key,confidence)
        VALUES(${businessId},${column},${ctx.runId}::uuid,${STAGE_KEY},${confidence})
        ON CONFLICT (business_id,field) DO UPDATE SET generation_id=EXCLUDED.generation_id,stage_key=EXCLUDED.stage_key,
          confidence=EXCLUDED.confidence,written_at=NOW()`);
    }
    await tx.execute(sql`
      INSERT INTO audit_logs(action,entity_type,entity_id,entity_key,actor_type,actor_id,details)
      VALUES('serper_nationwide_listing_accepted','business',${businessId},${String(businessId)},'system',${ctx.actorId},
        ${JSON.stringify(sanitizeAuditPayload({
          runId: ctx.runId, strategy: ctx.strategy, ruleVersion: NATIONWIDE_MATCHER_RULE_VERSION, corroboration: accepted.corroboration, confidence,
          evidenceIds: evidence, filledFields: Object.keys(fill), websiteHeldByBusinessId: heldBy, websiteNotUsed: listing.websiteRejected,
        }))}::jsonb)`);
    // Without a stored website the business would be selected again, so remember it, under the inputs as they are now:
    // the phone or address filled a moment ago must not look like a change that deserves another purchase.
    await recordSerperLookupOutcome({
      businessId, claimToken: ctx.claimToken, discoveredDomain: websiteSaved, underCurrentInputs: true,
      outcome: { kind: "accepted_match", requestsUsed: ctx.requestsUsed, reason: heldBy !== null ? "website_held_by_other_business" : listing.websiteRejected ?? "listing_without_website" },
    }, NATIONWIDE_LOOKUP_PROFILE, tx);
    return { saved: true, websiteSaved, websiteHeldElsewhere: heldBy !== null };
  });
}

// ── Reading what was found ───────────────────────────────────────────────────

export interface NationwideListingEvidence {
  websiteDomain: string | null;
  phone: string | null;
  address: (ParsedUsAddress & { full: string }) | null;
  category: string | null;
  evidenceIds: Record<string, string>;
}

/** Newest accepted Serper value per field, decrypted. Quarantined businesses and discredited evidence are left out. */
export async function loadNationwideListingEvidence(businessIds: number[]): Promise<Map<number, NationwideListingEvidence>> {
  const out = new Map<number, NationwideListingEvidence>();
  if (!businessIds.length) return out;
  const found = rows(await db.execute(sql`
    SELECT DISTINCT ON (e.business_id,e.field) e.id,e.business_id,e.field,e.envelope_ciphertext,e.envelope_nonce,e.envelope_tag,e.envelope_key_version
      FROM sfp_paid_candidate_evidence e
     WHERE e.business_id=ANY(ARRAY[${sql.join(businessIds.map(id => sql`${id}`), sql`, `)}]::integer[])
       AND e.provider='serper' AND e.field IN ('website_domain','phone','address','listing_category')
       AND e.candidate_metadata->>'acceptedIdentityMatch'='true'
       AND NOT EXISTS (SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=e.business_id AND q.cleared_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM sfp_discredited_paid_evidence d WHERE d.evidence_id=e.id)
     ORDER BY e.business_id,e.field,e.created_at DESC,e.id`));
  for (const r of found) {
    const id = Number(r.business_id), field = String(r.field);
    const value = unseal(field, { ciphertext: r.envelope_ciphertext, nonce: r.envelope_nonce, tag: r.envelope_tag, keyVersion: Number(r.envelope_key_version) });
    const entry = out.get(id) ?? out.set(id, { websiteDomain: null, phone: null, address: null, category: null, evidenceIds: {} }).get(id)!;
    entry.evidenceIds[field] = String(r.id);
    if (field === "website_domain") entry.websiteDomain = value;
    else if (field === "phone") entry.phone = value;
    else if (field === "address") entry.address = { full: value, ...parseUsAddress(value) };
    else entry.category = value;
  }
  return out;
}

// ── Running ──────────────────────────────────────────────────────────────────

export interface NationwideLookupRun {
  ran: boolean;
  reason?: "setting_closed";
  runId: string;
  /** Businesses for which at least one request was sent. */
  lookups: number;
  requests: number;
  reportedCredits: number;
  requestsWithUnknownCharge: number;
  accepted: number;
  websitesSaved: number;
  websitesHeldElsewhere: number;
  noMatch: number;
  rejected: number;
  ambiguous: number;
  providerFailures: number;
  /** The business changed while it was being looked up; the answer was not applied. */
  inputsChanged: number;
  /** Became ineligible, or was taken by another worker, between selection and request. */
  skipped: number;
  errors: number;
  stoppedBy: string | null;
}
export interface NationwideLookupDeps { gateway: Pick<SerperGateway, "executeSearch"> }

type LookupResult =
  | { kind: "settled"; evaluation: NationwideEvaluation; strategy: string; requests: number }
  | { kind: "provider_failure"; reason: string; requests: number }
  | { kind: "stopped"; reason: string; requests: number };

async function lookUp(target: NationwideTarget, fingerprint: string, gateway: NationwideLookupDeps["gateway"], allowance: RequestAllowance): Promise<LookupResult> {
  let requests = 0;
  let last: { evaluation: NationwideEvaluation; strategy: string } | null = null;
  const weight = { accepted: 3, ambiguous: 2, rejected: 1, no_match: 0 };
  for (const request of planNationwideRequests(target)) {
    const { endpoint, strategy } = request;
    if (!(await allowance.authorizeRequest({ endpoint }))) return { kind: "stopped", reason: allowance.snapshot().denial ?? "allowance_unavailable", requests };
    const startedAt = Date.now();
    let response: Awaited<ReturnType<typeof gateway.executeSearch>>;
    try {
      response = await gateway.executeSearch(endpoint, request.payload, `serper_nationwide_lookup:${strategy}`);
    } catch (error) {
      // Unknown whether it reached the provider, so it keeps its worst-case charge.
      await allowance.onRequestSettled({ endpoint, reportedCredits: null });
      throw error;
    }
    const credits = reportedCreditsOf(response.data);
    const record = (outcomeKind: LookupOutcomeKind, outcomeReason: string | null, evaluation?: NationwideEvaluation) => {
      const listing = evaluation?.kind === "accepted" ? evaluation.listing : null;
      return recordAttemptTelemetry({
        correlationHash: fingerprint, caller: NATIONWIDE_LOOKUP_CALLER, strategyVersion: 1, strategyName: strategy, endpoint, outcomeKind, outcomeReason,
        resultCount: Array.isArray(response.data?.places) ? response.data.places.length : 0, acceptedCount: listing ? 1 : 0, rejectedCount: evaluation?.kind === "rejected" ? 1 : 0,
        yieldWebsite: !!listing?.websiteDomain, yieldPhone: !!listing?.phone, yieldAddress: !!listing?.address, yieldCategory: !!listing?.category,
        elapsedMs: Date.now() - startedAt, billedUnits: response.blocked ? 0 : 1, reportedCredits: credits, ruleVersion: NATIONWIDE_MATCHER_RULE_VERSION,
      });
    };
    if (response.blocked) {
      await allowance.onRequestNotSent({ endpoint });
      await record("blocked", response.blockReason ?? "blocked");
      return { kind: "stopped", reason: `gateway_blocked:${response.blockReason ?? "unknown"}`, requests };
    }
    requests++;
    await allowance.onRequestSettled({ endpoint, reportedCredits: credits });
    let evaluation: NationwideEvaluation;
    if (!response.ok) {
      const refusedAsInvalid = !!response.status && response.status >= 400 && response.status < 500 && ![401, 403, 408, 429].includes(response.status);
      await record("provider_failure", refusedAsInvalid ? "request_refused_as_invalid" : `provider_error:${response.status ?? "network"}`);
      if (!refusedAsInvalid) return { kind: "provider_failure", reason: `provider_error:${response.status ?? "network"}`, requests };
      // The same request would be refused again, so it is an answer, not an outage.
      evaluation = { kind: "rejected", listing: null, corroboration: null, nameScore: null, reasons: "request_refused_as_invalid", branchesMerged: false };
    } else {
      evaluation = evaluateNationwidePlaces(target, response.data?.places);
      const kinds = { accepted: "accepted_match", ambiguous: "ambiguous", rejected: "identity_rejected", no_match: "no_result" } as const;
      await record(kinds[evaluation.kind], evaluation.kind === "accepted" ? null : evaluation.reasons, evaluation);
    }
    if (!last || weight[evaluation.kind] > weight[last.evaluation.kind]) last = { evaluation, strategy };
    if (evaluation.kind === "accepted") break;
  }
  return last
    ? { kind: "settled", ...last, requests }
    : { kind: "settled", strategy: "none", requests, evaluation: { kind: "rejected", listing: null, corroboration: null, nameScore: null, reasons: "not_searchable", branchesMerged: false } };
}

/**
 * One bounded run. Safe to call from several workers: a business is claimed before it is searched, and the ledger allows
 * one request in flight at a time. Returns without searching unless the setting is valid and open.
 */
export async function runNationwideSerperLookup(
  options: { maxRequests?: number; actorId?: string } = {}, injected: Partial<NationwideLookupDeps> = {},
): Promise<NationwideLookupRun> {
  const run: NationwideLookupRun = {
    ran: false, runId: randomUUID(), lookups: 0, requests: 0, reportedCredits: 0, requestsWithUnknownCharge: 0, accepted: 0, websitesSaved: 0,
    websitesHeldElsewhere: 0, noMatch: 0, rejected: 0, ambiguous: 0, providerFailures: 0, inputsChanged: 0, skipped: 0, errors: 0, stoppedBy: null,
  };
  const stored = await readNationwideLookupGate();
  if (!stored.enabled) return { ...run, reason: "setting_closed" };
  run.ran = true;
  // A caller may ask for less than the setting allows, never more.
  const gate = { ...stored, perRunRequests: Math.min(stored.perRunRequests, Math.max(2, Math.floor(options.maxRequests ?? stored.perRunRequests))) };
  const gateway = injected.gateway ?? (await import("./serper-gateway")).serperGateway;
  const allowance = createDurableRequestAllowance(gate, run.runId, db as any, { scope: ALLOWANCE_SCOPE });
  const actorId = options.actorId ?? "serper-nationwide-lookup";

  /** Start a business only if everything it might need still fits; a half-finished lookup would be paid for twice. */
  const cannotStart = async (needed: number): Promise<string | null> => {
    if (!(await allowance.canStart())) return allowance.snapshot().denial ?? "allowance_unavailable";
    if (allowance.snapshot().runRequests + needed > gate.perRunRequests) return "per_run_requests";
    const usage = await readNationwideLookupUsage();
    if (usage.requests + needed > gate.dailyRequests) return "daily_requests";
    if (gate.dailyCredits !== null && usage.credits + needed * gate.maxCreditsPerRequest > gate.dailyCredits) return "daily_credits";
    return null;
  };

  let failuresInARow = 0;
  for (const target of await selectNationwideLookupTargets(gate.perRunRequests + 1)) {
    run.stoppedBy = await cannotStart(Math.max(1, planNationwideRequests(target).length));
    if (run.stoppedBy) break;
    const claimToken = randomUUID();
    let claimed = false, spentHere = 0;
    try {
      const inputs = { canonicalName: target.businessName, streetAddress: target.streetAddress, city: target.city, state: target.state, postalCode: target.postalCode, phone: target.phone };
      claimed = await claimSerperLookup(target.businessId, claimToken, inputs, NATIONWIDE_LOOKUP_PROFILE);
      if (!claimed || (await currentExclusion(target.businessId)) !== null) { run.skipped++; continue; }
      const pinnedFingerprint = await serperLookupInputsFingerprint(inputs, NATIONWIDE_LOOKUP_PROFILE);
      const result = await lookUp(target, pinnedFingerprint, gateway, allowance);
      spentHere = result.requests;
      if (result.kind === "stopped") { run.stoppedBy = result.reason; break; }
      const remember = (kind: LookupOutcomeKind, reason: string | null) => recordSerperLookupOutcome({
        businessId: target.businessId, claimToken, outcome: { kind, reason: reason ?? undefined, requestsUsed: result.requests }, discoveredDomain: false,
      }, NATIONWIDE_LOOKUP_PROFILE);
      if (result.kind === "provider_failure") {
        run.providerFailures++;
        await remember("provider_failure", result.reason); claimed = false;
        if (++failuresInARow >= MAX_CONSECUTIVE_FAILURES) { run.stoppedBy = "consecutive_provider_failures"; break; }
        continue;
      }
      failuresInARow = 0;
      const { evaluation } = result;
      if (evaluation.kind === "accepted") {
        const saved = await saveAccepted(evaluation, { target, pinnedFingerprint, claimToken, runId: run.runId, strategy: result.strategy, requestsUsed: result.requests, actorId });
        if (!saved.saved) { run.inputsChanged++; continue; }
        claimed = false;
        run.accepted++;
        if (saved.websiteSaved) run.websitesSaved++;
        if (saved.websiteHeldElsewhere) run.websitesHeldElsewhere++;
      } else {
        if (evaluation.kind === "no_match") run.noMatch++; else run[evaluation.kind]++;
        await remember(evaluation.kind === "no_match" ? "no_result" : evaluation.kind === "rejected" ? "identity_rejected" : "ambiguous", evaluation.reasons);
        claimed = false;
      }
    } catch (error: any) {
      run.errors++;
      console.error(`[serper-nationwide-lookup] business ${target.businessId} failed: ${String(error?.cause?.code ?? error?.code ?? error?.name ?? "error")}`);
      // The money is spent either way. Once may be a passing fault, so it is retried soon; twice in a row is this
      // business, which then waits as long as an undecided one instead of being bought every hour.
      if (claimed) {
        claimed = (await (async () => recordSerperLookupOutcome({
          businessId: target.businessId, claimToken, discoveredDomain: false,
          outcome: { kind: (await failedProcessingBefore(target.businessId)) ? "ambiguous" : "provider_failure", reason: PROCESSING_ERROR, requestsUsed: spentHere },
        }, NATIONWIDE_LOOKUP_PROFILE))().catch(() => null)) === null;
      }
      if (++failuresInARow >= MAX_CONSECUTIVE_FAILURES) { run.stoppedBy = "consecutive_errors"; break; }
    } finally {
      if (spentHere > 0) run.lookups++;
      if (claimed) await releaseSerperLookupClaim(target.businessId, claimToken, NATIONWIDE_LOOKUP_PROFILE).catch(() => {});
    }
  }
  const spent = allowance.snapshot();
  run.requests = spent.runRequests; run.reportedCredits = spent.settledKnownCredits; run.requestsWithUnknownCharge = spent.unknownChargeRequests;
  return run;
}
