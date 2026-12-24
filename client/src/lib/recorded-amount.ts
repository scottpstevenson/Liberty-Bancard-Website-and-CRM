import { NOT_RECORDED, formatMoney } from "@shared/crm-format";

/**
 * Amounts read from processor statement files. Those files carry no currency, so the number is
 * shown without a symbol; the screen says once that no currency is recorded. Never assume dollars.
 */
export const CURRENCY_NOTE = "The statement files do not say which currency they use, so amounts are shown without a currency symbol.";

/** Table cell: "1,234.50", or "Not recorded". */
export function recordedAmount(value: number | string | null | undefined, empty = NOT_RECORDED): string {
  if (value === null || value === undefined || (typeof value === "string" && !/^[+-]?\d+(?:\.\d+)?$/.test(value.trim()))) return empty;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : empty;
}

/** Stand-alone figure: says that the currency is not recorded. */
export function recordedFigure(value: number | string | null | undefined, empty = NOT_RECORDED): string {
  return recordedAmount(value, "") ? formatMoney(value, { currency: null, cents: true }) : empty;
}

/** Whole cents kept as text by the server, with the currency stored on the statement. */
export function centsAmount(cents: string | null | undefined, currency: string | null | undefined): string {
  if (!cents || !/^-?\d+$/.test(cents)) return NOT_RECORDED;
  const value = BigInt(cents), absolute = value < 0n ? -value : value;
  const text = `${(absolute / 100n).toLocaleString("en-US")}.${String(absolute % 100n).padStart(2, "0")}`;
  const symbol = currency ? new Intl.NumberFormat("en-US", { style: "currency", currency }).formatToParts(0).find(p => p.type === "currency")?.value : null;
  return `${value < 0n ? "−" : ""}${symbol ?? ""}${text}${symbol ? "" : " (currency not recorded)"}`;
}

/** "2026-11" as "November 2026". Accounting months are calendar labels, not instants. */
export function monthLabel(month: string | null | undefined, empty = "Month not recorded"): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? "");
  return match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : month || empty;
}
