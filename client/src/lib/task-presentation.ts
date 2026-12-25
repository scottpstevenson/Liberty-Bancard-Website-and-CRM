/**
 * Pure task presentation rules shared by desktop Work and the mobile task list:
 * the verb a control performs (never the status it produces), the separate
 * "no work exists" and "no matching work" states, and exact links to the
 * records a task is about. Navigation metadata never authorizes anything; each
 * destination still authorizes its own record.
 */
import { BUSINESS_TIMEZONE, businessDayKey } from "@shared/business-time";
import { plural } from "@shared/crm-format";

export type TaskLinkSubject = { contactName?: string | null; dealName?: string | null; dealId?: number | null; contactId?: number | null; ticketId?: number | null };

export function taskActionVerb(status: string | null | undefined): { verb: string; next: "in_progress" | "completed" } | null {
  if (status === "pending") return { verb: "Start task", next: "in_progress" };
  if (status === "in_progress") return { verb: "Mark complete", next: "completed" };
  return null;
}

export type TaskRelatedLink = { kind: "contact" | "deal" | "ticket"; label: string; href: string };

export function taskRelatedLinks(task: TaskLinkSubject): TaskRelatedLink[] {
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
  const links: TaskRelatedLink[] = [];
  if (valid(task.contactId)) links.push({ kind: "contact", label: task.contactName?.trim() || "View contact", href: `/dashboard/contacts/${task.contactId}` });
  if (valid(task.dealId)) links.push({ kind: "deal", label: task.dealName?.trim() || "View deal", href: `/dashboard/pipeline?id=${task.dealId}` });
  if (valid(task.ticketId)) links.push({ kind: "ticket", label: `Ticket #${task.ticketId}`, href: `/dashboard/tickets?id=${task.ticketId}` });
  return links;
}

export type TaskEmptyState =
  | { kind: "none_exist"; title: string; detail: string }
  | { kind: "no_match"; title: string; detail: string; canClear: true };

/** `loaded` is what the authorized reader returned; `matching` is what survives the current filters. Null when rows exist. */
export function taskEmptyState(loaded: number, matching: number): TaskEmptyState | null {
  if (matching > 0) return null;
  if (loaded === 0) {
    return { kind: "none_exist", title: "No tasks yet", detail: "No tasks are assigned to you or visible to your role. Create one to start tracking work and deadlines." };
  }
  return {
    kind: "no_match", canClear: true,
    title: "No tasks match these filters",
    detail: `${loaded} ${loaded === 1 ? "task is" : "tasks are"} loaded but none match the search and filters you chose. Clear them to see everything.`,
  };
}

/** "Medium" is the older name for "Normal"; both sort the same, so both read the same. */
export function taskPriorityLabel(priority: string | null | undefined): string {
  switch (priority) {
    case "urgent": return "Urgent";
    case "high": return "High";
    case "low": return "Low";
    default: return "Normal";
  }
}

/** The due time as a row shows it: no year inside the current year, and how late it is once it has passed. The page footnote names the time zone. */
export function taskDueText(due: string | Date | null | undefined, overdue: boolean, now = new Date()): { when: string; late: string | null } {
  if (!due) return { when: "No due date", late: null };
  const date = new Date(due);
  if (!Number.isFinite(date.getTime())) return { when: "Invalid due date", late: null };
  const part = (options: Intl.DateTimeFormatOptions, at = date) => new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, ...options }).format(at);
  const sameYear = part({ year: "numeric" }) === part({ year: "numeric" }, now);
  const day = businessDayKey(date), today = businessDayKey(now), next = businessDayKey(new Date(now.getTime() + 86_400_000));
  const name = day === today ? "Today" : day === next ? "Tomorrow" : part({ month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
  const days = Math.round((Date.parse(today!) - Date.parse(day!)) / 86_400_000);
  return { when: `${name}, ${part({ timeStyle: "short" })}`, late: overdue ? (days > 0 ? `${plural(days, "day")} overdue` : "Overdue") : null };
}

/** Free text over what a row shows: title, notes and the people and records it names. */
export function matchesTaskSearch(task: { title?: string | null; description?: string | null } & TaskLinkSubject, owner: string, text: string): boolean {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return true;
  const row = [task.title, task.description, task.contactName, task.dealName, owner].filter(Boolean).join(" ").toLowerCase();
  return wanted.split(/\s+/).every(word => row.includes(word));
}
