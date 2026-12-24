import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {Link} from "wouter";
import {useId,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {RecordChangeActions} from './RecordChangeActions';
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
 const refresh=()=>{setSelected([]);void read.refetch()};
 return <section aria-labelledby={title} className="space-y-3 rounded border p-4">
  <h2 id={title} className="text-lg font-semibold">Company and location Trash</h2>
  <p className="text-sm">Delete to Trash is separate from Archive. Original records, relationships and history are retained. Restore returns each master to its prior Active or Archived state, resumes no work and grants no access. Permanent deletion is unavailable.</p>
  <div className="flex flex-wrap gap-3"><label htmlFor={typeId}>Master type <select id={typeId} className="rounded border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setAfter(0);setSelected([])}}><option value="company">Companies</option><option value="location">Locations</option></select></label><label htmlFor={searchId}>Search Trash by name <Input id={searchId} maxLength={100} value={q} onChange={e=>{setQ(e.target.value);setAfter(0);setSelected([])}}/></label></div>
  {read.isLoading?<p role="status">Loading master Trash…</p>:read.isError?<div role="alert">Master Trash unavailable. <Button variant="outline" onClick={()=>void read.refetch()}>Retry master Trash</Button></div>:<>
   <p role="status" aria-live="polite" className="text-sm">{read.data?.items.length??0} masters on this page · {selected.length} selected</p>
   <ul className="divide-y">{read.data?.items.map(r=><li key={r.id} className="space-y-2 py-3 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>{r.name} · {kind} #{r.id}</label><p>In Trash · Restores to {r.restoreState==='archived'?'Archived':'Active'}</p><p>Reason: {r.reason}</p><p>Moved to Trash: <time dateTime={r.archivedAt}>{new Date(r.archivedAt).toLocaleString()}</time></p>{kind==='company'&&<Link className="inline-flex min-h-11 items-center underline" href={`/dashboard/companies/${r.id}`}>Open retained company {r.name}</Link>}<RecordChangeActions kind={kind} ids={[r.id]} masterAction="restore" onChanged={refresh}/><PermanentDelete kind={kind} id={r.id} onChanged={refresh}/></li>)}</ul>
   {read.data?.items.length===0&&<p>No {kind} masters in Trash match this search.</p>}
   {selected.length>0&&<div aria-label="Selected master recovery"><RecordChangeActions kind={kind} ids={selected} masterAction="restore" onChanged={refresh}/></div>}
   <nav aria-label="Master Trash pages" className="flex flex-wrap gap-2"><Button variant="ghost" disabled={!after} onClick={()=>{setAfter(0);setSelected([])}}>First Trash page</Button><Button variant="outline" disabled={!read.data?.nextCursor} onClick={()=>{setAfter(read.data!.nextCursor!);setSelected([])}}>Next Trash page</Button></nav>
  </>}
 </section>;
}
