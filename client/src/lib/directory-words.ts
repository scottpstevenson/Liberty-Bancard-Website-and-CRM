/**
 * Plain wording for the Directory list. The saved list stores short codes for how a contact was matched and whether it can
 * be used; this file is the only place they turn into words, so a code is never shown to a person.
 */
export type DirectoryRow = {
  kind: string; source_id: number; label: string | null; score: number; decision: string; reason: string;
  person?: string | null; company?: string | null; title?: string | null;
  company_id: number | null; suggested_id: number | null; business_name?: string | null;
  primary_contact: number | null; representative_id: number; shared_email_group: number | null; record_class: string;
  leadership: boolean; name_match: boolean; domain_match: boolean;
  affiliation_scope?: string | null; parent_name?: string | null;
};
export type Tone = "good" | "attention" | "plain";

const STATUS: Record<string, [string, Tone]> = {
  "reviewable": ["Ready to review", "good"],
  "has primary": ["Has a best contact", "good"],
  "no reviewable contact": ["No contact chosen yet", "plain"],
  "suppressed or bounced": ["Do not contact or email", "attention"],
  "customer or deal": ["Customer or open deal", "plain"],
  "conflict": ["Details disagree", "attention"],
  "ambiguous": ["Several possible businesses", "attention"],
  "shared address": ["Shared email address", "plain"],
  "duplicate record": ["Repeat of another record", "plain"],
  "no personal email": ["No personal email", "plain"],
  "replied": ["Already replied", "plain"],
  "recently contacted": ["Contacted recently", "plain"],
  "insufficient evidence": ["Needs more details", "plain"],
  "outside active production": ["Archived or test record", "plain"],
  "excluded": ["Archived or test record", "plain"],
};
export function directoryStatus(row: Pick<DirectoryRow, "reason">): { label: string; tone: Tone } {
  const [label, tone] = STATUS[row.reason] ?? ["Needs a look", "plain"];
  return { label, tone };
}

/** What the CRM knows about the business behind this row, and what is left for a person to confirm. */
export function directoryMatch(row: DirectoryRow): string {
  const name = row.business_name?.trim();
  if (row.kind === "business") return row.representative_id === row.source_id ? "" : "Same place as another record";
  if (row.affiliation_scope === "branch" && row.parent_name) return `Branch of ${row.parent_name}`;
  if (row.affiliation_scope === "parent" && row.parent_name) return `Part of ${row.parent_name}`;
  // The business name is already on the line above, so it is not said twice.
  const same = !!name && row.company?.trim().toLowerCase() === name.toLowerCase();
  switch (row.decision) {
    case "existing": return same ? "Linked" : name ? `Linked to ${name}` : "Linked to a business";
    case "exact location": return "Matched by name, website and address";
    case "corroborated": return "Matched by name and place";
    case "review": return same ? "Same name as a business on file. Check it matches" : name ? `Could be ${name}` : "Possible match to check";
    case "conflict": return "Business details disagree";
    case "ambiguous": return "More than one business fits";
    case "unlinked": return "No business record yet";
    default: return "";
  }
}

/** The facts that earned the score, in words. */
export function directoryReasons(row: Pick<DirectoryRow, "kind" | "leadership" | "name_match" | "domain_match">): string {
  if (row.kind === "business") return "Best score among its contacts";
  const facts = [row.leadership && "leadership title", row.name_match && "name in email", row.domain_match && "company email"].filter(Boolean).join(", ");
  return facts ? facts.charAt(0).toUpperCase() + facts.slice(1) : "Few details recorded";
}

export function directoryHref(row: Pick<DirectoryRow, "kind" | "source_id">): string {
  return row.kind === "business" ? `/dashboard/lead-ops/business/${row.source_id}` : `/dashboard/contacts/${row.source_id}`;
}
export const directoryName = (row: DirectoryRow) =>
  (row.kind === "business" ? row.label : row.person || row.company || row.label)?.trim() || "Unnamed record";
