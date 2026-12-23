import {SentPopulationReport} from './SentPopulationReport';
import {FutureAudienceAdoption} from './FutureAudienceAdoption';
import {useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {getApiErrorMessage} from '@/lib/ghlTruth';
interface Revision {releaseStatus?:{state:string;recipients:number};adoptionState?:string;adoptionVersion?:number;adoptionExpiresAt?:string;id:string;campaignId:number;sequenceId:number;campaignRevision:number;contentHash:string;contentCurrent:boolean;reviewCurrent:boolean;audienceSize?:number;audienceCurrent?:boolean;setup:{goal:string;offer:string}|null;}
function RevisionReview({revision,onSaved}:{revision:Revision;onSaved:()=>Promise<unknown>}){
 const [showResults,setShowResults]=useState(false);
 const [confirm,setConfirm]=useState(false),intent=useRef<{payload:string;id:string}|null>(null);
 const path=`/api/campaigns/${revision.campaignId}/audience-preview`;
 const audience=useCrmQuery<{status:string;previewId?:number;result?:{eligibleCount:number;blockedCount:number}}>({queryKey:[path]});
 const preview=useMutation({mutationFn:async()=>{await apiRequest('POST',path,{});await audience.refetch();}});
 const approve=useMutation({mutationFn:async()=>{
  const payload={revisionId:revision.id,expectedContentHash:revision.contentHash,expectedCampaignRevision:revision.campaignRevision,previewId:audience.data!.previewId,confirm:'APPROVE CONTENT ONLY'};
  const serialized=JSON.stringify(payload);if(intent.current?.payload!==serialized)intent.current={payload:serialized,id:crypto.randomUUID()};
  return(await apiRequest('POST','/api/communications/future-revisions/review',{...payload,commandId:intent.current.id})).json();
 },onSuccess:async()=>{setConfirm(false);await onSaved();}});
 return <article className="space-y-2 rounded-md border p-3 text-sm">
  <h4 className="font-semibold">Future campaign #{revision.campaignId} · sequence #{revision.sequenceId}</h4>
  <p>{revision.setup?.goal??'Setup missing'} · {revision.setup?.offer??'Create a new revision with explicit setup'}</p>
  <p>Content: {revision.contentCurrent?'Matches saved revision':'Drift detected'} · Review: {revision.reviewCurrent?'Approved and held':'Not current'}</p>
  <p>Exact frozen audience: {revision.audienceSize??"Not reviewed"} · {revision.audienceCurrent?"Current":"Requires review"}</p>
  <p className="text-xs text-muted-foreground">Content approval is stored against the immutable pair and audience snapshot. It grants no launch permission.</p>
  <Button variant="outline" className="min-h-11" disabled={preview.isPending} onClick={()=>preview.mutate()}>Refresh this revision’s audience</Button>
  {!audience.isError&&audience.data?.status==='done'&&<p>{audience.data.result?.eligibleCount??'Unknown'} eligible at preview · {audience.data.result?.blockedCount??'Unknown'} excluded</p>}
  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Approve this content and setup only; retain the release hold</label>
  <Button className="min-h-11" disabled={!confirm||!revision.setup||!revision.contentCurrent||audience.isError||preview.isPending||audience.data?.status!=='done'||approve.isPending} onClick={()=>approve.mutate()}>Record content approval</Button>
  {(approve.isError||preview.isError||audience.isError)&&<p role="alert" className="text-destructive">{getApiErrorMessage(approve.error??preview.error??audience.error,'Review unavailable. Refresh and retain the release hold.')}</p>}
  <FutureAudienceAdoption revision={revision} onSaved={onSaved}/>
  <Button variant="outline" className="min-h-11" aria-expanded={showResults} onClick={()=>setShowResults(value=>!value)}>{showResults?"Hide":"Show"} this revision’s messages & results</Button>
  {showResults&&<SentPopulationReport campaignId={revision.campaignId} sequenceId={revision.sequenceId}/>}
 </article>;
}
export function FutureRevisionApproval({packageKey}:{packageKey:string}){
 const query=useCrmQuery<{items:Revision[]}>({queryKey:['/api/communications/future-revisions',packageKey],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/future-revisions?'+new URLSearchParams({packageKey}),undefined,undefined,signal)).json()});
 if(query.isLoading)return <CrmDataState state="loading"/>;
 if(query.isError)return <CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>;
 return <section className="space-y-3" aria-label="Future revision content approvals"><h3 className="font-semibold">Future revisions & durable content review</h3>
  {!query.data?.items.length&&<CrmDataState state="empty" message="Save a future revision in Content to review it here."/>}
  {query.data?.items.map(revision=><RevisionReview key={revision.id} revision={revision} onSaved={()=>query.refetch()}/>)}
 </section>;
}
