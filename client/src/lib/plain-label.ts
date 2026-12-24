import { NOT_RECORDED } from "@shared/crm-format";

const FIXED: Record<string, string> = { ghl: "GoHighLevel", sms: "Text message", sunbiz: "Florida registry", csv: "CSV", ai: "AI", sfp: "SFP", api: "API", mcc: "MCC", dnc: "Do not contact" };

/** Stored codes as words: "FOLLOW_UP_PROPOSAL" reads "Follow up proposal", "ghl_sync" reads "GoHighLevel sync". */
export function plainLabel(code: string | null | undefined, empty = NOT_RECORDED): string {
  const words = (code ?? "").replace(/[_\-:.]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return empty;
  const text = words.map((word) => FIXED[word.toLowerCase()] ?? word.toLowerCase()).join(" ");
  return text[0].toUpperCase() + text.slice(1);
}

/** Counts that were not read show a dash, never a zero. */
export const countText = (value: number | null | undefined) => (typeof value === "number" ? value.toLocaleString("en-US") : "—");
