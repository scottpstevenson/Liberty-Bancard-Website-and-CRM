import { SEO_ROUTE_DEFAULTS } from "./seo-routes";
import { STATIC_BLOG_SLUGS } from "./blog-slugs";
import { PUBLIC_INDUSTRIES } from "./public-industries";
import { LOCATION_HUB_PATHS, LOCATION_DETAIL_PATHS } from "./public-locations";
import { COMPARE_ENTRIES } from "./compare-content";

const PUBLIC_DYNAMIC_PATHS = new Set<string>([...STATIC_BLOG_SLUGS.map(slug => `/blog/${slug}`), ...PUBLIC_INDUSTRIES.map(row => `/industries/${row.slug}`), ...LOCATION_HUB_PATHS, ...LOCATION_DETAIL_PATHS, ...Object.keys(COMPARE_ENTRIES).map(slug => `/compare/${slug}`)]);

const CAMPAIGN_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;
const GOOGLE_ADS_NUMERIC_ID = /^[0-9]{1,24}$/;
const GOOGLE_CLICK_ID = /^[A-Za-z0-9_-]{1,500}$/;
// Meta fills campaign, ad set and ad IDs in as 14 to 24 digits. Shorter runs stay out: they could be a phone number.
const META_ADS_NUMERIC_ID = /^[0-9]{14,24}$/;
const META_SOURCES = new Set(["meta", "facebook", "fb", "instagram", "ig"]);

/** A campaign value from a link. A bare number is kept only where that ad platform puts its own campaign and ad IDs. */
export function campaignLinkValue(key: string, value: unknown, source: unknown, medium: unknown): string | undefined {
  const idField = key === "utm_campaign" || key === "utm_content" || key === "utm_term" || key === "utm_id";
  if (idField && typeof source === "string" && META_SOURCES.has(source.toLowerCase()) && typeof value === "string" && META_ADS_NUMERIC_ID.test(value)) return value;
  return safeCampaignValue(value, source === "google" && medium === "cpc" && idField && key !== "utm_term");
}

/** A plain in-page anchor such as #inquiry. Anything carrying a value, a digit or a token is not one. */
export function isPlainAnchor(hash = ""): boolean {
  return hash === "" || (hash.length <= 41 && /^#[a-z]+(?:-[a-z]+)*$/.test(hash));
}
// Campaigns use machine-readable labels; free text, addresses, tokens and arbitrary queries are not attribution.
export function safeCampaignValue(value: unknown, allowGoogleAdsId = false): string | undefined {
  if (allowGoogleAdsId && typeof value === "string" && GOOGLE_ADS_NUMERIC_ID.test(value)) return value;
  return typeof value === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9_.+ -]{0,119}$/.test(value) &&
    (!/\d{7,}/.test(value) || /^(?:gads|campaign|ad|ag|kw)_[0-9]{4,24}$/.test(value))
    ? value
    : undefined;
}

export function publicTrackingContext(
  pathname: string,
  search = "",
  origin = "https://libertybancard.com",
  includeGoogleClickId = false,
) {
  const safePath = pathname;
  const route = SEO_ROUTE_DEFAULTS[safePath] ?? (PUBLIC_DYNAMIC_PATHS.has(safePath) ? { title: "Payment Processing | Liberty Bancard", noindex: false } : null);
  if (
    !route ||
    route.noindex ||
    /^\/(?:dashboard|mobile|api|sales|merchant-application|statement-upload|proposal)(?:\/|$)/.test(
      pathname,
    )
  )
    return null;
  const params = new URLSearchParams(search),
    clean = new URLSearchParams();
  const isGoogleAds = params.get("utm_source") === "google" && params.get("utm_medium") === "cpc";
  for (const key of CAMPAIGN_KEYS) {
    const value = campaignLinkValue(key, params.get(key), params.get("utm_source"), params.get("utm_medium"));
    if (value) clean.set(key, value);
  }
  const campaignId = clean.get("utm_campaign");
  if (isGoogleAds && campaignId && GOOGLE_ADS_NUMERIC_ID.test(campaignId)) clean.set("utm_id", campaignId);
  if (includeGoogleClickId) {
    for (const key of ["gclid", "gbraid", "wbraid"]) {
      const value = params.get(key);
      if (value && GOOGLE_CLICK_ID.test(value)) clean.set(key, value);
    }
  }
  return {
    page_path: safePath,
    page_title: route.title,
    page_location: origin + safePath + (clean.size ? `?${clean}` : ""),
  };
}

export function safeReferrer(value: string): string {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.origin + "/" : "";
  } catch {
    return "";
  }
}
