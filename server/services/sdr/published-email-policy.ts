/**
 * Published website email policy (pure: no database, no network).
 *
 * Decides which addresses published on a business's OWN website may be kept as evidence, and labels each one:
 *   business_inbox   - a shared inbox on the business's own domain (info@, sales@, office@, acme@acme...)
 *   named_person     - any other address on the business's own domain; treated as a person's
 *   provider_mailbox - a Gmail-type address the business publishes on its own site
 * Everything else is rejected with a reason: junk, placeholder, web designer, platform, unrelated domain.
 *
 * A label says what kind of address was published and where. It never says the address works or may be emailed:
 * validation, suppression and sending keep their own gates.
 *
 * Addresses that a site deliberately hides from collection (Cloudflare email protection, "info [at] ...") are left alone.
 */

/**
 * Bump when a change here, in page extraction or in page selection can turn "nothing found" into a find (or the reverse).
 * A website already checked under an older version is then checked once more. Version 1 threw business inboxes away.
 */
export const WEBSITE_EMAIL_CHECK_RULE_VERSION = 2;

export const PUBLISHED_EMAIL_KINDS = ["business_inbox", "named_person", "provider_mailbox"] as const;
export type PublishedEmailKind = (typeof PUBLISHED_EMAIL_KINDS)[number];
export const EMAIL_EVIDENCE_KINDS = ["mailto", "visible_text", "jsonld"] as const;
export type EmailEvidenceKind = (typeof EMAIL_EVIDENCE_KINDS)[number];
export type EmailRejection =
  | "not_an_address" | "junk_address" | "placeholder" | "platform" | "web_designer" | "unrelated_domain";

/** Mailbox providers a small business may use instead of its own domain. Shared with staged-email materialization. */
export const MAILBOX_PROVIDER_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "outlook.com", "hotmail.com", "live.com",
  "aol.com", "icloud.com", "me.com", "msn.com", "proton.me", "protonmail.com", "mail.com",
  "comcast.net", "att.net", "bellsouth.net", "sbcglobal.net", "verizon.net", "cox.net",
]);

const PLACEHOLDER_DOMAINS = new Set([
  "example.com", "example.org", "example.net", "email.com", "domain.com", "yourdomain.com", "yoursite.com", "mydomain.com",
  "mysite.com", "test.com", "placeholder.com", "company.com", "yourcompany.com", "website.com",
]);
const PLACEHOLDER_LOCALS = new Set([
  "name", "yourname", "your.name", "your-name", "user", "username", "email", "youremail", "your.email", "test", "example", "sample", "you",
  "firstname.lastname", "first.last", "firstname", "lastname",
]);
/** Stock example people: only a placeholder at a shared mailbox provider, never on the business's own domain. */
const PLACEHOLDER_PEOPLE = new Set(["johndoe", "john.doe", "janedoe", "jane.doe", "johnsmith123"]);

/** Site builders and shared hosts. A tenant owns only its exact host, never the platform's domain or another tenant's. */
const SHARED_SITE_HOSTS = [
  "business.site", "linktr.ee", "wixsite.com", "wordpress.com", "square.site", "squarespace.com", "weebly.com",
  "godaddysites.com", "myshopify.com", "github.io", "pages.dev", "netlify.app", "vercel.app", "webflow.io",
  "blogspot.com", "sites.google.com", "carrd.co", "strikingly.com", "jimdosite.com", "webnode.com", "ueniweb.com",
];
const PLATFORM_DOMAINS = [
  ...SHARED_SITE_HOSTS, "sentry.io", "wixpress.com", "wix.com", "godaddy.com", "w3.org", "schema.org", "googleapis.com",
  "google.com", "facebook.com", "instagram.com", "shopify.com", "webflow.com", "cloudflare.com", "mailchimp.com",
  "jquery.com", "bootstrapcdn.com", "jsdelivr.net", "gstatic.com",
];
const ASSET_TLDS = new Set([
  "png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "css", "js", "ico", "woff", "woff2", "ttf", "eot", "map", "pdf", "mp4", "webm",
]);
const JUNK_LOCALS = [
  "noreply", "no-reply", "no_reply", "donotreply", "do-not-reply", "postmaster", "webmaster", "hostmaster", "mailer-daemon",
  "abuse", "notifications", "bounce", "bounces", "unsubscribe", "privacy", "dmca", "gdpr", "copyright",
];

const PRIMARY_INBOX = [
  "info", "contact", "contacts", "contactus", "hello", "hi", "sales", "office", "mail", "inquiry", "inquiries", "enquiry",
  "enquiries", "general", "frontdesk", "reception", "help", "support", "service", "services", "team", "admin",
  "customerservice", "customercare", "customersupport", "clientservices", "guestservices",
];
const OTHER_INBOX = [
  "appointment", "appointments", "booking", "bookings", "schedule", "scheduling", "reservation", "reservations", "orders", "order",
  "billing", "accounts", "accounting", "accountspayable", "accountsreceivable", "payments", "invoices", "dispatch", "operations",
  "marketing", "events", "catering", "leasing", "rentals", "parts", "quotes", "quote", "estimates", "store", "shop",
  "manager", "management", "careers", "jobs", "hr", "press", "media", "newsletter", "concierge", "shipping", "returns", "wholesale",
];
const INBOX_WORDS = new Set([...PRIMARY_INBOX, ...OTHER_INBOX]);
const PRIMARY_INBOX_WORDS = new Set(PRIMARY_INBOX);

const ADDRESS = /^[a-z0-9_](?:[a-z0-9._%+'-]{0,62}[a-z0-9_])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const onAny = (host: string, domains: readonly string[]) => domains.some(d => host === d || host.endsWith(`.${d}`));
const bareHost = (value: string) => value.trim().toLowerCase().replace(/^www\./, "");

// Common two-label public suffixes where the registrable domain needs THREE labels ("example.co.uk", not "co.uk").
// Not a full public-suffix list; anything else falls back to the last two labels.
const TWO_LABEL_PUBLIC_SUFFIXES = new Set([
  "co.uk", "org.uk", "gov.uk", "ac.uk", "me.uk", "ltd.uk", "plc.uk", "net.uk", "sch.uk",
  "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp",
  "co.nz", "org.nz", "govt.nz", "ac.nz",
  "co.za", "org.za", "gov.za",
  "com.au", "net.au", "org.au", "edu.au", "gov.au",
  "com.br", "net.br", "org.br",
  "co.in", "net.in", "org.in", "gov.in", "co.il", "org.il",
  "com.mx", "com.sg", "com.hk", "co.kr", "com.cn", "com.tw",
  "com.ar", "com.co", "com.pe", "com.tr", "com.my", "com.ph", "com.vn",
]);

/** Best-effort registrable domain ("shop.example.co.uk" -> "example.co.uk"). Not a full public-suffix implementation. */
export function registrableDomain(rawDomain: string): string {
  const clean = rawDomain.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[\/?#]/)[0].toLowerCase();
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join(".");
  return TWO_LABEL_PUBLIC_SUFFIXES.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

/** The tenant's host when the site lives on a shared platform; there the registrable domain belongs to the platform. */
function ownsByExactHostOnly(host: string): boolean {
  return onAny(host, SHARED_SITE_HOSTS);
}
/** True when both hosts belong to the same site owner. */
export function isSameSiteDomain(host: string, siteHost: string): boolean {
  const h = bareHost(host), s = bareHost(siteHost);
  if (!h || !s) return false;
  if (h === s || h.endsWith(`.${s}`)) return true;
  return !ownsByExactHostOnly(s) && !ownsByExactHostOnly(h) && registrableDomain(h) === registrableDomain(s);
}

/** Hosts that are never one business's own website: mailbox providers and the bare domains of shared site builders. */
export const NON_BUSINESS_SITE_HOSTS: readonly string[] = [...new Set([...MAILBOX_PROVIDER_DOMAINS, ...PLATFORM_DOMAINS])];

const compact = (local: string) => local.toLowerCase().replace(/[^a-z]/g, "");
const firstWord = (local: string) => local.toLowerCase().split(/[._+\-]/)[0].replace(/\d+$/, "");

/** True for a shared inbox name (info, sales, office, front.desk, info.miami), false for anything that may be a person. */
export function isBusinessInboxLocal(local: string): boolean {
  return INBOX_WORDS.has(compact(local)) || INBOX_WORDS.has(firstWord(local));
}
function isPrimaryInboxLocal(local: string): boolean {
  return PRIMARY_INBOX_WORDS.has(compact(local)) || PRIMARY_INBOX_WORDS.has(firstWord(local));
}
const isSiteNamed = (local: string, host: string) => {
  const name = registrableDomain(host).split(".")[0].replace(/[^a-z0-9]/g, "");
  return name.length > 2 && local.replace(/[^a-z0-9]/g, "") === name;
};

/** Label for evidence recorded without page context (older callers). The address alone decides; never a validity claim. */
export function labelStoredEmail(email: string): PublishedEmailKind {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  if (MAILBOX_PROVIDER_DOMAINS.has(domain)) return "provider_mailbox";
  return isBusinessInboxLocal(local) || isSiteNamed(local, domain) ? "business_inbox" : "named_person";
}

// "Website built by X", "site by X", "designed / developed / powered by X". Plain "built by" or "created by" is not enough:
// a home builder or a jeweller says that about its own work.
const DESIGNER_CREDIT = /\b(?:(?:web\s?)?site(?:\s+\w+){0,2}|web\s?(?:design|development)|design(?:ed)?|develop(?:ed|ment)|powered)(?:\s*(?:&|and|,)\s*\w+)?\s+by\b[^.\n]{0,60}\n?[^.\n]{0,60}$/i;

export type EmailVerdict = { ok: true; kind: PublishedEmailKind } | { ok: false; reason: EmailRejection };

/** `context` is the text just before the address; it only matters for spotting a web designer's credit. */
export function classifyPublishedEmail(rawEmail: string, siteHost: string, context = ""): EmailVerdict {
  const email = rawEmail.toLowerCase();
  const no = (reason: EmailRejection): EmailVerdict => ({ ok: false, reason });
  if (email.length > 254 || email.includes("..") || !ADDRESS.test(email)) return no("not_an_address");
  const [local, domain] = email.split("@");
  if (ASSET_TLDS.has(domain.split(".").pop()!)) return no("not_an_address");
  if (JUNK_LOCALS.some(p => local === p || local.startsWith(`${p}.`) || local.startsWith(`${p}+`))
    || /^no-email-/.test(local) || /^[0-9a-f]{16,}$/.test(local)) return no("junk_address");
  if (PLACEHOLDER_DOMAINS.has(domain) || PLACEHOLDER_LOCALS.has(local) || /\.(internal|invalid|example|local|localhost)$/.test(domain)) {
    return no("placeholder");
  }
  const own = isSameSiteDomain(domain, siteHost);
  if (!own && onAny(domain, PLATFORM_DOMAINS)) return no("platform");
  if (own) return { ok: true, kind: isBusinessInboxLocal(local) || isSiteNamed(local, siteHost) ? "business_inbox" : "named_person" };
  if (!MAILBOX_PROVIDER_DOMAINS.has(domain)) return no("unrelated_domain");
  if (PLACEHOLDER_PEOPLE.has(local)) return no("placeholder");
  if (DESIGNER_CREDIT.test(context)) return no("web_designer");
  return { ok: true, kind: "provider_mailbox" };
}

export interface RawPublishedEmail { email: string; sourceUrl: string; evidenceKind: EmailEvidenceKind; context: string }
export interface PublishedEmail {
  email: string; kind: PublishedEmailKind; sourceUrl: string; evidenceKind: EmailEvidenceKind; confidence: number;
}

const ENTITIES: Record<string, string> = {
  amp: "&", commat: "@", period: ".", nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", hyphen: "-", dash: "-", lowbar: "_", num: "#",
};
const fromCode = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ");
/** The same standard entities a browser shows as plain text. */
function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (all, dec, hex, name) =>
    dec ? fromCode(Number(dec)) : hex ? fromCode(parseInt(hex, 16)) : ENTITIES[String(name).toLowerCase()] ?? all);
}
const percentDecode = (value: string) => { try { return decodeURIComponent(value); } catch { return value; } };

/** Page address without a fragment, and without a query that carries an address. */
export function cleanSourceUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const search = /@|%40/i.test(url.search) ? "" : url.search;
    return `${url.origin}${url.pathname}${search}`.slice(0, 500);
  } catch {
    return raw.split(/[?#]/)[0].slice(0, 500);
  }
}

const MARK = "\u0001";
const CONTEXT_CHARS = 160;
/** Every address a visitor could see or click on the page, with the text just before it. No acceptance decision here. */
export function extractPublishedEmails(html: string, sourceUrl: string): RawPublishedEmail[] {
  const text = decodeEntities(html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style|noscript|template)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<a\b[^>]*?\bhref\s*=\s*(?:"\s*mailto:([^"]*)"|'\s*mailto:([^']*)'|mailto:([^\s>]*))[^>]*>/gi,
      (_all, a, b, c) => ` ${MARK}${a ?? b ?? c ?? ""}${MARK} `)
    .replace(/<(?:br|\/?(?:p|div|li|ul|tr|td|h[1-6]|section|footer|header|address))\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " "));
  // The same text with the click targets blanked out, so both scans share one set of positions.
  const visible = text.replace(new RegExp(`${MARK}[^${MARK}]*${MARK}`, "g"), all => " ".repeat(all.length));
  const source = cleanSourceUrl(sourceUrl);
  const found = new Map<string, RawPublishedEmail>();
  const add = (raw: string, evidenceKind: EmailEvidenceKind, at: number) => {
    const email = raw.trim().toLowerCase().replace(/^[.'%+-]+/, "").replace(/\.+$/, "");
    if (!email.includes("@")) return;
    const prior = found.get(email);
    if (prior && !(evidenceKind === "mailto" && prior.evidenceKind !== "mailto")) return;
    const context = visible.slice(Math.max(0, at - CONTEXT_CHARS), at)
      .replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n");
    found.set(email, { email, sourceUrl: source, evidenceKind, context: prior?.context ?? context });
  };
  for (const m of text.matchAll(new RegExp(`${MARK}([^${MARK}]*)${MARK}`, "g"))) {
    for (const part of percentDecode(m[1].split("?")[0]).split(/[,;]/)) add(part, "mailto", m.index!);
  }
  for (const m of visible.matchAll(/(?<![a-z0-9._%+'-])[a-z0-9_][a-z0-9._%+'-]{0,63}@[a-z0-9.-]{1,253}\.[a-z]{2,24}(?![a-z0-9-])/gi)) {
    add(m[0], "visible_text", m.index!);
  }
  return [...found.values()];
}

const KIND_SCORE: Record<PublishedEmailKind, number> = { business_inbox: 80, named_person: 70, provider_mailbox: 60 };
/** Order of use, not proof of deliverability. */
function confidenceOf(email: string, kind: PublishedEmailKind, evidence: EmailEvidenceKind): number {
  const secondary = kind === "business_inbox" && !isPrimaryInboxLocal(email.split("@")[0]) ? 5 : 0;
  return KIND_SCORE[kind] - secondary + (evidence === "visible_text" ? 0 : 8);
}

/** Applies the policy to raw page evidence, keeps one row per address and returns the best `max`. */
export function selectPublishedEmails(raw: readonly RawPublishedEmail[], siteHost: string, max: number): PublishedEmail[] {
  const best = new Map<string, PublishedEmail>();
  const refused = new Set<string>();
  for (const r of raw) {
    const verdict = classifyPublishedEmail(r.email, siteHost, r.context);
    if (!verdict.ok) {
      // A designer's credit on one page rules the address out on every page.
      if (verdict.reason === "web_designer") refused.add(r.email);
      continue;
    }
    const confidence = confidenceOf(r.email, verdict.kind, r.evidenceKind);
    const prior = best.get(r.email);
    if (!prior || confidence > prior.confidence) {
      best.set(r.email, { email: r.email, kind: verdict.kind, sourceUrl: r.sourceUrl, evidenceKind: r.evidenceKind, confidence });
    }
  }
  return [...best.values()].filter(e => !refused.has(e.email))
    .sort((a, b) => b.confidence - a.confidence || a.email.localeCompare(b.email)).slice(0, Math.max(0, max));
}
