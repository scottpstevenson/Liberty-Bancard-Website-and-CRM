import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {useRef,useState} from 'react';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
interface Draft {id:number;name:string;status:string;reason?:string;}
interface Impact {kind:string;id:number;name:string;operation:string;eligible:boolean;reasons:string[];dependencies:Record<string,number>;fingerprint:string;}
/** Self-contained mount for the coordinator. No provider or purge control exists. */
export function DraftTrashPanel({initialState='trashed',focusDraft}:{focusDraft?:Draft&{kind:string};initialState?:'available'|'trashed'}={}){
 const cache=useQueryClient(),command=useRef<{payload:string;id:string}|null>(null);
 const [kind,setKind]=useState(focusDraft?.kind??'campaign'),[state,setState]=useState<string>(initialState),[after,setAfter]=useState(0),[selected,setSelected]=useState<Draft|null>(focusDraft??null),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[impact,setImpact]=useState<Impact|null>(null),[receipt,setReceipt]=useState('');
 const query=useCrmQuery<{items:Draft[];nextCursor:number|null}>({enabled:!focusDraft,queryKey:['/api/communications/draft-trash',kind,state,after],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/draft-trash?'+new URLSearchParams({kind,state,after:String(after)}),undefined,undefined,signal)).json()});
 const intent={kind,id:selected?.id,operation:state==='trashed'?'restore':'trash',reason:reason.trim()};
 const intentKey=JSON.stringify(intent),currentIntent=useRef(intentKey);currentIntent.current=intentKey;
 const preview=useMutation({mutationFn:async()=>({key:intentKey,data:await(await apiRequest('POST','/api/communications/draft-trash/preview',intent)).json() as Impact}),onSuccess:result=>{if(result.key!==currentIntent.current)return;setImpact(result.data);setConfirmed(false);}});
 const commit=useMutation({mutationFn:async()=>{
  const payload={...intent,fingerprint:impact!.fingerprint,confirmed:true};const serialized=JSON.stringify(payload);
  if(command.current?.payload!==serialized)command.current={payload:serialized,id:crypto.randomUUID()};
  return(await apiRequest('POST','/api/communications/draft-trash/confirm',{...payload,commandId:command.current.id})).json();
 },onSuccess:async data=>{setReceipt(`${selected?.name}: ${data.state==='trashed'?'Moved to Trash.':'Restored for review.'} No work resumed.`);setSelected(null);setImpact(null);setConfirmed(false);setReason('');await cache.invalidateQueries();}});
 const reset=()=>{setSelected(null);setImpact(null);setConfirmed(false);setReceipt('');setAfter(0);preview.reset();commit.reset();};
 return <section aria-label="Campaign and sequence draft Trash" className="space-y-3 rounded border p-4">
  {!focusDraft&&<><h2 className="font-semibold">Draft Delete to Trash & restore</h2><p className="text-sm text-muted-foreground">Trash is separate from archive. Eligible local drafts and their relationships remain retained. Future local work stops. Restore returns a campaign to draft or a sequence to paused; old approvals and schedules do not resume. Sent, released, pinned or provider-linked objects cannot be deleted here.</p>
  <div className="flex flex-wrap gap-3"><label>Draft type <select disabled={commit.isPending||preview.isPending} className="min-h-11 rounded border bg-background p-2" value={kind} onChange={e=>{reset();setKind(e.target.value);if(e.target.value==='campaign_step')setState('trashed')}}><option value="campaign">Campaigns</option><option value="sequence">Sequences</option><option value="campaign_step">Removed campaign steps</option></select></label><label>Show <select disabled={kind==='campaign_step'||commit.isPending||preview.isPending} className="min-h-11 rounded border bg-background p-2" value={state} onChange={e=>{reset();setState(e.target.value)}}><option value="available">Retained drafts to review</option><option value="trashed">In Trash</option></select></label></div>
  {query.isLoading?<p role="status">Loading retained drafts…</p>:query.isError?<p role="alert">Drafts unavailable. <Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></p>:<><ul className="divide-y">{query.data?.items.map(r=><li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm"><span className="mr-auto">{r.name} · {kind} #{r.id} · {r.status}</span><Button variant="outline" disabled={commit.isPending} onClick={()=>{setSelected(r);setImpact(null);setConfirmed(false);setReceipt('');preview.reset();commit.reset();}}>{state==='trashed'?'Review restore':'Review Delete to Trash'} <span className="sr-only">{r.name}</span></Button>{state==="trashed"&&<PermanentDelete kind={kind} id={r.id} onChanged={()=>void query.refetch()}/>}</li>)}</ul>{query.data?.items.length===0&&<p>No matching drafts on this page.</p>}<div className="flex gap-2"><Button variant="ghost" disabled={!after||commit.isPending} onClick={()=>{reset();setAfter(0)}}>First page</Button><Button variant="outline" disabled={!query.data?.nextCursor||commit.isPending} onClick={()=>{setSelected(null);setImpact(null);setAfter(query.data!.nextCursor!)}}>Next draft page</Button></div></>}
  </>}
  {selected&&<section aria-label="Draft Trash impact review" className="space-y-3 border-t pt-3"><h3 className="font-semibold">{state==='trashed'?'Restore':'Delete to Trash'}: {selected.name}</h3><label className="block">Reason<Input value={reason} maxLength={1000} disabled={commit.isPending} onChange={e=>{setReason(e.target.value);setImpact(null);setConfirmed(false)}}/></label><Button variant="outline" disabled={reason.trim().length<8||preview.isPending||commit.isPending} onClick={()=>preview.mutate()}>Review exact impact</Button>
   {impact&&<><p>{impact.eligible?'Eligible for this local change.':'This draft cannot be changed.'}</p><ul>{impact.reasons.map(r=><li key={r}>{r}</li>)}</ul><ul>{Object.entries(impact.dependencies).map(([k,n])=><li key={k}>{k}: {n} retained</li>)}</ul><p className="text-sm">No permanent deletion, linked-record deletion or provider action. Restore resumes no scheduled work.</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} disabled={!impact.eligible||commit.isPending} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed this exact draft and its retained dependencies</label><Button disabled={!impact.eligible||!confirmed||commit.isPending} onClick={()=>commit.mutate()}>{commit.isPending?'Confirming…':state==='trashed'?'Restore for review':'Delete to Trash'}</Button></>}
   {(preview.isError||commit.isError)&&<p role="alert">{getApiErrorMessage(commit.error??preview.error,'Change could not be confirmed. Review the current impact again; retries retain the same command.')}</p>}
  </section>}
  {receipt&&<p role="status">{receipt}</p>}
 </section>;
}
