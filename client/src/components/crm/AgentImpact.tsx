import {Link} from "wouter";
import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
export function AgentImpact({id}:{id:number}){
 const [open,setOpen]=useState(false);const q=useCrmQuery<{merchants:number;observations:number;import_history:number;payout_history:number;unpaid_payouts:number;tasks:number;reason:string;userId:string|null}>({queryKey:[`/api/operations/agents/${id}/impact`],enabled:open});
 return <><Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Retirement impact</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Agent #{id} · Retained dependencies</DialogTitle><DialogDescription>Profile, login and historical financial attribution are separate.</DialogDescription></DialogHeader>{q.isError?<p role="alert">Impact unavailable. <Button onClick={()=>q.refetch()}>Retry</Button></p>:!q.data?<p role="status">Loading dependencies…</p>:<><p>{q.data.reason}</p><p>Merchants {q.data.merchants} · Tasks {q.data.tasks} · Residual observations {q.data.observations} · Import history {q.data.import_history} · Payout records {q.data.payout_history} · Unpaid obligations {q.data.unpaid_payouts}</p><p>Linked login: {q.data.userId??"No linked login"}</p><Link className="underline" href="/dashboard/user-management">Open user invitations and login controls</Link></>}</DialogContent></Dialog></>;
}
