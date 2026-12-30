/** The largest file one upload may hold. The server enforces it and the pages say it. */
export const MAX_UPLOAD_MB = 10;

/** The most files one application may hold. */
export const MAX_APPLICATION_DOCUMENTS = 12;

/** What a merchant can say a file is, and the type it is stored under. Only a statement goes to the statement reader. */
const TYPE_OF_CATEGORY = {
  Statement: "merchant_statement", "Voided Check": "voided_check", "Photo ID": "government_id", "Bank Statement": "bank_statement",
  "EIN Letter": "ein_letter", "Signed Proposal": "signed_proposal", KYC: "kyc", Other: "other",
} as const;
export type MerchantUploadCategory = keyof typeof TYPE_OF_CATEGORY;
export const MERCHANT_UPLOAD_CATEGORIES = Object.keys(TYPE_OF_CATEGORY) as MerchantUploadCategory[];

/** Null when the choice is missing or not one of ours. It is never guessed. */
export const merchantUploadType = (category: unknown) =>
  typeof category === "string" && Object.hasOwn(TYPE_OF_CATEGORY, category) ? TYPE_OF_CATEGORY[category as MerchantUploadCategory] : null;

/** Said wherever a message asks a merchant for documents. Email and text are not safe places for them. */
export const DOCUMENT_SAFETY_NOTE = "Please do not send documents, bank details or ID by email or text.";
