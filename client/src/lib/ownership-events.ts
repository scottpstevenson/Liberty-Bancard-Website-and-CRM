import { businessDayKey } from "@shared/business-time";
import { formatBusinessDate, NOT_RECORDED } from "@shared/crm-format";

/** What the server accepts, in the order people are asked. */
export const ownershipEventTypes = { acquired: "Acquired", merged_into: "Merged", rebranded: "Rebranded", spun_off: "Split off", closed: "Closed down" } as const;
/** Rows saved before the list above was fixed still read as words. */
export const ownershipEventLabel = (type: string) => (ownershipEventTypes as Record<string, string>)[type] ?? (type === "ownership_change" ? "Ownership change" : "Ownership event");

/**
 * A sale or merger has a calendar day, not a time. It is stored as midnight, so reading it in the business time zone lands on the
 * evening before; read the day itself instead.
 */
export function calendarDay(value: string | Date | null | undefined): string {
  const day = value instanceof Date ? (Number.isFinite(value.getTime()) ? value.toISOString() : "") : String(value ?? "");
  const match = /^\d{4}-\d{2}-\d{2}/.exec(day);
  return match ? formatBusinessDate(`${match[0]}T17:00:00Z`) : NOT_RECORDED;
}
/** Today for a date field, on the business calendar: UTC is already tomorrow in the evening. */
export const todayForInput = (now: Date = new Date()) => businessDayKey(now) ?? "";
