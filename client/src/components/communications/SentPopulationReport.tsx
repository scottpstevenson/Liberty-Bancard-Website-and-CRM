import {ReadStatus} from "@/components/ui/data-state";
import {useState} from 'react';
import {useCrmInfiniteQuery} from '@/hooks/use-crm-infinite-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {CrmDataState} from '@/components/crm/CrmPresentation';
interface Receipt {id:number;source:string;recipient:string|null;subject:string|null;status:string;sentAt:string|null;lineage?:Record<string,unknown>;}
interface Page {items:Receipt[];nextPage:string|null;population:Record<string,number>;}
const day=(d:Date)=>d.toISOString().slice(0,10);
/** Uses the same authorized statement for counts and the visible receipt page. */
export function SentPopulationReport({campaignId,sequenceId}:{campaignId?:number;sequenceId?:number}){
 const [from,setFrom]=useState(day(new Date(Date.now()-30*86400000))),[until,setUntil]=useState(day(new Date(Date.now()+86400000))),[status,setStatus]=useState('all');
 const valid=!!from&&!!until&&from<until&&Date.parse(until)-Date.parse(from)<=366*86400000;
 const query=useCrmInfiniteQuery<Page>({queryKey:['sent-population-report',from,until,status,campaignId,sequenceId],enabled:valid,initialPageParam:null as string|null,
  queryFn:async({pageParam,signal})=>{
   const p=new URLSearchParams({from:from+'T00:00:00Z',until:until+'T00:00:00Z',status,totals:'true',mode:'list'});
   if(campaignId)p.set('campaignId',String(campaignId));if(sequenceId)p.set('sequenceId',String(sequenceId));
   if(pageParam)p.set('before',String(pageParam));
   return(await apiRequest('GET','/api/inbox/sent-email?'+p,undefined,undefined,AbortSignal.any([signal,AbortSignal.timeout(10000)]))).json();
  },getNextPageParam:page=>page.nextPage??undefined});
 const pages=query.data?.pages??[],current=pages.at(-1),rows=pages.flatMap(page=>page.items);
 const downloadPage=()=>{
  if(!current)return;
  const cell=(value:unknown)=>{let text=value==null?'':String(value);if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
  const text=[['source','id','recipient','subject','status','accepted_at','lineage'],...current.items.map(r=>[r.source,r.id,r.recipient,r.subject,r.status,r.sentAt,JSON.stringify(r.lineage??{})])].map(row=>row.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`sent-receipts-${from}-${until}-page.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <section className="space-y-3" aria-label="Exact sent receipt population"><ReadStatus query={query} source="Delivery receipts" scope={`${from} to ${until} · ${status}`}/><h3 className="font-semibold">Dated messages & results</h3><p className="text-xs text-muted-foreground">{campaignId||sequenceId?`Campaign #${campaignId??"—"} and sequence #${sequenceId??"—"}`:"All permitted sent receipts"}</p>
  <div className="flex flex-wrap gap-3"><label className="text-sm">From (UTC)<Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">Until (UTC, excluded)<Input type="date" value={until} onChange={e=>setUntil(e.target.value)}/></label>
   <label className="text-sm">Observation<select className="ml-2 min-h-11 rounded-md border bg-background px-2" value={status} onChange={e=>setStatus(e.target.value)}>{['all','accepted','delivered','failed','bounced','replied','uncertain'].map(s=><option key={s}>{s}</option>)}</select></label>
  </div>
  {!valid?<p role="alert">Choose a valid period of at most 366 days.</p>:query.isLoading?<CrmDataState state="loading"/>:query.isError?<CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>:<>
   <dl className="flex flex-wrap gap-4 text-sm">{Object.entries(current?.population??{}).map(([label,value])=><div key={label}><dt className="text-muted-foreground">{label.replaceAll('_',' ')}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>
   <p className="text-xs text-muted-foreground">Totals and the latest page share one database snapshot and these exact filters. Dates use acceptance or recorded failure time. Delivery is observed or unavailable. Export downloads the latest loaded page only.</p>
   {!rows.length&&<CrmDataState state="empty" message="No sent receipts in this population."/>}
   <ul className="max-h-80 divide-y overflow-auto rounded-md border">{rows.map(r=><li className="p-3 text-sm" key={`${r.source}:${r.id}`}><strong>{r.subject||'(No subject)'}</strong><p>{r.recipient??'Recipient unavailable'} · {r.source}:{r.id} · {r.status}</p></li>)}</ul>
   <div className="flex flex-wrap gap-2">{query.hasNextPage&&<Button variant="outline" className="min-h-11" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>Load more matching receipts</Button>}<Button variant="outline" className="min-h-11" disabled={!current?.items.length} onClick={downloadPage}>Export latest receipt page</Button></div>
  </>}
 </section>;
}
