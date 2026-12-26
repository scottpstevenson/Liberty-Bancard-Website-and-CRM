import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import ResidualRevenue from "./ResidualRevenue";
import Forecasting from "./Forecasting";
import TerminalROI from "./TerminalROI";
import { financialState, financialUrl, revenueViews, selectionMessage, selectValue } from "@/lib/crm-destination-state";

/** The revenue views. Saved links keep their two parameters. */
const VIEWS = [
  { value: "dashboard", label: "Revenue", testId: "tab-financial-revenue" },
  { value: "by-partner", label: "By partner", testId: "tab-by-partner" },
  { value: "reconcile", label: "Import", testId: "tab-reconcile" },
  { value: "history", label: "Import history", testId: "tab-history" },
  { value: "payouts", label: "Payouts", testId: "tab-payouts" },
] as const;

export default function FinancialHub({buildUrl=financialUrl}:{buildUrl?:typeof financialUrl}={}) {
  const search = useSearch();
  const state = financialState(search);
  const revenue = selectValue(new URLSearchParams(search), "revenueView", revenueViews, "dashboard");
  const view = state.value === "forecasting" || state.value === "terminal-roi" ? state.value : revenue.value;
  const reason = state.issues[0]?.reason ?? selectionMessage(search);
  const [, navigate] = useLocation();
  const goTab = (next: string) => {
    if (next === "forecasting" || next === "terminal-roi") return navigate(buildUrl(search, window.location.hash, next));
    if (!(revenueViews as readonly string[]).includes(next)) return;
    const params = new URLSearchParams(search);
    params.set("revenueView", next);
    params.set("financialTab", "revenue");
    navigate(buildUrl(params.toString(), window.location.hash, "revenue"));
  };

  return (
    <Tabs value={view} onValueChange={goTab} className="space-y-4">
      {reason && <p role="status">{reason}</p>}
      {/* Forecast and Terminal ROI are pages of the Finance area, so the row above already lists them. */}
      {state.value !== "forecasting" && state.value !== "terminal-roi" && <PageTabsRow label="Revenue view" selectTestId="select-finance-view" value={view} onChange={goTab} tabs={VIEWS} />}
      {state.value !== "forecasting" && state.value !== "terminal-roi" && <ResidualRevenue />}
      <TabsContent value="forecasting" className="mt-0"><Forecasting /></TabsContent>
      <TabsContent value="terminal-roi" className="mt-0"><TerminalROI /></TabsContent>
    </Tabs>
  );
}
