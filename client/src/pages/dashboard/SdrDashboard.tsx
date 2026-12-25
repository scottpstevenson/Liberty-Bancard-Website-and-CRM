import { PageTitle } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  return (
    <div className="space-y-4" data-testid="page-sdr-dashboard">
      <div>
        <PageTitle className="text-xl font-bold tracking-tight" data-testid="text-sdr-title">Sales assistant</PageTitle>
        <p className="text-sm text-muted-foreground">What the assistant has found and done. It cannot contact anyone while outreach is paused.</p>
      </div>

      <Tabs defaultValue="summary" data-testid="tabs-sdr">
        <TabsList className="h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="summary" data-testid="tab-sdr-summary">Summary</TabsTrigger>
          <TabsTrigger value="discovery" data-testid="tab-sdr-discovery">Finding businesses</TabsTrigger>
          <TabsTrigger value="funnel" data-testid="tab-sdr-funnel">Stages</TabsTrigger>
          <TabsTrigger value="stuck" data-testid="tab-sdr-stuck">Stuck leads</TabsTrigger>
          <TabsTrigger value="channels" data-testid="tab-sdr-channels">Sent today</TabsTrigger>
          <TabsTrigger value="alerts" data-testid="tab-sdr-alerts">Alerts</TabsTrigger>
          <TabsTrigger value="sms" data-testid="tab-sdr-sms">Texts</TabsTrigger>
          <TabsTrigger value="enrichment" data-testid="tab-sdr-enrichment">Lookups</TabsTrigger>
          <TabsTrigger value="voice" data-testid="tab-sdr-voice">AI calls</TabsTrigger>
          <TabsTrigger value="nightlycontrols" data-testid="tab-sdr-nightlycontrols">Night search</TabsTrigger>
          <TabsTrigger value="chat" data-testid="tab-sdr-chat">Website chat</TabsTrigger>
          <TabsTrigger value="processors" data-testid="tab-sdr-processors">Card processors</TabsTrigger>
          <TabsTrigger value="sources" data-testid="tab-sdr-sources">Lead sources</TabsTrigger>
          <TabsTrigger value="identity" data-testid="tab-sdr-identity">Inboxes</TabsTrigger>
          <TabsTrigger value="market" data-testid="tab-sdr-market">Areas</TabsTrigger>
          <TabsTrigger value="kpi" data-testid="tab-sdr-kpi">Last 7 days</TabsTrigger>
          <TabsTrigger value="contacts" data-testid="tab-sdr-contacts">People found</TabsTrigger>
        </TabsList>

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
