import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
export function PortalConversation({ticketId,merchant=false}:{ticketId:number;merchant?:boolean}){
 const apiRequest=useOperationsRequest();
 const [open,setOpen]=useState(false),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const command=useRef({text:"",id:crypto.randomUUID()});
 const path=`/api/${merchant?"merchant-portal":"operations"}/tickets/${ticketId}/replies`;
 const thread=useCrmQuery<{subject:string;description:string;status:string;replies:Array<{id:string;content:string;createdAt:string;author:string}>}>({queryKey:[path],enabled:open});
 useOperationsScopeReset(()=>{setOpen(false);setDraft("");setBusy(false);setError("");command.current={text:"",id:crypto.randomUUID()};});
 async function reply(){if(busy||!draft.trim())return;setBusy(true);setError("");try{
  if(command.current.text!==draft)command.current={text:draft,id:crypto.randomUUID()};
  await apiRequest("POST",path,{commandId:command.current.id,content:draft});setDraft("");command.current={text:"",id:crypto.randomUUID()};
  await queryClient.invalidateQueries({queryKey:[path]});
 }catch(e){setError(e instanceof Error?e.message:"Reply could not be confirmed; your draft is retained.")}finally{setBusy(false)}}
 return <><Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Support conversation</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{thread.data?.subject??`Support case #${ticketId}`}</DialogTitle><DialogDescription>Merchant-visible conversation. Replies are saved in Liberty; no email is sent.</DialogDescription></DialogHeader>
 {thread.isError?<p role="alert">Conversation unavailable. <Button onClick={()=>thread.refetch()}>Retry</Button></p>:!thread.data?<p role="status">Loading conversation…</p>:<><p className="whitespace-pre-wrap">{thread.data.description}</p><ol className="space-y-3">{thread.data.replies.map(r=><li key={r.id} className="rounded border p-3"><p className="text-xs text-muted-foreground">{r.author} · {new Date(r.createdAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{r.content}</p></li>)}</ol><form onSubmit={e=>{e.preventDefault();void reply()}} className="space-y-2"><label className="block">Reply<textarea className="block w-full min-h-28 border rounded bg-background p-2" required maxLength={5000} value={draft} onChange={e=>setDraft(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<Button disabled={busy||["Resolved","Closed"].includes(thread.data.status)}>{busy?"Saving…":"Save reply"}</Button></form></>}
 </DialogContent></Dialog></>;
}
export function MerchantServiceHome(){
 const q=useCrmQuery<{milestone:{milestone:string|null;equipment:string|null;tracking:string|null;contactName:string|null;contactEmail:string|null;updatedAt:string|null}}>({queryKey:["/api/merchant-portal/service-home"]});
 if(q.isError)return <p role="alert">Service status unavailable. <Button onClick={()=>q.refetch()}>Retry</Button></p>;
 if(!q.data)return <p role="status">Loading service status…</p>;
 const m=q.data.milestone;
 return <section className="rounded-lg border p-4 space-y-2"><h2 className="font-semibold">Your next milestone</h2><p>{m.milestone||"Your support team has not recorded a next milestone yet."}</p><p>Equipment: {m.equipment||"Not recorded"} · Tracking: {m.tracking||"Not recorded"}</p><p>Contact: {m.contactName||"Support team"}{m.contactEmail?` · ${m.contactEmail}`:""}</p><p className="text-xs text-muted-foreground">Staff-reviewed status · Last updated {m.updatedAt?new Date(m.updatedAt).toLocaleString():"Unavailable"}</p></section>;
}
