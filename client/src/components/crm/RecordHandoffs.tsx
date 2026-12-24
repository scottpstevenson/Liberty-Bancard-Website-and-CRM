import {useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Link} from "wouter";
import {useAuth} from "@/hooks/use-auth";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";

type Review={id:number;taskId:number;reason:string;proposedName:string;reviewerName:string;reviewerId:string;state:string;version:number;decisionReason:string|null};
const reviews="/api/records/ownership-reviews";
function useCommand(){
  const busy=useRef(false),receipt=useRef({key:"",id:""});
  const [pending,setPending]=useState(false),[status,setStatus]=useState("");
  const cache=useQueryClient();
  async function send(url:string,payload:object,success:string){
    if(busy.current)return;
    const key=JSON.stringify([url,payload]);
    if(key!==receipt.current.key)receipt.current={key,id:crypto.randomUUID()};
    busy.current=true;setPending(true);setStatus("");
    try{
      await apiRequest("POST",url,{...payload,commandId:receipt.current.id});
      setStatus(success);
      await cache.invalidateQueries({predicate:q=>/^\/api\/(records|tasks|home|intake-center)(\/|\?|$)/.test(String(q.queryKey[0]))});
    } catch(err){
      const msg=String((err as Error).message);
      let problem="Save could not be confirmed. Refresh or retry the same request.";
      if(/^(400|404|409):/.test(msg))try{problem=JSON.parse(msg.substring(msg.indexOf(":")+1)).message||problem}catch{}
      setStatus(problem);
    }finally{busy.current=false;setPending(false)}
  }
  return {send,pending,feedback:<p className="text-sm" role="status">{status}</p>};
}
function Decision({row}:{row:Review}){
  const {user}=useAuth();
  const {send,pending,feedback}=useCommand();
  return <li className="space-y-2 py-3">
    <Link href={"/dashboard/tasks-appointments?tab=tasks&taskId="+row.taskId} className="font-medium underline">Task #{row.taskId}</Link>
    <p>{row.proposedName} · Reviewer {row.reviewerName} · {row.state}</p>
    <p className="whitespace-pre-wrap break-words">{row.reason}</p>
    {row.decisionReason&&<p>{row.decisionReason}</p>}
    {row.state==="pending"&&(user?.role==="admin"||(user?.role==="manager"&&row.reviewerId===user.id))&&<form className="space-y-2" onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      void send(reviews+"/"+row.id+"/decision",{decision:f.get("decision"),reason:f.get("reason"),expectedVersion:row.version},"Review recorded.");
    }}>
      <label>Decision<select required name="decision" className="ml-2 min-h-11 rounded-md border bg-background px-2">
        <option value="">Select a decision</option><option value="approved">Approve task assignment</option><option value="resolved">Confirm existing assignment</option><option value="declined">Decline</option>
      </select></label>
      <p>Approval changes this task only. If the linked owner differs, review the contact and deal first.</p>
      <label>Decision reason<Textarea name="reason" minLength={10} maxLength={2000} required/></label>
      <Button disabled={pending}>Confirm decision</Button>
    </form>}{feedback}
  </li>
}
export function HandoffInbox(){
  const [open,setOpen]=useState(false);
  const q=useCrmQuery<Review[]>({queryKey:[reviews],enabled:open,staleTime:0});
  return <details className="border rounded-lg px-3 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-medium">Ownership reviews</summary>
    {open&&(q.isError?<Button onClick={()=>q.refetch()}>Retry reviews</Button>:q.isLoading?<p>Loading reviews…</p>:!q.data?.length?<p className="pb-3">No reviews in your scope.</p>:
    <><p>Latest 100 authorized reviews</p><ul className="divide-y">{q.data.map(row=><Decision row={row} key={row.id}/>)}</ul></>)}
  </details>
}
