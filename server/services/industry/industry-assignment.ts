/**
 * One bounded run of industry assignment: free rules over every live business first, then OpenAI on
 * information already held, then OpenAI on the business's own website text. Never AI web search.
 * Everything is off until system_settings `industry_assignment_v1` opens it.
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { extractWebsiteClassificationEvidence, type WebsiteClassificationEvidence } from "../cro03/sfp-website-evidence";
import { assertProviderActivation } from "../provider-manifest";
import { askIndustry, buildIndustryRequest, costMicros, INDUSTRY_AI_BATCH, scrubEvidenceText, worstCaseMicros, type AiBusiness, type AiResult, type AiStep } from "./industry-ai";
import type { StoredAiAnswer } from "./industry-decision";
import { applyIndustry, closeIndustrySpend, industrySpend, INDUSTRY_STATE_KEY, PAID_EXCLUSION_SQL, readIndustrySettings, reserveIndustrySpend, usableDomain,
  type AppliedIndustry, type IndustryPatch, type IndustrySettings } from "./industry-store";

export const INDUSTRY_CALLER = "server/services/industry/industry-assignment.ts";
const SWEEP_PAGE = 1000;
/** After a full pass the free sweep rests, then looks again for new evidence. */
const SWEEP_REST_HOURS = 6;
const LEASE_MINUTES = 15;
const WEBSITES_PER_ROUND = 24;
const WEBSITE_READERS = 8;
/** Room needed before websites are read, so pages are not fetched when no request can follow. */
const WEBSITE_ROOM_MICROS = 5_000;
const rows = (r: any): any[] => r?.rows ?? r ?? [];

export interface IndustryTickDeps {
  fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv; assertActivation?: () => void; budgetMs?: number;
  readWebsite?: (url: string) => Promise<WebsiteClassificationEvidence | { error: string }>;
}
export interface IndustryTickResult {
  state: "closed" | "busy" | "idle" | "ran"; swept: number; changed: number; sweepComplete: boolean;
  aiAsked: number; aiAssigned: number; websitesRead: number; spentMicros: number; aiBlocked: string | null;
}

async function claim(token: string): Promise<any | null> {
  return rows(await db.execute(sql`INSERT INTO system_settings(key,value,updated_at)
    VALUES(${INDUSTRY_STATE_KEY},jsonb_build_object('leaseToken',${token}::text,'leaseUntil',now()+make_interval(mins=>${LEASE_MINUTES})),now())
    ON CONFLICT(key) DO UPDATE SET value=COALESCE(system_settings.value,'{}'::jsonb)||EXCLUDED.value,updated_at=now()
      WHERE COALESCE((system_settings.value->>'leaseUntil')::timestamptz,'-infinity')<now()
    RETURNING value`))[0]?.value ?? null;
}
const save = (token: string, patch: Record<string, unknown>) => db.execute(sql`UPDATE system_settings SET value=value||${JSON.stringify(patch)}::jsonb,updated_at=now()
  WHERE key=${INDUSTRY_STATE_KEY} AND value->>'leaseToken'=${token}`);

/** Null when a paid request may be made; otherwise the switch that is closed. */
async function paidBlock(settings: IndustrySettings, state: any, deps: IndustryTickDeps): Promise<string | null> {
  if (!settings.model) return "INDUSTRY_AI_MODEL_NOT_PRICED";
  if (!(settings.totalLimitUsd > 0 && settings.dailyLimitUsd > 0)) return "INDUSTRY_AI_NO_SPENDING_LIMIT";
  if ((deps.env ?? process.env).CRO03_PROVIDER_TRANSPORT_ENABLED !== "true") return "INDUSTRY_AI_TRANSPORT_CLOSED";
  const control = rows(await db.execute(sql`SELECT enabled,circuit_state FROM provider_controls WHERE provider='openai'`))[0];
  if (control?.enabled !== true || control.circuit_state !== "closed") return "INDUSTRY_AI_PROVIDER_CLOSED";
  try { (deps.assertActivation ?? (() => { assertProviderActivation({ sourceId: "openai_classification", caller: INDUSTRY_CALLER, explicitPaidApproval: true }); }))(); }
  catch { return "INDUSTRY_AI_CALLER_NOT_APPROVED"; }
  if (state.aiPausedUntil && Date.parse(state.aiPausedUntil) > Date.now()) return `INDUSTRY_AI_PAUSED:${state.aiPausedReason ?? ""}`;
  return null;
}

const OPEN = `bi.status IN ('unresolved','no_evidence') AND bi.ai_priority IS NOT NULL AND b.record_class='canonical' AND NOT ${PAID_EXCLUSION_SQL}`;
const HELD_FINISHED = `bi.held_asked_hash IS NOT DISTINCT FROM bi.ai_input_hash AND (bi.held_done OR bi.held_attempts>=2)`;

async function nextHeld(): Promise<number[]> {
  return rows(await db.execute(sql.raw(`SELECT bi.business_id FROM business_industries bi JOIN businesses b ON b.id=bi.business_id
    WHERE ${OPEN} AND NOT (${HELD_FINISHED}) ORDER BY bi.ai_priority,bi.business_id LIMIT ${INDUSTRY_AI_BATCH.held}`))).map((r) => Number(r.business_id));
}
async function nextWebsites(): Promise<number[]> {
  return rows(await db.execute(sql.raw(`SELECT bi.business_id FROM business_industries bi JOIN businesses b ON b.id=bi.business_id
    WHERE ${OPEN} AND ${HELD_FINISHED} AND NULLIF(btrim(b.website_domain),'') IS NOT NULL
      AND (bi.site_domain IS DISTINCT FROM b.website_domain
        OR (bi.site_state IN ('retry','read') AND bi.site_attempts<3 AND bi.site_checked_at<now()-interval '1 day')
        OR (bi.site_state<>'unusable' AND bi.site_checked_at<now()-interval '90 days'))
    ORDER BY bi.business_id LIMIT ${WEBSITES_PER_ROUND}`))).map((r) => Number(r.business_id));
}

type Asked = { result: AiResult } | { blocked: string };
async function ask(settings: IndustrySettings, step: AiStep, batch: AiBusiness[], deps: IndustryTickDeps, out: IndustryTickResult): Promise<Asked> {
  const body = buildIndustryRequest(settings.model!, step, batch);
  const reservation = await reserveIndustrySpend(settings, { step, model: settings.model!, businessCount: batch.length, micros: worstCaseMicros(settings.model!, body) });
  if (!reservation) return { blocked: "INDUSTRY_AI_SPENDING_LIMIT_REACHED" };
  const result = await askIndustry(settings.model!, step, batch, { fetchImpl: deps.fetchImpl, env: deps.env });
  const free = result.outcome === "refused" || result.outcome === "rejected";
  const micros = free ? 0 : result.usage ? costMicros(settings.model!, result.usage) : null;
  await closeIndustrySpend(reservation, { state: free ? "released" : micros === null ? "unclear" : "settled", micros, usage: result.usage, errorCode: result.errorCode, providerReference: result.providerReference });
  out.aiAsked += free ? 0 : batch.length; out.spentMicros += micros ?? worstCaseMicros(settings.model!, body);
  return { result };
}
const stored = (step: AiStep, result: AiResult, view: AiBusiness): StoredAiAnswer | null => {
  const a = result.answers.get(view.businessId);
  return a?.industry ? { step, industry: a.industry, specialty: a.specialty, confidence: a.confidence, quote: a.quote, model: result.model ?? "", domain: step === "website" ? view.domain : null } : null;
};
const isOpen = (a: AppliedIndustry) => a.status === "unresolved" || a.status === "no_evidence";
/** Anything but a normal answer stops the paid steps for a while: longer when the request itself or the account is refused. */
const pauseFor = (result: AiResult) => result.outcome === "answered" || result.outcome === "unusable" ? null
  : { aiPausedUntil: new Date(Date.now() + (result.errorCode === "HTTP_429" || result.outcome === "unclear" ? 15 : 60) * 60_000).toISOString(), aiPausedReason: result.errorCode };

export function websiteText(e: WebsiteClassificationEvidence): string {
  return scrubEvidenceText([e.titleText, e.metaDescription, ...(e.headings ?? []), ...(e.serviceDescriptions ?? [])].filter(Boolean).join(". "));
}

export async function processIndustryAssignmentTick(deps: IndustryTickDeps = {}): Promise<IndustryTickResult> {
  const out: IndustryTickResult = { state: "closed", swept: 0, changed: 0, sweepComplete: false, aiAsked: 0, aiAssigned: 0, websitesRead: 0, spentMicros: 0, aiBlocked: null };
  const settings = await readIndustrySettings();
  if (!settings.freeEnabled && !settings.aiHeldEnabled && !settings.aiWebsiteEnabled) return out;
  const token = randomUUID();
  const state = await claim(token);
  if (!state) return { ...out, state: "busy" };
  const deadline = Date.now() + (deps.budgetMs ?? 4 * 60_000);
  try {
    let worked = false;
    // 1. Free rules. Paid steps wait until the current pass has reached every business.
    const rested = !state.sweepCompletedAt || Date.parse(state.sweepCompletedAt) < Date.now() - SWEEP_REST_HOURS * 3_600_000;
    let cursor = Number(state.sweepCursor ?? 0); let complete = !rested;
    if (settings.freeEnabled && rested) {
      while (Date.now() < deadline) {
        const ids = rows(await db.execute(sql`SELECT id FROM businesses WHERE record_class='canonical' AND id>${cursor} ORDER BY id LIMIT ${SWEEP_PAGE}`)).map((r) => Number(r.id));
        if (ids.length) {
          const applied = await applyIndustry(ids);
          worked = true; out.swept += ids.length; out.changed += applied.filter((a) => a.changed).length; cursor = ids[ids.length - 1];
        }
        complete = ids.length < SWEEP_PAGE;
        await save(token, complete ? { sweepCursor: 0, sweepCompletedAt: new Date().toISOString() } : { sweepCursor: cursor });
        if (complete) break;
      }
    }
    out.sweepComplete = complete;
    const paidWanted = settings.aiHeldEnabled || settings.aiWebsiteEnabled;
    if (paidWanted && (complete || !settings.freeEnabled)) out.aiBlocked = await paidBlock(settings, state, deps);
    const paidOpen = () => paidWanted && !out.aiBlocked && (complete || !settings.freeEnabled) && Date.now() < deadline;
    const stop = async (reason: string, pause: Record<string, unknown> | null) => { out.aiBlocked = reason; if (pause) await save(token, pause); };

    // 2. OpenAI on information already held.
    while (settings.aiHeldEnabled && paidOpen()) {
      const ids = await nextHeld();
      if (!ids.length) break;
      worked = true;
      const open = (await applyIndustry(ids)).filter(isOpen);
      if (!open.length) continue;
      const asked = await ask(settings, "held", open.map((o) => o.view), deps, out);
      if ("blocked" in asked) { await stop(asked.blocked, null); break; }
      const { result } = asked;
      if (result.outcome !== "refused") {
        const applied = await applyIndustry(open.map((o) => o.businessId), new Map<number, IndustryPatch>(open.map((o) => [o.businessId, { held: {
          hash: o.aiInputHash, done: result.outcome === "answered", answer: stored("held", result, o.view), reason: result.answers.get(o.businessId)?.reason ?? "INDUSTRY_AI_NO_ANSWER" } }])));
        out.aiAssigned += applied.filter((a) => a.status === "assigned").length;
      }
      const pause = pauseFor(result);
      if (pause) await stop(`INDUSTRY_AI_PAUSED:${result.errorCode}`, pause);
    }

    // 3. The business's own website: its declared type is free; only what is still open goes to OpenAI.
    while (settings.aiWebsiteEnabled && paidOpen()) {
      const spent = await industrySpend();
      if (spent.totalMicros + WEBSITE_ROOM_MICROS > settings.totalLimitUsd * 1e6 || spent.dayMicros + WEBSITE_ROOM_MICROS > settings.dailyLimitUsd * 1e6) { await stop("INDUSTRY_AI_SPENDING_LIMIT_REACHED", null); break; }
      const ids = await nextWebsites();
      if (!ids.length) break;
      worked = true;
      const targets = (await applyIndustry(ids)).filter(isOpen);
      const asked = new Map(rows(await db.execute(sql`SELECT business_id,site_domain,site_content_hash FROM business_industries
        WHERE business_id=ANY(${`{${ids.join(",")}}`}::int[]) AND site_state='done'`)).map((r) => [Number(r.business_id), r]));
      const read = new Map<number, { text: string; hash: string }>(); const patches = new Map<number, IndustryPatch>();
      const queue = [...targets];
      await Promise.all(Array.from({ length: WEBSITE_READERS }, async () => {
        for (let t = queue.shift(); t; t = queue.shift()) {
          const site = (state: NonNullable<IndustryPatch["site"]>["state"], extra: Partial<NonNullable<IndustryPatch["site"]>> = {}): IndustryPatch =>
            ({ site: { rawDomain: t!.rawDomain, state, types: null, contentHash: null, attempted: false, ...extra } });
          const domain = usableDomain(t.rawDomain);
          if (!domain) { patches.set(t.businessId, site("unusable")); continue; }
          const page = await (deps.readWebsite ?? extractWebsiteClassificationEvidence)(`https://${domain}/`).catch(() => ({ error: "read_failed" }));
          out.websitesRead++;
          if ("error" in page) { patches.set(t.businessId, site("retry", { attempted: true })); continue; }
          const before = asked.get(t.businessId);
          if (before?.site_domain === t.rawDomain && before.site_content_hash === page.contentHash) { patches.set(t.businessId, site("done")); continue; }
          const text = websiteText(page); const enough = text.length >= 40;
          patches.set(t.businessId, site(enough ? "read" : "thin", { types: page.jsonLdTypes.join(",").slice(0, 500) || null, contentHash: page.contentHash }));
          if (enough) read.set(t.businessId, { text, hash: page.contentHash });
        }
      }));
      const open = (await applyIndustry([...patches.keys()], patches)).filter((a) => isOpen(a) && read.has(a.businessId));
      for (let at = 0; at < open.length && paidOpen(); at += INDUSTRY_AI_BATCH.website) {
        const batch = open.slice(at, at + INDUSTRY_AI_BATCH.website);
        const views = batch.map((o) => ({ ...o.view, website: read.get(o.businessId)!.text }));
        const reply = await ask(settings, "website", views, deps, out);
        if ("blocked" in reply) { await stop(reply.blocked, null); break; }
        const { result } = reply;
        if (result.outcome !== "refused") {
          const applied = await applyIndustry(batch.map((o) => o.businessId), new Map<number, IndustryPatch>(batch.map((o, i) => [o.businessId, { site: { rawDomain: o.rawDomain,
            state: result.outcome === "answered" ? "done" : "retry", types: null, contentHash: read.get(o.businessId)!.hash, attempted: true, answer: stored("website", result, views[i]) } }])));
          out.aiAssigned += applied.filter((a) => a.status === "assigned").length;
        }
        const pause = pauseFor(result);
        if (pause) await stop(`INDUSTRY_AI_PAUSED:${result.errorCode}`, pause);
      }
    }
    out.state = worked ? "ran" : "idle";
    return out;
  } finally {
    await save(token, { leaseUntil: new Date(0).toISOString(), lastRunAt: new Date().toISOString(), lastResult: out });
  }
}
