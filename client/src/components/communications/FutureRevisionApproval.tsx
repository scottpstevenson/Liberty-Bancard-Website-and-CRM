import {SentPopulationReport} from './SentPopulationReport';
import {FutureAudienceAdoption} from './FutureAudienceAdoption';
import {useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {humanErrorMessage} from '@/lib/api-error';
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
  <h4 className="font-semibold">{revision.setup?.goal??"Saved revision"}</h4>
  <p>{revision.setup?.offer??'This revision has no goal or offer. Save a new revision with both.'}</p>
  <p>Content: {revision.contentCurrent?'unchanged since it was saved':'changed since it was saved'}. Review: {revision.reviewCurrent?'approved, on hold':'needs approval'}</p>
  <p>Reviewed audience: {revision.audienceSize==null?"not reviewed yet":`${revision.audienceSize.toLocaleString("en-US")} ${revision.audienceSize===1?"contact":"contacts"}`}{revision.audienceSize!=null&&!revision.audienceCurrent?", needs another review":""}</p>
  <p className="text-xs text-muted-foreground">Approval covers this content and this audience only. It does not start sending.</p>
  <Button variant="outline" className="min-h-11" disabled={preview.isPending} onClick={()=>preview.mutate()}>Refresh the audience</Button>
  {!audience.isError&&audience.data?.status==='done'&&<p>{audience.data.result?.eligibleCount??'—'} eligible, {audience.data.result?.blockedCount??'—'} excluded</p>}
  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Approve the content and setup. Keep it on hold.</label>
  <Button className="min-h-11" disabled={!confirm||!revision.setup||!revision.contentCurrent||audience.isError||preview.isPending||audience.data?.status!=='done'||approve.isPending} onClick={()=>approve.mutate()}>Record content approval</Button>
  {(approve.isError||preview.isError||audience.isError)&&<p role="alert" className="text-destructive">{humanErrorMessage(approve.error??preview.error??audience.error)}</p>}
  <FutureAudienceAdoption revision={revision} onSaved={onSaved}/>
  <Button variant="outline" className="min-h-11" aria-expanded={showResults} onClick={()=>setShowResults(value=>!value)}>{showResults?"Hide":"Show"} messages and results</Button>
  {showResults&&<SentPopulationReport campaignId={revision.campaignId} sequenceId={revision.sequenceId}/>}
 </article>;
}
export function FutureRevisionApproval({packageKey}:{packageKey:string}){
 const query=useCrmQuery<{items:Revision[]}>({queryKey:['/api/communications/future-revisions',packageKey],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/future-revisions?'+new URLSearchParams({packageKey}),undefined,undefined,signal)).json()});
 if(query.isLoading)return <CrmDataState state="loading"/>;
 if(query.isError)return <CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>;
 return <section className="space-y-3" aria-label="Saved revisions"><h3 className="font-semibold">Saved revisions</h3>
  {!query.data?.items.length&&<CrmDataState state="empty" message="Save a future revision in Content to review it here."/>}
  {query.data?.items.map(revision=><RevisionReview key={revision.id} revision={revision} onSaved={()=>query.refetch()}/>)}
 </section>;
}
