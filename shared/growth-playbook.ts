import { z } from "zod";

/** One saved item of the growth playbook. The key says what it is; every manager and admin reads and writes the same rows. */
const monday = "\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])";
const itemId = "[a-z0-9][a-z0-9-]{0,39}";
const week = new RegExp(`^${monday}$`);

export const playbookCheckSchema = z.object({ done: z.boolean() }).strict();
export const playbookChannelSchema = z.object({
  owner: z.string().max(80),
  weeklyTarget: z.number().int().min(0).max(99_999),
  /** The number entered for each week, by the Monday it began on. A missing week was never filled in. */
  weeks: z.record(z.string().regex(week), z.number().int().min(0).max(99_999)).refine(weeks => Object.keys(weeks).length <= 520),
}).strict();
export const playbookReviewSchema = z.object({
  signupsActual: z.string().max(9), signupsTarget: z.string().max(9),
  focusChannel: z.string().max(200), notes: z.string().max(4000),
  completedAt: z.string().datetime().nullable(),
}).strict();

export type PlaybookChannel = z.infer<typeof playbookChannelSchema>;
export type PlaybookReview = z.infer<typeof playbookReviewSchema>;
export type PlaybookEntry = { key: string; value: unknown; version: number; updatedAt: string; updatedByName: string | null };

const KINDS: Array<[RegExp, z.ZodTypeAny]> = [
  [new RegExp(`^task:${itemId}$`), playbookCheckSchema],
  [new RegExp(`^reuse:${monday}:${itemId}$`), playbookCheckSchema],
  [new RegExp(`^review-check:${monday}:${itemId}$`), playbookCheckSchema],
  [new RegExp(`^review:${monday}$`), playbookReviewSchema],
  [new RegExp(`^channel:${itemId}$`), playbookChannelSchema],
];

/** The rule for a key's value, or null when the key is not one the playbook uses. */
export function playbookValueSchema(key: string): z.ZodTypeAny | null {
  return KINDS.find(([pattern]) => pattern.test(key))?.[1] ?? null;
}
