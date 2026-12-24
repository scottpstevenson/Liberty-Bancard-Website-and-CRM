/**
 * What an uploaded file says it is, from its own name. The statement form accepts any PDF or photo, so the form it came
 * through is not evidence: a name that does not settle the question is filed as "Needs type" for a person to decide.
 */
export const NEEDS_TYPE = "Needs type";

// Order matters: "bank statement" and "merchant application" must be read before the general "statement" and "merchant" words.
const NAMED_TYPES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bvoid(ed)?( business)? (check|cheque)\b/, "Voided Check"],
  [/\bbank (account )?(statement|stmt)s?\b|\b(checking|savings)( account)? (statement|stmt)s?\b/, "Bank Statement"],
  [/\b(photo id|passport|drivers? licen[cs]e|government id)\b/, "Photo ID"],
  [/\b(ein letter|cp ?575|147 ?c|ss ?4)\b/, "EIN Letter"],
  [/\bapplication\b/, "Application"],
  [/\b(processing|processor|merchant|card|credit card|interchange|month(ly)?|square|stripe|clover|toast|fiserv|worldpay|heartland|elavon|paysafe|payarc|tsys)\b.*\b(statement|stmt)s?\b|\b(statement|stmt)s?\b.*\b(processing|processor|merchant)\b/, "Processing Statement"],
];

export function uploadedFileCategory(fileName: string | null | undefined): string {
  const words = (fileName ?? "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return NAMED_TYPES.find(([pattern]) => pattern.test(words))?.[1] ?? NEEDS_TYPE;
}
