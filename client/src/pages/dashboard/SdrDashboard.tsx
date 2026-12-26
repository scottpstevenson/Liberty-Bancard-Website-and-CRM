import { useState } from "react";
import { PageTitle } from "@/components/ui/page-header";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { SummaryCards } from "./sdr/SummaryCards";
import { FunnelVisualization } from "./sdr/FunnelVisualization";
import { StuckLeads } from "./sdr/StuckLeads";
import { ChannelHealth } from "./sdr/ChannelHealth";
import { ChatAnalytics } from "./sdr/ChatAnalytics";
import { DiscoveryDashboard } from "./sdr/DiscoveryDashboard";
import { ProcessorIntelligence } from "./sdr/ProcessorIntelligence";
import { SourceQualityDashboard } from "./sdr/SourceQualityDashboard";
import { IdentityHealthDashboard } from "./sdr/IdentityHealthDashboard";
import { MarketExpansionDashboard } from "./sdr/MarketExpansionDashboard";
import { WeeklyKpiReport } from "./sdr/WeeklyKpiReport";
import { AnomalyAlertsPanel } from "./sdr/AnomalyAlertsPanel";
import { ConfirmationFailuresPanel } from "./sdr/ConfirmationFailuresPanel";
import { SmsMetricsPanel } from "./sdr/SmsMetricsPanel";
import { VoiceAiStatusPanel } from "./sdr/VoiceAiStatusPanel";
import { SerperEnrichmentPanel } from "./sdr/SerperEnrichmentPanel";
import { DiscoveryControlsPanel } from "./sdr/DiscoveryControlsPanel";
import { LeadContactsPanel } from "./sdr/LeadContactsPanel";

export default function SdrDashboard() {
  const [openTab, setOpenTab] = useState("summary");
  return (
    <div className="space-y-4" data-testid="page-sdr-dashboard">
      <div>
        <PageTitle className="text-xl font-bold tracking-tight" data-testid="text-sdr-title">Sales assistant</PageTitle>
        <p className="text-sm text-muted-foreground">What the assistant has found and done. It cannot contact anyone while outreach is paused.</p>
      </div>

      <Tabs value={openTab} onValueChange={setOpenTab} data-testid="tabs-sdr">
        <PageTabsRow label="Sales assistant view" value={openTab} onChange={setOpenTab} tabs={[
          { value: "summary", label: "Summary", testId: "tab-sdr-summary" },
          { value: "discovery", label: "Finding businesses", testId: "tab-sdr-discovery" },
          { value: "funnel", label: "Stages", testId: "tab-sdr-funnel" },
          { value: "stuck", label: "Stuck leads", testId: "tab-sdr-stuck" },
          { value: "channels", label: "Sent today", testId: "tab-sdr-channels" },
          { value: "alerts", label: "Alerts", testId: "tab-sdr-alerts" },
          { value: "sms", label: "Texts", testId: "tab-sdr-sms" },
          { value: "enrichment", label: "Lookups", testId: "tab-sdr-enrichment" },
          { value: "voice", label: "AI calls", testId: "tab-sdr-voice" },
          { value: "nightlycontrols", label: "Night search", testId: "tab-sdr-nightlycontrols" },
          { value: "chat", label: "Website chat", testId: "tab-sdr-chat" },
          { value: "processors", label: "Card processors", testId: "tab-sdr-processors" },
          { value: "sources", label: "Lead sources", testId: "tab-sdr-sources" },
          { value: "identity", label: "Inboxes", testId: "tab-sdr-identity" },
          { value: "market", label: "Areas", testId: "tab-sdr-market" },
          { value: "kpi", label: "Last 7 days", testId: "tab-sdr-kpi" },
          { value: "contacts", label: "People found", testId: "tab-sdr-contacts" },
        ]} />

        <TabsContent value="summary" className="mt-4">
          <SummaryCards />
        </TabsContent>

        <TabsContent value="discovery" className="mt-4">
          <DiscoveryDashboard />
        </TabsContent>

        <TabsContent value="funnel" className="mt-4">
          <FunnelVisualization />
        </TabsContent>

        <TabsContent value="stuck" className="mt-4">
          <StuckLeads />
        </TabsContent>

        <TabsContent value="channels" className="mt-4">
          <ChannelHealth />
        </TabsContent>

        <TabsContent value="alerts" className="mt-4">
          <div className="space-y-8">
            <AnomalyAlertsPanel />
            <ConfirmationFailuresPanel />
          </div>
        </TabsContent>

        <TabsContent value="sms" className="mt-4">
          <SmsMetricsPanel />
        </TabsContent>

        <TabsContent value="enrichment" className="mt-4">
          <SerperEnrichmentPanel />
        </TabsContent>

        <TabsContent value="voice" className="mt-4">
          <VoiceAiStatusPanel />
        </TabsContent>

        <TabsContent value="nightlycontrols" className="mt-4">
          <DiscoveryControlsPanel />
        </TabsContent>

        <TabsContent value="chat" className="mt-4">
          <ChatAnalytics />
        </TabsContent>

        <TabsContent value="processors" className="mt-4">
          <ProcessorIntelligence />
        </TabsContent>

        <TabsContent value="sources" className="mt-4">
          <SourceQualityDashboard />
        </TabsContent>

        <TabsContent value="identity" className="mt-4">
          <IdentityHealthDashboard />
        </TabsContent>

        <TabsContent value="market" className="mt-4">
          <MarketExpansionDashboard />
        </TabsContent>

        <TabsContent value="kpi" className="mt-4">
          <WeeklyKpiReport />
        </TabsContent>

        <TabsContent value="contacts" className="mt-4">
          <LeadContactsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
