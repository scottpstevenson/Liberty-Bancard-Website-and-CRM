import {Link} from "wouter";
import {useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {RecordChangeActions} from './RecordChangeActions';
import {Button} from '@/components/ui/button';
export function MasterRetentionArchive(){
 const {user}=useAuth(),[open,setOpen]=useState(false),[kind,setKind]=useState<'company'|'location'>('company'),[after,setAfter]=useState(0),[selected,setSelected]=useState<number[]>([]);
 const management=['admin','manager'].includes(user?.role??'');
 useOperationsScopeReset(()=>{setOpen(false);setAfter(0);setSelected([])});
 const read=useCrmQuery<{items:Array<{id:number;name:string;reason:string;archivedAt:string}>;nextCursor:number|null;policy:string}>({queryKey:['/api/records/master-retention',kind,after],enabled:open&&management,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/master-retention?kind=${kind}&after=${after}`,undefined,undefined,signal)).json()});
 if(!management)return null;
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="rounded border p-4"><summary className="cursor-pointer font-medium">Local company and location archive</summary><p className="text-sm text-muted-foreground">Archive is separate from Delete to Trash. This list shows archived masters only. Original master rows and relationships remain retained. Restore resumes no work and grants no access.</p><label className="block py-2">Archived master type <select className="rounded border p-2 bg-background" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setAfter(0);setSelected([])}}><option value="company">Companies</option><option value="location">Locations</option></select></label>
 {read.isLoading?<p role="status">Loading local archive…</p>:read.isError?<p role="alert">Archive unavailable. <Button variant="ghost" onClick={()=>void read.refetch()}>Retry</Button></p>:<><ul>{read.data?.items.map(r=><li key={r.id} className="border-b py-3 text-sm"><label className="flex gap-2"><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>{r.name} · {kind} #{r.id}</label><p>{r.reason}</p>{kind==='company'&&<Link className="underline inline-flex min-h-11 items-center" href={`/dashboard/companies/${r.id}`}>Open retained company</Link>}<RecordChangeActions kind={kind} ids={[r.id]} onChanged={()=>void read.refetch()}/></li>)}</ul>{read.data?.items.length===0&&<p className="text-sm">No archived {kind} masters on this page.</p>}{selected.length>0&&<RecordChangeActions kind={kind} ids={selected} onChanged={()=>{setSelected([]);void read.refetch()}}/>}<div className="flex gap-2 py-2"><Button variant="ghost" disabled={!after} onClick={()=>{setAfter(0);setSelected([])}}>First page</Button><Button variant="outline" disabled={!read.data?.nextCursor} onClick={()=>{setAfter(read.data!.nextCursor!);setSelected([])}}>Next archive page</Button></div></>}
 </details>;
}
