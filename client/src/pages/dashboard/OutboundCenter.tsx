import { PageHeadingLevel } from "@/components/ui/page-header";
import { PageTitle } from "@/components/ui/page-header";
import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { outboundSelectorState, typedTabUrl } from "@/lib/crm-destination-state";
import { lazy, Suspense } from "react";
import { useAuth } from "@/hooks/use-auth";
import OutreachCommandPage from "./OutreachCommand";
import CampaignsPage from "./Campaigns";
import SequencesPage from "./Sequences";
import OutreachAnalyticsPage from "./OutreachAnalytics";
import ColdLeadsPage from "./ColdLeads";
import Cr06Governance from "./Cr06Governance";
const ReleasePanel = lazy(() => import("./CanonicalBacklog").then(module => ({ default: module.ReleasePanel })));

/**
 * Outbound Command Center — unified tabbed shell
 * Merges: Campaigns, Sequences, OutreachCommand, ColdLeads, OutreachAnalytics
 *
 * Tab "command"   → Outreach Command (read-only pipeline visibility;
 *                    import/enrichment/GHL-sync live in Lead Ops / GHL Integration)
 * Tab "campaigns" → Email campaigns
 * Tab "sequences" → Drip sequences
 * Tab "prospects" → Re-engagement (dormant-contact list; URL param kept as
 *                    "prospects" for legacy bookmark compatibility, see #1963)
 * Tab "analytics" → Outreach analytics
 *
 * URL: /dashboard/outbound-center?tab=command|campaigns|sequences|prospects|analytics
 *
 * Legacy routes that redirect here:
 *   /dashboard/campaigns          → tab=campaigns
 *   /dashboard/sequences          → tab=sequences
 *   /dashboard/outreach-command   → tab=command (already redirected in App.tsx)
 *   /dashboard/cold-leads         → tab=prospects
 *   /dashboard/acquisition-hub    → tab=analytics
 *   /dashboard/outreach-hub       → redirect to here
 */
export default function OutboundCenter() {
  const { user } = useAuth();
  const search = useSearch();
  const [, navigate] = useLocation();

  // Single codec: duplicate or invalid `tab` values fall back to Command and say so.
  const selector = outboundSelectorState(search);
  const tab: string = selector.value;
  const campaignTabs = [
    { value: "campaigns", label: "Campaigns", testId: "tab-outbound-campaigns" },
    ...(user?.role === "admin" ? [{ value: "release", label: "Review and release", testId: "tab-outbound-release" }] : []),
    { value: "governance", label: "Approvals", testId: "tab-outbound-governance" },
    { value: "prospects", label: "Re-engagement", testId: "tab-outbound-reengagement" },
    { value: "analytics", label: "Results", testId: "tab-outbound-analytics" },
  ];

  // A user choice is a new history entry so Back restores the previous selection.
  const handleTabChange = (value: string) => navigate(typedTabUrl("/dashboard/outbound-center", search, window.location.hash, { tab: value }));

  return (
    <CrmPage className="space-y-4" data-testid="page-campaigns">
      {tab === "sequences" || tab === "command"
        ? <PageTitle className="text-2xl font-semibold" data-testid="text-page-title">{tab === "sequences" ? "Sequences" : "Counts and signatures"}</PageTitle>
        : <PageTitle className="text-2xl font-semibold" data-testid="text-page-title">Campaigns</PageTitle>}
      {selector.issues.length > 0 && (
        <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="outbound-selection-issue">{selector.issues[0].reason}</p>
      )}
      <PageHeadingLevel level={2}>
      <Tabs value={tab} onValueChange={handleTabChange} className="max-md:mt-3!">
        {/* Sequences and Sending have their own place in the Marketing row, so only the campaign pages share these tabs. */}
        {campaignTabs.some(item => item.value === tab) && <PageTabsRow label="Campaign view" value={tab} onChange={handleTabChange} tabs={campaignTabs} />}

        <TabsContent value="command" data-testid="tab-content-command">
          <OutreachCommandPage />
        </TabsContent>

        <TabsContent value="campaigns" data-testid="tab-content-campaigns">
          <CampaignsPage embedded />
        </TabsContent>
        <TabsContent value="release" data-testid="tab-content-release">
          {user?.role === "admin"
            ? <Suspense fallback={<CrmDataState state="loading" message="Loading release review…" />}><ReleasePanel /></Suspense>
            : <CrmDataState state="denied" message="Campaign release is available to administrators." />}
        </TabsContent>

        <TabsContent value="sequences" data-testid="tab-content-sequences">
          <SequencesPage />
        </TabsContent>

        <TabsContent value="governance" data-testid="tab-content-governance">
          <Cr06Governance />
        </TabsContent>

        <TabsContent value="prospects" data-testid="tab-content-prospects">
          <ColdLeadsPage />
        </TabsContent>

        <TabsContent value="analytics" data-testid="tab-content-analytics">
          <OutreachAnalyticsPage />
        </TabsContent>
      </Tabs>
      </PageHeadingLevel>
    </CrmPage>
  );
}
