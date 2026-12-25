import { formatBusinessDate } from "@shared/crm-format";

/** "3 hours ago" for the last month, then the date. A missing or unreadable time is never shown as a recent one. */
export function formatRelativeTime(value: string | Date | null | undefined, now = Date.now()): string {
  const at = value ? new Date(value).getTime() : NaN;
  if (Number.isNaN(at)) return "Not recorded";
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 0 || minutes > 30 * 24 * 60) return formatBusinessDate(value);
  if (minutes < 1) return "just now";
  const [count, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 24 * 60 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / 1440), "day"];
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}
