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
/** `closed` is a deal that was given up. `ended` and `suspended` are about the merchant's account itself. */
export type MerchantOutcome = "in_progress" | "live" | "declined" | "withdrawn" | "closed" | "suspended" | "ended" | "unknown";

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

/** What an account status says. Pending and review words say nothing about progress. Any other word is not guessed. */
const ACCOUNT: Record<string, "live" | "suspended" | "ended" | "none"> = {
  active: "live", suspended: "suspended", terminated: "ended", closed: "ended",
  pending: "none", under_review: "none", approved: "none",
};
export const accountPhase = (status?: string | null) => {
  const key = status?.trim().toLowerCase();
  return !key ? "none" : Object.hasOwn(ACCOUNT, key) ? ACCOUNT[key] : "unrecognized";
};

/** Only answers from the processor count. A queued or failed attempt is not proof that anything was received. */
const PROCESSOR_ANSWERED: ReadonlySet<string> = new Set(["submitted", "under_review", "approved", "more_info_needed", "declined"]);

const result = (current: MerchantStepKey | null, outcome: MerchantOutcome): MerchantProgress => {
  const at = current ? MERCHANT_STEPS.indexOf(current) : -1;
  const stopped = outcome !== "in_progress" && outcome !== "live" && outcome !== "unknown";
  const steps = MERCHANT_STEPS.map((key, i) => ({
    key, label: MERCHANT_STEP_LABEL[key],
    state: (outcome === "live" || i < at ? "done" : i > at || at < 0 ? "upcoming" : stopped ? "stopped" : "current") as MerchantStepState,
  }));
  const label = current ? MERCHANT_STEP_LABEL[current] : "";
  const summary = outcome === "live" ? "Live"
    : outcome === "ended" ? "Account closed" : outcome === "suspended" ? "Account suspended"
    : outcome === "unknown" || !current ? (outcome === "closed" ? "Closed" : outcome === "withdrawn" ? "Withdrawn" : "Progress not recorded")
    : outcome === "declined" ? `Declined at ${label}`
    : outcome === "withdrawn" ? `Withdrawn at ${label}`
    : outcome === "closed" ? `Closed at ${label}`
    : `Step ${at + 1} of ${MERCHANT_STEPS.length}: ${label}`;
  return { current, outcome, steps, doneCount: steps.filter(step => step.state === "done").length, summary };
};

/**
 * Reads the step from what is on record. The furthest proof wins, so records that lag behind never move a
 * merchant back. An account that ended or is suspended is said first, whatever stage the deal is still in.
 * Only Liberty's own approval ends Underwriting: an approved application, or with no application on record, a deal moved
 * to Approved or later.
 * A merchant ID or an answer from the processor is not that approval.
 * Missing or unfamiliar values give "unknown". They are never guessed.
 */
export function merchantProgress(input: MerchantProgressInput): MerchantProgress {
  const { dealStage, applicationStatus, boardingStatus, hasMerchantId, accountStatus } = input;
  const known: MerchantStepKey[] = [];
  const add = (step: MerchantStepKey | undefined) => { if (step) known.push(step); };
  if (dealStage && Object.hasOwn(DEAL_STAGE_STEP, dealStage)) add(DEAL_STAGE_STEP[dealStage]);
  if (applicationStatus && Object.hasOwn(APPLICATION_STEP, applicationStatus)) add(APPLICATION_STEP[applicationStatus]);
  if (hasMerchantId || (boardingStatus && PROCESSOR_ANSWERED.has(boardingStatus))) add("underwriting");
  const account = accountPhase(accountStatus);
  if (account === "live") add("live");
  let furthest = known.length ? MERCHANT_STEPS[Math.max(...known.map(step => MERCHANT_STEPS.indexOf(step)))] : null;
  // An application on record that is not approved, or was reopened because the merchant's identity changed, still needs
  // Liberty's decision even if the deal was moved on. Once the processor has approved, there is nothing left to decide.
  const undecided = !!applicationStatus && Object.hasOwn(APPLICATION_STEP, applicationStatus) && applicationStatus !== "approved";
  if (furthest === "boarding" && undecided && boardingStatus !== "approved") furthest = "underwriting";

  if (account === "ended" || account === "suspended") return result(furthest, account);
  if (account === "unrecognized" && furthest === "live") return result(null, "unknown");
  // An open account is live even when an old onboarding deal was given up.
  if (account === "live") return result("live", "live");
  if (dealStage && CLOSED_DEAL_STAGES.has(dealStage)) return result(furthest, "closed");
  if (furthest === "live") return result("live", "live");
  if (applicationStatus === "declined") return result("underwriting", "declined");
  if (applicationStatus === "withdrawn") return result("application", "withdrawn");
  if (boardingStatus === "declined") return result(furthest === "boarding" ? "boarding" : "underwriting", "declined");
  return furthest ? result(furthest, "in_progress") : result(null, "unknown");
}

/** The setup checklist is for merchants still being set up, not for a live, stopped or closed one. */
export const showSetupChecklist = (progress: MerchantProgress) => progress.outcome === "in_progress" || progress.outcome === "unknown";

export interface MerchantNextAction { title: string; detail: string; destination: "support" | "onboarding" }

/**
 * What the merchant is told to expect next. Boarding is only reached with Liberty's approval on record, so it is the
 * only place that says "approved". A closed or suspended account is said before any milestone staff typed earlier.
 */
export function merchantNextAction(progress: MerchantProgress, staffMilestone?: string | null): MerchantNextAction {
  if (progress.outcome === "ended") return { title: "Your account is closed", detail: "Contact support if you have questions or want to open an account again.", destination: "support" };
  if (progress.outcome === "suspended") return { title: "Your account is suspended", detail: "Contact support to find out why and what happens next.", destination: "support" };
  if (staffMilestone) return { title: staffMilestone, detail: "Your support team recorded this next milestone.", destination: "onboarding" };
  if (progress.outcome === "live") return { title: "Your account is active", detail: "Ask for support if something is not working.", destination: "support" };
  if (progress.outcome === "declined") return { title: "Your application was not approved", detail: "Contact support if you have questions or want to apply again.", destination: "support" };
  if (progress.outcome === "withdrawn" || progress.outcome === "closed") return { title: "Your application is closed", detail: "Contact support if you have questions or want to apply again.", destination: "support" };
  if (progress.current === "underwriting") return { title: "Your application is being reviewed", detail: "We check the business details and decide on approval. We will tell you if anything is missing.", destination: "onboarding" };
  if (progress.current === "boarding") return { title: "Your account is being set up", detail: "You are approved. Next come your equipment and your first card payments.", destination: "onboarding" };
  return { title: "Review your application checklist", detail: "See what is still needed and upload any documents we asked for.", destination: "onboarding" };
}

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
