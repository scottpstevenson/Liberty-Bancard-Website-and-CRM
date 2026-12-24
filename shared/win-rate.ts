/** Below this many closed deals a percentage says more about chance than about sales. */
export const MIN_CLOSED_FOR_WIN_RATE = 5;

/**
 * One way to show a win rate. "won" and "closed" (won plus lost) are counts from the report.
 * Nothing closed: a dash. Too few: "1 of 1 closed" and why there is no percentage.
 */
export function winRateDisplay(won: number, closed: number): { value: string; note: string; percent: number | null } {
  if (!closed) return { value: "—", note: "No deals won or lost yet", percent: null };
  const counts = `${won.toLocaleString("en-US")} of ${closed.toLocaleString("en-US")} closed`;
  if (closed < MIN_CLOSED_FOR_WIN_RATE) return { value: counts, note: `A percentage appears once ${MIN_CLOSED_FOR_WIN_RATE} deals have closed`, percent: null };
  const percent = Math.round((won / closed) * 100);
  return { value: `${percent}%`, note: `${won.toLocaleString("en-US")} won of ${closed.toLocaleString("en-US")} closed deals`, percent };
}
