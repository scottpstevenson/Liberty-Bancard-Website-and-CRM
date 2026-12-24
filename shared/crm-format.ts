/**
 * Display formatting shared by every CRM screen, report and export.
 * Presentation only: never feed these strings back into a query or a write.
 */
import { BUSINESS_TIMEZONE, formatBusinessDateTime, type BusinessInstant } from "./business-time";

export const NOT_RECORDED = "Not recorded";

const toDate = (value: BusinessInstant): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

/** One US phone format. Numbers that are not US numbers are returned as entered. */
export function formatPhone(value: string | null | undefined, empty = NOT_RECORDED): string {
  const raw = value?.trim();
  if (!raw) return empty;
  const m = /^(?:\+?1)?([2-9]\d{2})(\d{3})(\d{4})$/.exec(raw.replace(/[\s().-]/g, ""));
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : raw;
}

/** "1 deal", "2 deals", "3 companies" (pass an irregular plural). */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** Elapsed minutes in the largest useful unit: "Less than a minute", "45 min", "7 hr", "3 days". */
export function formatDurationMinutes(minutes: number | null | undefined, empty = NOT_RECORDED): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return empty;
  const m = Math.floor(Math.abs(minutes));
  if (m < 1) return "Less than a minute";
  if (m < 60) return `${m} min`;
  if (m < 60 * 48) return `${Math.floor(m / 60)} hr`;
  return plural(Math.floor(m / 1440), "day");
}

/** Age of an instant, without the word "ago". */
export function formatAge(since: BusinessInstant, now: Date = new Date(), empty = NOT_RECORDED): string {
  const date = toDate(since);
  return date ? formatDurationMinutes((now.getTime() - date.getTime()) / 60_000, empty) : empty;
}

/**
 * Money. Without a known currency the amount is shown without a symbol and says so;
 * a missing amount is "Not recorded", never $0.
 */
export function formatMoney(value: number | string | null | undefined, options: { currency?: string | null; empty?: string; cents?: boolean } = {}): string {
  const { currency = "USD", empty = NOT_RECORDED, cents } = options;
  if (value === null || value === undefined || value === "") return empty;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return empty;
  const digits = cents ?? !Number.isInteger(amount) ? 2 : 0;
  const number = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  if (!currency) return `${amount.toLocaleString("en-US", number)} (currency not recorded)`;
  return new Intl.NumberFormat("en-US", { style: "currency", currency, ...number }).format(amount);
}

/** Percent of a total; a dash when there is nothing to measure. */
export function formatRate(part: number | null | undefined, total: number | null | undefined, digits = 0): string {
  if (part === null || part === undefined || !total) return "—";
  return `${((part / total) * 100).toFixed(digits)}%`;
}

export { formatBusinessDateTime };

/** Business-zone date only, e.g. "Dec 24, 2026". */
export function formatBusinessDate(value: BusinessInstant, empty = NOT_RECORDED): string {
  const date = toDate(value);
  return date ? new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, dateStyle: "medium" }).format(date) : empty;
}
