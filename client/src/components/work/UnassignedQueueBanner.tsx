import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { UNASSIGNED_POLICY_NOTE, type UnassignedSummary } from "@/lib/unassigned-work";

/**
 * Unassigned-management queue header shared by Work and Support. It reports the loaded counts, states the review blocker in
 * plain words, and toggles the unassigned-only view. It performs no assignment itself.
 */
export function UnassignedQueueBanner({
  kind, summary, active, onShowUnassigned, onShowAll, canClaim, overdueLabel, review,
}: {
  kind: "task" | "ticket";
  summary: UnassignedSummary;
  active: boolean;
  onShowUnassigned: () => void;
  onShowAll: () => void;
  canClaim: boolean;
  overdueLabel: string;
  /** Assignment requests and the full unassigned queue, folded under the same line instead of in panels of their own. */
  review?: { open: boolean; onToggle: () => void; content: ReactNode };
}) {
  const plural = kind === "task" ? "tasks" : "tickets";
  if (summary.unassigned === 0 && !active && !review) return null;
  const policy = <>{UNASSIGNED_POLICY_NOTE}{canClaim ? "" : " Ask a manager to assign it."}</>;
  const scope = kind === "ticket" ? " on this page" : "";
  return (
    <section aria-label={`Unassigned ${plural}`} className="crm-inline-notice" data-active={summary.unassigned > 0 || undefined} data-testid={`unassigned-queue-${kind}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-medium" data-testid={`text-unassigned-summary-${kind}`}>
          {summary.unassigned === 0
            ? `No unassigned ${plural}${scope}.`
            : `${summary.unassigned} unassigned ${summary.unassigned === 1 ? kind : plural}${scope}`}
          {summary.unassigned > 0 && summary.unassignedOverdue > 0 && ` · ${summary.unassignedOverdue} ${overdueLabel}`}
        </p>
        <details className={review ? "crm-notice-help max-sm:hidden" : "crm-notice-help"}>
          <summary>How assignment works</summary>
          <p data-testid={`text-unassigned-policy-${kind}`}>{policy}</p>
        </details>
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:gap-0">
          {review && <Button size="sm" variant="ghost" aria-expanded={review.open} onClick={review.onToggle} data-testid={`button-review-assignments-${kind}`}>{review.open ? <span>Hide<span className="max-sm:sr-only"> assignment requests</span></span> : <span><span className="max-sm:sr-only">Assignment </span><span className="max-sm:capitalize">requests</span></span>}</Button>}
          {active ? (
            <Button size="sm" variant="outline" onClick={onShowAll} data-testid={`button-show-all-${kind}s`}>Show all {plural}</Button>
          ) : summary.unassigned > 0 && (
            <Button size="sm" variant="outline" onClick={onShowUnassigned} data-testid={`button-show-unassigned-${kind}s`}><span>Show<span className="max-sm:sr-only"> unassigned only</span></span></Button>
          )}
        </div>
      </div>
      {review?.open && <div className="mt-3 space-y-3 border-t pt-3"><p className="crm-notice-help sm:hidden">{policy}</p>{review.content}</div>}
    </section>
  );
}
