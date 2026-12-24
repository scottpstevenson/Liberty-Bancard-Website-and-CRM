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
    {coverage.isError||summary.isError?<p role="alert">Deal movement could not be loaded. Refresh to try again.</p>:
      coverage.isLoading?<p role="status">Loading…</p>:
      !available?<p role="status">Nothing has been recorded yet.</p>:
      !report?<p role="status">Loading…</p>:<>
        <p className="text-sm text-muted-foreground">{formatBusinessDateTime(from)} to {formatBusinessDateTime(end)}.{start>week?" The CRM began recording deal changes at that start time.":""}</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries({"At the start":report.opening,"Came in":report.entered.length,"Went out":report.exited.length,"At the end":report.closing}).map(([title,value])=>
            <div key={title}><dt className="text-sm text-muted-foreground">{title}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        {!report.reconciles&&<p role="alert">These totals do not add up. Open the report and check the changes.</p>}
        <Link className="inline-flex items-center min-h-11 underline font-medium" data-testid="home-movement-link"
          href={"/dashboard/reporting?"+destination}>See the changes</Link>
      </>}
  </section>;
}
