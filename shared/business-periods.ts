import { easternDate, easternDayStart } from "./conversion-funnel";

/** Calendar periods of the business (America/New_York), as instants. Every report uses these; none uses the server's clock zone. */
export const businessMonth = (at: Date = new Date()): string => easternDate(at).slice(0, 7);

/** "2026-12" moved by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}
/** Midnight Eastern on the first day of the month. */
export const monthStart = (month: string): Date => easternDayStart(`${month}-01`);

/** "2026-12-24" moved by whole calendar days. */
export function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}
/** Monday of the business week that contains `at`. */
export function businessWeekStartDay(at: Date = new Date()): string {
  const day = easternDate(at), weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, weekday === 0 ? -6 : 1 - weekday);
}
/** SQL for a `timestamp without time zone` column, which stores UTC, as business wall time. */
export const businessLocalSql = (column: string): string => `((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')`;
