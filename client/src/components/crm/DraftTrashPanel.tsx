import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {useEffect,useRef,useState} from 'react';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {Button} from '@/components/ui/button';
import {NO_REASON} from '@shared/trash-note';
interface Draft {id:number;name:string;status:string;reason?:string;}
interface Impact {kind:string;id:number;name:string;operation:string;eligible:boolean;reasons:string[];dependencies:Record<string,number>;fingerprint:string;}
/** Self-contained mount for the coordinator. No provider or purge control exists. */
export function DraftTrashPanel({initialState='trashed',focusDraft}:{focusDraft?:Draft&{kind:string};initialState?:'available'|'trashed'}={}){
 const cache=useQueryClient(),command=useRef<{payload:string;id:string}|null>(null);
 const [kind,setKind]=useState(focusDraft?.kind??'campaign'),[state,setState]=useState<string>(initialState),[after,setAfter]=useState(0),[selected,setSelected]=useState<Draft|null>(focusDraft??null),[impact,setImpact]=useState<Impact|null>(null),[receipt,setReceipt]=useState('');
 const query=useCrmQuery<{items:Draft[];nextCursor:number|null}>({enabled:!focusDraft,queryKey:['/api/communications/draft-trash',kind,state,after],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/draft-trash?'+new URLSearchParams({kind,state,after:String(after)}),undefined,undefined,signal)).json()});
 const intent={kind,id:selected?.id,operation:state==='trashed'?'restore':'trash',reason:NO_REASON};
 const intentKey=JSON.stringify(intent),currentIntent=useRef(intentKey);currentIntent.current=intentKey;
 const preview=useMutation({mutationFn:async()=>({key:intentKey,data:await(await apiRequest('POST','/api/communications/draft-trash/preview',intent)).json() as Impact}),onSuccess:result=>{if(result.key!==currentIntent.current)return;setImpact(result.data);}});
 const commit=useMutation({mutationFn:async()=>{
  const payload={...intent,fingerprint:impact!.fingerprint,confirmed:true};const serialized=JSON.stringify(payload);
  if(command.current?.payload!==serialized)command.current={payload:serialized,id:crypto.randomUUID()};
  return(await apiRequest('POST','/api/communications/draft-trash/confirm',{...payload,commandId:command.current.id})).json();
 },onSuccess:async data=>{setReceipt(`${selected?.name}: ${data.state==='trashed'?'Moved to Trash.':'Restored for review.'} No work resumed.`);setSelected(null);setImpact(null);await cache.invalidateQueries();}});
 // Choosing a draft runs the check, so one confirmation is left.
 useEffect(()=>{if(selected)preview.mutate()},[selected,state]);
 const reset=()=>{setSelected(null);setImpact(null);setReceipt('');setAfter(0);preview.reset();commit.reset();};
 return <section aria-label="Campaign and sequence draft Trash" className="space-y-3">
  {!focusDraft&&<><h2 className="font-semibold">Campaign and sequence drafts in Trash</h2><p className="text-sm text-muted-foreground">A restored campaign comes back as a draft and a restored sequence comes back paused. Old approvals and schedules do not resume. Anything already sent or released cannot be deleted here.</p>
  <div className="flex flex-wrap gap-3 text-sm font-medium"><label>Type <select disabled={commit.isPending||preview.isPending} className="mt-1 block h-11 rounded-md border bg-background px-3 text-base font-normal md:text-sm" value={kind} onChange={e=>{reset();setKind(e.target.value);if(e.target.value==='campaign_step')setState('trashed')}}><option value="campaign">Campaigns</option><option value="sequence">Sequences</option><option value="campaign_step">Removed campaign steps</option></select></label><label>Show <select disabled={kind==='campaign_step'||commit.isPending||preview.isPending} className="mt-1 block h-11 rounded-md border bg-background px-3 text-base font-normal md:text-sm" value={state} onChange={e=>{reset();setState(e.target.value)}}><option value="available">Drafts you can delete</option><option value="trashed">In Trash</option></select></label></div>
  {query.isLoading?<p role="status">Loading drafts…</p>:query.isError?<p role="alert">We could not load the drafts. <Button variant="outline" onClick={()=>void query.refetch()}>Try again</Button></p>:<><ul className="divide-y">{query.data?.items.map(r=><li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm"><span className="mr-auto min-w-0 break-words"><span className="block font-semibold">{r.name}</span><span className="text-muted-foreground">It was {r.status.replace(/_/g," ")}.</span></span><Button variant="outline" disabled={commit.isPending} onClick={()=>{setSelected(r);setImpact(null);setReceipt('');preview.reset();commit.reset();}}>{state==='trashed'?'Review restore':'Review Delete to Trash'} <span className="sr-only">{r.name}</span></Button>{state==="trashed"&&<PermanentDelete kind={kind} id={r.id} onChanged={()=>void query.refetch()}/>}</li>)}</ul>{query.data?.items.length===0&&<p>There are no drafts here.</p>}{(after>0||!!query.data?.nextCursor)&&<div className="flex gap-2"><Button variant="ghost" disabled={!after||commit.isPending} onClick={()=>{reset();setAfter(0)}}>First page</Button><Button variant="outline" disabled={!query.data?.nextCursor||commit.isPending} onClick={()=>{setSelected(null);setImpact(null);setAfter(query.data!.nextCursor!)}}>Next page</Button></div>}</>}
  </>}
  {selected&&<section aria-label="Draft Trash impact review" className="space-y-3 border-t pt-3"><h3 className="font-semibold">{state==='trashed'?'Restore':'Delete to Trash'}: {selected.name}</h3>{preview.isPending&&<p role="status">Checking what is linked…</p>}{preview.isError&&<Button variant="outline" onClick={()=>preview.mutate()}>Check again</Button>}
   {impact&&<><p>{impact.eligible?'This draft can be changed.':'This draft cannot be changed.'}</p><ul>{impact.reasons.map(r=><li key={r}>{r}</li>)}</ul><ul>{Object.entries(impact.dependencies).map(([k,n])=><li key={k}>{k.replace(/_/g," ")}: {n} kept</li>)}</ul><p className="text-sm">Linked records are kept and nothing is sent. Restoring does not restart anything scheduled.</p><Button disabled={!impact.eligible||commit.isPending} onClick={()=>commit.mutate()}>{commit.isPending?'Confirming…':state==='trashed'?'Restore for review':'Delete to Trash'}</Button></>}
   {(preview.isError||commit.isError)&&<p role="alert">{getApiErrorMessage(commit.error??preview.error,'We could not confirm the change. Check again; it will not run twice.')}</p>}
  </section>}
  {receipt&&<p role="status">{receipt}</p>}
 </section>;
}
