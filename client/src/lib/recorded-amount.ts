import { NOT_RECORDED, formatMoney } from "@shared/crm-format";

/**
 * Amounts read from processor statement files. The files themselves carry no currency. A dollar sign appears only when
 * someone recorded the statement as US dollars; otherwise the number stands alone and the screen says why. Never assume dollars.
 */
export const CURRENCY_NOTE = "A dollar sign is shown only when the statement was recorded as US dollars.";
export const isUsd = (currency: string | null | undefined) => currency === "USD";

/** Table cell: "1,234.50", "$1,234.50" when the statement is recorded as US dollars, or "Not recorded". */
export function recordedAmount(value: number | string | null | undefined, empty = NOT_RECORDED, currency?: string | null): string {
  if (value === null || value === undefined || (typeof value === "string" && !/^[+-]?\d+(?:\.\d+)?$/.test(value.trim()))) return empty;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return empty;
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return amount.toLocaleString("en-US", isUsd(currency) ? { ...digits, style: "currency", currency: "USD" } : digits);
}

/** Amount inside a sentence: says so when the currency is not recorded, because no nearby heading does. */
export function amountWithNote(value: number | string | null | undefined, currency: string | null | undefined): string {
  const amount = recordedAmount(value, "", currency);
  return !amount ? NOT_RECORDED : isUsd(currency) ? amount : `${amount} (currency not recorded)`;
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
