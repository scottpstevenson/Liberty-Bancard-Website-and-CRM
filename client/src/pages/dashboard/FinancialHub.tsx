import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ViewSelect } from "@/components/crm/ViewSelect";
import ResidualRevenue from "./ResidualRevenue";
import Forecasting from "./Forecasting";
import TerminalROI from "./TerminalROI";
import { financialState, financialUrl, revenueViews, selectionMessage, selectValue } from "@/lib/crm-destination-state";

/** One row for the whole workspace. The first five are the revenue views; saved links keep their two parameters. */
const VIEWS = [
  { value: "dashboard", label: "Revenue", testId: "tab-financial-revenue" },
  { value: "by-partner", label: "By partner", testId: "tab-by-partner" },
  { value: "reconcile", label: "Import", testId: "tab-reconcile" },
  { value: "history", label: "Import history", testId: "tab-history" },
  { value: "payouts", label: "Payouts", testId: "tab-payouts" },
  { value: "forecasting", label: "Forecast", testId: "tab-financial-forecasting" },
  { value: "terminal-roi", label: "Terminal ROI", testId: "tab-financial-terminal-roi" },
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
      <ViewSelect label="Finance view" value={view} options={VIEWS} onChange={goTab} testId="select-finance-view" />
      <div className="hidden md:block"><TabsList aria-label="Finance views">
        {VIEWS.map(v => <TabsTrigger key={v.value} value={v.value} data-testid={v.testId}>{v.label}</TabsTrigger>)}
      </TabsList></div>
      {state.value !== "forecasting" && state.value !== "terminal-roi" && <ResidualRevenue />}
      <TabsContent value="forecasting" className="mt-0"><Forecasting /></TabsContent>
      <TabsContent value="terminal-roi" className="mt-0"><TerminalROI /></TabsContent>
    </Tabs>
  );
}
