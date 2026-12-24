import { plainLabel } from "./plain-label";

const LABELS: Record<string, string> = { "company created": "Company added", "company updated": "Company details changed", "company owner changed": "Owner changed", "company identity proposed": "Business link proposed", "company identity reviewed": "Business link reviewed", "company identity archive": "Business link changed", "company hierarchy change": "Parent company changed", "ma event created": "Ownership event added", "ma event deleted": "Ownership event deleted", "company associations": "Contacts changed" };
/** A recorded change as a person would say it. One added later still reads as words, never as its code. */
export const companyChangeLabel = (action: string) => LABELS[action.replaceAll("_", " ").trim().toLowerCase()] ?? plainLabel(action, "Change recorded");
