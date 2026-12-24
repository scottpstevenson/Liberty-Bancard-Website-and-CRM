import {Link} from "wouter";
import {useSearch,useLocation} from "wouter";
import {useEffect} from "react";
import {useState} from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {plural} from '@shared/crm-format';
import {OwnershipReviewRequest} from './OwnershipReviewRequest';
type Queue={unassigned:number;claimable:number;awaiting_manager:number;total:number;scope:string;items:{id:number;title:string;fence:number;claimable:boolean}[];nextCursor:number|null};
/** A separate all-open production cohort; it never presents its count as a filtered list total. */
export function OwnershipQueue({embedded=false}:{embedded?:boolean}={}){
 const search=useSearch();const [,navigate]=useLocation();const requested=new URLSearchParams(search).get('ownershipQueue');
 const [opened,setOpen]=useState(false),open=embedded||opened,[cohort,setCohort]=useState<'unassigned'|'claimable'|'awaiting_manager'>('unassigned'),[after,setAfter]=useState(0);
 useEffect(()=>{if(requested==='unassigned'||requested==='claimable'||requested==='awaiting_manager'){setOpen(true);setCohort(requested);setAfter(0);}},[requested]);
 const read=useCrmQuery<Queue>({queryKey:['/api/records/ownership-queue',cohort,after],enabled:open,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/ownership-queue?cohort=${cohort}&after=${after}`,undefined,undefined,signal)).json()});
 return <section aria-label="Tasks that need an owner" className={embedded?"space-y-3":open?"rounded-xl border p-4 space-y-3":"flex flex-wrap items-center gap-2"}>{!embedded&&<Button variant="outline" size="sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide tasks that need an owner':'Review tasks that need an owner'}</Button>}{open&&<>
 <p className="text-xs text-muted-foreground">Every open task you can see. The filters above do not change this list.</p>
 <div role="group" aria-label="Ownership review cohorts" className="flex flex-wrap gap-2">{([{key:'unassigned',label:'All unassigned'},{key:'claimable',label:'I can take'},{key:'awaiting_manager',label:'Awaiting manager'}] as const).map(v=><Button key={v.key} size="sm" variant={cohort===v.key?'default':'outline'} aria-pressed={cohort===v.key} onClick={()=>{setCohort(v.key);setAfter(0);const p=new URLSearchParams(window.location.search);p.set('ownershipQueue',v.key);navigate(window.location.pathname+'?'+p);}}>{v.label}{read.data?` · ${read.data[v.key]}`:''}</Button>)}</div>
 {read.isLoading?<p role="status">Loading tasks that need an owner…</p>:read.isError?<p role="alert">These tasks could not be loaded. <Button variant="outline" size="sm" onClick={()=>void read.refetch()}>Try again</Button></p>:<><p role="status" className="text-sm">{plural(read.data?.total??0,'task')}{(read.data?.items.length??0)<(read.data?.total??0)?`, showing ${read.data?.items.length??0}`:''}</p><ul className="divide-y text-sm">{read.data?.items.map(t=><li key={t.id} className="py-3 space-y-1"><Link className="font-medium underline" href={`/dashboard/tasks-appointments?tab=tasks&taskId=${t.id}`}>{t.title}</Link><p className="text-muted-foreground">{t.claimable?'You can assign this task to yourself.':'A manager needs to decide who owns it.'}</p><OwnershipReviewRequest taskId={t.id} expectedFence={t.fence}/></li>)}</ul>{(after>0||!!read.data?.nextCursor)&&<div className="flex gap-2"><Button variant="outline" size="sm" disabled={!after} onClick={()=>setAfter(0)}>First page</Button><Button variant="outline" size="sm" disabled={!read.data?.nextCursor} onClick={()=>setAfter(read.data!.nextCursor!)}>Next page</Button></div>}</>}
 </>}</section>;
}
