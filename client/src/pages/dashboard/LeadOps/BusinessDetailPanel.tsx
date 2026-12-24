import { CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { BusinessFacts, BusinessRecord } from "./BusinessDetailPage";

interface Props { businessId: number; businessName?: string; onClose: () => void }

/** The same record as the full page, beside a list. */
export function BusinessDetailPanel({ businessId, businessName, onClose }: Props) {
  return (
    <CrmDetailDrawer open onOpenChange={(open) => { if (!open) onClose(); }} title={businessName || "Business"} presentation="workspace">
      <BusinessRecord businessId={businessId} header={business => business ? <BusinessFacts business={business} /> : null} />
    </CrmDetailDrawer>
  );
}
