import {MerchantMilestoneEditor} from "./MerchantMilestoneEditor";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useState} from "react";
import {useAuth} from "@/hooks/use-auth";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {PortalConversation} from "./PortalConversation";
export function ServiceTicketActions({ticket:t}:{ticket:any}){
 const apiRequest=useOperationsRequest();
 const {user}=useAuth();const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useOperationsScopeReset(()=>{setOpen(false);setBusy(false);setError("");});
 async function command(op:string,body:unknown){setBusy(true);setError("");try{await apiRequest(op==="next-action"?"PUT":"POST",`/api/operations/tickets/${t.id}/${op}`,body);await queryClient.invalidateQueries({predicate:q=>/^\/api\/(tickets|tasks|operations\/tasks|home|kpi)/.test(String(q.queryKey[0]))});setOpen(false)}catch(e){setError(e instanceof Error?e.message:"Change not confirmed. Refresh and review.")}finally{setBusy(false)}}
 return <div className="flex flex-wrap gap-2 mt-2">{t.producer==="merchant_portal"&&<PortalConversation ticketId={t.id}/>}{["admin","manager"].includes(user?.role??"")&&<>{t.contactId&&<MerchantMilestoneEditor contactId={t.contactId}/>} <Button size="sm" variant="outline" onClick={()=>setOpen(true)} data-testid={"service-next-action-open-"+t.id}>Next action / escalate</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Ticket #{t.id} · Next action</DialogTitle><DialogDescription>Local service handoff. Escalation creates one linked review task and sends nothing.</DialogDescription></DialogHeader><form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void command("next-action",{expectedVersion:t.actionVersion??0,nextAction:f.get("nextAction"),waitingOnMerchant:f.get("waiting")==="on"})}}><label className="block">Next action<Input data-testid={"service-next-action-input-"+t.id} name="nextAction" required maxLength={500} defaultValue={t.nextAction??""}/></label><label className="flex gap-2"><input name="waiting" type="checkbox" defaultChecked={t.waitingOnMerchant}/>Waiting on merchant</label>{error&&<p role="alert">{error}</p>}<div className="flex gap-2"><Button data-testid={"service-next-action-save-"+t.id} disabled={busy}>Save next action</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>void command("escalate",{expectedFence:t.authorityFence})}>Escalate for review</Button></div></form></DialogContent></Dialog></>}</div>;
}
