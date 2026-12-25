import {Link} from "wouter";
import {useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {RecordChangeActions} from './RecordChangeActions';
import {Button} from '@/components/ui/button';
import {formatBusinessDate} from '@shared/crm-format';
import {NO_REASON} from '@shared/trash-note';
export function MasterRetentionArchive(){
 const {user}=useAuth(),[open,setOpen]=useState(false),[kind,setKind]=useState<'company'|'location'>('company'),[after,setAfter]=useState(0),[selected,setSelected]=useState<number[]>([]);
 const management=['admin','manager'].includes(user?.role??'');
 useOperationsScopeReset(()=>{setOpen(false);setAfter(0);setSelected([])});
 const read=useCrmQuery<{items:Array<{id:number;name:string;reason:string;archivedAt:string}>;nextCursor:number|null;policy:string}>({queryKey:['/api/records/master-retention',kind,after],enabled:open&&management,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/master-retention?kind=${kind}&after=${after}`,undefined,undefined,signal)).json()});
 if(!management)return null;
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="rounded border p-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Archived companies and locations</summary><p className="text-sm text-muted-foreground">Archived records keep their history and links. Restoring one does not restart any work.</p><label className="block py-2">Type <select className="min-h-11 rounded-md border bg-background px-3 text-base md:text-sm" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setAfter(0);setSelected([])}}><option value="company">Companies</option><option value="location">Locations</option></select></label>
 {read.isLoading?<p role="status">Loading…</p>:read.isError?<p role="alert">We could not load the archive. <Button variant="ghost" onClick={()=>void read.refetch()}>Try again</Button></p>:<><ul className="divide-y">{read.data?.items.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm"><div className="min-w-0"><div className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 shrink-0" aria-label={`Select ${r.name}`} checked={selected.includes(r.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>{kind==='company'?<Link className="break-words font-medium underline-offset-4 hover:underline" href={`/dashboard/companies/${r.id}`}>{r.name}</Link>:<span className="break-words font-medium">{r.name}</span>}</div>
  <p className="text-muted-foreground">Archived {formatBusinessDate(r.archivedAt)}{r.reason&&r.reason!==NO_REASON?`. ${r.reason}`:''}</p></div>
  <div className="flex flex-wrap gap-2"><RecordChangeActions kind={kind} ids={[r.id]} masterAction="activate" onChanged={()=>void read.refetch()}/><RecordChangeActions kind={kind} ids={[r.id]} masterAction="trash" onChanged={()=>void read.refetch()}/></div></li>)}</ul>{read.data?.items.length===0&&<p className="text-sm">{kind==='company'?'There are no archived companies here.':'There are no archived locations here.'}</p>}
 {selected.length>1&&<div className="flex flex-wrap items-center gap-2 py-2"><span className="text-sm">{selected.length} selected</span><RecordChangeActions kind={kind} ids={selected} masterAction="activate" onChanged={()=>{setSelected([]);void read.refetch()}}/></div>}
 {(after>0||!!read.data?.nextCursor)&&<div className="flex gap-2 py-2"><Button variant="ghost" disabled={!after} onClick={()=>{setAfter(0);setSelected([])}}>First page</Button><Button variant="outline" disabled={!read.data?.nextCursor} onClick={()=>{setAfter(read.data!.nextCursor!);setSelected([])}}>Next page</Button></div>}</>}
 </details>;
}
