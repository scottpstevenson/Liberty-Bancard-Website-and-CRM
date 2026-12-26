/** Days a merchant has waited on the processor. The count stops on the day the processor decided. */
const DAY = 24 * 60 * 60 * 1000;
const DECIDED = new Set(["approved", "declined"]);

/** When the processor decided. Null while it is still deciding, and when the day was never written down. */
export function boardingDecidedAt(deal: { boardingStatus?: string | null; boardingApprovedAt?: Date | string | null; boardingLog?: unknown }): Date | null {
  const status = deal.boardingStatus ?? "";
  if (!DECIDED.has(status)) return null;
  if (status === "approved" && deal.boardingApprovedAt) return new Date(deal.boardingApprovedAt);
  // Later status checks repeat the same answer, so the decision is the first of the closing run of matching answers.
  let decided: Date | null = null;
  const log = Array.isArray(deal.boardingLog) ? deal.boardingLog as Array<{ status?: string; timestamp?: string }> : [];
  for (const entry of [...log].reverse()) {
    if (!entry?.status) continue;
    if (entry.status !== status) break;
    const at = new Date(entry.timestamp ?? "");
    if (!Number.isNaN(at.getTime())) decided = at;
  }
  return decided;
}

export function boardingWaitDays(deal: Parameters<typeof boardingDecidedAt>[0] & { boardingSubmittedAt?: Date | string | null }, now: number): number | null {
  if (!deal.boardingSubmittedAt) return null;
  const decided = boardingDecidedAt(deal);
  // Decided, but nobody recorded when: no number is better than one that keeps growing.
  if (!decided && DECIDED.has(deal.boardingStatus ?? "")) return null;
  return Math.max(0, Math.floor(((decided?.getTime() ?? now) - new Date(deal.boardingSubmittedAt).getTime()) / DAY));
}
