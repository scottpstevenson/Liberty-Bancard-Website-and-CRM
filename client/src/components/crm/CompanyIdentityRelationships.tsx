import {RecordChangeActions} from './RecordChangeActions';
import {CompanyHierarchy} from './CompanyHierarchy';
import {CompanyMigrationReview} from './CompanyMigrationReview';
import {useEffect,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
type Link={id:number;businessId:number;name:string;city:string|null;state:string|null;relationship:string;version:number;archivedAt:string|null;localState?:string};
type Review={id:number;businessId:number;status:string;reason:string;version:number};
type Identity={companyId:number;links:Link[];reviews:Review[];restrictedInventory:boolean;identityPolicy:string};
type Business={id:number;name:string;city:string|null;state:string|null;recordClass:string};
export function CompanyIdentityRelationships({companyId}:{companyId:number}){
 const {user}=useAuth(),management=user?.role==='admin'||user?.role==='manager';
 const [proposing,setProposing]=useState(false),[query,setQuery]=useState(''),[settled,setSettled]=useState(''),[business,setBusiness]=useState(''),[reason,setReason]=useState(''),[source,setSource]=useState(''),[relationship,setRelationship]=useState<'legal_entity'|'dba'|'location'>('location');
 const path=`/api/records/companies/${companyId}/identity`,read=useCrmQuery<Identity>({queryKey:[path]});
 useEffect(()=>{const t=setTimeout(()=>setSettled(query),250);return()=>clearTimeout(t);},[query]);
 const choices=useCrmQuery<Business[]>({queryKey:['/api/records/business-inventory',settled],enabled:proposing&&management,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/business-inventory?q=${encodeURIComponent(settled)}`,undefined,undefined,signal)).json()});
 const mutate=useMutation({mutationFn:async({url,body}:{url:string;body:Record<string,unknown>})=>apiRequest('POST',url,{...body,commandId:crypto.randomUUID()}),onSuccess:()=>{setProposing(false);setReason('');setSource('');void queryClient.invalidateQueries({queryKey:[path]});}});
 return <section className="rounded-xl border p-4 space-y-4"><h2 className="font-semibold">Reviewed business identities</h2>
 {read.isLoading?<p role="status">Loading identity relationships…</p>:read.isError?<p role="alert">Identity relationships unavailable. <Button variant="ghost" onClick={()=>void read.refetch()}>Retry</Button></p>:<><p className="text-sm text-muted-foreground">{read.data?.identityPolicy}</p>
 {read.data?.restrictedInventory?<p className="text-sm">Business inventory review requires a manager. Contact and opportunity access remains scoped to your assignments.</p>:<>
 <ul className="divide-y text-sm">{read.data?.links.map(link=><li key={link.id} className="py-3 space-y-2"><RecordChangeActions kind="location" ids={[link.businessId]} onChanged={()=>void read.refetch()}/><p className="font-medium">{link.name} · {link.relationship.replaceAll('_',' ')}</p><p className="text-muted-foreground">Business #{link.businessId} · {[link.city,link.state].filter(Boolean).join(', ')||'Location not supplied'} · {link.archivedAt?'Relationship archived':'Relationship active'} · Local location master: {link.localState??'active'}</p><Button variant="outline" size="sm" disabled={mutate.isPending} onClick={()=>mutate.mutate({url:`/api/records/company-identity/${link.id}/archive`,body:{expectedVersion:link.version,archived:!link.archivedAt}})}>{link.archivedAt?'Restore relationship':'Archive relationship'}</Button></li>)}</ul>
 {!read.data?.links.length&&<p className="text-sm">No reviewed business crosswalk is recorded. A matching DBA or email domain does not establish a relationship.</p>}
 <CompanyHierarchy key={`${companyId}:${user?.id}:${user?.accountVersion}`} companyId={companyId}/><CompanyMigrationReview key={`${companyId}:${user?.id}:${user?.accountVersion}`} companyId={companyId} reviews={read.data?.reviews??[]} onChanged={()=>void read.refetch()}/><details><summary className="cursor-pointer text-sm font-medium py-2">Review proposals ({read.data?.reviews.length??0} most recent)</summary><ul className="divide-y text-sm">{read.data?.reviews.map(review=><li key={review.id} className="py-3 space-y-2"><p>Business #{review.businessId} · {review.status}</p><p>{review.reason}</p>{review.status==='pending'&&<div className="space-y-2"><Label htmlFor={`identity-relationship-${review.id}`}>Verified relationship</Label><select id={`identity-relationship-${review.id}`} className="block w-full rounded border p-2 bg-background" value={relationship} onChange={e=>setRelationship(e.target.value as typeof relationship)}><option value="location">Location</option><option value="legal_entity">Legal entity</option><option value="dba">DBA</option></select><p className="text-xs text-muted-foreground">Accept only after independently checking the cited source and business identity.</p>{[true,false].map(accept=><Button key={String(accept)} className="mr-2" variant="outline" size="sm" disabled={mutate.isPending} onClick={()=>mutate.mutate({url:`/api/records/company-identity/${review.id}/decision`,body:{expectedVersion:review.version,accept,relationship,reason:review.reason}})}>{accept?'Accept verified link':'Reject proposal'}</Button>)}</div>}</li>)}</ul></details>
 {!proposing?<Button variant="outline" size="sm" onClick={()=>setProposing(true)}>Propose existing business relationship</Button>:<form className="space-y-3" onSubmit={e=>{e.preventDefault();mutate.mutate({url:'/api/records/company-identity/proposals',body:{companyId,businessId:Number(business),sourceKind:'manual_review',sourceId:source,reason}});}}>
 <Label htmlFor="identity-business-query">Find existing business</Label><Input id="identity-business-query" value={query} onChange={e=>setQuery(e.target.value)} maxLength={100} placeholder="Business name or inventory ID"/>
 <select aria-label="Existing business relationship candidate" className="w-full rounded border p-2 bg-background text-sm" value={business} onChange={e=>setBusiness(e.target.value)}><option value="">Choose an existing business…</option>{choices.data?.map(b=><option key={b.id} value={String(b.id)}>{b.name} · {[b.city,b.state].filter(Boolean).join(', ')} · #{b.id} · {b.recordClass}</option>)}</select>
 {choices.isError&&<p role="alert" className="text-sm">Inventory unavailable. <Button variant="ghost" onClick={()=>void choices.refetch()}>Retry</Button></p>}
 <Label htmlFor="identity-source-reference">Evidence reference</Label><Input id="identity-source-reference" value={source} maxLength={200} required onChange={e=>setSource(e.target.value)} placeholder="Retained document or source record reference"/>
 <Label htmlFor="identity-review-reason">Identity evidence and reason</Label><Textarea id="identity-review-reason" value={reason} minLength={10} maxLength={2000} required onChange={e=>setReason(e.target.value)}/><div className="flex gap-2"><Button type="button" variant="outline" onClick={()=>setProposing(false)}>Cancel</Button><Button type="submit" disabled={mutate.isPending||!business||!source.trim()||reason.trim().length<10}>Stage for review</Button></div>
 </form>}
 </>}
 </>}{mutate.isError&&<p className="text-sm text-destructive" role="alert">{mutate.error.message}</p>}
 </section>;
}
