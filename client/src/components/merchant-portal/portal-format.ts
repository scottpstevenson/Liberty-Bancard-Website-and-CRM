import { formatBusinessDate } from "@shared/crm-format";

/** Colors for the one account status. */
export const ACCOUNT_TONE = {
  live: { badge: "default", box: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800" },
  setup: { badge: "secondary", box: "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800" },
  stopped: { badge: "destructive", box: "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800" },
} as const;

export const formatDate = (date: string | Date | null | undefined) => formatBusinessDate(date);
export const asNumber = (value: string | null | undefined) => { const n = Number(String(value ?? "").replace(/[$,\s]/g, "")); return value && Number.isFinite(n) ? n : null; };

// The stored category names stay as they are; only the wording on screen changes.
export const MERCHANT_DOC_LABELS: Record<string, string> = {
  Statement: "Processing statement", "Voided Check": "Voided check", "Bank Statement": "Bank statement",
  "EIN Letter": "Tax ID (EIN) letter", "Signed Proposal": "Signed proposal", KYC: "Other identity document",
};
