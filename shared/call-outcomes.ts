/**
 * The results a person can choose when they log a call. Every "Log a call" form uses this one list, and reports count the
 * saved value, so a button can be renamed here but its value must stay.
 */
export const CALL_RESULTS = [
  { value: "No Answer", label: "No answer" },
  { value: "Left VM", label: "Left a voicemail" },
  { value: "Connected", label: "We spoke" },
  { value: "Callback Scheduled", label: "Call me back" },
  { value: "No Show", label: "Missed meeting" },
  { value: "Not Now (Nurture)", label: "Not now" },
] as const;

/** Offered only after "We spoke". Choosing none keeps the plain "Connected". */
export const SPOKE_RESULTS = [
  { value: "Connected - Interested", label: "Interested" },
  { value: "Connected - Needs Proposal", label: "Wants quote" },
  { value: "Connected - Not a Fit", label: "Not a fit" },
] as const;

/** Contact that was not a phone call. It is kept in the same log, so its saved value says which it was. */
export const OTHER_CONTACT = [
  { value: "meeting", label: "Meeting", did: "met", kind: "meeting" },
  { value: "email", label: "Email", did: "emailed", kind: "email" },
  { value: "sms", label: "Text message", did: "texted", kind: "text" },
] as const;
export const otherContact = (outcome: string | null | undefined) => OTHER_CONTACT.find((item) => item.value === outcome);

/** Results that older forms saved. They are no longer offered, but the history still has them. */
const EARLIER_RESULTS: Record<string, string> = {
  "Connected - Send Review Summary": "We spoke, send the statement review",
  "Did Not Answer": "No answer or voicemail",
  "Left Voicemail": "Left a voicemail",
  Voicemail: "Left a voicemail",
  voicemail: "Left a voicemail",
  "Closed Won": "They signed up",
  "Closed Lost": "They went another way",
};

export const isSpoke = (outcome: string | null | undefined): boolean => !!outcome?.startsWith("Connected");

/** The saved value in the words a person reads. */
export function callOutcomeLabel(outcome: string | null | undefined): string {
  if (!outcome) return "";
  const spoke = SPOKE_RESULTS.find((item) => item.value === outcome);
  if (spoke) return `We spoke, ${spoke.label.toLowerCase()}`;
  return CALL_RESULTS.find((item) => item.value === outcome)?.label ?? otherContact(outcome)?.label ?? EARLIER_RESULTS[outcome] ?? outcome;
}

/** How activity reports group a saved call, whichever form wrote it. */
export function classifyCallOutcome(outcome: string | null | undefined): "human_conversation" | "voicemail" | "no_answer" | "other" {
  if (!outcome) return "other";
  if (isSpoke(outcome)) return "human_conversation";
  if (["Left VM", "Left Voicemail", "Voicemail", "voicemail"].includes(outcome)) return "voicemail";
  if (["No Answer", "Did Not Answer"].includes(outcome)) return "no_answer";
  return "other";
}
