import type {MerchantProgress} from "@shared/merchant-progress";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useRef,useState} from "react";
import {formatBusinessDate,formatBusinessDateTime} from "@shared/crm-format";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {queryClient} from "@/lib/queryClient";
import {plainError} from "@/lib/report-error";
import {mayDiscard} from "@/lib/discard-changes";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
type ServiceFile={id:number;name:string;category:string};
export function PortalConversation({ticketId,merchant=false}:{ticketId:number;merchant?:boolean}){
 const apiRequest=useOperationsRequest();
 const [open,setOpen]=useState(false),[draft,setDraft]=useState(""),[selected,setSelected]=useState<number[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const command=useRef({intent:"",id:crypto.randomUUID()});
 const path=`/api/${merchant?"merchant-portal":"operations"}/tickets/${ticketId}/replies`;
 const thread=useCrmQuery<{subject:string;description:string;status:string;replies:Array<{id:string;content:string;createdAt:string;author:string;files:ServiceFile[]}>}>({queryKey:[path],enabled:open,refetchInterval:30000});
 const files=useCrmQuery<{files:ServiceFile[]}>({queryKey:[path.replace("/replies","/files")],enabled:open});
 useOperationsScopeReset(()=>{setOpen(false);setDraft("");setSelected([]);setBusy(false);setError("");command.current={intent:"",id:crypto.randomUUID()};});
 async function reply(){if(busy||!draft.trim())return;setBusy(true);setError("");try{
  const documentIds=[...selected].sort((a,b)=>a-b),intent=JSON.stringify([draft,documentIds]);
  if(command.current.intent!==intent)command.current={intent,id:crypto.randomUUID()};
  await apiRequest("POST",path,{commandId:command.current.id,content:draft,documentIds});setDraft("");setSelected([]);command.current={intent:"",id:crypto.randomUUID()};
  await queryClient.invalidateQueries({queryKey:[path]});
 }catch(e){setError(`Your reply was not confirmed. What you wrote is still here. ${plainError(e,"Try again.")}`)}finally{setBusy(false)}}
 async function openFile(id:number){setError("");try{
  const result=await(await apiRequest("GET",`/api/merchant-documents/${id}/access-token`)).json();
  if(typeof result.url!=="string"||!result.url.startsWith("/api/merchant-documents/serve/"))throw new Error("Secure file link unavailable.");
  window.open(result.url,"_blank","noopener,noreferrer");
 }catch{setError("This file could not be opened. Close the conversation, open it again and retry.")}}
 const close=(next:boolean)=>{if(!next){if(!mayDiscard(!!draft.trim()))return;setDraft("");setSelected([]);setError("");}setOpen(next)};
 const closed=!!thread.data&&["Resolved","Closed"].includes(thread.data.status);
 return <><Button data-testid={`support-conversation-${ticketId}`} className="min-h-11" variant="outline" onClick={()=>setOpen(true)}>{merchant?"Open":"Merchant conversation"}</Button>
 <Dialog open={open} onOpenChange={close}><DialogContent className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
  <DialogHeader className="border-b p-4 pr-12 text-left"><DialogTitle className="break-words">{thread.data?.subject??`Support request ${ticketId}`}</DialogTitle><DialogDescription>{merchant?"Our support team reads your replies here. No email is sent.":"The merchant sees everything written here, in their portal. No email is sent."}</DialogDescription></DialogHeader>
  <form id={`portal-reply-${ticketId}`} onSubmit={e=>{e.preventDefault();void reply()}} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
   {thread.isError?<div role="alert">This conversation could not be loaded. <Button type="button" variant="outline" className="min-h-11" onClick={()=>thread.refetch()}>Try again</Button></div>:!thread.data?<p role="status">Loading conversation…</p>:<>
    <p className="whitespace-pre-wrap break-words">{thread.data.description}</p>
    {thread.data.replies.length?<ol className="space-y-3">{thread.data.replies.map(r=><li key={r.id} className="rounded border p-3"><p className="text-xs text-muted-foreground">{merchant&&r.author==="Merchant"?"You":r.author}, {formatBusinessDateTime(r.createdAt)}</p><p className="whitespace-pre-wrap break-words">{r.content}</p>{r.files?.map(f=><Button type="button" key={f.id} variant="ghost" className="min-h-11 max-w-full underline" onClick={()=>void openFile(f.id)}><span className="truncate">Open {f.name}</span></Button>)}</li>)}</ol>:<p className="text-muted-foreground">No replies yet.</p>}
    {closed?<p role="status">This request is closed. {merchant?"Start a new request if you still need help.":"Reopen the ticket to reply."}</p>:<>
    <label className="block space-y-1"><span className="font-medium">Reply</span><textarea className="block min-h-28 w-full rounded border bg-background p-2 text-base md:text-sm" maxLength={5000} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    {files.isError?<div role="alert">Files could not be loaded. <Button type="button" variant="outline" className="min-h-11" onClick={()=>files.refetch()}>Try again</Button></div>:files.data?.files.length?<fieldset className="space-y-1"><legend className="font-medium">Attach approved files (up to five)</legend>{files.data.files.map(f=><label className="flex min-h-11 items-center gap-2" key={f.id}><input type="checkbox" className="h-5 w-5" checked={selected.includes(f.id)} disabled={!selected.includes(f.id)&&selected.length>=5} onChange={e=>setSelected(old=>e.target.checked?[...old,f.id]:old.filter(id=>id!==f.id))}/><span className="min-w-0 break-words">{f.name}</span></label>)}</fieldset>:null}</>}
   </>}
  </form>
  <div className="space-y-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={()=>close(false)}>Close</Button>{!closed&&<Button type="submit" form={`portal-reply-${ticketId}`} className="min-h-11" disabled={busy||!thread.data||!draft.trim()}>{busy?"Sending…":"Send reply"}</Button>}</div></div>
 </DialogContent></Dialog></>;
}
/** `progress` is the same four steps staff see. It is missing only from older answers. */
export type MerchantServiceData={progress?:MerchantProgress;milestone:{milestone:string|null;equipment:string|null;tracking:string|null;contactName:string|null;contactEmail:string|null;updatedAt:string|null};nextAction:{title:string;detail:string;destination:string}};
export function MerchantServiceSummary({data,onNavigate}:{data:MerchantServiceData;onNavigate?:(tab:string)=>void}){
 const m=data.milestone;
 return <section className="rounded-lg border bg-card p-4 space-y-3" data-testid="merchant-next-milestone"><div><p className="text-sm text-muted-foreground">Your next milestone</p><h2 className="text-lg font-semibold mt-1">{data.nextAction.title}</h2><p className="text-sm text-muted-foreground mt-1">{data.nextAction.detail}</p></div><dl className="grid gap-3 sm:grid-cols-3 text-sm">{m.equipment&&<div><dt className="text-muted-foreground">Equipment</dt><dd className="break-words">{m.equipment}</dd></div>}{m.tracking&&<div><dt className="text-muted-foreground">Tracking</dt><dd className="break-words">{m.tracking}</dd></div>}<div><dt className="text-muted-foreground">Your contact</dt><dd>{m.contactName||"Support team"}{m.contactEmail&&<><br/><a className="underline break-all" href={`mailto:${m.contactEmail}`}>{m.contactEmail}</a></>}</dd></div></dl>{onNavigate&&<div className="flex flex-wrap gap-2">{data.nextAction.destination!=="support"&&<Button onClick={()=>onNavigate(data.nextAction.destination)}>View next step</Button>}<Button variant="outline" onClick={()=>onNavigate("documents")}>Secure documents</Button><Button variant="outline" onClick={()=>onNavigate("support")}>Get support</Button></div>}{m.updatedAt&&<p className="text-xs text-muted-foreground">Updated by our team {formatBusinessDate(m.updatedAt)}</p>}</section>;
}
export function MerchantServiceHome({onNavigate}:{onNavigate?:(tab:string)=>void}){
 const q=useCrmQuery<MerchantServiceData>({queryKey:["/api/merchant-portal/service-home"]});
 if(q.isError)return <p role="alert" className="text-sm">Your next step could not be loaded. <Button onClick={()=>q.refetch()}>Try again</Button></p>;
 if(!q.data)return <p role="status">Loading your next step…</p>;
 return <MerchantServiceSummary data={q.data} onNavigate={onNavigate}/>;
}
