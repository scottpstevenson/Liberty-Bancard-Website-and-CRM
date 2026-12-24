/** When the staff email about a new request needs a second look. "Sent" only ever means a mail server accepted it. */
export const STAFF_ALERT_TARGET_SECONDS = 60;
export type StaffAlertProblem = "not_confirmed" | "waiting" | "late";

export function staffAlertProblem(alert: { state: string; createdAt: string | Date | null; dispatchedAt: string | Date | null }, now = Date.now()): StaffAlertProblem | null {
  if (alert.state === "failed" || alert.state === "uncertain") return "not_confirmed";
  const created = alert.createdAt ? new Date(alert.createdAt).getTime() : NaN;
  if (!Number.isFinite(created)) return null;
  const late = (until: number) => until - created > STAFF_ALERT_TARGET_SECONDS * 1000;
  if (alert.state === "pending" || alert.state === "attempting") return late(now) ? "waiting" : null;
  const sent = alert.dispatchedAt ? new Date(alert.dispatchedAt).getTime() : NaN;
  return Number.isFinite(sent) && late(sent) ? "late" : null;
}
