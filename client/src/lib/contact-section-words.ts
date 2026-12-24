import { businessDayKey } from "@shared/business-time";
import type { MerchantOnboardingStageKey, MerchantOnboardingStageStatus } from "@shared/schema";
import { readableCode } from "./record-text";

/* What the smaller contact sections say. Stored codes and system sentences go in, words a salesperson uses come out. */

// Linked people and businesses
export const LINK_KINDS = [
  { value: "same_owner", label: "Same owner" },
  { value: "same_phone", label: "Same phone number" },
  { value: "same_address", label: "Same address" },
  { value: "same_ein", label: "Same tax ID (EIN)" },
  { value: "same_bank", label: "Same bank" },
  { value: "iso_agent", label: "Partner or outside agent" },
  { value: "manual", label: "Something else" },
] as const;
export type LinkedRecord = { id: number; relationshipType: string; targetEntityType: string; targetEntityId: number; targetName: string; targetUrl: string | null; confidence: number | null; source: string; riskFlag: boolean | null; riskReason: string | null; note: string | null; dismissedAt: string | Date | null };

/** Why the two records are linked. */
export function linkReason(link: Pick<LinkedRecord, "relationshipType" | "targetEntityType">): string {
  if (link.targetEntityType === "mid") return "Merchant account on one of their deals";
  if (link.targetEntityType === "iso_partner" || link.targetEntityType === "partner") return "Partner on one of their deals";
  if (link.relationshipType === "company_member") return "Company this person belongs to";
  if (link.relationshipType === "manual") return "Linked by a person";
  return LINK_KINDS.find(kind => kind.value === link.relationshipType)?.label ?? readableCode(link.relationshipType);
}
/** A shared address or a matching name can be chance. A shared phone or tax ID rarely is. */
export const mayBeChance = (link: Pick<LinkedRecord, "source" | "confidence">) => link.source !== "manual" && typeof link.confidence === "number" && link.confidence < 0.9;

/** The page each kind of record opens on. A merchant account is stored as the deal that carries it. */
export function linkedHref(link: Pick<LinkedRecord, "targetEntityType" | "targetEntityId" | "targetUrl">): string | null {
  if (link.targetUrl) return link.targetUrl;
  if (link.targetEntityType === "company") return `/dashboard/companies/${link.targetEntityId}`;
  if (link.targetEntityType === "deal" || link.targetEntityType === "mid") return `/dashboard/pipeline?id=${link.targetEntityId}`;
  return null;
}
/** The server falls back to "mid #12" when it has no name. A person never sees that. */
export function linkedName(link: Pick<LinkedRecord, "targetEntityType" | "targetEntityId" | "targetName">, better?: string | null): string {
  const kind = ({ contact: "Contact", company: "Company", deal: "Deal", mid: "Merchant account", partner: "Partner", iso_partner: "Partner" } as Record<string, string>)[link.targetEntityType] ?? "Record";
  const usable = (value: string | null | undefined) => { const text = value?.trim(); return text && !/^[a-z_ ]+#\d+$/i.test(text) ? text.replace(/^MID: /, "Merchant account ") : null; };
  const deal = /^Deal #\d+ — (.+)$/.exec(link.targetName ?? "");
  return usable(better) ?? (deal ? `Deal, ${deal[1]}` : usable(link.targetName)?.replace(" — ", ", ")) ?? `${kind} without a name`;
}
const FLAGGED = "whose record is marked closed, terminated, fraud or high chargebacks";
/** The check writes "(1st degree) Shares same phone with terminated/flagged merchant: Name". */
export function riskWords(reason: string | null | undefined): string {
  const direct = /^\(1st degree\) Shares .+ with terminated\/flagged merchant: (.+)$/.exec(reason ?? "");
  if (direct) return `This is a direct link to ${direct[1].trim()}, ${FLAGGED}.`;
  const onward = /^\(2nd degree\) .+ to terminated\/flagged merchant: (.+)$/.exec(reason ?? "");
  if (onward) return `This record is also linked to ${onward[1].trim()}, ${FLAGGED}.`;
  const text = reason?.trim();
  return text && !/[a-z]_[a-z]|#\d/.test(text) ? text : "Marked as a risk. Open the record to see why.";
}
/** Full merchant account numbers are stored in some notes. They are never repeated here. */
export const linkNote = (note: string | null | undefined) => { const text = note?.trim(); return text && !/^MID:/i.test(text) ? text : null; };

// Follow-up emails
/** Why this person may not get marketing email, from the server's own sentence. */
export function emailStopWords(reason: string | null | undefined): string {
  const text = reason ?? "";
  if (/do not contact|globally opted out|do_not_contact/i.test(text)) return "They are marked do not contact.";
  if (/unsubscribed|opted out or withdrawn/i.test(text)) return "They asked us to stop emailing them.";
  if (/permission is suppressed/i.test(text)) return "Email to them has been stopped by our team.";
  if (/email status: (bounced|invalid)/i.test(text)) return "Their email address does not work. Ask for a new one.";
  if (/email status: (unvalidated)|validation blocked/i.test(text)) return "Their email address has not passed a check yet.";
  if (/email status:/i.test(text)) return "Their email address is not safe to send to.";
  if (/commercial.class|record.?class/i.test(text)) return "This record is not marked as a real customer record yet.";
  if (/not auto|automatic|automated/i.test(text)) return "Automatic messages are turned off for them.";
  return "Our sending rules do not allow marketing email to them right now.";
}
/** Why a person could not be added to a series. Everything it does not recognise falls back to the shared error words. */
export function seriesRefusal(reason: string | null | undefined): string | null {
  const text = reason ?? "";
  if (/CR06_PROMOTIONAL/i.test(text)) return "Marketing email series are turned off for everyone right now, so they were not added.";
  if (/consent tier/i.test(text)) return "They have not given the permission this series needs.";
  if (/lifecycle stage "/i.test(text)) return "This series is not meant for someone at their stage.";
  if (/partner-referral/i.test(text)) return "This series is only for referral partners.";
  if (/not email-only/i.test(text)) return "This series also sends texts or calls, so it cannot be used here.";
  if (/not found or not active/i.test(text)) return "This series is no longer running. Choose another one.";
  if (/do not contact|unsubscribed|opted out|email status|validation blocked|suppressed/i.test(text)) return emailStopWords(text);
  return null;
}
export const seriesStatus = (status: string): { label: string; tone: "good" | "warn" | "plain" } => ({
  active: { label: "Sending", tone: "good" as const }, paused: { label: "Paused", tone: "warn" as const }, cancelled: { label: "Stopped", tone: "plain" as const },
  completed: { label: "Finished", tone: "plain" as const }, replied: { label: "They replied", tone: "good" as const },
}[status] ?? { label: readableCode(status), tone: "plain" });

// Risk of leaving
export type LeavingRisk = { label: string; tone: "good" | "warn" | "bad" };
export const leavingRisk = (score: number): LeavingRisk => score > 85 ? { label: "Very likely to leave", tone: "bad" } : score > 70 ? { label: "Likely to leave", tone: "bad" }
  : score >= 40 ? { label: "Could leave", tone: "warn" } : { label: "Unlikely to leave", tone: "good" };
export const leavingAdvice = (score: number) => score > 70 ? "Call them this week and ask how things are going." : score >= 40 ? "Check in with them soon." : "No action needed because of this score.";
/** Each reason and the most points the calculation can give it. */
export const LEAVING_REASONS = [
  { key: "volume_trend", field: "volumeTrendScore", most: 30, raised: "Card sales are down", quiet: "card sales" },
  { key: "chargeback_trend", field: "chargebackTrendScore", most: 25, raised: "Chargebacks are high or rising", quiet: "chargebacks" },
  { key: "ticket_velocity", field: "ticketVelocityScore", most: 20, raised: "Two or more support tickets in 30 days", quiet: "support tickets" },
  { key: "nps_score", field: "npsScore", most: 25, raised: "A survey score of 7 or lower", quiet: "survey answers" },
  { key: "portal_activity", field: "portalActivityScore", most: 20, raised: "Little or no use of the merchant portal", quiet: "portal use" },
  { key: "outreach_response", field: "outreachResponseScore", most: 15, raised: "No reply to our recent emails", quiet: "replies to us" },
] as const;
export const leavingWeight = (points: number, most: number) => points / most >= 0.8 ? "Big reason" : points / most >= 0.4 ? "Medium reason" : "Small reason";

/** Ready reasons for setting the score by hand, so nobody has to type one. */
export const OWN_SCORE_REASONS = ["Spoke with them", "We are already helping them", "Slow season for their business", "They told us they may leave", "Other"] as const;

// Survey answers
export const surveyName = (day: number) => day <= 1 ? "Survey after going live" : `Survey after ${day} days`;
export const surveyAnswer = (score: number): { label: string; tone: "good" | "warn" | "bad" } => score >= 9 ? { label: `Happy, ${score} out of 10`, tone: "good" } : score >= 7 ? { label: `Neutral, ${score} out of 10`, tone: "warn" } : { label: `Unhappy, ${score} out of 10`, tone: "bad" };

// Onboarding steps
export const ONBOARDING_STEP: Record<MerchantOnboardingStageKey, string> = {
  application_started: "Application started", docs_requested: "Documents requested", docs_received: "Documents received", underwriting: "Underwriting review",
  approved: "Approved", equipment_terminal: "Equipment ready", training: "Training done", go_live: "Live and taking cards", first_batch_processed: "First card batch processed", support_handoff: "Handed over to support",
};
export const ONBOARDING_STATUS: Record<MerchantOnboardingStageStatus, { label: string; tone: "good" | "warn" | "bad" | "plain" }> = {
  pending: { label: "Not started", tone: "plain" }, in_progress: { label: "In progress", tone: "warn" }, complete: { label: "Done", tone: "good" }, blocked: { label: "Stuck", tone: "bad" },
};
/** A due day is a calendar day saved as midnight. It is late from the next day on, not from the evening before. */
export const storedDay = (value: string | Date | null | undefined) => /^\d{4}-\d{2}-\d{2}/.exec(value instanceof Date ? value.toISOString() : value ?? "")?.[0] ?? "";
export const dayIsPast = (value: string | Date | null | undefined, now = new Date()) => { const day = storedDay(value), today = businessDayKey(now); return !!day && !!today && day < today; };
