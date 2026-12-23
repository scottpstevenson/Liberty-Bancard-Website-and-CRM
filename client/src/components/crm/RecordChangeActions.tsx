import {BulkRecordImpactReview} from './BulkRecordImpactReview';
import {toast} from '@/hooks/use-toast';
import {Textarea} from '@/components/ui/textarea';
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {recordChangeFields,type RecordChangeKind} from '@shared/record-change-fields';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
type Preview={fingerprint:string;matched:number;eligible:number;blocked:number;policy:string;results:Array<{id:number;label:string;eligible:boolean;reason:string|null;before:Record<string,string|null>;after:Record<string,string>;owner:string|null;dependencies:Record<string,number>;dependencyDetails?:Array<{kind:string;id:number|string;label:string;status:string;blocking:boolean}>}>};
const protectedHints:Record<RecordChangeKind,string>={
 company:'Use Edit details for company fields. Contact roles and unlink controls remain on the contact; business identity and parent changes use their reviewed relationship panels. Restore an archived master before adding links.',
 location:'This controls local location visibility and address metadata. Commercial identity, classification and matching decisions retain their separate review controls. Archiving a location does not archive its contacts or company.',
 contact:'Contact identity and email changes use the protected contact editor. Reassignment uses the existing ownership handoff or bulk Assign controls; linked access is checked there.',
 deal:'Opportunity stages and owners use their existing transition and ownership review controls. A metadata edit cannot move a stage or transfer ownership.',
 task:'Assign and ownership review use the existing linked-record handoff controls. Native-linked work keeps its governed editing and propagation path.',
 ticket:'Assignment uses the existing service handoff controls and linked-contact ownership checks. No assignment changes are included in this metadata edit.',
 document:'Original evidence and analyst links are retained. Archive is reversible; restore returns the file to pending review.',
 campaign:'Only eligible unsent drafts can change here. Approval is cleared; activation and scheduled work use existing campaign controls.',
 sequence:'Sequence edits and retirement use the existing versioned controls. Restore returns to paused and resumes no enrollment or delivery.',
};
export function RecordChangeActions({kind,ids,onChanged,allowFilterSelection=false}:{kind:RecordChangeKind;ids:number[];allowFilterSelection?:boolean;onChanged?:()=>void}){
 const {user}=useAuth(),[open,setOpen]=useState(false),[advanced,setAdvanced]=useState(allowFilterSelection&&!ids.length),[field,setField]=useState(''),[value,setValue]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[error,setError]=useState(''),[receipt,setReceipt]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const command=useRef(crypto.randomUUID()),generation=useRef(0),selection=JSON.stringify([kind,[...ids].sort((a,b)=>a-b)]);
 useEffect(()=>{generation.current++;setOpen(false);setPreview(null);setAdvanced(allowFilterSelection&&!ids.length);setField('');setValue('');setReason('');setError('');setReceipt('');setBusy(false);command.current=crypto.randomUUID()},[selection]);
 useOperationsScopeReset(()=>{generation.current++;setOpen(false);setPreview(null);setValue('');setReason('');setError('');setReceipt('');setBusy(false)});
 const masterRetention=(kind==='company'||kind==='location')&&field==='retention';
 const fields=recordChangeFields[kind] as Record<string,{label:string;max?:number;options?:readonly string[]}>;const config=fields[field];
 function reset(){setPreview(null);setError('');command.current=crypto.randomUUID()}
 async function run(confirm=false){
  if(!user||!config)return;const version=generation.current;setBusy(true);setError('');
  try{const response=await apiRequest('POST',`/api/records/local-changes/${confirm?'confirm':'preview'}`,{kind,ids,patch:{[field]:value},...(masterRetention?{reason}:{}),expectedActorId:user.id,expectedAccountVersion:user.accountVersion,...(confirm?{fingerprint:preview!.fingerprint,commandId:command.current,confirmed:true}:{})});const result=await response.json();if(version!==generation.current)return;
   if(confirm){setReceipt(`${result.changed} records changed locally. All selected records committed together.`);setPreview(null);setOpen(false);toast({title:`Updated ${result.changed} ${kind} records locally`,description:'All selected changes committed together. Linked records and recorded messages are retained.'});onChanged?.();await queryClient.invalidateQueries({predicate:q=>/^\/api\/(contacts|deals|tasks|tickets|records|companies|merchant-documents|documents|home|search)/.test(String(q.queryKey[0]))})}else{setPreview(result);command.current=crypto.randomUUID()}
  }catch(e){if(version===generation.current)setError(e instanceof Error?e.message:'Change unavailable. Retry keeps this command identity.')}finally{if(version===generation.current)setBusy(false)}
 }
 const supportsBulk=['contact','deal','task','ticket'].includes(kind)&&['admin','manager'].includes(user?.role??'');
 const allowed=['contact','deal','task','ticket'].includes(kind)||['admin','manager'].includes(user?.role??'');
 if(!allowed)return <span className="text-xs text-muted-foreground">An authorized manager can edit or archive this retained record.</span>;
 return <><Button variant="outline" size="sm" disabled={(!ids.length&&!(allowFilterSelection&&supportsBulk))||ids.length>200||busy} onClick={()=>setOpen(true)}>{allowFilterSelection?'Review bulk changes':ids.length===1?'Edit record':'Edit selected fields'}</Button>{receipt&&<p role="status" className="text-sm">{receipt}</p>}<Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v)}}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Review {kind} changes</DialogTitle><DialogDescription>{ids.length} exact selected records. Up to 200 per change. Clear selection to choose another set.</DialogDescription></DialogHeader><p className="text-sm text-muted-foreground">{protectedHints[kind]}</p>
 {supportsBulk&&<Button variant="outline" disabled={busy} onClick={()=>{setAdvanced(v=>!v);setError('')}}>{advanced?'Atomic field editor':'Frozen bulk, ownership and unlink'}</Button>}
 {advanced&&supportsBulk?<BulkRecordImpactReview kind={kind as 'contact'|'deal'|'task'|'ticket'} ids={ids} onDone={()=>{setOpen(false);onChanged?.()}}/>:<>
 <Label htmlFor="local-change-field">Field to change</Label><select id="local-change-field" disabled={busy} className="rounded border p-2 bg-background" value={field} onChange={e=>{setField(e.target.value);setValue('');reset()}}><option value="">Choose a field…</option>{Object.entries(fields).map(([key,f])=><option key={key} value={key}>{f.label}</option>)}</select>
 {config&&<><Label htmlFor="local-change-value">New {config.label.toLowerCase()}</Label>{config.options?<select id="local-change-value" className="rounded border p-2 bg-background" value={value} disabled={busy} onChange={e=>{setValue(e.target.value);reset()}}><option value="">Choose a value…</option>{config.options.map(v=><option key={v} value={v}>{v}</option>)}</select>:config.max&&config.max>1000?<Textarea id="local-change-value" maxLength={config.max} value={value} disabled={busy} onChange={e=>{setValue(e.target.value);reset()}}/>:<Input id="local-change-value" maxLength={config.max} value={value} disabled={busy} onChange={e=>{setValue(e.target.value);reset()}}/>}</>}
 {masterRetention&&<><Label htmlFor="master-retention-reason">Reason for local archive or restore</Label><Textarea id="master-retention-reason" value={reason} minLength={10} maxLength={2000} disabled={busy} onChange={e=>{setReason(e.target.value);reset()}}/><p className="text-sm text-muted-foreground">Local CRM archive preserves relationships and history. Resolve named scheduled or open targets through their current controls. Restore does not resume work or grant access.</p></>}
 <Button variant="outline" disabled={busy||!config||(!!config.options&&!value)||(masterRetention&&reason.trim().length<10)} onClick={()=>void run()}>Calculate impact preview</Button>
 {preview&&<div className="space-y-3 text-sm"><p>{preview.matched} matched · {preview.eligible} eligible · {preview.blocked} blocked</p><p>{preview.policy}</p><ul className="divide-y">{preview.results.map(r=><li key={r.id} className="py-2"><p className="font-medium">{r.label} · #{r.id}</p>{r.reason?<p>{r.reason}</p>:<><p>{fields[field]?.label}: {String(r.before[field]??'Not supplied')} → {r.after[field]}</p><p>Owner retained: {r.owner??'Unassigned'}</p><p>{Object.entries(r.dependencies).map(([key,n])=>`${key.replaceAll('_',' ')}: ${n}`).join(' · ')||'No dependent work is changed by this metadata edit.'}</p></>}{r.dependencyDetails&&<details className="py-2"><summary className="cursor-pointer">Named retained relationships and scheduled targets ({r.dependencyDetails.length})</summary><ul>{r.dependencyDetails.map(d=><li key={d.kind+':'+d.id} className="py-1">{d.label} · {d.kind.replaceAll('_',' ')} #{d.id} · {d.status} · {d.blocking?'Resolve through existing authority before archive':'Retained unchanged'}</li>)}</ul></details>}</li>)}</ul><p>Linked records and recorded messages are retained. Ownership and delivery actions use their dedicated review controls.</p><Button disabled={busy||!!preview.blocked||(masterRetention&&reason.trim().length<10)} onClick={()=>void run(true)}>Confirm all selected changes</Button></div>}
 </>}
 {error&&<p role="alert">{error}</p>}<Button variant="ghost" disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button></DialogContent></Dialog></>;
}
