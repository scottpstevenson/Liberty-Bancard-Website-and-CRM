/**
 * Nationwide Serper matcher: which requests to send for one existing business, and whether a returned listing is
 * that business. Pure functions; no database, no network.
 *
 * This is separate from the South Florida matcher in serper-business-identity.ts on purpose: changing that matcher
 * means bumping SERPER_MATCHER_RULE_VERSION, which reopens every lookup it ever judged. This one has its own version.
 *
 * Acceptance always needs a compatible name AND something the listing itself returned (phone, street, ZIP or
 * city+state) that agrees with the business. The position of a result is never evidence, and the search text is never
 * used as if it were the listing's location.
 */
import { hostFromWebsite, isDirectoryOrGovernmentDomain } from "@shared/source-domain-provenance";
import { nameSimilarity, nameTokens, normalizeBusinessName, normalizeStateCode, US_STATE_CODES } from "./serper-business-identity";

/** Bump when a change here can alter an outcome; it reopens the lookups judged under the older value. */
export const NATIONWIDE_MATCHER_RULE_VERSION = 101;
export const NATIONWIDE_MAX_REQUESTS_PER_LOOKUP = 2;

/** Name overlap (0-1) needed when the listing agrees on phone or street / only on ZIP or city+state. */
const STRONG_EVIDENCE_NAME = 0.5;
const AREA_EVIDENCE_NAME = 0.66;
/** Same area but the listing shows a different street: only a near-identical name will do. */
const AREA_EVIDENCE_NAME_OTHER_STREET = 0.8;
/** Two candidates closer than this are indistinguishable (rank units, see rankOf). */
const AMBIGUITY_MARGIN = 100;

export interface NationwideLookupInput {
  businessName: string;
  streetAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  phone?: string | null;
}

// ── Inputs ───────────────────────────────────────────────────────────────────

/** Ten digits for a dialable US number, or null. Repeated-digit placeholders are not numbers. */
export function usPhoneDigits(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits) || /^(\d)\1{9}$/.test(digits)) return null;
  return digits;
}

/** A street that identifies a place: a house number followed by a name. PO boxes do not. */
export function isUsableStreet(value: string | null | undefined): boolean {
  const street = (value ?? "").trim();
  return /^\d+[a-z]?(-\d+)?\s+\S*[a-z0-9]/i.test(street) && !/\bp\.?\s*o\.?\s*box\b/i.test(street);
}

const zip5 = (value: string | null | undefined): string | null => {
  const m = /^\s*(\d{5})(?:-?\d{4})?\s*$/.exec(value ?? "");
  return m ? m[1] : null;
};
const STATE_NAMES = new Map(Object.entries(US_STATE_CODES).map(([name, code]) => [code, name]));
/** Lowercase code for one of the 50 states or DC; null for anything else, including foreign regions. */
export const usStateCode = (value: string | null | undefined): string | null => {
  const code = normalizeStateCode(value);
  return STATE_NAMES.has(code) ? code : null;
};
const titleCase = (s: string) => s.replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bOf\b/g, "of");
const cityKey = (value: string | null | undefined) =>
  (value ?? "").toLowerCase().replace(/\bsaint\b/g, "st").replace(/\bfort\b/g, "ft").replace(/\bmount\b/g, "mt").replace(/[^a-z]/g, "");

// ── Returned addresses ───────────────────────────────────────────────────────

export interface ParsedUsAddress { street: string | null; city: string | null; state: string | null; zip: string | null }

/** "street[, unit], City, ST 12345[, United States]". Only the text after the last comma can hold state and ZIP. */
export function parseUsAddress(address: unknown): ParsedUsAddress {
  const empty: ParsedUsAddress = { street: null, city: null, state: null, zip: null };
  if (typeof address !== "string") return empty;
  const parts = address.replace(/,?\s*(united states(?: of america)?|usa?|u\.s\.a?\.)\s*$/i, "")
    .split(",").map(p => p.trim()).filter(Boolean);
  if (parts.length < 2) return empty;
  const tail = /^([A-Za-z][A-Za-z .]*?)\s*(?:\b(\d{5})(?:-\d{4})?)?$/.exec(parts[parts.length - 1]);
  const state = tail ? usStateCode(tail[1]) : null;
  if (!state) return empty;
  const street = parts.length >= 3 ? parts.slice(0, -2).join(", ") : null;
  return { street, city: parts[parts.length - 2], state, zip: tail![2] ?? null };
}

const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", boulevard: "blvd", road: "rd", drive: "dr", lane: "ln", court: "ct", place: "pl",
  highway: "hwy", parkway: "pkwy", pky: "pkwy", circle: "cir", terrace: "ter", trail: "trl", square: "sq", plaza: "plz",
  expressway: "expy", freeway: "fwy", north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw",
  southeast: "se", southwest: "sw", first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", saint: "st",
};
const STREET_TYPES = new Set(["st", "ave", "blvd", "rd", "dr", "ln", "ct", "pl", "hwy", "pkwy", "cir", "ter", "trl", "sq", "plz", "expy", "fwy", "way"]);
const DIRECTIONS = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw"]);

function streetKey(value: string | null | undefined): { number: string; directions: string[]; name: string[] } | null {
  if (!isUsableStreet(value)) return null;
  const line = value!.toLowerCase().split(",")[0].replace(/\b(suite|ste|unit|apt|apartment|floor|fl|bldg|building|room|rm)\b.*$|#.*$/, "");
  const tokens = line.replace(/[^a-z0-9\s-]/g, "").split(/\s+/).filter(Boolean).map(t => STREET_WORDS[t] ?? t);
  const number = tokens.shift();
  if (!number) return null;
  const directions = tokens.filter(t => DIRECTIONS.has(t));
  const name = tokens.filter(t => !DIRECTIONS.has(t) && !STREET_TYPES.has(t));
  return { number, directions, name: name.length ? name : tokens };
}

/** Same house number and street name; a stated direction must not contradict. Unit and street type are ignored. */
export function sameStreet(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = streetKey(a), y = streetKey(b);
  if (!x || !y || x.number !== y.number || x.name.join(" ") !== y.name.join(" ")) return false;
  return !x.directions.length || !y.directions.length || x.directions.join() === y.directions.join();
}

// ── Requests ─────────────────────────────────────────────────────────────────

export interface NationwideRequest {
  strategy: "places_name_location" | "places_phone";
  endpoint: "/places";
  payload: { q: string; location: string; gl: "us"; hl: "en" };
}

/**
 * At most two Places requests: name with its location, then the phone. The second is sent only when the first did not
 * settle the business. An empty plan means the business must not be searched (a name alone, or a name with only a state
 * or only a city). There is no general web-search fallback.
 */
export function planNationwideRequests(input: NationwideLookupInput): NationwideRequest[] {
  const normalized = normalizeBusinessName(input.businessName);
  if ("invalid" in normalized) return [];
  const state = usStateCode(input.state), zip = zip5(input.postalCode), phone = usPhoneDigits(input.phone);
  const city = input.city?.trim() || null;
  const location = state ? `${titleCase(STATE_NAMES.get(state)!)}, United States` : "United States";
  const common = { location, gl: "us" as const, hl: "en" as const };
  const plan: NationwideRequest[] = [];
  if (zip || (city && state)) {
    const q = [normalized.normalized.slice(0, 120), city, state?.toUpperCase(), zip].filter(Boolean).join(" ");
    plan.push({ strategy: "places_name_location", endpoint: "/places", payload: { q, ...common } });
  }
  if (phone) {
    plan.push({ strategy: "places_phone", endpoint: "/places", payload: { q: `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`, ...common } });
  }
  return plan.slice(0, NATIONWIDE_MAX_REQUESTS_PER_LOOKUP);
}

// ── Websites ─────────────────────────────────────────────────────────────────

/**
 * Hosts many unrelated businesses share: ordering, booking, listing and site-builder platforms. A page there can be
 * genuine, but its domain is not the business's own, and the email finder would treat the platform's addresses as
 * belonging to the business. Kept with the evidence, never stored as the website.
 */
const SHARED_HOSTS: readonly string[] = [
  "business.site", "square.site", "squareup.com", "wixsite.com", "weebly.com", "weeblysite.com", "wordpress.com", "blogspot.com",
  "godaddysites.com", "myshopify.com", "webflow.io", "squarespace.com", "jimdosite.com", "carrd.co", "netlify.app", "github.io",
  "linktr.ee", "beacons.ai", "linkin.bio", "bit.ly", "goo.gl", "g.page", "youtube.com", "threads.net",
  "toasttab.com", "toast.site", "clover.com", "doordash.com", "ubereats.com", "grubhub.com", "seamless.com", "postmates.com", "chownow.com",
  "menufy.com", "slicelife.com", "beyondmenu.com", "eatstreet.com", "opentable.com", "resy.com",
  "booksy.com", "vagaro.com", "fresha.com", "styleseat.com", "glossgenius.com", "schedulicity.com", "setmore.com", "calendly.com",
  "mindbodyonline.com", "zocdoc.com", "healthgrades.com", "webmd.com", "vitals.com", "psychologytoday.com",
  "etsy.com", "ebay.com", "zillow.com", "realtor.com", "houzz.com", "porch.com", "care.com", "airbnb.com", "vrbo.com", "booking.com",
  "expedia.com", "hotels.com", "superpages.com", "yellowbook.com", "foursquare.com", "loc8nearme.com", "eventbrite.com",
];

function websiteOf(raw: unknown): { domain: string | null; rejected: string | null } {
  const host = hostFromWebsite(typeof raw === "string" ? raw : null);
  if (!host) return { domain: null, rejected: null };
  if (isDirectoryOrGovernmentDomain(host)) return { domain: null, rejected: `directory_or_government:${host}` };
  if (SHARED_HOSTS.some(h => host === h || host.endsWith(`.${h}`))) return { domain: null, rejected: `shared_host:${host}` };
  return { domain: host, rejected: null };
}

// ── Acceptance ───────────────────────────────────────────────────────────────

export type NationwideCorroboration = "phone" | "street" | "zip" | "city_state";

export interface NationwideListing {
  title: string;
  websiteDomain: string | null;
  /** Why a returned website was not taken, with its host; null when none was returned or it was taken. */
  websiteRejected: string | null;
  phone: string | null;
  /** The listing's own address text and its parts; null when the listing shows none. */
  address: (ParsedUsAddress & { full: string }) | null;
  category: string | null;
  rating: number | null;
  reviewCount: number | null;
  cid: string | null;
}

export type NationwideEvaluation =
  | { kind: "accepted"; listing: NationwideListing; corroboration: NationwideCorroboration[]; nameScore: number; reasons: null; branchesMerged: boolean }
  | { kind: "ambiguous" | "rejected" | "no_match"; listing: null; corroboration: null; nameScore: null; reasons: string | null; branchesMerged: false };

/** Words that say what a business does or is, not which one it is. */
const GENERIC_NAME_WORDS = new Set([
  "company", "co", "group", "service", "center", "centre", "shop", "store", "restaurant", "salon", "spa", "office", "studio",
  "dental", "medical", "auto", "law", "clinic", "market", "cafe", "bar", "grill", "repair", "cleaning", "construction", "consulting",
  "solution", "enterprise", "international", "american", "holding", "management", "property", "investment", "inc", "llc",
]);

function namesAgree(query: string, candidate: string, minimum: number, allowContained: "never" | "distinctive" | "two_words"): boolean {
  if (nameSimilarity(query, candidate) >= minimum) return true;
  if (allowContained === "never") return false;
  // "Cedar Dental" and "Cedar Dental Family Implants of Tulsa": the shorter name is wholly inside the longer one.
  const a = nameTokens(query, false), b = nameTokens(candidate, false);
  const [short, long] = a.size <= b.size ? [a, b] : [b, a];
  if (![...short].some(t => !GENERIC_NAME_WORDS.has(t)) || ![...short].every(t => long.has(t))) return false;
  return allowContained === "distinctive" || short.size >= 2;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const numeric = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

interface Judged {
  listing: NationwideListing;
  reason: string | null;
  corroboration: NationwideCorroboration[];
  nameScore: number;
  rank: number;
}

function judge(input: NationwideLookupInput, place: any): Judged {
  const full = text(place?.address);
  const parsed = parseUsAddress(full);
  const site = websiteOf(place?.website);
  const reviews = numeric(place?.ratingCount ?? place?.reviewsCount);
  const listing: NationwideListing = {
    title: text(place?.title) ?? text(place?.name) ?? "",
    websiteDomain: site.domain, websiteRejected: site.rejected,
    phone: usPhoneDigits(place?.phoneNumber ?? place?.phone),
    address: full ? { full, ...parsed } : null,
    category: text(place?.category)?.slice(0, 120) ?? null,
    rating: numeric(place?.rating), reviewCount: reviews === null ? null : Math.round(reviews),
    cid: place?.cid != null && String(place.cid).trim() ? String(place.cid).trim() : null,
  };
  const a = normalizeBusinessName(input.businessName), b = normalizeBusinessName(listing.title);
  const nameScore = "invalid" in a || "invalid" in b ? 0 : nameSimilarity(a.normalized, b.normalized);
  const state = usStateCode(input.state), zip = zip5(input.postalCode), phone = usPhoneDigits(input.phone);

  const corroboration: NationwideCorroboration[] = [];
  if (phone && listing.phone === phone) corroboration.push("phone");
  const areaAgrees = !!((zip && parsed.zip === zip) || (cityKey(input.city) && cityKey(input.city) === cityKey(parsed.city) && state && state === parsed.state));
  // A street number and name repeat across the country; they count only inside the business's own ZIP or city.
  if (areaAgrees && sameStreet(input.streetAddress, parsed.street)) corroboration.push("street");
  if (zip && parsed.zip === zip) corroboration.push("zip");
  if (state && state === parsed.state && cityKey(input.city) && cityKey(input.city) === cityKey(parsed.city)) corroboration.push("city_state");
  const has = (c: NationwideCorroboration) => corroboration.includes(c);
  const rank = (has("phone") ? 2000 : 0) + (has("street") ? 2000 : 0) + (has("zip") ? 500 : 0) + (has("city_state") ? 250 : 0) + Math.round(nameScore * 1000);

  const agree = (min: number, contained: "never" | "distinctive" | "two_words") =>
    !("invalid" in a) && !("invalid" in b) && namesAgree(a.normalized, b.normalized, min, contained);
  const reason = (): string | null => {
    if ("invalid" in b) return "listing_without_name";
    if (state && parsed.state && state !== parsed.state) return "state_conflict";
    if (has("phone")) return agree(STRONG_EVIDENCE_NAME, "distinctive") ? null : "phone_matches_other_name";
    if (has("street")) return agree(STRONG_EVIDENCE_NAME, "two_words") ? null : "street_matches_other_name";
    if (!corroboration.length) return nameScore < STRONG_EVIDENCE_NAME ? "name_mismatch" : "location_unconfirmed";
    if (zip && parsed.zip && zip !== parsed.zip) return "zip_conflict";
    const otherStreet = isUsableStreet(input.streetAddress) && isUsableStreet(parsed.street);
    return agree(otherStreet ? AREA_EVIDENCE_NAME_OTHER_STREET : AREA_EVIDENCE_NAME, "never") ? null : "name_mismatch";
  };
  return { listing, reason: reason(), corroboration, nameScore, rank };
}

/** Judge every returned listing. Order never matters; two equally supported, different businesses are never guessed between. */
export function evaluateNationwidePlaces(input: NationwideLookupInput, places: unknown): NationwideEvaluation {
  const negative = (kind: "ambiguous" | "rejected" | "no_match", reasons: string | null): NationwideEvaluation =>
    ({ kind, listing: null, corroboration: null, nameScore: null, reasons, branchesMerged: false });
  const list = Array.isArray(places) ? places : [];
  if (!list.length) return negative("no_match", null);

  const seen = new Set<string>();
  const judged = list.map(p => judge(input, p)).filter(j => {
    const key = j.listing.cid ?? JSON.stringify([j.listing.title.toLowerCase(), j.listing.address?.full ?? null, j.listing.phone]);
    return seen.has(key) ? false : (seen.add(key), true);
  });
  const accepted = judged.filter(j => !j.reason).sort((x, y) => y.rank - x.rank);
  if (!accepted.length) {
    const counts = new Map<string, number>();
    for (const j of judged) counts.set(j.reason!, (counts.get(j.reason!) ?? 0) + 1);
    return negative("rejected", [...counts].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k}:${n}`).join(","));
  }
  const best = accepted[0];
  const rivals = accepted.filter(j => best.rank - j.rank < AMBIGUITY_MARGIN);
  if (rivals.length > 1) {
    const domain = best.listing.websiteDomain;
    if (!domain || rivals.some(r => r.listing.websiteDomain !== domain)) return negative("ambiguous", `equal_candidates:${rivals.length}`);
    // Branches of one company: the website is certain, which branch this is is not.
    const category = rivals.every(r => r.listing.category === best.listing.category) ? best.listing.category : null;
    return {
      kind: "accepted", corroboration: best.corroboration, nameScore: best.nameScore, reasons: null, branchesMerged: true,
      listing: { ...best.listing, phone: null, address: null, category, rating: null, reviewCount: null, cid: null },
    };
  }
  return { kind: "accepted", listing: best.listing, corroboration: best.corroboration, nameScore: best.nameScore, reasons: null, branchesMerged: false };
}
