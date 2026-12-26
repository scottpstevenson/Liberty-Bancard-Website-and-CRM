import type { OnboardingStep } from "@shared/schema";

export type MerchantRequest = { action: string; upload: boolean };

/**
 * What the merchant has to do for one of our setup steps, or null when the step is ours.
 * A merchant only sees their own part. The rest shows as the four steps at the top of the page.
 */
export function merchantRequest(stepName: string | null | undefined): MerchantRequest | null {
  const name = stepName?.toLowerCase() || "";
  if (/\b(review|underwriting|approval|approved)\b/.test(name)) return null;
  if (/\b(sign|signed|signature|agreement|contract|mpa)\b/.test(name)) return { action: "Check your email for the agreement and sign it.", upload: false };
  if (/\b(voided check|bank letter)\b/.test(name)) return { action: "Upload a voided check or bank letter for your deposit account.", upload: true };
  if (/\bstatements?\b/.test(name)) return { action: "Upload your most recent processing statement.", upload: true };
  if (/\b(id|identification)\b/.test(name)) return { action: "Upload a government-issued photo ID for the main owner.", upload: true };
  if (/\b(documents?|paperwork|bank)\b/.test(name)) return { action: "Upload the documents we asked for. They are listed under Documents.", upload: true };
  return null;
}

export const isStepDone = (step: Pick<OnboardingStep, "status">) => step.status === "completed";
