import {writtenReason} from '@shared/trash-note';
import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {Link} from "wouter";
import {useId,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {RecordChangeActions} from './RecordChangeActions';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

/** Mount in the coordinator-owned Trash center. Reads and restores only local
 * company/location masters; all source records and relationships stay retained. */
export function MasterTrashPanel(){
 const title=useId(),typeId=useId(),searchId=useId();
 const {user}=useAuth(),[kind,setKind]=useState<'company'|'location'>('company'),[q,setQ]=useState(''),[after,setAfter]=useState(0),[selected,setSelected]=useState<number[]>([]);
 const management=['admin','manager'].includes(user?.role??'');
 useOperationsScopeReset(()=>{setAfter(0);setSelected([]);setQ('')});
 const read=useCrmQuery<{items:Array<{id:number;name:string;reason:string;archivedAt:string;restoreState:'active'|'archived'}>;nextCursor:number|null;policy:string}>({queryKey:['/api/records/master-retention',kind,'trashed',q,after],enabled:management,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/master-retention?kind=${kind}&state=trashed&q=${encodeURIComponent(q)}&after=${after}`,undefined,undefined,signal)).json()});
 if(!management)return null;
 const nouns=kind==='company'?'companies':'locations';
 const refresh=()=>{setSelected([]);void read.refetch()};
 return <section aria-labelledby={title} className="space-y-3 rounded border p-4">
  <h2 id={title} className="text-lg font-semibold">Company and location Trash</h2>
  <p className="text-sm">Items stay here until an administrator removes them. Restoring puts a record back as it was, active or archived. It does not restart any work.</p>
  <div className="flex flex-wrap gap-3"><label htmlFor={typeId}>Type <select id={typeId} className="min-h-11 rounded-md border bg-background px-3 text-base md:text-sm" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setAfter(0);setSelected([])}}><option value="company">Companies</option><option value="location">Locations</option></select></label><label htmlFor={searchId}>Search by name <Input className="min-h-11" id={searchId} maxLength={100} value={q} onChange={e=>{setQ(e.target.value);setAfter(0);setSelected([])}}/></label></div>
  {read.isLoading?<p role="status">Loading Trash…</p>:read.isError?<div role="alert">We could not load Trash. <Button variant="outline" onClick={()=>void read.refetch()}>Try again</Button></div>:<>
   <p role="status" aria-live="polite" className="text-sm">{plural(read.data?.items.length??0,kind,nouns)} on this page{selected.length>0&&`, ${selected.length} selected`}</p>
   <ul className="divide-y">{read.data?.items.map(r=><li key={r.id} className="space-y-2 py-3 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>{r.name}</label><p>Restores to {r.restoreState==='archived'?'archived':'active'}</p>{writtenReason(r.reason)&&<p>Reason: {r.reason}</p>}<p>Moved to Trash: <time dateTime={r.archivedAt}>{formatBusinessDateTime(r.archivedAt)}</time></p>{kind==='company'&&<Link className="inline-flex min-h-11 items-center underline" href={`/dashboard/companies/${r.id}`}>Open {r.name}</Link>}<RecordChangeActions kind={kind} ids={[r.id]} masterAction="restore" onChanged={refresh}/><PermanentDelete kind={kind} id={r.id} onChanged={refresh}/></li>)}</ul>
   {read.data?.items.length===0&&<p>{q.trim()?`No ${nouns} in Trash match that name.`:`There are no ${nouns} in Trash.`}</p>}
   {selected.length>0&&<div aria-label="Restore selected records"><RecordChangeActions kind={kind} ids={selected} masterAction="restore" onChanged={refresh}/></div>}
   <nav aria-label="Trash pages" className="flex flex-wrap gap-2"><Button variant="ghost" disabled={!after} onClick={()=>{setAfter(0);setSelected([])}}>First page</Button><Button variant="outline" disabled={!read.data?.nextCursor} onClick={()=>{setAfter(read.data!.nextCursor!);setSelected([])}}>Next page</Button></nav>
  </>}
 </section>;
}
