import {Link} from "wouter";
import {useSearch,useLocation} from "wouter";
import {useEffect} from "react";
import {useState} from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {OwnershipReviewRequest} from './OwnershipReviewRequest';
type Queue={unassigned:number;claimable:number;awaiting_manager:number;total:number;scope:string;items:{id:number;title:string;fence:number;claimable:boolean}[];nextCursor:number|null};
/** A separate all-open production cohort; it never presents its count as a filtered list total. */
export function OwnershipQueue(){
 const search=useSearch();const [,navigate]=useLocation();const requested=new URLSearchParams(search).get('ownershipQueue');
 const [open,setOpen]=useState(false),[cohort,setCohort]=useState<'unassigned'|'claimable'|'awaiting_manager'>('unassigned'),[after,setAfter]=useState(0);
 useEffect(()=>{if(requested==='unassigned'||requested==='claimable'||requested==='awaiting_manager'){setOpen(true);setCohort(requested);setAfter(0);}},[requested]);
 const read=useCrmQuery<Queue>({queryKey:['/api/records/ownership-queue',cohort,after],enabled:open,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/ownership-queue?cohort=${cohort}&after=${after}`,undefined,undefined,signal)).json()});
 return <section className={open?"rounded-xl border p-4 space-y-3":"flex flex-wrap items-center gap-2"}><Button variant="outline" size="sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide ownership review queue':'Review unassigned ownership'}</Button>{open&&<>
 <p className="text-xs text-muted-foreground">All open production tasks in your access scope. This review queue has its own scope, separate from the task filters above.</p>
 <div role="group" aria-label="Ownership review cohorts" className="flex flex-wrap gap-2">{([{key:'unassigned',label:'Unassigned total'},{key:'claimable',label:'Claimable by me'},{key:'awaiting_manager',label:'Awaiting manager'}] as const).map(v=><Button key={v.key} size="sm" variant={cohort===v.key?'default':'outline'} aria-pressed={cohort===v.key} onClick={()=>{setCohort(v.key);setAfter(0);const p=new URLSearchParams(window.location.search);p.set('ownershipQueue',v.key);navigate(window.location.pathname+'?'+p);}}>{v.label}{read.data?` · ${read.data[v.key]}`:''}</Button>)}</div>
 {read.isLoading?<p role="status">Loading ownership queue…</p>:read.isError?<p role="alert">Ownership queue unavailable. <Button variant="outline" size="sm" onClick={()=>void read.refetch()}>Retry</Button></p>:<><p role="status" className="text-sm">{read.data?.total??0} matching tasks · showing {read.data?.items.length??0}</p><ul className="divide-y text-sm">{read.data?.items.map(t=><li key={t.id} className="py-3 space-y-1"><Link className="font-medium underline" href={`/dashboard/tasks-appointments?tab=tasks&taskId=${t.id}`}>{t.title}</Link><p className="text-muted-foreground">{t.claimable?'You can assign this task to yourself':'Linked ownership or pending review needs a manager'}</p><OwnershipReviewRequest taskId={t.id} expectedFence={t.fence}/></li>)}</ul><div className="flex gap-2"><Button variant="outline" size="sm" disabled={!after} onClick={()=>setAfter(0)}>First page</Button><Button variant="outline" size="sm" disabled={!read.data?.nextCursor} onClick={()=>setAfter(read.data!.nextCursor!)}>Next page</Button></div></>}
 </>}</section>;
}
