import {useState} from "react";
import {Link} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {monthLabel} from "@/lib/recorded-amount";
import {plainError} from "@/lib/report-error";
import {businessDayKey} from "@shared/business-time";
import {departmentReportBoundary} from "@shared/department-report";
import {formatBusinessDate,formatBusinessDateTime,plural} from "@shared/crm-format";
import {Button} from "@/components/ui/button";
type Funnel={coverageStartedAt:string;asOf:string;stages:Array<{stage:string;events:number;opportunities:number;unmatched:number;withTouches:number}>;events:Array<{id:number;sourceKind:string;sourceId:string;stage:string;dealId:number|null;dealName?:string|null;opportunityUpdatedAt:string|null;occurredAt:string;timeBasis:string;firstTouch:{source:string;campaign:string|null}|null;influencedTouches:unknown[]}>};
const stageName:Record<string,string>={inquiry:'Inquiry received',opportunity_created:'Opportunity created',opportunity_reviewed:'Opportunity reviewed',application:'Application',boarding:'Boarding',live_merchant:'Live merchant',residual_reconciled:'Revenue matched'};
/** First day of the month after "2026-12". */
const nextMonth=(period:string)=>new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),1)).toISOString().slice(0,10);
export function AttributionOccurrencePanel({period}:{period:string}){
 const api=useOperationsRequest(),[asOf,setAsOf]=useState(()=>new Date().toISOString()),[open,setOpen]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useOperationsScopeReset(()=>{setOpen(false);setMessage('');setBusy(false);setAsOf(new Date().toISOString())});
 // Whole business month, midnight to midnight Eastern.
 const from=departmentReportBoundary(period+'-01')??'',until=departmentReportBoundary(nextMonth(period))??'';
 const q=useCrmQuery<Funnel>({queryKey:['/api/operations/attribution/funnel?'+new URLSearchParams({from,until,asOf})],enabled:open});
 const partial=!!q.data&&Date.parse(q.data.coverageStartedAt)>Date.parse(from);
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="space-y-3"><summary className="min-h-11 cursor-pointer py-2 font-semibold">From inquiry to revenue · {monthLabel(period)}</summary>{open&&<>{q.isError?<p role="alert">This history could not be loaded. <Button variant="outline" onClick={()=>setAsOf(new Date().toISOString())}>Try again</Button></p>:!q.data?<p role="status">Loading history…</p>:<>
  <p className="rounded-md border bg-muted/40 p-3 text-sm" data-testid="attribution-history-start">History starts {formatBusinessDate(q.data.coverageStartedAt)}. {Date.parse(q.data.coverageStartedAt)>=Date.parse(until)?`Nothing was recorded in ${monthLabel(period)}, so these counts are blank, not zero.`:partial?`${monthLabel(period)} is only partly covered: anything before that day was not recorded.`:'This month is fully covered.'}</p>
  {Date.parse(q.data.coverageStartedAt)<Date.parse(until)&&<>
  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Step','Opportunities','With a known source','Not linked to an opportunity'].map((h,i)=><th className={'p-2 font-medium '+(i?'text-right':'text-left')} key={h}>{h}</th>)}</tr></thead><tbody>{q.data.stages.map(s=><tr className="border-t" key={s.stage}><th scope="row" className="p-2 text-left font-normal">{stageName[s.stage]??s.stage.replaceAll('_',' ')}</th><td className="p-2 text-right tabular-nums">{s.opportunities}</td><td className="p-2 text-right tabular-nums">{s.withTouches}</td><td className="p-2 text-right tabular-nums">{s.unmatched}</td></tr>)}</tbody></table></div>
  <p className="text-sm text-muted-foreground">Each row counts opportunities that reached that step during {monthLabel(period)}. The rows are separate counts, not conversion rates.</p>
  {q.data.events.length>0?<details><summary className="min-h-11 cursor-pointer py-2 text-sm">Show {plural(q.data.events.length,'event')}</summary><ul className="max-h-80 overflow-auto divide-y">{q.data.events.map(e=><li className="space-y-1 py-2 text-sm" key={e.id}><p>{stageName[e.stage]??e.stage.replaceAll('_',' ')} · {e.dealId?<Link className="underline" href={'/dashboard/pipeline?id='+e.dealId}>{e.dealName||'Open opportunity'}</Link>:'not linked to an opportunity'} · {formatBusinessDateTime(e.occurredAt)}</p><p className="text-muted-foreground">First source: {e.firstTouch?e.firstTouch.source+(e.firstTouch.campaign?' / '+e.firstTouch.campaign:''):'Not recorded'}{e.influencedTouches.length?` · ${plural(e.influencedTouches.length,'later touch','later touches')}`:''}</p>{e.stage==='opportunity_created'&&e.dealId&&e.opportunityUpdatedAt&&<Button size="sm" variant="outline" className="min-h-11 sm:min-h-9" disabled={busy} onClick={async()=>{setBusy(true);setMessage('');try{await api('POST','/api/operations/attribution/review',{dealId:e.dealId,expectedUpdatedAt:e.opportunityUpdatedAt,commandId:crypto.randomUUID()});setMessage('Marked as reviewed.');setAsOf(new Date().toISOString())}catch(err){setMessage(plainError(err,'The review was not saved. Try again.'))}finally{setBusy(false)}}}>Mark as reviewed</Button>}</li>)}</ul></details>:<p className="text-sm">Nothing recorded in {monthLabel(period)}{businessDayKey(new Date())!.startsWith(period)?' so far':''}.</p>}</>}
  <p className="text-xs text-muted-foreground">As of {formatBusinessDateTime(q.data.asOf)}. <button type="button" className="min-h-9 underline" onClick={()=>setAsOf(new Date().toISOString())}>Refresh</button></p></>}{message&&<p role="status">{message}</p>}</>}</details>;
}
