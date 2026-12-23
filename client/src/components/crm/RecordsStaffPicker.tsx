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
 return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} aria-label={`Search ${label.toLowerCase()}`} placeholder="Search staff name or email" maxLength={100} value={q} onChange={e=>setQ(e.target.value)}/><select aria-label={`Choose ${label.toLowerCase()}`} className="block w-full rounded-md border bg-background p-2 text-sm" value={value} onChange={e=>onChange(e.target.value)}><option value="">Choose staff…</option>{value&&!people.data?.some(p=>p.id===value)&&<option value={value}>Current selection</option>}{people.data?.map(p=><option key={p.id} value={p.id}>{p.name||p.email} · {p.email} · {p.role}</option>)}</select>{people.isLoading?<p className="text-xs" role="status">Loading staff…</p>:people.isError?<button type="button" className="text-xs underline" onClick={()=>void people.refetch()}>Staff unavailable · Retry</button>:<p className="text-xs text-muted-foreground">Up to 25 matching active staff. Refine the search for more choices.</p>}</div>;
}
