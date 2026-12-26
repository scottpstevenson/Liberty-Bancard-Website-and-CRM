/** One set of words for where a merchant stands with the processor, used on Boarding, Onboarding and the deal. */
export type BoardingTone = "default" | "secondary" | "destructive" | "outline";

export const BOARDING_STATUS_TEXT: Readonly<Record<string, { label: string; tone: BoardingTone }>> = {
  not_submitted: { label: "Not submitted", tone: "secondary" },
  queued: { label: "Waiting to send", tone: "secondary" },
  submitted: { label: "Submitted", tone: "secondary" },
  under_review: { label: "Under review", tone: "secondary" },
  more_info_needed: { label: "More information needed", tone: "outline" },
  approved: { label: "Approved", tone: "default" },
  declined: { label: "Declined", tone: "destructive" },
  dead_letter: { label: "Could not be sent", tone: "destructive" },
  ambiguous_reconciliation_required: { label: "Check with the processor", tone: "destructive" },
  error: { label: "Needs attention", tone: "destructive" },
};

export const boardingStatusText = (status: string | null | undefined) =>
  BOARDING_STATUS_TEXT[status ?? "not_submitted"] ?? { label: "Status not recognized", tone: "secondary" as const };

/** Stuck until a person acts. Nothing moves these on by itself. */
export const BOARDING_ATTENTION_STATUSES = ["dead_letter", "ambiguous_reconciliation_required", "error"] as const;
export const boardingNeedsAttention = (status: string | null | undefined) =>
  (BOARDING_ATTENTION_STATUSES as readonly string[]).includes(status ?? "");

const REASONS: Readonly<Record<string, string>> = {
  BOARDING_NOT_READY: "Something required was missing or not approved when it was due to go out.",
  BOARDING_PAYLOAD_INCOMPLETE: "The application is missing details the processor needs.",
  BOARDING_CASE_CHANGED: "The application changed after it was queued.",
  BOARDING_CASE_VERSION_MISSING: "The application changed after it was queued.",
  ACTIVATION_SNAPSHOT_REQUIRED: "The connection to the processor is not turned on.",
};

/** Why it is stuck and the one thing to do next. `code` is the saved send error, never shown to anyone. */
export function boardingAttention(status: string, code?: string | null): { reason: string; next: string } {
  if (status === "ambiguous_reconciliation_required") return {
    reason: "The processor may or may not have received this application.",
    next: "Ask the processor if it arrived. Do not send it again before they answer.",
  };
  if (status === "error") return {
    reason: "The last step with the processor failed.",
    next: "Refresh the status on the deal. If it fails again, ask the processor before you send anything.",
  };
  const known = Object.keys(REASONS).find((key) => code?.includes(key));
  return {
    reason: known ? REASONS[known] : "The processor refused it or could not be reached.",
    next: "Open the deal, check what is missing, then send it again.",
  };
}
