/** Reply dates are whole days stored at midnight UTC. A case is late only once its day has ended in New York. */
export const MAX_CHARGEBACK_FILES = 10;
export const CHARGEBACK_EVIDENCE = [
  { key: "receipt", label: "Receipt or signed order", hint: "Shows what was bought, when and for how much." },
  { key: "delivery", label: "Proof of delivery or finished work", hint: "A tracking record, signed delivery slip or photo of the work." },
  { key: "messages", label: "Messages with the customer", hint: "Emails or texts about this sale." },
  { key: "terms", label: "Refund or cancellation terms", hint: "The terms the customer saw or signed." },
] as const;
export type ChargebackEvidenceKey = (typeof CHARGEBACK_EVIDENCE)[number]["key"];

type Dated = { id: number; status: string; responseDeadline: string | Date | null; transactionDate: string | Date };
const businessDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** Won, lost or already answered: there is nothing left to send. */
export const chargebackSettled = (status: string) => ["Won", "Lost", "Responded"].includes(status);

export function chargebackDue(row: Pick<Dated, "status" | "responseDeadline">, now = new Date()): { state: "settled" | "late" | "today" | "open" | "undated"; days: number | null } {
  if (chargebackSettled(row.status)) return { state: "settled", days: null };
  if (!row.responseDeadline) return { state: "undated", days: null };
  const days = Math.round((Date.parse(new Date(row.responseDeadline).toISOString().slice(0, 10)) - Date.parse(businessDay.format(now))) / 86_400_000);
  return { state: days < 0 ? "late" : days === 0 ? "today" : "open", days };
}

/** Late first, then due today, then the nearest date. Cases with nothing left to do go last, newest first. */
export function byChargebackUrgency<T extends Dated>(rows: readonly T[], now = new Date()): T[] {
  const rank = (row: T) => { const due = chargebackDue(row, now); return due.state === "settled" ? 2e9 : due.days ?? 1e9; };
  return [...rows].sort((a, b) => rank(a) - rank(b) || new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime() || b.id - a.id);
}
