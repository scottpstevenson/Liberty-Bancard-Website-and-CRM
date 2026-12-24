import {Link} from 'wouter';
import {useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {getApiErrorMessage} from '@/lib/ghlTruth';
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
 return <section aria-label="Exact future audience adoption" className="space-y-2 border-t pt-3">
  <p className="text-sm">Future audience: {revision.adoptionState==='adopted_held'?'Selected; waiting for release':revision.adoptionState?.replaceAll('_',' ')??'Not selected'}{revision.adoptionExpiresAt?' · Review expires '+new Date(revision.adoptionExpiresAt).toLocaleString():''}</p>
  <p className="text-sm">Recorded release: {revision.releaseStatus?.state??'Not observed'} · {revision.releaseStatus?.recipients??'Unknown'} recipients. This observation does not authorize another release.</p>
  <p className="text-xs text-muted-foreground">Adoption selects the reviewed identities for this immutable revision and keeps them held. Existing journeys retain their package. Preparation rechecks policy. Exact release uses the existing authority and does not lift sending gates.</p>
  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirm the selected exact audience and the action below</label>
  {!revision.adoptionState&&<Button className="min-h-11" disabled={!confirmed||!revision.reviewCurrent||command.isPending} onClick={()=>command.mutate('adopt')}>Adopt exact audience, held</Button>}
  {held&&<div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('prepare')}>Prepare next 25 reviewed recipients</Button>
   <Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('release-preview')}>Preview complete exact release</Button>
   <Button variant="outline" className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('rollback')}>Roll back unreleased adoption</Button></div>}
  {prepared!==null&&<ul className="max-h-48 overflow-auto divide-y text-sm" aria-label="Recipient preparation results">{prepared.map(item=><li key={item.contactId} className="py-2"><Link className="underline" href={'/dashboard/contacts/'+item.contactId}>Contact {item.contactId}</Link> · {(item.preparationState??(item.blocked?'Held':'Prepared')).replaceAll('_',' ')}{item.reasonCode&&' · '+item.reasonCode.replaceAll('_',' ')}</li>)}</ul>}
  {snapshot&&<div className="space-y-2"><p className="text-sm">{snapshot.size} exact prepared recipients qualified at preview. Every recipient is checked again by the release owner.</p><Button className="min-h-11" disabled={!confirmed||command.isPending} onClick={()=>command.mutate('release-exact')}>Release these exact held recipients</Button></div>}
  {command.data?.release&&<p role="status" className="text-sm">Exact release recorded for {command.data.release.enrollmentIds.length} reviewed recipients. Sending remains subject to the runtime gates.</p>}
  {command.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(command.error,'Action could not be confirmed. Refresh this revision; sending remains gated.')}</p>}
 </section>;
}
