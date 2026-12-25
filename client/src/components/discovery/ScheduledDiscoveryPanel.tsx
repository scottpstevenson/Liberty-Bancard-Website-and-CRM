import { humanErrorMessage } from "@/lib/api-error";
import { Link as DashboardLink } from "wouter";
import {useEffect,useMemo,useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {CrmDataTable,CrmDetailDrawer,type CrmDataColumn} from '@/components/crm/CrmPresentation';
import {apiRequest} from '@/lib/queryClient';
import {useAuth} from '@/hooks/use-auth';
import {useUrlParam} from '@/hooks/use-url-param';
import {plainLabel} from '@/lib/plain-label';
import {countyName} from '@/lib/outreach-labels';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {TechnicalDetails} from '@/components/crm/TechnicalDetails';
import {ConfirmDialog} from '@/components/crm/ConfirmDialog';
const URL='/api/scheduled-discovery';
type Definition={id:string;revision:number;vertical:string;county_fips:string;area_type:string;area_key:string;query:string;enabled:boolean;result_limit:number;next_due_at:string;last_attempt_at:string|null;last_retrieved_at:string|null;last_imported_at:string|null;last_state:string|null;last_run_id:string|null;saturated:boolean;covered_through:string|null;preview:any;totals:any};
type Run={id:string;definition_id:string;mode:string;state:string;created_at:string;provider_task_id:string|null;operation_id:string|null;import_execution_id:string|null;import_id:number|null;content_hash:string|null;mapper_version:string|null;matching_policy:string|null;results_expires_at:string|null;next_poll_at:string|null;last_error:string|null;saturated:boolean;preview:any;totals:any;billing_state:string|null;provider_usage_quantity:string|null;provider_usage_unit:string|null;settled_cost_micros:string|null};
type Data={monthlyBudget:{pricingReady:boolean;enrichmentPricingReady:boolean;pricingReason:string|null;legacyMicros:number;unknownOperations:number;committedMicros:number;remainingMicros:number|null;mapsUnitPriceMicros:number|null;canPurchaseMaps:boolean;limitMicros:number;reservedMicros:number;timezone:string;scope:string};downstreamReadiness:{validationPromotionEnabled:boolean;zeroBounce:{ready:boolean;reason:string|null}};program:any;programReason:string|null;schedule:{enabled:boolean;daily_dispatch_count:number;repeat_days:number;timezone:string;last_error?:string|null};definitions:Definition[];totalDefinitions:number;definitionPage:number;definitionPageSize:number;runs:Run[];provider:{ready:boolean;reason:string|null};runtime:{ready:boolean;reason:string|null};worker:{selected:boolean;profile:string;heartbeat:string|null;redisConfigured:boolean};dailyDispatches:number;countPolicy:string;legacyHolds:any[]};
const fmt=(v:string|null|undefined)=>formatBusinessDateTime(v);
const STATES:Record<string,string>={submission_unknown:'Needs checking',results_retained:'Results saved',preview_ready:'Preview ready',dispatching:'Starting',pending:'Waiting for results',
 not_materialized:'No contact added yet',eligible_not_processed:'Not checked yet'};
const label=(s:string|null)=>s?STATES[s]??plainLabel(s):'Never searched';
const STAGES:Record<string,string>={crawl:'Website check',materialization:'Contacts added',preparation:'Outreach preparation',validation:'Email checks'};
const areaLabel=(r:{vertical:string;area_type:string;area_key:string;county_fips:string})=>[plainLabel(r.vertical),r.area_type==='county'?`${countyName(r.county_fips)} County`:r.area_type==='zip'?`ZIP ${r.area_key}`:plainLabel(r.area_key)].join(', ');
const estimate = (micros: number | null) => micros == null ? "Not known" : `$${(micros / 1e6).toFixed(4)}`;
type YieldRun = {
 id: string; completedAt: string; search: string | null; area: string | null; newBusinesses: number | null;
 verifiedBusinesses: number | null; validatedBusinesses: number | null; qualifiedRecipients: number | null;
 repliedBusinesses: number | null; bookedBusinesses: number | null; searchCostPerRecipientMicros: number | null;
};
function DiscoveryYieldComparison() {
 const [open, setOpen] = useState(false);
 const comparison = useQuery<{runs: YieldRun[]}>({ queryKey: [`${URL}/compare`], enabled: open, staleTime: 60_000 });
 const runs = [...(comparison.data?.runs ?? [])].sort((a, b) => {
  const costA = a.searchCostPerRecipientMicros, costB = b.searchCostPerRecipientMicros;
  return (costA ?? Number.MAX_SAFE_INTEGER) - (costB ?? Number.MAX_SAFE_INTEGER)
   || (b.repliedBusinesses ?? 0) - (a.repliedBusinesses ?? 0)
   || (b.bookedBusinesses ?? 0) - (a.bookedBusinesses ?? 0);
 });
 return <details className="rounded-lg border px-3" onToggle={event => setOpen(event.currentTarget.open)}>
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Compare recent searches</summary>
  {open && <div className="space-y-3 pb-3">
   <p className="text-sm text-muted-foreground">The last five finished searches, cheapest per qualified contact first, then by replies and bookings. A business can appear in more than one search.</p>
   {comparison.isLoading && <p role="status">Loading searches</p>}
   {comparison.isError && <p role="alert">The searches could not be loaded. <Button variant="outline" onClick={() => void comparison.refetch()}>Try again</Button></p>}
   {comparison.data?.runs.length === 0 && <p>No finished searches to compare yet.</p>}
   {runs.map(run => <article key={run.id} className="rounded-lg border p-3">
    <h3 className="font-semibold">{run.search || "Saved search"}{run.area && `, ${run.area}`}</h3>
    <p className="text-xs text-muted-foreground">Imported {fmt(run.completedAt)}</p>
    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
     {[
      ["New businesses", run.newBusinesses], ["With a confirmed contact", run.verifiedBusinesses],
      ["With a checked email", run.validatedBusinesses], ["Qualified contacts", run.qualifiedRecipients],
      ["Replied", run.repliedBusinesses], ["Booked", run.bookedBusinesses],
      ["Estimated cost per qualified contact", estimate(run.searchCostPerRecipientMicros)],
     ].map(([name, value]) => <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt><dd className="font-semibold tabular-nums">{value ?? "Not known"}</dd></div>)}
    </dl>
   </article>)}
  </div>}
 </details>;
}
function DiscoveryReceiptReview() {
 const [open, setOpen] = useState(false);
 const review = useQuery<{
  operations: Array<{id: string; purpose: string; billing_state: string; provider_request_id: string | null;
   created_at: string; has_dispatch_evidence: boolean}>;
  hasMore: boolean;
 }>({queryKey: [`${URL}/receipt-review`], enabled: open});
 return <details className="rounded-lg border px-3" onToggle={event => setOpen(event.currentTarget.open)}>
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Older search charges to check</summary>
  {open && <div className="space-y-3 pb-3 text-sm">
   <p className="text-muted-foreground">The CRM set money aside for these searches but never confirmed the charge. Check each one against the Outscraper history and invoices. Nothing here buys or releases anything.</p>
   {review.isLoading && <p role="status">Loading older charges</p>}
   {review.isError && <p role="alert">The older charges could not be loaded. <Button size="sm" variant="outline" onClick={() => void review.refetch()}>Try again</Button></p>}
   {review.data?.operations.length === 0 && <p>No older charges need checking.</p>}
   {review.data?.operations.map(row => <article className="rounded-lg border p-3" key={row.id}>
    <p className="font-semibold">{label(row.purpose)}</p>
    <p className="text-xs text-muted-foreground">{fmt(row.created_at)}. {row.billing_state === 'ambiguous' ? "The charge needs confirming" : "Money is set aside"}</p>
    <p className="text-sm">{row.has_dispatch_evidence ? "The CRM has a record that this search was sent." : "The CRM has no record that this search was sent."}</p>
    <TechnicalDetails testId={`receipt-technical-${row.id}`} label="Technical details" text={`Outscraper request: ${row.provider_request_id ?? "Not recorded"}\nCRM reference: ${row.id}`} />
   </article>)}
   {review.data?.hasMore && <p>Showing the 30 most recent.</p>}
  </div>}
 </details>;
}
function RunEvidence({id}:{id:string}) {
 const [open,setOpen]=useState(false);const [offset,setOffset]=useState(0);
 const detail=useQuery<any>({queryKey:[`${URL}/runs/${id}?offset=${offset}`],enabled:open});
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary className="min-h-11 cursor-pointer font-medium">What happened to these businesses</summary>
  {detail.isLoading&&<p role="status">Loading progress</p>}{detail.isError&&<p role="alert">Progress could not be loaded. <Button variant="outline" onClick={()=>void detail.refetch()}>Try again</Button></p>}
  {detail.data&&<><p className="text-xs">Progress so far for the businesses in this search. A business can be in more than one search.</p>
   {detail.data.downstream.importedBusinesses === null ? <p className="my-2">Progress shows after the import finishes.</p> : <>
    <dl className="my-2 grid gap-3 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-3">
     <div><dt>Businesses in this search</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.importedBusinesses}</dd></div>
     <div><dt>With a website</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.businessesWithWebsite}</dd></div>
     <div><dt>With a confirmed contact</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.businessesWithVerifiedContact}</dd></div>
     <div><dt>Prepared for outreach</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.preparedBusinesses}</dd></div>
     <div><dt>With a recently checked email</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.validatedBusinesses}</dd></div>
     <div><dt>Qualified contacts</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.qualifiedPrimaries}</dd></div>
     <div><dt>Replied since import</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.businessesWithReply ?? "Not known"}</dd></div>
     <div><dt>Booked since import</dt><dd className="font-semibold tabular-nums">{detail.data.downstream.businessesWithBooking ?? "Not known"}</dd></div>
     <div><dt>Estimated cost per qualified contact</dt><dd className="font-semibold tabular-nums">{estimate(detail.data.downstream.estimatedSearchCostPerPrimaryMicros)}</dd></div>
    </dl>
    <p className="text-xs">Checked {fmt(detail.data.downstream.observedAt)}. The estimate covers the search only.</p>
    {detail.data.downstream.blocked.length > 0 && <><p className="mt-3 font-medium">What is holding these back</p><ul className="list-disc pl-5">{detail.data.downstream.blocked.map((item:{code:string;label:string;businesses:number})=><li key={item.code}>{item.label}: {plural(item.businesses, "business", "businesses")}</li>)}</ul><p className="text-xs">A business can have more than one reason.</p></>}
   </>}
   <dl className="space-y-2">{['crawl','materialization','preparation','validation'].map(stage=><div key={stage}><dt className="font-medium">{STAGES[stage]}</dt><dd>{detail.data.downstream[stage].length?detail.data.downstream[stage].map((s:any)=>`${label(s.state)}: ${s.businesses??s.candidates??s.contacts??s.intents}${s.has_website===false?' (no website)':''}`).join('; '):'Nothing yet'}</dd></div>)}</dl><TechnicalDetails testId="run-usage-technical" label="Technical details" text={detail.data.usage.map((u:any)=>`${label(u.purpose)}: ${u.operations} requests, ${u.observed_quantity??'unknown'} ${u.unit??'units'} (${u.certainty}).`).join('\n')} /></>}
  {detail.data?.rows.map((r:any)=><p key={r.index} className="py-2">{r.raw?.name??`Row ${r.index+1}`}: {label(r.state)}{r.reason?` (${plainLabel(r.reason).toLowerCase()})`:''}{r.businessId&&<>. <DashboardLink className="inline-flex min-h-11 items-center underline" href={`/dashboard/businesses/${r.businessId}`}>Open business</DashboardLink></>}</p>)}
  {detail.data?.rows.length===0&&<p>No more results.</p>}
  <div className="flex gap-2"><Button variant="outline" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-25))}>Previous</Button><Button variant="outline" disabled={!detail.data||detail.data.rows.length<25||offset>=75} onClick={()=>setOffset(offset+25)}>Next</Button></div>
 </details>;
}
const REASONS:Record<string,string>={
 DISCOVERY_ACTIVE_V2_PROGRAM_COUNT:'There is no single active lead program',
 OUTSCRAPER_MONTHLY_BUDGET_PRICING_UNVERIFIED:'The current Outscraper price has not been confirmed',
 OUTSCRAPER_MONTHLY_BUDGET_LEGACY_UNRECONCILED:'Some earlier searches still have an unknown cost',
 provider_disabled:'Business search is turned off',
 deployment_identity_unverified:'This server is not set up to run searches',
};
/** Staff read a sentence; the exact code stays under Technical details for support. */
const reasonText=(reason:string|null|undefined)=>reason?REASONS[reason.split(':')[0]]??label(reason.split(':')[0]):'The reason was not recorded';
export default function ScheduledDiscoveryPanel(){
 const {user}=useAuth();const admin=user?.role==='admin';const cache=useQueryClient();
 const [filter,setFilter]=useUrlParam('discoveryFilter','',v=>v.length<=100?v:undefined);
 const [page,setPage]=useUrlParam('discoveryPage','1',v=>/^\d+$/.test(v)&&Number(v)>=1&&Number(v)<=1000?v:undefined);
 const read=useQuery<Data>({queryKey:[URL,filter,page],queryFn:async()=>(await apiRequest('GET',`${URL}?filter=${encodeURIComponent(filter)}&page=${page}`)).json(),refetchInterval:15_000});
 const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const [selected,setSelected]=useUrlParam('discoveryDefinition','',v=>/^[a-f0-9-]{36}$/.test(v)?v:undefined);
 const [settings,setSettings]=useState({enabled:false,monthlyBudgetUsd:50,dailyDispatchCount:1,repeatDays:30,timezone:'America/New_York'});
 const [settingsDirty,setSettingsDirty]=useState(false);
 const [coverage,setCoverage]=useState('');const [coverageRef,setCoverageRef]=useState('');
 const [slice,setSlice]=useState({areaType:'city',areaKey:'',query:'',resultLimit:100});
 const [reconcileOutcome,setReconcileOutcome]=useState('task');
 const [taskId,setTaskId]=useState('');const [evidence,setEvidence]=useState('');
 const keys=useMemo(()=>new Map<string,string>(),[]);
 const mutation=useMutation({mutationFn:async({method,path,body,paid=false}:{method:string;path:string;body:any;paid?:boolean})=>{
  let key=keys.get(path);if(paid&&!key){key=crypto.randomUUID();keys.set(path,key);}
  return (await apiRequest(method,URL+path,body,paid?{'Idempotency-Key':key!}:undefined)).json();
 },onSuccess:(result,variables)=>{
  setError('');if(variables.paid)keys.delete(variables.path);
  setNotice(result?.reused?'This search ran recently, so its saved results were used. Nothing was bought.':variables.paid?'Search saved. It runs only while business search is turned on.':variables.path.endsWith('/import')?'Import started from the saved results. No new search was bought.':'Saved.');
  if(variables.path==='/schedule')setSettingsDirty(false);
  if(variables.path.endsWith('/coverage')){setCoverage('');setCoverageRef('');}
  if(variables.path.endsWith('/reconcile')){setEvidence('');setTaskId('');}
  if(variables.body.areaType)setSlice({areaType:'city',areaKey:'',query:'',resultLimit:100});
  void cache.invalidateQueries({queryKey:[URL]});
 },onError:(e:Error)=>{setError(humanErrorMessage(e));setNotice('');}});
 const act=(path:string,body:any={},method='POST',paid=false)=>mutation.mutate({method,path,body,paid});
 useEffect(()=>{if(read.data&&!settingsDirty)setSettings({enabled:read.data.schedule.enabled,monthlyBudgetUsd:read.data.monthlyBudget.limitMicros/1000000,dailyDispatchCount:read.data.schedule.daily_dispatch_count,repeatDays:read.data.schedule.repeat_days,timezone:read.data.schedule.timezone});},[read.data,settingsDirty]);
 const d=read.data;const definition=d?.definitions.find(x=>x.id===selected);const runs=d?.runs.filter(r=>r.definition_id===selected)??[];
 const definitions=d?.definitions??[];
 const blockers=d?[!d.program&&reasonText(d.programReason),!d.provider.ready&&reasonText(d.provider.reason),!d.runtime.ready&&reasonText(d.runtime.reason),!(d.worker.selected&&d.worker.redisConfigured)&&'The background job that runs searches is off',(!d.monthlyBudget.pricingReady||d.monthlyBudget.unknownOperations>0)&&reasonText(d.monthlyBudget.pricingReason)].filter((x):x is string=>Boolean(x)):[];
 const [buying,setBuying]=useState(false);
 // A due time only means something while the schedule runs; otherwise it reads as if a paid search is about to start.
 const nextDue=(r:Definition)=>!d?.schedule.enabled||!r.enabled?'Not scheduled':`Next: ${fmt(r.next_due_at)}`;
 const purchaseBlock=!definition||!d?'Loading':!definition.enabled?'This search is paused. Turn it on first.':!d.monthlyBudget.canPurchaseMaps?`New searches are blocked. ${reasonText(d.monthlyBudget.pricingReason)}.`:(d.monthlyBudget.remainingMicros??0)<definition.result_limit*(d.monthlyBudget.mapsUnitPriceMicros??Infinity)?'This month’s budget does not have enough left for this search.':runs.some(r=>['queued','dispatching','pending','submission_unknown','results_retained','importing'].includes(r.state))?'An earlier run of this search is still open. Finish it first.':'';
 const columns:CrmDataColumn<Definition>[]=[
  {id:'query',label:'Search and area',render:r=><><button className="min-h-11 text-left font-medium underline" onClick={()=>setSelected(r.id)}>{r.query}</button><p className="text-xs text-muted-foreground">{areaLabel(r)}</p></>},
  {id:'state',label:'Status',render:r=><><Badge variant="outline">{r.enabled?label(r.last_state):'Paused'}</Badge>{r.saturated&&<p className="text-sm">More results than one search can return</p>}{r.covered_through&&<p className="text-xs">Already searched up to {fmt(r.covered_through)}</p>}</>},
  {id:'due',label:'Timing',render:r=><div className="text-xs space-y-1"><p>{nextDue(r)}</p><p>Last run: {fmt(r.last_attempt_at)}</p><p>Imported: {fmt(r.last_imported_at)}</p></div>},
  {id:'outcomes',label:'Results',render:r=><p className="text-sm">{r.totals?`${r.totals.newBusinesses} new businesses, ${r.totals.matchedBusinesses} already known, ${plural(r.totals.contacts,'contact')}`:r.preview?`Preview: ${r.preview.counts.wouldCreate} new, ${r.preview.counts.wouldMatch} already known, ${r.preview.counts.needsReview} to check`:'No results yet'}</p>},
 ];
 return <section className="rounded-lg border bg-card p-4 sm:p-6 space-y-5" aria-labelledby="scheduled-discovery-heading">
  <div className="flex flex-wrap justify-between gap-3"><div><h2 id="scheduled-discovery-heading" className="text-lg font-semibold">Scheduled business searches</h2><p className="text-sm text-muted-foreground">Finds new businesses on Google Maps through Outscraper. Each search costs money and counts against one monthly budget.</p></div><Button variant="outline" className="min-h-11" onClick={()=>void read.refetch()}>Refresh</Button></div>
  {read.isLoading&&<p role="status">Loading searches</p>}
  {read.isError&&<div role="alert" className="space-y-2 text-sm"><p>The searches could not be loaded. {humanErrorMessage(read.error)}</p><Button variant="outline" className="min-h-11" onClick={()=>void read.refetch()}>Try again</Button></div>}
  {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
  {d&&<>
   <div className="space-y-1 text-sm" data-testid="discovery-status">
    <p className="font-medium">{d.schedule.enabled?'The schedule is on.':'The schedule is off.'} {plural(d.dailyDispatches,'new search','new searches')} today.</p>
    {blockers.length>0&&<div role="alert"><p>No new search can run because:</p><ul className="list-disc pl-5">{blockers.map(reason=><li key={reason}>{reason}</li>)}</ul></div>}
   </div>
   <div role="status" className="rounded-lg border p-3 text-sm"><p className="font-medium">Outscraper budget for the whole CRM: ${(d.monthlyBudget.limitMicros/1000000).toFixed(2)} a month</p><p>${(d.monthlyBudget.committedMicros/1000000).toFixed(2)} spent or set aside this month</p>{!d.monthlyBudget.enrichmentPricingReady&&<p>Buying contact details from Outscraper is blocked until their price is confirmed.</p>}<p className="text-muted-foreground">This is the most the CRM could owe. The real charge is on the Outscraper invoice, and searches bought directly in Outscraper are not counted here.</p></div>
   <DiscoveryYieldComparison />
   {admin && <DiscoveryReceiptReview />}
   <details className="rounded-lg border px-3"><summary data-testid="discovery-schedule-settings" className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Schedule and budget settings</summary>
    {!admin&&<p className="text-sm">Only an admin can change these settings or buy a search.</p>}
    <form className="grid sm:grid-cols-2 gap-4 py-3" onSubmit={e=>{e.preventDefault();act('/schedule',settings,'PUT');}}>
     <label className="flex items-center gap-3 min-h-11 text-sm"><input type="checkbox" checked={settings.enabled} disabled={!admin} onChange={e=>{setSettingsDirty(true);setSettings({...settings,enabled:e.target.checked});}}/>Run new searches on a schedule</label>
     <label className="text-sm">Monthly Outscraper budget in dollars, up to 50<Input data-testid="input-outs-monthly-budget" type="number" min={0} max={50} step="0.01" value={settings.monthlyBudgetUsd} disabled={!admin} onChange={e=>{setSettingsDirty(true);setSettings({...settings,monthlyBudgetUsd:Number(e.target.value)});}}/></label>
     <label className="text-sm">New searches per day<Input type="number" min={1} max={1000} value={settings.dailyDispatchCount} disabled={!admin} onChange={e=>{setSettingsDirty(true);setSettings({...settings,dailyDispatchCount:Number(e.target.value)});}}/></label>
     <label className="text-sm">Days before the same search repeats<Input type="number" min={1} max={365} value={settings.repeatDays} disabled={!admin} onChange={e=>{setSettingsDirty(true);setSettings({...settings,repeatDays:Number(e.target.value)});}}/></label>
     <label className="text-sm">Time zone<Input value={settings.timezone} disabled={!admin} onChange={e=>{setSettingsDirty(true);setSettings({...settings,timezone:e.target.value});}}/></label>
     {admin&&<Button data-testid="save-discovery-schedule" disabled={mutation.isPending} type="submit">Save settings</Button>}
    </form>
   </details>
   {d.schedule.last_error&&<p role="status" className="text-sm">The last scheduled run did not finish. {reasonText(d.schedule.last_error)}.</p>}
   {!d.totalDefinitions&&!filter&&<div className="space-y-3"><p className="text-sm">No searches are set up yet.{d.program?"":" They can be added once a lead program is active."}</p>{admin&&<Button variant="outline" className="min-h-11" onClick={()=>act('/initialize')} disabled={mutation.isPending||!d.program}>Set up searches</Button>}</div>}
   {(d.totalDefinitions>0||!!filter)&&<>
   <label className="block text-sm">Find a search<Input className="mt-1 min-h-11" value={filter} onChange={e=>{setFilter(e.target.value);setPage('1');}} placeholder="Industry, area or search words"/></label>
   <CrmDataTable rows={definitions} columns={columns} mobileCard={r=><div className="p-3 space-y-2"><button onClick={()=>setSelected(r.id)} className="min-h-11 text-left font-semibold underline">{r.query}</button><p>{areaLabel(r)}</p><p>{r.enabled?label(r.last_state):'Paused'}. {nextDue(r)}</p>{r.saturated&&<p>More results than one search can return</p>}</div>}/>
   {!definitions.length&&<p role="status">No searches match. Try other words.</p>}
   <nav aria-label="Business search pages" className="flex flex-wrap items-center gap-3 text-sm"><p>{plural(d.totalDefinitions,'search','searches')}. Page {page} of {Math.max(1,Math.ceil(d.totalDefinitions/d.definitionPageSize))}</p><Button variant="outline" className="min-h-11" disabled={Number(page)<=1} onClick={()=>setPage(String(Number(page)-1))}>Previous</Button><Button variant="outline" className="min-h-11" disabled={Number(page)*d.definitionPageSize>=d.totalDefinitions} onClick={()=>setPage(String(Number(page)+1))}>Next</Button></nav>
   </>}
   <TechnicalDetails testId="discovery-technical" label="Technical details" text={[
    `Active program: ${d.programReason??'Ready'}`,`Outscraper: ${d.provider.reason??'Ready'}`,`Server: ${d.runtime.reason??'Ready'}`,
    `Background job: ${d.worker.selected?'selected':'not selected'}, queue ${d.worker.redisConfigured?'connected':'not connected'}, last ran ${fmt(d.worker.heartbeat)}`,
    `Email checks: ${d.downstreamReadiness.zeroBounce.ready?'ready':d.downstreamReadiness.zeroBounce.reason}. Moving checked emails forward: ${d.downstreamReadiness.validationPromotionEnabled?'on':'off'}`,
    ...d.legacyHolds.map(h=>`Older charge on hold: ${h.purpose}, ${h.operations} requests, ${h.units} units (${h.billing_state})`),
   ].join('\n')} />
  </>}
  <CrmDetailDrawer fullWidthMobile dirty={!!slice.areaKey||!!coverage||!!evidence} open={!!selected} onOpenChange={open=>{if(!open)setSelected('');}} title={definition?.query??'Business search'} description="Preview what a search finds, then decide whether to import it.">
   {!definition&&<p role="status">This search is no longer part of the active program.</p>}
   {definition&&<div className="space-y-5 text-sm">
    <p>{areaLabel(definition)}. Up to {definition.result_limit} results.</p>
    <p>A preview buys the results and saves them without adding anything to the CRM. You can import the same results later at no extra cost.</p>
    {admin&&<div className="space-y-2"><div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={mutation.isPending||!!purchaseBlock} onClick={()=>setBuying(true)}>Buy a preview</Button><Button variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={()=>act(`/definitions/${definition.id}`,{enabled:!definition.enabled},'PUT')}>{definition.enabled?'Pause this search':'Turn this search on'}</Button></div>{purchaseBlock&&<p className="text-muted-foreground">{purchaseBlock}</p>}</div>}
    <ConfirmDialog open={buying} title="Buy this preview?" description={`This can cost up to $${(definition.result_limit*(d?.monthlyBudget.mapsUnitPriceMicros??0)/1e6).toFixed(2)} from the monthly Outscraper budget. Nothing is added to the CRM until you import the results.`} confirmLabel="Buy preview" busy={mutation.isPending} onConfirm={()=>{setBuying(false);act(`/definitions/${definition.id}/preview`,{},'POST',true);}} onClose={()=>setBuying(false)}/>
    {admin&&<details><summary className="min-h-11 cursor-pointer">Search a smaller area, or mark an area as done</summary>
     <form className="space-y-3" onSubmit={e=>{e.preventDefault();act(`/definitions/${definition.id}`,slice,'PUT');}}>
      <label>Area type<select className="block min-h-11 w-full rounded-md border bg-background p-2" value={slice.areaType} onChange={e=>setSlice({...slice,areaType:e.target.value})}><option value="city">City</option><option value="zip">ZIP</option></select></label>
      <label className="block">City name or ZIP code<Input required value={slice.areaKey} onChange={e=>setSlice({...slice,areaKey:e.target.value})}/></label><label className="block">Search words<Input required value={slice.query} onChange={e=>setSlice({...slice,query:e.target.value})}/></label><label className="block">Most results to return<Input type="number" min={1} max={100} value={slice.resultLimit} onChange={e=>setSlice({...slice,resultLimit:Number(e.target.value)})}/></label><Button type="submit" disabled={mutation.isPending}>Add this search</Button>
     </form>
     <form className="mt-5 space-y-3" onSubmit={e=>{e.preventDefault();const parsed=new Date(coverage);if(Number.isNaN(parsed.getTime())){setError('Enter a valid date and time.');return;}act(`/definitions/${definition.id}/coverage`,{coveredThrough:parsed.toISOString(),reference:coverageRef});}}>
      <p>Mark this exact area as already searched so it is not bought again. Nothing is imported.</p><label className="block">Already searched up to<Input required type="datetime-local" value={coverage} onChange={e=>setCoverage(e.target.value)}/></label><label className="block">Where this is recorded (optional)<Input value={coverageRef} onChange={e=>setCoverageRef(e.target.value)}/></label><Button disabled={mutation.isPending} type="submit">Mark area as done</Button>
     </form>
    </details>}
    <h3 className="font-semibold">Recent runs</h3>{!runs.length&&<p>This search has not run yet.</p>}
    {runs.map(r=><article className="rounded-lg border p-3 space-y-2 break-words" key={r.id}>
     <p className="font-semibold">{label(r.state)}, {fmt(r.created_at)}</p>
     {r.last_error&&<p role="status">This run hit a problem. {reasonText(r.last_error)}.</p>}{r.saturated&&<p>There are more businesses than one search can return. Add smaller areas.</p>}
     <p>Estimated cost: {r.settled_cost_micros===null?'not known yet':`$${(Number(r.settled_cost_micros)/1e6).toFixed(2)}`}</p>
     {r.preview&&<p>Preview: {r.preview.counts.wouldCreate} new, {r.preview.counts.wouldMatch} already known, {r.preview.counts.needsReview} to check, {r.preview.counts.duplicates} duplicates, {r.preview.counts.outOfScope} outside the area, {r.preview.counts.unresolved} not identified, {r.preview.counts.invalid} not usable.</p>}
     {r.totals&&<p>Imported: {r.totals.newBusinesses} new businesses, {r.totals.matchedBusinesses} already known, {plural(r.totals.contacts,'contact')}. {plural(r.totals.excludedRows,'result')} left out.</p>}
     {r.import_id&&<DashboardLink className="underline inline-flex min-h-11 items-center" href={`/dashboard/lead-ops?tab=imports&importHistory=${r.import_id}`}>Open the import</DashboardLink>}
     <TechnicalDetails testId={`run-technical-${r.id}`} label="Technical details" text={[`Run ${r.id}, ${r.mode}`,`Outscraper task: ${r.provider_task_id??'not confirmed'}. Next check: ${fmt(r.next_poll_at)}. Results kept until ${fmt(r.results_expires_at)}`,`Units: ${r.provider_usage_quantity??'unknown'} ${r.provider_usage_unit??''}`,r.last_error&&`Error: ${r.last_error}`,`Results ${r.content_hash??'not saved'}, ${r.mapper_version??'no version'}, ${r.matching_policy??'no matching rule'}. Request ${r.operation_id??'not sent'}. Import ${r.import_execution_id??'none'}`].filter(Boolean).join('\n')} />
     {r.content_hash&&<RunEvidence id={r.id}/>}
     {admin&&r.content_hash&&(['preview_ready','results_retained','importing'].includes(r.state)||(r.state==='completed'&&r.totals?.importedRows===0))&&<Button disabled={mutation.isPending} onClick={()=>act(`/runs/${r.id}/import`)}>{r.state==='completed'?'Import again from saved results':'Import saved results'}</Button>}
     {admin&&r.state==='submission_unknown'&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();act(`/runs/${r.id}/reconcile`,{...(reconcileOutcome==='task'?{taskId}:{provenNotDispatched:true}),evidence});}}><p>The CRM is not sure this search was sent. Do not buy it again. Look it up in Outscraper, then record what you find.</p><label className="block">What did you find?<select className="block min-h-11 w-full rounded-md border bg-background p-2" value={reconcileOutcome} onChange={e=>setReconcileOutcome(e.target.value)}><option value="task">The search is in Outscraper</option><option value="not-dispatched">The search was never sent</option></select></label>{reconcileOutcome==='task'?<label className="block">Outscraper task number<Input required value={taskId} onChange={e=>setTaskId(e.target.value)}/></label>:<p>This run closes. The money stays set aside until the charge is checked. Nothing is bought.</p>}<label className="block">How you checked (at least 20 characters)<Input required minLength={20} value={evidence} onChange={e=>setEvidence(e.target.value)}/></label><Button type="submit" disabled={mutation.isPending}>{reconcileOutcome==='task'?'Link this search':'Close this run'}</Button></form>}
    </article>)}
   </div>}
  </CrmDetailDrawer>
 </section>;
}
