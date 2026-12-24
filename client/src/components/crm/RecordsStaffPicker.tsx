import {useEffect,useId,useState} from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
type Staff={id:string;name:string;email:string;role:string};
export function RecordsStaffPicker({label,value,onChange,reviewersOnly=false}:{label:string;value:string;onChange:(id:string)=>void;reviewersOnly?:boolean}){
 const id=useId(),[q,setQ]=useState(''),[settled,setSettled]=useState('');
 useEffect(()=>{const t=setTimeout(()=>setSettled(q),250);return()=>clearTimeout(t);},[q]);
 const people=useCrmQuery<Staff[]>({queryKey:['/api/records/staff',settled,reviewersOnly],queryFn:async({signal})=>(await apiRequest('GET',`/api/records/staff?${new URLSearchParams({q:settled,reviewers:String(reviewersOnly)})}`,undefined,undefined,signal)).json()});
 const said:Record<string,string>={admin:'administrator',manager:'manager',agent:'sales rep'};
 return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} aria-label={`Search ${label.toLowerCase()}`} placeholder="Search staff by name or email" maxLength={100} value={q} onChange={e=>setQ(e.target.value)}/><select aria-label={`Choose ${label.toLowerCase()}`} className="block h-11 w-full rounded-md border bg-background px-3 text-sm" value={value} onChange={e=>onChange(e.target.value)}><option value="">Choose a person…</option>{value&&!people.data?.some(p=>p.id===value)&&<option value={value}>Current choice</option>}{people.data?.map(p=><option key={p.id} value={p.id}>{p.name||p.email} ({said[p.role]??p.role}){p.name?`, ${p.email}`:''}</option>)}</select>{people.isLoading?<p className="text-sm text-muted-foreground" role="status">Loading staff…</p>:people.isError?<button type="button" className="min-h-11 text-sm underline" onClick={()=>void people.refetch()}>Staff could not be loaded. Try again</button>:people.data?.length===0?<p className="text-sm text-muted-foreground">No active staff match.</p>:people.data?.length===25&&<p className="text-sm text-muted-foreground">Showing the first 25. Search to find others.</p>}</div>;
}
