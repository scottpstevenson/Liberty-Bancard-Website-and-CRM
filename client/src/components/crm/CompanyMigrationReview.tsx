import {useAuth} from '@/hooks/use-auth';
import {useRef,useState} from 'react';
import {apiRequest} from '@/lib/queryClient';
import {readSaveProblem} from '@/lib/record-save-error';
import {plural} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
type Review={id:number;businessId:number;status:string;reason:string;version:number};
type Preview={fingerprint:string;matched:number;eligible:number;blocked:number;policy:string;results:Array<{reviewId:number;businessId:number;companyId:number;sourceKind:string;sourceId:string;reason:string|null}>};
export function CompanyMigrationReview({companyId,reviews,onChanged}:{companyId:number;reviews:Review[];onChanged:()=>void}){
 const {user}=useAuth();
 const [selected,setSelected]=useState<number[]>([]),[relationship,setRelationship]=useState('location'),[reason,setReason]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[receipt,setReceipt]=useState(''),[rollbackId,setRollbackId]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const command=useRef(crypto.randomUUID()),rollback=useRef(crypto.randomUUID());
 const items=reviews.filter(r=>selected.includes(r.id)&&r.status==='pending').map(r=>({reviewId:r.id,expectedVersion:r.version,relationship}));
 function reset(){setPreview(null);command.current=crypto.randomUUID()}
 async function run(action:'preview'|'apply'|'rollback'){
  setBusy(true);setError('');try{
   const body=action==='preview'?{items}:action==='apply'?{items,fingerprint:preview!.fingerprint,reason,confirmed:true,commandId:command.current}:{migrationCommandId:rollbackId,reason,confirmed:true,commandId:rollback.current};
   const r=await(await apiRequest('POST',`/api/records/company-migration/${action}`,{...body,expectedActorId:user?.id,expectedAccountVersion:user?.accountVersion})).json();
   if(action==='preview'){setPreview(r);command.current=crypto.randomUUID()}
   else{setReceipt(`${plural(r.changed,'link')} ${action==='apply'?'saved':'removed'}.${action==='apply'?' Receipt: '+r.commandId:''}`);if(action==='apply')setRollbackId(r.commandId);setPreview(null);setSelected([]);onChanged()}
  }catch(e){setError(readSaveProblem(e,'link').message)}finally{setBusy(false)}
 }
 return <details key={companyId}><summary className="cursor-pointer py-2 font-medium text-sm">Accept several proposed links at once</summary><p className="text-sm text-muted-foreground">Choose links you have checked yourself. Either all of them are saved or none are.</p>
 <ul>{reviews.filter(r=>r.status==='pending').map(r=><li key={r.id} className="py-2"><label className="text-sm flex gap-2"><input type="checkbox" checked={selected.includes(r.id)} disabled={busy} onChange={e=>{setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id));reset()}}/>{r.reason}</label></li>)}</ul>
 <Label htmlFor="migration-relationship">Relationship for the chosen links</Label><select id="migration-relationship" className="w-full border rounded p-2 bg-background" disabled={busy} value={relationship} onChange={e=>{setRelationship(e.target.value);reset()}}><option value="location">Location</option><option value="legal_entity">Legal entity</option><option value="dba">DBA</option></select>
 <Label htmlFor="migration-reason">How you know</Label><Input id="migration-reason" value={reason} disabled={busy} maxLength={2000} onChange={e=>{setReason(e.target.value);reset();rollback.current=crypto.randomUUID()}}/>
 <Button className="my-2" size="sm" variant="outline" disabled={busy||!items.length} onClick={()=>void run('preview')}>Check these links</Button>
 {preview&&<div className="rounded border p-3 text-sm"><p>{preview.eligible} of {preview.matched} can be saved</p><p>{preview.policy}</p><ul>{preview.results.map(r=><li key={r.reviewId}>{reviews.find(review=>review.id===r.reviewId)?.reason??'Proposed link'}: {r.reason??'ready'}</li>)}</ul><Button disabled={busy||!!preview.blocked||reason.trim().length<10} onClick={()=>void run('apply')}>Save links</Button></div>}
 <Label htmlFor="migration-rollback">Undo a batch you saved</Label><Input id="migration-rollback" value={rollbackId} disabled={busy} placeholder="Receipt from that batch" onChange={e=>{setRollbackId(e.target.value);rollback.current=crypto.randomUUID()}}/><Button size="sm" variant="outline" className="my-2" disabled={busy||!/^[0-9a-f-]{36}$/i.test(rollbackId)||reason.trim().length<10} onClick={()=>void run('rollback')}>Undo this batch</Button><p className="text-xs text-muted-foreground">Undo removes only the links from that batch that nobody has changed since. Everything else stays.</p>
 {receipt&&<p role="status">{receipt}</p>}{error&&<p role="alert">{error}</p>}</details>;
}
