import {useEffect,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
type Model={dealId:number;blockers:string[];reviewed:boolean;reviewVersion:number;opportunityType:string|null;updatedAt:string;pipeline:string;stage:string;management:boolean;companyId:number|null;locations:{id:number;label:string}[];evidenceOptions:{value:string;label:string}[];note:string};
// The server names each gap in its own terms; these say what a person does about it.
const BLOCKERS:Record<string,string>={
 'Review opportunity type':'A manager sets the deal type',
 'Merchant opportunity is not Closed Won':'Move the deal to Closed Won',
 'Confirm legal company':'Link the company',
 'Assign accountable staff owner':'Assign an owner',
 'Confirm merchant contact':'Link the merchant contact',
 'Review company, location and account relationship':'A manager reviews the company, location and account together',
 'Retain account evidence in the authenticated record':'Attach the submitted application or registered account',
 'Record agent disposition':'Say whether an agent is paid on this account',
};
const TYPES:Record<string,string>={merchant:'Merchant',partner_recruitment:'Partner recruitment'};
export function OpportunityHandoffReview({dealId}:{dealId:number}){
 const path=`/api/records/opportunities/${dealId}/handoff`,read=useCrmQuery<Model>({queryKey:[path]});
 const [captured,setCaptured]=useState<{version:number;updatedAt:string}|null>(null),[location,setLocation]=useState(''),[evidence,setEvidence]=useState(''),[disposition,setDisposition]=useState('house_account'),[reason,setReason]=useState('');
 useEffect(()=>{if(read.data&&!captured)setCaptured({version:read.data.reviewVersion,updatedAt:read.data.updatedAt});},[read.data,captured]);
 const mutate=useMutation({mutationFn:async({suffix,body}:{suffix:string;body:Record<string,unknown>})=>apiRequest('POST',`/api/records/opportunities/${dealId}/${suffix}`,{...body,commandId:crypto.randomUUID()}),onSuccess:()=>{setCaptured(null);void queryClient.invalidateQueries({queryKey:[path]});void queryClient.invalidateQueries({queryKey:['/api/deals']});}});
 if(read.isLoading)return <p role="status" className="text-sm">Loading the handoff checklist</p>;
 if(read.isError||!read.data)return <p role="alert" className="text-sm">The handoff checklist could not be loaded. <Button variant="outline" size="sm" onClick={()=>void read.refetch()}>Try again</Button></p>;
 const d=read.data,stale=!!captured&&(captured.updatedAt!==d.updatedAt||captured.version!==d.reviewVersion);
 return <section className="rounded-lg border p-4 space-y-3"><h3 className="text-sm font-semibold">Handoff to onboarding</h3><p className="text-sm">{d.blockers.length?'Still needed before onboarding:':d.reviewed?'Reviewed. Nothing is missing.':'Ready for a manager to review.'}{d.opportunityType&&<span className="text-muted-foreground"> Deal type: {TYPES[d.opportunityType]??'Other'}.</span>}</p>
 {!!d.blockers.length&&<ul className="list-disc pl-5 text-sm space-y-1">{d.blockers.map(item=><li key={item}>{BLOCKERS[item]??item}</li>)}</ul>}
 {stale&&<p role="alert" className="text-sm">This deal changed while you were reviewing it. <Button variant="outline" size="sm" onClick={()=>{setLocation('');setEvidence('');setCaptured({version:d.reviewVersion,updatedAt:d.updatedAt});}}>Start again with the latest details</Button></p>}
 {d.management&&!d.opportunityType&&<details><summary className="text-sm font-medium cursor-pointer py-2">Set the deal type</summary><Label htmlFor={`opportunity-type-reason-${dealId}`}>Why is it this type?</Label><Textarea id={`opportunity-type-reason-${dealId}`} minLength={10} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/><div className="flex flex-wrap gap-2 mt-2">{(['merchant','partner_recruitment'] as const).map(type=><Button key={type} variant="outline" size="sm" disabled={stale||!captured||mutate.isPending||reason.trim().length<10} onClick={()=>mutate.mutate({suffix:'type',body:{expectedUpdatedAt:captured!.updatedAt,type,reason}})}>{type==='merchant'?'This is a merchant':'Move to partner recruitment'}</Button>)}</div></details>}
 {d.management&&d.opportunityType==='merchant'&&d.stage==='Closed Won'&&<details><summary className="text-sm font-medium cursor-pointer py-2">Record the handoff review</summary><div className="space-y-3"><label className="block text-sm">Verified location<select className="mt-1 block min-h-11 w-full rounded border bg-background p-2 max-md:text-base" value={location} onChange={e=>setLocation(e.target.value)}><option value="">Choose a location</option>{d.locations.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select></label><label className="block text-sm">Proof of the account<select className="mt-1 block min-h-11 w-full rounded border bg-background p-2 max-md:text-base" value={evidence} onChange={e=>setEvidence(e.target.value)}><option value="">Choose an application or account</option>{d.evidenceOptions.map(v=><option key={v.value} value={v.value}>{v.label}</option>)}</select></label><label className="block text-sm">Agent<select className="mt-1 block min-h-11 w-full rounded border bg-background p-2 max-md:text-base" value={disposition} onChange={e=>setDisposition(e.target.value)}><option value="assigned">Assigned agent confirmed</option><option value="house_account">House account</option><option value="not_applicable">Not applicable</option></select></label><Button size="sm" variant="outline" disabled={stale||!captured||mutate.isPending||!location||!evidence} onClick={()=>mutate.mutate({suffix:'handoff',body:{expectedUpdatedAt:captured!.updatedAt,expectedVersion:captured!.version,locationBusinessId:Number(location),agentDisposition:disposition,evidenceRef:evidence}})}>Save the review</Button></div></details>}
 {mutate.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(mutate.error,'The review was not saved. Check your connection, then try again.')}</p>}
 </section>;
}
