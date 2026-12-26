import type { ReachFacts } from "./contact-reach";

export type HomeStep =
  | { kind: "task"; id: number; authorityFence: number }
  | { kind: "follow-up"; dealId: number; at: string }
  | { kind: "suggestion"; contactId: number };

/** One line of "What to do next": a person, why, when, and the step that Done or Later acts on. */
export type HomeQueueItem = {
  key: string;
  step: HomeStep;
  /** What to do, in the words of the task or the reason for the suggestion. */
  title: string;
  /** The main button. "open" when the step is not a call or a message, or there is nobody to reach. */
  action: "call" | "email" | "open";
  dueAt: string | null;
  urgency: "overdue" | "today" | "tomorrow" | null;
  contact: ({ id: number; name: string; company: string | null; phone: string | null; email: string | null } & ReachFacts) | null;
  deal: { id: number; name: string | null; stage: string } | null;
  /** Who it belongs to, only when a manager looks at the whole team. */
  owner: string | null;
  /** Other steps waiting for the same person, shown once this one is done. */
  more: number;
};
export type HomeQueue = {
  items: HomeQueueItem[]; total: number;
  /** True when there may be more than were read. */
  capped: boolean;
  scope: "mine" | "team";
  /** Open tasks due on this rep's contacts that belong to somebody else. */
  colleagues: { total: number; names: string[] };
  asOf: string;
};
