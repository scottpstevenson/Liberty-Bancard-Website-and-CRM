import type { MerchantProgress } from "./merchant-progress";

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
