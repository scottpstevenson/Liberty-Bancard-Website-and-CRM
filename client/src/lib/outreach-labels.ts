import { plainLabel } from "@/lib/plain-label";
import { NOT_RECORDED } from "@shared/crm-format";

const COUNTIES: Record<string, string> = { "12011": "Broward", "12086": "Miami-Dade", "12099": "Palm Beach" };
/** County name for a stored county code; the code itself never reaches the screen. */
export const countyName = (code: string | null | undefined) => (code ? COUNTIES[code] ?? "Another county" : NOT_RECORDED);

const LEAD_SOURCES: Record<string, string> = {
  csv_import: "Spreadsheet upload", google_sheet: "Google Sheet", google_ads: "Google Ads", sunbiz: "Florida registry",
  imported_list: "Imported list", backfill: "Existing contacts", dbpr: "Florida licenses", outscraper: "Business search",
};
export const leadSourceLabel = (source: string | null | undefined) => LEAD_SOURCES[source ?? ""] ?? plainLabel(source);

const PROMOTION_BLOCKERS: Record<string, string> = {
  NOT_PIPELINE_ROW: "Not part of this review", NOT_STAGED: "Already handled", CANONICAL_BUSINESS_MISSING: "Not linked to a business yet",
  EMAIL_NOT_VALID: "No confirmed email address", OPEN_CANONICAL_CONFLICT: "Business details conflict and need review",
  DUPLICATE_CONTACT: "Already a contact", ALREADY_PROMOTED: "Already added to contacts",
  DBPR_LINEAGE_EXCLUDED: "License records are not used for outreach", EXISTING_CUSTOMER_EXCLUDED: "Already a customer",
};
export const promotionBlockerLabel = (code: string | null | undefined) => PROMOTION_BLOCKERS[code ?? ""] ?? plainLabel(code);

const CONSENT_TIERS: Record<string, string> = {
  cold_no_consent: "No consent on file", warm_no_pewc: "Has been in touch, no written consent", pewc_full_automation: "Full written consent",
};
/** What a contact has agreed to, in words. */
export const consentTierLabel = (tier: string | null | undefined) => CONSENT_TIERS[tier ?? ""] ?? plainLabel(tier);

const CHANNELS: Record<string, string> = { email: "Email", sms: "Text message", task: "Task", voice_ai: "Call" };
export const channelLabel = (channel: string | null | undefined) => CHANNELS[channel ?? ""] ?? plainLabel(channel);

/** A count from the server, which may arrive as text. A missing count is a dash, never 0. */
export function knownCount(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const count = Number(value);
  return Number.isFinite(count) ? count.toLocaleString("en-US") : "—";
}

const BUSINESS_NEXT_STEPS: Record<string, string> = {
  ready_to_promote: "Ready to add as a contact",
  resolve_conflicts_before_promotion: "Clear the open problems first",
  resolve_duplicate_contact_before_promotion: "Check the matching contact first",
  staged_awaiting_review: "Waiting for review",
  run_email_discovery: "Find an email address",
  approve_catch_all_for_outreach: "Decide whether to use this email",
  run_free_enrichment: "Look up more details",
  already_promoted: "Already a contact",
  suppressed_no_action: "Do not contact",
  monitor: "Nothing to do right now",
};
/** What the server says is safe to do next with a business, in the same words on the list and on its page. */
export const businessNextStep = (code: string | null | undefined) => BUSINESS_NEXT_STEPS[code ?? ""] ?? plainLabel(code);
