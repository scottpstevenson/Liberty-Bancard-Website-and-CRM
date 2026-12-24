import {CampaignGuidance} from './CampaignGuidance';
import {FutureRevisionSetupFields,emptyFutureSetup} from './FutureRevisionSetupFields';
import {Link} from 'wouter';
import {ReadStatus} from "@/components/ui/data-state";
import {SentPopulationReport} from "./SentPopulationReport";
import {FutureRevisionApproval} from "./FutureRevisionApproval";
import {useEffect,useRef,useState,type ComponentProps} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useUrlParam} from '@/hooks/use-url-param';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useFailedReads} from '@/hooks/use-failed-reads';
import {apiRequest} from '@/lib/queryClient';
import {describeReadError,humanErrorMessage,toReadableText} from '@/lib/api-error';
import {countText,plainLabel} from '@/lib/plain-label';
import {plural} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {ReadAge,ReadProblem} from '@/components/crm/ReadAge';
import {PackageContentEditor,type PackageEditState} from '@/components/dashboard/PackageContentEditor';
const sections=['Overview','Audience','Content','Sequence','Messages','Results'] as const;
interface Audience {status:string;previewId?:number;result?:{eligibleCount:number;blockedCount:number;blockReasons:Record<string,number>;queueable:number;alreadyQueued:number};error?:string;}
/** One workspace reuses the paired editor and durable audience preview. No
 * second dispatch engine; publication and release stay separate authorities. */
export function GuidedPackageWorkspace(props:ComponentProps<typeof PackageContentEditor>){
 const [section,setSection]=useUrlParam<(typeof sections)[number]>('campaignStep','Overview',value=>(sections as readonly string[]).includes(value)?value as (typeof sections)[number]:undefined);
 const [setup,setSetup]=useState(emptyFutureSetup);
 const heading=useRef<HTMLHeadingElement>(null),initial=useRef(true);
 const state=useCrmQuery<PackageEditState>({queryKey:[`/api/content-workspace/packages/${props.packageKey}`],enabled:props.canPublish});
 const id=state.data?.campaignId;
 const audiencePath=`/api/campaigns/${id}/audience-preview`;
 const audience=useCrmQuery<Audience>({queryKey:[audiencePath],enabled:!!id&&section==='Audience'});
 const preview=useMutation({mutationFn:async()=>{await apiRequest('POST',audiencePath,{});await audience.refetch();}});
 const stepFailed=useFailedReads(section==='Overview'?[['campaign-guidance',id??0]]:section==='Audience'?[[audiencePath]]:section==='Messages'?[['sent-population-report']]:[]);
 useEffect(()=>{if(initial.current){initial.current=false;return;}heading.current?.focus();},[section]);
 if(!props.canPublish)return <PackageContentEditor {...props}/>;
 if(!state.data)return state.isError?<ReadProblem error={state.error} subject="This campaign package" onRetry={()=>void state.refetch()} retrying={state.isFetching} testId="package-problem"><Button variant="ghost" className="mt-3 min-h-11" onClick={props.onClose}>Close</Button></ReadProblem>:<CrmDataState state="loading" message="Opening the campaign"/>;
 const s=state.data,index=sections.indexOf(section),result=audience.data?.status==='done'?audience.data.result:undefined;
 // ReadStatus carries its own retry, so it is left out where trying again cannot help.
 const audienceProblem=audience.isError&&!audience.data?describeReadError(audience.error,'The audience count'):null;
 return <section className="space-y-3 rounded-lg border p-3" aria-label={`${s.vertical} campaign workspace`}>
  <header className="flex flex-wrap items-center gap-2"><div className="mr-auto"><h2 className="text-lg font-semibold">{s.vertical} campaign</h2><ReadAge asOf={state.dataUpdatedAt} refreshing={state.isFetching} failed={state.isError} onRefresh={()=>void state.refetch()} testId="package-age"/></div><Button variant="ghost" className="min-h-11" onClick={props.onClose}>Close</Button></header>
  <Tabs value={section} onValueChange={v=>setSection(v as typeof section)}>
   <TabsList className="flex h-auto flex-wrap justify-start gap-1">{sections.map(name=><TabsTrigger className="min-h-11" key={name} value={name}>{name}</TabsTrigger>)}</TabsList>
   <h3 ref={heading} tabIndex={-1} className="my-3 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{section}</h3>
   <TabsContent value="Overview" className="space-y-4">
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4"><div><dt className="text-muted-foreground">Campaign</dt><dd>{plainLabel(s.campaignStatus)}</dd></div><div><dt className="text-muted-foreground">Sequence</dt><dd>{plainLabel(s.sequenceStatus)}</dd></div>
     <div><dt className="text-muted-foreground">Journeys started</dt><dd>{countText(s.startedJourneys)}</dd></div><div><dt className="text-muted-foreground">Active now</dt><dd>{countText(s.activeEnrollments)}</dd></div></dl>
    <div className="space-y-1"><FutureRevisionSetupFields value={setup} onChange={setSetup}/><p className="text-xs text-muted-foreground">Kept in this browser until you save a future revision in Content. A saved revision is a separate draft with its sequence paused. People already in this campaign keep their current steps.</p></div>
    <p className="text-sm text-muted-foreground">Sender, send times, stop rules, limits and release are set for all campaigns, so they are shown here but not changed here.</p>
    <CampaignGuidance campaignId={s.campaignId} sequenceId={s.sequenceId}/>
   </TabsContent>
   <TabsContent value="Audience" className="space-y-3">
    {(!audienceProblem||audienceProblem.canRetry)&&<ReadStatus query={audience} source="Audience preview" scope={`${s.vertical} campaign exclusions and eligibility`}/>}
    <p className="text-sm">Counts who this campaign could reach today. It adds no one and sends nothing.</p>
    <Button variant="outline" className="min-h-11" disabled={preview.isPending||(!!audienceProblem&&!audienceProblem.canRetry)} onClick={()=>preview.mutate()}>{preview.isPending?'Counting':'Count the audience again'}</Button>
    {preview.isError&&<p role="alert" className="text-sm text-destructive">{humanErrorMessage(preview.error,'The audience could not be counted. Try again.')}</p>}
    {audienceProblem?<ReadProblem error={audience.error} subject="The audience count" testId="audience-problem"/>:audience.isLoading?<CrmDataState state="loading"/>:result?<>
      <dl className="flex flex-wrap gap-6 text-sm"><div><dt className="text-muted-foreground">Eligible</dt><dd className="font-semibold tabular-nums">{countText(result.eligibleCount)}</dd></div><div><dt className="text-muted-foreground">Left out</dt><dd className="font-semibold tabular-nums">{countText(result.blockedCount)}</dd></div><div><dt className="text-muted-foreground">Already queued</dt><dd className="font-semibold tabular-nums">{countText(result.alreadyQueued)}</dd></div></dl>
      {!!Object.keys(result.blockReasons).length&&<ul className="list-disc pl-5 text-sm">{Object.entries(result.blockReasons).map(([reason,count])=><li key={reason}>{plainLabel(reason)}: {countText(count)}</li>)}</ul>}
      <p className="text-xs text-muted-foreground">Everyone is checked again before each send.</p>
    </>:['error','interrupted'].includes(audience.data?.status??'')?<p role="alert" className="text-sm">The last count did not finish. {toReadableText(audience.data?.error??'',{fallback:'Count the audience again.'})}</p>:<CrmDataState state="pending" message={audience.data?.status==='running'?'Counting the audience':'The audience has not been counted yet.'}/>}
   </TabsContent>
   <TabsContent value="Content" forceMount hidden={section!=='Content'}><PackageContentEditor {...props} setup={setup} onSetupChange={setSetup}/></TabsContent>
   <TabsContent value="Sequence" className="space-y-3">
    <p className="text-sm">{plural(s.steps.length,'email')}. Days are counted from the first one.</p>
    <ol className="divide-y">{s.steps.map(step=><li key={step.stepOrder} className="py-3 text-sm"><strong>Email {step.stepOrder}, day {step.cumulativeDay}</strong><p>{step.subject||'No subject'}</p>{step.delayDays>0&&<p className="text-xs text-muted-foreground">{plural(step.delayDays,'day')} after the previous email</p>}</li>)}</ol>
    <Button variant="outline" className="min-h-11" onClick={()=>setSection('Content')}>Edit emails and timing</Button>
   </TabsContent>
   <TabsContent value="Messages" className="space-y-3"><SentPopulationReport campaignId={s.campaignId} sequenceId={s.sequenceId}/><Link className="inline-flex min-h-11 items-center underline" href="/dashboard/comms-hub?view=sent">Open all sent messages</Link></TabsContent>
   <TabsContent value="Results" className="space-y-3"><FutureRevisionApproval packageKey={props.packageKey}/></TabsContent>
  </Tabs>
  {stepFailed&&<p role="status" className="text-sm text-muted-foreground" data-testid="step-data-failed">This step did not load, so the next step is off. You can still open any step above.</p>}
  <div className="flex justify-between border-t pt-3"><Button variant="outline" className="min-h-11" disabled={index===0} onClick={()=>setSection(sections[index-1])}>Previous</Button>{index<sections.length-1&&<Button className="min-h-11" disabled={stepFailed} onClick={()=>setSection(sections[index+1])} data-testid="button-next-step">Next: {sections[index+1]}</Button>}</div>
 </section>;
}
