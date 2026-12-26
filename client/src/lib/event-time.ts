import { BUSINESS_TIMEZONE } from "@shared/business-time";

const part = (at: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, ...options }).format(at);
const dayOf = (at: Date) => part(at, { year: "numeric", month: "2-digit", day: "2-digit" });

/** When something happened: "today 3:18 PM", "yesterday 9:00 AM", "Thu 3:07 PM" within a week, then "Dec 3" or "Dec 3, 2024". */
export function eventTimeText(value: string | Date, now: Date = new Date()): string {
  const at = new Date(value), clock = part(at, { hour: "numeric", minute: "2-digit" });
  if (dayOf(at) === dayOf(now)) return `today ${clock}`;
  if (dayOf(at) === dayOf(new Date(now.getTime() - 86_400_000))) return `yesterday ${clock}`;
  const age = now.getTime() - at.getTime();
  if (age > 0 && age < 6 * 86_400_000) return `${part(at, { weekday: "short" })} ${clock}`;
  return part(at, { month: "short", day: "numeric", ...(part(at, { year: "numeric" }) === part(now, { year: "numeric" }) ? {} : { year: "numeric" }) });
}
