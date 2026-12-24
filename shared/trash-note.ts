/**
 * Moving something to Trash, archiving it or bringing it back never asks for a reason: it can be undone, and who did it and
 * when are recorded anyway. The history still stores a note, so this one is saved when nobody wrote anything.
 */
export const NO_REASON = "No reason given";
/** A reason worth showing, or null when nobody wrote one. */
export const writtenReason = (reason: string | null | undefined) => (reason?.trim() && reason.trim() !== NO_REASON ? reason.trim() : null);
