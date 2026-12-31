import { z } from "zod";

/** One definition of a lead for the scorecard: a real person's first accepted sales request, from any form or source. */
export const LEAD_DEFINITION = "A lead is one person's first accepted sales request, counted on the day it came in. Test records, imports and support requests are not leads.";

export const SCORECARD_STEPS = {
  replied: "First reply from a person",
  booked: "Call booked",
  showed: "Came to the call",
  statement: "Statement received",
  application: "Application submitted",
  approved: "Approved",
  boarded: "Boarded",
  settled: "First settlement",
} as const;
export type ScorecardStep = keyof typeof SCORECARD_STEPS;

export const scorecardQuerySchema = z.object({ days: z.coerce.number().int().refine(value => [30, 90, 365].includes(value)).default(90) });

export interface LeadScorecard {
  days: number;
  asOf: string;
  leads: number;
  steps: Array<{
    key: ScorecardStep;
    /** Null when the CRM has never recorded this step for anyone, which is not the same as nobody reaching it. */
    count: number | null;
    /** Middle time from the request to this step, for the leads where the time is known. */
    medianMinutes: number | null;
  }>;
  /** Of the leads with a past appointment, how many have no recorded result. */
  appointmentsWithoutResult: number;
}
