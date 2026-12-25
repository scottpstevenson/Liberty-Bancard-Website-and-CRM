import {InboxReplyIdentity} from './InboxReplyIdentity';
import {useEffect,useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {useOwnerNames} from '@/hooks/use-owner-names';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {getApiErrorMessage} from '@/lib/ghlTruth';
interface Work {version:number;ownerId:string|null;notes:string|null;status?:string|null;}
/** Where the message stands. Anything but "Needs review" counts it as read. */
const workStatuses={new:'Needs review',in_progress:'In progress',waiting:'Waiting',resolved:'Resolved',escalated:'Escalated'} as const;
/** Edits typed but not saved, by person and message, so opening another message does not lose them. */
type Edits={notes:string;owner:string;status:string;version:number};
const kept=new Map<string,Edits>();
export function InternalConversationWork({sourceKey,showReplyIdentity=true}:{sourceKey:string;showReplyIdentity?:boolean}){
 const {user}=useAuth();
 const path=`/api/inbox/items/${encodeURIComponent(sourceKey)}/ownership`;
 const query=useCrmQuery<Work>({queryKey:[path]});
 const staff=useCrmQuery<Array<{id:string;email:string;role:string}>>({queryKey:['/api/inbox/staff']});
 const staffName=useOwnerNames(),keptKey=JSON.stringify([user?.id,sourceKey]);
 const [notes,setNotes]=useState(''),[owner,setOwner]=useState(''),[status,setStatus]=useState('new');
 const [seeded,setSeeded]=useState<number|null>(null);
 const retained=useRef<{payload:string;id:string}|null>(null);
 const seed=(work:Work)=>{setNotes(work.notes??'');setOwner(work.ownerId??'');setStatus(work.status??'new');setSeeded(work.version);};
 useEffect(()=>{if(!query.data||seeded!==null)return;const typed=kept.get(keptKey);
  if(typed&&typed.version===query.data.version){setNotes(typed.notes);setOwner(typed.owner);setStatus(typed.status);setSeeded(typed.version);}else seed(query.data);},[query.data,seeded,keptKey]);
 const dirty=!!query.data&&seeded!==null&&(notes!==(query.data.notes??'')||owner!==(query.data.ownerId??'')||status!==(query.data.status??'new'));
 useEffect(()=>{if(seeded===null)return;if(dirty)kept.set(keptKey,{notes,owner,status,version:seeded});else kept.delete(keptKey);},[dirty,notes,owner,status,seeded,keptKey]);
 const save=useMutation({
  mutationFn:async()=>{
   const fields={expectedVersion:seeded,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion,notes,ownerId:owner||null,...(status!==(query.data?.status??'new')?{status}:{})};
   const payload=JSON.stringify(fields);
   if(retained.current?.payload!==payload)retained.current={payload,id:crypto.randomUUID()};
   return(await apiRequest('PATCH',path,{...fields,commandId:retained.current.id})).json();
  },onSuccess:async()=>{kept.delete(keptKey);await query.refetch();setSeeded(null);void queryClient.invalidateQueries({predicate:entry=>['/api/inbox/items','communication-queue','/api/inbox/count?channel=all&filter=unread'].includes(String(entry.queryKey[0]))});},
 });
 if(query.isLoading)return <CrmDataState state="loading" message="Loading assignment and note…"/>;
 if(query.isError||!query.data)return <CrmDataState state="unavailable" message="The assignment and note could not be loaded." onRetry={()=>void query.refetch()}/>;
 const current=workStatuses[(query.data.status??'new') as keyof typeof workStatuses]??'Needs review';
 return <>{showReplyIdentity&&<InboxReplyIdentity sourceKey={sourceKey}/>}<details className="shrink-0 border-t">
  <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Follow-up <span className="font-normal text-muted-foreground">{current}, {query.data.ownerId?staffName(query.data.ownerId):'not assigned'}</span></summary>
  <div className="space-y-2 pb-3">
   <p className="text-sm text-muted-foreground">Staff only. The customer never sees this.</p>
   <label className="block text-sm">Status<select aria-label="Follow-up status" className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-base md:text-sm" value={status} disabled={save.isPending} onChange={e=>setStatus(e.target.value)} data-testid="select-inbox-status">
    {Object.entries(workStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label className="block text-sm">Assigned staff<select aria-label="Assigned conversation staff" className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-base md:text-sm" value={owner} disabled={staff.isError||staff.isLoading||save.isPending} onChange={e=>setOwner(e.target.value)}>
    <option value="">Unassigned</option>{!staff.data?.some(s=>s.id===owner)&&owner&&<option value={owner}>Current staff (unavailable)</option>}
    {staff.data?.map(s=><option key={s.id} value={s.id}>{staffName(s.email)}</option>)}
   </select></label>
   <label className="block text-sm">Internal note<Textarea className="mt-1 text-base md:text-sm" value={notes} maxLength={20000} disabled={save.isPending} onChange={e=>setNotes(e.target.value)}/></label>
   {staff.isError&&<p role="alert" className="text-xs text-destructive">Staff choices could not be loaded.</p>}
   {save.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(save.error,'Not saved. Your note is still here.')}</p>}
   {save.isSuccess&&!dirty&&<p role="status" className="text-sm">Saved.</p>}
   <div className="flex flex-wrap gap-2"><Button className="min-h-11" variant="outline" disabled={!dirty||save.isPending||seeded===null} onClick={()=>save.mutate()}>{save.isPending?'Saving…':'Save'}</Button>
    <Button className="min-h-11" variant="ghost" disabled={!dirty||save.isPending} onClick={()=>seed(query.data!)}>Undo changes</Button></div>
  </div>
 </details></>;
}
