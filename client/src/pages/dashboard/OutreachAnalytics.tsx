import GovernedExperiments from "./GovernedExperiments";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { Link } from "wouter";
import { formatBusinessDateTime, formatPhone, formatRate, plural } from "@shared/crm-format";
import type { Campaign, OutboundMessage } from "@shared/schema";
import { outreachViews } from "@/lib/crm-destination-state";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";

const STATUS: Record<string, string> = { queued: "Waiting", scheduled: "Scheduled", sending: "Sending", sent: "Sent", delivered: "Delivered", opened: "Opened", clicked: "Clicked", replied: "Replied", bounced: "Bounced", failed: "Failed", canceled: "Canceled", cancelled: "Canceled", suppressed: "Not sent, on the do-not-contact list", active: "Active", paused: "Paused", completed: "Finished", draft: "Draft" };
const CHANNEL: Record<string, string> = { email: "Email", sms: "Text message", linkedin: "LinkedIn", call: "Call" };
const words = (value: string) => value.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const badge = (status: string): "default" | "secondary" | "destructive" => ["bounced", "failed"].includes(status) ? "destructive" : ["active", "delivered", "replied"].includes(status) ? "default" : "secondary";

export default function OutreachAnalytics() {
  const child=useC4RetainedSelection("/dashboard/reporting","outreachView",outreachViews,"campaigns");

  const { data: campaigns, isLoading: campaignsLoading, isError: campaignsError, refetch: retryCampaigns } = useQuery<Campaign[]>({
    queryKey: ["/api/campaigns", "all"],
    queryFn:async({signal})=>{
      const response=await fetch("/api/campaigns?scope=all",{credentials:"include",signal});
      if(!response.ok)throw new Error("Campaigns could not be loaded.");
      const rows=await response.json();
      if(!Array.isArray(rows)||rows.some(c=>!Number.isInteger(c?.id)||typeof c?.name!=="string"))
        throw new Error("Campaigns could not be read.");
      return rows;
    },
  });

  const { data: messages, isLoading: messagesLoading, isError: messagesError, refetch: retryMessages } = useQuery<OutboundMessage[]>({
    queryKey: ["/api/outbound-messages", "?limit=50"],
    queryFn: async ({signal}) => {
      const res = await fetch("/api/outbound-messages?limit=50", { credentials: "include",signal });
      if (!res.ok) throw new Error("Messages could not be loaded.");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Messages could not be read.");
      return rows;
    },
  });

  const campaignMetricsAvailable = !!campaigns && campaigns.every(c =>
    [c.totalSent, c.totalOpened, c.totalReplied, c.totalBounced].every(value => typeof value === "number"&&Number.isFinite(value)&&value>=0),
  );
  const totalCampaigns = campaigns?.length;
  const totalSent = campaignMetricsAvailable ? campaigns.reduce((sum, c) => sum + c.totalSent!, 0) : null;
  const totalOpened = campaignMetricsAvailable ? campaigns.reduce((sum, c) => sum + c.totalOpened!, 0) : null;
  const totalReplied = campaignMetricsAvailable ? campaigns.reduce((sum, c) => sum + c.totalReplied!, 0) : null;
  const totalBounced = campaignMetricsAvailable ? campaigns.reduce((sum, c) => sum + c.totalBounced!, 0) : null;
  const sortedCampaigns = [...(campaigns ?? [])].sort((a, b) => (b.createdAt ? new Date(b.createdAt).getTime() : 0) - (a.createdAt ? new Date(a.createdAt).getTime() : 0));
  const total = (value: number | null) => value == null ? "Not recorded" : value.toLocaleString("en-US");
  const figures: Array<[string, string, string, string]> = [
    ["total-sent", "Messages sent", total(totalSent), totalCampaigns == null ? "" : plural(totalCampaigns, "campaign")],
    ["open-rate", "Opened", formatRate(totalOpened, totalSent, 1), `${total(totalOpened)} messages`],
    ["reply-rate", "Replied", formatRate(totalReplied, totalSent, 1), `${total(totalReplied)} messages`],
    ["bounce-rate", "Bounced", formatRate(totalBounced, totalSent, 1), `${total(totalBounced)} messages`],
  ];

  return (
    <div className="space-y-5">
      <div><h2 className="text-lg font-semibold" data-testid="text-outreach-analytics-title">Outreach Analytics</h2><p className="text-sm text-muted-foreground">Totals across all campaigns, since each one began.</p></div>

      {campaignsLoading ? <CrmDataState state="loading" message="Loading campaigns…" />
        : campaignsError || !campaigns ? <CrmDataState state="unavailable" message="Campaign reporting is unavailable. The tabs below still work." onRetry={() => void retryCampaigns()} />
        : <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-card p-4 lg:grid-cols-4" data-testid="text-total-campaigns">{figures.map(([id, label, value, note]) => <div key={id} data-testid={`card-kpi-${id}`}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={`text-${id}`}>{value}</dd><dd className="text-xs text-muted-foreground">{note}</dd></div>)}</dl>}
      {child.issues.map(issue => <p key={issue.key} role="status" className="text-sm text-destructive">This link asked for a view that does not exist, so Campaigns is shown.</p>)}
      <Tabs value={child.value} onValueChange={value => { if (outreachViews.includes(value as typeof child.value)) child.setValue(value as typeof child.value); }} data-testid="outreach-tabs">
        <PageTabsRow label="Outreach report" value={child.value} onChange={value => { if (outreachViews.includes(value as typeof child.value)) child.setValue(value as typeof child.value); }} tabs={[
          { value: "campaigns", label: "Campaigns", testId: "tab-campaigns" },
          { value: "ab-testing", label: "A/B tests", testId: "tab-ab-testing" },
          { value: "messages", label: "Messages", testId: "tab-messages" },
        ]} />

        <TabsContent value="campaigns" className="mt-4">
          {campaignsLoading ? <CrmDataState state="loading" message="Loading campaigns…" />
            : campaignsError || !campaigns ? <CrmDataState state="unavailable" message="Campaigns could not be loaded." onRetry={() => void retryCampaigns()} />
            : sortedCampaigns.length === 0 ? <div className="rounded-lg border bg-card p-6 text-sm" data-testid="text-no-campaigns"><p className="font-medium">No campaigns yet</p><p className="mt-1 text-muted-foreground">Results show here after a campaign is created and sent. <Link className="underline underline-offset-2" href="/dashboard/outbound-center">Open Campaigns</Link></p></div>
            : <div className="rounded-lg border bg-card px-4" data-testid="card-campaign-performance">
              <div className="hidden grid-cols-[1fr_7rem_repeat(4,6rem)] gap-3 border-b py-3 text-sm font-medium text-muted-foreground md:grid"><span>Campaign</span><span>Status</span>{["Sent", "Opened", "Replied", "Bounced"].map(h => <span key={h} className="text-right">{h}</span>)}</div>
              <ul className="divide-y">{sortedCampaigns.map(c => (
                <li key={c.id} className="grid grid-cols-2 gap-x-3 gap-y-1 py-3 text-sm md:grid-cols-[1fr_7rem_repeat(4,6rem)] md:items-center" data-testid={`row-campaign-${c.id}`}>
                  <span className="min-w-0 break-words font-medium md:truncate" title={c.name} data-testid={`text-campaign-name-${c.id}`}>{c.name}</span>
                  <span className="text-right md:text-left"><Badge variant={badge(c.status || "draft")} data-testid={`badge-campaign-status-${c.id}`}>{STATUS[c.status || "draft"] ?? words(c.status!)}</Badge></span>
                  {([["sent", c.totalSent], ["opened", c.totalOpened], ["replied", c.totalReplied], ["bounced", c.totalBounced]] as const).map(([key, n]) => <span key={key} className="tabular-nums md:text-right" data-testid={`text-campaign-${key}-${c.id}`}><span className="text-muted-foreground md:hidden">{words(key)}: </span>{n ?? "—"}{key !== "sent" && n != null && c.totalSent ? <span className="text-xs text-muted-foreground"> ({formatRate(n, c.totalSent, 1)})</span> : null}</span>)}
                </li>))}</ul>
            </div>}
        </TabsContent>

        <TabsContent value="ab-testing" className="mt-4 space-y-4" data-testid="tab-content-ab-testing"><GovernedExperiments /></TabsContent>

        <TabsContent value="messages" className="mt-4">
          {messagesError ? <CrmDataState state="unavailable" message="Messages could not be loaded." onRetry={() => void retryMessages()} />
            : messagesLoading ? <CrmDataState state="loading" message="Loading messages…" />
            : !messages || messages.length === 0 ? <div className="rounded-lg border bg-card p-6 text-sm" data-testid="text-no-messages"><p className="font-medium">No messages yet</p><p className="mt-1 text-muted-foreground">Outreach messages show here once they are prepared or sent.</p></div>
            : <div className="rounded-lg border bg-card px-4" data-testid="card-recent-messages"><p className="border-b py-3 text-sm text-muted-foreground">The latest {messages.length} messages</p>
              <ul className="divide-y">{messages.map(m => (
                <li key={m.id} className="grid gap-x-4 gap-y-1 py-3 text-sm md:grid-cols-[1.2fr_1.5fr_7rem_10rem_13rem] md:items-center" data-testid={`row-message-${m.id}`}>
                  <span className="min-w-0 truncate font-medium" title={m.toEmail || m.toPhone || undefined}>{m.toEmail || formatPhone(m.toPhone)}</span>
                  <span className="min-w-0 truncate" title={m.personalizedSubject || m.subject || undefined}>{m.personalizedSubject || m.subject || "No subject"}</span>
                  <span className="text-muted-foreground">{CHANNEL[m.channel || "email"] ?? words(m.channel!)}</span>
                  <span><Badge variant={badge(m.status || "queued")} data-testid={`badge-message-status-${m.id}`}>{STATUS[m.status || "queued"] ?? words(m.status!)}</Badge></span>
                  <span className="text-muted-foreground">{m.sentAt ? formatBusinessDateTime(m.sentAt) : m.scheduledFor ? `Planned for ${formatBusinessDateTime(m.scheduledFor)}` : "Not sent"}</span>
                </li>))}</ul></div>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
