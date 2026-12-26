/**
 * Whether staff may call, email or text a person, from the columns that record a refusal or a dead address. Every screen that
 * offers one of those actions reads it here, so none of them can miss a stop that another one shows. It never grants
 * anything: automatic sending keeps its own, stricter server checks.
 */
export type ReachFacts = {
  doNotContact?: boolean | null; dncReason?: string | null; optOutStatus?: string | null; optOutChannel?: string | null;
  optedOutEmail?: boolean | null; unsubscribeStatus?: string | null; emailStatus?: string | null; complaintStatus?: string | null;
  bounceStatus?: string | null; smsStatus?: string | null; smsConsentStatus?: string | null; suppressionReason?: string | null;
};
export type ReachStop = { reason: string; /** The person said no, as opposed to an address that does not work. */ refused: boolean };
export type ContactReach = { call: ReachStop | null; email: ReachStop | null; text: ReachStop | null };

const is = (value: string | null | undefined, ...options: string[]) => options.includes(String(value ?? "").trim().toLowerCase());
const refused = (reason: string): ReachStop => ({ reason, refused: true });
const broken = (reason: string): ReachStop => ({ reason, refused: false });

export function contactReach(contact: ReachFacts): ContactReach {
  if (contact.doNotContact) { const stop = refused("Marked do not contact"); return { call: stop, email: stop, text: stop }; }
  const optedOut = is(contact.optOutStatus, "opted_out"), one = is(contact.optOutChannel, "email", "sms", "text");
  return {
    // An opt-out that names no single channel covers all of them.
    call: optedOut && !one ? refused("Marked as opted out") : null,
    email: contact.optedOutEmail || is(contact.unsubscribeStatus, "unsubscribed") || is(contact.emailStatus, "opted_out", "unsubscribed") ? refused("Marked as opted out of email")
      : optedOut ? refused("Marked as opted out")
      : is(contact.complaintStatus, "reported") ? refused("Reported an email as spam")
      : is(contact.bounceStatus, "hard") || is(contact.emailStatus, "bounced", "invalid") ? broken("Email address does not work")
      : is(contact.emailStatus, "blocked", "unsafe") || contact.suppressionReason?.trim() ? broken("Email is blocked for this contact") : null,
    text: is(contact.smsStatus, "opted_out") || is(contact.smsConsentStatus, "opted_out") ? refused("Marked as opted out of texts")
      : optedOut ? refused("Marked as opted out")
      : is(contact.smsConsentStatus, "a2p_blocked") ? broken("Texts are blocked for this number") : null,
  };
}
/** What to say while automatic texts and emails are paused. Nothing for someone who refused everything: the pause changes nothing for them. */
export function pauseNote(contact: ReachFacts & { phone?: string | null }): string | null {
  const { call, email, text } = contactReach(contact);
  if (call && email && text) return null;
  return contact.phone?.trim() && !call ? "Texts and emails are paused. You can still call." : "Texts and emails are paused.";
}
/**
 * How a refusal got on the record. An import or the system can set the same flag as the person themself, so staff see which it was
 * before they rely on it. An unknown source is said to be unknown, never guessed.
 */
export function optOutSource(source: string | null | undefined, method?: string | null): string {
  const code = String(source ?? "").trim().toLowerCase();
  if (!code) return "Where this came from was not recorded";
  if (/csv|import/.test(code)) return "From an imported list";
  // Before the confirm button existed, opening the link was enough, and a mail scanner can open a link.
  if (/unsubscribe|email_footer/.test(code)) return method ? "They chose to unsubscribe from one of our emails" : "The unsubscribe link in one of our emails was opened";
  if (/complaint/.test(code)) return "They reported an email as spam";
  if (/stop_or_angry/.test(code)) return "A team member marked it from a message they sent";
  if (/feedback|bounce/.test(code)) return "Reported by the email or text service";
  if (/quality|remediation|backfill|migration/.test(code)) return "Set by a data clean-up";
  if (/form|quiz|website|preference/.test(code)) return "From a form on the website";
  if (/manual|admin|staff|operator|contacts-put/.test(code)) return "Set by a team member";
  return "Where this came from is not clear";
}
/** Each distinct reason once, refusals first. */
export function reachReasons(reach: ContactReach): string[] {
  const stops = [reach.call, reach.email, reach.text].filter((stop): stop is ReachStop => stop !== null);
  return [...new Set([...stops.filter(stop => stop.refused), ...stops.filter(stop => !stop.refused)].map(stop => stop.reason))];
}
