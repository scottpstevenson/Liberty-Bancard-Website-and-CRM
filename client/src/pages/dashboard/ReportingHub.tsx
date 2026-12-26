import { DepartmentMovementReport } from "@/components/crm/DepartmentMovementReport";
import { GoogleOfflineConversionsPanel } from "@/components/GoogleOfflineConversionsPanel";
import { Redirect, useSearch } from "wouter";
import Reporting from "./Reporting";
import GrowthKPI from "./GrowthKPI";
import ConversionFunnel from "./ConversionFunnel";
import WinLoss from "./WinLoss";
import OutreachAnalytics from "./OutreachAnalytics";
import OperationsReport from "./OperationsReport";
import { financeWorkspaceUrl, selectValue, growthViews } from "@/lib/crm-destination-state";
import { CrmPage, CrmDataState } from "@/components/crm/CrmPresentation";
import { ReportsHeader } from "@/components/crm/ReportsHeader";

/** "financial" stays accepted so saved links still reach Finance, where the money pages live. */
const VALID_TABS = ["overview", "movement", "growth", "win-loss", "outreach-analytics", "operations", "financial"] as const;

export default function ReportingHub() {
  const search = useSearch();
  const state = selectValue(new URLSearchParams(search), "tab", VALID_TABS, "overview");
  const tab = state.value;
  const growthState = selectValue(new URLSearchParams(search), "growthView", growthViews, "channel-kpis");
  if (tab === "financial") return <Redirect replace to={financeWorkspaceUrl(search, window.location.hash)} />;
  const report = tab === "growth" && growthState.value === "conversion-funnel" ? "conversion-funnel" : tab;
  return (
    <CrmPage className="space-y-5">
      <ReportsHeader current={report} />
      {state.issues.length > 0 && <p className="rounded-md border-l-2 border-destructive bg-muted px-3 py-2 text-sm" role="status">This link asked for a report that does not exist, so the sales overview is shown.</p>}
      <div className="min-w-0">
        {tab === "growth" && growthState.issues.length ? <CrmDataState state="conflict" message="This link asks for a report that does not exist. Choose a report above." />
          : report === "overview" ? <Reporting />
          : report === "movement" ? <DepartmentMovementReport />
          : report === "win-loss" ? <WinLoss />
          : report === "growth" ? <GrowthKPI />
          : report === "conversion-funnel" ? <div className="space-y-5"><ConversionFunnel /><details className="rounded-md border bg-card"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Send won deals back to Google Ads</summary><div className="p-3"><GoogleOfflineConversionsPanel /></div></details></div>
          : report === "outreach-analytics" ? <OutreachAnalytics />
          : <OperationsReport />}
      </div>
    </CrmPage>
  );
}
