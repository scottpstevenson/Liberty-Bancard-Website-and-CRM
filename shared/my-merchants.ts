import type { MerchantOutcome, MerchantProgress } from "./merchant-progress";

/** One signed merchant as its rep sees it. Read-only: no bank details, documents, file names or merchant ID. */
export interface MyMerchant {
  dealId: number;
  /** Null when the contact belongs to someone else, so the name is shown without a link that would be refused. */
  contactId: number | null;
  merchantName: string;
  stage: string | null;
  progress: MerchantProgress;
  /** When the deal moved into its current stage. Null when that was before moves were recorded. */
  stageEnteredAt: string | null;
  /** Null when the document checklist was never started. */
  missing: string[] | null;
}

export const MY_MERCHANT_GROUPS = ["Getting set up", "Live", "Stopped"] as const;
/** Every outcome has a group, so no merchant can drop off the list. */
export const MY_MERCHANT_GROUP: Record<MerchantOutcome, typeof MY_MERCHANT_GROUPS[number]> = {
  in_progress: "Getting set up", unknown: "Getting set up", live: "Live",
  declined: "Stopped", withdrawn: "Stopped", closed: "Stopped", suspended: "Stopped", ended: "Stopped",
};
