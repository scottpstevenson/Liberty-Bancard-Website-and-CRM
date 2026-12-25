import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { businessDayKey, formatBusinessDateTime } from "@shared/business-time";
import { businessMonth, shiftDay } from "@shared/business-periods";
import { easternDate } from "@shared/conversion-funnel";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { departmentReportBoundary, type DealLabel } from "@shared/department-report";
import { ONBOARDING_STAGES, SALES_STAGES } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useOperationsRequest, useOperationsScopeReset } from "@/hooks/use-operations-request";
import { apiRequest as read } from "@/lib/queryClient";
import { companyOrigin } from "@/lib/company-return";
import { plainError } from "@/lib/report-error";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download } from "lucide-react";

type State = { stage: string | null; owner: string | null; pipeline: string | null; archived: boolean };
type Report = { companyLinks?: Record<string, { id: number; name: string }>; dealLabels?: Record<string, DealLabel>; opening: number; closing: number; reconciles: boolean; entered: unknown[]; exited: unknown[]; asOf: string; coverageStart: string; movements: Array<{ eventId: number; dealId: number; at: string; direction: "in" | "out"; from: State | null; to: State }> };
type Definition = { stage: string; pipeline: string; owner: string };
type Saved = { id: string; cadence: string; pausedAt: string | null; opening: string | null; closing: string | null; nextReady: string | null; definition: Definition };
type Staff = { id: string; name: string; email: string };

const PIPELINES = { sales: "Sales", onboarding: "Onboarding", retention: "Retention" } as Record<string, string>;
const STAGES: Record<string, readonly string[]> = { sales: SALES_STAGES, onboarding: ONBOARDING_STAGES, retention: SALES_STAGES };
const iso = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : "";
const selectClass = "block min-h-11 w-full rounded-md border bg-background px-3 text-base";

function whatHappened(m: Report["movements"][number]) {
  const stage = m.to.stage ?? "no stage";
  if (!m.from) return `Created in ${stage}`;
  if (m.to.archived && !m.from.archived) return "Archived";
  if (m.from.archived && !m.to.archived) return `Restored in ${stage}`;
  if (m.from.stage !== m.to.stage) return `${m.from.stage ?? "No stage"} to ${stage}`;
  if (m.from.owner !== m.to.owner) return "Changed owner";
  return "Changed pipeline";
}

export function DepartmentMovementReport() {
  const { user } = useAuth();
  const staff = user?.role !== "agent";
  const command = useOperationsRequest();
  const search = useSearch(), [, navigate] = useLocation(), params = new URLSearchParams(search);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  useOperationsScopeReset(() => { setBusy(null); setError(""); setNotice(""); });

  const coverage = useCrmQuery<{ coverageStart: string }>({ queryKey: ["/api/department-reports/coverage"] });
  const saved = useCrmQuery<{ items: Saved[] }>({ queryKey: ["/api/department-reports/schedules"] });
  const people = useCrmQuery<Staff[]>({ queryKey: ["/api/records/staff", "all"], enabled: staff, queryFn: async ({ signal }) => (await read("GET", "/api/records/staff", undefined, undefined, signal)).json() });

  // The address keeps the end day exclusive; people pick the last day they want to see.
  const today = easternDate(), firstDay = coverage.data ? businessDayKey(coverage.data.coverageStart)! : null;
  const from = params.get("movementFrom") || shiftDay(today, -6), end = params.get("movementTo") || shiftDay(today, 1);
  const exactFrom = iso(params.get("movementFromInstant")), exactTo = iso(params.get("movementToInstant"));
  const requested = exactFrom || (departmentReportBoundary(from) ?? "");
  const opening = coverage.data && requested && Date.parse(requested) < Date.parse(coverage.data.coverageStart) ? coverage.data.coverageStart : requested;
  const closing = exactTo || (departmentReportBoundary(end) ?? "");
  const valid = !!opening && !!closing && Date.parse(opening) < Date.parse(closing);
  const filters: Definition = { stage: params.get("movementStage") ?? "", owner: params.get("movementOwner") ?? "", pipeline: params.get("movementPipeline") ?? "" };
  const query = new URLSearchParams({ from: opening, to: closing, timezone: "America/New_York", ...filters });
  const report = useCrmQuery<Report>({ queryKey: ["/api/department-reports/movement?" + query], enabled: valid && !!coverage.data });

  function go(next: Record<string, string>) {
    const p = new URLSearchParams(search);
    if ("movementFrom" in next || "movementTo" in next) { p.delete("movementFromInstant"); p.delete("movementToInstant"); p.set("movementFrom", from); p.set("movementTo", end); }
    for (const [key, value] of Object.entries(next)) if (value) p.set(key, value); else p.delete(key);
    p.set("tab", "movement");
    navigate("/dashboard/reporting?" + p); setNotice(""); setError("");
  }
  async function act(name: string, work: () => Promise<string | void>) {
    setBusy(name); setError(""); setNotice("");
    try { setNotice((await work()) ?? ""); } catch (e) { setError(plainError(e)); } finally { setBusy(null); }
  }
  const save = (cadence: "once" | "daily" | "weekly") => command("POST", "/api/department-reports/requests", { definition: Object.fromEntries(query), cadence }).then(r => r.json() as Promise<{ id: string; downloadUrl: string }>);
  const exportNow = () => act("export", async () => { const r = await save("once"); Object.assign(document.createElement("a"), { href: r.downloadUrl, download: "opportunity-movement.csv" }).click(); return "The export lists the deals at the end of the period."; });
  const saveReport = (cadence: "daily" | "weekly") => act(cadence, async () => { await save(cadence); await saved.refetch(); return `Saved. This report now appears under Saved reports ${cadence === "daily" ? "each day after midnight Eastern" : "each Monday, for the week before"}. Nothing is emailed.`; });
  const pause = (item: Saved) => act(item.id, async () => { await command("POST", "/api/operations/report-schedule", { id: item.id, paused: !item.pausedAt }); await saved.refetch(); });

  const presets: Array<[string, string]> = [["Today", today], ["Last 7 days", shiftDay(today, -6)], ["This month", `${businessMonth()}-01`], ["Last 30 days", shiftDay(today, -29)], ...(firstDay ? [["Since recording began", firstDay] as [string, string]] : [])];
  const preset = !exactTo && end === shiftDay(today, 1) ? presets.find(([, day]) => day === from)?.[0] : undefined;
  const stages = filters.pipeline ? STAGES[filters.pipeline] ?? [] : [...SALES_STAGES, ...ONBOARDING_STAGES];
  const ownerName = (email: string) => people.data?.find(p => p.email.toLowerCase() === email.toLowerCase())?.name || email;
  const describe = (d: Definition) => [d.pipeline && `${PIPELINES[d.pipeline] ?? d.pipeline} pipeline`, d.stage, d.owner && ownerName(d.owner)].filter(Boolean).join(", ") || "All deals you can see";
  const data = report.data;

  return (
    <section className="space-y-5" data-testid="movement-report">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Opportunity movement</h2><p className="text-sm text-muted-foreground">Deals that came in and went out between two dates.</p></div>
        <Button variant="outline" className="min-h-11" disabled={!data || !!busy} onClick={() => void exportNow()}><Download className="mr-2 h-4 w-4" aria-hidden="true" />{busy === "export" ? "Preparing…" : "Export"}</Button>
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div className="col-span-2 space-y-1 md:col-span-1"><Label htmlFor="movement-preset">Period</Label><select id="movement-preset" className={selectClass} value={preset ?? ""} onChange={e => { const day = presets.find(([name]) => name === e.target.value)?.[1]; if (day) go({ movementFrom: day, movementTo: shiftDay(today, 1) }); }}>{!preset && <option value="">Chosen dates</option>}{presets.map(([name]) => <option key={name}>{name}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="movement-from">From</Label><Input id="movement-from" type="date" className="min-h-11 text-base" min={firstDay ?? undefined} max={shiftDay(end, -1)} value={from} onChange={e => e.target.value && go({ movementFrom: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="movement-to">To</Label><Input id="movement-to" type="date" className="min-h-11 text-base" min={from} max={today} value={shiftDay(end, -1)} onChange={e => e.target.value && go({ movementTo: shiftDay(e.target.value, 1) })} /></div>
          <div className="space-y-1"><Label htmlFor="movement-pipeline">Pipeline</Label><select id="movement-pipeline" className={selectClass} value={filters.pipeline} onChange={e => go({ movementPipeline: e.target.value, movementStage: "" })}><option value="">All</option>{Object.entries(PIPELINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="movement-stage">Stage</Label><select id="movement-stage" className={selectClass} value={filters.stage} onChange={e => go({ movementStage: e.target.value })}><option value="">All</option>{filters.stage && !stages.includes(filters.stage) && <option>{filters.stage}</option>}{stages.map(s => <option key={s}>{s}</option>)}</select></div>
          {staff && <div className="space-y-1"><Label htmlFor="movement-owner">Owner</Label><select id="movement-owner" className={selectClass} value={filters.owner} onChange={e => go({ movementOwner: e.target.value })}><option value="">Everyone</option>{filters.owner && !people.data?.some(p => p.email === filters.owner) && <option value={filters.owner}>{filters.owner}</option>}{people.data?.map(p => <option key={p.id} value={p.email}>{p.name || p.email}</option>)}</select></div>}
        </div>
        {valid && <p className="text-sm" role="status">{exactFrom || opening !== requested ? formatBusinessDateTime(opening) : formatBusinessDate(opening)} to {exactTo ? formatBusinessDateTime(closing) : `the end of ${formatBusinessDate(new Date(Date.parse(closing) - 1))}`}, Eastern time.{coverage.data && opening === coverage.data.coverageStart ? " The CRM began recording deal changes at that start time; earlier changes are not here." : ""}</p>}
      </div>

      {coverage.isError ? <CrmDataState state="unavailable" message="The deal history could not be loaded." onRetry={() => void coverage.refetch()} />
        : coverage.data && !valid ? <CrmDataState state="empty" message={`Nothing is recorded for these dates. The CRM began recording deal changes on ${formatBusinessDate(coverage.data.coverageStart)}. Choose a later end date.`} />
        : report.isError ? <CrmDataState state="unavailable" message={plainError(report.error, "The deal history could not be loaded.")} onRetry={() => void report.refetch()} />
        : !data ? <CrmDataState state="loading" message="Loading deal history…" />
        : <>
          <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-card p-4 md:grid-cols-4">{([["At the start", data.opening], ["Came in", data.entered.length], ["Went out", data.exited.length], ["At the end", data.closing]] as const).map(([name, n]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="text-2xl font-semibold tabular-nums">{n.toLocaleString("en-US")}</dd></div>)}</dl>
          {!data.reconciles && <p role="alert" className="text-sm">The start plus what came in, less what went out, does not equal the end. Check the list below before using these totals.</p>}
          <div className="rounded-lg border bg-card px-4"><h3 className="border-b py-3 text-base font-semibold">Changes ({data.movements.length})</h3>
            {data.movements.length === 0 ? <p className="py-4 text-sm text-muted-foreground">No deal came in or went out in this period.{filters.stage ? "" : " Choose a stage to see deals moving into and out of it."}</p>
              : <ul className="divide-y">{[...data.movements].reverse().map(m => { const label = data.dealLabels?.[m.dealId], company = data.companyLinks?.[m.dealId]; return (
                <li key={m.eventId} className="grid gap-x-4 gap-y-1 py-2 text-sm md:grid-cols-[1.4fr_1fr_5rem_1.6fr_12rem] md:items-center">
                  <Link href={"/dashboard/pipeline?id=" + m.dealId} className="inline-flex min-h-11 min-w-0 items-center font-medium underline underline-offset-2"><span className="truncate" title={label?.name}>{label?.name ?? "Unnamed deal"}</span></Link>
                  {company ? <Link data-testid={"movement-company-" + m.dealId} className={`min-h-11 min-w-0 items-center underline underline-offset-2 ${company.name === label?.name ? "hidden md:inline-flex" : "inline-flex"}`} state={companyOrigin()} href={"/dashboard/companies/" + company.id}><span className="truncate" title={company.name}>{company.name}</span></Link> : <span className="hidden text-muted-foreground md:inline">No company linked</span>}
                  <span><Badge variant={m.direction === "in" ? "default" : "secondary"}>{m.direction === "in" ? "In" : "Out"}</Badge></span>
                  <span>{whatHappened(m)}</span><span className="text-muted-foreground">{formatBusinessDateTime(m.at)}</span>
                </li>); })}</ul>}
          </div>
        </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}

      <div className="rounded-lg border bg-card p-4" data-testid="saved-reports">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-base font-semibold">Saved reports</h3>
          <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={!data || !!busy} onClick={() => void saveReport("daily")}>Save as daily</Button><Button variant="outline" className="min-h-11" disabled={!data || !!busy} onClick={() => void saveReport("weekly")}>Save as weekly</Button></div></div>
        <p className="mt-1 text-sm text-muted-foreground">Keeps the pipeline, stage and owner chosen above. Daily reports are ready here after midnight Eastern, weekly ones each Monday. Nothing is emailed.</p>
        {saved.isError ? <p className="mt-3 text-sm" role="alert">Saved reports could not be loaded. <button type="button" className="min-h-11 underline" onClick={() => void saved.refetch()}>Try again</button></p>
          : saved.data && saved.data.items.length === 0 ? <p className="mt-3 text-sm">You have no saved reports.</p>
          : <ul className="mt-3 divide-y">{saved.data?.items.map(r => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{r.cadence === "daily" ? "Daily" : "Weekly"}: {describe(r.definition)}</p>
                <p className="text-xs text-muted-foreground">{r.pausedAt ? "Paused" : r.opening && r.closing ? `Ready for ${formatBusinessDate(r.opening)}${r.cadence === "weekly" ? ` to ${formatBusinessDate(new Date(Date.parse(r.closing) - 1))}` : ""}` : r.nextReady ? `First one ready ${formatBusinessDate(r.nextReady)}` : "Not ready yet"}</p></div>
              {r.opening && r.closing && <Button variant="outline" className="min-h-11" onClick={() => go({ movementFrom: easternDate(new Date(r.opening!)), movementTo: easternDate(new Date(r.closing!)), movementStage: r.definition.stage, movementOwner: r.definition.owner, movementPipeline: r.definition.pipeline })}>Open</Button>}
              <Button variant="ghost" className="min-h-11" disabled={!!busy} onClick={() => void pause(r)}>{r.pausedAt ? "Resume" : "Pause"}</Button>
            </li>))}</ul>}
      </div>
      {data && <p className="text-xs text-muted-foreground">Read {formatBusinessDateTime(data.asOf)}. Counts deals, not companies; {plural(data.closing, "deal")} at the end of the period.</p>}
    </section>
  );
}
