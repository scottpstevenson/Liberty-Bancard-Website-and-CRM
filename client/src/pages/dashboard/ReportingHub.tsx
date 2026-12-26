import {DepartmentMovementReport} from "@/components/crm/DepartmentMovementReport";
import { GoogleOfflineConversionsPanel } from "@/components/GoogleOfflineConversionsPanel";
import { Redirect, useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import Reporting from "./Reporting";
import GrowthKPI from "./GrowthKPI";
import ConversionFunnel from "./ConversionFunnel";
import WinLoss from "./WinLoss";
import OutreachAnalytics from "./OutreachAnalytics";
import OperationsReport from "./OperationsReport";
import { financeWorkspaceUrl, selectValue, safeParams, safeContextKeys, destinationUrl, financialViews,growthViews,funnelFilterKeys,revenueFilterKeys,preserveRevenueFilters } from "@/lib/crm-destination-state";
import { CrmPage, CrmPageHeader, CrmDataState } from "@/components/crm/CrmPresentation";

const SALES_REPORTS = [
  { value: "overview", label: "Overview", testId: "tab-reporting-overview" },
  { value: "movement", label: "Opportunity movement" },
  { value: "growth", label: "Growth metrics", testId: "tab-reporting-growth" },
  { value: "conversion-funnel", label: "Conversion funnel", testId: "tab-reporting-conversion-funnel" },
  { value: "win-loss", label: "Win/Loss", testId: "tab-reporting-win-loss" },
];
const VALID_TABS = ["overview", "movement", "growth", "win-loss", "outreach-analytics", "operations", "financial"] as const;
type Tab = typeof VALID_TABS[number];

export default function ReportingHub() {
  const search = useSearch();
  const state = selectValue(new URLSearchParams(search), "tab", VALID_TABS, "overview");
  const tab = state.value;
  const growthState=selectValue(new URLSearchParams(search),"growthView",growthViews,"channel-kpis");
  const effectiveTab=tab==="growth"&&growthState.value==="conversion-funnel"?"conversion-funnel":tab;
  const salesViews = ["overview", "movement", "growth", "win-loss"] as const;
  const activeArea = salesViews.includes(tab as typeof salesViews[number]) ? "sales" : tab;
  const [, navigate] = useLocation();
  const goTab = (v: string) => {
    if (!(VALID_TABS as readonly string[]).includes(v) && v!=="conversion-funnel") return;
    const params = safeParams(search, [...safeContextKeys, "movementFrom","movementFromInstant","movementToInstant","movementTo","movementOwner","movementStage","movementPipeline", "financialTab", "revenueView","outreachView","outreachExperiment","growthView",...funnelFilterKeys,...revenueFilterKeys]);
    preserveRevenueFilters(search,params);
    params.set("tab", v);
    if(v==="conversion-funnel"){params.set("tab","growth");params.set("growthView","conversion-funnel");}
    else if(v==="growth")params.set("growthView","channel-kpis");
    if (v !== "financial") {params.delete("financialTab");params.delete("revenueView");}
    else params.set("financialTab", selectValue(new URLSearchParams(search), "financialTab", financialViews, "revenue").value);
    navigate(destinationUrl("/dashboard/reporting", params, window.location.hash));
  };

  if(tab==="financial")return <Redirect replace to={financeWorkspaceUrl(search,window.location.hash)}/>;
  return (
    <CrmPage className="space-y-5">
      <CrmPageHeader title="Reports" />
      <Tabs value={effectiveTab} onValueChange={goTab} className="space-y-4 min-w-0">
        {state.issues.length > 0 && <p className="rounded-md border-l-2 border-destructive bg-muted px-3 py-2 text-sm" role="status">This link asked for a report that does not exist, so Overview is shown.</p>}
        {/* Operations and Outreach are pages of the Reports area, so the row above already lists them. */}
        {activeArea === "sales" && <PageTabsRow label="Sales and growth report" selectTestId="select-report" value={effectiveTab} onChange={goTab} tabs={SALES_REPORTS} />}
        <TabsContent value="movement"><DepartmentMovementReport/></TabsContent>
        <TabsContent value="overview"><Reporting /></TabsContent>
        <TabsContent value="growth">{growthState.issues.length?<CrmDataState state="conflict" message="This link asks for a report that does not exist. Choose a report above."/>:<GrowthKPI />}</TabsContent>
        <TabsContent value="conversion-funnel">{growthState.issues.length?<CrmDataState state="conflict" message="This link asks for a report that does not exist. Choose a report above."/>:<div className="space-y-5"><ConversionFunnel /><details className="rounded-md border bg-card"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Send won deals back to Google Ads</summary><div className="p-3"><GoogleOfflineConversionsPanel /></div></details></div>}</TabsContent>
        <TabsContent value="win-loss"><WinLoss /></TabsContent>
        <TabsContent value="outreach-analytics"><OutreachAnalytics /></TabsContent>
        <TabsContent value="operations"><OperationsReport /></TabsContent>

      </Tabs>
    </CrmPage>
  );
}
