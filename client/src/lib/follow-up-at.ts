import { instantToBusinessInput } from "@shared/business-time";

/** Business wall time, the given number of days from now, as a `datetime-local` value. A weekend moves to Monday. */
export function followUpAt(days: number, now = new Date(), time = "09:00"): string {
  const day = new Date(`${instantToBusinessInput(now).slice(0, 10)}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
  return `${day.toISOString().slice(0, 10)}T${time}`;
}
