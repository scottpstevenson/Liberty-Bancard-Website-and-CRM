import {useState} from "react";
import {Link} from "wouter";
import {formatBusinessDateTime,businessDayKey} from "@shared/business-time";
import {useCrmQuery} from "@/hooks/use-crm-query";

type MovementSummary={
  opening:number; closing:number; entered:unknown[]; exited:unknown[];
  reconciles:boolean; asOf:string;coverageStart:string;
};

export function ExecutiveMovement(){
  const coverage=useCrmQuery<{coverageStart:string}>({queryKey:["/api/department-reports/coverage"]});
  const [end,setEnd]=useState(()=>new Date().toISOString());
  const start=Date.parse(coverage.data?.coverageStart??"");
  const week=Date.parse(end)-7*86400000;
  const available=Number.isFinite(start)&&start<Date.parse(end);
  const from=available?new Date(Math.max(start,week)).toISOString():"";
  const params=new URLSearchParams({from,to:end,timezone:"America/New_York",stage:"",owner:"",pipeline:"sales"});
  const summary=useCrmQuery<MovementSummary>({queryKey:["/api/department-reports/movement?"+params],enabled:available&&!coverage.isError});
  const destination=new URLSearchParams({tab:"movement",movementFrom:businessDayKey(new Date(from||end))??"",
    movementTo:businessDayKey(new Date(end))??"",movementPipeline:"sales",movementFromInstant:from,movementToInstant:end});
  const report=summary.data;
  return <section aria-labelledby="executive-movement-heading" className="rounded-xl border bg-card p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h2 id="executive-movement-heading" className="font-semibold">Sales pipeline movement</h2>
      <button className="min-h-11 text-sm font-medium underline" disabled={summary.isFetching||coverage.isFetching}
        onClick={()=>{void coverage.refetch();setEnd(new Date().toISOString())}}>Refresh</button>
    </div>
    {coverage.isError||summary.isError?<p role="alert">Movement is unavailable. Refresh to retry.</p>:
      coverage.isLoading?<p role="status">Checking ledger coverage…</p>:
      !available?<p role="status">No completed period is available yet.</p>:
      !report?<p role="status">Checking movement…</p>:<>
        <p className="text-sm text-muted-foreground">{start>week?"Partial week · Capture began":"Seven days from"} {formatBusinessDateTime(from)} through {formatBusinessDateTime(end)}.</p>
        <p className="text-xs text-muted-foreground">Recorded history starts {formatBusinessDateTime(report.coverageStart)}. Earlier history is unavailable.</p><details className="text-sm"><summary>What these numbers mean</summary><p>Opening and closing count authorized production sales opportunities at those exact instants. Entries and exits are recorded changes into or out of that same population, including creation and local archival. The report link keeps this period and pipeline.</p></details><dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries({Opening:report.opening,Entered:report.entered.length,Exited:report.exited.length,Closing:report.closing}).map(([title,value])=>
            <div key={title}><dt className="text-sm text-muted-foreground">{title}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        {!report.reconciles&&<p role="alert">These totals do not reconcile. Review the transitions.</p>}
        <Link className="inline-flex items-center min-h-11 underline font-medium" data-testid="home-movement-link"
          href={"/dashboard/reporting?"+destination}>Review transitions and companies</Link>
      </>}
  </section>;
}
