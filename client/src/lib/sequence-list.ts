import { plural } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";

export const SEQUENCES_PER_PAGE = 25;

type SequenceRow = { name: string; description?: string | null; status?: string | null; retiredAt?: string | null; totalSteps?: number | null; stepKinds?: string[] | null; channelsAllowed?: string[] | null };

const KIND_WORDS: readonly (readonly [string, string])[] = [["email", "email"], ["sms", "text"], ["call", "calls"], ["call_reminder", "calls"], ["task", "tasks"]];

/** "Email and calls, 5 steps": what a sequence does, in the order a person would list it. */
export function sequenceSummary(row: SequenceRow): string {
  const kinds = row.stepKinds ?? [], words = [...new Set(KIND_WORDS.filter(([kind]) => kinds.includes(kind)).map(([, word]) => word))];
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0] ?? "";
  const steps = row.totalSteps == null ? "Steps not recorded" : row.totalSteps === 0 ? "No steps yet" : plural(row.totalSteps, "step");
  return list ? `${list[0].toUpperCase()}${list.slice(1)}, ${steps[0].toLowerCase()}${steps.slice(1)}` : steps;
}

export type SequenceState = { label: string; tone: "on" | "quiet" | "fix"; reason?: string };

/** One word for the list. A sequence that cannot do its job says so instead of only saying it is paused. */
export function sequenceState(row: SequenceRow, workflowLink?: string): SequenceState {
  if (row.retiredAt) return { label: "Retired", tone: "quiet" };
  if (row.totalSteps === 0 && row.status !== "draft") return { label: "Needs a fix", tone: "fix", reason: "It has no steps, so there is nothing to send. Add steps before you activate it." };
  if (workflowLink === "missing") return { label: "Needs a fix", tone: "fix", reason: "It runs through a GoHighLevel workflow that is not linked." };
  if (workflowLink === "invalid_stale") return { label: "Needs a fix", tone: "fix", reason: "Its link to a GoHighLevel workflow is out of date." };
  return { label: plainLabel(row.status, "Status not recorded"), tone: row.status === "active" ? "on" : "quiet" };
}

/** Every word typed must be in the name or description. Step wording is matched by the server. */
export function matchesSequence(row: SequenceRow, typed: string): boolean {
  const text = `${row.name} ${row.description ?? ""}`.toLowerCase();
  return typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

/** People still in a sequence: not finished, stopped or removed. */
export const isInSequence = (enrollment: { status?: string | null }) => enrollment.status === "active" || enrollment.status === "paused";

/** The page to show after a filter shortens the list, and the words under it. */
export function pageOf<T>(rows: T[], wanted: number, size = SEQUENCES_PER_PAGE) {
  const pages = Math.max(1, Math.ceil(rows.length / size)), page = Math.min(Math.max(1, wanted), pages), start = (page - 1) * size;
  return { page, pages, rows: rows.slice(start, start + size), from: rows.length ? start + 1 : 0, to: Math.min(start + size, rows.length) };
}
