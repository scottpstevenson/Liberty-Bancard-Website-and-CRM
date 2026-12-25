import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useStaffNames } from "@/hooks/use-staff-names";
import { readDeadline } from "@/lib/read-deadline";
import { plainError } from "@/lib/report-error";
import { operationsReportCsv } from "@/lib/operations-report-export";
import { operationsReportSchema, parseOperationsSpend, type OperationsReportData } from "@shared/operations-report";
import { formatBusinessDate, formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download } from "lucide-react";

const num = (n: number) => n.toLocaleString("en-US");
const estimate = (n: number | null) => n == null ? "—" : formatMoney(n, { currency: "USD", cents: true });
const SOURCE: Record<string, string> = { "organic/direct": "No source recorded", website: "Website", import: "Import", manual: "Added by hand", referral: "Referral" };
const source = (s: string) => SOURCE[s] ?? s;
const industry = (s: string) => s === "Unknown" ? "Not recorded" : s;
const STATUS: Record<string, string> = { active: "Active", paused: "Paused", draft: "Draft", archived: "Archived" };

function download(name: string, headers: string[], rows: (string | number | null)[][], report: OperationsReportData) {
  const url = URL.createObjectURL(new Blob([operationsReportCsv(headers, rows, report)], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

type Column<T> = { label: string; cell: (row: T) => ReactNode; number?: boolean };
/** Rows as a table on a wide screen and as labelled cards on a phone. */
function ReportTable<T>({ rows, columns, empty, keyOf }: { rows: T[]; columns: Column<T>[]; empty: string; keyOf: (row: T, i: number) => string | number }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const [first, ...rest] = columns;
  return <>
    <table className="hidden w-full text-sm md:table"><thead><tr className="border-b">{columns.map(c => <th key={c.label} scope="col" className={`px-2 py-2 font-medium text-muted-foreground ${c.number ? "text-right" : "text-left"}`}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={keyOf(row, i)} className="border-b last:border-0">{columns.map(c => <td key={c.label} className={`max-w-xs truncate px-2 py-2.5 ${c.number ? "text-right tabular-nums" : ""}`}>{c.cell(row)}</td>)}</tr>)}</tbody></table>
    <ul className="divide-y md:hidden">{rows.map((row, i) => <li key={keyOf(row, i)} className="py-3 text-sm"><p className="font-medium">{first.cell(row)}</p><dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1">{rest.map(c => <div key={c.label}><dt className="text-xs text-muted-foreground">{c.label}</dt><dd className="tabular-nums">{c.cell(row)}</dd></div>)}</dl></li>)}</ul>
  </>;
}

function Section({ title, note, onExport, testId, children }: { title: string; note?: string; onExport?: () => void; testId?: string; children: ReactNode }) {
  return <Card><CardHeader className="flex flex-row items-start justify-between gap-3 pb-3"><div className="min-w-0"><CardTitle className="text-base">{title}</CardTitle>{note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}</div>
    {onExport && <Button variant="outline" className="min-h-11 shrink-0" onClick={onExport} data-testid={testId} aria-label={`Export ${title}`}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Export</Button>}</CardHeader><CardContent>{children}</CardContent></Card>;
}

export default function OperationsReport() {
  const [days, setDays] = useState("30");
  const [adSpend, setAdSpend] = useState("");
  const [applied, setApplied] = useState(0);
  const [spendError, setSpendError] = useState<string | null>(null);
  const { data, isPending, isError, refetch, isFetching } = useCrmQuery<OperationsReportData>({
    queryKey: ["/api/reporting/operations", days, applied],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/reporting/operations?${new URLSearchParams({ days, adSpend: String(applied) })}`, { credentials: "include", signal: readDeadline(signal, 20_000) });
      if (!res.ok) throw new Error("The operations report could not be loaded.");
      const parsed = operationsReportSchema.safeParse(await res.json());
      if (!parsed.success || parsed.data.days !== Number(days) || parsed.data.adSpend !== applied) throw new Error("The operations report could not be read.");
      return parsed.data;
    },
  }, 20_000);
  const person = useStaffNames();
  const [allTasks, setAllTasks] = useState(false);
  const apply = () => {
    try { const value = parseOperationsSpend(adSpend || "0"); setSpendError(null); if (value === applied) void refetch(); else setApplied(value); }
    catch (error) { setSpendError(plainError(error, "Enter an amount such as 4500 or 4500.50.")); }
  };

  const filters = <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); apply(); }}>
    <div className="min-w-0 flex-1 space-y-1 sm:flex-none"><Label htmlFor="operations-period">Period</Label>
      <select id="operations-period" value={days} onChange={e => setDays(e.target.value)} className="block min-h-11 w-full rounded-md border bg-background px-3 text-base sm:w-40">{[7, 14, 30, 60, 90].map(n => <option key={n} value={n}>Last {n} days</option>)}</select></div>
    <div className="min-w-0 flex-1 space-y-1 sm:flex-none"><Label htmlFor="operations-spend">Ad spend in this period ($)</Label>
      <Input id="operations-spend" data-testid="input-operations-spend" inputMode="decimal" aria-invalid={!!spendError} aria-describedby={spendError ? "operations-spend-error" : undefined} className="min-h-11 text-base sm:w-48" placeholder="4500" value={adSpend} onChange={e => setAdSpend(e.target.value)} /></div>
    <Button type="submit" className="min-h-11" data-testid="button-apply-operations" disabled={isFetching}>{isFetching ? "Loading…" : "Apply"}</Button>
    {spendError && <p id="operations-spend-error" role="alert" className="w-full text-sm text-destructive">{spendError}</p>}
  </form>;

  // A failed refresh may mean the viewer lost access: never leave older rows or exports on screen.
  if (isPending) return <div className="space-y-5">{filters}<CrmDataState state="loading" message="Loading the operations report…" /></div>;
  if (isError || !data?.meta?.exact) return <div className="space-y-5">{filters}
    <div role="alert" className="space-y-3 rounded-lg border bg-card p-6"><p className="font-medium">Operations report unavailable</p><p className="text-sm text-muted-foreground">The latest figures for the last {days} days could not be confirmed, so nothing is shown.</p><Button variant="outline" onClick={() => void refetch()} data-testid="button-retry-operations" className="min-h-11">Retry</Button></div></div>;

  const incidents = data.incidentSummary;
  return (
    <div className="space-y-5" data-testid="operations-report">
      {filters}
      <p className="text-sm text-muted-foreground">{formatBusinessDate(data.meta.period.startInclusive)} to {formatBusinessDate(data.meta.period.endExclusive)}, Eastern time. Read {formatBusinessDateTime(data.meta.asOf)}.</p>

      <Section title="Activity in this period" note="Each line is counted on its own; they are not steps of one group of leads."
        onExport={() => download("operations-activity.csv", ["Activity", "Count"], data.funnel.map(s => [s.stage, s.count]), data)}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">{data.funnel.map(s => <div key={s.stage}><dt className="text-xs text-muted-foreground">{({ Leads: "New leads", Replies: "Replies received", Proposals: "Proposals created", Applications: "Applications submitted", "Closed Won": "Deals won", "Active Merchants": "Merchants gone live" } as Record<string, string>)[s.stage] ?? s.stage}</dt><dd className="text-xl font-semibold tabular-nums">{num(s.count)}</dd></div>)}</dl>
      </Section>

      <Section title="Leads and cost by source" testId="button-export-operations-cpl"
        note={data.adSpend > 0 ? `Spend estimate assumption: ${data.meta.spendAllocation.assumption}` : "Enter your ad spend above to estimate the cost per lead. The CRM has no connected spend source."}
        onExport={() => download("leads-by-source.csv", ["Source", "Leads", "Deals at Call Booked now", "Deals won", "Estimated cost per lead", "Estimated cost per booked deal", "Estimated cost per won deal"], data.cplBySource.map(r => [source(r.source), r.leads, r.bookedCalls, r.signedMerchants, r.cpl, r.cpb, r.cps]), data)}>
        <ReportTable rows={data.cplBySource} keyOf={r => r.source} empty="No leads were created in this period." columns={[
          { label: "Source", cell: r => source(r.source) }, { label: "Leads", number: true, cell: r => num(r.leads) }, { label: "At Call Booked now", number: true, cell: r => num(r.bookedCalls) }, { label: "Won so far", number: true, cell: r => num(r.signedMerchants) },
          ...(data.adSpend > 0 ? [{ label: "Cost per lead", number: true, cell: (r: OperationsReportData["cplBySource"][number]) => estimate(r.cpl) }, { label: "Cost per won deal", number: true, cell: (r: OperationsReportData["cplBySource"][number]) => estimate(r.cps) }] : [])]} />
      </Section>

      <Section title="Leads and wins by industry" onExport={() => download("leads-by-industry.csv", ["Industry", "Leads", "Deals at Call Booked now", "Deals won", "Won deals per lead"], data.closeRateByVertical.map(r => [industry(r.vertical), r.leads, r.booked, r.signed, r.leadToSigned]), data)}>
        <ReportTable rows={data.closeRateByVertical} keyOf={r => r.vertical} empty="No leads were created in this period." columns={[
          { label: "Industry", cell: r => industry(r.vertical) }, { label: "Leads", number: true, cell: r => num(r.leads) }, { label: "At Call Booked now", number: true, cell: r => num(r.booked) }, { label: "Won so far", number: true, cell: r => num(r.signed) },
          { label: "Won of leads", number: true, cell: r => r.leads < 5 || r.leadToSigned == null ? <span title="Shown once there are 5 leads">—</span> : `${Math.round(r.leadToSigned * 100)}%` }]} />
      </Section>

      <Section title={`Overdue tasks${data.overdueTasks.length === 50 ? " (oldest 50)" : data.overdueTasks.length ? ` (${data.overdueTasks.length})` : ""}`} onExport={data.overdueTasks.length ? () => download("overdue-tasks.csv", ["Task", "Assigned to", "Due (Eastern)", "Days overdue"], data.overdueTasks.map(t => [t.title, person(t.assignedTo), formatBusinessDateTime(t.dueDate), t.daysOverdue]), data) : undefined}>
        <ReportTable rows={allTasks ? data.overdueTasks : data.overdueTasks.slice(0, 10)} keyOf={t => t.id} empty="No overdue tasks." columns={[
          { label: "Task", cell: t => <span title={t.title}>{t.title}</span> }, { label: "Assigned to", cell: t => person(t.assignedTo) }, { label: "Due", cell: t => formatBusinessDateTime(t.dueDate) }, { label: "Overdue", number: true, cell: t => t.daysOverdue < 1 ? "Less than a day" : plural(t.daysOverdue, "day") }]} />
        {data.overdueTasks.length > 10 && <Button variant="outline" className="mr-4 mt-3 min-h-11" onClick={() => setAllTasks(v => !v)} aria-expanded={allTasks} data-testid="button-all-overdue">{allTasks ? "Show fewer" : `Show all ${data.overdueTasks.length}`}</Button>}
        {data.overdueTasks.length > 0 && <Link href="/dashboard/tasks-appointments?tab=tasks" className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-2">Open Work</Link>}
      </Section>

      <Section title="People added to sequences" note="Replies are not recorded against a sequence, so there is no reply rate by sequence." onExport={() => download("sequence-enrollments.csv", ["Sequence", "Status", "Added in this period"], data.sequenceReplyRates.map(r => [r.name, STATUS[r.status] ?? r.status, r.enrolled]), data)}>
        <ReportTable rows={data.sequenceReplyRates} keyOf={r => r.id} empty="Nobody was added to a sequence in this period." columns={[{ label: "Sequence", cell: r => r.name }, { label: "Status", cell: r => STATUS[r.status] ?? r.status }, { label: "Added", number: true, cell: r => num(r.enrolled) }]} />
      </Section>

      <Section title="System problems, last 7 days">
        <dl className="grid gap-4 sm:grid-cols-2">{([["Background jobs that failed", incidents.queueFailures7d, incidents.mostRecentQueueIncident], ["GoHighLevel updates that failed", incidents.ghlSyncFailures7d, incidents.mostRecentGhlIncident]] as const).map(([label, n, last]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className={`text-xl font-semibold tabular-nums ${n ? "text-destructive" : ""}`}>{num(n)}</dd>{last && <dd className="text-xs text-muted-foreground">Last one {formatBusinessDateTime(last.occurredAt)}</dd>}</div>)}</dl>
      </Section>
    </div>
  );
}
