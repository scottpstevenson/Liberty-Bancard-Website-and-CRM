/**
 * Free website email check.
 *
 * Reads a canonical business's OWN website (any US state, any industry), keeps the addresses it publishes as labelled,
 * encrypted staged evidence, and remembers the result for good:
 *   - A finished check is final for that website and rule version. Time alone never reopens it; a changed website or a newer
 *     WEBSITE_EMAIL_CHECK_RULE_VERSION does.
 *   - A temporary failure (no answer, server error, unreadable contact page) is retried after RETRY_AFTER_DAYS, at most
 *     MAX_ATTEMPTS times in total.
 * It makes no paid request and creates no contact, link, enrollment or send. An address found here is NOT validated: the
 * existing staged-email materializer, suppression checks and validation decide what happens to it.
 *
 * The recurring tick is closed unless system_settings.free_website_email_check is {enabled:true, perRun:N>0}.
 */
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { sourceDomainSqlPatterns } from "@shared/source-domain-provenance";
import { contactSuppressedSql } from "../canonical-contact-suppression";
import { businessHasDbprLineageSql } from "../dbpr";
import { NON_BUSINESS_SITE_HOSTS, WEBSITE_EMAIL_CHECK_RULE_VERSION, isBusinessInboxLocal } from "../sdr/published-email-policy";
import { MAX_WEBSITE_PAGES, readPublishedWebsiteEmails, type WebsiteReadDeps } from "../sdr/contactpage-enrichment";
import { usStates } from "../sfp-national-scope";
import {
  completeFreeDiscoveryGeneration, createFreeDiscoveryGeneration, markDomainCrawled, recordFreeDiscoveryCandidate,
} from "./evidence-service";

export { MAX_WEBSITE_PAGES, WEBSITE_EMAIL_CHECK_RULE_VERSION };
export const WEBSITE_EMAIL_CHECK_SETTING_KEY = "free_website_email_check";
export const MAX_ATTEMPTS = 3;
export const MAX_PER_RUN = 200;
/** Wait after the first and second temporary failure. */
const RETRY_AFTER_DAYS = [1, 3];
const CLAIM_LEASE_MINUTES = 30;
const CONCURRENCY = 4;
const RUN_DEADLINE_MS = 10 * 60 * 1000;
/** This many sites in a row not answering means the problem is here, not there. */
const STOP_AFTER_UNREACHABLE = 10;
const STATEMENT_TIMEOUT = "60s";

const rows = (result: any): any[] => result?.rows ?? result ?? [];
const textList = (values: readonly string[]) => sql`ARRAY[${sql.join(values.map(v => sql`${v}`), sql`, `)}]::text[]`;

export interface WebsiteEmailCheckGate { enabled: boolean; perRun: number }
export function parseWebsiteEmailCheckGate(raw: unknown): WebsiteEmailCheckGate {
  const v = raw as any;
  if (v && v.enabled === true && Number.isInteger(v.perRun) && v.perRun > 0) return { enabled: true, perRun: Math.min(MAX_PER_RUN, v.perRun) };
  return { enabled: false, perRun: 0 };
}
export async function readWebsiteEmailCheckGate(): Promise<WebsiteEmailCheckGate> {
  const row = rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${WEBSITE_EMAIL_CHECK_SETTING_KEY}`))[0];
  return parseWebsiteEmailCheckGate(row?.value);
}

/** A contact that may be emailed, or staged evidence still on its way to becoming one. */
const holdsUsableEmail = sql`(EXISTS(SELECT 1 FROM contacts c WHERE c.business_id=s.id AND c.archived_at IS NULL
    AND c.email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' AND c.email !~* '(^no-email-|[.]internal$)'
    AND NOT ${sql.raw(contactSuppressedSql("c"))})
  OR EXISTS(SELECT 1 FROM free_discovery_candidates f LEFT JOIN free_discovery_materialization_outcomes o ON o.candidate_id=f.id
    WHERE f.business_id=s.id AND f.field='email' AND f.disposition IN ('staged','validation_admitted') AND o.candidate_id IS NULL))`;

/**
 * One state per business, evaluated top to bottom. Selection, the claim and the admin count all read this, so they cannot
 * disagree. `due` is the only state that may be read.
 */
function websiteStates(businessId: number | null) {
  const patterns = sourceDomainSqlPatterns();
  return sql`
  sites AS MATERIALIZED (
    SELECT b.*, crm_identity_domain(b.website_domain) AS domain, lower(btrim(b.website_domain)) AS host
      FROM businesses b WHERE ${businessId === null ? sql`b.record_class='canonical' AND NULLIF(btrim(b.website_domain),'') IS NOT NULL` : sql`b.id=${businessId}`}
  ), states AS (
    SELECT s.id, s.domain, s.host, s.state AS us_state, CASE
      WHEN s.record_class IS DISTINCT FROM 'canonical' THEN 'not_canonical'
      WHEN s.domain IS NULL THEN 'no_website'
      WHEN EXISTS(SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=s.id AND q.cleared_at IS NULL) THEN 'identity_quarantine'
      WHEN ${businessHasDbprLineageSql(sql`s.id`)} THEN 'state_registry_lineage'
      WHEN COALESCE(s.do_not_visit,FALSE) THEN 'do_not_visit'
      WHEN lower(COALESCE(s.status,'')) IN ('customer','closed','inactive','merged')
        OR EXISTS(SELECT 1 FROM contacts c WHERE c.business_id=s.id AND c.archived_at IS NULL
             AND (COALESCE(c.existing_merchant_customer,FALSE) OR lower(COALESCE(c.status,'')) IN ('customer','client','won')))
        OR EXISTS(SELECT 1 FROM deals d JOIN contacts o ON o.id=d.contact_id WHERE o.business_id=s.id
             AND lower(COALESCE(d.stage,'')) NOT IN ('lost','closed lost','disqualified')) THEN 'customer_or_closed'
      WHEN NULLIF(btrim(s.country),'') IS NOT NULL
        AND upper(btrim(s.country)) NOT IN ('US','USA','UNITED STATES','UNITED STATES OF AMERICA') THEN 'outside_us'
      -- Listing sites, social profiles, government sites, mailbox providers and values that are not a plain host.
      WHEN s.domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,24}$'
        OR s.domain <> regexp_replace(s.host,'^www[.]','')
        OR s.domain = ANY(${textList([...patterns.exact, ...NON_BUSINESS_SITE_HOSTS])})
        OR s.domain LIKE ANY(${textList([...patterns.like, "%.linktr.ee"])}) THEN 'website_not_usable'
      -- The page cannot say which of several businesses owns an address; the materializer would hold it anyway.
      WHEN EXISTS(SELECT 1 FROM businesses x WHERE x.record_class='canonical' AND x.id<>s.id
             AND crm_identity_domain(x.website_domain)=s.domain) THEN 'shared_website'
      WHEN w.status='claimed' AND w.claim_expires_at>now() THEN 'running'
      WHEN w.status='completed' AND w.rule_version>=${WEBSITE_EMAIL_CHECK_RULE_VERSION} THEN 'finished_'||w.outcome
      WHEN w.status='exhausted' AND w.rule_version>=${WEBSITE_EMAIL_CHECK_RULE_VERSION} THEN 'finished_exhausted'
      WHEN ${holdsUsableEmail} THEN 'has_email'
      WHEN w.status='retry' AND w.rule_version>=${WEBSITE_EMAIL_CHECK_RULE_VERSION} AND w.next_retry_at>now() THEN 'retry_waiting'
      WHEN w.status='claimed' THEN 'retry_waiting'
      ELSE 'due' END AS state,
      COALESCE(w.status='retry',FALSE) AS is_retry
      FROM sites s LEFT JOIN website_email_checks w ON w.business_id=s.id AND w.domain=s.domain
  )`;
}

/** States that say the website itself must not be read or cannot be tied to one business. */
const UNREAD_STATES = ["not_canonical", "no_website", "identity_quarantine", "state_registry_lineage", "do_not_visit", "customer_or_closed",
  "outside_us", "website_not_usable", "shared_website"] as const;

async function readStates<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return db.transaction(async tx => {
    await tx.execute(sql.raw(`SET LOCAL statement_timeout='${STATEMENT_TIMEOUT}'`));
    return rows(await tx.execute(query)) as T[];
  });
}

/** The business's own site when it may be read and belongs to this business alone; null otherwise. Applies the same exclusions. */
export async function readUsableWebsiteHost(businessId: number): Promise<string | null> {
  const [site] = await readStates<any>(sql`WITH ${websiteStates(businessId)} SELECT host, state FROM states`);
  return site && !UNREAD_STATES.includes(site.state) ? String(site.host) : null;
}

export async function selectWebsitesDueForCheck(opts: { limit: number }): Promise<Array<{ businessId: number; domain: string }>> {
  const limit = Math.max(1, Math.min(500, Math.floor(opts.limit)));
  const found = await readStates<any>(sql`WITH ${websiteStates(null)}
    SELECT id, domain FROM states WHERE state='due' ORDER BY is_retry DESC, id LIMIT ${limit}`);
  return found.map(r => ({ businessId: Number(r.id), domain: String(r.domain) }));
}

/** Sites this check finished with and found nothing on, whose business still has no usable address. `extraWhere` may use `keyed.id`. */
export async function selectWebsitesCheckedWithoutEmail(
  opts: { limit: number; extraWhere?: ReturnType<typeof sql> },
): Promise<Array<{ businessId: number; domain: string }>> {
  const limit = Math.max(1, Math.min(500, Math.floor(opts.limit)));
  const found = await readStates<any>(sql`WITH ${websiteStates(null)}
    SELECT keyed.id, keyed.domain FROM states keyed JOIN sites s ON s.id=keyed.id
     WHERE keyed.state='finished_no_email' AND NOT ${holdsUsableEmail} ${opts.extraWhere ? sql`AND ${opts.extraWhere}` : sql``}
     ORDER BY keyed.id LIMIT ${limit}`);
  return found.map(r => ({ businessId: Number(r.id), domain: String(r.domain) }));
}

export interface WebsiteEmailCheckResult {
  businessId: number;
  /** false when nothing was read; `reason` says why. */
  checked: boolean;
  reason?: string;
  outcome?: "emails_found" | "no_email" | "temporary_failure" | "site_unavailable";
  siteRead: boolean;
  emailsFound: number;
  /** New evidence rows; an address already held for this website is not staged again. */
  emailsStaged: number;
}

/** A worker that died keeps its attempt: the site waits like any other temporary failure, or is closed after the last one. */
export async function releaseExpiredWebsiteChecks(): Promise<number> {
  return rows(await db.execute(sql`UPDATE website_email_checks SET
      status=CASE WHEN attempts>=${MAX_ATTEMPTS} THEN 'exhausted' ELSE 'retry' END, outcome='temporary_failure',
      next_retry_at=CASE WHEN attempts>=${MAX_ATTEMPTS} THEN NULL ELSE now()+interval '1 day' END,
      claim_token=NULL, claim_expires_at=NULL, updated_at=now()
    WHERE status='claimed' AND claim_expires_at<=now() RETURNING business_id`)).length;
}

async function claim(businessId: number, domain: string, token: string): Promise<number | null> {
  const row = rows(await db.execute(sql`
    INSERT INTO website_email_checks AS w (business_id, domain, rule_version, status, attempts, claim_token, claim_expires_at, last_attempt_at)
    VALUES (${businessId}, ${domain}, ${WEBSITE_EMAIL_CHECK_RULE_VERSION}, 'claimed', 1, ${token}::uuid,
            now()+make_interval(mins=>${CLAIM_LEASE_MINUTES}), now())
    ON CONFLICT (business_id, domain) DO UPDATE SET status='claimed', claim_token=EXCLUDED.claim_token,
        claim_expires_at=EXCLUDED.claim_expires_at, last_attempt_at=now(), next_retry_at=NULL, updated_at=now(),
        attempts=CASE WHEN w.rule_version<EXCLUDED.rule_version THEN 1 ELSE w.attempts+1 END, rule_version=EXCLUDED.rule_version
      WHERE (w.status<>'claimed' OR w.claim_expires_at<=now())
        AND (w.rule_version<EXCLUDED.rule_version OR (w.status='retry' AND w.next_retry_at<=now() AND w.attempts<${MAX_ATTEMPTS}))
    RETURNING attempts`))[0];
  return row ? Number(row.attempts) : null;
}

async function finish(businessId: number, domain: string, token: string, attempts: number, r: {
  outcome: NonNullable<WebsiteEmailCheckResult["outcome"]>; found: number; staged: number; pages: unknown[]; generationId: string | null;
}): Promise<void> {
  const temporary = r.outcome === "temporary_failure";
  const status = !temporary ? "completed" : attempts >= MAX_ATTEMPTS ? "exhausted" : "retry";
  const waitDays = RETRY_AFTER_DAYS[Math.min(attempts, RETRY_AFTER_DAYS.length) - 1];
  await db.execute(sql`UPDATE website_email_checks SET status=${status}, outcome=${r.outcome}, emails_found=${r.found},
      emails_staged=${r.staged}, pages_read=${JSON.stringify(r.pages)}::jsonb, generation_id=${r.generationId}::uuid,
      next_retry_at=${status === "retry" ? sql`now()+make_interval(days=>${waitDays})` : sql`NULL`},
      completed_at=${status === "completed" ? sql`now()` : sql`NULL`}, claim_token=NULL, claim_expires_at=NULL, updated_at=now()
    WHERE business_id=${businessId} AND domain=${domain} AND claim_token=${token}::uuid AND status='claimed'`);
}

/** Pages on this same website that an earlier paid lookup already returned. Reading them again costs nothing. */
async function knownContactPages(businessId: number, domain: string): Promise<string[]> {
  const row = rows(await db.execute(sql`SELECT result_urls FROM serper_contact_page_lookups
    WHERE business_id=${businessId} AND domain=${domain} AND status='completed' AND jsonb_array_length(result_urls)>0
    ORDER BY created_at DESC LIMIT 1`))[0];
  if (!row) return [];
  const { chooseContactPages } = await import("../serper-contact-page-stage");
  return chooseContactPages(row.result_urls).map(page => page.url);
}

const candidateHash = (email: string) => createHash("sha256").update(`email\0${email}`).digest("hex");

/**
 * Checks one business now if it is due. Safe to call from any lane: memory, exclusions and the claim are applied here.
 * The recurring tick spends its limit only on businesses without a usable address. A lane that is already working on one
 * business passes `evenWithEmail`, because its own site may publish a better inbox than the imported address.
 */
export async function checkBusinessWebsiteForEmails(
  businessId: number, deps: Partial<WebsiteReadDeps> = {}, opts: { evenWithEmail?: boolean } = {},
): Promise<WebsiteEmailCheckResult> {
  const skipped = (reason: string): WebsiteEmailCheckResult =>
    ({ businessId, checked: false, reason, siteRead: false, emailsFound: 0, emailsStaged: 0 });
  const site = (await readStates<any>(sql`WITH ${websiteStates(businessId)} SELECT domain, host, state FROM states`))[0];
  if (!site) return skipped("not_canonical");
  if (site.state !== "due" && !(opts.evenWithEmail && site.state === "has_email")) {
    return skipped(site.state === "running" ? "running_elsewhere" : String(site.state).startsWith("finished_") ? "already_checked" : site.state);
  }
  const domain = String(site.domain);
  const token = randomUUID();
  const attempts = await claim(businessId, domain, token);
  if (attempts === null) return skipped("running_elsewhere");

  let pages: unknown[] = [];
  let generationId: string | null = null;
  try {
    const read = await readPublishedWebsiteEmails(String(site.host), { knownPages: await knownContactPages(businessId, domain) }, deps);
    pages = read.pages;
    const held = new Set(rows(await db.execute(sql`SELECT normalized_value_hash h FROM free_discovery_candidates
      WHERE business_id=${businessId} AND field='email' AND domain=${domain}`)).map(r => String(r.h)));
    const fresh = read.emails.filter(e => !held.has(candidateHash(e.email)));
    const inbox = read.emails.find(e => e.kind === "business_inbox" && isBusinessInboxLocal(e.email.split("@")[0]));
    if (fresh.length > 0 || read.siteRead) {
      generationId = (await createFreeDiscoveryGeneration({
        runKey: `website-email-check:${businessId}:${token}`, actorId: "free-website-email-check",
        reason: "free_website_email_check", purpose: "email_discovery",
      })).id;
      for (const e of fresh) {
        await recordFreeDiscoveryCandidate({
          generationId, subjectType: "business", businessId, domain, email: e.email, attributionScope: "role",
          source: e.evidenceKind === "jsonld" ? "jsonld" : "first_party_contact_page", confidence: e.confidence,
          emailKind: e.kind, evidenceKind: e.evidenceKind, sourceUrl: e.sourceUrl,
          // Contact-level discovery may reuse one shared inbox per site; several would read as "cannot tell which".
          refreshDomainCache: e === inbox,
        });
      }
      // Shared with contact-level discovery only when the site was really read and has no shared inbox.
      if (!inbox && read.outcome !== "temporary_failure") await markDomainCrawled(domain, generationId);
      await completeFreeDiscoveryGeneration(generationId);
    }
    await finish(businessId, domain, token, attempts, {
      outcome: read.outcome, found: read.emails.length, staged: fresh.length, pages, generationId,
    });
    return { businessId, checked: true, outcome: read.outcome, siteRead: read.siteRead, emailsFound: read.emails.length, emailsStaged: fresh.length };
  } catch (error) {
    // Our own failure, not the site's: keep the attempt, wait, and let the caller see it.
    await finish(businessId, domain, token, attempts, { outcome: "temporary_failure", found: 0, staged: 0, pages, generationId }).catch(() => {});
    throw error;
  }
}

export interface WebsiteEmailCheckRun {
  ran: boolean; reason?: string; examined: number; emailsStaged: number; failed: number;
  outcomes: Record<string, number>; stoppedBy?: string;
}

/** One bounded pass. Closed by default; free, and never sends or validates anything. */
export async function runWebsiteEmailCheckTick(
  opts: { limit?: number } = {}, deps: Partial<WebsiteReadDeps> = {},
): Promise<WebsiteEmailCheckRun> {
  const run: WebsiteEmailCheckRun = { ran: false, examined: 0, emailsStaged: 0, failed: 0, outcomes: {} };
  const gate = await readWebsiteEmailCheckGate();
  if (!gate.enabled) return { ...run, reason: "closed" };
  run.ran = true;
  await releaseExpiredWebsiteChecks();
  const queue = await selectWebsitesDueForCheck({ limit: Math.min(gate.perRun, Math.max(1, opts.limit ?? gate.perRun)) });
  const deadline = Date.now() + RUN_DEADLINE_MS;
  let unreachableInARow = 0;
  const worker = async () => {
    while (queue.length > 0 && !run.stoppedBy) {
      if (Date.now() >= deadline) { run.stoppedBy = "time_limit"; return; }
      const next = queue.shift()!;
      run.examined++;
      try {
        const r = await checkBusinessWebsiteForEmails(next.businessId, deps);
        const key = r.outcome ?? `skipped:${r.reason}`;
        run.outcomes[key] = (run.outcomes[key] ?? 0) + 1;
        run.emailsStaged += r.emailsStaged;
        unreachableInARow = r.outcome === "temporary_failure" && !r.siteRead ? unreachableInARow + 1 : 0;
        if (unreachableInARow >= STOP_AFTER_UNREACHABLE) run.stoppedBy = "many_sites_unreachable";
      } catch (error: any) {
        run.failed++;
        console.error(`[WebsiteEmailCheck] business ${next.businessId} failed:`, error?.cause?.code ?? error?.code ?? error?.name);
        if (run.failed >= 5) run.stoppedBy = "repeated_errors";
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return run;
}

export interface WebsiteEmailCheckOverview {
  gate: WebsiteEmailCheckGate; ruleVersion: number;
  businessesWithWebsite: number; dueNow: number; retryDueNow: number; retryWaiting: number; running: number;
  finished: { emailsFound: number; noEmail: number; siteUnavailable: number; exhausted: number };
  notEligible: Record<string, number>;
  byState: Array<{ state: string; due: number }>;
  /** Business-level addresses held as evidence, by label. Found, not validated. */
  emailsByKind: { business_inbox: number; named_person: number; provider_mailbox: number; unlabelled: number };
  expectedWork: { sites: number; minPages: number; maxPages: number; runsAtCurrentLimit: number | null; paidRequests: 0 };
}

/** Read-only: how many websites are waiting, why the others are not, and how much reading that is. */
export async function readWebsiteEmailCheckOverview(): Promise<WebsiteEmailCheckOverview> {
  const gate = await readWebsiteEmailCheckGate();
  const [groups, kinds] = [
    await readStates<any>(sql`WITH ${websiteStates(null)}
      SELECT state, CASE WHEN state='due' THEN upper(btrim(COALESCE(us_state,''))) END AS us_state, is_retry, count(*)::int n
        FROM states GROUP BY 1,2,3`),
    rows(await db.execute(sql`SELECT COALESCE(email_kind,'unlabelled') kind, count(*)::int n FROM free_discovery_candidates
      WHERE field='email' AND business_id IS NOT NULL GROUP BY 1`)),
  ];
  const total = (test: (r: any) => boolean) => groups.filter(test).reduce((n, r) => n + Number(r.n), 0);
  const inState = (state: string) => total(r => r.state === state);
  const counted = new Set(["due", "retry_waiting", "running"]);
  const notEligible: Record<string, number> = {};
  const byState = new Map<string, number>();
  for (const r of groups) {
    if (r.state === "due") {
      const code = usStates[r.us_state as keyof typeof usStates] ?? "unknown";
      byState.set(code, (byState.get(code) ?? 0) + Number(r.n));
    } else if (!counted.has(r.state) && !String(r.state).startsWith("finished_")) {
      notEligible[r.state] = (notEligible[r.state] ?? 0) + Number(r.n);
    }
  }
  const kind = (k: string) => Number(kinds.find(r => r.kind === k)?.n ?? 0);
  const due = inState("due");
  return {
    gate, ruleVersion: WEBSITE_EMAIL_CHECK_RULE_VERSION,
    businessesWithWebsite: total(() => true), dueNow: due, retryDueNow: total(r => r.state === "due" && r.is_retry),
    retryWaiting: inState("retry_waiting"), running: inState("running"),
    finished: {
      emailsFound: inState("finished_emails_found"), noEmail: inState("finished_no_email"),
      siteUnavailable: inState("finished_site_unavailable"), exhausted: inState("finished_exhausted"),
    },
    notEligible,
    byState: [...byState].map(([state, n]) => ({ state, due: n })).sort((a, b) => b.due - a.due || a.state.localeCompare(b.state)),
    emailsByKind: {
      business_inbox: kind("business_inbox"), named_person: kind("named_person"),
      provider_mailbox: kind("provider_mailbox"), unlabelled: kind("unlabelled"),
    },
    expectedWork: {
      sites: due, minPages: due, maxPages: due * MAX_WEBSITE_PAGES,
      runsAtCurrentLimit: gate.enabled ? Math.ceil(due / gate.perRun) : null, paidRequests: 0,
    },
  };
}
