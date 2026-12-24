import {useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Link} from "wouter";
import {useAuth} from "@/hooks/use-auth";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest} from "@/lib/queryClient";
import {requestProblem} from "@/lib/request-problem";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";

type Review={id:number;taskId:number;reason:string;proposedName:string;reviewerName:string;reviewerId:string;state:string;version:number;decisionReason:string|null};
const reviews="/api/records/ownership-reviews";
const stateLabel:Record<string,string>={pending:"Waiting for a decision",approved:"Approved",resolved:"Done: they have the task",declined:"Declined"};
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
      setStatus(requestProblem(err,"This was not confirmed. Try again; it will not be saved twice."));
    }finally{busy.current=false;setPending(false)}
  }
  return {send,pending,feedback:<p className="text-sm" role="status">{status}</p>};
}
function Decision({row}:{row:Review}){
  const {user}=useAuth();
  const {send,pending,feedback}=useCommand();
  return <li className="space-y-2 py-3">
    <Link href={"/dashboard/tasks-appointments?tab=tasks&taskId="+row.taskId} className="font-medium underline">Task #{row.taskId}</Link>
    <p>Give to {row.proposedName}. Reviewer: {row.reviewerName}. {stateLabel[row.state]??"Status not recorded"}</p>
    <p className="whitespace-pre-wrap break-words">{row.reason}</p>
    {row.decisionReason&&<p className="whitespace-pre-wrap break-words"><span className="text-muted-foreground">Decision reason: </span>{row.decisionReason}</p>}
    {row.state==="pending"&&(user?.role==="admin"||(user?.role==="manager"&&row.reviewerId===user.id))&&<form className="space-y-2" onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      void send(reviews+"/"+row.id+"/decision",{decision:f.get("decision"),reason:f.get("reason"),expectedVersion:row.version},"Decision saved.");
    }}>
      <label className="grid gap-1.5">Decision<select required name="decision" className="min-h-11 w-full rounded-md border bg-background px-2 text-base sm:w-80 sm:text-sm">
        <option value="">Choose a decision</option><option value="approved">Approve: give them the task</option><option value="resolved">Already done: they have the task</option><option value="declined">Decline</option>
      </select></label>
      <p>Approving moves this task only, not the contact or deal.</p>
      <label className="grid gap-1.5">Reason (at least 10 characters)<Textarea name="reason" minLength={10} maxLength={2000} required/></label>
      <Button className="min-h-11" disabled={pending}>{pending?"Saving…":"Save decision"}</Button>
    </form>}{feedback}
  </li>
}
export function HandoffInbox(){
  const [open,setOpen]=useState(false);
  const q=useCrmQuery<Review[]>({queryKey:[reviews],enabled:open,staleTime:0});
  return <details className="border rounded-lg px-3 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-medium">Ownership reviews</summary>
    {open&&(q.isError?<div role="alert" className="flex flex-wrap items-center gap-3 pb-3"><p>Ownership reviews could not be loaded.</p><Button variant="outline" onClick={()=>void q.refetch()}>Try again</Button></div>:q.isLoading?<p>Loading reviews…</p>:!q.data?.length?<p className="pb-3">No ownership reviews for you.</p>:
    <><ul className="divide-y">{q.data.map(row=><Decision row={row} key={row.id}/>)}</ul>{q.data.length>=100&&<p className="pb-3 text-muted-foreground">Showing the latest 100.</p>}</>)}
  </details>
}
