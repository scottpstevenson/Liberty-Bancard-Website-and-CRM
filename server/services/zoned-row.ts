/** Timestamps read through jsonb or raw SQL come back without a zone ("2026-12-24T05:14:38.816941"). They are stored in
 *  UTC, but a browser reads that text as local time: dates shift, deadlines look hours away, and a version compared or
 *  sent back for a conflict check never matches. This rewrites them as the ISO text every other route returns. */
export function zonedRow<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => {
    const match = typeof value === "string" ? /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(?:\+00(?::00)?)?$/.exec(value) : null;
    return [key, match ? new Date(`${match[1]}T${match[2]}Z`).toISOString() : value];
  })) as T;
}
