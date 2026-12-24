import type { Deal } from "@shared/schema";
import LiveProcessingTab from "@/components/LiveProcessingTab";
import { EmptyPanel, words } from "./shared";

export function LiveProcessingTabBody({ deals }: { deals: Deal[] }) {
  const live = deals.filter(d => d.mid || d.pipeline === "onboarding" || d.stage?.toLowerCase().includes("approved"));
  if (live.length === 0) return <EmptyPanel title="No card sales to show yet">Sales, average ticket and chargebacks appear here once a deal is approved and has a merchant ID.</EmptyPanel>;
  return (
    <div className="space-y-6">
      {live.map(deal => (
        <section key={deal.id} className="space-y-3">
          {live.length > 1 && <h3 className="text-base font-semibold">{deal.name || <span data-testid={`badge-live-deal-pipeline-${deal.id}`}>{words(deal.pipeline)} deal</span>} <span className="text-sm font-normal text-muted-foreground" data-testid={`badge-live-deal-stage-${deal.id}`}>{deal.stage}</span></h3>}
          <LiveProcessingTab dealId={deal.id} mid={deal.mid || null} />
        </section>
      ))}
    </div>
  );
}
