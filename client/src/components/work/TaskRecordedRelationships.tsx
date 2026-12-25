import {useState} from 'react';
import {Link} from 'wouter';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
const SOURCE:Record<string,string>={manual:'Added by a person',human:'Added by a person',inbound_request:'Website request',sla:'Overdue response alert',ai:'AI suggestion'};
const words=(value:string)=>{const text=value.replaceAll('_',' ').toLowerCase();return text.charAt(0).toUpperCase()+text.slice(1)};
export function TaskRecordedRelationships({taskId}:{taskId:number}){
 const read=useCrmQuery<{source:string;companies:Array<{id:number;name:string}>;policy:string}>({queryKey:[`/api/records/tasks/${taskId}/relationships`]});
 if(read.isLoading)return <p role="status" className="text-sm text-muted-foreground">Loading linked companies…</p>;
 if(read.isError)return <p role="alert" className="text-sm">Linked companies could not be loaded. <Button variant="ghost" size="sm" onClick={()=>void read.refetch()}>Try again</Button></p>;
 return <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm"><p><span className="text-muted-foreground">Source: </span>{read.data?.source?SOURCE[read.data.source]??words(read.data.source):'Not recorded'}</p>{read.data?.companies.map(c=><Link key={c.id} href={`/dashboard/companies/${c.id}`} className="inline-flex min-h-11 items-center text-blue-600 hover:underline dark:text-blue-400 lg:min-h-0">Open {c.name}</Link>)}</div>;
}
/** Tasks whose website request link is missing or doubled. A list of its own, so it sits with the other manager reviews. */
export function TaskSourceReviewQueue(){
 const {user}=useAuth(),staff=['admin','manager'].includes(user?.role??''),[open,setOpen]=useState(false),[after,setAfter]=useState(0);
 const queue=useCrmQuery<{items:Array<{id:number;title:string;reason:string}>;nextCursor:number|null;policy:string}>({queryKey:['/api/records/task-source-review',after],enabled:open&&staff,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/task-source-review?after=${after}`,undefined,undefined,signal)).json()});
 if(!staff)return null;
 return <details className="rounded-lg border px-3 text-sm" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary className="cursor-pointer py-3 font-medium">Tasks with a missing or doubled request link</summary>{open&&(queue.isError?<p role="alert">This list could not be loaded. <Button variant="ghost" onClick={()=>void queue.refetch()}>Try again</Button></p>:queue.isLoading?<p role="status">Loading…</p>:<div className="space-y-2 pb-3">{queue.data?.items.length===0&&<p>Every website task has one request link.</p>}<ul>{queue.data?.items.map(t=><li key={t.id} className="py-2"><Link href={`/dashboard/tasks-appointments?taskId=${t.id}`} className="underline">{t.title}</Link><p className="text-muted-foreground">{words(t.reason??'')}</p></li>)}</ul>{after>0&&<Button variant="ghost" onClick={()=>setAfter(0)}>First page</Button>}{queue.data?.nextCursor&&<Button variant="outline" onClick={()=>setAfter(queue.data!.nextCursor!)}>Next page</Button>}</div>)}</details>;
}
