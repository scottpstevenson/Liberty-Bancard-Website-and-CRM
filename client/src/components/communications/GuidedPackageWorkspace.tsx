import {CampaignGuidance} from './CampaignGuidance';
import {Link} from 'wouter';
import {ReadStatus} from "@/components/ui/data-state";
import {SentPopulationReport} from "./SentPopulationReport";
import {FutureRevisionApproval} from "./FutureRevisionApproval";
import {useEffect,useRef,type ComponentProps} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useUrlParam} from '@/hooks/use-url-param';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {PackageContentEditor,type PackageEditState} from '@/components/dashboard/PackageContentEditor';
import {getApiErrorMessage} from '@/lib/ghlTruth';
const sections=['Overview','Audience','Content','Sequence','Messages','Results'] as const;
interface Audience {status:string;previewId?:number;result?:{eligibleCount:number;blockedCount:number;blockReasons:Record<string,number>;queueable:number;alreadyQueued:number};error?:string;}
/** One workspace reuses the paired editor and durable audience preview. No
 * second dispatch engine; publication and release stay separate authorities. */
export function GuidedPackageWorkspace(props:ComponentProps<typeof PackageContentEditor>){
 const [section,setSection]=useUrlParam<(typeof sections)[number]>('campaignStep','Overview',value=>(sections as readonly string[]).includes(value)?value as (typeof sections)[number]:undefined);
 const heading=useRef<HTMLHeadingElement>(null),initial=useRef(true);
 const state=useCrmQuery<PackageEditState>({queryKey:[`/api/content-workspace/packages/${props.packageKey}`],enabled:props.canPublish});
 const id=state.data?.campaignId;
 const audiencePath=`/api/campaigns/${id}/audience-preview`;
 const audience=useCrmQuery<Audience>({queryKey:[audiencePath],enabled:!!id&&section==='Audience'});
 const preview=useMutation({mutationFn:async()=>{await apiRequest('POST',audiencePath,{});await audience.refetch();}});
 useEffect(()=>{if(initial.current){initial.current=false;return;}heading.current?.focus();},[section]);
 if(!props.canPublish)return <PackageContentEditor {...props}/>;
 if(state.isLoading)return <CrmDataState state="loading" message="Opening campaign workspace…"/>;
 if(state.isError||!state.data)return <CrmDataState state="unavailable" onRetry={()=>void state.refetch()}/>;
 const s=state.data,index=sections.indexOf(section);
 return <section className="space-y-3 rounded-lg border p-3" aria-label={`${s.vertical} campaign workspace`}>
  <header className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-lg font-semibold">{s.vertical} campaign workspace</h2><Badge variant="outline">Revision {s.versionId.slice(0,8)}</Badge><Button variant="ghost" className="min-h-11" onClick={props.onClose}>Close workspace</Button></header>
  <CampaignGuidance campaignId={s.campaignId} sequenceId={s.sequenceId}/>
  <Tabs value={section} onValueChange={v=>setSection(v as typeof section)}>
   <TabsList className="flex h-auto flex-wrap justify-start gap-1">{sections.map(name=><TabsTrigger className="min-h-11" key={name} value={name}>{name}</TabsTrigger>)}</TabsList>
   <h3 ref={heading} tabIndex={-1} className="my-3 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{section}</h3>
   <TabsContent value="Overview" className="space-y-3">
    <p className="text-sm">Goal: email outreach for {s.vertical}. Review the audience, content and cadence together, save a revision, then obtain independent release authority.</p>
    <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">Campaign configured state</dt><dd>#{s.campaignId} · {s.campaignStatus}</dd></div><div><dt className="text-muted-foreground">Sequence configured state</dt><dd>#{s.sequenceId} · {s.sequenceStatus}</dd></div>
     <div><dt className="text-muted-foreground">Journey history</dt><dd>{s.startedJourneys} started · {s.activeEnrollments} active memberships</dd></div><div><dt className="text-muted-foreground">Eligible now</dt><dd>Requires a current audience preview and dispatch-time revalidation</dd></div></dl>
    <p className="text-xs text-muted-foreground">Existing journeys keep their original steps. A future revision creates a separate draft campaign and paused sequence.</p>
   </TabsContent>
   <TabsContent value="Audience" className="space-y-3">
    <ReadStatus query={audience} source="Audience preview" scope={`Campaign ${id} exclusions and eligibility`}/>
    <p className="text-sm">Uses the existing campaign audience and exclusion service for campaign #{s.campaignId}. A preview does not enroll or send.</p>
    <Button variant="outline" className="min-h-11" disabled={preview.isPending} onClick={()=>preview.mutate()}>{preview.isPending?'Preparing preview…':'Refresh audience preview'}</Button>
    {preview.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(preview.error,'Audience preview unavailable.')}</p>}
    {audience.isLoading?<CrmDataState state="loading"/>:audience.isError?<CrmDataState state="unavailable" onRetry={()=>void audience.refetch()}/>:audience.data?.status==='done'&&audience.data.result?<>
      <p className="text-sm">Preview #{audience.data.previewId}: {audience.data.result.eligibleCount} eligible at preview · {audience.data.result.blockedCount} excluded · {audience.data.result.alreadyQueued} already queued</p>
      <ul className="list-disc pl-5 text-sm">{Object.entries(audience.data.result.blockReasons).map(([reason,count])=><li key={reason}>{reason}: {count}</li>)}</ul>
      <p className="text-xs text-muted-foreground">This snapshot is historical evidence. Suppression, reply-stop, content approval and exact release eligibility are checked again before dispatch.</p>
    </>:<CrmDataState state={['error','interrupted'].includes(audience.data?.status??'')?'unavailable':'pending'} message={audience.data?.error??`Audience preview: ${audience.data?.status??'not observed'}`}/>}
   </TabsContent>
   <TabsContent value="Content" forceMount hidden={section!=='Content'}><PackageContentEditor {...props}/></TabsContent>
   <TabsContent value="Sequence" className="space-y-3">
    <p className="text-sm">{s.steps.length} email touches. Cadence uses relative days; runtime scheduling windows remain authoritative.</p>
    <ol className="divide-y">{s.steps.map(step=><li key={step.stepOrder} className="py-3 text-sm"><strong>Touch {step.stepOrder} · day {step.cumulativeDay}</strong><p>{step.subject}</p><p className="text-xs text-muted-foreground">Wait {step.delayDays} days after the previous touch</p></li>)}</ol>
    <p className="text-sm">Sender/channel, timezone and stop rules retain their existing dispatch policy. Unknown readiness does not enable release.</p>
    <Button variant="outline" className="min-h-11" onClick={()=>setSection('Content')}>Edit paired content & cadence</Button>
   </TabsContent>
   <TabsContent value="Messages" className="space-y-3"><SentPopulationReport campaignId={s.campaignId} sequenceId={s.sequenceId}/><p className="text-sm">Message facts retain their native source and provider acceptance evidence. Acceptance and verified delivery are separate.</p><Link className="inline-flex min-h-11 items-center underline" href="/dashboard/comms-hub?view=sent">Open authorized sent-message receipts</Link></TabsContent>
   <TabsContent value="Results" className="space-y-3"><FutureRevisionApproval packageKey={props.packageKey}/><p className="text-sm">Configured state: campaign {s.campaignStatus}, sequence {s.sequenceStatus}. Historical membership does not imply current eligibility.</p><p className="text-sm">Publication sends zero messages. Review and release each future revision through its exact-recipient controls above. Open that revision’s messages & results to inspect its own receipts.</p></TabsContent>
  </Tabs>
  <div className="flex justify-between border-t pt-3"><Button variant="outline" className="min-h-11" disabled={index===0} onClick={()=>setSection(sections[index-1])}>Previous</Button><Button className="min-h-11" disabled={index===sections.length-1} onClick={()=>setSection(sections[index+1])}>Next: {sections[index+1]??'Complete'}</Button></div>
 </section>;
}
