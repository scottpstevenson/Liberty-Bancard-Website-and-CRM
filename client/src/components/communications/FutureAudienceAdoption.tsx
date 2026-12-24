import {Link} from 'wouter';
import {useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {formatBusinessDateTime} from '@shared/crm-format';
import {humanErrorMessage} from '@/lib/api-error';
import {plainLabel} from '@/lib/plain-label';
interface FutureAdoption {releaseStatus?:{state:string;recipients:number};id:string;contentHash:string;reviewCurrent:boolean;adoptionState?:string;adoptionVersion?:number;adoptionExpiresAt?:string;}
export function FutureAudienceAdoption({revision,onSaved}:{revision:FutureAdoption;onSaved:()=>Promise<unknown>}){
 const [confirmed,setConfirmed]=useState(false),[offset,setOffset]=useState(0),[snapshot,setSnapshot]=useState<{snapshotHash:string;size:number}|null>(null);
 const [prepared,setPrepared]=useState<Array<{contactId:number;preparationState?:string;reasonCode?:string;blocked?:boolean}>|null>(null),commands=useRef(new Map<string,string>());
 const base={revisionId:revision.id,expectedContentHash:revision.contentHash,expectedVersion:revision.adoptionVersion??0};
 const command=useMutation({mutationFn:async(operation:'adopt'|'rollback'|'prepare'|'release-preview'|'release-exact')=>{
  const common=operation==='adopt'||operation==='rollback';
  const fields=common?{...base,operation,confirm:operation==='adopt'?'ADOPT EXACT AUDIENCE HELD':'ROLL BACK UNRELEASED ADOPTION'}:operation==='prepare'?{...base,offset,limit:25}:{...base,expiresInHours:24,...(operation==='release-exact'?{snapshotHash:snapshot!.snapshotHash,confirm:'RELEASE EXACT AUDIENCE'}:{})};
  const key=JSON.stringify({operation,...fields});let id=commands.current.get(key);if(!id){id=crypto.randomUUID();commands.current.set(key,id);}
  const result=await(await apiRequest('POST','/api/communications/future-revisions/'+(common?'adoption':operation),{...fields,...(common||operation==='release-exact'?{commandId:id}:{})})).json();
  if(operation==='prepare'){setPrepared(result.results);setOffset(result.nextOffset??0);}
  if(operation==='release-preview')setSnapshot({snapshotHash:result.snapshotHash,size:result.size});else setSnapshot(null);
  await onSaved();return result;
 }});
 const held=revision.adoptionState==='adopted_held';
 return <section aria-label="Audience for this revision" className="space-y-2 border-t pt-3">
  <p className="text-sm">Audience: {revision.adoptionState==='adopted_held'?'selected, on hold':revision.adoptionState?plainLabel(revision.adoptionState).toLowerCase():'not selected'}{revision.adoptionExpiresAt?'. The review expires '+formatBusinessDateTime(revision.adoptionExpiresAt):''}</p>
  <p className="text-sm">Release: {revision.releaseStatus?`${plainLabel(revision.releaseStatus.state).toLowerCase()}, ${revision.releaseStatus.recipients} recipients`:'none recorded'}.</p>
  <p className="text-xs text-muted-foreground">Selecting the audience keeps everyone on hold. Contacts already in a sequence stay on their current package. Each contact is checked again when prepared, and releasing does not turn sending on.</p>
  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have checked this audience and the action below</label>
  {!revision.adoptionState&&<Button className="min-h-11" disabled={!confirmed||!revision.reviewCurrent||command.isPending} onClick={()=>command.mutate('adopt')}>Select audience, keep on hold</Button>}
  {held&&<div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('prepare')}>Prepare the next 25</Button>
   <Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('release-preview')}>Preview release</Button>
   <Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('rollback')}>Undo audience selection</Button></div>}
  {prepared!==null&&<ul className="max-h-48 overflow-auto divide-y text-sm" aria-label="Recipient preparation results">{prepared.map(item=><li key={item.contactId} className="py-2"><Link className="underline" href={'/dashboard/contacts/'+item.contactId}>Contact {item.contactId}</Link> · {plainLabel(item.preparationState??(item.blocked?'held':'prepared'))}{item.reasonCode&&': '+plainLabel(item.reasonCode).toLowerCase()}</li>)}</ul>}
  {snapshot&&<div className="space-y-2"><p className="text-sm">{snapshot.size} prepared recipients are ready. Each one is checked again at release.</p><Button className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('release-exact')}>Release these recipients</Button></div>}
  {command.data?.release&&<p role="status" className="text-sm">Release recorded for {command.data.release.enrollmentIds.length} recipients. Sending still follows the sending pause and limits.</p>}
  {command.isError&&<p role="alert" className="text-sm text-destructive">{humanErrorMessage(command.error)}</p>}
 </section>;
}
