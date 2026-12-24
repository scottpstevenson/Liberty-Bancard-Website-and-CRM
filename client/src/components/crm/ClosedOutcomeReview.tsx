import {useState} from 'react';
import {Link} from 'wouter';
import type {MetricContract} from '@shared/metric-contract';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {Button} from '@/components/ui/button';
import {winRateDisplay} from '@shared/win-rate';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import {MetricDefinition} from './MetricDefinition';
type Page={items:Array<{id:number;name:string;stage:string}>;total:number;won:number;lost:number;next:number|null;asOf:string;contract:MetricContract};
export function ClosedOutcomeReview(){
 const [open,setOpen]=useState(false),[pages,setPages]=useState([0]);
 useOperationsScopeReset(()=>{setOpen(false);setPages([0])});
 const q=useCrmQuery<Page>({queryKey:['/api/department-reports/outcomes?limit=25&after='+pages.at(-1)],enabled:open,staleTime:0});
 const rate=q.data?winRateDisplay(q.data.won,q.data.total):null;
 return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="ghost" className="-ml-2 h-auto min-h-11 whitespace-normal px-2 text-left underline" data-testid="link-card-kpi-winrate">Review these closed outcomes</Button></DialogTrigger>
  <DialogContent className="flex max-h-[85dvh] max-w-xl flex-col gap-0 p-0">
   <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Won and lost deals</DialogTitle><DialogDescription>Sales deals now marked Closed Won or Closed Lost, from any date.</DialogDescription></DialogHeader>
   <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
    {q.isError?<p role="alert">These deals could not be loaded. <Button variant="outline" className="min-h-11" onClick={()=>void q.refetch()}>Try again</Button></p>
    :!q.data?<p role="status">Loading deals…</p>
    :<><p>{q.data.won} won and {q.data.lost} lost. Win rate: {rate!.value}.</p>
     {q.data.items.length?<ul className="divide-y">{q.data.items.map(row=><li key={row.id} className="flex items-center justify-between gap-3"><Link className="inline-flex min-h-11 min-w-0 items-center underline underline-offset-2" href={'/dashboard/pipeline?id='+row.id}><span className="min-w-0 break-words">{row.name}</span></Link><span className="shrink-0 text-muted-foreground">{row.stage==='Closed Won'?'Won':'Lost'}</span></li>)}</ul>:<p className="text-muted-foreground">No deal has been won or lost yet.</p>}
     <MetricDefinition contract={q.data.contract}/></>}
   </div>
   {q.data&&(pages.length>1||q.data.next)&&<nav aria-label="Outcome pages" className="flex gap-2 border-t p-4"><Button variant="outline" className="min-h-11" disabled={pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>Previous</Button><Button variant="outline" className="min-h-11" disabled={!q.data.next} onClick={()=>q.data?.next&&setPages(p=>[...p,q.data!.next!])}>Next</Button></nav>}
  </DialogContent></Dialog>;
}
