/**
 * Shared facts about follow-up tasks made from incoming calls (the GoHighLevel number and the Google Voice line).
 *
 * The website CRM owns these tasks. GoHighLevel's own published workflow ("Incoming Calls - Scott Follow-Up") separately
 * creates a native GoHighLevel task titled below. The two are never copied into each other, so a call has exactly one task
 * in the CRM and exactly one in GoHighLevel.
 */
import { instantToBusinessInput, businessInputToInstant } from "./business-time";

/** Title of the task GoHighLevel's native incoming-call workflow creates. Matched case-insensitively, trimmed. */
export const NATIVE_CALL_WORKFLOW_TASK_TITLE = "Review incoming Liberty call";

export const VOICE_CALL_TASK_PRODUCERS: readonly string[] = ["ghl_call", "google_voice"];

/** A website CRM task that was made from a call. Producer survives a staff-test source retag, so it is checked first. */
export function isVoiceCallTask(task: { source?: string | null; producer?: string | null }): boolean {
  return VOICE_CALL_TASK_PRODUCERS.includes(String(task.producer ?? "")) || VOICE_CALL_TASK_PRODUCERS.includes(String(task.source ?? ""));
}

export function isNativeCallWorkflowTaskTitle(title: unknown): boolean {
  return typeof title === "string" && title.trim().toLowerCase() === NATIVE_CALL_WORKFLOW_TASK_TITLE.toLowerCase();
}

const OPEN_FROM_MINUTES = 9 * 60;
const SAME_DAY_LAST_CALL_MINUTES = 16 * 60;
const SAME_DAY_DUE = "17:00";
const NEXT_MORNING_DUE = "09:00";

const isWeekend = (day: number) => day === 0 || day === 6;

/**
 * When a caller should be called back, in New York business time:
 * - a call from 9:00 to 3:59 PM on a weekday: 5:00 PM the same day;
 * - a weekday call before 9:00 AM: 9:00 AM the same day;
 * - any other call (evening, weekend): 9:00 AM on the next weekday.
 * Holidays are not excluded.
 */
export function callFollowUpDueAt(callTime: Date): Date {
  if (!Number.isFinite(callTime.getTime())) throw new Error("INVALID_CALL_TIME");
  const [date, time] = instantToBusinessInput(callTime).split("T");
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = !isWeekend(day.getUTCDay());
  if (weekday && minutes >= OPEN_FROM_MINUTES && minutes < SAME_DAY_LAST_CALL_MINUTES) {
    return businessInputToInstant(`${date}T${SAME_DAY_DUE}`)!;
  }
  if (!(weekday && minutes < OPEN_FROM_MINUTES)) {
    do { day.setUTCDate(day.getUTCDate() + 1); } while (isWeekend(day.getUTCDay()));
  }
  return businessInputToInstant(`${day.toISOString().slice(0, 10)}T${NEXT_MORNING_DUE}`)!;
}
