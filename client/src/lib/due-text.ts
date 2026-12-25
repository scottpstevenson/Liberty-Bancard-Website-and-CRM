import { BUSINESS_TIMEZONE, formatBusinessDateTime, type BusinessInstant } from "@shared/business-time";
import { relativeDue } from "@shared/deal-summary";

const part = (at: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, ...options }).format(at);

/**
 * How late, or how soon, in words a rep reads at a glance: "Overdue 1 day", "Due tomorrow, 9:00 AM", "Due Mon, Dec 28, 9:00 AM".
 * Days are Eastern calendar days. `exact` is the full saved time, for a tooltip.
 */
export function dueText(value: Exclude<BusinessInstant, number>, now: Date = new Date()): { text: string; late: boolean; exact: string } | null {
  const near = relativeDue(value, now);
  if (!near) return null;
  const at = new Date(value!), clock = part(at, { hour: "numeric", minute: "2-digit" }), exact = formatBusinessDateTime(at);
  if (near.overdue) return { text: near.today ? `Overdue since ${clock} today` : near.label, late: true, exact };
  if (near.today || near.label === "Due tomorrow") return { text: `${near.label}, ${clock}`, late: false, exact };
  const sameYear = part(at, { year: "numeric" }) === part(now, { year: "numeric" });
  return { text: `Due ${part(at, { weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })}, ${clock}`, late: false, exact };
}
