/** Why the server refused to merge two contacts, in words a manager can act on. */
const conflicts: Record<string, string> = {
  ARCHIVED_CONTACT: "One of them is archived or in Trash. Restore it first.",
  RECORD_CLASS_MISMATCH: "One is a real contact and the other is a test record.",
  DISTINCT_GHL_IDS: "Each one is linked to a different GoHighLevel contact. Merge them in GoHighLevel first.",
  SAME_GHL_ID_MANUAL_REVIEW: "Both are linked to the same GoHighLevel contact. Ask an administrator to check that link first.",
  INSUFFICIENT_ELIGIBLE_IDENTITY_EVIDENCE: "They do not share a personal email or direct phone, so we cannot be sure they are the same person.",
  ACTIVE_ENROLLMENT_REQUIRES_REVIEW: "The contact you are not keeping is in an email or text series. Stop the series first.",
  ACTIVE_SCORING_REQUIRES_REVIEW: "A lead score is still being worked out for one of them. Try again in a few minutes.",
  OPEN_SAVE_CASE_CONFLICT: "Both have an open save case. Close one of them first.",
  STATEMENT_PROPOSAL_DEAL_UNIQUENESS_CONFLICT: "Both have a savings proposal on the same deal. Remove one proposal first.",
};
export const mergeConflictText = (code: string) => conflicts[code] ?? "The contact you are not keeping has records that must stay with it. Keep that one instead, or ask an administrator.";

/** A step the server refused. Nothing changed, and each answer says what to do next. */
export function mergeRefusedText(step: "approve" | "execute" | "undo", code: string | null): string {
  if (step === "undo") return "This merge can no longer be undone, because something on these contacts changed after it. The merged contact is still correct.";
  return code && conflicts[code] ? `Nothing was merged. ${conflicts[code]}` : "Nothing was merged, because one of these contacts changed after the check. Check this merge again.";
}

export function mergeStatusText(status: string | null, keep: string, admin: boolean): string {
  switch (status) {
    case "previewed": return admin ? "Ready to merge. Approve it to go on." : "These contacts can be merged. Ask an administrator to open Find duplicates and approve it.";
    case "approved": return `Approved. Choose Merge contacts to combine them into ${keep}.`;
    case "completed": return `Merged into ${keep}.`;
    case "reconciliation_pending": return `Merged into ${keep}. Some background updates are still finishing.`;
    case "undone": return "The merge was undone. Both contacts are back as they were.";
    default: return "We are not sure the last step finished.";
  }
}
