/** Column filters and column sorts shared by the Contacts, Companies and Leads lists. The server accepts these values and nothing else. */
export const nextStepChoices = { overdue: "Overdue", week: "Due in 7 days", any: "Has a next step", none: "No next step" } as const;
export const lastContactChoices = { d7: "In the last 7 days", d30: "In the last 30 days", not30: "Not in 30 days", not90: "Not in 90 days", never: "Never" } as const;
export type NextStepChoice = keyof typeof nextStepChoices;
export type LastContactChoice = keyof typeof lastContactChoices;
export const isNextStepChoice = (value: unknown): value is NextStepChoice => typeof value === "string" && Object.hasOwn(nextStepChoices, value);
export const isLastContactChoice = (value: unknown): value is LastContactChoice => typeof value === "string" && Object.hasOwn(lastContactChoices, value);

/** One column and one direction, such as "name.asc". */
export type SortDirection = "asc" | "desc";
export type ColumnSort = { field: string; direction: SortDirection };
export const contactSortFields = ["name", "company", "email", "phone", "vertical", "status", "lastActivity", "lastContacted", "owner", "lifecycle", "score", "source", "nextStep", "created"] as const;
export const companySortFields = ["name", "owner", "contact", "stage", "nextStep", "lastContact"] as const;
export const leadSortFields = ["name", "phone", "email", "stage", "owner", "nextStep", "lastContacted", "updated"] as const;
export function readColumnSort(value: string | null | undefined, fields: readonly string[]): ColumnSort | null {
  const match = /^([A-Za-z]+)\.(asc|desc)$/.exec(value ?? "");
  return match && fields.includes(match[1]) ? { field: match[1], direction: match[2] as SortDirection } : null;
}
