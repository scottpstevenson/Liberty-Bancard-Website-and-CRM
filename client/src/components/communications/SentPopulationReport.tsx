import { humanErrorMessage } from "@/lib/api-error";
import { readDeadline } from "@/lib/read-deadline";
import {Link} from "wouter";
import {ReadStatus} from "@/components/ui/data-state";
import type {MetricContract} from '@shared/metric-contract';
import {useState} from 'react';
import {useCrmInfiniteQuery} from '@/hooks/use-crm-infinite-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {BUSINESS_TIMEZONE} from '@shared/business-time';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
interface Receipt {visibility?:'Team'|'Restricted';id:number;source:string;recipient:string|null;subject:string|null;status:string;sentAt:string|null;lineage?:Record<string,unknown>;}
interface Page {items:Receipt[];nextPage:string|null;population:Record<string,number>;contract:MetricContract;work:Array<{attemptKey:string;state:string;replyWorkRef:string|null}>;}
const day=(d:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:BUSINESS_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
/** Start of a business day as an instant, so a day means the same day staff see everywhere else. */
export function businessDayStart(date:string,addDays=0):string{
 const [y,m,d]=date.split('-').map(Number),wall=Date.UTC(y,m-1,d+addDays);
 const shown=(at:number)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:BUSINESS_TIMEZONE,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(at).map(x=>[x.type,Number(x.value)]));return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);};
 let at=wall;for(let i=0;i<2;i++)at+=wall-shown(at);
 return new Date(at).toISOString();
}
const statuses:Record<string,string>={all:'All sent email',accepted:'Accepted',delivered:'Delivered',failed:'Failed',bounced:'Bounced',replied:'Replied',uncertain:'Not confirmed'};
const totals:Record<string,string>={attempts:'Emails',recipients:'People',accepted:'Accepted',delivered:'Delivered',failed:'Failed',bounced:'Bounced',replied_attempts:'Emails with a reply',replied_recipients:'People who replied',uncertain:'Not confirmed',delivery_unobserved:'Delivery not reported'};
/** An empty list means "nothing recorded", which is not the same as "it did not happen". */
export const emptyReceiptWords:Record<string,string>={
 all:'No emails were sent in this period.',accepted:'No email was accepted for sending in this period.',
 delivered:'No delivery reports in this period. The mail provider does not report delivery for most emails, so some may have arrived. Choose Accepted to see what was sent.',
 failed:'No send failures are recorded in this period.',bounced:'No bounces are recorded in this period.',replied:'No replies are recorded in this period.',uncertain:'No unconfirmed sends in this period.',
};
/** Uses the same authorized statement for counts and the visible receipt page. */
export function SentPopulationReport({campaignId,sequenceId}:{campaignId?:number;sequenceId?:number}){
 const [from,setFrom]=useState(day(new Date(Date.now()-30*86400000))),[until,setUntil]=useState(day(new Date())),[status,setStatus]=useState('all');
 const [mode,setMode]=useState('list'),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
 const valid=!!from&&!!until&&from<=until&&Date.parse(until)-Date.parse(from)<=366*86400000;
 const query=useCrmInfiniteQuery<Page>({queryKey:['sent-population-report',from,until,status,campaignId,sequenceId,mode],enabled:valid,initialPageParam:null as string|null,
  queryFn:async({pageParam,signal})=>{
   const p=new URLSearchParams({from:businessDayStart(from),until:businessDayStart(until,1),status,totals:'true',mode});
   if(campaignId)p.set('campaignId',String(campaignId));if(sequenceId)p.set('sequenceId',String(sequenceId));
   if(pageParam)p.set('before',String(pageParam));
   return(await apiRequest('GET','/api/inbox/sent-email?'+p,undefined,undefined,readDeadline(signal, 10000))).json();
  },getNextPageParam:page=>page.nextPage??undefined});
 const pages=query.data?.pages??[],current=pages.at(-1),rows=pages.flatMap(page=>page.items);
 const downloadPage=async()=>{
  setExporting(true);setExportError('');
  try{
   const p=new URLSearchParams({from:businessDayStart(from),until:businessDayStart(until,1),status,totals:'true',mode:'export'});
   if(campaignId)p.set('campaignId',String(campaignId));if(sequenceId)p.set('sequenceId',String(sequenceId));
   const response=await apiRequest('GET','/api/inbox/sent-email?'+p),blob=await response.blob();
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`sent-receipts-${from}-${until}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setExportError(humanErrorMessage(e,'The export did not work. Try again.'))}finally{setExporting(false)}
 };
 return <section className="space-y-3" aria-label="Exact sent receipt population"><ReadStatus query={query} source="Delivery receipts" scope={`${from} to ${until} · ${statuses[status]}`}/><h3 className="font-semibold">Sent email results</h3><p className="text-xs text-muted-foreground">{campaignId||sequenceId?"This campaign and its sequence only":"All sent email you can see"}</p>
  <div className="flex flex-wrap items-end gap-3"><label className="text-sm">From<Input type="date" className="mt-1 min-h-11 text-base md:text-sm" value={from} max={until} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">To<Input type="date" className="mt-1 min-h-11 text-base md:text-sm" value={until} min={from} onChange={e=>setUntil(e.target.value)}/></label>
   <label className="text-sm">Show<select className="mt-1 block min-h-11 rounded-md border bg-background px-2 text-base md:text-sm" value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <div className="flex gap-1" role="group" aria-label="View"><Button className="min-h-11" variant={mode==='list'?'secondary':'ghost'} aria-pressed={mode==='list'} onClick={()=>setMode('list')}>Emails</Button><Button className="min-h-11" variant={mode==='work'?'secondary':'ghost'} aria-pressed={mode==='work'} onClick={()=>setMode('work')}>Follow-up</Button></div>
  </div>
  {!valid?<p role="alert">Choose a period of one year or less.</p>:query.isLoading?<CrmDataState state="loading"/>:query.isError?<CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>:<>
   <dl className="flex flex-wrap gap-4 text-sm">{Object.entries(current?.population??{}).map(([key,value])=><div key={key} data-metric={key}><dt className="text-muted-foreground">{totals[key]??key.replaceAll('_',' ')}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>
   {!!current?.population?.delivery_unobserved&&<p className="text-sm text-muted-foreground" data-testid="delivery-not-reported">The mail provider did not report delivery for {plural(current.population.delivery_unobserved,'sent email')}. Delivered counts only emails with a delivery report.</p>}
   {!rows.length&&<CrmDataState state="empty" message={emptyReceiptWords[status]}/>}
   {current?.contract&&<details><summary className="min-h-11 cursor-pointer py-3 text-sm">How this is counted</summary><p className="text-sm text-muted-foreground">Dates use the day the email was accepted, or the day a failure was recorded, in Eastern Time. Export covers every matching email, up to 10,000. As of {formatBusinessDateTime(current.contract.asOf)}.</p></details>}
   {mode==='work'?<ul className="divide-y rounded-md border">{pages.flatMap(p=>p.work??[]).map(w=>{const receipt=rows.find(r=>`${r.source}:${r.id}`===w.attemptKey);return <li className="p-3 text-sm" key={w.attemptKey}><strong>{receipt?.subject||'(No subject)'}</strong><p>{receipt?.recipient??'Recipient not recorded'} · {w.state.replaceAll('_',' ')}{w.replyWorkRef&&<> · <Link className="underline" href={w.replyWorkRef}>Open reply</Link></>}</p></li>;})}</ul>
   :rows.length>0&&<ul className="max-h-80 divide-y overflow-auto rounded-md border">{rows.map(r=><li className="p-3 text-sm" key={`${r.source}:${r.id}`}><strong>{r.subject||'(No subject)'}</strong><p>{r.recipient??'Recipient not recorded'} · {r.status.replaceAll('_',' ')}{r.sentAt?` · ${formatBusinessDateTime(r.sentAt)}`:''}{r.visibility==='Restricted'?' · Private':''}</p></li>)}</ul>}
   <div className="flex flex-wrap gap-2">{query.hasNextPage&&<Button variant="outline" className="min-h-11" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>Load more</Button>}<Button variant="outline" className="min-h-11" disabled={!current?.items.length||exporting} onClick={()=>void downloadPage()}>{exporting?'Exporting…':'Export'}</Button></div>
  {exportError&&<p role="alert">{exportError}</p>}</>}
 </section>;
}
