import {useAuth} from '@/hooks/use-auth';
import {useRef,useState} from 'react';
import {apiRequest} from '@/lib/queryClient';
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
   else{setReceipt(`${r.changed} relationship links ${action==='apply'?'created':'archived'}. ${action==='apply'?'Receipt: '+r.commandId:''}`);if(action==='apply')setRollbackId(r.commandId);setPreview(null);setSelected([]);onChanged()}
  }catch(e){setError(e instanceof Error?e.message:'Migration unavailable. Retry keeps the command identity.')}finally{setBusy(false)}
 }
 return <details key={companyId}><summary className="cursor-pointer py-2 font-medium text-sm">Dry run and migrate reviewed proposals</summary><p className="text-sm text-muted-foreground">Select cited proposals after human review. No name, email or domain matching. The batch is atomic; an interrupted response can be retried safely.</p>
 <ul>{reviews.filter(r=>r.status==='pending').map(r=><li key={r.id} className="py-2"><label className="text-sm flex gap-2"><input type="checkbox" checked={selected.includes(r.id)} disabled={busy} onChange={e=>{setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id));reset()}}/>Business #{r.businessId} · Review #{r.id} · {r.reason}</label></li>)}</ul>
 <Label htmlFor="migration-relationship">Verified relationship for selected proposals</Label><select id="migration-relationship" className="w-full border rounded p-2 bg-background" disabled={busy} value={relationship} onChange={e=>{setRelationship(e.target.value);reset()}}><option value="location">Location</option><option value="legal_entity">Legal entity</option><option value="dba">DBA</option></select>
 <Label htmlFor="migration-reason">Evidence and reason</Label><Input id="migration-reason" value={reason} disabled={busy} maxLength={2000} onChange={e=>{setReason(e.target.value);reset();rollback.current=crypto.randomUUID()}}/>
 <Button className="my-2" size="sm" variant="outline" disabled={busy||!items.length} onClick={()=>void run('preview')}>Run dry run</Button>
 {preview&&<div className="rounded border p-3 text-sm"><p>{preview.matched} matched · {preview.eligible} eligible · {preview.blocked} blocked</p><p>{preview.policy}</p><ul>{preview.results.map(r=><li key={r.reviewId}>Company #{r.companyId} → Business #{r.businessId} · {r.sourceKind}:{r.sourceId} · {r.reason??'Eligible'}</li>)}</ul><Button disabled={busy||!!preview.blocked||reason.trim().length<10} onClick={()=>void run('apply')}>Confirm reviewed migration</Button></div>}
 <Label htmlFor="migration-rollback">Own migration receipt to roll back</Label><Input id="migration-rollback" value={rollbackId} disabled={busy} placeholder="Migration command UUID" onChange={e=>{setRollbackId(e.target.value);rollback.current=crypto.randomUUID()}}/><Button size="sm" variant="outline" className="my-2" disabled={busy||!/^[0-9a-f-]{36}$/i.test(rollbackId)||reason.trim().length<10} onClick={()=>void run('rollback')}>Confirm rollback of exact created links</Button><p className="text-xs text-muted-foreground">Rollback archives only this receipt’s unchanged links. Later company edits and all MIDs, balances, files and history are preserved. Changed links require individual review.</p>
 {receipt&&<p role="status">{receipt}</p>}{error&&<p role="alert">{error}</p>}</details>;
}
