import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import ResidualRevenue from "./ResidualRevenue";
import Forecasting from "./Forecasting";
import TerminalROI from "./TerminalROI";
import { financialState, financialUrl, revenueTab, revenueViews, selectionMessage, selectValue } from "@/lib/crm-destination-state";

/**
 * One row for the whole workspace. The first three are revenue views; saved links keep their two parameters, and links to
 * the former "By partner" and "Import history" tabs open the tab that now holds them.
 */
const VIEWS = [
  { value: "dashboard", label: "Revenue", testId: "tab-financial-revenue" },
  { value: "reconcile", label: "Processor statements", testId: "tab-reconcile" },
  { value: "payouts", label: "Payouts", testId: "tab-payouts" },
  { value: "forecasting", label: "Forecast", testId: "tab-financial-forecasting" },
  { value: "terminal-roi", label: "Terminal payback", testId: "tab-financial-terminal-roi" },
] as const;

export default function FinancialHub({buildUrl=financialUrl}:{buildUrl?:typeof financialUrl}={}) {
  const search = useSearch();
  const state = financialState(search);
  const revenue = selectValue(new URLSearchParams(search), "revenueView", revenueViews, "dashboard");
  const view = state.value === "forecasting" || state.value === "terminal-roi" ? state.value : revenueTab(revenue.value);
  const reason = state.issues[0]?.reason ?? selectionMessage(search);
  const [, navigate] = useLocation();
  const goTab = (next: string) => {
    if (!(revenueViews as readonly string[]).includes(next)) return;
    const params = new URLSearchParams(search);
    params.set("revenueView", next);
    params.set("financialTab", "revenue");
    navigate(buildUrl(params.toString(), window.location.hash, "revenue"));
  };

  // Forecast and Terminal ROI are pages of the Finance area, so the row above already lists them and no tab opens them here.
  if (view === "forecasting" || view === "terminal-roi") return (
    <div className="space-y-4">
      {reason && <p role="status">{reason}</p>}
      {view === "forecasting" ? <Forecasting /> : <TerminalROI />}
    </div>
  );
  return (
    <Tabs value={view} onValueChange={goTab} className="space-y-4">
      {reason && <p role="status">{reason}</p>}
      <PageTabsRow label="Finance views" value={view} tabs={VIEWS} onChange={goTab} selectTestId="select-finance-view" />
      {state.value !== "forecasting" && state.value !== "terminal-roi" && <ResidualRevenue />}
      <TabsContent value="forecasting" className="mt-0"><Forecasting /></TabsContent>
      <TabsContent value="terminal-roi" className="mt-0"><TerminalROI /></TabsContent>
    </Tabs>
  );
}
