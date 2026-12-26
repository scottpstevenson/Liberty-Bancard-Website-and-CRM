import type { MerchantProgress } from "@shared/merchant-progress";
import type { OnboardingStep } from "@shared/schema";

export type MerchantRequest = { title: string; action: string; upload: boolean };

/**
 * What the merchant has to do for one of our setup steps, or null when the step is ours.
 * A merchant only sees their own part. The rest shows as the four steps at the top of the page.
 */
export function merchantRequest(stepName: string | null | undefined): MerchantRequest | null {
  const name = stepName?.toLowerCase() || "";
  if (/\b(review|underwriting|approval|approved)\b/.test(name)) return null;
  if (/\b(sign|signed|signature|agreement|contract|mpa)\b/.test(name)) return { title: "Sign your agreement", action: "Check your email for the agreement and sign it.", upload: false };
  if (/\b(voided check|bank letter)\b/.test(name)) return { title: "Voided check or bank letter", action: "Upload a voided check or bank letter for your deposit account.", upload: true };
  if (/\bstatements?\b/.test(name)) return { title: "Processing statement", action: "Upload your most recent processing statement.", upload: true };
  if (/\b(id|identification)\b/.test(name)) return { title: "Photo ID", action: "Upload a government-issued photo ID for the main owner.", upload: true };
  if (/\b(documents?|paperwork|bank)\b/.test(name)) return { title: "Your documents", action: "Upload the documents we asked for. They are listed under Documents.", upload: true };
  return null;
}

export const isStepDone = (step: Pick<OnboardingStep, "status">) => step.status === "completed";

/** The account stopped after it was opened. It is never shown as live, and nothing is asked for. */
export const isAccountStopped = (accountStatus: string | null | undefined) =>
  ["suspended", "closed", "terminated"].includes(accountStatus?.trim().toLowerCase() ?? "");
/** Declined, withdrawn or closed: the setup list would ask for papers nobody will read. */
export const isSetupOver = (progress: MerchantProgress | null | undefined) =>
  !!progress && !["live", "in_progress", "unknown"].includes(progress.outcome);
