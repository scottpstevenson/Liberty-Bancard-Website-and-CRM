import { plainLabel } from "@/lib/plain-label";

/** Stages of an automatically found lead, in the words a sales owner uses. */
const STAGES: Record<string, string> = {
  DISCOVERED: "Found", ENRICHING: "Finding details", ENRICHED: "Details found", DEDUPED: "Duplicates removed", CLASSIFIED: "Sorted",
  MEETING_SET: "Meeting set", CLOSED_WON: "Won", CLOSED_LOST: "Lost", SUPPRESSED: "Do not contact",
};
export const sdrStageLabel = (stage: string | null | undefined) => STAGES[stage ?? ""] ?? plainLabel(stage);

/** Every search started from this hub is refused by the server, so the buttons say so instead of failing. */
export const SEARCH_OFF_REASON = "Searches cannot be started from here. Use Prospecting, where the approval and spending checks are.";
