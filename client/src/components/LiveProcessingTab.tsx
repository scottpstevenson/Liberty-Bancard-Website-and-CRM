import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { EmptyPanel, FactItem, Facts, LoadProblem, Panel, SectionLoading, sectionButton } from "@/pages/dashboard/contact-detail-tabs/shared";

interface MidDailyStat {
  id: number;
  mid: string;
  dealId: number | null;
  date: string;
  volume: string | null;
  txCount: number | null;
  avgTicket: string | null;
  effectiveRate: string | null;
  chargebackCount: number | null;
  chargebackAmount: string | null;
  refundCount: number | null;
  fetchedAt: string | null;
}

interface MidStatsResponse {
  stats: MidDailyStat[];
  mid: string | null;
  fetchedAt: string | null;
  message?: string;
}

interface LiveProcessingTabProps {
  dealId: number;
  mid: string | null;
}

function fmt(val: string | number | null | undefined, type: "currency" | "percent" | "number" = "number") {
  if (val == null || val === "") return "—";
  const n = typeof val === "string" ? parseFloat(val) : val;
  if (isNaN(n)) return "—";
  if (type === "currency") return formatMoney(n);
  if (type === "percent") return `${(n * 100).toFixed(2)}%`;
  return n.toLocaleString("en-US");
}

/** A stored day such as "2026-12-24" is a calendar day, so it must not shift with the viewer's time zone. */
const dayText = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default function LiveProcessingTab({ dealId, mid }: LiveProcessingTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery<MidStatsResponse>({
    queryKey: ["/api/deals", dealId, "mid-stats"],
    queryFn: async () => {
      const res = await fetch(`/api/deals/${dealId}/mid-stats?days=30`, { credentials: "include" });
      if (!res.ok) throw new Error("Card sales unavailable");
      return res.json();
    },
    enabled: !!dealId,
  });

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/refresh-mid-stats`);
      return res.json();
    },
    onSuccess: (d: any) => {
      toast({ title: "Card sales updated", description: typeof d?.rowsUpserted === "number" ? `${plural(d.rowsUpserted, "day")} updated.` : undefined });
      queryClient.invalidateQueries({ queryKey: ["/api/deals", dealId, "mid-stats"] });
    },
    onError: (err: Error) => {
      toast({ title: "Card sales not updated", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (!mid) return <EmptyPanel title="No merchant ID yet">The processor gives this deal a merchant ID when it is approved. Card sales appear after that.</EmptyPanel>;
  if (isLoading) return <SectionLoading label="Loading card sales" />;
  if (isError) return <LoadProblem what="Card sales" onRetry={() => void refetch()} />;

  const stats = data?.stats ?? [], fetchedAt = data?.fetchedAt ?? null;
  const update = <Button size="sm" variant="outline" className={sectionButton} onClick={() => refreshMutation.mutate()} disabled={refreshMutation.isPending} data-testid="button-refresh-mid-stats">
    <RefreshCw className="h-4 w-4" aria-hidden="true" />{refreshMutation.isPending ? "Updating…" : "Update"}</Button>;
  if (stats.length === 0) return <EmptyPanel title="No card sales yet" action={update}>Merchant ID <span data-testid="text-mid-label">{mid}</span>. Choose Update to ask the processor for the last 30 days.</EmptyPanel>;

  const days = [...stats].sort((a, b) => a.date.localeCompare(b.date));
  const sum = (rows: MidDailyStat[], pick: (row: MidDailyStat) => string | number | null) => rows.reduce((total, row) => total + (Number(pick(row)) || 0), 0);
  const volume = sum(stats, s => s.volume), sales = sum(stats, s => s.txCount), chargebacks = sum(stats, s => s.chargebackCount);
  const half = Math.floor(days.length / 2), before = sum(days.slice(0, half), s => s.volume), after = sum(days.slice(half), s => s.volume);
  const change = before > 0 && days.length >= 4 ? ((after - before) / before) * 100 : null;
  const stale = fetchedAt ? Date.now() - new Date(fetchedAt).getTime() > 26 * 3600000 : false;
  const chart = days.map(s => ({ date: dayText(s.date), volume: Number(s.volume) || 0 }));

  return (
    <div className="space-y-4" data-testid="live-processing-tab">
      <Panel title="Last 30 days" action={update}
        note={<>Merchant ID <span data-testid="text-mid-display">{mid}</span>{fetchedAt && <span className={stale ? "block font-medium text-amber-800 dark:text-amber-300" : "block"} data-testid="badge-data-freshness">{stale ? "May be out of date. Last updated" : "Updated"} {formatBusinessDateTime(fetchedAt)}</span>}</>}>
        <div data-testid="mid-stats-summary"><Facts>
          <FactItem label="Card sales"><span data-testid="text-total-volume">{fmt(volume, "currency")}</span>{change !== null && <span className="block font-normal text-muted-foreground" data-testid="text-volume-trend">{change >= 0 ? "Up" : "Down"} {Math.abs(change).toFixed(1)}% in the later half</span>}</FactItem>
          <FactItem label="Payments"><span data-testid="text-total-tx">{fmt(sales)}</span><span className="block font-normal text-muted-foreground">over {plural(stats.length, "day")}</span></FactItem>
          <FactItem label="Average ticket" testId="text-avg-ticket">{sales > 0 ? fmt(volume / sales, "currency") : "—"}</FactItem>
          <FactItem label="Chargebacks"><span className={chargebacks > 0 ? "text-destructive" : undefined} data-testid="text-chargeback-count">{chargebacks}</span></FactItem>
        </Facts></div>
      </Panel>

      <Panel title="Card sales by day" testId="card-volume-chart">
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={chart} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="date" tick={{ fontSize: 12 }} minTickGap={24} stroke="hsl(var(--muted-foreground))" />
            <YAxis width={56} tickFormatter={v => `$${Number(v).toLocaleString("en-US", { notation: "compact" })}`} tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
            <Tooltip formatter={(val: number) => [formatMoney(val), "Card sales"]} contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", borderRadius: "6px", fontSize: "12px" }} />
            <Area type="monotone" dataKey="volume" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </Panel>

      <Panel title="Day by day" testId="card-daily-table">
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="border-b text-left text-muted-foreground">
            <th className="py-2 font-normal">Day</th><th className="py-2 text-right font-normal">Sales</th><th className="py-2 text-right font-normal">Payments</th>
            <th className="hidden py-2 text-right font-normal sm:table-cell">Average ticket</th><th className="hidden py-2 text-right font-normal sm:table-cell">Effective rate</th><th className="hidden py-2 text-right font-normal sm:table-cell">Chargebacks</th>
          </tr></thead>
          <tbody>{[...days].reverse().map((s, i) => <tr key={s.id} className="border-b last:border-0" data-testid={`row-mid-stat-${i}`}>
            <td className="py-2">{dayText(s.date)}{(s.chargebackCount || 0) > 0 && <span className="block text-destructive sm:hidden">{plural(s.chargebackCount!, "chargeback")}</span>}</td>
            <td className="py-2 text-right">{fmt(s.volume, "currency")}</td><td className="py-2 text-right">{fmt(s.txCount)}</td>
            <td className="hidden py-2 text-right sm:table-cell">{fmt(s.avgTicket, "currency")}</td><td className="hidden py-2 text-right sm:table-cell">{fmt(s.effectiveRate, "percent")}</td>
            <td className={`hidden py-2 text-right sm:table-cell ${(s.chargebackCount || 0) > 0 ? "font-medium text-destructive" : ""}`}>{s.chargebackCount || 0}</td>
          </tr>)}</tbody>
        </table>
      </Panel>
    </div>
  );
}
