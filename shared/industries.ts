/**
 * The one industry list the CRM offers. These are the labels the lead work gives every business
 * (server/services/sdr/vertical-constants.ts); a test keeps the two the same.
 */
import { resolveContactTargetVertical } from "./contact-vertical-taxonomy";

export const INDUSTRIES = [
  "Restaurant", "Food/Beverage", "Retail", "Auto", "Healthcare", "Salon/Spa", "Fitness/Recreation", "Construction", "Cleaning Services",
  "Professional Services", "Legal", "Accounting", "Insurance", "Real Estate", "Hospitality", "Transportation", "Marketing/Media",
  "Technology", "Education", "Manufacturing", "Other",
] as const;
export type Industry = typeof INDUSTRIES[number];

/** Names older records were saved with. The records keep them; lists show and find them under the current name. */
const OLD_NAMES: Partial<Record<Industry, readonly string[]>> = {
  Auto: ["Automotive", "Auto Repair"],
  Healthcare: ["Medical/Dental/Medspa", "Medical", "Dental", "Med Spa", "Medspa"],
  "Salon/Spa": ["Salon", "Beauty/Spa", "Salon / Spa", "Salon/Beauty"],
  "Fitness/Recreation": ["Gym", "Fitness", "Gym/Fitness"],
  Construction: ["Construction/Trades/Home Services", "Home Services", "Landscaping"],
  "Cleaning Services": ["Cleaning", "Cleaning Service"],
  Hospitality: ["Hotel", "Hotel/Lodging"],
};
const key = (value: string) => value.trim().toLowerCase().replace(/[_\s]+/g, " ");
const names = new Map<string, Industry>();
for (const industry of INDUSTRIES) for (const name of [industry, ...(OLD_NAMES[industry] ?? [])]) names.set(key(name), industry);

/** The current name for a saved industry. A value the list does not know stays as written. */
export const industryName = (value: string): string => names.get(key(value)) ?? value;

/** Every spelling a record in this industry may carry, lower case, for a filter that must find older records too. */
export function industrySpellings(value: string): string[] {
  const industry = industryName(value) as Industry;
  return [...new Set([industry, ...(OLD_NAMES[industry] ?? [])].map(key))];
}

/**
 * The industry to show for a contact. The server sends the outreach group it checked (five broad groups, or none) and the
 * saved label. The saved label is more exact, so it wins unless checked evidence put the contact in a different group.
 */
export function contactIndustry(checked: string | null | undefined, saved: string | null | undefined): string | null {
  const label = saved?.trim();
  if (label && (!checked || resolveContactTargetVertical(label) === checked)) return industryName(label);
  return checked ? industryName(checked) : null;
}
