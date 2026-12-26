/**
 * The stored lead scores (hot, warm, cold) as the next step a person takes. The CRM shows next steps everywhere, so a
 * score word never reaches the screen. Saved values and filters keep the stored words.
 */
const STEPS: Record<string, string> = { hot: "Contact first", warm: "Contact next", cold: "Contact later", unqualified: "Not a fit" };
export const NOT_REVIEWED = "Needs review";
export const LEAD_SCORES = ["hot", "warm", "cold"] as const;
export const leadNextStep = (score: string | null | undefined): string => (score && Object.hasOwn(STEPS, score) ? STEPS[score] : NOT_REVIEWED);
/** Options for a next-step filter, first to last. */
export const LEAD_STEP_OPTIONS = LEAD_SCORES.map(score => ({ value: score as string, label: leadNextStep(score) }));
