import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { monthLabel } from "@/lib/recorded-amount";
import type { Forecast, KnownTotal } from "@shared/forecast";
import { formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";

const money = (t: KnownTotal) => formatMoney(t.amount === null ? null : Math.round(t.amount));
const missingNote = (t: KnownTotal) => t.missing ? `${plural(t.missing, "deal")} with no estimate left out` : "Every open deal has an estimate";
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");
/** "2026-12-24" as "Dec 24, 2026". The server already chose the business day. */
const dayLabel = (day: string | null) => day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" }) : "Not set";

export default function Forecasting() {
  const { data, isError, refetch } = useQuery<Forecast>({ queryKey: ["/api/forecasting/summary"] });
  if (isError) return <CrmDataState state="unavailable" message="The forecast could not be loaded." onRetry={() => void refetch()} />;
  if (!data) return <div className="space-y-4" role="status" aria-label="Loading forecast"><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (!data.openDeals) return <section className="space-y-2 rounded-xl border bg-card p-4" data-testid="page-forecasting">
    <h2 className="text-lg font-semibold">Forecast</h2>
    <p className="text-sm" data-testid="text-no-forecast">There are no open sales deals, so there is nothing to forecast. <Link className="underline" href="/dashboard/pipeline">Open Pipeline</Link> to add one.</p>
  </section>;
  const [thisMonth, nextMonth] = data.months;
  const most = Math.max(...data.months.map(m => m.weighted.amount ?? 0), 0);

  return (
    <div className="space-y-6" data-testid="page-forecasting">
      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="forecast-title">
        <h2 id="forecast-title" className="text-lg font-semibold">Forecast from {plural(data.openDeals, "open deal")}</h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="kpi-cards">
          {[
            { id: "kpi-total-pipeline", label: "Monthly profit if every deal closes", total: data.monthlyProfit, note: missingNote(data.monthlyProfit) },
            { id: "kpi-weighted-forecast", label: "Weighted by stage", total: data.weightedProfit, note: "Each deal counted at its chance of closing" },
            { id: "kpi-this-month", label: `Weighted, follow-up in ${monthLabel(thisMonth.month)}`, total: thisMonth.weighted, note: plural(thisMonth.deals, "deal") },
            { id: "kpi-next-month", label: `Weighted, follow-up in ${monthLabel(nextMonth.month)}`, total: nextMonth.weighted, note: plural(nextMonth.deals, "deal") },
          ].map(k => (
            <div key={k.id} data-testid={k.id}>
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums" data-testid={`${k.id}-value`}>{k.id.endsWith("month") && !data.months[k.id === "kpi-this-month" ? 0 : 1].deals ? "—" : money(k.total)}</dd>
              <dd className="text-xs text-muted-foreground">{k.note}</dd>
            </div>
          ))}
        </dl>
        {(data.overdueFollowUps > 0 || data.noFollowUp > 0) && <p className="text-sm">
          Not in any month: {[data.overdueFollowUps && `${plural(data.overdueFollowUps, "deal")} with an overdue follow-up`, data.noFollowUp && `${plural(data.noFollowUp, "deal")} with no follow-up date`].filter(Boolean).join(" and ")}. <Link className="underline" href="/dashboard/pipeline">Open Pipeline</Link>
        </p>}
        <details className="text-xs text-muted-foreground"><summary className="min-h-8 cursor-pointer font-medium">How the forecast works</summary>
          <p>It multiplies the estimated monthly profit on each open deal by the chance of closing at its stage, and places the deal in the month of its next follow-up. Won, lost and nurture deals are left out. It is an estimate, not booked revenue. As of {formatBusinessDateTime(data.asOf)}.</p>
        </details>
      </section>

      <Card data-testid="card-stage-breakdown">
        <CardHeader className="pb-3"><CardTitle className="text-base">By stage</CardTitle></CardHeader>
        <CardContent>
            <ul className="divide-y md:hidden">{data.stages.map(s => <li key={s.stage} className="space-y-1 py-3 text-sm"><p className="flex justify-between gap-3 font-medium"><span>{s.stage}</span><span className="tabular-nums">{money(s.weighted)}</span></p><p className="text-xs text-muted-foreground">{plural(s.deals, "deal")} · {Math.round(s.chance * 100)}% chance · {s.profit.amount === null ? "profit not recorded" : `${money(s.profit)} a month if all close`}</p></li>)}</ul>
            <div className="hidden overflow-x-auto md:block"><Table data-testid="table-stage-breakdown">
              <TableHeader><TableRow><TableHead>Stage</TableHead><TableHead className="text-right">Deals</TableHead><TableHead className="text-right">Monthly volume</TableHead><TableHead className="text-right">Monthly profit</TableHead><TableHead className="text-right">Chance</TableHead><TableHead className="text-right">Weighted</TableHead></TableRow></TableHeader>
              <TableBody>{data.stages.map(s => (
                <TableRow key={s.stage} data-testid={`row-stage-${slug(s.stage)}`}>
                  <TableCell className="font-medium">{s.stage}</TableCell>
                  <TableCell className="text-right tabular-nums" data-testid={`text-count-${slug(s.stage)}`}>{s.deals}</TableCell>
                  <TableCell className="text-right tabular-nums" data-testid={`text-volume-${slug(s.stage)}`}>{money(s.volume)}</TableCell>
                  <TableCell className="text-right tabular-nums" data-testid={`text-profit-${slug(s.stage)}`}>{money(s.profit)}</TableCell>
                  <TableCell className="text-right tabular-nums" data-testid={`text-weight-${slug(s.stage)}`}>{Math.round(s.chance * 100)}%</TableCell>
                  <TableCell className="text-right font-medium tabular-nums" data-testid={`text-weighted-${slug(s.stage)}`}>{money(s.weighted)}</TableCell>
                </TableRow>))}</TableBody>
            </Table></div>
        </CardContent>
      </Card>

      {most > 0 && <Card data-testid="card-monthly-forecast">
        <CardHeader className="pb-3"><CardTitle className="text-base">Next six months, weighted</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-2" data-testid="chart-monthly-forecast">{data.months.map(m => (
            <li key={m.month} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 text-sm" data-testid={`bar-month-${m.month}`}>
              <span>{monthLabel(m.month)}</span>
              <span className="h-3 rounded-sm bg-muted" aria-hidden="true"><span className="block h-3 rounded-sm bg-primary/80" style={{ width: `${most ? ((m.weighted.amount ?? 0) / most) * 100 : 0}%` }} /></span>
              <span className="min-w-24 text-right tabular-nums" data-testid={`text-bar-value-${m.month}`}>{m.deals ? money(m.weighted) : "—"}</span>
            </li>))}</ul>
        </CardContent>
      </Card>}

      {data.topDeals.length > 0 && <Card data-testid="card-top-deals">
        <CardHeader className="pb-3"><CardTitle className="text-base">Largest open deals</CardTitle></CardHeader>
        <CardContent>
            <ul className="divide-y" data-testid="table-top-deals">{data.topDeals.map(d => (
              <li key={d.id} data-testid={`row-deal-${d.id}`}><Link href={`/dashboard/pipeline?id=${d.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 py-2 text-sm hover:bg-muted/40">
                <span className="min-w-0 flex-1 basis-48 truncate font-medium" title={d.name ?? undefined}>{d.name ?? "Name not recorded"}</span>
                <span className="text-muted-foreground">{d.stage} · {d.followUp ? `follow-up ${dayLabel(d.followUp)}` : "no follow-up date"}</span>
                <span className="font-medium tabular-nums" data-testid={`text-deal-profit-${d.id}`}>{formatMoney(d.profit)}</span>
              </Link></li>))}</ul>
        </CardContent>
      </Card>}
    </div>
  );
}
