import {useState} from 'react';
import {Link} from 'wouter';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
export function TaskRecordedRelationships({taskId}:{taskId:number}){
 const {user}=useAuth(),[queueOpen,setQueueOpen]=useState(false),[after,setAfter]=useState(0);
 const read=useCrmQuery<{source:string;companies:Array<{id:number;name:string}>;policy:string}>({queryKey:[`/api/records/tasks/${taskId}/relationships`]});
 const queue=useCrmQuery<{items:Array<{id:number;title:string;reason:string}>;nextCursor:number|null;policy:string}>({queryKey:['/api/records/task-source-review',after],enabled:queueOpen&&['admin','manager'].includes(user?.role??''),queryFn:async({signal})=>(await apiRequest('GET',`/api/records/task-source-review?after=${after}`,undefined,undefined,signal)).json()});
 return <div className="space-y-2 text-sm">{read.isLoading?<p role="status">Loading recorded relationships…</p>:read.isError?<p role="alert">Recorded relationships unavailable. <Button variant="ghost" size="sm" onClick={()=>void read.refetch()}>Retry</Button></p>:<><p>Task source: {read.data?.source.replaceAll('_',' ')}</p><div className="flex flex-wrap gap-3">{read.data?.companies.map(c=><Link key={c.id} href={`/dashboard/companies/${c.id}`} className="underline min-h-11 inline-flex items-center">Company: {c.name} · #{c.id}</Link>)}</div></>}
 {['admin','manager'].includes(user?.role??'')&&<details open={queueOpen} onToggle={e=>setQueueOpen(e.currentTarget.open)}><summary className="cursor-pointer py-2">Source relationship review queue</summary>{queue.isError?<p role="alert">Source queue unavailable. <Button variant="ghost" onClick={()=>void queue.refetch()}>Retry</Button></p>:queue.isLoading?<p role="status">Loading source review queue…</p>:<><p className="text-muted-foreground">{queue.data?.policy}</p>{queue.data?.items.length===0&&<p>No missing or competing request links on this queue page.</p>}<ul>{queue.data?.items.map(t=><li key={t.id} className="py-2"><Link href={`/dashboard/tasks-appointments?taskId=${t.id}`} className="underline">{t.title} · Task #{t.id}</Link><p>{t.reason?.replaceAll('_',' ')}</p></li>)}</ul>{after>0&&<Button variant="ghost" onClick={()=>setAfter(0)}>First page</Button>}{queue.data?.nextCursor&&<Button variant="outline" onClick={()=>setAfter(queue.data!.nextCursor!)}>Next review page</Button>}</>}</details>}
 </div>;
}
