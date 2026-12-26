/**
 * Free lookup for businesses whose state is blank, so cold email sequences can take them.
 *
 * Order: what the CRM already holds (saved locations, ZIPs, the saved street address, then a linked contact's address when
 * the contact names this company), then the business's own website. A phone area code is never used, no paid or search
 * provider is reachable from here, and facts that point to more than one state leave the business alone.
 *
 * Only `businesses.state` is written, only while it is blank, and only for a business that is not already in a sequence:
 * changing a business underneath a prepared or released person would invalidate what was approved. The place details that
 * led to the answer are kept in the audit log, not turned into a location, so finding a state never starts a paid check.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { sanitizeAuditPayload } from "./audit-sanitizer";
import { contactSuppressedSql } from "./canonical-contact-suppression";
import { collectRetainedAddresses, loadBusinessIdentity, websiteAddresses } from "./cro03/sfp-geography-recovery";
import { extractJsonLdOrganizations } from "./cro03/sfp-website-evidence";
import { readUsableWebsiteHost } from "./free-discovery/website-email-check";
import { stateFromZip, statesPrintedOnPage, usStateCode } from "./outreach-location";
import { isTemporaryStatus, TEMPORARY_FAILURES, type WebsiteReadDeps } from "./sdr/contactpage-enrichment";

export const STATE_LOOKUP_SETTING_KEY = "free_business_state_lookup";
/** Raise when the sources or the acceptance rules change; every blank business is then looked at again. */
export const STATE_LOOKUP_RULE_VERSION = 1;
const AUDIT_ACTION = "business_state_lookup";
const DEFAULT_PER_RUN = 50;
const MAX_PER_RUN = 200;
const CONCURRENCY = 4;
const RUN_DEADLINE_MS = 4 * 60 * 1000;
const PAGE_GAP_MS = 500;
const PAGE_PATHS = ["", "/contact", "/contact-us", "/about"];
/** A site that did not answer is tried again after this many days, at most this many times. Other answers stand for longer. */
const RETRY_DAYS = 3;
const MAX_TEMPORARY_FAILURES = 3;
const RECHECK_DAYS = 90;
/** This many sites in a row not answering means the problem is here, not there. */
const STOP_AFTER_UNREACHABLE = 10;

const rows = (result: any): any[] => result?.rows ?? result ?? [];

/** On unless someone turns it off: it is free. An unreadable setting counts as off. */
export function parseStateLookupSetting(raw: unknown): { enabled: boolean; perRun: number } {
  if (raw === undefined) return { enabled: true, perRun: DEFAULT_PER_RUN };
  const v = raw as any;
  const perRun = v?.perRun ?? DEFAULT_PER_RUN;
  if (v?.enabled !== true || !Number.isInteger(perRun) || perRun < 1) return { enabled: false, perRun: 0 };
  return { enabled: true, perRun: Math.min(MAX_PER_RUN, perRun) };
}

/** Blank state, US, still a prospect, and nobody at the business is already in a sequence. Alias: b. */
const eligible = sql`b.record_class='canonical' AND NULLIF(btrim(b.state),'') IS NULL
  AND upper(COALESCE(NULLIF(btrim(b.country),''),'US')) IN ('US','USA','UNITED STATES','UNITED STATES OF AMERICA')
  AND lower(COALESCE(b.status,'')) NOT IN ('customer','closed','inactive','merged') AND NOT COALESCE(b.do_not_visit,FALSE)
  AND NOT EXISTS(SELECT 1 FROM cr04_enrollment_intents i WHERE i.business_id=b.id
    AND i.preparation_state IN ('pending_validation','ready_held'))`;

export type StateSource = "saved_location" | "saved_zip" | "saved_address" | "contact_address" | "website_data" | "website_address";
export type StateLookupOutcome = "found" | "several_states" | "not_found" | "temporary_failure" | "not_needed";
export interface StateLookupResult { outcome: StateLookupOutcome; state?: string; source?: StateSource; pageUrl?: string; siteRead: boolean }

type Evidence = { state: string | null; postalCode: string | null };
const statesOf = (facts: Evidence[]) => new Set(facts.map(f => f.state ?? stateFromZip(f.postalCode)).filter((s): s is string => !!s));

async function savedFacts(businessId: number): Promise<StateLookupResult | null> {
  const [business] = rows(await db.execute(sql`SELECT postal_code FROM businesses WHERE id=${businessId}`));
  const locations = rows(await db.execute(sql`SELECT state,postal_code FROM business_locations WHERE business_id=${businessId}`));
  const addresses = await collectRetainedAddresses(businessId);
  const location = new Set(locations.map(l => usStateCode(l.state)).filter((s): s is string => !!s));
  const zip = statesOf([business, ...locations].map(r => ({ state: null, postalCode: r?.postal_code ?? null })));
  const address = statesOf(addresses.filter(a => a.source === "business_address"));
  // The business's own saved facts must all agree.
  const own = new Set([...location, ...zip, ...address]);
  if (own.size > 1) return { outcome: "several_states", siteRead: false };
  if (own.size === 1) {
    return { outcome: "found", state: [...own][0], siteRead: false,
      source: location.size ? "saved_location" : zip.size ? "saved_zip" : "saved_address" };
  }
  // Contacts of one company can work in different states, so disagreement here only means the website has to decide.
  const contacts = statesOf(addresses.filter(a => a.source !== "business_address"));
  return contacts.size === 1 ? { outcome: "found", state: [...contacts][0], source: "contact_address", siteRead: false } : null;
}

async function readWebsite(businessId: number, deps: WebsiteReadDeps): Promise<StateLookupResult> {
  const host = await readUsableWebsiteHost(businessId);
  if (!host) return { outcome: "not_found", siteRead: false };
  const identity = await loadBusinessIdentity(businessId);
  let siteRead = false, temporary = false;
  for (const [i, path] of PAGE_PATHS.entries()) {
    if (i > 0) await deps.sleep(PAGE_GAP_MS);
    const { result, failure } = await deps.fetchPage(`https://${host}${path}`);
    const failedForNow = result ? isTemporaryStatus(result.status) : TEMPORARY_FAILURES.has(failure!);
    temporary ||= failedForNow;
    // A home page that refuses or does not answer: do not knock on the other doors.
    if (i === 0 && (failedForNow || !result || result.status === 401 || result.status === 403)) break;
    if (!result?.ok) continue;
    siteRead = true;
    const html = result.body ?? "";
    const declared = statesOf(websiteAddresses(extractJsonLdOrganizations(html), identity, result.url));
    const printed = statesPrintedOnPage(html);
    const found = declared.size ? declared : printed;
    if (new Set([...declared, ...printed]).size > 1) return { outcome: "several_states", siteRead, pageUrl: result.url };
    if (found.size === 1) {
      return { outcome: "found", state: [...found][0], siteRead, pageUrl: result.url, source: declared.size ? "website_data" : "website_address" };
    }
  }
  return { outcome: temporary ? "temporary_failure" : "not_found", siteRead };
}

const realDeps: WebsiteReadDeps = {
  fetchPage: async url => (await import("./sdr/safe-fetch")).safeFetchDetailed(url, { timeoutMs: 10_000 }),
  sleep: ms => new Promise(done => setTimeout(done, ms)),
};

/** Looks up one business now and records what happened. */
export async function findBusinessState(businessId: number, deps: Partial<WebsiteReadDeps> = {}): Promise<StateLookupResult> {
  const [open] = rows(await db.execute(sql`SELECT b.id FROM businesses b WHERE b.id=${businessId} AND ${eligible}`));
  if (!open) return { outcome: "not_needed", siteRead: false };
  const result = await savedFacts(businessId) ?? await readWebsite(businessId, { ...realDeps, ...deps });
  return db.transaction(async tx => {
    let before: string | null = null;
    if (result.outcome === "found") {
      const [locked] = rows(await tx.execute(sql`SELECT state FROM businesses WHERE id=${businessId} FOR UPDATE`));
      before = locked?.state ?? null;
      const updated = rows(await tx.execute(sql`UPDATE businesses b SET state=${result.state!},updated_at=NOW()
        WHERE b.id=${businessId} AND ${eligible} RETURNING b.id`));
      // Someone filled it in, or put a contact in a sequence, while the website was being read.
      if (!updated.length) return { outcome: "not_needed" as const, siteRead: result.siteRead };
    }
    await tx.execute(sql`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details,before_state,after_state,actor_type,actor_id)
      VALUES('system:business-state-lookup',${AUDIT_ACTION},'business',${businessId},
        ${JSON.stringify(sanitizeAuditPayload({ outcome: result.outcome, source: result.source ?? null, pageUrl: result.pageUrl ?? null,
          ruleVersion: STATE_LOOKUP_RULE_VERSION }))}::jsonb,
        ${JSON.stringify({ state: before })}::jsonb,${JSON.stringify({ state: result.state ?? before })}::jsonb,'system','business-state-lookup')`);
    return result;
  });
}

/** Blank-state businesses with a linked contact who may be emailed, that were not looked up recently. */
async function selectDue(limit: number): Promise<number[]> {
  return db.transaction(async tx => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout='20s'`));
    return rows(await tx.execute(sql`WITH waiting AS MATERIALIZED (
        SELECT b.id FROM businesses b WHERE ${eligible}
          AND EXISTS(SELECT 1 FROM contacts c JOIN contact_business_link_decisions l ON l.contact_id=c.id AND l.business_id=b.id
              AND l.decision='verified' AND l.superseded_at IS NULL
            WHERE c.business_id=b.id AND c.archived_at IS NULL AND c.record_class='production'
              AND c.email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' AND NOT ${sql.raw(contactSuppressedSql("c"))}))
      SELECT w.id FROM waiting w
      CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE a.details->>'outcome'='temporary_failure') AS failures,
          count(*) FILTER (WHERE a.details->>'outcome'<>'temporary_failure') AS answers, max(a.created_at) AS tried
        FROM audit_logs a WHERE a.entity_type='business' AND a.entity_id=w.id AND a.action=${AUDIT_ACTION}
          AND a.details->>'ruleVersion'=${String(STATE_LOOKUP_RULE_VERSION)}
          AND a.created_at>NOW()-make_interval(days=>${RECHECK_DAYS})) memory
      WHERE memory.answers=0 AND memory.failures<${MAX_TEMPORARY_FAILURES}
        AND (memory.tried IS NULL OR memory.tried<=NOW()-make_interval(days=>${RETRY_DAYS}))
      ORDER BY memory.failures,w.id LIMIT ${limit}`)).map(r => Number(r.id));
  });
}

export interface StateLookupRun { ran: boolean; examined: number; found: number; failed: number; outcomes: Record<string, number>; stoppedBy?: string }

/** One bounded pass. Free, and never sends, enrolls or checks an email address. */
export async function runBusinessStateLookup(opts: { limit?: number } = {}, deps: Partial<WebsiteReadDeps> = {}): Promise<StateLookupRun> {
  const run: StateLookupRun = { ran: false, examined: 0, found: 0, failed: 0, outcomes: {} };
  const setting = parseStateLookupSetting(rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${STATE_LOOKUP_SETTING_KEY}`))[0]?.value);
  if (!setting.enabled) return run;
  run.ran = true;
  const queue = await selectDue(Math.min(setting.perRun, Math.max(1, opts.limit ?? setting.perRun)));
  const deadline = Date.now() + RUN_DEADLINE_MS;
  let unreachable = 0;
  const worker = async () => {
    while (queue.length > 0 && !run.stoppedBy) {
      if (Date.now() >= deadline) { run.stoppedBy = "time_limit"; return; }
      const businessId = queue.shift()!;
      run.examined++;
      try {
        const { outcome, siteRead } = await findBusinessState(businessId, deps);
        run.outcomes[outcome] = (run.outcomes[outcome] ?? 0) + 1;
        if (outcome === "found") run.found++;
        unreachable = outcome === "temporary_failure" && !siteRead ? unreachable + 1 : 0;
        if (unreachable >= STOP_AFTER_UNREACHABLE) run.stoppedBy = "many_sites_unreachable";
      } catch (error: any) {
        run.failed++;
        console.error(`[BusinessStateLookup] business ${businessId} failed:`, error?.cause?.code ?? error?.code ?? error?.name);
        if (run.failed >= 5) run.stoppedBy = "repeated_errors";
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return run;
}
