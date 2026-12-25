import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { funnelFilterKeys } from "@/lib/crm-destination-state";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { defaultFunnelDates, funnelQuerySchema, funnelResponseSchema, FUNNEL_LABELS, type FunnelStage } from "@shared/conversion-funnel";
import { formatBusinessDate, formatBusinessDateTime, formatRate, plural } from "@shared/crm-format";
import { Download } from "lucide-react";

const keyMap = { start: "funnelStart", end: "funnelEnd", vertical: "funnelVertical", rep: "funnelRep", source: "funnelSource", campaign: "funnelCampaign", breakdown: "funnelBreakdown", stage: "funnelStage", asOf: "funnelAsOf", cursor: "funnelCursor" } as const;
const BREAKDOWN = { vertical: "Industry", rep: "Rep", source: "Source", campaign: "Campaign" } as const;
const SOURCES: Record<string, string> = { inbound_request: "Website forms", statement_request: "Statement requests", statement_upload: "Statement uploads", proposal_send: "Proposals sent by email", merchant_application: "Applications", deal_transition: "Won deals", phase7_feedback: "Email replies", qualified_reply: "Confirmed replies" };
const named = (value: string) => value === "unknown" ? "Not recorded" : value;

export default function ConversionFunnel() {
  const { user } = useAuth();
  const search = useSearch(), [, navigate] = useLocation();
  const params = new URLSearchParams(search), raw: Record<string, string> = { ...defaultFunnelDates() };
  let conflict = false;
  for (const [key, param] of Object.entries(keyMap)) {
    const values = [...new Set(params.getAll(param))];
    if (values.length > 1) conflict = true;
    if (values.length) raw[key] = values[0];
  }
  const parsed = funnelQuerySchema.safeParse(raw), valid = parsed.success && !conflict;
  const api = new URLSearchParams(valid ? Object.entries(parsed.data).map(([k, v]) => [k, String(v)]) : []);
  const [draft, setDraft] = useState(raw), [filterError, setFilterError] = useState("");
  useEffect(() => { setDraft(raw); setFilterError(""); }, [search]);
  function update(next: Record<string, string | undefined>, retainSnapshot = false) {
    const p = new URLSearchParams(search);
    for (const k of funnelFilterKeys) p.delete(k);
    const merged = { ...raw, ...next };
    if (!retainSnapshot) { delete merged.asOf; delete merged.cursor; }
    for (const [key, param] of Object.entries(keyMap)) { const value = merged[key]; if (value) p.set(param, value); }
    p.set("tab", "growth"); p.set("growthView", "conversion-funnel");
    navigate("/dashboard/reporting?" + p.toString() + window.location.hash);
  }
  const query = useCrmQuery({
    queryKey: ["/api/analytics/conversion-cohort", api.toString()], enabled: valid, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await fetch("/api/analytics/conversion-cohort?" + api, { credentials: "include", signal });
      if (!r.ok) throw new Error(r.status === 403 ? "Your account cannot open this report." : "The conversion funnel could not be loaded.");
      return funnelResponseSchema.parse(await r.json());
    },
  });
  const reconcile = useMutation({
    mutationFn: async (): Promise<{ repaired: number; complete: boolean }> => (await apiRequest("POST", "/api/analytics/conversion-cohort/reconcile")).json(),
    onSuccess: () => { if (raw.asOf || raw.cursor) update({}); else void query.refetch(); },
  });
  const data = query.data;
  const historyStart = (data?.meta as { historyStart?: string | null } | undefined)?.historyStart;
  const exportParams = new URLSearchParams(api);
  if (data) exportParams.set("asOf", data.meta.asOf);
  exportParams.delete("cursor");
  const activeFilters = (["vertical", "rep", "source", "campaign"] as const).filter(k => raw[k]).length;

  return (
    <section className="min-w-0 space-y-5" data-testid="conversion-funnel-report" aria-labelledby="conversion-funnel-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 id="conversion-funnel-title" className="text-lg font-semibold">Conversion funnel</h2><p className="text-sm text-muted-foreground">Leads that came in between the two dates, and how far each one got.</p></div>
        <Button asChild variant="outline" className="min-h-11"><a href={"/api/analytics/conversion-cohort/export?" + exportParams}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Export</a></Button>
      </div>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const test = funnelQuerySchema.safeParse({ ...defaultFunnelDates(), ...Object.fromEntries(Object.entries(draft).filter(([, v]) => v)) });
        if (!test.success) { setFilterError("Choose a start date before the end date, no more than a year apart."); return; }
        update(draft);
      }}>
        <div className="flex flex-wrap items-end gap-3">
          {(["start", "end"] as const).map(k => <div key={k} className="min-w-0 flex-1 basis-36 space-y-1 sm:flex-none"><Label htmlFor={"funnel-" + k}>{k === "start" ? "Came in from" : "To"}</Label><Input id={"funnel-" + k} type="date" className="min-h-11 text-base" value={draft[k] ?? ""} onChange={e => setDraft(v => ({ ...v, [k]: e.target.value }))} /></div>)}
          <div className="min-w-0 flex-1 basis-36 space-y-1 sm:flex-none"><Label htmlFor="funnel-breakdown">Group by</Label><select id="funnel-breakdown" className="block min-h-11 w-full rounded-md border bg-background px-3 text-base" value={draft.breakdown ?? "vertical"} onChange={e => setDraft(v => ({ ...v, breakdown: e.target.value }))}>{Object.entries(BREAKDOWN).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></div>
          <Button type="submit" className="min-h-11">Apply</Button>
          <Button type="button" variant="outline" className="min-h-11" data-testid="funnel-refresh" onClick={() => { if (!valid) return; if (raw.asOf || raw.cursor) update({ asOf: undefined, cursor: undefined }); else void query.refetch(); }}>Refresh</Button>
        </div>
        <details open={activeFilters > 0 || undefined} className="rounded-md border bg-card"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Filters{activeFilters ? ` (${activeFilters})` : ""}</summary>
          <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2 lg:grid-cols-4">{(["vertical", "rep", "source", "campaign"] as const).map(k => <div key={k} className="space-y-1"><Label htmlFor={"funnel-" + k}>{k === "rep" ? "Rep's email" : BREAKDOWN[k]}</Label><Input id={"funnel-" + k} maxLength={120} className="min-h-11 text-base" placeholder="All" value={draft[k] ?? ""} onChange={e => setDraft(v => ({ ...v, [k]: e.target.value }))} /></div>)}</div></details>
      </form>
      {(filterError || !valid) && <CrmDataState state="conflict" message={filterError || "The dates or filters in this link are not valid. Choose the dates again."} />}
      {valid && query.isLoading && <CrmDataState state="loading" message="Loading the conversion funnel…" />}
      {valid && query.isError && <CrmDataState state="unavailable" message={plainError(query.error, "The conversion funnel could not be loaded.")} onRetry={() => void query.refetch()} />}
      {valid && data && <>
        <p className="text-sm" role="status">{plural(data.entered, "lead")} in this period. {historyStart ? `The CRM began recording these steps on ${formatBusinessDate(historyStart)}; earlier leads are not here.` : "No steps have been recorded yet."}</p>
        {data.entered === 0
          ? <CrmDataState state="empty" message="No lead between these dates is linked to a deal yet. A lead shows here once its website form or statement is linked to a deal; open Coverage to see how many are not." />
          : <>
            <Card><CardHeader className="pb-3"><CardTitle className="text-base">Steps reached</CardTitle></CardHeader><CardContent>
              <ol className="divide-y">{data.stages.map((s, i) => (
                <li key={s.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2 text-sm sm:grid-cols-[12rem_1fr_3rem_9rem]">
                  <button type="button" className="min-h-11 text-left font-medium underline underline-offset-2" onClick={() => update({ stage: s.key, asOf: data.meta.asOf, cursor: undefined }, true)}>{s.label}</button>
                  <div className="order-last col-span-2 h-3 overflow-hidden rounded bg-muted sm:order-none sm:col-span-1" aria-hidden="true"><div className="h-full bg-primary" style={{ width: `${(100 * s.count) / data.entered}%` }} /></div>
                  <span className="text-right font-semibold tabular-nums">{s.count}</span>
                  <span className="col-span-2 text-xs text-muted-foreground sm:col-span-1">{i === 0 ? "" : s.adjacentDenominator >= 5 ? `${formatRate(s.count, s.adjacentDenominator)} of the step before` : `${s.count} of ${s.adjacentDenominator} from the step before`}{s.missingOrOutOfOrder > 0 ? ` · ${s.missingOrOutOfOrder} skipped a step` : ""}</span>
                </li>))}</ol>
            </CardContent></Card>
            <Card><CardHeader className="pb-3"><CardTitle className="text-base">By {BREAKDOWN[data.breakdown.by].toLowerCase()}</CardTitle></CardHeader><CardContent>
              <ul className="divide-y">{data.breakdown.items.map(r => <li key={r.dimension} className="flex items-center justify-between gap-3 text-sm"><button type="button" className="min-h-11 min-w-0 truncate text-left underline underline-offset-2" onClick={() => update({ [data.breakdown.by]: r.dimension, asOf: data.meta.asOf, cursor: undefined }, true)}>{named(r.dimension)}</button><span className="tabular-nums">{plural(r.entered, "lead")}</span></li>)}</ul>
              <p className="mt-2 text-xs text-muted-foreground">As recorded when the lead came in.{data.breakdown.complete ? "" : " Showing the 100 largest; the export has all of them."}</p>
            </CardContent></Card>
            <Card><CardHeader className="pb-3"><CardTitle className="text-base">Deals that reached {FUNNEL_LABELS[data.drilldown.stage]} ({data.drilldown.total})</CardTitle></CardHeader><CardContent>
              {data.drilldown.items.length === 0 ? <p className="text-sm text-muted-foreground">No deal reached this step.</p> : <ul className="divide-y">{data.drilldown.items.map(r => {
                const item = r as typeof r & { deal_name?: string | null; business_name?: string | null };
                return <li key={r.journey_key} className="flex flex-wrap items-center justify-between gap-x-4 text-sm"><Link className="inline-flex min-h-11 min-w-0 items-center truncate font-medium underline underline-offset-2" href={`/dashboard/pipeline?id=${r.journey_key.replace("deal:", "")}`}>{item.deal_name ?? item.business_name ?? "Unnamed deal"}</Link><span className="text-muted-foreground">{item.business_name && item.business_name !== item.deal_name ? `${item.business_name} · ` : ""}Came in {formatBusinessDateTime(r.entry_at)}</span></li>;
              })}</ul>}
              {(data.drilldown.hasMore || raw.cursor) && <div className="mt-3 flex gap-2">{raw.cursor && <Button variant="outline" className="min-h-11" onClick={() => update({ cursor: undefined }, true)}>First page</Button>}<Button variant="outline" className="min-h-11" disabled={!data.drilldown.hasMore} onClick={() => update({ cursor: data.drilldown.nextCursor ?? undefined, asOf: data.meta.asOf }, true)}>Next page</Button></div>}
            </CardContent></Card>
          </>}
        <details className="rounded-md border bg-card text-sm" data-testid="funnel-coverage"><summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">Coverage: what is and is not counted</summary>
          <div className="space-y-3 px-3 pb-3 text-muted-foreground">
            <p>{plural(data.meta.coverage.observations, "step")} recorded in this period. {data.meta.coverage.unlinked} not linked to a deal, {data.meta.coverage.excluded_test} from test records.</p>
            <ul className="list-disc space-y-1 pl-5">{data.meta.limitations.map(x => <li key={x}>{x}</li>)}</ul>
            <p>Recorded from its start date only: {data.meta.sources.filter(s => s.status === "partial").map(s => SOURCES[s.source_type] ?? "Other activity").join(", ") || "none"}. Not recorded yet: {data.meta.sources.filter(s => s.status === "unavailable").map(s => SOURCES[s.source_type] ?? "Other activity").join(", ") || "none"}.</p>
            {user?.role === "admin" && <div className="space-y-2"><Button variant="outline" className="min-h-11" disabled={reconcile.isPending} onClick={() => reconcile.mutate()}>{reconcile.isPending ? "Matching…" : "Match older forms to deals"}</Button>
              {reconcile.data && <p role="status">{plural(reconcile.data.repaired, "record")} matched.{reconcile.data.complete ? "" : " There may be more; run it again."}</p>}
              {reconcile.isError && <p role="alert">The match could not be run. Try again in a moment.</p>}</div>}
          </div></details>
      </>}
    </section>
  );
}
