/** Event labels are display-only; none of these grant channel permission. */
const LABELS: Readonly<Record<string, string>> = {
  opt_in: "Opt in",
  opt_out: "Opt out",
  global_dnc: "Do not contact",
  pewc_opt_in: "Written consent recorded",
  block_auto_contact: "Automatic contact restricted",
  not_granted: "Consent not granted",
  unchecked: "Consent unchecked",
  canonical_fact: "Consent recorded",
  reachability_fact: "Reachability recorded",
};
export function consentEventLabel(action: string | null | undefined): string {
  return action && LABELS[action] || "Other consent event";
}
