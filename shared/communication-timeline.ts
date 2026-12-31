import { z } from "zod";

/** The most a timeline returns at once. Older items are reached with the filters. */
export const TIMELINE_LIMIT = 500;

/** What a person can filter by, and the recorded channels each one covers. */
export const TIMELINE_KINDS = {
  email: { label: "Emails", channels: ["email"] },
  text: { label: "Texts", channels: ["sms"] },
  call: { label: "Calls", channels: ["call", "voicemail", "rvm"] },
  appointment: { label: "Appointments", channels: ["appointment"] },
  other: { label: "Forms and chat", channels: ["form", "chat", "portal"] },
} as const;
export type TimelineKind = keyof typeof TIMELINE_KINDS;
export const timelineKind = (channel: string) =>
  (Object.keys(TIMELINE_KINDS) as TimelineKind[]).find(kind => (TIMELINE_KINDS[kind].channels as readonly string[]).includes(channel)) ?? null;

export const timelineFilterSchema = z.object({
  kind: z.enum(["all", "email", "text", "call", "appointment", "other"]).default("all"),
  from: z.enum(["all", "them", "us"]).default("all"),
  limit: z.coerce.number().int().min(1).max(TIMELINE_LIMIT).default(50),
});
export type TimelineFilter = Pick<z.infer<typeof timelineFilterSchema>, "kind" | "from">;

export interface TimelineItem {
  /** A number for a recorded message, a prefixed string for anything else. */
  id: number | string;
  source: "message" | "call_log" | "phone" | "appointment";
  contactId: number | null;
  contactName: string | null;
  dealId: number | null;
  /** 'inbound', 'outbound', or 'both' for an appointment. */
  direction: string;
  channel: string;
  provider: string | null;
  subject: string | null;
  body: string | null;
  status: string;
  intentClassification: string | null;
  automationStopped: boolean;
  automationStopReason: string | null;
  sentBy: string;
  /** The staff member who sent or logged it, when the record says who. */
  senderName: string | null;
  visibility: "Team" | "Restricted";
  metadata: Record<string, unknown> | null;
  createdAt: string;
  review?: { references: string[]; taskId: number | null };
}
