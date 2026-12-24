import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ReviewRequests from "./ReviewRequests";
import TestimonialSubmissions from "./TestimonialSubmissions";
import NpsDashboard from "./NpsDashboard";
import RetentionCampaigns from "./RetentionCampaigns";
import { ViewSelect } from "@/components/crm/ViewSelect";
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
      <ViewSelect label="Section" value={state.value} onChange={goTab} options={[{value:"reviews",label:"Review requests"},{value:"testimonials",label:"Testimonials"},{value:"nps",label:"Survey scores"},{value:"retention",label:"Retention campaigns"}]} />
      <div className="hidden md:block"><TabsList>
        <TabsTrigger value="reviews" data-testid="tab-merchant-success-reviews">Review requests</TabsTrigger>
        <TabsTrigger value="testimonials" data-testid="tab-merchant-success-testimonials">Testimonials</TabsTrigger>
        <TabsTrigger value="nps" data-testid="tab-merchant-success-nps">Survey scores</TabsTrigger>
        <TabsTrigger value="retention" data-testid="tab-merchant-success-retention">Retention campaigns</TabsTrigger>
      </TabsList></div>
      <TabsContent value="reviews"><ReviewRequests /></TabsContent>
      <TabsContent value="testimonials"><TestimonialSubmissions /></TabsContent>
      <TabsContent value="nps"><NpsDashboard /></TabsContent>
      <TabsContent value="retention"><RetentionCampaigns /></TabsContent>
    </Tabs>
  );
}
