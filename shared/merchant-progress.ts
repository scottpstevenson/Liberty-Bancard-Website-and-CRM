/**
 * The one list of merchant steps. Every screen that shows how far a merchant has got reads it from here:
 * the stage board, the staff checklist, the field app and the merchant portal.
 *
 * Statement Analysis and Proposal happen on the sales side, before the first step.
 * Agreements and documents belong to Application, approval ends Underwriting, and the terminal belongs to
 * Boarding & Activation.
 */
import type { MerchantOnboardingStageKey } from "./schema";

export const MERCHANT_STEPS = ["application", "underwriting", "boarding", "live"] as const;
export type MerchantStepKey = typeof MERCHANT_STEPS[number];

export const MERCHANT_STEP_LABEL: Record<MerchantStepKey, string> = {
  application: "Application",
  underwriting: "Underwriting",
  boarding: "Boarding & Activation",
  live: "Live",
};

/** What happens in each step, in words a merchant can read. */
export const MERCHANT_STEP_ABOUT: Record<MerchantStepKey, string> = {
  application: "Signed agreements and required documents",
  underwriting: "Business checks and approval",
  boarding: "Account, equipment and processing setup",
  live: "Taking card payments",
};

export type MerchantStepState = "done" | "current" | "upcoming" | "stopped";
export type MerchantOutcome = "in_progress" | "live" | "declined" | "withdrawn" | "closed" | "unknown";

export interface MerchantProgressInput {
  /** Stage of the onboarding deal. */
  dealStage?: string | null;
  /** Status of the merchant application. */
  applicationStatus?: string | null;
  /** Status at the processor. */
  boardingStatus?: string | null;
  hasMerchantId?: boolean | null;
  accountStatus?: string | null;
}

export interface MerchantProgress {
  /** The open step, or the step where it stopped. Null when nothing on record says. */
  current: MerchantStepKey | null;
  outcome: MerchantOutcome;
  steps: Array<{ key: MerchantStepKey; label: string; state: MerchantStepState }>;
  doneCount: number;
  /** One plain sentence, also used by screen readers. */
  summary: string;
}

const DEAL_STAGE_STEP: Record<string, MerchantStepKey> = {
  "Contract Sent": "application",
  "Application Started": "application",
  "Application Submitted": "application",
  "Underwriting Submitted": "underwriting",
  "Approved": "boarding",
  "Terminal Ordered": "boarding",
  "Go-Live Scheduled": "boarding",
  "Live (First Batch)": "live",
  "Active (7 Days)": "live",
  "Active (30 Days)": "live",
};
const CLOSED_DEAL_STAGES: ReadonlySet<string> = new Set(["Cancelled", "Closed Lost"]);

const APPLICATION_STEP: Record<string, MerchantStepKey> = {
  draft: "application", in_progress: "application",
  submitted: "underwriting", under_review: "underwriting", declined: "underwriting",
  approved: "boarding",
};

/** Only answers from the processor count. A queued or failed attempt is not proof that anything was received. */
const PROCESSOR_ANSWERED: ReadonlySet<string> = new Set(["submitted", "under_review", "approved", "more_info_needed", "declined"]);

const result = (current: MerchantStepKey | null, outcome: MerchantOutcome): MerchantProgress => {
  const at = current ? MERCHANT_STEPS.indexOf(current) : -1;
  const stopped = outcome === "declined" || outcome === "withdrawn" || outcome === "closed";
  const steps = MERCHANT_STEPS.map((key, i) => ({
    key, label: MERCHANT_STEP_LABEL[key],
    state: (outcome === "live" || i < at ? "done" : i > at || at < 0 ? "upcoming" : stopped ? "stopped" : "current") as MerchantStepState,
  }));
  const label = current ? MERCHANT_STEP_LABEL[current] : "";
  const summary = outcome === "live" ? "Live"
    : outcome === "unknown" || !current ? (outcome === "closed" ? "Closed" : outcome === "withdrawn" ? "Withdrawn" : "Progress not recorded")
    : outcome === "declined" ? `Declined at ${label}`
    : outcome === "withdrawn" ? `Withdrawn at ${label}`
    : outcome === "closed" ? `Closed at ${label}`
    : `Step ${at + 1} of ${MERCHANT_STEPS.length}: ${label}`;
  return { current, outcome, steps, doneCount: steps.filter(step => step.state === "done").length, summary };
};

/**
 * Reads the step from what is on record. The furthest proof wins, so records that lag behind never move a
 * merchant back. A merchant ID alone means the account is being set up, not that it is live.
 * Missing or unfamiliar values give "unknown". They are never guessed.
 */
export function merchantProgress(input: MerchantProgressInput): MerchantProgress {
  const { dealStage, applicationStatus, boardingStatus, hasMerchantId, accountStatus } = input;
  const known: MerchantStepKey[] = [];
  const add = (step: MerchantStepKey | undefined) => { if (step) known.push(step); };
  if (dealStage && Object.hasOwn(DEAL_STAGE_STEP, dealStage)) add(DEAL_STAGE_STEP[dealStage]);
  if (applicationStatus && Object.hasOwn(APPLICATION_STEP, applicationStatus)) add(APPLICATION_STEP[applicationStatus]);
  if (hasMerchantId || (boardingStatus && PROCESSOR_ANSWERED.has(boardingStatus))) add("boarding");
  if (accountStatus === "active") add("live");
  const furthest = known.length ? MERCHANT_STEPS[Math.max(...known.map(step => MERCHANT_STEPS.indexOf(step)))] : null;

  if (dealStage && CLOSED_DEAL_STAGES.has(dealStage)) return result(furthest, "closed");
  if (furthest === "live") return result("live", "live");
  if (applicationStatus === "declined") return result("underwriting", "declined");
  if (applicationStatus === "withdrawn") return result("application", "withdrawn");
  if (boardingStatus === "declined") return result("boarding", "declined");
  return furthest ? result(furthest, "in_progress") : result(null, "unknown");
}

/** The setup checklist is for merchants still being set up. */
export const showSetupChecklist = (progress: MerchantProgress) => progress.outcome !== "live";

/** The detailed staff tasks, grouped inside the four steps. */
export const STEP_OF_TASK: Record<MerchantOnboardingStageKey, MerchantStepKey> = {
  application_started: "application", docs_requested: "application", docs_received: "application",
  underwriting: "underwriting", approved: "underwriting",
  equipment_terminal: "boarding", training: "boarding", go_live: "boarding",
  first_batch_processed: "live", support_handoff: "live",
};

/** Setup rows made by automations use free text. Unfamiliar names return null and stay ungrouped. */
const STEP_OF_NAMED_ROW: Record<string, MerchantStepKey> = {
  "welcome & kickoff": "application", "contract sent": "application", "application submitted": "application",
  "documents collected": "application", "underwriting review": "underwriting", "underwriting submitted": "underwriting",
  "approved": "underwriting", "terminal ordered": "boarding", "go-live scheduled": "boarding", "live & processing": "live",
};
export function stepOfNamedRow(name: string): MerchantStepKey | null {
  const key = name.trim().toLowerCase();
  return Object.hasOwn(STEP_OF_NAMED_ROW, key) ? STEP_OF_NAMED_ROW[key] : null;
}
