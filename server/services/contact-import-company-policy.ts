/**
 * Pure policy: which imported contacts belong to one company, judged only from what the import recorded.
 *
 * The large lead files were inserted without retained original rows, so the ordinary materializer (which needs
 * retained provider evidence) can never act on them. They do carry two company-level facts: the company's own
 * website and its name. This policy groups contacts by that website and accepts a group only when the facts
 * agree with each other. Everything it accepts is labelled as import-derived; it never claims that a provider
 * or registry independently verified the company, and it never grants permission to contact anyone.
 *
 * No database access, no provider call.
 */
import { createHash } from "node:crypto";

export const IMPORT_COMPANY_RULE = "imported_company_website_name_v1";
/** Lead files whose rows are company employees with company-level fields. */
export const IMPORT_COMPANY_LEAD_SOURCES = ["100k-lead-file", "43k-lead-file", "26k-brands", "cc-leads-june"] as const;
/** More office addresses than this means a chain or franchise, not one business. */
export const MAX_COMPANY_ADDRESSES = 5;
/** More people than this on one website means a national company or a shared site. */
export const MAX_COMPANY_CONTACTS = 200;

/** Hosts that many unrelated people or businesses share. Their subdomains are shared too. */
const SHARED_HOSTS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com", "outlook.com", "hotmail.com",
  "live.com", "msn.com", "aol.com", "aim.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "mail.com",
  "gmx.com", "zoho.com", "comcast.net", "att.net", "bellsouth.net", "sbcglobal.net", "verizon.net", "cox.net", "charter.net",
  "earthlink.net", "optonline.net", "frontier.com", "windstream.net", "juno.com", "netzero.net",
  "facebook.com", "fb.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "tiktok.com", "youtube.com",
  "pinterest.com", "yelp.com", "google.com", "goo.gl", "bit.ly", "linktr.ee", "waze.com", "tripadvisor.com",
  "opentable.com", "doordash.com", "ubereats.com", "grubhub.com", "etsy.com", "ebay.com", "amazon.com", "booksy.com",
  "vagaro.com", "mindbodyonline.com", "yellowpages.com", "bbb.org", "angi.com", "thumbtack.com", "zillow.com", "realtor.com",
]);
/** Website builders: a customer's subdomain is their own site, the bare host is not. */
const BUILDER_HOSTS = new Set([
  "wixsite.com", "wix.com", "squarespace.com", "square.site", "business.site", "weebly.com", "wordpress.com", "myshopify.com",
  "shopify.com", "godaddysites.com", "blogspot.com", "webflow.io", "site123.me", "webnode.com", "jimdo.com", "strikingly.com",
]);

const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL",
  indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA",
  michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC",
  "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "puerto rico": "PR",
  "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
const STATE_CODES = new Set(Object.values(STATES));

const text = (value: unknown) => String(value ?? "").trim();
const words = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, " ");

/** Two-letter code for any US state, or null. Unlike the shared identity helper this covers every state. */
export function usStateCode(value: unknown): string | null {
  const raw = words(value).replace(/\./g, "");
  if (!raw) return null;
  return STATES[raw] ?? (STATE_CODES.has(raw.toUpperCase()) ? raw.toUpperCase() : null);
}

/** Same result as the SQL function crm_identity_name(). */
export function companyIdentity(value: unknown): string {
  return text(value).normalize("NFKD").toLowerCase()
    .replace(/(?<![\p{L}\p{N}_])(incorporated|inc|limited|ltd|llc|llp|corp|corporation|company|co)(?![\p{L}\p{N}_])/gu, "")
    .replace(/[^a-z0-9]/g, "");
}

function host(value: string): string | null {
  const h = value.trim().replace(/^[a-zA-Z]+:\/\//, "").split(/[/?#]/, 1)[0].split(":", 1)[0]
    .replace(/^www\./i, "").replace(/\.$/, "").toLowerCase();
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(h) ? h : null;
}
export function isSharedHost(h: string): boolean {
  if (BUILDER_HOSTS.has(h)) return true;
  for (const shared of SHARED_HOSTS) if (h === shared || h.endsWith(`.${shared}`)) return true;
  return false;
}
/** The company's own website host, or null for blank, malformed and shared sites. */
export function companyWebsiteHost(value: unknown): string | null {
  const h = host(text(value));
  return h && !isSharedHost(h) ? h : null;
}
/** The company domain of an email, or null for personal mailboxes and malformed addresses. */
export function companyEmailHost(value: unknown): string | null {
  const parts = text(value).split("@");
  const h = parts.length === 2 && parts[0] ? host(parts[1]) : null;
  return h && !isSharedHost(h) ? h : null;
}

/** The website a contact's company is grouped under, or why there is none. */
export function contactCompanyDomain(contact: { website: unknown; email: unknown }):
  { domain: string; emailAgrees: boolean } | { domain: null; reason: string } {
  const site = companyWebsiteHost(contact.website), mail = companyEmailHost(contact.email);
  if (!site) return { domain: null, reason: text(contact.website) ? "website_is_shared_or_invalid" : "no_website" };
  if (!mail) return { domain: site, emailAgrees: false };
  if (site === mail || mail.endsWith(`.${site}`)) return { domain: site, emailAgrees: true };
  // shop.example.test with an example.test mailbox: the shorter host is the company.
  if (site.endsWith(`.${mail}`) && !BUILDER_HOSTS.has(mail)) return { domain: mail, emailAgrees: true };
  return { domain: null, reason: "email_and_website_disagree" };
}

export interface CompanyAddress { street: string | null; city: string; state: string; postalCode: string | null }
/**
 * Reads the company address text ("1 Main St, Austin, Texas, United States, 78701" or "1 Main St, Austin, TX 78701").
 * The contact's own city/state columns are deliberately not used: the import filled them with the person's location.
 */
export function parseCompanyAddress(value: unknown): CompanyAddress | null {
  const parts = text(value).split(",").map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 1; i--) {
    const m = parts[i].match(/^(.*?)\s*(\d{5})(?:-\d{4})?$/);
    const state = usStateCode(parts[i]) ?? (m ? usStateCode(m[1]) : null);
    if (!state) continue;
    // "New York, New York": the left one is the city.
    const city = parts[i - 1].replace(/\s+/g, " ");
    if (!/[a-z]/i.test(city) || /\d/.test(city)) return null;
    const after = parts.slice(i + 1).map((p) => p.match(/^(\d{5})(?:-\d{4})?$/)?.[1]).find(Boolean) ?? null;
    return { street: parts.slice(0, i - 1).join(", ") || null, city, state, postalCode: m?.[2] ?? after };
  }
  return null;
}
const addressKey = (a: CompanyAddress) => [a.street ?? "", a.city, a.state].join("|").toLowerCase().replace(/[^a-z0-9|]/g, "");
export const streetNumber = (street: unknown) => text(street).match(/^\s*(\d+)/)?.[1] ?? null;

export interface ImportedContactFacts {
  id: number;
  companyName: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  state: string | null;
  industry: string | null;
  vertical: string | null;
  leadSource: string | null;
  businessId: number | null;
  hasDecision: boolean;
}
export interface LabelCount { label: string; contacts: number }
export interface ImportedCompanyGroup {
  domain: string;
  companyName: string;
  identity: string;
  /** Imported, unassigned contacts that agree with the group. */
  contactIds: number[];
  /** Businesses that people with this company's website already belong to. */
  assignedBusinessIds: number[];
  address: CompanyAddress | null;
  /** States the people themselves are in; context for location checks, never written as the company's location. */
  peopleStates: string[];
  mainPhone: string | null;
  /** Labels exactly as imported. Evidence for industry assignment; never written as an accepted industry. */
  industryLabels: LabelCount[];
  verticalLabels: LabelCount[];
  leadSources: string[];
  reasons: string[];
  ready: boolean;
  snapshotHash: string;
}

const isImported = (c: ImportedContactFacts) => (IMPORT_COMPANY_LEAD_SOURCES as readonly string[]).includes(c.leadSource ?? "");
export const isAssignable = (c: ImportedContactFacts) => isImported(c) && c.businessId == null && !c.hasDecision;

function counts(values: Array<string | null>): LabelCount[] {
  const m = new Map<string, number>();
  for (const v of values) { const label = text(v); if (label) m.set(label, (m.get(label) ?? 0) + 1); }
  return [...m].map(([label, contacts]) => ({ label, contacts })).sort((a, b) => b.contacts - a.contacts || (a.label < b.label ? -1 : 1));
}

function nameResemblesDomain(identity: string, domain: string): boolean {
  const labels = domain.split(".");
  const site = labels.slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  if (identity.length < 3 || site.length < 3) return false;
  return site.includes(identity) || identity.includes(site) || (identity.length >= 6 && site.startsWith(identity.slice(0, 6)));
}

/** Judges every known contact on one website. `members` includes contacts from other sources, for conflicts only. */
export function evaluateImportedCompany(domain: string, members: ImportedContactFacts[]): ImportedCompanyGroup {
  const on = members.map((c) => ({ c, d: contactCompanyDomain(c), identity: companyIdentity(c.companyName) }))
    .filter((m) => m.d.domain === domain).sort((a, b) => a.c.id - b.c.id);
  const named = on.filter((m) => m.identity);
  const identities = new Set(named.map((m) => m.identity));
  const agreeing = named.filter((m) => isAssignable(m.c));
  const identity = agreeing[0]?.identity ?? "";
  const names = counts(agreeing.map((m) => m.c.companyName));
  const companyName = (names[0]?.label ?? "").replace(/\s+/g, " ");

  const addresses = new Map<string, CompanyAddress>();
  for (const m of named) { const a = parseCompanyAddress(m.c.address); if (a) addresses.set(addressKey(a), a); }
  const phones = new Map<string, number>();
  for (const m of named) {
    const digits = text(m.c.phone).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (digits.length === 10) phones.set(digits, (phones.get(digits) ?? 0) + 1);
  }
  // The import stored a mobile OR a corporate number. Only a number several colleagues share is the company's.
  const shared = [...phones].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);

  const reasons: string[] = [];
  if (!agreeing.length) reasons.push("no_company_name");
  if (identities.size > 1) reasons.push("several_company_names_on_website");
  if (host(companyName)) reasons.push("company_name_is_a_website");
  else if (companyName && identity.length < 3) reasons.push("company_name_too_short");
  if (agreeing.length && !named.some((m) => m.d.domain && m.d.emailAgrees) && !nameResemblesDomain(identity, domain))
    reasons.push("website_not_supported_by_email_or_name");
  if (addresses.size > MAX_COMPANY_ADDRESSES || on.length > MAX_COMPANY_CONTACTS) reasons.push("chain_or_national_company");

  const result = {
    domain, companyName, identity,
    contactIds: agreeing.map((m) => m.c.id),
    assignedBusinessIds: [...new Set(on.filter((m) => m.c.businessId != null).map((m) => m.c.businessId!))].sort((a, b) => a - b),
    address: addresses.size === 1 ? [...addresses.values()][0] : null,
    peopleStates: [...new Set(named.map((m) => usStateCode(m.c.state)).filter((s): s is string => !!s))].sort(),
    mainPhone: shared.length === 1 ? shared[0][0] : null,
    industryLabels: counts(agreeing.map((m) => m.c.industry)).slice(0, 10),
    verticalLabels: counts(agreeing.map((m) => m.c.vertical)).filter((l) => l.label.toLowerCase() !== "other").slice(0, 10),
    leadSources: [...new Set(agreeing.map((m) => m.c.leadSource!))].sort(),
    reasons, ready: reasons.length === 0,
  };
  return { ...result, snapshotHash: createHash("sha256").update(JSON.stringify([IMPORT_COMPANY_RULE, result])).digest("hex") };
}
