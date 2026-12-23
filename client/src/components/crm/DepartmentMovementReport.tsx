import DashboardErrorState from "@/components/DashboardErrorState";
import {TechnicalDetails} from "./TechnicalDetails";
import {easternDate} from "@shared/conversion-funnel";
import {departmentReportBoundary} from "@shared/department-report";
import {businessDayKey,formatBusinessDateTime} from "@shared/business-time";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useState} from "react";
import {companyOrigin} from "@/lib/company-return";
import {Link,useSearch,useLocation} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
type Report={companyLinks?:Record<string,{id:number;name:string}>;opening:number;closing:number;net:number;reconciles:boolean;closingIds:number[];openingIds:number[];entered:unknown[];exited:unknown[];asOf:string;coverageStart:string;sampleSize:number;definition:Record<string,unknown>;movements:Array<{eventId:number;dealId:number;at:string;direction:string;from:{stage:string}|null;to:{stage:string}}>};
export function DepartmentMovementReport(){
 const apiRequest=useOperationsRequest();
 const search=useSearch(),[,navigate]=useLocation(),params=new URLSearchParams(search);
 const from=params.get("movementFrom")??"",to=params.get("movementTo")??"";
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[saved,setSaved]=useState(""),[summary,setSummary]=useState<{url:string;download:string}|null>(null);
 const schedules=useCrmQuery<{running:boolean;items:{id:string;cadence:string;pausedAt:string|null;opening:string|null;closing:string|null;definition:{stage:string;pipeline:string;owner:string}}[]}>({queryKey:["/api/department-reports/schedules"]});
 async function pause(id:string,paused:boolean){
  setBusy(true);setError("");
  try{await apiRequest("POST","/api/operations/report-schedule",{id,paused});await schedules.refetch()}
  catch(e){setError(e instanceof Error?e.message:"Schedule unavailable")}
  finally{setBusy(false)}
 }
 const coverage=useCrmQuery<{coverageStart:string}>({queryKey:["/api/department-reports/coverage"]});
 const openingOverride=params.get("movementFromInstant")??"";
 const opening=openingOverride&&Number.isFinite(Date.parse(openingOverride))?new Date(openingOverride).toISOString():departmentReportBoundary(from)??"";
 const closingOverride=params.get("movementToInstant")??"";
 const closing=closingOverride&&Number.isFinite(Date.parse(closingOverride))?new Date(closingOverride).toISOString():departmentReportBoundary(to)??"";
 const query=new URLSearchParams({from:opening,to:closing,timezone:"America/New_York",stage:params.get("movementStage")??"",owner:params.get("movementOwner")??"",pipeline:params.get("movementPipeline")??""});
 const q=useCrmQuery<Report>({queryKey:["/api/department-reports/movement?"+query],enabled:!!opening&&!!closing});
 useOperationsScopeReset(()=>{setSaved("");setSummary(null);setBusy(false);setError("");});
 async function request(cadence:string){setBusy(true);setError("");try{const r=await(await apiRequest("POST","/api/department-reports/requests",{definition:Object.fromEntries(query),cadence})).json();setSaved(r.downloadUrl);setSummary(null);if(cadence!=="once")await schedules.refetch();const run=await(await apiRequest("POST",`/api/department-reports/requests/${r.id}/run`,{})).json();setSummary({url:run.summaryUrl,download:run.downloadUrl})}catch(e){setError(e instanceof Error?e.message:"Report unavailable")}finally{setBusy(false)}}
 return <section className="space-y-4"><h2 className="text-xl font-semibold">Opportunity movement</h2><p className="text-sm text-muted-foreground">Count recorded opportunity changes over time. One company can have more than one opportunity. Dates below use midnight in America/New_York, including daylight saving changes. History before capture began is unavailable.</p>
 <div className="rounded-lg border p-3 space-y-2">
 <h3 className="font-semibold">My scheduled summaries</h3>
 {schedules.isError?<Button onClick={()=>schedules.refetch()}>Retry schedules</Button>:schedules.data&&<>
 <p className="text-sm text-muted-foreground">{schedules.data.running?"Daily at midnight Eastern. Weekly on Mondays.":"The schedule worker is offline on this server."} Summaries stay in the CRM. Opening a report checks your current access.</p>
 {schedules.data.items.map(r=><div className="flex flex-wrap gap-2 items-center" key={r.id}><span className="mr-auto">{r.cadence==="daily"?"Daily":"Weekly"} · {[r.definition.pipeline,r.definition.stage,r.definition.owner].filter(Boolean).join(" · ")||"All visible opportunities"}{r.pausedAt?" · Paused":""}</span>
 {r.opening&&r.closing?<Button variant="outline" onClick={()=>{
  const p=new URLSearchParams(search);p.delete("movementFromInstant");p.delete("movementToInstant");
  for(const [key,value] of Object.entries({movementFrom:easternDate(new Date(r.opening!)),movementTo:easternDate(new Date(r.closing!)),movementStage:r.definition.stage,movementOwner:r.definition.owner,movementPipeline:r.definition.pipeline}))p.set(key,value);
  navigate("?"+p);setSaved("");setSummary(null);
 }}>View {easternDate(new Date(r.opening))}</Button>:<span className="text-sm">Awaiting first full period</span>}
 <Button variant="ghost" disabled={busy} onClick={()=>void pause(r.id,!r.pausedAt)}>{r.pausedAt?"Resume":"Pause"}</Button></div>)}</>}
 </div>
 <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),p=new URLSearchParams(search);for(const [k,v]of f)p.set(k,String(v));p.delete("movementFromInstant");p.delete("movementToInstant");navigate('?'+p);setSaved("");setSummary(null)}}>
 <label>Opening (ET)<Input type="date" name="movementFrom" required defaultValue={from}/></label><label>Closing, exclusive (ET)<Input type="date" name="movementTo" required defaultValue={to}/></label><label>Stage<Input name="movementStage" maxLength={100} defaultValue={params.get("movementStage")??""}/></label><label>Owner email<Input name="movementOwner" maxLength={254} defaultValue={params.get("movementOwner")??""}/></label><label>Pipeline<Input name="movementPipeline" maxLength={100} defaultValue={params.get("movementPipeline")??""}/></label><Button>Run report</Button></form>
 <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={!coverage.data} onClick={()=>{
  if(!coverage.data)return;const p=new URLSearchParams(search);p.delete("movementToInstant");p.set("movementFromInstant",coverage.data.coverageStart);p.set("movementFrom",businessDayKey(coverage.data.coverageStart)??"");
  const today=businessDayKey(new Date())!;const [y,m,d]=today.split('-').map(Number);p.set("movementTo",new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10));navigate('?'+p);setSaved("");setSummary(null);
 }}>Since capture began</Button>{coverage.data&&<p className="text-xs text-muted-foreground">Capture began {formatBusinessDateTime(coverage.data.coverageStart)}</p>}{openingOverride&&<p role="status" className="text-sm">Opening at the exact capture instant: {formatBusinessDateTime(opening)}. Running the date form returns to midnight boundaries.</p>}</div>
 {!opening||!closing?<p>Choose valid opening and closing dates.</p>:q.isError?<DashboardErrorState title="Movement history unavailable" message="We couldn’t load this opportunity history. Retry before using its totals." details={q.error.message} onRetry={()=>void q.refetch()}/>:!q.data?<p role="status">Loading movement history…</p>:<>
 {closingOverride&&<p className="rounded-md border p-3 text-sm">Home snapshot · {formatBusinessDateTime(opening)} to {formatBusinessDateTime(closing)}. Opening and closing use the exact times from Home. Changing dates uses midnight Eastern.</p>}
 <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["Opening",q.data.opening],["Entered",q.data.entered.length],["Exited",q.data.exited.length],["Closing",q.data.closing]].map(([name,n])=><div className="rounded border bg-card p-4" key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="text-2xl font-semibold">{n}</dd></div>)}</dl><p role="status">{q.data.reconciles?"Opening + entries − exits = closing":"Movement discrepancy: review evidence before using totals"} · Sample {q.data.sampleSize} opportunities · As of {formatBusinessDateTime(q.data.asOf)}</p>
 <p className="text-sm text-muted-foreground">Counts opportunities, not unique companies. History starts {formatBusinessDateTime(q.data.coverageStart)}. Current authorization and production-record filters apply.</p><TechnicalDetails label="Report details" text={JSON.stringify({definition:q.data.definition,coverageStart:q.data.coverageStart,openingIds:q.data.openingIds,closingIds:q.data.closingIds},null,2)} testId="movement-report-details"/>
 <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void request("once")}>Prepare current population export</Button><Button variant="outline" disabled={busy} onClick={()=>void request("daily")}>Save daily summary definition</Button><Button variant="outline" disabled={busy} onClick={()=>void request("weekly")}>Save weekly summary definition</Button></div><p className="text-xs text-muted-foreground">Saved definitions and executed snapshots are in-app only; automatic timed delivery is not enabled. Execution and download recheck current permissions.</p>{saved&&<a className="underline" href={saved}>Download current authorized record IDs</a>}{summary&&<ExecutedReportSummary url={summary.url} download={summary.download}/>}
 <div className="overflow-x-auto"><table className="w-full text-sm"><caption className="text-left">Recorded business transitions</caption><thead><tr>{["Opportunity","Recorded at","Movement","Previous stage","Current stage"].map(x=><th key={x} className="text-left p-2">{x}</th>)}</tr></thead><tbody>{q.data.movements.map(m=><tr className="border-t" key={m.eventId}><td className="p-2"><Link href={"/dashboard/pipeline?id="+m.dealId} className="inline-flex items-center min-h-11 underline">Opportunity #{m.dealId}</Link>
 {q.data?.companyLinks?.[m.dealId]&&<Link data-testid={"movement-company-"+m.dealId} className="flex items-center min-h-11 underline" state={companyOrigin()} href={"/dashboard/companies/"+q.data.companyLinks[m.dealId].id}>{q.data.companyLinks[m.dealId].name}</Link>}</td><td>{formatBusinessDateTime(m.at)}</td><td>{m.direction}</td><td>{m.from?.stage??"New"}</td><td>{m.to.stage}</td></tr>)}</tbody></table></div></>}{error&&<p role="alert">{error}</p>}</section>;
}

function ExecutedReportSummary({url,download}:{url:string;download:string}){
 const q=useCrmQuery<{summary:{opening:number;entered:number;exited:number;closing:number;recordIds:number[];asOf:string;coverageStart:string};scheduledFor:string}>({queryKey:[url],staleTime:0,refetchOnWindowFocus:true,refetchInterval:30000});
 if(q.isError)return <p role="alert">Saved summary unavailable or access changed. <Button onClick={()=>q.refetch()}>Retry summary</Button></p>;
 if(!q.data)return <p role="status">Loading the saved summary…</p>;
 return <section className="rounded-lg border bg-card p-4 space-y-2"><h3 className="font-semibold">Saved in-app summary</h3><p>Opening {q.data.summary.opening} + entered {q.data.summary.entered} − exited {q.data.summary.exited} = closing {q.data.summary.closing}</p><p className="text-xs text-muted-foreground">Executed {formatBusinessDateTime(q.data.scheduledFor)} · Snapshot as of {formatBusinessDateTime(q.data.summary.asOf)}</p><p className="text-xs text-muted-foreground">Recorded history starts {formatBusinessDateTime(q.data.summary.coverageStart)}. Earlier history is unavailable.</p><details><summary>Exact closing population</summary><p className="text-sm break-words">{q.data.summary.recordIds.map(id=>`#${id}`).join(', ')||"No matching records"}</p></details><a className="underline text-sm" href={download}>Download this same frozen population</a></section>;
}
