import { formatMoney } from "./crm-format";
import { submittedIntakeAnswers } from "./intake-safe-summary";

type ContactFacts = { firstName?: string | null; lastName?: string | null; companyName?: string | null; phone?: string | null; email?: string | null; monthlyVolume?: string | null };
export interface SubmittedRequestIdentity {
  contactName: string | null; businessName: string | null; phone: string | null; email: string | null; statedVolume: string | null;
}
const text = (value: string | null | undefined) => value?.trim() || null;

/** Who sent a request, as they wrote it; the linked contact fills only what the form did not ask. */
export function submittedRequestIdentity(input: { attributionRefs: unknown; submittedEmail: string | null; contact?: ContactFacts | null }): SubmittedRequestIdentity {
  const answers = new Map(submittedIntakeAnswers(input.attributionRefs).map((answer) => [answer.label, answer.value]));
  const contact = input.contact ?? {};
  const volume = answers.get("Stated monthly volume (estimate)") ?? text(contact.monthlyVolume);
  return {
    contactName: answers.get("Requester") ?? text([contact.firstName, contact.lastName].filter(Boolean).join(" ")),
    businessName: answers.get("Business") ?? text(contact.companyName),
    phone: answers.get("Phone") ?? text(contact.phone), email: text(input.submittedEmail) ?? text(contact.email),
    statedVolume: volume && /^\d+(\.\d+)?$/.test(volume) ? formatMoney(volume) : volume,
  };
}
