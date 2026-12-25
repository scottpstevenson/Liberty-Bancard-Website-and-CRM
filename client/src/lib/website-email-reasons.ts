import { plainLabel } from "./plain-label";

/** Operator wording for the typed reasons the website email lane returns. An unknown code is shown as plain words. */
const REASON_LABELS: Record<string, string> = {
  CONFIG_MISSING: "Nothing is set up yet, so it is closed.",
  CONFIG_CLOSED: "It is closed.",
  CONFIG_REVOKED: "It was shut down, so nobody is emailed.",
  CONFIG_MALFORMED: "The saved settings are damaged. Save them again.",
  PROGRAM_NOT_MAPPED: "No approved emails are chosen for this form.",
  WARM_REVISION_MISSING: "The chosen emails no longer exist.",
  WARM_REVISION_NOT_APPROVED: "The chosen emails are not approved.",
  WARM_REVISION_RETIRED: "The chosen emails were retired.",
  WARM_REVISION_PROGRAM_MISMATCH: "The chosen emails are for a different kind of follow-up.",
  WARM_REVISION_HASH_DRIFT: "The chosen emails changed after they were approved. Approve them again.",
  WARM_REVISION_HAS_UNSUPPORTED_STEPS: "The chosen emails include a step that is not an email.",
  BEFORE_ELIGIBILITY_START: "The request arrived before this was opened, so it is left out.",
  HELD_TOO_LONG: "The request waited more than 72 hours, so it was dropped.",
  CONSENT_MISSING: "The person did not opt in to email on this form.",
  CONSENT_WITHDRAWN: "The person has opted out of email.",
  CLASS_REVIEW_PENDING: "Someone still needs to confirm this is a real contact.",
  CLASS_NOT_PRODUCTION: "This is a test record, not a real contact.",
  SENDER_REPLY_PATH_UNPROVEN: "We have not confirmed that replies reach us. Connect the mailbox and start reading replies.",
  SENDER_UNAVAILABLE: "The sender account is unavailable.",
  PROVIDER_LEDGER_NOT_READY: "The database needs an update before Gmail messages can be recorded, so nothing is sent.",
  EMAIL_MISSING: "The request has no email address.",
  EMAIL_CHANGED: "The address changed after the request.",
  PRIOR_JOURNEY_EXISTS: "This person is already getting these emails.",
  ENROLLMENT_CONFLICT_ACTIVE: "This person is already in another sequence.",
  ENROLLMENT_CONFLICT_PAUSED: "This person is in a paused sequence.",
  STALE_REVISION: "The settings changed after you checked them. Check them again.",
  SENDER_ACCOUNT_REQUIRED: "Choose the sender account.",
  SENDER_ACCOUNT_NOT_CONNECTED_GMAIL: "The sender account is not the connected Gmail account.",
  REPLY_ADDRESS_NOT_ACCEPTED_BY_CONNECTED_GMAIL: "The reply address is not accepted by the connected Gmail account.",
  SENDER_POLICY_UNAVAILABLE: "The rules for this sender could not be read.",
  DAILY_LIMIT_REQUIRED: "Set a daily limit above zero to open this.",
  DAILY_LIMIT_OUT_OF_RANGE: "The daily limit must be between 0 and 500.",
  NO_PROGRAM_MAPPED: "Choose at least one approved revision for a form.",
  MAP_MALFORMED: "The choices for each form could not be read. Choose them again.",
  WARM_DAILY_LIMIT: "The daily limit was reached; the next email waits until tomorrow.",
  INBOUND_AFTER_ENTRY: "A reply or other inbound message arrived, so the emails stopped.",
  NOT_FOUND: "That item no longer exists.",
};

export function describeWebsiteEmailReason(code: string | null | undefined): string {
  if (!code) return "";
  const [head, ...rest] = code.split(":");
  const base = REASON_LABELS[head] ?? REASON_LABELS[code];
  if (!base) return plainLabel(code);
  return rest.length > 0 ? `${base} (${rest.flatMap((part) => part.split("/")).map((part) => WEBSITE_SOURCE_LABELS[part.trim()] ?? plainLabel(part.trim())).join(", ")})` : base;
}

export const WEBSITE_SOURCE_LABELS: Record<string, string> = {
  "website_form|estimate_form": "Estimate form",
  "website_form|get_started_form": "Get Started form",
  "website_form|free_analysis": "Free Analysis form",
  "website_form|newsletter_signup": "Newsletter signup",
};

export const WEBSITE_SOURCE_PROGRAMS: Record<string, string[]> = {
  "website_form|estimate_form": ["requested_followup", "nurture"],
  "website_form|get_started_form": ["requested_followup", "nurture"],
  "website_form|free_analysis": ["requested_followup", "nurture"],
  "website_form|newsletter_signup": ["nurture"],
};

export const PROGRAM_LABELS: Record<string, string> = {
  requested_followup: "Requested follow-up (answers a request the person made)",
  nurture: "Opted-in nurture (marketing, needs this request's opt-in)",
};

/** Programs the website lane carries, in the order operators read them. */
export const WEBSITE_LANE_PROGRAMS = ["requested_followup", "nurture"] as const;

/**
 * The one explanation of what the website lane can carry. The lane card and the integration guide both render this, so a
 * program added or renamed above changes every place that describes the lane.
 */
export const WEBSITE_PROGRAM_EXPLANATION = WEBSITE_LANE_PROGRAMS.map((program) => PROGRAM_LABELS[program]).join(" and ");
