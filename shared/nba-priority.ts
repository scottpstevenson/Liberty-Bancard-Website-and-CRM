import { z } from "zod";

/**
 * One contract for the next-best-action queue. The server parses its rows through it before answering and the page
 * parses the answer through it, so a renamed field fails a test instead of blanking the page.
 */
export const nbaPriorityFilters = ["highest_value", "overdue", "human_required", "at_risk"] as const;
export type NbaPriorityFilter = (typeof nbaPriorityFilters)[number];

const instant = z.preprocess((value) => (value instanceof Date ? value.toISOString() : value), z.string().datetime());

export const nbaPriorityItemSchema = z.object({
  id: z.number().int(),
  contactId: z.number().int().positive(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  companyName: z.string().nullable(),
  email: z.string().nullable(),
  lifecycleState: z.string().nullable(),
  actionType: z.string(),
  channel: z.string().nullable(),
  dueAt: instant.nullable(),
  urgency: z.string(),
  explanation: z.string().nullable(),
  opportunityValueCents: z.number().int().nullable(),
  humanRequired: z.boolean(),
});
export type NbaPriorityItem = z.infer<typeof nbaPriorityItemSchema>;

export const nbaPriorityResponseSchema = z.object({
  items: z.array(nbaPriorityItemSchema),
  /** Open actions in this view, not only the rows on this page. */
  total: z.number().int().nonnegative(),
  /** Open actions in this view by urgency. */
  urgency: z.object({ critical: z.number().int(), high: z.number().int(), normal: z.number().int(), low: z.number().int() }),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  asOf: instant,
});
export type NbaPriorityResponse = z.infer<typeof nbaPriorityResponseSchema>;
