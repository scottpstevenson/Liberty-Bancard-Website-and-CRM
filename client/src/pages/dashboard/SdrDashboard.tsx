import { type ComponentType, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { ChannelHealth } from "./sdr/ChannelHealth";
import { ChatAnalytics } from "./sdr/ChatAnalytics";
import { DiscoveryDashboard } from "./sdr/DiscoveryDashboard";
import { IdentityHealthDashboard } from "./sdr/IdentityHealthDashboard";
import { LeadContactsPanel } from "./sdr/LeadContactsPanel";
import { MarketExpansionDashboard } from "./sdr/MarketExpansionDashboard";
import { SmsMetricsPanel } from "./sdr/SmsMetricsPanel";
import { SourceQualityDashboard } from "./sdr/SourceQualityDashboard";
import { VoiceAiStatusPanel } from "./sdr/VoiceAiStatusPanel";
import { WeeklyKpiReport } from "./sdr/WeeklyKpiReport";
import { SummaryCards } from "./sdr/SummaryCards";
import { FunnelVisualization } from "./sdr/FunnelVisualization";
import { StuckLeads } from "./sdr/StuckLeads";
import { AnomalyAlertsPanel } from "./sdr/AnomalyAlertsPanel";
import { ConfirmationFailuresPanel } from "./sdr/ConfirmationFailuresPanel";

const LINKS: ReadonlyArray<{ label: string; text: string; href: string }> = [
  { label: "Prospecting", text: "Find businesses, with spending checks and approval", href: "/dashboard/lead-ops?tab=businesses" },
  { label: "Enrichment", text: "Contact details that were looked up, and what needs a decision", href: "/dashboard/canonical-enrichment" },
  { label: "Sending", text: "Inboxes, what was sent and how it was received", href: "/dashboard/deliverability-hub" },
  { label: "Marketing report", text: "Replies, sources and results over time", href: "/dashboard/reporting?tab=growth" },
  { label: "Website chat bot", text: "What the bot says and when it hands over to a person", href: "/dashboard/automation?tab=chatbot" },
  { label: "Automations", text: "Everything that runs by itself, with an on and off switch", href: "/dashboard/automations" },
];

const SentToday = () => <div className="space-y-4"><ChannelHealth /><SmsMetricsPanel /></div>;
/** Figures and lists people look at now and then. Each one loads only when it is opened. */
const DETAILS: ReadonlyArray<{ id: string; label: string; text: string; Panel: ComponentType }> = [
  { id: "week", label: "Last 7 days", text: "Leads, outreach, statements and results", Panel: WeeklyKpiReport },
  { id: "search", label: "Finding businesses", text: "Places to look, what was found and past searches", Panel: DiscoveryDashboard },
  { id: "people", label: "People found", text: "Names, emails and phone numbers by business", Panel: LeadContactsPanel },
  { id: "sources", label: "Results by lead source", text: "Which sources reply, meet and sign", Panel: SourceQualityDashboard },
  { id: "areas", label: "Areas", text: "Businesses found by state and city", Panel: MarketExpansionDashboard },
  { id: "sent", label: "Sent and called today", text: "Emails, texts and calls against the daily limits", Panel: SentToday },
  { id: "calls", label: "AI calls", text: "Whether they are on, and what each script has", Panel: VoiceAiStatusPanel },
  { id: "chat", label: "Website chat today", text: "Chats, leads and bookings", Panel: ChatAnalytics },
  { id: "inboxes", label: "Sending inboxes", text: "Bounces, replies and warnings for each inbox", Panel: IdentityHealthDashboard },
];

function Detail({ id, label, text, Panel }: (typeof DETAILS)[number]) {
  const [open, setOpen] = useState(false);
  return <div className="rounded-lg border bg-card">
    <h3><button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm" aria-expanded={open} aria-controls={`sdr-detail-${id}`} onClick={() => setOpen(!open)} data-testid={`button-sdr-detail-${id}`}>
      <span className="min-w-0"><span className="block font-medium">{label}</span><span className="block text-muted-foreground">{text}</span></span><ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" /></button></h3>
    <div id={`sdr-detail-${id}`} hidden={!open} className="border-t p-4">{open && <Panel />}</div>
  </div>;
}

/** A search can only be started from Prospecting. One that is still scheduled can be stopped here. */
function NightSearch() {
  const { toast } = useToast(), queryClient = useQueryClient();
  const { data } = useQuery<{ nightlySchedulerActive: boolean }>({ queryKey: ["/api/sdr/discovery/status"], refetchInterval: 30_000 });
  const stop = useMutation({
    mutationFn: () => apiRequest("POST", "/api/sdr/discovery/nightly/stop", {}),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/sdr/discovery/status"] }); toast({ title: "Night search stopped" }); },
    onError: (error) => toast({ title: "Night search was not stopped", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });
  if (!data?.nightlySchedulerActive) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm" role="status"><p>Night search is on. It looks for new businesses every night.</p>
    <Button variant="outline" className="min-h-11" disabled={stop.isPending} onClick={() => stop.mutate()} data-testid="btn-toggle-nightly">{stop.isPending ? "Stopping…" : "Stop night search"}</Button></div>;
}

/** One summary: today, what needs a person, and where the rest lives. */
export default function SdrDashboard() {
  return <CrmPage className="space-y-6" data-testid="page-sdr-dashboard">
    <CrmPageHeader title="Sales assistant" titleTestId="text-sdr-title" description="What the assistant has found and done. It cannot contact anyone while outreach is paused." />
    <NightSearch />
    <SummaryCards />
    <section aria-label="Needs a person" className="space-y-6"><StuckLeads /><AnomalyAlertsPanel /><ConfirmationFailuresPanel /></section>
    <FunnelVisualization />
    <section aria-labelledby="sdr-details" className="space-y-2">
      <h2 id="sdr-details" className="text-base font-semibold">More detail</h2>
      {DETAILS.map((detail) => <Detail key={detail.id} {...detail} />)}
    </section>
    <section aria-labelledby="sdr-more" className="space-y-2">
      <h2 id="sdr-more" className="text-base font-semibold">Related pages</h2>
      <ul className="grid gap-2 sm:grid-cols-2">{LINKS.map((link) => <li key={link.href}>
        <Link href={link.href} className="flex min-h-14 items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2 text-sm hover:bg-muted/50"><span className="min-w-0"><span className="block font-medium">{link.label}</span><span className="block text-muted-foreground">{link.text}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link></li>)}</ul>
    </section>
  </CrmPage>;
}
