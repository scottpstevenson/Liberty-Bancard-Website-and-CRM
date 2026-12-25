/**
 * Moving something to Trash, archiving it or bringing it back never asks for a reason: it can be undone, and who did it and
 * when are recorded anyway. The history still stores a note, so this one is saved when nobody wrote anything.
 */
export const NO_REASON = "No reason given";
/** Notes the task list saves by itself. Nobody wrote them, so they are not shown as a reason. */
const AUTOMATIC = [NO_REASON, "Delete task to local Trash", "Delete selected tasks to local Trash"];
/** A reason worth showing, or null when nobody wrote one. */
export const writtenReason = (reason: string | null | undefined) => (reason?.trim() && !AUTOMATIC.includes(reason.trim()) ? reason.trim() : null);
