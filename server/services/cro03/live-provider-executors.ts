import OpenAI from "openai";
import { FAST_CHAT } from "../../config/ai-models";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { assertProviderActivation } from "../provider-manifest";
import { serperGateway, type SerperEndpoint } from "../serper-gateway";
import { executeApolloForCro03c, revealApolloPerson, type ApolloFrozenOrganizationIdentity } from "../sdr/apollo";
import {
  executeCro03cOutscraper, type Cro03cFrozenOutscraperQuery,
} from "../sdr/outscraper";
import { writeCandidateEvidence, readCandidateEvidence } from "./candidate-evidence-service";
import { isEmailCandidateAccepted } from "./candidate-selector";
import { projectBusinessEnrichmentFields } from "./projection-service";
import { processValidationIntent } from "../provider-readiness-control";
import { processBusinessValidationIntent } from "./business-validation-service";
import { hashCro03Evidence } from "./source-staging";
import {
  assertCro03cAuthorityBeforeIo,
  assertCro03cLiveContext,
  type Cro03cLiveProviderContext,
} from "./live-execution";
import {
  CRO03C_OPENAI_MODEL, CRO03C_OPENAI_PROMPT_TEMPLATE, CRO03C_OPENAI_RESPONSE_SCHEMA,
  CRO03C_OPENAI_SYSTEM_PROMPT, validateCro03cOpenAiClassification, verifyCro03cOpenAiPromptRendering,
  type Cro03cOpenAiEvidence,
} from "./cro03c-openai-prompt";
import {
  createCro03cDomainRequestLimiter,
  createCro03cLiveSafeEgress,
  type Cro03cLiveCrawlRequest,
} from "./live-safe-egress";
import type { DurableEgressLimiter, EgressTransport } from "./safe-egress";

/**
 * This module is intentionally a small capability boundary.  In particular it
 * does not accept Cro03WorkerProviderContext (or any of the old batch input
 * shapes).  Callers must construct and freeze the input from their durable
 * stage plan before crossing this boundary.
 */
const CALLER = "server/services/cro03/live-provider-executors.ts";

export interface OpenAiClassificationInput {
  model: string;
  system: string;
  prompt: string;
  maxCompletionTokens: number;
  /** Sent only when set. */
  reasoningEffort?: "none" | "low" | "medium" | "high";
  schema?: typeof CRO03C_OPENAI_RESPONSE_SCHEMA | Record<string, unknown>;
  // Callers that pass a non-CRO03C `schema` MUST also pass a matching
  // `validate` for that schema's shape. Without this, the server-side
  // re-validation gate below silently fell back to the CRO03C
  // {category,confidence,summary} validator regardless of which schema was
  // actually requested from the model -- a real completion matching the
  // caller's own schema (e.g. SFP's {outcome,confidence,reasonCodes}) was
  // always rejected as invalid_output, permanently masquerading as "the
  // model produced bad output" when the model was never wrong at all.
  validate?: (value: unknown) => unknown | null;
}

export type OpenAiClassificationResult =
  | {
    outcome: "success";
    model: string;
    providerReference: string | null;
    usage: { promptTokens: number | null; completionTokens: number | null; totalTokens: number };
    classification: NonNullable<ReturnType<typeof validateCro03cOpenAiClassification>> | unknown;
  }
  | {
    outcome: "invalid_output";
    model: string;
    providerReference: string | null;
    usage: { promptTokens: number | null; completionTokens: number | null; totalTokens: number };
  };

export interface OpenAiClassificationDependencies {
  fetchImpl?: typeof fetch;
}

/** Reusable OpenAI transport/parser. It has no DB or authority dependency. */
export async function performOpenAiClassification(
  input: OpenAiClassificationInput,
  deps: OpenAiClassificationDependencies = {},
): Promise<OpenAiClassificationResult> {
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  if (!apiKey || !baseURL) throw new Error("CRO03C_PROVIDER_NOT_CONFIGURED");
  const client = new OpenAI({ apiKey, baseURL, ...(deps.fetchImpl ? { fetch: deps.fetchImpl } : {}) });
  const completion = await client.chat.completions.create({
    model: input.model,
    messages: [{ role: "system", content: input.system }, { role: "user", content: input.prompt }],
    max_completion_tokens: input.maxCompletionTokens,
    ...(input.reasoningEffort ? { reasoning_effort: input.reasoningEffort } : {}),
    response_format: {
      type: "json_schema",
      json_schema: (input.schema ?? CRO03C_OPENAI_RESPONSE_SCHEMA) as typeof CRO03C_OPENAI_RESPONSE_SCHEMA,
    },
  });
  const tokens = completion.usage?.total_tokens;
  if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 0) {
    throw new Error("CRO03C_PROVIDER_PRICING_UNVERIFIABLE");
  }
  const usage = {
    promptTokens: completion.usage?.prompt_tokens ?? null,
    completionTokens: completion.usage?.completion_tokens ?? null,
    totalTokens: tokens,
  };
  const rawContent = completion.choices?.[0]?.message?.content;
  let parsedContent: unknown = null;
  if (typeof rawContent === "string") {
    try { parsedContent = JSON.parse(rawContent); } catch { parsedContent = null; }
  }
  const classification = input.validate
    ? input.validate(parsedContent)
    : validateCro03cOpenAiClassification(parsedContent);
   const providerReference = typeof completion.id === "string" && completion.id.trim()
     ? completion.id.trim()
     : null;
   if (!classification) return { outcome: "invalid_output", model: completion.model, providerReference, usage };
   return { outcome: "success", model: completion.model, providerReference, usage, classification };
}

/** Title rank for Apollo reveal priority (lower = higher priority). */
const APOLLO_REVEAL_TITLE_RANK: Record<string, number> = {
  owner: 0, president: 1, ceo: 2, founder: 3,
  "co-founder": 3, gm: 4, "general manager": 4, director: 5,
};

const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const rows = (result: any): any[] => result?.rows ?? result ?? [];

/**
 * Look up the canonical businessId for a CRO-03C generation.
 * Traces: cro03c_generations → cro03a_handoffs → canonical_source_links.
 * Returns null if no confirmed business link exists yet.
 */
async function resolveBusinessIdForGeneration(generationId: string): Promise<number | null> {
  const result = rows(await db.execute(sql`
    SELECT csl.business_id
      FROM cro03c_generations g
      JOIN cro03a_handoffs h ON h.id = g.handoff_id
      JOIN canonical_source_links csl
        ON csl.source_system = h.source_system
       AND csl.source_type   = h.source_type
       AND csl.stable_key    = h.source_key
     WHERE g.id = ${generationId}::uuid
     LIMIT 1
  `));
  const id = result[0]?.business_id;
  return id != null ? Number(id) : null;
}

/**
 * Extract email addresses from a Serper response body.
 * Returns only addresses that pass the business-level candidate selector.
 * Order: knowledge-graph attributes first, then organic snippets.
 */
function extractSerperBusinessEmails(data: any): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];

  function scan(text: string | null | undefined) {
    if (!text) return;
    const matches = text.match(EMAIL_RE) ?? [];
    for (const m of matches) {
      const lower = m.toLowerCase();
      if (!seen.has(lower) && isEmailCandidateAccepted(lower, "business")) {
        seen.add(lower);
        candidates.push(lower);
      }
    }
  }

  // Knowledge graph — highest authority.
  const kg = data?.knowledgeGraph;
  if (kg) {
    scan(kg.email);
    const attrs = kg.attributes ?? {};
    for (const v of Object.values(attrs)) scan(String(v));
  }

  // Organic results.
  for (const organic of (data?.organic ?? [])) {
    scan(organic.snippet);
    scan(organic.title);
  }

  return candidates;
}
const SHA256 = /^[0-9a-f]{64}$/i;
/**
 * These registries allowlist the sha256 of the reviewed model name, the
 * reviewed system prompt, and the reviewed prompt TEMPLATE — never a
 * rendered, per-business prompt (which is unique per request and can never
 * be pre-approved). All three are sourced from the single canonical bundle
 * in `cro03c-openai-prompt.ts` so there is exactly one place a reviewed
 * change can happen.
 */
const APPROVED_CRO03C_OPENAI_MODEL_HASHES = new Set<string>([sha256(CRO03C_OPENAI_MODEL)]);
const APPROVED_CRO03C_OPENAI_SYSTEM_PROMPT_HASHES = new Set<string>([sha256(CRO03C_OPENAI_SYSTEM_PROMPT)]);
const APPROVED_CRO03C_OPENAI_PROMPT_TEMPLATE_HASHES = new Set<string>([sha256(CRO03C_OPENAI_PROMPT_TEMPLATE)]);

export type Cro03cLiveProviderOutcome =
  | "success"
  | "no_result"
  | "blocked"
  | "failed"
  | "ambiguous";

export interface Cro03cLiveProviderResult {
  provider: Cro03cLiveProviderContext["provider"];
  outcome: Cro03cLiveProviderOutcome;
  settledUnits: number;
  settledAmountMicros: number;
  providerReference?: string;
  evidenceHash: string;
  /** Safe to store in cro03c_receipts.redacted_metadata; never response text. */
  redactedMetadata: Record<string, unknown>;
}

interface PricedInput {
  /** Amount in micros for one contract unit, from the approved activation schedule. */
  readonly amountMicros: number;
  /** The reservation made by the stage planner; executors never reserve. */
  readonly reservedUnits: number;
}

export interface Cro03cInternalSourceInput extends PricedInput {
  readonly provider: "internal_source";
  readonly evidence: Readonly<Record<string, unknown>>;
}
/** RDAP and JSON-LD are evidence parsers in the initial zero-cost path. */
export interface Cro03cZeroCostEvidenceInput extends PricedInput {
  readonly provider: "rdap" | "jsonld";
  readonly evidence: Readonly<Record<string, unknown>>;
}

export interface Cro03cSerperInput extends PricedInput {
  readonly provider: "serper";
  readonly endpoint: SerperEndpoint;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface Cro03cApolloInput extends PricedInput {
  readonly provider: "apollo";
  readonly identity: Readonly<ApolloFrozenOrganizationIdentity>;
}

export interface Cro03cOpenAiInput extends PricedInput {
  readonly provider: "openai";
  readonly model: string;
  readonly modelHash: string;
  readonly system: string;
  readonly systemPromptHash: string;
  /** sha256 of the immutable prompt TEMPLATE (not the rendered, per-business
   * prompt) — this is what gets allowlisted, since the rendered prompt is
   * different for every business and can never itself be pre-approved. */
  readonly promptTemplateHash: string;
  readonly prompt: string;
  readonly promptHash: string;
  readonly maxCompletionTokens: number;
  /** The raw (pre-truncation) evidence `prompt` claims to have been rendered
   * from. `assertCro03cOpenAiInputApproved` re-renders from this via the
   * canonical template and requires an exact match against `prompt` — this
   * is what actually binds the rendered prompt to the approved template,
   * rather than trusting `promptHash`/`promptTemplateHash` as independent,
   * unrelated facts. */
  readonly evidence: Cro03cOpenAiEvidence;
}

export interface Cro03cZeroBounceInput extends PricedInput {
  readonly provider: "zerobounce";
  /** A previously authorized cro03_winning_email validation intent (contact path). Mutually exclusive with businessIntentId. */
  readonly intentId?: string;
  /** MI-06: A previously authorized business_validation_intents record (business path). Mutually exclusive with intentId. */
  readonly businessIntentId?: string;
}

export interface Cro03cOutscraperInput extends Cro03cFrozenOutscraperQuery {}

/**
 * The existing Outscraper client only accepts the deprecated batch worker
 * authority, and first-party crawling requires a non-serializable durable
 * egress limiter capability.  Neither is safe to reconstruct from an input
 * document.  Keeping these variants explicit prevents an accidental fallback
 * to raw fetch or a legacy batch context.
 */
export interface Cro03cFirstPartyWebInput extends PricedInput {
  readonly provider: "first_party_web";
  readonly crawl: Cro03cLiveCrawlRequest;
}

export interface Cro03cUnsupportedLiveInput extends PricedInput {
  readonly provider: never;
}

export type Cro03cFrozenLiveProviderInput =
  | Cro03cInternalSourceInput
  | Cro03cZeroCostEvidenceInput
  | Cro03cSerperInput
  | Cro03cApolloInput
  | Cro03cOpenAiInput
  | Cro03cZeroBounceInput
  | Cro03cOutscraperInput
  | Cro03cFirstPartyWebInput
  | Cro03cUnsupportedLiveInput;

/** Injection is intentionally limited to the already DNS-pinned transport
 * boundary. It makes deterministic tests possible without admitting fetch. */
export interface Cro03cLiveProviderExecutorDependencies {
  readonly pinnedTransportFactory?: () => EgressTransport;
  readonly egressLimiter?: DurableEgressLimiter;
  readonly lookup?: (hostname: string) => Promise<readonly string[]>;
  /** Durable worker checkpoint written immediately before the first possible
   * provider transport invocation. */
  readonly beforeTransportInvocation?: () => Promise<void>;
}

function isFrozenTree(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || typeof value !== "object") return true;
  if (seen.has(value)) return true;
  if (!Object.isFrozen(value)) return false;
  seen.add(value);
  return Object.values(value as Record<string, unknown>).every((child) => isFrozenTree(child, seen));
}

function assertPricedInput(input: PricedInput): void {
  if (!Number.isInteger(input.amountMicros) || input.amountMicros < 0 ||
      !Number.isInteger(input.reservedUnits) || input.reservedUnits < 0) {
    throw new Error("CRO03C_PRICE_SCHEDULE_UNKNOWN");
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Verifies both content-addressing and the release-reviewed allowlists before
 * an LLM request can be constructed. This prevents a stage input from using a
 * raw system instruction as its own authority.
 */
export function assertCro03cOpenAiInputApproved(input: Cro03cOpenAiInput): void {
  if (!input.model || !input.system || !input.prompt || !input.evidence ||
      !Number.isInteger(input.maxCompletionTokens) || input.maxCompletionTokens < 1 ||
      !SHA256.test(input.modelHash) || !SHA256.test(input.systemPromptHash) ||
      !SHA256.test(input.promptHash) || !SHA256.test(input.promptTemplateHash)) {
    throw new Error("CRO03C_PROVIDER_INPUT_UNSUPPORTED");
  }
  // Tamper/integrity check: the hashes must actually match the strings they
  // claim to describe. This still runs even though promptHash is no longer
  // checked against an allowlist Set (a rendered, per-business prompt can
  // never be pre-approved) — mismatches here mean the input was constructed
  // inconsistently, not just unapproved.
  if (sha256(input.model) !== input.modelHash.toLowerCase() ||
      sha256(input.system) !== input.systemPromptHash.toLowerCase() ||
      sha256(input.prompt) !== input.promptHash.toLowerCase()) {
    throw new Error("CRO03C_OPENAI_HASH_MISMATCH");
  }
  if (!APPROVED_CRO03C_OPENAI_MODEL_HASHES.has(input.modelHash.toLowerCase()) ||
      !APPROVED_CRO03C_OPENAI_SYSTEM_PROMPT_HASHES.has(input.systemPromptHash.toLowerCase()) ||
      !APPROVED_CRO03C_OPENAI_PROMPT_TEMPLATE_HASHES.has(input.promptTemplateHash.toLowerCase())) {
    throw new Error("CRO03C_OPENAI_PROMPT_NOT_APPROVED");
  }
  // Structural binding: prove `prompt` actually came from rendering the
  // canonical template against `evidence` — an approved template hash and a
  // self-consistent promptHash alone do not establish this (see
  // verifyCro03cOpenAiPromptRendering doc comment).
  if (!verifyCro03cOpenAiPromptRendering(input.evidence, input.prompt)) {
    throw new Error("CRO03C_OPENAI_PROMPT_NOT_RENDERED_FROM_TEMPLATE");
  }
}

function redactedSerperMetadata(status: number | undefined): Record<string, unknown> {
  // Provider payloads can include contact and query data. Evidence is a
  // receipt only; no response body, error text, or request values cross it.
  return { responseReceived: true, status: status ?? null };
}

function result(
  context: Cro03cLiveProviderContext,
  input: PricedInput,
  outcome: Cro03cLiveProviderOutcome,
  settledUnits: number,
  evidence: unknown,
  providerReference?: string,
): Cro03cLiveProviderResult {
  if (!Number.isInteger(settledUnits) || settledUnits < 0 || settledUnits > input.reservedUnits) {
    throw new Error("CRO03C_SETTLEMENT_EXCEEDS_RESERVATION");
  }
  const settledAmountMicros = settledUnits * input.amountMicros;
  if (!Number.isSafeInteger(settledAmountMicros)) throw new Error("CRO03C_PRICE_SCHEDULE_UNKNOWN");
  return {
    provider: context.provider, outcome, settledUnits, settledAmountMicros, providerReference,
    evidenceHash: hashCro03Evidence({ provider: context.provider, outcome, providerReference, evidence }),
    redactedMetadata: { provider: context.provider, outcome, evidence },
  };
}

function assertProviderMatches(
  context: Cro03cLiveProviderContext,
  input: Cro03cFrozenLiveProviderInput,
): void {
  assertCro03cLiveContext(context);
  if (context.caller !== CALLER || context.provider !== input.provider) {
    throw new Error("CRO03C_PROVIDER_CONTEXT_DENIED");
  }
  if (!isFrozenTree(input)) throw new Error("CRO03C_INPUT_NOT_FROZEN");
  assertPricedInput(input);
}

/**
 * Dispatch one pre-reserved live stage operation.  This deliberately returns
 * a normalized, hashable result rather than settling a stage operation: the
 * durable stage worker owns settlement and can atomically record this result.
 * In particular, SerperGateway already claims its own billing-window budget;
 * this dispatcher must never make a second Serper reservation.
 */
export async function executeCro03cLiveProvider(
  context: Cro03cLiveProviderContext,
  input: Cro03cFrozenLiveProviderInput,
  dependencies: Cro03cLiveProviderExecutorDependencies = {},
): Promise<Cro03cLiveProviderResult> {
  assertProviderMatches(context, input);

  switch (input.provider) {
    case "internal_source":
      // No transport occurs, but use the same normalized receipt shape.
      return result(context, input, "success", 0, input.evidence);

    case "rdap":
    case "jsonld":
      // These internal paths consume only a previously frozen evidence
      // artifact. They deliberately do not turn an RDAP/JSON-LD stage into
      // arbitrary network fetch authority.
      return result(context, input, "no_result", 0, input.evidence);

    case "serper": {
      // SerperGateway is the sole approved transport and budget claimant.
      assertProviderActivation({
        sourceId: "serper", caller: CALLER, explicitPaidApproval: true,
      });
      await assertCro03cAuthorityBeforeIo(context);
      await dependencies.beforeTransportInvocation?.();
      const response = await serperGateway.executeSearch(input.endpoint, input.payload, CALLER);
      if (response.blocked) return result(context, input, "blocked", 0, {
        blocked: true,
      });
      if (!response.ok) return result(context, input, "failed", 0, {
        ...redactedSerperMetadata(response.status),
      });

      // ── MI-05: extract org-level candidate evidence from Serper response ──
      // Business emails from Serper are subject_type='business' and eligible
      // for businesses.mainEmail projection. Never written to contacts.
      // MI-06: resolve businessId BEFORE writing evidence so all candidates
      //   carry business_id (required for selectEmailWinner() business binding).
      let candidatesAttempted = 0;
      if (response.data) {
        const orgEmails = extractSerperBusinessEmails(response.data);
        // Resolve businessId before writing so candidates carry business_id.
        // MI-06: fail-fast when businessId is null — do not write NULL-scoped business email candidates.
        // The generation-to-business binding is required for selectEmailWinner() to function.
        const serperBusinessId = await resolveBusinessIdForGeneration(context.generationId);
        if (!serperBusinessId) {
          console.warn(`[CRO03C Serper] Business ID not resolved for generation ${context.generationId}; skipping business email evidence writes.`);
        }
        for (const [idx, email] of (serperBusinessId ? orgEmails.slice(0, 3) : []).entries()) {
          // Evidence writes are durable; failure must propagate so the durable
          // stage worker retries rather than silently completing a paid stage
          // with no persisted evidence.
          await writeCandidateEvidence({
            generationId: context.generationId,
            stageKey: context.stageKey,
            field: "email",
            value: email,
            subjectType: "business",
            confidence: 70,
            // Unique source_rank per email so all candidates survive the uniqueness key.
            sourceRank: 20 + idx,
            businessId: serperBusinessId ?? undefined,
          });
          candidatesAttempted++;
        }
        // Retry-safe projection: read persisted business evidence from DB
        // (not the transient orgEmails list). A retry after a failed projection
        // reads the durable candidates and projects correctly.
        // Projection failure must also propagate so the worker retries.
        if (serperBusinessId != null) {
          const persistedCandidates = await readCandidateEvidence(context.generationId, {
            subjectType: "business",
            dispositions: ["staged", "accepted"],
          });
          if (persistedCandidates.length > 0) {
            await projectBusinessEnrichmentFields({ businessId: serperBusinessId, generationId: context.generationId, candidates: persistedCandidates });
          }
        }
      }

      return result(context, input, "success", 1, {
        ...redactedSerperMetadata(response.status),
        candidatesAttempted,
      });
    }

    case "apollo": {
      assertProviderActivation({
        sourceId: "apollo", caller: CALLER, explicitPaidApproval: true,
      });
      await assertCro03cAuthorityBeforeIo(context);
      await dependencies.beforeTransportInvocation?.();
      const response = await executeApolloForCro03c(
        context,
        input.identity,
        Math.min(input.reservedUnits, 100),
        (url, init) => fetch(url, init),
      );
      if (response.billing.certainty !== "exact") {
        return result(context, input, "ambiguous", 0, {
          billingCertainty: "unknown",
          providerReference: response.billing.providerReference ?? null,
        });
      }
      const creditedUnits = response.billing.creditedUnits;
      if (creditedUnits === undefined) {
        return result(context, input, "ambiguous", 0, { billingCertainty: "unknown" });
      }
      let revealCredits = 0;
      let personCandidatesWritten = 0;
      // MI-06: businessId for candidateMetadata (resolved lazily inside loop, cached here).
      let apolloBusinessId: number | null | undefined = undefined;

      if (response.outcome === "success" && response.personIds.length > 0) {
        // ── MI-05: Apollo person reveals (max 3, ranked by title) ────────────
        // Person IDs are opaque Apollo DB identifiers, not PII (MI-05 §1).
        // Person emails are subject_type='person' — NOT written to businesses.
        // Serper/Outscraper org emails are the only path to businesses.mainEmail.
        const REVEAL_CAP = 3;

        // Preserve {personId, ownerTitle} as a zipped pair BEFORE filtering so
        // a missing personId never shifts a valid ID to pair with the wrong title.
        const paired = response.people
          .map((p, i) => ({ personId: response.personIds[i] ?? "", title: p.ownerTitle?.toLowerCase() ?? "" }))
          .filter((x) => x.personId.length > 0);
        const ranked = [...paired]
          .sort((a, b) => (APOLLO_REVEAL_TITLE_RANK[a.title] ?? 99) - (APOLLO_REVEAL_TITLE_RANK[b.title] ?? 99))
          .slice(0, REVEAL_CAP);

        // Enforce remaining reservation budget: reveals are credit-bearing.
        // executeApolloForCro03c may have consumed up to reservedUnits already.
        const revealBudget = Math.max(0, input.reservedUnits - creditedUnits);
        let revealBudgetUsed = 0;

        for (const { personId } of ranked) { // title resolved below via ranked lookup
          if (revealBudgetUsed >= revealBudget) break; // no remaining budget

          let revealResult;
          try {
            revealResult = await revealApolloPerson(context, personId, (url, init) => fetch(url, init));
          } catch (err: any) {
            // Post-dispatch transport failure: billing unknown — must not continue
            // further reveals and must not report settled units for this reveal.
            // Return ambiguous so the durable stage worker reconciles correctly.
            return result(context, input, "ambiguous", 0, {
              revealError: "transport_failure",
              partialRevealCredits: revealCredits,
              providerReference: response.billing.providerReference ?? null,
            }, response.billing.providerReference);
          }
          // Unknown billing certainty must also be treated as ambiguous — not
          // silently converted to zero, which would underreport paid usage.
          if (revealResult.billing.certainty !== "exact" || typeof revealResult.billing.creditedUnits !== "number") {
            return result(context, input, "ambiguous", 0, {
              revealBillingCertainty: "unknown",
              partialRevealCredits: revealCredits,
              providerReference: (revealResult.billing as any).providerReference ?? response.billing.providerReference ?? null,
            }, response.billing.providerReference);
          }
          const thisRevealCredits = revealResult.billing.creditedUnits;
          revealCredits += thisRevealCredits;
          revealBudgetUsed += thisRevealCredits;
          // MI-06: resolve businessId once per generation for candidateMetadata enrichment.
          // Done here (inside loop) to avoid pre-loop async, but cached on first resolution.
          if (apolloBusinessId === undefined) {
            apolloBusinessId = await resolveBusinessIdForGeneration(context.generationId);
          }
          const ownerTitle = ranked.find(rp => rp.personId === personId)?.title ?? null;
          const candidateMetadata = ownerTitle ? { ownerTitle } : null;

          // MI-06: apollo business_id binding is required for selectEmailWinner().
          // If resolution failed, propagate via throw so the durable stage retries and
          // canonical linking has another chance to resolve. Do NOT write NULL-scoped evidence.
          if (apolloBusinessId === null) {
            throw new Error("CRO03C_APOLLO_BUSINESS_ID_UNRESOLVED");
          }

          if (revealResult.outcome === "accepted" && revealResult.email && isEmailCandidateAccepted(revealResult.email, "person")) {
            // high-confidence reveal — write as 'staged' for projection.
            // MI-06: include businessId and candidateMetadata for tier-1 owner ranking.
            // Failure propagates so the durable worker retries.
            const { wasNew } = await writeCandidateEvidence({
              generationId: context.generationId,
              stageKey: context.stageKey,
              field: "email",
              value: revealResult.email,
              subjectType: "person",
              disposition: "staged",
              confidence: 85,
              sourceRank: 10,
              apolloMatchConfidence: revealResult.matchConfidence ?? "high",
              businessId: apolloBusinessId,
              candidateMetadata: candidateMetadata ?? undefined,
            });
            // Only count genuinely new inserts; conflict = idempotent retry.
            if (wasNew) personCandidatesWritten++;
          } else if (revealResult.outcome === "quarantine" && revealResult.email && isEmailCandidateAccepted(revealResult.email, "person")) {
            // medium-confidence reveal — write with 'quarantined' disposition for operator review.
            // MI-06: include businessId and candidateMetadata so selectEmailWinner can rank it.
            // Durable so it survives retries; not eligible for projection until approved.
            // Failure propagates so the durable worker retries.
            await writeCandidateEvidence({
              generationId: context.generationId,
              stageKey: context.stageKey,
              field: "email",
              value: revealResult.email,
              subjectType: "person",
              disposition: "quarantined",
              confidence: 50,
              sourceRank: 30,
              apolloMatchConfidence: revealResult.matchConfidence ?? "medium",
              businessId: apolloBusinessId,
              candidateMetadata: candidateMetadata ?? undefined,
            });
          }
          // low | none → no write; billing still settled above.
        }
      }

      const totalCreditedUnits = creditedUnits + revealCredits;
      const evidence = response.outcome === "success"
        ? {
          // Receipt metadata is an operational audit surface, not enrichment
          // evidence. Apollo's organization/person fields include PII.
          organizationId: response.organizationId,
          organizationCount: 1,
          peopleCount: response.people.length,
          personCandidatesWritten,
          billing: { creditedUnits: totalCreditedUnits },
        }
        : {
          billing: { creditedUnits: totalCreditedUnits },
          providerReference: response.billing.providerReference ?? null,
        };
      return result(
        context,
        input,
        response.outcome === "success" ? "success" : response.outcome === "no_result" ? "no_result" : "ambiguous",
        totalCreditedUnits,
        evidence,
        response.billing.providerReference,
      );
    }

    case "openai": {
      assertCro03cOpenAiInputApproved(input);
      assertProviderActivation({
        sourceId: "openai_classification", caller: CALLER, explicitPaidApproval: true,
      });
      await assertCro03cAuthorityBeforeIo(context);
      await dependencies.beforeTransportInvocation?.();
      const completion = await performOpenAiClassification({
        model: input.model, reasoningEffort: FAST_CHAT.reasoning_effort, system: input.system, prompt: input.prompt,
        maxCompletionTokens: input.maxCompletionTokens, schema: CRO03C_OPENAI_RESPONSE_SCHEMA,
      });
      if (completion.outcome === "invalid_output") {
        // The provider still consumed tokens even though the structured
        // output was missing or invalid; settle the real token consumption,
        // but never as "success" and never with unvalidated content as evidence.
        return result(context, input, "failed", completion.usage.totalTokens, {
          responseReceived: true,
          model: completion.model,
          usage: completion.usage,
          structuredOutputValid: false,
        });
      }
      return result(context, input, "success", completion.usage.totalTokens, {
        responseReceived: true,
        model: completion.model,
        usage: completion.usage,
        structuredOutputValid: true,
        classification: completion.classification,
      });
    }

    case "zerobounce": {
      // Exactly one of intentId (contact path) or businessIntentId (business path) must be set.
      const hasContactIntent = Boolean(input.intentId);
      const hasBusinessIntent = Boolean(input.businessIntentId);
      if ((!hasContactIntent && !hasBusinessIntent) || (hasContactIntent && hasBusinessIntent)) {
        throw new Error("CRO03C_PROVIDER_INPUT_UNSUPPORTED");
      }
      assertProviderActivation({
        sourceId: "zerobounce", caller: CALLER, explicitPaidApproval: true,
      });
      await assertCro03cAuthorityBeforeIo(context);
      await dependencies.beforeTransportInvocation?.();

      if (hasContactIntent) {
        // Contact path: existing processValidationIntent.
        const status = await processValidationIntent(input.intentId!);
        if (status === "completed") return result(context, input, "success", 1, { status }, input.intentId);
        if (status === "deferred") return result(context, input, "blocked", 0, { status }, input.intentId);
        return result(context, input, status === "not_found" ? "failed" : "ambiguous", 0, { status }, input.intentId);
      }

      // MI-06 Business path: processBusinessValidationIntent.
      // Pass the full execution context so the service can call
      // authorizeCro03cBusinessValidation() before any ZeroBounce I/O.
      const bizStatus = await processBusinessValidationIntent(input.businessIntentId!, {
        commandId: context.commandId,
        runId: context.runId,
        generationId: context.generationId,
        activationRevision: context.activationRevision,
        runtimeAttestationId: context.runtimeAttestationId,
        expiresAt: context.expiresAt,
      });
      if (bizStatus === "completed") return result(context, input, "success", 1, { status: bizStatus }, input.businessIntentId);
      if (bizStatus === "deferred") return result(context, input, "blocked", 0, { status: bizStatus }, input.businessIntentId);
      return result(context, input, bizStatus === "not_found" ? "failed" : "ambiguous", 0, { status: bizStatus }, input.businessIntentId);
    }

    case "first_party_web": {
      await assertCro03cAuthorityBeforeIo(context);
      const egress = await createCro03cLiveSafeEgress({
        // The egress capability has its own narrow caller identity. Preserve
        // every signed/fenced authority field while crossing that boundary.
        context: { ...context, caller: "server/services/cro03/live-safe-egress.ts" },
        limiter: dependencies.egressLimiter ?? createCro03cDomainRequestLimiter(),
        lookup: dependencies.lookup,
        pinnedTransportFactory: dependencies.pinnedTransportFactory,
        beforeTransportInvocation: dependencies.beforeTransportInvocation,
      }, input.crawl.operationId);
      const pages = await egress.crawl(input.crawl);
      const settledUnits = pages.length;
      const outcome: Cro03cLiveProviderOutcome = pages.some((page) => page.status >= 200 && page.status < 400)
        ? "success" : "no_result";
      return result(context, input, outcome, settledUnits, {
        crawl: pages.map((page) => ({
          urlHash: sha256(page.url),
          status: page.status,
          contentType: page.contentType,
          bytes: page.bytes,
          bodyHash: sha256(page.body),
        })),
      });
    }

    case "outscraper": {
      assertProviderActivation({
        sourceId: "outscraper", caller: CALLER, explicitPaidApproval: true,
      });
      await assertCro03cAuthorityBeforeIo(context);
      const execution = await executeCro03cOutscraper(context, input,{beforeRequest:dependencies.beforeTransportInvocation});

      // ── MI-05: extract org-level candidate evidence from Outscraper ──────
      let outscraperCandidatesAttempted = 0;
      if (execution.outcome === "success" && execution.businessEmails.length > 0) {
        const acceptedEmails = execution.businessEmails.filter((e) => isEmailCandidateAccepted(e, "business"));
        // MI-06: resolve businessId BEFORE writing so all candidates carry business_id
        //   (required for selectEmailWinner() generation-to-business binding).
        // Fail-fast when businessId is null — do not write NULL-scoped business email candidates.
        const outscraperBusinessId = await resolveBusinessIdForGeneration(context.generationId);
        if (!outscraperBusinessId) {
          console.warn(`[CRO03C Outscraper] Business ID not resolved for generation ${context.generationId}; skipping business email evidence writes.`);
        }
        for (const [idx, email] of (outscraperBusinessId ? acceptedEmails.slice(0, 3) : []).entries()) {
          // Evidence writes must propagate failures so the durable stage worker
          // retries rather than silently completing with no persisted evidence.
          await writeCandidateEvidence({
            generationId: context.generationId,
            stageKey: context.stageKey,
            field: "email",
            value: email,
            subjectType: "business",
            confidence: 75,
            // Unique source_rank per email so all candidates survive the uniqueness key.
            sourceRank: 15 + idx,
            businessId: outscraperBusinessId ?? undefined,
          });
          outscraperCandidatesAttempted++;
        }
        // Retry-safe projection: read persisted business evidence from DB.
        // Projection failure must also propagate so the worker retries.
        if (outscraperBusinessId != null) {
          const persistedCandidates = await readCandidateEvidence(context.generationId, {
            subjectType: "business",
            dispositions: ["staged", "accepted"],
          });
          if (persistedCandidates.length > 0) {
            await projectBusinessEnrichmentFields({ businessId: outscraperBusinessId, generationId: context.generationId, candidates: persistedCandidates });
          }
        }
      }

      return result(context, input, execution.outcome, execution.settledUnits, {
        ...execution.evidence,
        outscraperCandidatesAttempted,
      });
    }
  }
}
