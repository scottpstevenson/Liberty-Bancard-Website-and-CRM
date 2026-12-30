import { META_TEXT_PERMISSION_VERSION, META_TEXT_QUESTION, META_TEXT_YES } from "@shared/meta-text-permission";
import { applyConsentCommand, disclosureHash } from "./consent-authority";

/** Keeps the question, the answer, the form and the number together. Repeats of the same request change nothing. */
export async function recordMetaTextPermission(i: { contactId: number; requestId: string; phone: string; formId: string; leadId: string }): Promise<void> {
  await applyConsentCommand({
    subject: { type: "contact", id: i.contactId }, kind: "opt_in", channel: "sms", purpose: "outreach",
    eventNamespace: "public_form", eventKey: `meta_text:${i.requestId}`, source: "meta_instant_form",
    evidence: {
      submissionId: i.requestId, formId: i.formId, leadId: i.leadId, consentedPhone: i.phone, answer: META_TEXT_YES,
      disclosureVersion: META_TEXT_PERMISSION_VERSION, disclosureText: META_TEXT_QUESTION, disclosureHash: disclosureHash(META_TEXT_QUESTION),
    },
  });
}
