import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import ReviewRequests from "./ReviewRequests";
import TestimonialSubmissions from "./TestimonialSubmissions";
import NpsDashboard from "./NpsDashboard";
import RetentionCampaigns from "./RetentionCampaigns";
import { c4WorkspaceSelection, c4WorkspaceUrl, merchantSuccessViews } from "@/lib/crm-destination-state";

export default function MerchantSuccessHub() {
  const search = useSearch();
  const state = c4WorkspaceSelection(search, "tab", merchantSuccessViews, "reviews");
  const [, navigate] = useLocation();
  const goTab = (value: string) => {
    if ((merchantSuccessViews as readonly string[]).includes(value))
      navigate(c4WorkspaceUrl("/dashboard/merchant-success", search, window.location.hash, "tab", merchantSuccessViews, "reviews", value as typeof merchantSuccessViews[number]));
  };

  return (
    <Tabs value={state.value} onValueChange={goTab} className="min-w-0 space-y-4">
      {state.issues.length > 0 && <p className="rounded-md border-l-2 border-destructive bg-muted px-3 py-2 text-sm" role="status">That section does not exist, so Review requests is shown.</p>}
      <PageTabsRow label="Section" value={state.value} onChange={goTab} tabs={[
        { value: "reviews", label: "Review requests", testId: "tab-merchant-success-reviews" },
        { value: "testimonials", label: "Testimonials", testId: "tab-merchant-success-testimonials" },
        { value: "nps", label: "Survey scores", testId: "tab-merchant-success-nps" },
        { value: "retention", label: "Retention campaigns", testId: "tab-merchant-success-retention" },
      ]} />
      <TabsContent value="reviews"><ReviewRequests /></TabsContent>
      <TabsContent value="testimonials"><TestimonialSubmissions /></TabsContent>
      <TabsContent value="nps"><NpsDashboard /></TabsContent>
      <TabsContent value="retention"><RetentionCampaigns /></TabsContent>
    </Tabs>
  );
}
