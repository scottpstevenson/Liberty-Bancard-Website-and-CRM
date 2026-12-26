import type { ReactNode } from "react";
import { SystemContactBusinessLinksPanel } from "./SystemContactBusinessLinksPanel";
import { ContactLinkCoveragePanel } from "./ContactLinkCoveragePanel";

/** Matching, census and review of the links between contacts and businesses. Data health mounts it, and so starts its
 * requests, only after an administrator opens the section it sits in. */
export function BusinessAdminContext({ renderReconciliation }: { renderReconciliation: (contactId?: number) => ReactNode }) {
  return (
    <div className="space-y-4">
      <SystemContactBusinessLinksPanel renderReview={(contactId) => renderReconciliation(contactId)} />
      <section aria-label="Matches that do not agree" className="rounded border p-3">
        <h3 className="text-sm font-medium">Matches that do not agree</h3>
        <div className="mt-3">{renderReconciliation()}</div>
      </section>
      <ContactLinkCoveragePanel />
    </div>
  );
}
