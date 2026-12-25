import { plainLabel } from "@/lib/plain-label";
/** The server describes each GoHighLevel workflow for developers. These say the same thing for the people who run the business. */
const plain = (text: string) => text.replace(/Replit CRM/g, "CRM").replace(/Replit(['’]s)?/g, "the CRM$1").replace(/\bGHL\b/g, "GoHighLevel").replace(/\bSDR\b/g, "Sales")
  .replace(/ \([a-z0-9]+(_[a-z0-9]+)+\)/g, "").replace(/\bthis slot\b/g, "this entry").replace(/\bslot\b/g, "entry");
const capital = (text: string) => text.replace(/(^|[.!?] )([a-z])/g, (_match, start: string, letter: string) => start + letter.toUpperCase());

export const isReferenceOnly = (description: string) => /^Reference only/i.test(description);
export const workflowName = (name: string) => capital(plain(name.replace(/\s*\((legacy, )?reference only\)/i, "")).replace(/ [—–-] /g, ": "));
/** Drops what every row repeats (nothing is sent by saving an ID); the page says that once above the list. */
export const workflowDescription = (description: string) => /voicemail_drop/.test(description)
  ? "When a sequence reaches a voicemail step, GoHighLevel leaves the recording. The CRM adds the script to the contact's notes first."
  : capital(plain(description
  .replace(/^(Handoff slot|Reference only)\.\s*/i, "")
  .replace(/\s*(Replit does not enroll contacts in this workflow; a saved ID is a record and starts no message\.|With no ID saved, that handoff is held or skipped and reported as not sent\.|The messages are built inside GHL and are not verified here; a saved ID does not send anything by itself\.)/g, "")
  .replace("no 1-hour reminder has a CRM-side owner", "there is no 1-hour reminder")));

/** Sequence names as they are saved carry a "V-" or "SDR" code. The saved name stays the key; this is what people read. */
export const sequenceTitle = (name: string) => name.replace(/^V-/, "").replace(/^SDR: /, "").replace(/SDR Outbound \+ Drip/, "Outreach and follow-up")
  .replace(/SDR Outbound Prospecting/, "Outreach to new businesses").replace(/\bSDR\b/g, "Sales").replace(/ [—–] /g, ": ").replace(/^\w+$/, (code) => (code.includes("_") ? plainLabel(code) : code));
export const SEQUENCE_KINDS: Record<string, string> = {
  sales: "Sales", education: "Education", onboarding: "Onboarding", risk: "Risk", hardware: "Terminals", nurture: "Nurture", reactivation: "Win back", inbound: "New enquiries", operations: "Account care",
  sdr: "Outreach", sdr_outbound: "Outreach", sdr_cold_outbound: "Outreach", sdr_reply_engaged: "Replied", sdr_statement_chase: "Statement reminder", sdr_proposal_followup: "Proposal follow-up", sdr_noshow_recovery: "Missed appointment",
};
export const triggerText = (text: string) => text.replace(/\bSDR(s?)\b/g, "sales rep$1").replace(/'([a-z]+(?:_[a-z]+)+)'/g, (_m, code: string) => `"${code.replace(/_/g, " ")}"`)
  .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, code => code.replace(/_/g, " ")).replace(/ >= ?(\d+)/g, " of $1 or more").replace(/ >?≥ ?(\d+)/g, " of $1 or more").replace(/\s*\(LB-[A-Z-]+ tag added\)/g, "");
