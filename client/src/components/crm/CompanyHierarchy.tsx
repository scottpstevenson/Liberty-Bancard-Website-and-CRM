import {Link} from "wouter";
import {useAuth} from '@/hooks/use-auth';
import {useState} from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
type Edge={id:number;parent_company_id:number;child_company_id:number;relationship:string;parentName:string;childName:string;archived_at:string|null};
export function CompanyHierarchy({companyId}:{companyId:number}){
 const {user}=useAuth();
 const read=useCrmQuery<{edges:Edge[];fingerprint:string}>({queryKey:[`/api/records/companies/${companyId}/hierarchy`]});
 const [q,setQ]=useState(''),[chosen,setChosen]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const choices=useCrmQuery<{items:Array<{id:number;legalName:string;dba:string|null}>}>({queryKey:['/api/records/companies',q],enabled:q.trim().length>1,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/companies?q=${encodeURIComponent(q)}`,undefined,undefined,signal)).json()});
 async function change(parentId:number,childId:number,relationship:string,archived:boolean){if(!read.data)return;setBusy(true);setError('');try{await apiRequest('POST','/api/records/company-hierarchy',{parentId,childId,relationship,archived,expectedActorId:user?.id,expectedAccountVersion:user?.accountVersion,expectedFingerprint:read.data.fingerprint,reason,commandId:crypto.randomUUID()});setChosen('');await read.refetch();}catch(e){setError(e instanceof Error?e.message:'Relationship unavailable')}finally{setBusy(false)}}
 return <details><summary className="cursor-pointer py-2 font-medium text-sm">Parent company and locations</summary>
 <p className="text-sm text-muted-foreground">Reviewed company structure only. Linking does not share contacts, change commercial identity, or move balances.</p>
 {read.isError&&<p role="alert">Company structure unavailable. <Button variant="ghost" onClick={()=>void read.refetch()}>Retry</Button></p>}
 <ul>{read.data?.edges.map(e=><li key={e.id} className="py-2 text-sm"><Link className="underline" href={`/dashboard/companies/${e.parent_company_id}`}>{e.parentName}</Link> → <Link className="underline" href={`/dashboard/companies/${e.child_company_id}`}>{e.childName}</Link> · {e.relationship} · {e.archived_at?'Archived':'Active'}{!e.archived_at&&<Button size="sm" variant="outline" disabled={busy||reason.trim().length<10} onClick={()=>void change(e.parent_company_id,e.child_company_id,e.relationship,true)}>Archive relationship</Button>}</li>)}</ul>
 <div className="space-y-2 py-2"><Label htmlFor="hierarchy-reason">Evidence and reason for relationship change</Label><Input id="hierarchy-reason" value={reason} onChange={e=>setReason(e.target.value)} minLength={10} maxLength={2000}/>
 <Label htmlFor="parent-company-search">Find this company’s parent</Label><Input id="parent-company-search" value={q} onChange={e=>{setQ(e.target.value);setChosen('')}} maxLength={100}/>
 <select className="w-full border rounded p-2 bg-background" aria-label="Verified parent company" value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">Choose an existing company</option>{choices.data?.items.filter(c=>c.id!==companyId).map(c=><option key={c.id} value={c.id}>{c.legalName}{c.dba?` · ${c.dba}`:''} · #{c.id}</option>)}</select>
 <Button variant="outline" size="sm" disabled={busy||!chosen||reason.trim().length<10||!read.data} onClick={()=>void change(Number(chosen),companyId,'parent',false)}>Confirm verified parent relationship</Button></div>
 {error&&<p role="alert">{error}</p>}</details>;
}
