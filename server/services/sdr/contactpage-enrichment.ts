import { db } from "../../db";
import { sdrMerchants, sdrMerchantContacts } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { isSafeFetchTarget } from "./url-safety";
import {
  classifyPublishedEmail, extractPublishedEmails, isBusinessInboxLocal, isSameSiteDomain, registrableDomain, selectPublishedEmails,
  cleanSourceUrl, type PublishedEmail, type RawPublishedEmail,
} from "./published-email-policy";
import { extractJsonLdEmails } from "./jsonld-enrichment";
import { safeFetchDetailed, type SafeFetchFailure, type SafeFetchOutcome } from "./safe-fetch";
export { registrableDomain };

const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const NON_OWNER_PREFIXES = ["noreply", "no-reply", "info", "support", "help", "admin", "contact",
  "hello", "hi", "sales", "team", "service", "donotreply", "notifications", "billing",
  "newsletter", "marketing", "webmaster", "postmaster"];

function isOwnerLikeEmail(email: string): boolean {
  const local = email.split("@")[0].toLowerCase();
  return !NON_OWNER_PREFIXES.some(p => local === p || local.startsWith(p + ".") || local.startsWith(p + "+"));
}

function extractEmailsFromHtml(html: string): string[] {
  const found = new Set<string>();
  const mailtoMatches = html.matchAll(/href=["']mailto:([^"'?\s]+)/gi);
  for (const m of mailtoMatches) {
    const email = m[1].trim().toLowerCase();
    if (email.includes("@") && isOwnerLikeEmail(email)) found.add(email);
  }
  const regexMatches = html.matchAll(EMAIL_REGEX);
  for (const m of regexMatches) {
    const email = m[0].toLowerCase();
    if (isOwnerLikeEmail(email)) found.add(email);
  }
  return Array.from(found);
}

async function fetchPageHtml(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; LibertyBancardBot/1.0)" },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

const CONTACT_PATHS = ["/contact", "/about", "/team", "/staff", "/contact-us", "/about-us"];
const RATE_LIMIT_MS = 500;

async function findEmailOnSite(baseUrl: string): Promise<string | null> {
  let base = baseUrl;
  if (!base.startsWith("http")) base = `https://${base}`;
  base = base.replace(/\/$/, "");

  for (const path of CONTACT_PATHS) {
    await new Promise(r => setTimeout(r, RATE_LIMIT_MS));
    const html = await fetchPageHtml(`${base}${path}`);
    if (!html) continue;
    const emails = extractEmailsFromHtml(html);
    if (emails.length > 0) return emails[0];
  }

  const homeHtml = await fetchPageHtml(base);
  if (homeHtml) {
    const emails = extractEmailsFromHtml(homeHtml);
    if (emails.length > 0) return emails[0];
  }

  return null;
}

export async function runContactPageEnrichment(merchantId: number): Promise<{ enriched: boolean; source: "contactpage" }> {
  const [merchant] = await db.select().from(sdrMerchants).where(eq(sdrMerchants.id, merchantId));
  if (!merchant?.website && !merchant?.domain) return { enriched: false, source: "contactpage" };

  const siteUrl = merchant.website || merchant.domain!;
  const normalizedUrl = siteUrl.startsWith("http") ? siteUrl : `https://${siteUrl}`;
  const safe = await isSafeFetchTarget(normalizedUrl);
  if (!safe) {
    console.info(`[ContactPage] Blocked unsafe URL for merchant ${merchantId}: ${siteUrl}`);
    return { enriched: false, source: "contactpage" };
  }
  const email = await findEmailOnSite(siteUrl);
  if (!email) return { enriched: false, source: "contactpage" };

  await db.insert(sdrMerchantContacts).values({
    merchantId,
    contactName: null,
    email,
    roleGuess: "owner",
    emailConfidence: 70,
    primaryContactFlag: false,
  } as any);

  return { enriched: true, source: "contactpage" };
}

export async function runContactPageEnrichmentBatch(limit = 50): Promise<{ processed: number; enriched: number }> {
  const merchants = await db
    .select({ id: sdrMerchants.id })
    .from(sdrMerchants)
    .where(
      and(
        sql`(${sdrMerchants.domain} IS NOT NULL OR ${sdrMerchants.website} IS NOT NULL)`,
        sql`${sdrMerchants.ownerEnrichmentStatus} = 'pending'`,
        sql`${sdrMerchants.doNotContactFlag} IS NOT TRUE`,
        sql`NOT EXISTS (SELECT 1 FROM sdr_merchant_contacts mc WHERE mc.merchant_id = ${sdrMerchants.id} AND mc.email IS NOT NULL)`,
      )
    )
    .limit(limit);

  let processed = 0;
  let enriched = 0;
  for (const m of merchants) {
    try {
      const res = await runContactPageEnrichment(m.id);
      processed++;
      if (res.enriched) enriched++;
      await new Promise(r => setTimeout(r, 500));
    } catch (err) {
      console.error(`[ContactPage] Error enriching merchant ${m.id}:`, err);
      processed++;
    }
  }
  console.log(`[ContactPage] Batch done: ${processed} processed, ${enriched} enriched`);
  return { processed, enriched };
}

export async function getOwnerEmailCoverage(): Promise<{
  totalMerchants: number;
  merchantsWithEmail: number;
  coveragePct: number;
}> {
  const [total] = await db
    .select({ count: sql<number>`count(*)` })
    .from(sdrMerchants);
  const [withEmail] = await db
    .select({ count: sql<number>`count(distinct merchant_id)` })
    .from(sdrMerchantContacts)
    .where(sql`email IS NOT NULL`);

  const totalMerchants = Number(total?.count || 0);
  const merchantsWithEmail = Number(withEmail?.count || 0);
  const coveragePct = totalMerchants > 0
    ? Math.round((merchantsWithEmail / totalMerchants) * 100)
    : 0;

  return { totalMerchants, merchantsWithEmail, coveragePct };
}

/** Home page, up to three pages a past lookup already found on this site, then the usual contact paths. */
export const MAX_WEBSITE_PAGES = 8;
export const MAX_EMAILS_PER_WEBSITE = 5;
const MAX_KNOWN_PAGES = 3;

export interface WebsitePageRead { url: string; status: number | null; failure: SafeFetchFailure | null; addresses: number }
export interface WebsiteEmailRead {
  /** temporary_failure: worth another try later. site_unavailable: refused or not a readable site; not worth repeating. */
  outcome: "emails_found" | "no_email" | "temporary_failure" | "site_unavailable";
  emails: PublishedEmail[];
  pages: WebsitePageRead[];
  /** At least one page of the site was actually read. */
  siteRead: boolean;
}
export interface WebsiteReadDeps {
  fetchPage: (url: string) => Promise<SafeFetchOutcome>;
  sleep: (ms: number) => Promise<void>;
}
const realReadDeps: WebsiteReadDeps = {
  fetchPage: url => safeFetchDetailed(url, { timeoutMs: 10_000 }),
  sleep: ms => new Promise(r => setTimeout(r, ms)),
};
export const TEMPORARY_FAILURES: ReadonlySet<SafeFetchFailure> = new Set(["timeout", "network_error", "unresolvable"]);
export const isTemporaryStatus = (status: number) => status >= 500 || status === 429 || status === 408;

/**
 * Reads one business's own website and returns the addresses it publishes, labelled and with their source page.
 * Bounded: a fixed list of pages, never arbitrary links; it stops once a contact page has answered and something was found,
 * and stops at the home page when the site refuses or does not answer. Reads only; it writes nothing.
 */
export async function readPublishedWebsiteEmails(
  websiteHost: string, opts: { knownPages?: readonly string[] } = {}, deps: Partial<WebsiteReadDeps> = {},
): Promise<WebsiteEmailRead> {
  const { fetchPage, sleep } = { ...realReadDeps, ...deps };
  let root: URL;
  try { root = new URL(/^https?:\/\//i.test(websiteHost) ? websiteHost : `https://${websiteHost}`); } catch {
    return { outcome: "site_unavailable", emails: [], pages: [], siteRead: false };
  }
  const known = (opts.knownPages ?? []).filter(page => {
    try { const u = new URL(page); return /^https?:$/.test(u.protocol) && isSameSiteDomain(u.hostname, root.hostname); } catch { return false; }
  }).slice(0, MAX_KNOWN_PAGES);
  const urls = [...new Set([root.origin, ...known, ...CONTACT_PATHS.map(p => root.origin + p)])].slice(0, MAX_WEBSITE_PAGES);

  const raw: RawPublishedEmail[] = [];
  const pages: WebsitePageRead[] = [];
  let siteRead = false, temporary = false;
  for (const [i, url] of urls.entries()) {
    if (i > 0) await sleep(RATE_LIMIT_MS);
    const { result, failure } = await fetchPage(url);
    const found = result?.ok
      ? [...extractJsonLdEmails(result.body ?? "", result.url), ...extractPublishedEmails(result.body ?? "", result.url)] : [];
    pages.push({ url: cleanSourceUrl(url), status: result?.status ?? null, failure: failure ?? null, addresses: found.length });
    raw.push(...found);
    if (result?.ok) siteRead = true;
    const failedForNow = result ? isTemporaryStatus(result.status) : TEMPORARY_FAILURES.has(failure!);
    if (failedForNow) temporary = true;
    if (i === 0 && (failedForNow || !result || result.status === 401 || result.status === 403)) break;
    if (i > 0 && result?.ok && selectPublishedEmails(raw, root.hostname, 1).length > 0) break;
  }
  const emails = selectPublishedEmails(raw, root.hostname, MAX_EMAILS_PER_WEBSITE);
  const outcome = emails.length > 0 ? "emails_found" : temporary ? "temporary_failure" : siteRead ? "no_email" : "site_unavailable";
  return { outcome, emails, pages, siteRead };
}

/**
 * Business-scoped contact-page enrichment for callers that only need the addresses (the free enrichment lane).
 * The durable path with memory, retries and source pages is free-discovery/website-email-check.ts.
 * Never writes sdr_merchant_contacts rows.
 */
export interface ContactPageBusinessResult {
  emailCount: number;
  enriched: boolean;
  /** Accepted addresses, best first: business inboxes, named people, then mailbox-provider addresses. */
  emails: string[];
  /** The same addresses with their type label and source page. */
  published: PublishedEmail[];
  /** true when the site was read, or refused for good; false when it should be tried again. */
  fetchCompleted: boolean;
}

export async function runContactPageBusinessEnrichment(
  businessId: number,
  domain: string,
  deps: Partial<WebsiteReadDeps> = {},
): Promise<ContactPageBusinessResult> {
  const read = await readPublishedWebsiteEmails(domain, {}, deps);
  const emails = read.emails.map(e => e.email);
  const fetchCompleted = read.siteRead || read.outcome !== "temporary_failure";
  console.log(`[ContactPage-Business] Business ${businessId}: emailCount=${emails.length}, outcome=${read.outcome}`);
  return { emailCount: emails.length, enriched: emails.length > 0, emails, published: read.emails, fetchCompleted };
}

/**
 * Shared first-party contact-page crawler — task #1977.
 *
 * Reused by contact-level email discovery (server/services/enrichment.ts)
 * when Serper's business/email search finds nothing. Deliberately separate
 * from findEmailOnSite()/runContactPageBusinessEnrichment() above: those
 * paths must keep their exact existing behavior (owner-only email policy for
 * sdr_merchants, count-only contract for the business lane). This function
 * returns raw candidate emails with evidence so callers apply their own
 * acceptance policy — see selectContactDiscoveryEmail() below for the
 * contact-discovery policy.
 *
 * Bounded by design: a fixed small path list (never arbitrary link
 * traversal), a hard per-crawl page cap, and an overall wall-clock deadline
 * so a slow or unresponsive site can never dominate a recurring batch.
 */
export interface ContactPageCrawlCandidate {
  email: string;
  sourceUrl: string;
  evidenceType: "mailto" | "visible_text";
}

export interface ContactPageCrawlResult {
  candidates: ContactPageCrawlCandidate[];
  /** true once the root-domain fetch completed (even with zero candidates); false on transport failure/SSRF block before any page was reachable. */
  fetchCompleted: boolean;
  pagesAttempted: number;
}

const CRAWL_MAX_PAGES = 4;
const CRAWL_PAGE_TIMEOUT_MS = 8_000;
const CRAWL_OVERALL_DEADLINE_MS = 20_000;
// Trimmed subset of CONTACT_PATHS above — bounded page count is the point,
// so we keep only the highest-yield paths rather than trying all six.
const PRIORITY_CRAWL_PATHS = ["/contact", "/contact-us", "/about", "/about-us"];

/**
 * Addresses a visitor can see or click on one page, minus junk, placeholders and platform addresses. This is NOT the
 * full acceptance policy: domain ownership is decided by classifyPublishedEmail() (business evidence) or
 * selectContactDiscoveryEmail() (contact-level discovery).
 */
export function extractCandidatesFromPage(html: string, sourceUrl: string): ContactPageCrawlCandidate[] {
  let host = "";
  try { host = new URL(sourceUrl).hostname; } catch { /* no host: nothing counts as the site's own domain */ }
  return extractPublishedEmails(html, sourceUrl).filter(raw => {
    const verdict = classifyPublishedEmail(raw.email, host, raw.context);
    return verdict.ok || verdict.reason === "unrelated_domain";
  }).map(raw => ({ email: raw.email, evidenceType: raw.evidenceKind as "mailto" | "visible_text", sourceUrl: raw.sourceUrl }));
}

export async function crawlFirstPartyContactEmails(
  domain: string,
  options?: { maxPages?: number; overallDeadlineMs?: number; pageTimeoutMs?: number }
): Promise<ContactPageCrawlResult> {
  const { safeFetch } = await import("./safe-fetch");

  const baseUrl = domain.startsWith("http") ? domain : `https://${domain}`;
  let baseUrlObj: URL;
  try {
    baseUrlObj = new URL(baseUrl);
  } catch {
    return { candidates: [], fetchCompleted: false, pagesAttempted: 0 };
  }

  const safe = await isSafeFetchTarget(baseUrl);
  if (!safe) {
    console.info(`[ContactPageCrawl] SSRF blocked domain: ${domain}`);
    // SSRF block is a valid skip, not a transient transport failure.
    return { candidates: [], fetchCompleted: true, pagesAttempted: 0 };
  }

  const maxPages = Math.max(1, options?.maxPages ?? CRAWL_MAX_PAGES);
  const pageTimeoutMs = options?.pageTimeoutMs ?? CRAWL_PAGE_TIMEOUT_MS;
  const deadlineAt = Date.now() + (options?.overallDeadlineMs ?? CRAWL_OVERALL_DEADLINE_MS);
  const urlsToTry = [baseUrl, ...PRIORITY_CRAWL_PATHS.map(p => baseUrlObj.origin + p)].slice(0, maxPages);

  const byEmail = new Map<string, ContactPageCrawlCandidate>();
  let rootFetchCompleted = false;
  let pagesAttempted = 0;

  for (const url of urlsToTry) {
    if (Date.now() >= deadlineAt) break;
    pagesAttempted++;
    try {
      const remaining = deadlineAt - Date.now();
      if (remaining <= 0) break;
      const resp = await safeFetch(url, { timeoutMs: Math.min(pageTimeoutMs, remaining) });
      if (url === baseUrl) rootFetchCompleted = resp !== null;
      if (resp?.ok) {
        const html = resp.body ?? "";
        for (const candidate of extractCandidatesFromPage(html, resp.url)) {
          const existing = byEmail.get(candidate.email);
          if (!existing || (candidate.evidenceType === "mailto" && existing.evidenceType !== "mailto")) {
            byEmail.set(candidate.email, candidate);
          }
        }
      }
      if (url !== baseUrl) await new Promise(r => setTimeout(r, RATE_LIMIT_MS));
    } catch {
      // non-fatal: proceed to next page within the deadline
    }
  }

  return { candidates: Array.from(byEmail.values()), fetchCompleted: rootFetchCompleted, pagesAttempted };
}

/**
 * Contact-discovery email acceptance/ranking policy — deliberately distinct
 * from isOwnerLikeEmail() above. This is used only by the new contact-level
 * discovery path in enrichment.ts and accepts common role inboxes
 * (info@/contact@/sales@/hello@/support@) that the legacy owner-only policy
 * rejects, because a role inbox is still a usable outreach address for a
 * contact record even though it's a poor "owner" guess for sdr_merchants.
 *
 * Deterministic ranking: mailto evidence and same-registrable-domain matches
 * outrank a visible-text or off-domain (e.g. free/hosted) address, but a
 * genuinely-present hosted address is still allowed at lower confidence
 * rather than discarded outright. A tie at the top score is reported as
 * ambiguous (no selection) rather than guessed.
 */
export interface ContactDiscoverySelection {
  email: string | null;
  sourceUrl: string | null;
  confidence: number;
  ambiguous: boolean;
}

export const CONTACT_DISCOVERY_ACCEPTED_PREFIXES = ["info", "contact", "sales", "hello", "support"];

/**
 * True for a role/shared inbox local-part (info@, sales@, etc) — the only
 * kind of address Task #1978's free-discovery domain cache is allowed to
 * reuse across contacts at the same business. Anything else (a person's
 * name, a numbered/ticket alias, etc) must stay scoped to the one contact it
 * was found for and never be cached or copied elsewhere (correction #4).
 */
export function isRoleInboxEmail(email: string): boolean {
  return isBusinessInboxLocal(email.split("@")[0] ?? "");
}
const FREE_HOSTED_EMAIL_DOMAINS = new Set([
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com", "icloud.com", "mail.com", "protonmail.com",
]);

/**
 * Hard eligibility gate — separate from ranking. An address is only ever
 * eligible for contact-discovery selection if it matches the crawled site's
 * own registrable domain, or is on an explicitly allowed free/hosted email
 * domain. Everything else (vendor attribution, embedded third-party scripts,
 * agency-footer addresses, legal-page boilerplate) is excluded outright,
 * regardless of mailto evidence or role-prefix — a mailto link or a
 * "sales@" prefix does not prove the address belongs to the crawled
 * business itself.
 */
function isEligibleContactDiscoveryCandidate(candidate: ContactPageCrawlCandidate, site: string): boolean {
  const candidateDomain = candidate.email.split("@")[1] || "";
  if (isSameSiteDomain(candidateDomain, site)) return true;
  if (FREE_HOSTED_EMAIL_DOMAINS.has(candidateDomain)) return true;
  return false;
}

function rankContactDiscoveryCandidate(candidate: ContactPageCrawlCandidate, siteRegistrable: string): number {
  let score = 0;
  if (candidate.evidenceType === "mailto") score += 50;
  const candidateDomain = candidate.email.split("@")[1] || "";
  if (registrableDomain(candidateDomain) === siteRegistrable) {
    score += 30;
  } else {
    // Only reachable for FREE_HOSTED_EMAIL_DOMAINS — off-domain,
    // non-hosted candidates are excluded before ranking by
    // isEligibleContactDiscoveryCandidate() and never reach this function.
    score += 5;
  }
  const local = candidate.email.split("@")[0].toLowerCase();
  if (CONTACT_DISCOVERY_ACCEPTED_PREFIXES.some(p => local === p || local.startsWith(p + "."))) {
    score += 10;
  }
  return score;
}

export function selectContactDiscoveryEmail(
  candidates: ContactPageCrawlCandidate[],
  domain: string
): ContactDiscoverySelection {
  // isJunkCandidateEmail() already ran during extraction; candidates here
  // are already role-inbox-friendly (info@/contact@/etc. are NOT filtered
  // out, unlike isOwnerLikeEmail()). Dedupe defensively by email.
  const byEmail = new Map<string, ContactPageCrawlCandidate>();
  for (const c of candidates) {
    if (!byEmail.has(c.email)) byEmail.set(c.email, c);
  }
  const siteRegistrable = registrableDomain(domain);

  // Hard eligibility gate BEFORE ranking: an off-domain, non-hosted address
  // (vendor attribution, embedded third-party script, agency-footer email,
  // legal boilerplate) is never selectable, even as the lone candidate on
  // the page and even with mailto evidence.
  const eligible = Array.from(byEmail.values())
    .filter(c => isEligibleContactDiscoveryCandidate(c, domain.replace(/^https?:\/\//i, "").split(/[/?#]/)[0]));

  if (eligible.length === 0) {
    return { email: null, sourceUrl: null, confidence: 0, ambiguous: false };
  }

  const ranked = eligible
    .map(c => ({ ...c, score: rankContactDiscoveryCandidate(c, siteRegistrable) }))
    .sort((a, b) => b.score - a.score || a.email.localeCompare(b.email));

  const topScore = ranked[0].score;
  const topTiedEmails = new Set(ranked.filter(c => c.score === topScore).map(c => c.email));
  if (topTiedEmails.size > 1) {
    return { email: null, sourceUrl: null, confidence: topScore, ambiguous: true };
  }

  return { email: ranked[0].email, sourceUrl: ranked[0].sourceUrl, confidence: topScore, ambiguous: false };
}
