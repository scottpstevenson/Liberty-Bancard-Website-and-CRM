import { GHL_OWNERSHIP_STATEMENT } from "@shared/ghl-ownership-guidance";

/** Shared ownership notice for GHL guides, playbooks and workflow-ID screens. */
export function GhlOwnershipNotice({ testId = "notice-ghl-ownership", reference = false }: { testId?: string; reference?: boolean }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3 text-sm" role="note" data-testid={testId}>
      <p>Liberty sends and times every sequence. {reference ? "The GoHighLevel steps below are for reference. Do not build the timing there." : "GoHighLevel only helps with a few handoffs, such as booking links."}</p>
      <details className="mt-1 text-xs text-muted-foreground">
        <summary className="inline-flex min-h-11 cursor-pointer items-center">Technical details</summary>
        <div className="space-y-2 pb-1 leading-relaxed">
          <p>{GHL_OWNERSHIP_STATEMENT.cadence}</p>
          <p>{GHL_OWNERSHIP_STATEMENT.workflowIds}</p>
          <p>{GHL_OWNERSHIP_STATEMENT.incoming} {GHL_OWNERSHIP_STATEMENT.pause}</p>
        </div>
      </details>
    </div>
  );
}
