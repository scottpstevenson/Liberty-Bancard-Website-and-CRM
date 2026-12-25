/** Plain names for what the contact check stores. The server keeps its own codes; people only ever see these. */
import { plainLabel } from "@/lib/plain-label";

/** Which group a contact fell into, and what helps. */
export const GROUPS: Record<string, [label: string, next: string]> = {
  COMPLETE_EXISTING_DATA: ["Complete", "Nothing to do."],
  INTERNAL_MATCH_AVAILABLE: ["May match a business you already have", "Look at them in Record matching."],
  NEEDS_BUSINESS_MATERIALIZATION: ["Need a business record", "They have enough details to create one."],
  NEEDS_BUSINESS_IDENTITY: ["Need a business name", "Add the business name."],
  NEEDS_CONTACT_NAME: ["Need a name", "Add a first or last name."],
  NEEDS_EMAIL: ["Need an email", "Add an email address."],
  NEEDS_PHONE: ["Need a phone number", "Add a phone number."],
  NEEDS_MULTIPLE_CONTACT_FIELDS: ["Need several details", "Two or more of name, email and phone are missing."],
  NEEDS_VERTICAL_ONLY: ["Need an industry", "Everything else is there."],
  NEEDS_VALIDATION_ONLY: ["Need an email check", "Everything else is there."],
  INSUFFICIENT_DATA: ["Too little to use", "No name and no way to reach them."],
  DUPLICATE_REVIEW: ["Share a phone number", "Different businesses use the same number."],
  MANUAL_REVIEW: ["Need a person to look", "The CRM cannot tell if they are real or a duplicate."],
  BLOCKED_COMPLIANCE: ["Must not be contacted", "They opted out or are marked do not contact."],
  NON_PRODUCTION: ["Test contacts", "They are left out of outreach."],
  UNCLASSIFIED_REVIEW: ["Not sorted", "The check has no rule for them. Tell your developer."],
};

export const SIGNALS: Record<string, string> = {
  PHONE_MISSING: "No phone number", PHONE_MALFORMED: "Phone number is not a real US number", PHONE_PLACEHOLDER: "Phone number looks made up", PHONE_TOLL_FREE: "Toll-free phone number",
  EMAIL_MISSING: "No email address", EMAIL_MALFORMED: "Email address is not written correctly", EMAIL_PLACEHOLDER: "Email address looks made up", EMAIL_VALID_CURRENT: "Email checked in the last 180 days", EMAIL_VALID_STALE: "Email checked more than 180 days ago",
  EMAIL_VALID_ANOMALOUS: "Email marked as good with no check date", EMAIL_UNVALIDATED: "Email never checked", EMAIL_INVALID: "Email does not work", EMAIL_UNSAFE: "Email is risky to use",
  DNC_GLOBAL: "Do not contact", AUTO_CONTACT_BLOCKED: "No automatic messages", EMAIL_SUPPRESSED: "Opted out of email", SMS_SUPPRESSED: "Opted out of texts", CONTACT_COOLING_ACTIVE: "Waiting before the next contact",
  SHARED_PHONE_REVIEW: "Same phone number as another contact", SHARED_EMAIL_REVIEW: "Same email as another contact", NAME_MISSING: "No name", CONTACT_CHANNEL_MISSING: "No way to reach them",
  BUSINESS_LINK_VERIFIED: "Linked to a business", BUSINESS_UNLINKED: "Not linked to a business", BUSINESS_LINK_CANDIDATE: "May belong to a business you have", BUSINESS_LINK_CONFLICT: "Two businesses could fit",
};
export const signalLabel = (code: string) => SIGNALS[code] ?? plainLabel(code);

export const BREAKDOWNS: Record<string, string> = {
  d1_record_class: "Real or test", d2_identity: "Who they are", d3_business: "Business record", d4_contactability: "Ways to reach them", d5_vertical: "Industry",
  d6_validation: "Email check", d7_compliance: "Allowed to contact", d8_evidence: "Details we have", d9_enrichment: "Looked up before", d10_phone_quality: "Phone number",
};
const VALUES: Record<string, string> = {
  production: "Real", test: "Test", unknown: "Not known", demo: "Demo", resolved: "Clear", conflicting: "Merged with another", insufficient: "Too few details", duplicate_candidate: "Possible duplicate", unresolved: "Not clear",
  linked: "Linked", candidate_match: "May match one you have", pipeline_eligible: "Enough details to create one", insufficient_for_pipeline: "Too few details",
  email_and_phone: "Email and phone", email_only: "Email only", phone_only: "Phone only", no_usable_channel: "None", missing: "Missing", resolved_unprovenanced: "Known, source not recorded", manual_override: "Set by a person",
  current: "Checked recently", stale: "Checked long ago", invalid: "Does not work", opted_out: "Opted out", not_applicable: "No value to check",
  eligible: "Allowed, agreed in writing", eligible_unverified: "Allowed, no written agreement", blocked_dnc: "Do not contact", blocked_email: "Opted out of email", blocked_complaint: "Complained", blocked_suppression: "Held back",
  not_eligible: "Left out", internal_match_possible: "May match one you have", insufficient_identity: "Too few details", sufficient_existing: "Enough", partial_existing: "Some",
  none: "No", source_event_exists: "Came with source details", zerobounce_run_exists: "Email checked", enrichment_run_exists: "Yes",
  unique: "Only theirs", likely_shared_business: "Shared inside one business", unresolved_shared: "Shared, reason not known", source_attribution_conflict: "Shared by many businesses", import_artifact: "Looks made up",
};
export const valueLabel = (value: string | null) => (value ? VALUES[value] ?? plainLabel(value) : "Not recorded");

export const RUN_STATUS: Record<string, string> = { completed: "Finished", running: "Running", paused: "Paused", failed: "Failed", cancelled: "Stopped", pending: "Starting", interrupted: "Cut off by a restart" };
