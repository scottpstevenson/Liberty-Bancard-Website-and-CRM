import { formatBusinessDate } from "@shared/crm-format";

export function getStatusBadgeVariant(status: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
  switch (status?.toLowerCase()) {
    case "active": return "default";
    case "pending": return "secondary";
    case "under_review": return "outline";
    case "suspended": case "closed": case "terminated": return "destructive";
    default: return "secondary";
  }
}

export function getStatusLabel(status: string | null | undefined): string {
  switch (status?.toLowerCase()) {
    case "active": return "Active";
    case "pending": return "Pending review";
    case "under_review": return "Under review";
    case "suspended": return "Suspended";
    case "closed": case "terminated": return "Closed";
    default: return "In progress";
  }
}

export function getStatusColor(status: string | null | undefined): string {
  switch (status?.toLowerCase()) {
    case "active": return "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800";
    case "under_review": return "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800";
    case "suspended": case "closed": case "terminated": return "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800";
    default: return "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800";
  }
}

export function getStatusTextColor(status: string | null | undefined): string {
  switch (status?.toLowerCase()) {
    case "active": return "text-emerald-700 dark:text-emerald-300";
    case "under_review": return "text-blue-700 dark:text-blue-300";
    case "suspended": case "closed": case "terminated": return "text-red-700 dark:text-red-300";
    default: return "text-amber-700 dark:text-amber-300";
  }
}

export const formatDate = (date: string | Date | null | undefined) => formatBusinessDate(date);
export const asNumber = (value: string | null | undefined) => { const n = Number(String(value ?? "").replace(/[$,\s]/g, "")); return value && Number.isFinite(n) ? n : null; };

// The stored category names stay as they are; only the wording on screen changes.
export const MERCHANT_DOC_LABELS: Record<string, string> = {
  Statement: "Processing statement", "Voided Check": "Voided check", "Bank Statement": "Bank statement",
  "EIN Letter": "Tax ID (EIN) letter", "Signed Proposal": "Signed proposal", KYC: "Other identity document",
};
