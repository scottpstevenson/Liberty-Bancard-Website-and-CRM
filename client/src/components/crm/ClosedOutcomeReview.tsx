import {useState} from 'react';
import {Link} from 'wouter';
import type {MetricContract} from '@shared/metric-contract';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import {MetricDefinition} from './MetricDefinition';
type Page={items:Array<{id:number;name:string;stage:string}>;total:number;won:number;lost:number;next:number|null;asOf:string;contract:MetricContract};
export function ClosedOutcomeReview(){
 const [open,setOpen]=useState(false),[pages,setPages]=useState([0]);
 useOperationsScopeReset(()=>{setOpen(false);setPages([0])});
 const q=useCrmQuery<Page>({queryKey:['/api/department-reports/outcomes?limit=25&after='+pages.at(-1)],enabled:open,staleTime:0});
 return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="ghost" className="px-0 min-h-11 underline" data-testid="link-card-kpi-winrate">Review these closed outcomes</Button></DialogTrigger><DialogContent className="max-h-[85vh] overflow-auto"><DialogHeader><DialogTitle>Closed opportunity outcomes</DialogTitle></DialogHeader><p>Current production sales opportunities marked Closed Won or Closed Lost. This view keeps the card’s population and has no date restriction.</p>{q.isError?<p role="alert">Outcomes unavailable. <Button onClick={()=>void q.refetch()}>Retry outcomes</Button></p>:!q.data?<p role="status">Reading authorized outcomes…</p>:<><p>{q.data.won} won of {q.data.total} closed outcomes · {q.data.lost} lost</p><MetricDefinition contract={q.data.contract}/>{q.data.items.length?<ul className="space-y-2">{q.data.items.map(row=><li key={row.id}><Link className="underline inline-flex min-h-11 items-center" href={'/dashboard/pipeline?id='+row.id}>{row.name}</Link> · {row.stage}</li>)}</ul>:<p>No authorized closed outcomes.</p>}<nav aria-label="Outcome pages"><Button variant="outline" disabled={pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>Previous</Button><Button variant="outline" disabled={!q.data.next} onClick={()=>q.data?.next&&setPages(p=>[...p,q.data!.next!])}>Next</Button></nav></>}</DialogContent></Dialog>;
}
