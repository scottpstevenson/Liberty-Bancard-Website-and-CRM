import { MERCHANT_STEP_LABEL, accountPhase, stepOfNamedRow, type MerchantProgress } from "@shared/merchant-progress";
import type { OnboardingStep } from "@shared/schema";

export type MerchantRequest = { title: string; action: string; upload: boolean };

/** Work Liberty does itself. Everything else on the list is shown to the merchant, by its own name if we have no better words. */
const OUR_WORK = /\b(welcome|kickoff|terminal|equipment|training|go[- ]?live|live|boarding|batch|hand-?off|merchant id|mid)\b/;

/**
 * What the merchant has to do for one of our setup steps, or null when the step is ours.
 * A merchant only sees their own part. The rest shows as the four steps at the top of the page.
 */
export function merchantRequest(stepName: string | null | undefined): MerchantRequest | null {
  const name = stepName?.toLowerCase() || "";
  if (!name.trim() || /\b(review|underwriting|approval|approved)\b/.test(name)) return null;
  if (/\b(sign|signed|signature|agreement|contract|mpa)\b/.test(name)) return { title: "Sign your agreement", action: "Check your email for the agreement and sign it.", upload: false };
  if (/\b(voided check|bank letter)\b/.test(name)) return { title: "Voided check or bank letter", action: "Upload a voided check or bank letter for your deposit account.", upload: true };
  if (/\bstatements?\b/.test(name)) return { title: "Processing statement", action: "Upload your most recent processing statement.", upload: true };
  if (/\b(id|identification)\b/.test(name)) return { title: "Photo ID", action: "Upload a government-issued photo ID for the main owner.", upload: true };
  if (/\b(documents?|paperwork|bank)\b/.test(name)) return { title: "Your documents", action: "Upload the documents we asked for. They are listed under Documents.", upload: true };
  if (OUR_WORK.test(name) || stepOfNamedRow(name)) return null;
  return { title: stepName!.trim(), action: "Upload it under Documents. Message support if you are not sure what to send.", upload: true };
}

export const isStepDone = (step: Pick<OnboardingStep, "status">) => step.status === "completed";

/** The account was open and has stopped. It is never shown as live, and nothing is asked for. */
export const isAccountStopped = (accountStatus: string | null | undefined) => ["suspended", "ended"].includes(accountPhase(accountStatus));
/** Declined, withdrawn or stopped: the setup list would ask for papers nobody will read. */
export const isSetupOver = (progress: MerchantProgress | null | undefined) =>
  !!progress && !["live", "in_progress", "unknown"].includes(progress.outcome);

/**
 * The one account status, in the merchant's words. It comes from the same progress as the four steps, so the two never
 * disagree. Before the progress is read, only an open, suspended or closed account is named.
 */
export function accountState(progress: MerchantProgress | null | undefined, accountStatus: string | null | undefined): { label: string; tone: "live" | "setup" | "stopped" } {
  const phase = accountPhase(accountStatus);
  const outcome = progress?.outcome ?? (phase === "none" || phase === "unrecognized" ? "unknown" : phase);
  switch (outcome) {
    case "live": return { label: "Active", tone: "live" };
    case "suspended": return { label: "Suspended", tone: "stopped" };
    case "ended": return { label: "Closed", tone: "stopped" };
    case "declined": return { label: "Not approved", tone: "stopped" };
    case "withdrawn": case "closed": return { label: "Application closed", tone: "stopped" };
    case "in_progress": return { label: progress?.current ? MERCHANT_STEP_LABEL[progress.current] : "Being set up", tone: "setup" };
    case "unknown": return { label: "Being set up", tone: "setup" };
  }
}

/** Nothing about the processor reads as an approval before Liberty has approved. A request for information is always shown. */
export const showProcessorAnswer = (progress: MerchantProgress | null | undefined, boardingStatus: string | null | undefined) =>
  !!boardingStatus && boardingStatus !== "not_submitted"
  && (boardingStatus === "more_info_needed" ? !isSetupOver(progress) : progress?.current === "boarding" || progress?.current === "live");
