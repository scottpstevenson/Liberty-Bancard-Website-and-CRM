import { formatMoney, NOT_RECORDED } from "@shared/crm-format";

/** The address a person gave. An internal placeholder for a missing email is not an address. */
export function recordedEmail(email: string | null | undefined): string | null {
  const value = email?.trim();
  return value && !/@no-email\.libertybancard\.internal$/i.test(value) ? value : null;
}

/** Monthly volume is free text: a bare number gets a dollar sign, a stated range is shown as entered. */
export function volumeText(value: string | number | null | undefined, empty = NOT_RECORDED): string {
  const text = String(value ?? "").trim();
  if (!text) return empty;
  const plain = text.replace(/^\$\s*/, "").replaceAll(",", "");
  return /^\d+(\.\d+)?$/.test(plain) ? formatMoney(plain) : text;
}

export const contactStatuses = ["New", "Contacted", "Qualified", "Won", "Lost"] as const;
/** The stages server/services/lifecycle-service.ts accepts, in order. */
export const contactLifecycleStates = [
  "PROSPECT", "ENGAGED", "APPOINTMENT_SCHEDULED", "APPOINTMENT_COMPLETED", "STATEMENT_REQUESTED", "STATEMENT_RECEIVED", "STATEMENT_ANALYZED",
  "PROPOSAL_READY", "PROPOSAL_SENT", "NEGOTIATION", "APPLICATION_STARTED", "APPLICATION_COMPLETE", "UNDERWRITING", "UNDERWRITING_CONDITIONAL",
  "APPROVED", "BOARDING", "EQUIPMENT_DEPLOYMENT", "ACTIVATION_PENDING", "FIRST_TRANSACTION", "FIRST_FUNDING", "ACTIVE_PROCESSING", "HEALTHY",
  "AT_RISK", "RETENTION", "CHURNED", "WINBACK", "CLOSED_LOST",
] as const;
/** "PROPOSAL_SENT" and "beauty_spa" as words. */
export function readableCode(value: string): string {
  const words = value.replace(/[_-]+/g, " ").trim(), plain = /^[A-Z ]+$/.test(words) && words.length > 4 ? words.toLowerCase() : words;
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** A saved code such as "in_progress" becomes words; a name, a stage or a sentence is left as it was typed. */
export const codeText = (value: string) => (/^[a-z]+([_-][a-z]+)*$/.test(value) ? readableCode(value) : value);
/** Older linked-record lists call a deal without a name "Opportunity #2" and join facts with a dot. */
export const linkedRecordName = (title: string) => title.replace(/\bOpportunity #(?=\d)/g, "Deal ").replace(/ #(?=\d)/g, " ").replace(/ · /g, ", ");
export const linkedRecordFacts = (facts: string) => facts.split(" · ").map(codeText).join(", ");
