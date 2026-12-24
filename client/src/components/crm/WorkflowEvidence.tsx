import { humanErrorMessage } from "@/lib/api-error";
import {useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
export function WorkflowOwner({id,version}:{id:number;version:number}){
 const api=useOperationsRequest(),[editing,setEditing]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const owners=useCrmQuery<Array<{id:string;email:string}>>({queryKey:['/api/operations/workflow-owners'],enabled:editing});
 useOperationsScopeReset(()=>{setEditing(false);setError('');setBusy(false)});
 return <><Button variant="outline" size="sm" onClick={()=>setEditing(!editing)}>Assign owner</Button>{editing&&<form className="flex flex-wrap gap-2" onSubmit={async e=>{e.preventDefault();if(busy)return;const ownerUserId=new FormData(e.currentTarget).get('owner');setBusy(true);setError('');try{await api('PATCH',`/api/operations/workflows/${id}/owner`,{expectedVersion:version,ownerUserId});await queryClient.invalidateQueries({queryKey:['/api/workflows']});setEditing(false)}catch(e){setError(humanErrorMessage(e,'Owner not saved'))}finally{setBusy(false)}}}><label>Accountable staff owner<select name="owner" required className="block min-h-11 border bg-background rounded"><option value="">Choose owner</option>{owners.data?.map(o=><option key={o.id} value={o.id}>{o.email}</option>)}</select></label>{owners.isError&&<p role="alert">Owners unavailable. <button type="button" onClick={()=>void owners.refetch()}>Retry</button></p>}<Button disabled={busy||!owners.data}>Save owner</Button></form>}{error&&<p role="alert">{error}</p>}</>;
}
type Review={fingerprint:string;eligible:boolean;reason:string|null;actions:string[];policy:string;status:string};
export function WorkflowReplay({runId}:{runId:number}){
 const api=useOperationsRequest(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),command=useRef(crypto.randomUUID());
 const preview=useCrmQuery<Review>({queryKey:[`/api/operations/workflow-runs/${runId}/replay`],enabled:open});
 useOperationsScopeReset(()=>{setOpen(false);setBusy(false);setMessage('');command.current=crypto.randomUUID()});
 return <section className="mt-4 space-y-2" data-testid="workflow-replay"><Button variant="outline" onClick={()=>{setOpen(!open);setMessage('')}}>Review local replay</Button>{open&&<>{preview.isError?<p role="alert">Review unavailable. <button onClick={()=>void preview.refetch()}>Retry</button></p>:!preview.data?<p role="status">Loading current run…</p>:<><p>{preview.data.policy}</p><p>{preview.data.actions.join(', ')}</p>{!preview.data.eligible?<p>{preview.data.reason}</p>:<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage('');try{const result=await(await api('POST',`/api/operations/workflow-runs/${runId}/replay`,{fingerprint:preview.data!.fingerprint,commandId:command.current,confirmed:true})).json();setMessage(result.state==='retried'?`Replay recorded: ${result.status}`:result.reason);await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).includes('workflow')});}catch(e){setMessage(humanErrorMessage(e,'Replay not confirmed. Retry this same command or refresh review.'))}finally{setBusy(false)}}}><label className="flex gap-2"><input type="checkbox" required/>I reviewed this run and authorize only the missing local effects.</label><Button disabled={busy}>{busy?'Recording…':'Confirm local replay'}</Button></form>}</>}</>}{message&&<p role="status">{message}</p>}</section>;
}
