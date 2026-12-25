import { formatDurationMinutes } from "./crm-format";

/**
 * Plain wording for task and notification text that older writers stored with codes and raw addresses in it.
 * Presentation only. The stored description is never changed, so an edit form still shows and saves the original.
 */
const REASONS: Record<string, string> = {
  CONTACT_CLASS_REVIEW_REQUIRED: "a manager needs to confirm the contact type",
  UNASSIGNED_POLICY_MISSING: "no default owner is set for this kind of request",
  REVIEW_REQUIRED_NO_ASSIGNEE: "no owner is set, so a manager needs to choose one",
  NON_PRODUCTION_CONTACT: "the contact is not marked as a live record",
  EXISTING_BUSINESS_ASSIGNMENT: "the business already has an owner",
  NO_CURRENT_ELIGIBLE_REP: "no rep is available to take it",
  OWNERSHIP_HANDOFF_REQUIRED: "a manager needs to choose the owner",
  OWNER_PRESERVED: "the current owner was kept",
  POLICY_DETERMINISTIC_MATCH: "assigned by the owner rules",
  DEFAULT_OWNER_ASSIGNED: "the default owner was assigned",
  IDENTITY_REVIEW_REQUIRED: "the person or business needs to be confirmed",
  NO_USABLE_IDENTITY: "there is not enough detail to identify the person",
  INSUFFICIENT_ORGANIZATION_EVIDENCE: "there is not enough detail to identify the business",
  AMBIGUOUS_ORGANIZATION_MATCH: "more than one business could match",
  COMMERCIAL_CLASS_UNKNOWN: "the contact type is not recorded",
  COMMERCIAL_CLASS_CONFLICT: "the contact type is recorded two different ways",
  COMMERCIAL_CLASS_NOT_PRODUCTION: "the contact is not marked as a live record",
};
const REQUESTS: Record<string, string> = {
  general_inquiry: "General inquiry", equipment_inquiry: "Equipment inquiry", statement_upload: "Statement upload",
  estimate_form: "Estimate request", get_started_form: "Get-started request", callback_form: "Callback request",
  free_analysis: "Free analysis request", integration_request: "Integration request", support_form: "Support request",
  equipment_request: "Equipment order", partner_application: "Partner application", privacy_request: "Privacy request",
  merchant_application: "Merchant application", referral_submission: "Referral", appointment_booked: "Booking",
};
const words = (code: string) => code.toLowerCase().replace(/_+/g, " ").trim();
// A web address, or a page of this CRM written without its site name (`/dashboard/intake?tab=forms`).
const ADDRESS_TEXT = String.raw`(?:https?:\/\/|\B\/dashboard\/)[^\s<>"')\]]+`;
const ADDRESS = new RegExp(ADDRESS_TEXT, "gi"), LED_ADDRESS = new RegExp(String.raw`(\b(?:at|via|here:?|link:?)\s+)?(${ADDRESS_TEXT})`, "gi");
const trimAddress = (raw: string) => raw.replace(/[.,;:!?]+$/, "");

function linkFor(address: string) {
  let url: URL;
  // The site name only completes the address so it can be read; a CRM page keeps just its path.
  try { url = new URL(address, "https://libertybancard.com"); } catch { return null; }
  const internal = url.pathname.startsWith("/dashboard/"), site = url.hostname.replace(/^www\./, "");
  const request = url.searchParams.has("request") || url.searchParams.has("ref") || url.pathname === "/dashboard/intake";
  return { internal, site, href: internal ? url.pathname + url.search + url.hash : url.href, label: !internal ? `Open ${site}` : request ? "Open request" : "Open linked page" };
}

export function reasonInWords(code: string): string {
  return REASONS[code] ?? words(code);
}
export function requestTypeInWords(type: string): string {
  const plain = REQUESTS[type] ?? words(type);
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** The words for a form's own code, or null when the text is not one of ours. */
export function knownRequestType(code: string): string | null {
  return Object.hasOwn(REQUESTS, code) ? REQUESTS[code] : null;
}

/** The stored description as a person would write it: no address, no internal code. Null when nothing is left to read. */
export function plainTaskText(stored: string | null | undefined): string | null {
  if (!stored?.trim()) return null;
  const text = stored
    .replace(LED_ADDRESS, (_all, lead: string | undefined, raw: string) => {
      const address = trimAddress(raw), rest = raw.slice(address.length), page = linkFor(address);
      return page && !page.internal ? `${lead ?? ""}${page.site}${rest}` : rest;
    })
    // The record's own number, written under its address. The link opens the same record.
    .replace(/^Record reference: \S+$/gm, "")
    .replace(/\bInbound ([a-z]+(?:_[a-z]+)*) request\b/g, (_all, type: string) => `${requestTypeInWords(type)} from the website`)
    .replace(/\bManagement assignment review:/g, "Needs an owner:")
    .replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, (code) => REASONS[code] || code.length >= 8 ? reasonInWords(code) : code)
    .replace(/\b(\d{2,}) minutes\b/g, (_all, minutes: string) => formatDurationMinutes(Number(minutes)))
    .replace(/\b(\d{2,}) hours\b/g, (all, hours: string) => Number(hours) >= 48 ? formatDurationMinutes(Number(hours) * 60) : all)
    .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (code) => REQUESTS[code] ? REQUESTS[code].toLowerCase() : words(code))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,;:!?])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .trim();
  return text || null;
}

export type TaskTextLink = { href: string; label: string; internal: boolean };
/** Every address in the stored text as a named link. A page of this CRM opens in place; anything else shows its site name. */
export function taskTextLinks(stored: string | null | undefined): TaskTextLink[] {
  const links = new Map<string, TaskTextLink>();
  for (const raw of stored?.match(ADDRESS) ?? []) {
    const link = linkFor(trimAddress(raw));
    if (link) links.set(link.href, { href: link.href, label: link.label, internal: link.internal });
  }
  return [...links.values()];
}
