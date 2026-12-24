import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery,useCrmActorIdentity} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {readSaveProblem} from '@/lib/record-save-error';
import {recordChangeFields} from '@shared/record-change-fields';
import {plural} from '@shared/crm-format';
import {NO_REASON} from '@shared/trash-note';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {RecordEditDrawer} from './RecordEditDrawer';
import {RecordFieldPatch,patchIncomplete,type PatchFields} from './RecordFieldPatch';
type Kind='contact'|'deal'|'task'|'ticket';
type Row={id:number;label:string;eligible:boolean;reason:string|null;before:Record<string,unknown>;after:Record<string,unknown>};
type Run={runId:string;fingerprint:string;kind:Kind;action:string;matched:number;eligible:number;blocked:number;selectionKind:string;reason:string;excludedSucceeded:number[];results:Row[]};
type Result={succeeded:number;failed:number;results:Array<{id:number;label:string;status:string;reason?:string}>};
/** The list on screen, so "all" means that list: `label` says it in words and `total` is the count the person saw. */
export type BulkListFilter={label:string;total?:number;snapshot:{q:string;owner:string;contact?:Record<string,string|boolean>}};
const nouns:Record<Kind,[string,string]>={contact:['contact','contacts'],deal:['opportunity','opportunities'],task:['task','tasks'],ticket:['ticket','tickets']};
const maxRows=1000,firstRows=50;
/** Choose a change, review every row, then save. Each row is saved on its own, so one refusal never stops the rest, and the result
 * names every row that was not saved. The server keeps the exact reviewed rows; this browser keeps only the review's ID. */
export function BulkRecordImpactReview({kind,ids,open,onOpenChange,onChanged,listFilter,initialPatch,initialReason='',startWithList=false}:{kind:Kind;ids:number[];open:boolean;onOpenChange:(open:boolean)=>void;onChanged?:()=>void;listFilter?:BulkListFilter;initialPatch?:Record<string,string>;initialReason?:string;startWithList?:boolean}){
 const {user}=useAuth(),identity=useCrmActorIdentity(),storageKey='crm-record-review:'+identity+':'+kind,count=(n:number)=>plural(n,...nouns[kind]);
 const canFilter=kind==='deal'||kind==='contact';
 const [run,setRun]=useState<Run|null>(null),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[action,setAction]=useState('edit'),[allMatching,setAllMatching]=useState(false);
 const [q,setQ]=useState(''),[filterOwner,setFilterOwner]=useState(''),[pipeline,setPipeline]=useState('sales'),[patch,setPatch]=useState<Record<string,string>>({}),[reason,setReason]=useState(''),[ownerQuery,setOwnerQuery]=useState(''),[newOwner,setNewOwner]=useState(''),[companyQuery,setCompanyQuery]=useState(''),[companyId,setCompanyId]=useState(''),[showAll,setShowAll]=useState(false);
 const [restoreId,setRestoreId]=useState(''),[background,setBackground]=useState<{state:string;processed:number}|null>(null);
 const freezeCommand=useRef(crypto.randomUUID()),attemptCommand=useRef(crypto.randomUUID()),failedCommand=useRef(crypto.randomUUID()),generation=useRef(0);
 const fields=recordChangeFields[kind] as PatchFields;
 const selection=JSON.stringify([kind,ids,initialPatch,startWithList]);
 const draft=JSON.stringify([selection,action,allMatching,q,filterOwner,pipeline,patch,reason,newOwner,companyId,listFilter?.snapshot]);
 useEffect(()=>{freezeCommand.current=crypto.randomUUID()},[draft]);
 function fresh(){generation.current++;setBackground(null);setRun(null);setResult(null);setRestoreId('');setError('');setBusy(false);setShowAll(false);try{sessionStorage.removeItem(storageKey)}catch{/* private browsing */}freezeCommand.current=crypto.randomUUID()}
 useEffect(()=>{
  generation.current++;if(!open)return;
  setAction('edit');setAllMatching(canFilter&&(startWithList||!ids.length));setPatch(initialPatch??{});setReason(initialReason);setQ('');setFilterOwner('');setNewOwner('');setCompanyId('');setError('');setBusy(false);setRun(null);setResult(null);setBackground(null);setShowAll(false);
  // A new selection starts clean. Reopening without one returns to the last review, including one still running.
  let saved='';if(!ids.length&&!startWithList)try{saved=sessionStorage.getItem(storageKey)??''}catch{/* private browsing */}setRestoreId(saved);
 },[open,selection,identity]);
 const restore=useCrmQuery<Run&{execution:Result|null;background?:{state:string;processed:number}}>({queryKey:[`/api/records/bulk-review/${restoreId}`],enabled:open&&!!restoreId&&(!run||background?.state==='queued'),refetchInterval:background?.state==='queued'?2500:false,retry:false});
 useEffect(()=>{
  const saved=restore.data;if(!open||!saved||restore.isFetching||restore.isError||saved.runId!==restoreId||run&&background?.state!=='queued')return;
  if(saved.background?.state==='complete')refresh();
  setBackground(saved.background??null);setRun(saved);setResult(saved.execution);attemptCommand.current=crypto.randomUUID();failedCommand.current=crypto.randomUUID();
 },[restore.data,restore.isFetching,restore.isError,run,open]);
 const staff=useCrmQuery<Array<{id:string;name:string;email:string;role:string}>>({queryKey:['/api/records/staff',ownerQuery],enabled:open&&action==='reassign'&&!run,queryFn:async({signal})=>(await apiRequest('GET',`/api/records/staff?q=${encodeURIComponent(ownerQuery)}`,undefined,undefined,signal)).json()});
 const companies=useCrmQuery<{items:Array<{id:number;legalName:string;dba:string|null}>}>({queryKey:['/api/companies/search',companyQuery],enabled:open&&action==='unlink_company'&&!run,queryFn:async({signal})=>(await apiRequest('GET',`/api/companies/search?q=${encodeURIComponent(companyQuery)}`,undefined,undefined,signal)).json()});
 const refresh=()=>{void queryClient.invalidateQueries({predicate:query=>/^\/api\/(contacts|deals|tasks|tickets|companies|home|search)/.test(String(query.queryKey[0]))})};
 function retain(next:Run){setBackground(null);setRun(next);setResult(null);setShowAll(false);setRestoreId(next.runId);try{sessionStorage.setItem(storageKey,next.runId)}catch{/* private browsing */}attemptCommand.current=crypto.randomUUID();failedCommand.current=crypto.randomUUID()}
 async function request(path:string,body:Record<string,unknown>){return(await apiRequest('POST','/api/records/bulk-review/'+path,{...body,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion})).json()}
 async function perform(mode:'preview'|'confirm'|'failed'){
  if(!user||busy)return;const version=generation.current;setBusy(true);setError('');
  try{
   if(mode==='preview'){
    const snapshot=!allMatching?{q:'',owner:''}:listFilter?listFilter.snapshot:{q,owner:filterOwner,...(kind==='deal'?{pipeline}:{})};
    const next=await request('preview',{kind,action,ids:allMatching?[]:ids,allMatching,filterSnapshot:snapshot,patch:action==='edit'?patch:{},...(action==='reassign'?{newOwner}:{}),...(action==='unlink_company'?{companyId:Number(companyId)}:{}),reason:reason.trim()||NO_REASON,commandId:freezeCommand.current});
    if(version===generation.current)retain(next);
   }else if(mode==='failed'){const next=await request('failed',{runId:run!.runId,commandId:failedCommand.current});if(version===generation.current)retain(next)}
   else{
    const done=await request('confirm',{runId:run!.runId,fingerprint:run!.fingerprint,commandId:attemptCommand.current,confirmed:true});
    if(version!==generation.current)return;
    if(done.queued){setBackground({processed:0,state:'queued'});void restore.refetch();return}
    setResult(done);refresh();
   }
  }catch(e){if(version===generation.current)setError(readSaveProblem(e,'selection').message)}finally{if(version===generation.current)setBusy(false)}
 }
 const incomplete=action==='edit'?patchIncomplete(fields,patch):action==='reassign'?!newOwner:!(Number.isSafeInteger(Number(companyId))&&Number(companyId)>0);
 const shortNote=reason.trim().length>0&&reason.trim().length<10;
 const queued=background?.state==='queued',step=result?'result':run?'review':'choose';
 const label=(key:string)=>fields[key]?.label??({owner:'Owner',company:'Company'} as Record<string,string>)[key]??key,said=(value:unknown)=>value===null||value===undefined||value===''?'Empty':String(value);
 const rows=run?[...run.results].sort((a,b)=>Number(a.eligible)-Number(b.eligible)):[],shown=showAll?rows:rows.slice(0,firstRows);
 const close=(next:boolean)=>{if(!next&&result?.succeeded)onChanged?.();onOpenChange(next)};
 return <RecordEditDrawer wide open={open} onOpenChange={close} testId="shared-bulk-impact-pane"
  title={step==='choose'?`Edit ${allMatching?nouns[kind][1]:count(ids.length)}`:step==='review'?'Review changes':'Result'}
  description={step==='choose'?'Nothing is saved until you have reviewed every row.':undefined}
  dirty={step==='choose'&&(reason!==initialReason||action==='edit'&&JSON.stringify(patch)!==JSON.stringify(initialPatch??{}))} saving={busy} cancelTestId="cancel-record-change" cancelLabel={step==='result'||queued?'Close':'Cancel'}
  onSubmit={step==='choose'?()=>void perform('preview'):step==='review'&&!queued?()=>void perform('confirm'):undefined}
  submitLabel={step==='choose'?'Review':`Save ${count(run?.eligible??0)}`} submitTestId="confirm-record-change" submitDisabled={step==='choose'?incomplete||shortNote||(!allMatching&&!ids.length):!run?.eligible}
  extraActions={step==='review'&&!queued?<Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={fresh}>Back</Button>:result&&result.failed>0?<Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>void perform('failed')}>Review rows not saved</Button>:null}>
  {error&&<p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{error}</p>}
  {restore.isError&&!run&&<p role="alert" className="text-sm">Your last review has expired. <Button type="button" variant="outline" className="min-h-11" onClick={fresh}>Start again</Button></p>}
  {step==='choose'&&<>
   {canFilter&&!!ids.length&&listFilter&&<fieldset disabled={busy} className="space-y-1"><legend className="mb-1 text-sm font-medium">Which {nouns[kind][1]}</legend>
    {([[false,`The ${count(ids.length)} you ticked`],[true,`All ${listFilter.total===undefined?'':listFilter.total.toLocaleString('en-US')+' '}in this list: ${listFilter.label}`]] as const).map(([value,text])=><label key={String(value)} className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="bulk-scope" className="!min-h-0 h-4 w-4 shrink-0" checked={allMatching===value} onChange={()=>setAllMatching(value)}/><span className="min-w-0 break-words">{text}</span></label>)}</fieldset>}
   {allMatching&&(listFilter?!ids.length&&<p className="text-sm">{listFilter.total===undefined?'All':`All ${listFilter.total.toLocaleString('en-US')}`} {nouns[kind][1]} in this list: {listFilter.label}.</p>
    :<div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="bulk-impact-query">{kind==='contact'?'Name, company, email or phone contains':'Name, stage or number contains'}</Label><Input id="bulk-impact-query" maxLength={200} value={q} disabled={busy} onChange={e=>setQ(e.target.value)}/></div>
     <div className="space-y-1.5"><Label htmlFor="bulk-impact-filter-owner">Current owner email</Label><Input id="bulk-impact-filter-owner" maxLength={254} placeholder="All owners" value={filterOwner} disabled={busy} onChange={e=>setFilterOwner(e.target.value)}/></div>
     {kind==='deal'&&<div className="space-y-1.5"><Label htmlFor="bulk-impact-pipeline">Pipeline</Label><select id="bulk-impact-pipeline" className="h-11 w-full rounded-md border bg-background px-3 text-sm" disabled={busy} value={pipeline} onChange={e=>setPipeline(e.target.value)}><option value="sales">Sales</option><option value="onboarding">Onboarding</option><option value="partner_recruitment">Partner recruitment</option></select></div>}</div>)}
   {allMatching&&<p className="text-sm text-muted-foreground">Up to {maxRows.toLocaleString('en-US')} at a time. A longer list is refused, never cut short.</p>}
   <div className="space-y-1.5"><Label htmlFor="bulk-impact-action">What to change</Label><select id="bulk-impact-action" disabled={busy} className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={action} onChange={e=>setAction(e.target.value)}><option value="edit">Fields</option><option value="reassign">Owner</option>{kind==='contact'&&<option value="unlink_company">Remove a company link</option>}</select></div>
   {action==='edit'&&<RecordFieldPatch fields={fields} patch={patch} disabled={busy} onChange={setPatch}/>}
   {action==='reassign'&&<div className="space-y-1.5"><Label htmlFor="bulk-impact-staff-query">New owner</Label><Input id="bulk-impact-staff-query" placeholder="Search staff by name or email" value={ownerQuery} disabled={busy} onChange={e=>{setOwnerQuery(e.target.value);setNewOwner('')}}/><select aria-label="New owner" className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={newOwner} disabled={busy} onChange={e=>setNewOwner(e.target.value)}><option value="">Choose a person…</option>{staff.data?.filter(u=>!canFilter||u.role==='agent').map(u=><option key={u.id} value={u.id}>{u.name?`${u.name} (${u.email})`:u.email}</option>)}</select>{staff.isError&&<p role="alert" className="text-sm">Staff could not be loaded. <Button type="button" variant="outline" size="sm" onClick={()=>void staff.refetch()}>Try again</Button></p>}<p className="text-sm text-muted-foreground">Open tasks and tickets keep their own assignee.</p></div>}
   {action==='unlink_company'&&<div className="space-y-1.5"><Label htmlFor="bulk-impact-company-query">Company to unlink</Label><Input id="bulk-impact-company-query" placeholder="Search companies" disabled={busy} value={companyQuery} onChange={e=>setCompanyQuery(e.target.value)}/><select aria-label="Company to unlink" className="h-11 w-full rounded-md border bg-background px-3 text-sm" disabled={busy} value={companyId} onChange={e=>setCompanyId(e.target.value)}><option value="">Choose a company…</option>{companies.data?.items.map(c=><option key={c.id} value={c.id}>{c.legalName}{c.dba?` (${c.dba})`:''}</option>)}</select><p className="text-sm text-muted-foreground">The contact and the company both stay. Only the link between them is removed.</p></div>}
   <div className="space-y-1.5"><Label htmlFor="bulk-impact-reason">Note (optional)</Label><Textarea id="bulk-impact-reason" rows={2} maxLength={2000} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/><p className="text-sm text-muted-foreground">{shortNote?'Write at least 10 characters, or leave it empty.':'Saved in the history of every record you change.'}</p></div>
  </>}
  {step==='review'&&run&&<>
   <p className="text-sm font-medium">{count(run.eligible)} will change.{run.blocked>0&&` ${count(run.blocked)} will be skipped.`}</p>
   {run.excludedSucceeded.length>0&&<p className="text-sm text-muted-foreground">{count(run.excludedSucceeded.length)} already saved {run.excludedSucceeded.length===1?'is':'are'} not repeated.</p>}
   {queued&&<p role="status" className="text-sm">{background.processed} of {run.matched} done. This continues if you close the panel.</p>}
   {background?.state==='interrupted'&&<p role="alert" className="text-sm">Saving stopped after {background.processed} of {run.matched}. Save again to finish the rest.</p>}
   <ul className="divide-y text-sm">{shown.map(row=><li key={row.id} className="space-y-1 py-3"><p className="break-words font-medium">{row.label}</p>{row.reason?<p>Skipped: {row.reason}</p>:Object.keys(row.after).map(key=><p key={key} className="break-words"><span className="text-muted-foreground">{label(key)}: </span>{said(row.before[key])} → {said(row.after[key])}</p>)}</li>)}</ul>
   {rows.length>shown.length&&<Button type="button" variant="outline" className="min-h-11" onClick={()=>setShowAll(true)}>Show all {rows.length.toLocaleString('en-US')}</Button>}
  </>}
  {result&&<div role="status" className="space-y-3 text-sm" data-testid="bulk-result"><p className="font-medium">{count(result.succeeded)} saved.{result.failed>0?` ${count(result.failed)} not saved.`:''}</p>
   {result.failed>0&&<ul className="divide-y">{result.results.filter(row=>row.status!=='succeeded').map(row=><li key={row.id} className="py-3"><p className="break-words font-medium">{row.label}</p><p>{row.reason??'The server did not give a reason.'}</p></li>)}</ul>}
   {result.succeeded>0&&<details><summary className="flex min-h-11 cursor-pointer items-center">Saved ({result.succeeded})</summary><ul>{result.results.filter(row=>row.status==='succeeded').map(row=><li key={row.id} className="py-1">{row.label}</li>)}</ul></details>}</div>}
  {step!=='choose'&&!queued&&<Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={fresh}>Start another change</Button>}
 </RecordEditDrawer>;
}
