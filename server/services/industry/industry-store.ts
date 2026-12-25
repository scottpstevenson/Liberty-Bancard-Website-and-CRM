/**
 * Reads the evidence held for a page of businesses, decides, and stores the label with its source,
 * confidence and history. Writes only the business_industr* tables: businesses.vertical, the
 * industry_* columns and every outreach table stay exactly as they were.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { sfpEvidenceCurrentSql } from "../../../shared/sfp-input-fingerprint";
import { auditChange } from "../audit-change";
import { CANONICAL_COARSE_VERTICALS } from "../sdr/vertical-constants";
import { loadRetainedListingCategories } from "../cro03/sfp-retained-listing-category";
import { classifyIndustryLabel, INDUSTRY_RULES_VERSION, INDUSTRY_SPECIALTIES, normalizeIndustryText } from "./industry-taxonomy";
import { combineWithAi, decideIndustry, type IndustryDecision, type IndustryEvidence, type StoredAiAnswer } from "./industry-decision";
import { INDUSTRY_AI_MODELS, type AiBusiness, type AiStep, type AiUsage } from "./industry-ai";

export const INDUSTRY_SETTINGS_KEY = "industry_assignment_v1";
export const INDUSTRY_STATE_KEY = "industry_assignment_state_v1";
export const INDUSTRY_SWEEP_ACTOR = "system:industry-assignment";
const DEFAULT_MODEL = "gpt-6-luna";
type Executor = Pick<typeof db, "execute">;
const rows = (r: any): any[] => r?.rows ?? r ?? [];
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const intArray = (ids: readonly number[]) => sql`${`{${ids.join(",")}}`}::int[]`;

export interface IndustrySettings {
  freeEnabled: boolean; aiHeldEnabled: boolean; aiWebsiteEnabled: boolean;
  totalLimitUsd: number; dailyLimitUsd: number; model: string | null;
}
/** Only an exact `true` opens a switch and only a positive number is a limit; anything else is closed. */
export async function readIndustrySettings(client: Executor = db): Promise<IndustrySettings> {
  const value = rows(await client.execute(sql`SELECT value FROM system_settings WHERE key=${INDUSTRY_SETTINGS_KEY}`))[0]?.value ?? {};
  const usd = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  const model = value.model === undefined ? DEFAULT_MODEL : value.model;
  return { freeEnabled: value.freeEnabled === true, aiHeldEnabled: value.aiHeldEnabled === true, aiWebsiteEnabled: value.aiWebsiteEnabled === true,
    totalLimitUsd: usd(value.totalLimitUsd), dailyLimitUsd: usd(value.dailyLimitUsd),
    model: typeof model === "string" && Object.prototype.hasOwnProperty.call(INDUSTRY_AI_MODELS, model) ? model : null };
}

/** Mailbox, social and directory hosts say nothing about the business and are never read as its website. */
const SHARED_HOSTS = /(^|\.)(gmail|googlemail|yahoo|outlook|hotmail|live|msn|aol|icloud|comcast|att|sbcglobal|bellsouth|verizon|protonmail|facebook|instagram|linkedin|twitter|x|tiktok|youtube|google|yelp|yellowpages|bbb|mapquest|tripadvisor|linktr|manta|angi|thumbtack|homeadvisor|chamberofcommerce|doordash|ubereats|grubhub)\.(com|net|org|co|ee|me)$/;
export function usableDomain(raw: string | null | undefined): string | null {
  const host = String(raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0];
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host) && !SHARED_HOSTS.test(host) ? host : null;
}

export interface BusinessEvidence { businessId: number; name: string; rawDomain: string | null; domain: string | null; evidence: IndustryEvidence[]; linkedContact: boolean }

/** Sealed Google categories kept by the paid listing lookups, only where the listing was matched to this business. An unreadable one skips that business rather than guessing without it. */
async function loadSealedCategories(ids: readonly number[]): Promise<{ found: Map<number, IndustryEvidence[]>; unreadable: Set<number> }> {
  const found = new Map<number, IndustryEvidence[]>(); const unreadable = new Set<number>();
  const having = rows(await db.execute(sql`SELECT DISTINCT business_id FROM sfp_paid_candidate_evidence WHERE business_id=ANY(${intArray(ids)}) AND field='listing_category'`));
  for (const { business_id } of having) {
    const id = Number(business_id);
    try {
      const { categories } = await loadRetainedListingCategories(id);
      found.set(id, categories.map((c: any) => ({ source: "google_category", text: String(c.text), ref: `sfp_paid_candidate_evidence:${c.sourceRef?.evidenceId ?? ""}` })));
    } catch { unreadable.add(id); }
  }
  return { found, unreadable };
}

export async function gatherIndustryEvidence(ids: readonly number[], client: Executor = db, sealed?: Awaited<ReturnType<typeof loadSealedCategories>>): Promise<Map<number, BusinessEvidence>> {
  const out = new Map<number, BusinessEvidence>();
  if (!ids.length) return out;
  const kept = sealed ?? await loadSealedCategories(ids);
  const list = intArray(ids);
  const base = rows(await client.execute(sql`SELECT id,canonical_name,website_domain,vertical,sub_vertical,industry_primary,industry_secondary
    FROM businesses WHERE id=ANY(${list}) AND record_class='canonical'`));
  for (const b of base) {
    const id = Number(b.id);
    if (kept.unreadable.has(id)) continue;
    const evidence: IndustryEvidence[] = [{ source: "name", text: String(b.canonical_name), ref: "businesses.canonical_name" }, ...(kept.found.get(id) ?? [])];
    for (const column of ["industry_primary", "industry_secondary"]) if (b[column]?.trim()) evidence.push({ source: "business_record", text: b[column], ref: `businesses.${column}` });
    for (const column of ["vertical", "sub_vertical"]) if (b[column]?.trim()) evidence.push({ source: "derived_vertical", text: b[column], ref: `businesses.${column}` });
    out.set(id, { businessId: id, name: String(b.canonical_name), rawDomain: b.website_domain ?? null, domain: usableDomain(b.website_domain), evidence, linkedContact: false });
  }
  const add = (id: unknown, e: IndustryEvidence) => out.get(Number(id))?.evidence.push(e);
  // Labels the contact import grouped by company website. Its verticalLabels are the import tool's keyword guesses, so they stay weak.
  for (const r of rows(await client.execute(sql`SELECT id,business_id,raw_evidence->'industryLabels' AS industries,raw_evidence->'verticalLabels' AS guesses
    FROM canonical_source_links WHERE business_id=ANY(${list}) AND source_system='crm' AND source_type='imported_company_website' ORDER BY business_id,stable_key`))) {
    for (const [labels, source] of [[r.industries, "imported_company_label"], [r.guesses, "derived_vertical"]] as const) {
      for (const item of Array.isArray(labels) ? labels.slice(0, 10) : []) {
        if (typeof item?.label === "string" && item.label.trim()) add(r.business_id, { source, text: item.label.trim(), ref: `canonical_source_links:${r.id}` });
      }
    }
  }
  // The newest finished outreach classification, and only when it was accepted and still matches the business.
  for (const r of rows(await client.execute(sql`SELECT * FROM (SELECT DISTINCT ON (ev.business_id) ev.business_id,ev.id,ev.resolved_vertical_id,
      (ev.outcome='target' AND ev.admission_tier IN ('resolved_high','policy_accepted') AND ${sql.raw(sfpEvidenceCurrentSql("ev", "b"))}) AS accepted
    FROM sfp_classification_evidence ev JOIN businesses b ON b.id=ev.business_id
    WHERE ev.business_id=ANY(${list}) AND ev.taxonomy_version=2 AND ev.terminal_state='completed'
    ORDER BY ev.business_id,ev.classifier_version DESC,ev.created_at DESC,ev.id DESC) latest WHERE accepted AND resolved_vertical_id IS NOT NULL`))) {
    add(r.business_id, { source: "accepted_classification", text: r.resolved_vertical_id, ref: `sfp_classification_evidence:${r.id}` });
  }
  const contacts = rows(await client.execute(sql`WITH linked AS (
      SELECT d.business_id,d.contact_id,TRUE AS verified FROM contact_business_link_decisions d
       WHERE d.business_id=ANY(${list}) AND d.decision='verified' AND d.superseded_at IS NULL
      UNION ALL
      SELECT c.business_id,c.id,FALSE FROM contacts c WHERE c.business_id=ANY(${list})
        AND NOT EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.superseded_at IS NULL AND d.decision IN ('verified','rejected')))
    SELECT l.business_id,l.verified,btrim(c.industry) AS industry,
           CASE WHEN c.manual_vertical_override THEN btrim(c.vertical) END AS chosen,min(c.id) AS contact_id
      FROM linked l JOIN contacts c ON c.id=l.contact_id
     WHERE c.archived_at IS NULL AND c.record_class NOT IN ('test','demo','synthetic')
     GROUP BY 1,2,3,4 ORDER BY 1,2 DESC,5`));
  for (const r of contacts) {
    const b = out.get(Number(r.business_id));
    if (!b) continue;
    b.linkedContact = true;
    const ref = `contact:${r.contact_id}`;
    if (r.chosen && r.verified) b.evidence.push({ source: "manual_contact", text: r.chosen, ref });
    if (r.industry && b.evidence.length < 40) b.evidence.push({ source: r.verified ? "imported_label" : "unverified_contact_label", text: r.industry, ref });
  }
  return out;
}

/** Exactly what AI may see about a business, without any website text. A label from a contact nobody has verified
 * stays out: AI would only repeat it, and the answer would then look firmer than the link it came from. */
export function aiViewOf(b: BusinessEvidence): AiBusiness {
  const labels = new Map<string, string>();
  for (const e of b.evidence) {
    if (!["google_category", "imported_label", "imported_company_label", "business_record"].includes(e.source)) continue;
    if (classifyIndustryLabel(e.text).kind !== "placeholder") labels.set(normalizeIndustryText(e.text), e.text);
  }
  return { businessId: b.businessId, name: b.name, domain: b.domain, labels: [...labels.keys()].sort().slice(0, 6).map((k) => labels.get(k)!), website: null };
}
export const aiInputHash = (v: AiBusiness) => sha([normalizeIndustryText(v.name), v.domain, v.labels.map(normalizeIndustryText)]);
/** 1 website or Google category, 2 a label, 3 a linked contact only, null = just a name, which AI is never asked about. */
export function aiPriorityOf(b: BusinessEvidence, view: AiBusiness): number | null {
  if (b.domain || b.evidence.some((e) => e.source === "google_category")) return 1;
  return view.labels.length ? 2 : b.linkedContact ? 3 : null;
}

export interface IndustryPatch {
  held?: { hash: string; done: boolean; answer: StoredAiAnswer | null; reason: string | null };
  site?: { rawDomain: string | null; state: "retry" | "done" | "unusable" | "thin" | "read"; types: string | null; contentHash: string | null; attempted: boolean; answer?: StoredAiAnswer | null };
}
export interface AppliedIndustry { businessId: number; status: IndustryDecision["status"]; industry: string | null; changed: boolean; view: AiBusiness; aiInputHash: string; rawDomain: string | null }

const COLUMNS = `status text,industry text,specialty text,source text,confidence numeric,reason_codes jsonb,evidence jsonb,evidence_hash text,rules_version int,
  ai_priority int,ai_input_hash text,held_asked_hash text,held_attempts int,held_done boolean,site_domain text,site_state text,site_types text,site_content_hash text,
  site_attempts int,site_checked_at timestamptz,ai_answer jsonb,decided_by text`;
const NAMES = COLUMNS.split(",").map((c) => c.trim().split(/\s+/)[0]);

/** Answers in the order the businesses were given, so the AI queue keeps its priorities. */
async function applyIn(tx: Executor, ids: readonly number[], patches: Map<number, IndustryPatch>, actor: string, sealed: Awaited<ReturnType<typeof loadSealedCategories>>): Promise<AppliedIndustry[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const current = new Map(rows(await tx.execute(sql`SELECT * FROM business_industries WHERE business_id=ANY(${intArray(sorted)}) ORDER BY business_id FOR UPDATE`)).map((r) => [Number(r.business_id), r]));
  const gathered = await gatherIndustryEvidence(sorted, tx, sealed);
  const applied: AppliedIndustry[] = []; const writes: any[] = []; const history: Array<{ id: number; before: any; after: any }> = [];
  for (const [id, b] of gathered) {
    const old = current.get(id); const patch = patches.get(id);
    const view = aiViewOf(b); const inputHash = aiInputHash(view);
    if (old?.source === "manual") { applied.push({ businessId: id, status: "assigned", industry: old.industry, changed: false, view, aiInputHash: inputHash, rawDomain: b.rawDomain }); continue; }
    const next: any = {
      held_asked_hash: old?.held_asked_hash ?? null, held_attempts: old?.held_attempts ?? 0, held_done: old?.held_done ?? false,
      site_domain: old?.site_domain ?? null, site_state: old?.site_state ?? null, site_types: old?.site_types ?? null, site_content_hash: old?.site_content_hash ?? null,
      site_attempts: old?.site_attempts ?? 0, site_checked_at: old?.site_checked_at ?? null, ai_answer: old?.ai_answer ?? null,
    };
    if (patch?.held) {
      next.held_attempts = next.held_asked_hash === patch.held.hash ? next.held_attempts + 1 : 1;
      next.held_asked_hash = patch.held.hash; next.held_done = patch.held.done;
      if (patch.held.answer) next.ai_answer = patch.held.answer;
    }
    if (patch?.site) {
      const sameSite = next.site_domain === patch.site.rawDomain;
      Object.assign(next, { site_domain: patch.site.rawDomain, site_state: patch.site.state, site_types: patch.site.types ?? (sameSite ? next.site_types : null),
        site_content_hash: patch.site.contentHash ?? (sameSite ? next.site_content_hash : null), site_checked_at: new Date(),
        site_attempts: patch.site.state === "done" ? 0 : (sameSite ? next.site_attempts : 0) + (patch.site.attempted ? 1 : 0) });
      if (patch.site.answer) next.ai_answer = patch.site.answer;
    }
    // What was read from a website only counts while it is still this business's website.
    if (next.ai_answer?.step === "website" && next.ai_answer.domain !== b.domain) next.ai_answer = null;
    if (next.site_types && next.site_domain === b.rawDomain) b.evidence.push({ source: "website_type", text: next.site_types, ref: "website:json-ld" });
    const decision = combineWithAi(decideIndustry(b.evidence), next.ai_answer);
    const priority = aiPriorityOf(b, view);
    // A website or a linked contact is something to go on, even when no free rule could use it.
    if (decision.status === "no_evidence" && priority !== null) Object.assign(decision, { status: "unresolved", reasonCodes: ["INDUSTRY_NO_FREE_ANSWER"] });
    const heldReason = patch?.held?.reason ?? (old?.held_asked_hash === inputHash ? (old.reason_codes as string[]).find((r) => r.startsWith("INDUSTRY_AI_")) : null);
    if (decision.status !== "assigned" && decision.status !== "held" && heldReason) decision.reasonCodes.push(heldReason);
    Object.assign(next, {
      status: decision.status, industry: decision.industry, specialty: decision.specialty, source: decision.source, confidence: decision.confidence,
      reason_codes: decision.reasonCodes, rules_version: INDUSTRY_RULES_VERSION,
      evidence: decision.evidence.map((e) => ({ source: e.source, ref: e.ref, text: e.text, reads: e.industry ?? (e.oneOf.length ? e.oneOf : e.reading) })),
      evidence_hash: sha([b.domain, decision.evidence.map((e) => [e.source, normalizeIndustryText(e.text)]).sort()]),
      ai_priority: priority, ai_input_hash: inputHash, decided_by: actor,
    });
    const outcomeChanged = !old || ["status", "industry", "specialty", "source"].some((k) => (old[k] ?? null) !== (next[k] ?? null))
      || Number(old.confidence ?? 0) !== Number(next.confidence ?? 0) || JSON.stringify(old.reason_codes) !== JSON.stringify(next.reason_codes);
    applied.push({ businessId: id, status: next.status, industry: next.industry, changed: outcomeChanged, view, aiInputHash: inputHash, rawDomain: b.rawDomain });
    if (!outcomeChanged && !patch && old.evidence_hash === next.evidence_hash && old.rules_version === next.rules_version
      && old.ai_input_hash === next.ai_input_hash && old.ai_priority === next.ai_priority && JSON.stringify(old.ai_answer) === JSON.stringify(next.ai_answer)) continue;
    writes.push({ business_id: id, ...next });
    if (outcomeChanged) {
      const brief = (r: any) => ({ status: r.status, industry: r.industry ?? null, specialty: r.specialty ?? null, source: r.source ?? null, confidence: r.confidence == null ? null : Number(r.confidence), reasons: r.reason_codes });
      history.push({ id, before: old ? brief(old) : null, after: brief(next) });
    }
  }
  if (writes.length) {
    // A person may choose an industry between the read above and this write; that choice always stays.
    const written = new Set(rows(await tx.execute(sql`INSERT INTO business_industries(business_id,${sql.raw(NAMES.join(","))})
      SELECT business_id,${sql.raw(NAMES.join(","))} FROM jsonb_to_recordset(${JSON.stringify(writes)}::jsonb) AS w(business_id int,${sql.raw(COLUMNS)})
      ON CONFLICT(business_id) DO UPDATE SET ${sql.raw(NAMES.map((n) => `${n}=EXCLUDED.${n}`).join(","))},updated_at=now()
      WHERE business_industries.source IS DISTINCT FROM 'manual' RETURNING business_id`)).map((r) => Number(r.business_id)));
    const kept = history.filter((h) => written.has(h.id));
    if (kept.length) await tx.execute(sql`INSERT INTO business_industry_history(business_id,before,after,actor)
      SELECT id,NULLIF(before,'null'::jsonb),after,${actor} FROM jsonb_to_recordset(${JSON.stringify(kept)}::jsonb) AS h(id int,before jsonb,after jsonb)`);
  }
  const place = new Map(ids.map((id, i) => [id, i]));
  return applied.sort((x, y) => place.get(x.businessId)! - place.get(y.businessId)!);
}

/** Re-reads the evidence, applies any AI or website result, and stores the outcome for these businesses. */
export async function applyIndustry(ids: readonly number[], patches: Map<number, IndustryPatch> = new Map(), actor = INDUSTRY_SWEEP_ACTOR): Promise<AppliedIndustry[]> {
  if (!ids.length) return [];
  const sealed = await loadSealedCategories(ids);
  return db.transaction((tx) => applyIn(tx as unknown as Executor, ids, patches, actor, sealed));
}

/** A person's choice. It wins over everything until a person changes or clears it (industry: null). */
export async function setManualIndustry(input: { businessId: number; industry: string | null; specialty?: string | null; actorId: string }): Promise<void> {
  const { businessId, industry, actorId } = input; const specialty = input.specialty?.trim() || null;
  if (!actorId) throw new Error("INDUSTRY_ACTOR_REQUIRED");
  if (industry !== null && !CANONICAL_COARSE_VERTICALS.has(industry)) throw new Error("INDUSTRY_NOT_ALLOWED");
  if (industry === "Other" && !(specialty && INDUSTRY_SPECIALTIES.has(specialty))) throw new Error("INDUSTRY_SPECIALTY_REQUIRED");
  const sealed = await loadSealedCategories([businessId]);
  await db.transaction(async (transaction) => {
    const tx = transaction as unknown as Executor;
    if (!rows(await tx.execute(sql`SELECT id FROM businesses WHERE id=${businessId} FOR SHARE`)).length) throw new Error("BUSINESS_NOT_FOUND");
    const before = rows(await tx.execute(sql`SELECT status,industry,specialty,source,confidence,reason_codes FROM business_industries WHERE business_id=${businessId} FOR UPDATE`))[0] ?? null;
    const after = industry === null ? { status: "unresolved", industry: null, source: null, reasons: ["INDUSTRY_CHOICE_CLEARED"] }
      : { status: "assigned", industry, specialty, source: "manual", confidence: 1, reasons: ["INDUSTRY_CHOSEN_BY_PERSON"] };
    await tx.execute(sql`INSERT INTO business_industries(business_id,status,industry,specialty,source,confidence,reason_codes,evidence_hash,rules_version,decided_by)
      VALUES(${businessId},${after.status},${industry},${industry === null ? null : specialty},${after.source},${industry === null ? null : 1},${JSON.stringify(after.reasons)}::jsonb,'manual',${INDUSTRY_RULES_VERSION},${actorId})
      ON CONFLICT(business_id) DO UPDATE SET status=EXCLUDED.status,industry=EXCLUDED.industry,specialty=EXCLUDED.specialty,source=EXCLUDED.source,
        confidence=EXCLUDED.confidence,reason_codes=EXCLUDED.reason_codes,decided_by=EXCLUDED.decided_by,updated_at=now()`);
    await tx.execute(sql`INSERT INTO business_industry_history(business_id,before,after,actor) VALUES(${businessId},${before ? JSON.stringify(before) : null}::jsonb,${JSON.stringify(after)}::jsonb,${actorId})`);
    await auditChange({ userId: actorId, actorId, action: industry === null ? "business_industry_cleared" : "business_industry_set", entityType: "business", entityId: businessId, before, after }, transaction);
    if (industry === null) await applyIn(tx, [businessId], new Map(), INDUSTRY_SWEEP_ACTOR, sealed);
  });
}

const SPEND_LOCK = "industry_ai_requests";
/** Everything reserved and not released counts, so a crash or an unclear result can only make the limit stricter. */
export async function industrySpend(client: Executor = db): Promise<{ totalMicros: number; dayMicros: number }> {
  const r = rows(await client.execute(sql`SELECT COALESCE(sum(COALESCE(settled_micros,reserved_micros)),0) AS total,
    COALESCE(sum(COALESCE(settled_micros,reserved_micros)) FILTER (WHERE created_at>now()-interval '24 hours'),0) AS day FROM industry_ai_requests`))[0];
  return { totalMicros: Number(r.total), dayMicros: Number(r.day) };
}
export async function reserveIndustrySpend(s: Pick<IndustrySettings, "totalLimitUsd" | "dailyLimitUsd">, request: { step: AiStep; model: string; businessCount: number; micros: number }): Promise<string | null> {
  if (!(request.micros > 0)) throw new Error("INDUSTRY_AI_RESERVATION_INVALID");
  return db.transaction(async (transaction) => {
    const tx = transaction as unknown as Executor;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${SPEND_LOCK}))`);
    const spent = await industrySpend(tx);
    if (spent.totalMicros + request.micros > s.totalLimitUsd * 1e6 || spent.dayMicros + request.micros > s.dailyLimitUsd * 1e6) return null;
    return String(rows(await tx.execute(sql`INSERT INTO industry_ai_requests(step,model,business_count,reserved_micros)
      VALUES(${request.step},${request.model},${request.businessCount},${request.micros}) RETURNING id`))[0].id);
  });
}
export async function closeIndustrySpend(id: string, result: { state: "settled" | "released" | "unclear"; micros: number | null; usage?: AiUsage | null; errorCode?: string | null; providerReference?: string | null }): Promise<void> {
  await db.execute(sql`UPDATE industry_ai_requests SET state=${result.state},settled_micros=${result.micros},prompt_tokens=${result.usage?.promptTokens ?? null},
    cached_tokens=${result.usage?.cachedTokens ?? null},completion_tokens=${result.usage?.completionTokens ?? null},error_code=${result.errorCode ?? null},
    provider_reference=${result.providerReference ?? null},completed_at=now() WHERE id=${id}::uuid AND state='reserved'`);
}

/** Businesses money is never spent on. They still get a free label. */
export const PAID_EXCLUSION_SQL = `(COALESCE(b.status,'') IN ('suppressed','customer','archived')
  OR b.canonical_name ~* '^\\s*(test|demo|sample)\\M'
  OR EXISTS (SELECT 1 FROM sdr_merchants sm WHERE sm.business_id=b.id AND (sm.existing_customer_flag OR sm.do_not_contact_flag)))`;
