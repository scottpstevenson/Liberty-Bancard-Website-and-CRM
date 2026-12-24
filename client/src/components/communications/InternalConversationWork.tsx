import {InboxReplyIdentity} from './InboxReplyIdentity';
import {useEffect,useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {Badge} from '@/components/ui/badge';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {getApiErrorMessage} from '@/lib/ghlTruth';
interface Work {version:number;ownerId:string|null;notes:string|null;}
export function InternalConversationWork({sourceKey,showReplyIdentity=true}:{sourceKey:string;showReplyIdentity?:boolean}){
 const {user}=useAuth();
 const path=`/api/inbox/items/${encodeURIComponent(sourceKey)}/ownership`;
 const query=useCrmQuery<Work>({queryKey:[path]});
 const staff=useCrmQuery<Array<{id:string;email:string;role:string}>>({queryKey:['/api/inbox/staff']});
 const [notes,setNotes]=useState(''),[owner,setOwner]=useState('');
 const [seeded,setSeeded]=useState<number|null>(null);
 const retained=useRef<{payload:string;id:string}|null>(null);
 useEffect(()=>{if(query.data&&seeded===null){setNotes(query.data.notes??'');setOwner(query.data.ownerId??'');setSeeded(query.data.version);}},[query.data,seeded]);
 const save=useMutation({
  mutationFn:async()=>{
   const fields={expectedVersion:seeded,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion,notes,ownerId:owner||null};
   const payload=JSON.stringify(fields);
   if(retained.current?.payload!==payload)retained.current={payload,id:crypto.randomUUID()};
   return(await apiRequest('PATCH',path,{...fields,commandId:retained.current.id})).json();
  },onSuccess:async()=>{await query.refetch();setSeeded(null);},
 });
 if(query.isLoading)return <CrmDataState state="loading" message="Loading assignment and note…"/>;
 if(query.isError||!query.data)return <CrmDataState state="unavailable" message="The assignment and note could not be loaded." onRetry={()=>void query.refetch()}/>;
 const dirty=notes!==(query.data.notes??'')||owner!==(query.data.ownerId??'');
 return <>{showReplyIdentity&&<InboxReplyIdentity sourceKey={sourceKey}/>}<details className="shrink-0 border-t px-4">
  <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium"><Badge variant="outline">Staff only</Badge>Assignment and note</summary>
  <div className="space-y-2 pb-3">
   <p className="text-xs text-muted-foreground">Staff only. The customer never sees this note.</p>
   <label className="block text-sm">Assigned staff<select aria-label="Assigned conversation staff" className="mt-1 min-h-11 w-full rounded-md border bg-background px-2 text-base md:text-sm" value={owner} disabled={staff.isError||staff.isLoading||save.isPending} onChange={e=>setOwner(e.target.value)}>
    <option value="">Unassigned</option>{!staff.data?.some(s=>s.id===owner)&&owner&&<option value={owner}>Current staff (unavailable)</option>}
    {staff.data?.map(s=><option key={s.id} value={s.id}>{s.email}</option>)}
   </select></label>
   <label className="block text-sm">Internal note<Textarea className="mt-1 text-base md:text-sm" value={notes} maxLength={20000} disabled={save.isPending} onChange={e=>setNotes(e.target.value)}/></label>
   {staff.isError&&<p role="alert" className="text-xs text-destructive">Staff choices could not be loaded.</p>}
   {save.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(save.error,'Not saved. Your note is still here.')}</p>}
   {save.isSuccess&&!dirty&&<p role="status" className="text-sm">Saved.</p>}
   <div className="flex flex-wrap gap-2"><Button className="min-h-11" variant="outline" disabled={!dirty||save.isPending||seeded===null} onClick={()=>save.mutate()}>{save.isPending?'Saving…':'Save'}</Button>
    <Button className="min-h-11" variant="ghost" disabled={save.isPending} onClick={()=>{setNotes(query.data!.notes??'');setOwner(query.data!.ownerId??'');setSeeded(query.data!.version);}}>Undo changes</Button></div>
  </div>
 </details></>;
}
