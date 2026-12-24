import { useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { easternDate } from "@shared/conversion-funnel";
import { formatBusinessDate } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { Copy, Download, QrCode } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  Tooltip as RechartsTooltip,
} from "recharts";
import QRCode from "qrcode";

interface SparkPoint { week: string; count: number }

interface ChannelRow {
  channel: string;
  periodCount: number;
  prevPeriodCount: number;
  thisWeek: number;
  lastWeek: number;
  conversionRate: number | null;
  sparkline: SparkPoint[];
}

interface GrowthKPIData {
  thisWeekTotal: number;
  prevWeekTotal: number;
  weekOverWeekChange: number | null;
  displayWeeks: number;
  channels: ChannelRow[];
  weekLabels: string[];
}

interface GeneratedLink {
  id: string;
  channel: string;
  medium: string;
  campaign: string;
  destination: string;
  url: string;
  createdAt: string;
}

const TIME_RANGES: { label: string; weeks: number }[] = [
  { label: "This week", weeks: 1 },
  { label: "Last 4 weeks", weeks: 4 },
  { label: "Last 12 weeks", weeks: 12 },
];

const CHANNEL_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  reddit: "Reddit",
  partner: "Partner",
  gbp: "Google Business Profile",
  affiliate: "Affiliate",
  newsletter: "Newsletter",
  haro: "HARO",
  youtube: "YouTube",
  direct: "Direct",
  unknown: "Source not recorded",
  other: "Other",
};

const UTM_CHANNELS: { value: string; label: string; medium: string }[] = [
  { value: "linkedin", label: "LinkedIn", medium: "social" },
  { value: "reddit", label: "Reddit", medium: "social" },
  { value: "haro", label: "HARO", medium: "pr" },
  { value: "partner", label: "Partner", medium: "referral" },
  { value: "newsletter", label: "Newsletter", medium: "email" },
  { value: "webinar", label: "Webinar", medium: "event" },
  { value: "gbp", label: "Google Business Profile", medium: "organic" },
  { value: "youtube", label: "YouTube", medium: "video" },
  { value: "podcast", label: "Podcast", medium: "podcast" },
  { value: "email-blast", label: "Email blast", medium: "email" },
  { value: "event", label: "Event", medium: "event" },
];

const DESTINATION_PAGES: { value: string; label: string }[] = [
  { value: "/upload-statement", label: "Upload statement" },
  { value: "/get-started", label: "Get started" },
  { value: "/free-analysis", label: "Free analysis" },
  { value: "/savings-calculator", label: "Savings calculator" },
  { value: "/estimate", label: "Estimate" },
  { value: "/partners", label: "Partners" },
];

const LINK_HISTORY_KEY = "lb_utm_link_history";
const MAX_HISTORY = 20;

function loadLinkHistory(): GeneratedLink[] {
  try {
    const raw = localStorage.getItem(LINK_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLinkHistory(links: GeneratedLink[]) {
  localStorage.setItem(LINK_HISTORY_KEY, JSON.stringify(links.slice(0, MAX_HISTORY)));
}


function buildUTMUrl(channel: string, medium: string, campaign: string, destination: string): string {
  const origin = window.location.origin;
  const url = new URL(origin + destination);
  url.searchParams.set("utm_source", channel);
  url.searchParams.set("utm_medium", medium);
  if (campaign) url.searchParams.set("utm_campaign", campaign.replace(/\s+/g, "-").toLowerCase());
  url.searchParams.set("utm_content", easternDate());
  return url.toString();
}

function Sparkline({ data }: { data: SparkPoint[] }) {
  if (!data || data.length < 2) {
    return <div className="h-8 w-20 bg-muted/40 rounded" />;
  }
  return (
    <div className="h-8 w-20">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <Line
            type="monotone"
            dataKey="count"
            stroke="hsl(var(--primary))"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          <RechartsTooltip
            contentStyle={{ fontSize: 12, padding: "2px 6px" }}
            formatter={(v: number) => [v, "new contacts"]}
            labelFormatter={(l: string) => `Week of ${l}`}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function GrowthKPI() {
  const { toast } = useToast();
  const [selectedRange, setSelectedRange] = useState(TIME_RANGES[2]);

  // UTM builder state
  const [utmChannel, setUtmChannel] = useState("");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [utmDestination, setUtmDestination] = useState("/upload-statement");
  const [generatedUrl, setGeneratedUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [linkHistory, setLinkHistory] = useState<GeneratedLink[]>(() => loadLinkHistory());

  const { data, isLoading, isError, refetch } = useQuery<GrowthKPIData>({
    queryKey: ["/api/analytics/growth-kpi", selectedRange.weeks],
    queryFn: async () => {
      const res = await fetch(`/api/analytics/growth-kpi?weeks=${selectedRange.weeks}`, { credentials: "include" });
      if (!res.ok) throw new Error("New contacts could not be loaded.");
      return res.json();
    },
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  });

  const selectedChannelConfig = UTM_CHANNELS.find(c => c.value === utmChannel);

  const handleGenerate = useCallback(async () => {
    if (!utmChannel) {
      toast({ title: "Choose a channel first", variant: "destructive" });
      return;
    }
    const cfg = UTM_CHANNELS.find(c => c.value === utmChannel);
    if (!cfg) return;

    const url = buildUTMUrl(cfg.value, cfg.medium, utmCampaign, utmDestination);
    setGeneratedUrl(url);

    try {
      const dataUrl = await QRCode.toDataURL(url, { width: 200, margin: 2 });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl("");
    }

    const newLink: GeneratedLink = {
      id: crypto.randomUUID(),
      channel: cfg.label,
      medium: cfg.medium,
      campaign: utmCampaign || "No name",
      destination: utmDestination,
      url,
      createdAt: new Date().toISOString(),
    };

    const updated = [newLink, ...linkHistory].slice(0, MAX_HISTORY);
    setLinkHistory(updated);
    saveLinkHistory(updated);
  }, [utmChannel, utmCampaign, utmDestination, linkHistory, toast]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      toast({ title: "Link copied" });
    });
  };

  const change = data?.weekOverWeekChange;
  const rows = (data?.channels ?? []).filter(c => c.periodCount || c.prevPeriodCount || c.conversionRate != null);
  const current = selectedRange.weeks === 1 ? "This week" : `Last ${selectedRange.weeks} weeks`, before = selectedRange.weeks === 1 ? "Week before" : `${selectedRange.weeks} weeks before`;
  const exportCsv = () => {
    if (!data) return;
    const lines = [["New contacts by source", current], ["Weeks", "Monday to Sunday, Eastern time"], [], ["Source", current, before, "Became a deal (all time)"],
      ...data.channels.map(c => [CHANNEL_LABELS[c.channel] ?? c.channel, c.periodCount, c.prevPeriodCount, c.conversionRate == null ? "Too few to say" : `${c.conversionRate}%`])];
    const url = URL.createObjectURL(new Blob([lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `new-contacts-by-source-${easternDate()}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5" data-testid="growth-kpi-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">New contacts by source</h2><p className="text-sm text-muted-foreground">Contacts added to the CRM, imports included. Weeks run Monday to Sunday, Eastern time.</p></div>
        <div className="flex flex-wrap items-center gap-2" data-testid="time-range-toggle">
          <label htmlFor="growth-range" className="sr-only">Period</label>
          <select id="growth-range" className="min-h-11 rounded-md border bg-background px-3 text-base" value={selectedRange.weeks} onChange={e => setSelectedRange(TIME_RANGES.find(r => r.weeks === Number(e.target.value)) ?? TIME_RANGES[2])}>{TIME_RANGES.map(r => <option key={r.weeks} value={r.weeks}>{r.label}</option>)}</select>
          <Button variant="outline" className="min-h-11" disabled={!data} data-testid="button-download-growth-csv" onClick={exportCsv}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Export</Button>
        </div>
      </div>

      {isError ? <CrmDataState state="unavailable" message="New contacts could not be loaded." onRetry={() => void refetch()} />
        : isLoading || !data ? <CrmDataState state="loading" message="Loading new contacts…" />
        : <Card data-testid="card-channel-breakdown"><CardContent className="space-y-4 pt-5">
          <dl className="grid grid-cols-2 gap-4 sm:max-w-md">
            <div data-testid="card-weekly-signups"><dt className="text-sm text-muted-foreground">Added this week so far</dt><dd className="text-2xl font-semibold tabular-nums" data-testid="text-this-week-total">{data.thisWeekTotal.toLocaleString("en-US")}</dd></div>
            <div data-testid="card-wow-trend"><dt className="text-sm text-muted-foreground">Added last week</dt><dd className="text-2xl font-semibold tabular-nums">{data.prevWeekTotal.toLocaleString("en-US")}</dd><dd className="text-xs text-muted-foreground" data-testid="text-wow-change">{change == null ? "Nothing to compare with" : `This week is ${change > 0 ? `${change}% higher` : change < 0 ? `${-change}% lower` : "level"} so far`}</dd></div>
          </dl>
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">No contacts were added in this period.</p> : <div>
            <div className="hidden grid-cols-[1fr_7rem_7rem_8rem_6rem] gap-3 border-b pb-2 text-sm font-medium text-muted-foreground md:grid"><span>Source</span><span className="text-right" data-testid="th-current-period">{current}</span><span className="text-right" data-testid="th-prev-period">{before}</span><span className="text-right" title="Deals from this source out of all its contacts, all time">Became a deal</span><span>Last 8 weeks</span></div>
            <ul className="divide-y" data-testid="table-channels">{rows.map(ch => (
              <li key={ch.channel} className="grid grid-cols-2 items-center gap-x-3 gap-y-1 py-2 text-sm md:grid-cols-[1fr_7rem_7rem_8rem_6rem]" data-testid={`row-channel-${ch.channel}`}>
                <span className="col-span-2 font-medium md:col-span-1">{CHANNEL_LABELS[ch.channel] ?? ch.channel}</span>
                <span className="tabular-nums md:text-right" data-testid={`text-channel-period-${ch.channel}`}><span className="text-muted-foreground md:hidden">{current}: </span>{ch.periodCount.toLocaleString("en-US")}</span>
                <span className="tabular-nums text-muted-foreground md:text-right" data-testid={`text-channel-prev-${ch.channel}`}><span className="md:hidden">Before: </span>{ch.prevPeriodCount.toLocaleString("en-US")}</span>
                <span className="tabular-nums md:text-right" data-testid={`badge-channel-conv-${ch.channel}`}><span className="text-muted-foreground md:hidden">Became a deal: </span>{ch.conversionRate == null ? "—" : `${ch.conversionRate}%`}</span>
                <Sparkline data={ch.sparkline} />
              </li>))}</ul>
          </div>}
        </CardContent></Card>}

      {/* ── UTM Link Builder ── */}
      <details className="rounded-lg border bg-card" data-testid="card-utm-builder">
        <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium">Make a tracked link</summary>
        <div className="space-y-5 px-4 pb-4">
          <p className="text-sm text-muted-foreground">Contacts who arrive through the link are counted under its channel above.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label htmlFor="utm-channel">Channel</Label>
              <Select value={utmChannel} onValueChange={setUtmChannel}>
                <SelectTrigger id="utm-channel" data-testid="select-utm-channel">
                  <SelectValue placeholder="Choose a channel" />
                </SelectTrigger>
                <SelectContent>
                  {UTM_CHANNELS.map(c => (
                    <SelectItem key={c.value} value={c.value} data-testid={`option-channel-${c.value}`}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="utm-medium">Type</Label>
              <Input
                id="utm-medium"
                value={selectedChannelConfig?.medium ?? ""}
                readOnly
                className="bg-muted/40 text-muted-foreground"
                data-testid="input-utm-medium"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="utm-campaign">Campaign name (optional)</Label>
              <Input
                id="utm-campaign"
                placeholder="e.g. june-outreach"
                value={utmCampaign}
                onChange={e => setUtmCampaign(e.target.value)}
                data-testid="input-utm-campaign"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="utm-destination">Page it opens</Label>
              <Select value={utmDestination} onValueChange={setUtmDestination}>
                <SelectTrigger id="utm-destination" data-testid="select-utm-destination">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DESTINATION_PAGES.map(p => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button className="min-h-11" onClick={handleGenerate} disabled={!utmChannel} data-testid="button-generate-utm">
            Make link
          </Button>

          {generatedUrl && (
            <div className="space-y-4" data-testid="utm-result">
              <div className="p-3 rounded-md bg-muted/50 text-sm break-all flex items-start gap-2">
                <span className="flex-1" data-testid="text-generated-url">{generatedUrl}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-11 w-11 shrink-0"
                  onClick={() => copyToClipboard(generatedUrl)}
                  aria-label="Copy link"
                  data-testid="button-copy-generated-url"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>

              {qrDataUrl && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4" data-testid="qr-code-section">
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={qrDataUrl}
                      alt="QR code for the tracked link"
                      className="w-32 h-32 rounded-md border"
                      data-testid="img-qr-code"
                    />
                    <Button
                      variant="outline"
                      onClick={() => {
                        const a = document.createElement("a");
                        a.href = qrDataUrl;
                        a.download = `qr-${utmChannel}-${Date.now()}.png`;
                        a.click();
                      }}
                      className="gap-1.5"
                      data-testid="button-download-qr"
                    >
                      <QrCode className="h-4 w-4" />
                      Download QR code
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground max-w-xs">
                    Print this for events. It opens the same tracked link.
                  </p>
                </div>
              )}
            </div>
          )}
          {linkHistory.length > 0 && <div data-testid="card-link-history"><h3 className="text-sm font-medium">Links made in this browser</h3>
            <ul className="mt-2 divide-y" data-testid="table-link-history">{linkHistory.map(link => <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm" data-testid={`row-link-${link.id}`}><span className="min-w-0">{link.channel} · {link.campaign} <span className="text-muted-foreground">· {formatBusinessDate(link.createdAt)}</span></span><Button variant="ghost" className="min-h-11" onClick={() => copyToClipboard(link.url)} data-testid={`button-copy-link-${link.id}`} aria-label={`Copy link for ${link.channel}`}><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy</Button></li>)}</ul></div>}
        </div>
      </details>
    </div>
  );
}
