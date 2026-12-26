import { formatMoney } from "./crm-format";
import { submittedIntakeAnswers } from "./intake-safe-summary";
import { readMetaLeadNote } from "./meta-lead-note";

type ContactFacts = { firstName?: string | null; lastName?: string | null; companyName?: string | null; phone?: string | null; email?: string | null; monthlyVolume?: string | null };
export interface SubmittedRequestIdentity {
  contactName: string | null; businessName: string | null; phone: string | null; email: string | null; statedVolume: string | null;
}
const text = (value: string | null | undefined) => value?.trim() || null;
/** A lead without an email is stored under an internal stand-in address, which is not something anybody can write to. */
const address = (value: string | null | undefined) => (/@no-email\.libertybancard\.internal$/i.test(value?.trim() ?? "") ? null : text(value));

/** Who sent a request, as they wrote it; the linked contact fills only what the form did not ask. */
export function submittedRequestIdentity(input: { attributionRefs: unknown; submittedEmail: string | null; contact?: ContactFacts | null }): SubmittedRequestIdentity {
  const answers = new Map(submittedIntakeAnswers(input.attributionRefs).map((answer) => [answer.label, answer.value]));
  const contact = input.contact ?? {};
  const volume = answers.get("Stated monthly volume (estimate)") ?? readMetaLeadNote(input.attributionRefs)?.volume ?? text(contact.monthlyVolume);
  return {
    contactName: answers.get("Requester") ?? text([contact.firstName, contact.lastName].filter(Boolean).join(" ")),
    businessName: answers.get("Business") ?? text(contact.companyName),
    phone: answers.get("Phone") ?? text(contact.phone), email: address(input.submittedEmail) ?? address(contact.email),
    statedVolume: volume && /^\d+(\.\d+)?$/.test(volume) ? formatMoney(volume) : volume,
  };
}
