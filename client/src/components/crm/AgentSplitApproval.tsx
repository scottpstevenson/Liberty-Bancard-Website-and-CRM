import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {requestProblem} from '@/lib/request-problem';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {formatBusinessDateTime} from '@shared/business-time';
type Request={id:string;oldPercent:number|null;proposedPercent:number;requestedBy:string;requestedAt:string;expiresAt:string;consumedAt:string|null;expectedUpdatedAt:string|null};
export function AgentSplitApproval({agentId,currentPercent,updatedAt,actorId,isAdmin}:{agentId:number;currentPercent:number|null;updatedAt:string|null;actorId:string;isAdmin:boolean}){
 const [proposed,setProposed]=useState(String(currentPercent??50)),[notice,setNotice]=useState('');
 const key=`/api/agents/${agentId}/split-approvals`;
 const q=useCrmQuery<{items:Request[]}>({queryKey:[key]});
 const change=useMutation({mutationFn:async(requestId?:string)=>{
  if(requestId){if(!window.confirm('Approve this commission split? It applies to future calculations; recorded payouts stay unchanged.'))return false;
   await apiRequest('POST',`${key}/${requestId}/approve`,{});
  }else await apiRequest('POST',key,{proposedPercent:Number(proposed),expectedUpdatedAt:updatedAt});
  return true;
 },onSuccess:done=>{if(!done)return;setNotice('Saved. Reload this agent before making further profile changes.');q.refetch();queryClient.invalidateQueries({queryKey:['/api/agents']});queryClient.invalidateQueries({queryKey:['/api/operations/agents']});},onError:(e:Error)=>setNotice(requestProblem(e,'This was not confirmed. Reload the agent, then try again.'))});
 return <section className="space-y-3 rounded-md border p-3" aria-label="Commission split approval">
 <h3 className="font-semibold">Change the commission split</h3>
 <p className="text-sm text-muted-foreground">Current split: {currentPercent??'Not recorded'}%. A different active administrator must approve a request within 24 hours. Future calculations use the approved split. Recorded residuals and payouts stay unchanged.</p>
 {isAdmin?<div className="flex flex-wrap items-end gap-2"><label className="text-sm">Proposed split %<Input type="number" min={0} max={100} step={1} value={proposed} onChange={e=>setProposed(e.target.value)} data-testid="input-proposed-split"/></label><Button type="button" variant="outline" disabled={change.isPending||proposed.trim()===''||!Number.isInteger(Number(proposed))||Number(proposed)<0||Number(proposed)>100||Number(proposed)===currentPercent} className="min-h-11" onClick={()=>change.mutate(undefined)} data-testid="request-split-approval">Request approval</Button></div>:<p className="text-sm">Ask an administrator to request a split change.</p>}
 {notice&&<p role="status">{notice}</p>}
 {q.isError?<p role="alert">Split requests could not be loaded. <Button type="button" variant="outline" onClick={()=>q.refetch()}>Try again</Button></p>:!q.data?<p role="status">Loading approval requests…</p>:!q.data.items.length?<p className="text-sm">No split change requests.</p>:<ul className="space-y-2">{q.data.items.map(r=>{const stale=r.expectedUpdatedAt!==updatedAt,expired=new Date(r.expiresAt).getTime()<=Date.now();return <li key={r.id} className="text-sm border-t pt-2"><p>{r.oldPercent??'Unknown'}% → {r.proposedPercent}% · {r.consumedAt?'Approved and applied':stale?'Stale: the agent changed since. Request it again':expired?'Expired':'Awaiting another administrator'}</p><p>Requested {formatBusinessDateTime(r.requestedAt)} · expires {formatBusinessDateTime(r.expiresAt)}</p>{!r.consumedAt&&!stale&&!expired&&isAdmin&&(r.requestedBy===actorId?<p>A different administrator must approve your request.</p>:<Button type="button" variant="outline" disabled={change.isPending} onClick={()=>change.mutate(r.id)} data-testid={`approve-split-${r.id}`}>Approve {r.proposedPercent}% split</Button>)}</li>})}</ul>}
 </section>;
}
