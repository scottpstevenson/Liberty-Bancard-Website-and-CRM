import { useLocation, useSearch } from "wouter";
import OperatorDashboard from "./OperatorDashboard";
import SystemReadiness from "./SystemReadiness";
import SeoHealth from "./SeoHealth";
import IncidentsDashboard from "./IncidentsDashboard";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { PageTabs } from "@/components/crm/PageTabs";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { JobHealthPanel } from "@/components/operator/JobHealthPanel";
import { SystemStatusPanel } from "@/components/operator/SystemStatus";
import { useAuth } from "@/hooks/use-auth";
import { systemState, systemUrl, selectionMessage } from "@/lib/crm-destination-state";

const TABS = [
  { value: "status", label: "Status", testId: "tab-system-status" },
  { value: "readiness", label: "Setup and tests", testId: "tab-system-readiness" },
  { value: "monitor", label: "Operations", testId: "tab-system-monitor", adminOnly: true },
  { value: "incidents", label: "Failed work", testId: "tab-system-incidents", adminOnly: true },
  { value: "seo", label: "Website search", testId: "tab-system-seo" },
] as const;

export default function SystemHealthHub() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const search = useSearch();
  const state = systemState(search, isAdmin);
  const reason = state.issues[0]?.reason ?? selectionMessage(search);
  const [, navigate] = useLocation();
  const tabs = TABS.filter(tab => isAdmin || !("adminOnly" in tab));
  const goTab = (value: string) => { if (tabs.some(tab => tab.value === value)) navigate(systemUrl(search, window.location.hash, value)); };
  return <div className="space-y-4">
    <CrmPageHeader title="System status" titleTestId="text-system-status-title" description="Whether every part of the CRM is working, and where to fix what is not." />
    <PageHeadingLevel level={2}>
      {reason && <p role="status" className="text-sm text-muted-foreground">{state.issues[0]?.kind === "forbidden" ? "Only an admin can open that page, so you see another one." : "That link did not match a page here, so you see another one."}</p>}
      <PageTabs label="System status section" selectTestId="select-system-tab" value={state.tab} tabs={tabs} onChange={goTab}>
        {state.tab === "status" ? <SystemStatusPanel isAdmin={isAdmin} />
          : state.tab === "monitor" ? <OperatorDashboard />
          : state.tab === "readiness" ? <div className="space-y-6"><SystemReadiness /><JobHealthPanel /></div>
          : state.tab === "seo" ? <SeoHealth /> : <IncidentsDashboard />}
      </PageTabs>
    </PageHeadingLevel>
  </div>;
}
