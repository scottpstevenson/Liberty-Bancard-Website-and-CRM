import { formatMoney } from "@shared/crm-format";

/** Plain names for what the statement analysis stores. Other keys are turned into words. */
const LABELS: Record<string, string> = {
  processorDetected: "Current processor", processor: "Current processor", effectiveRate: "Effective rate",
  monthlyVolume: "Monthly card volume", totalVolume: "Card volume", estimatedSavings: "Estimated savings",
  monthlySavings: "Monthly savings", annualSavings: "Yearly savings", monthlyFees: "Monthly fees", totalFees: "Total fees",
  rawSummary: "Summary", summary: "Summary", avgTicket: "Average ticket", averageTicket: "Average ticket", current: "Current",
};
// Secrets, full text, record numbers and processing details are never shown.
const HIDDEN = /full.?text|raw.?text|token|password|secret|credential|account.?number|routing.?number|(^|[a-z_])(id|ids|key|hash|version|model|duration ?ms|durationms)$/i;
const MONEY = /volume|fee|saving|amount|cost|charge|ticket|total/i;

const words = (key: string) => { const text = key.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").trim().toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };

function display(key: string, value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const number = typeof value === "number" ? value : /^\$?-?[\d,]+(\.\d+)?$/.test(value.trim()) ? Number(value.replace(/[$,]/g, "")) : NaN;
  if (Number.isFinite(number) && /percent|pct/i.test(key)) return `${number}%`;
  if (Number.isFinite(number) && MONEY.test(key) && !/rate|count|number/i.test(key)) return formatMoney(number);
  return String(value);
}

/** The readable part of a saved statement analysis: up to nine label and value pairs, money formatted. */
export function statementSummaryFields(summary: unknown): Array<[label: string, value: string]> {
  const fields: Array<[string, string]> = [];
  const seen = new Set<string>();
  function visit(value: unknown, key: string, label: string, depth: number) {
    if (fields.length >= 9 || depth > 3 || value == null || value === "") return;
    if (typeof value === "object") {
      for (const [name, item] of Object.entries(value)) {
        if (HIDDEN.test(name)) continue;
        const index = Array.isArray(value), part = index ? String(Number(name) + 1) : LABELS[name] ?? words(name);
        visit(item, index ? key : name, label ? `${label}: ${part.toLowerCase()}` : part, depth + 1);
      }
      return;
    }
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return;
    const text = display(key, value), name = label || "Summary";
    if (seen.has(`${name}|${text}`)) return;
    seen.add(`${name}|${text}`); fields.push([name, text]);
  }
  visit(summary, "", "", 0);
  return fields;
}

export const STATEMENT_STATUS_LABELS: Record<string, string> = {
  received: "Received", in_review: "In review", ai_analyzed: "Analyzed", reviewed: "Reviewed", complete: "Complete", follow_up_sent: "Follow-up sent",
};
