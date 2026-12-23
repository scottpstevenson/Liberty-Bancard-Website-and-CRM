import {useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {getApiErrorMessage} from '@/lib/ghlTruth';
export function CommunicationReviewActions({source,accountId,version}:{source:string;accountId:string;version:number}){
 const [reason,setReason]=useState(''),intent=useRef<{payload:string;id:string}|null>(null);
 const query=useCrmQuery<{items:Array<{id:string;kind:string;reason:string;state:string;version:number;details?:{receiptId?:string;current?:string;incoming?:string;taskId?:number}}>}>({
  queryKey:['/api/communications/reviews',source,accountId],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/reviews?'+new URLSearchParams({source,accountId}),undefined,undefined,signal)).json()});
 const run=useMutation({mutationFn:async(action:{operation?:string;reviewId?:string;expectedReviewVersion?:number})=>{
  const path=action.operation?'/api/communications/review-command':'/api/communications/process-local';
  const payload={source,accountId,expectedVersion:version,...(action.operation?{...action,reason:reason.trim()}:{limit:25})};
  const serialized=JSON.stringify({path,payload});if(intent.current?.payload!==serialized)intent.current={payload:serialized,id:crypto.randomUUID()};
  return(await apiRequest('POST',path,{...payload,commandId:intent.current.id})).json();
 },onSuccess:async()=>{await Promise.all([query.refetch(),queryClient.invalidateQueries({queryKey:['/api/communications/health']}),queryClient.invalidateQueries({queryKey:['/api/communications/projections',source,accountId]})]);}});
 return <section className="space-y-2 border-t pt-3" aria-label="Local projection and review commands"><h4 className="text-sm font-semibold">Apply retained local work</h4>
  <Button variant="outline" className="min-h-11" disabled={run.isPending} onClick={()=>run.mutate({})}>Process up to 25 local projections</Button>
  <p className="text-xs text-muted-foreground">Uses retained native receipts. No provider retry, external synchronization or outreach is performed.</p>
  <label className="block text-sm">Review reason<Input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
  {query.isError&&<p role="alert" className="text-sm text-destructive">Review access is unavailable. Reload this account before continuing.</p>}
  {!query.isError&&query.data?.items.filter(r=>r.state==='open'&&r.details?.receiptId).map(review=><div key={review.id} className="space-y-2 rounded-md border p-2 text-sm"><p>{review.reason}</p>
   {review.details?.current&&<p>Local: {review.details.current} · source: {review.details.incoming}</p>}
   {review.details?.taskId&&<p>Linked internal task #{review.details.taskId}</p>}
   <Button variant="outline" className="min-h-11" disabled={run.isPending||reason.trim().length<3} onClick={()=>run.mutate({operation:'prepare_task',reviewId:review.id,expectedReviewVersion:review.version})}>Prepare linked review task</Button>
   {review.kind==='field_conflict'&&<Button variant="outline" className="ml-2 min-h-11" disabled={run.isPending||reason.trim().length<3} onClick={()=>run.mutate({operation:'keep_local',reviewId:review.id,expectedReviewVersion:review.version})}>Resolve by keeping current local value</Button>}
  </div>)}
  {run.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(run.error,'Local command unavailable. Refresh the account and review.')}</p>}
  {run.isSuccess&&<p role="status" className="text-sm">Local command recorded. Provider effects: zero.</p>}
 </section>;
}
