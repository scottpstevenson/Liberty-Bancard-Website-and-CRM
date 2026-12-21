import { discoverySource } from "@shared/discovery-source";
import { awaitingPolicy, blocked, defaultMeasurement } from "./measurement-mode";
import { adsMeasurementKey } from "./ads-measurement-consent";
import { publicTrackingContext, safeCampaignValue } from "@shared/public-tracking-context";

const UTM_STORAGE_KEY = "lb_utm_params";
const LANDING_PAGE_KEY = "lb_landing_page";
const CLICK_IDS_KEY = "lb_click_ids";
const BOOKING_TRACKING_ID_KEY = "lb_booking_tracking_id";
const CAMPAIGN_FIELDS = [
  ["utm_source", "utmSource"],
  ["utm_medium", "utmMedium"],
  ["utm_campaign", "utmCampaign"],
  ["utm_content", "utmContent"],
  ["utm_term", "utmTerm"],
] as const;

export interface UTMParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  landingPage?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  adsMeasurementConsent?: boolean;
  adsMeasurementVersion?: string;
  adsMeasurementKey?: string;
  gclidPresent?: boolean;
  fbclidPresent?: boolean;
  msclkidPresent?: boolean;
}

function consent() {
  if (blocked()) return { analytics: false, marketing: false, adsMeasurement: false };
  if (defaultMeasurement()) return { analytics: true, marketing: true, adsWebsiteMeasurement:true, adsMeasurement: false };
  try { if (!["all", "custom"].includes(localStorage.getItem("lb_cookie_consent") || "")) return { analytics:false, marketing:false, adsMeasurement:false }; const p = JSON.parse(localStorage.getItem("lb_cookie_prefs") || "{}"); return { analytics: p.analytics === true, marketing: p.marketing === true, adsWebsiteMeasurement:p.adsWebsiteMeasurement === true, adsMeasurement: p.adsMeasurement === true }; }
  catch { return { analytics: false, marketing: false, adsMeasurement: false }; }
}
function read(key: string) { try { return sessionStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string) { try { sessionStorage.setItem(key, value); } catch { /* Storage restrictions never break intake. */ } }
function remove(key: string) { try { sessionStorage.removeItem(key); } catch { /* Best effort. */ } }
const FIRST_TOUCH_KEY = "lb_first_utm_params";

function readCampaignFields(get: (query: string, field: string) => unknown): UTMParams {
  const isGoogleAds = get("utm_source", "utmSource") === "google" && get("utm_medium", "utmMedium") === "cpc";
  const fields: UTMParams = {};
  for (const [query, field] of CAMPAIGN_FIELDS) {
    const value = safeCampaignValue(get(query, field), isGoogleAds && (field === "utmCampaign" || field === "utmContent"));
    if (value) fields[field] = value;
  }
  return fields;
}

function externalHost() {
  try {
    const ref = new URL(document.referrer);
    if (/^https?:$/.test(ref.protocol) && ref.hostname !== window.location.hostname) return ref.hostname;
  } catch { /* No usable referrer. */ }
  return "";
}

export function captureUTMParams(): void {
  const allowed = consent();
  if (!allowed.analytics && !allowed.marketing) {
    // A fresh document mounts before regional policy resolves. Leave session data
    // untouched and inaccessible until a decision. An explicit refusal clears now.
    try {
      if (awaitingPolicy() && localStorage.getItem("lb_cookie_consent") === null &&
          localStorage.getItem("lb_cookie_prefs") === null) return;
    } catch { /* Unavailable preferences fail closed. */ }
    clearUTMParams();
    return;
  }
  if (!allowed.analytics) remove("lb_intake_session");
  if (!allowed.marketing) remove(CLICK_IDS_KEY);
  if (!publicTrackingContext(window.location.pathname)) return;
  if (allowed.analytics && !read("lb_intake_session") && globalThis.crypto?.randomUUID)
    write("lb_intake_session", globalThis.crypto.randomUUID());
  if (read("lb_intake_referrer") === null) write("lb_intake_referrer", externalHost());
  const params = new URLSearchParams(window.location.search);
  const touch = readCampaignFields((query) => params.get(query));
  if (touch.utmSource || (!read(UTM_STORAGE_KEY) && Object.keys(touch).length)) {
    write(UTM_STORAGE_KEY, JSON.stringify(touch));
    if (touch.utmSource && !read(FIRST_TOUCH_KEY)) write(FIRST_TOUCH_KEY, JSON.stringify(touch));
  }
  if (!read(LANDING_PAGE_KEY)) write(LANDING_PAGE_KEY, window.location.pathname);
  if (!allowed.marketing) { remove(CLICK_IDS_KEY); return; }
  // Keep only presence across navigation unless offline sharing is separately enabled.
  const valid = (key:string) => /^[A-Za-z0-9_-]{1,500}$/.test(params.get(key) || "");
  const google = ["gclid","gbraid","wbraid"].filter(valid);
  const googleAllowed = allowed.adsWebsiteMeasurement || allowed.adsMeasurement;
  const ids:Record<string,string|boolean> = {};
  if (googleAllowed && google.length) {
    ids.gclidPresent = true;
    if (allowed.adsMeasurement) for (const key of google) ids[key] = params.get(key)!;
  } else if (valid("fbclid")) ids.fbclidPresent = true;
  else if (valid("msclkid")) ids.msclkidPresent = true;
  else {
    try {
      const previous = JSON.parse(read(CLICK_IDS_KEY) || "{}");
      if (googleAllowed && previous.gclidPresent === true) ids.gclidPresent = true;
      if (allowed.adsMeasurement) for (const key of ["gclid","gbraid","wbraid"])
        if (typeof previous[key] === "string" && /^[A-Za-z0-9_-]{1,500}$/.test(previous[key])) ids[key]=previous[key];
      if (previous.fbclidPresent === true) ids.fbclidPresent = true;
      if (previous.msclkidPresent === true) ids.msclkidPresent = true;
    } catch { /* Discard malformed storage. */ }
  }
  if (Object.keys(ids).length) write(CLICK_IDS_KEY, JSON.stringify(ids));
  else remove(CLICK_IDS_KEY);
}

export function getStoredUTMParams(): UTMParams {
  captureUTMParams();
  const allowed = consent();
  if (!allowed.analytics && !allowed.marketing) return {};
  try {
    const stored = JSON.parse(read(UTM_STORAGE_KEY) || "{}");
    const params = readCampaignFields((_, field) => stored[field]);
    const landing = read(LANDING_PAGE_KEY); if (landing && publicTrackingContext(landing)) params.landingPage = landing;
    if (allowed.marketing) {
      const ids = JSON.parse(read(CLICK_IDS_KEY) || "{}");
      if (allowed.adsMeasurement) for(const key of ["gclid","gbraid","wbraid"] as const)if(typeof ids[key]==="string"&&/^[A-Za-z0-9_-]{1,500}$/.test(ids[key]))params[key]=ids[key];
      if (ids.gclidPresent === true) params.gclidPresent = true;
      if (ids.fbclidPresent === true) params.fbclidPresent = true;
      if (ids.msclkidPresent === true) params.msclkidPresent = true;
    }
    if(allowed.marketing && allowed.adsMeasurement && (params.gclid||params.gbraid||params.wbraid)){const key=adsMeasurementKey();if(key){params.adsMeasurementConsent=true;params.adsMeasurementVersion="ads-measurement-v1";params.adsMeasurementKey=key;}}
    return params;
  } catch { return {}; }
}

export function getFirstTouchUTMParams(): UTMParams {
  if (!consent().analytics && !consent().marketing) return {};
  try { const raw = JSON.parse(read(FIRST_TOUCH_KEY) || "{}"); return readCampaignFields((_, field) => raw[field]); } catch { return {}; }
}

export function clearUTMParams(): void {
  for (const key of [UTM_STORAGE_KEY, FIRST_TOUCH_KEY, LANDING_PAGE_KEY, CLICK_IDS_KEY, "lb_intake_session", "lb_intake_referrer"]) remove(key);
}

/**
 * Returns or generates a stable bookingTrackingId for this session.
 * Stored in sessionStorage so it persists across page navigations but
 * resets on new sessions.
 */
export function getOrCreateBookingTrackingId(): string {
  try {
    const existing = sessionStorage.getItem(BOOKING_TRACKING_ID_KEY);
    if (existing) return existing;
    const id = `btk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(BOOKING_TRACKING_ID_KEY, id);
    return id;
  } catch {
    return `btk_${Date.now()}`;
  }
}

export interface BookingUrlContext {
  ctaLocation?: string;
}

/**
 * Builds an attributed booking URL by appending safe tracking params
 * (bookingTrackingId + UTM) to the base GHL booking URL.
 * Never includes raw PII (phone, email, contactId).
 */
export function buildAttributedBookingUrl(baseUrl: string, context: BookingUrlContext = {}): string {
  try {
    const url = new URL(baseUrl);
    const utm = getStoredUTMParams();
    const bookingTrackingId = getOrCreateBookingTrackingId();

    url.searchParams.set("btk", bookingTrackingId);
    if (utm.utmSource) url.searchParams.set("utm_source", utm.utmSource);
    if (utm.utmMedium) url.searchParams.set("utm_medium", utm.utmMedium);
    if (utm.utmCampaign) url.searchParams.set("utm_campaign", utm.utmCampaign);
    if (utm.utmContent) url.searchParams.set("utm_content", utm.utmContent);
    if (utm.utmTerm) url.searchParams.set("utm_term", utm.utmTerm);
    if (utm.gclid) url.searchParams.set("gclid", utm.gclid);
    if (utm.landingPage) url.searchParams.set("landing_page", utm.landingPage);
    if (context.ctaLocation) url.searchParams.set("cta_loc", context.ctaLocation);

    return url.toString();
  } catch {
    return baseUrl;
  }
}

export function intakeVisitHeaders(answer?: string): Record<string,string> {
  const reported = discoverySource(answer);
  const headers: Record<string,string> = reported ? { "X-Liberty-Reported-Source": reported } : {};
  try {
    const current = getStoredUTMParams();
    const allowed = consent();
    if (!allowed.analytics && !allowed.marketing) return { ...headers, "X-Liberty-Visit-State":"off" };
    const first = getFirstTouchUTMParams();
    // If storage is unavailable, use only the current approved public route.
    const storageMissing = !read(LANDING_PAGE_KEY);
    const here = storageMissing && publicTrackingContext(window.location.pathname);
    const query = new URLSearchParams(here ? window.location.search : "");
    const latest = here ? readCampaignFields(key => query.get(key)) : current;
    const click = (key: string) => allowed.marketing && /^[A-Za-z0-9_-]{1,500}$/.test(query.get(key) || "");
    return { ...headers, "X-Liberty-Visit": encodeURIComponent(JSON.stringify({
      consent: true, session: allowed.analytics ? read("lb_intake_session") : null,
      landing: current.landingPage || (here ? window.location.pathname : undefined), storageMissing,
      referrer: read("lb_intake_referrer") ?? (here ? externalHost() : undefined),
      source: first.utmSource ?? latest.utmSource,
      medium: first.utmSource ? first.utmMedium : latest.utmMedium,
      campaign: first.utmSource ? first.utmCampaign : latest.utmCampaign,
      latestSource: latest.utmSource, latestMedium: latest.utmMedium, latestCampaign: latest.utmCampaign,
      googleClick: Boolean(current.gclidPresent || current.gbraid || current.wbraid ||
        ((allowed.adsWebsiteMeasurement || allowed.adsMeasurement) && ["gclid","gbraid","wbraid"].some(click))),
      metaClick: current.fbclidPresent || click("fbclid"), microsoftClick: current.msclkidPresent || click("msclkid"),
    })) };
  } catch { return headers; }
}
