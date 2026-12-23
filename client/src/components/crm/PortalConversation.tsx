import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {queryClient} from "@/lib/queryClient";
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
 }catch(e){setError(e instanceof Error?e.message:"Reply could not be confirmed; your draft is retained.")}finally{setBusy(false)}}
 async function openFile(id:number){setError("");try{
  const result=await(await apiRequest("GET",`/api/merchant-documents/${id}/access-token`)).json();
  if(typeof result.url!=="string"||!result.url.startsWith("/api/merchant-documents/serve/"))throw new Error("Secure file link unavailable.");
  window.open(result.url,"_blank","noopener,noreferrer");
 }catch{setError("This file is unavailable or its access changed. Refresh the conversation and try again.")}}
 return <><Button data-testid={`support-conversation-${ticketId}`} className="min-h-11" size="sm" variant="outline" onClick={()=>setOpen(true)}>Support conversation</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{thread.data?.subject??`Support case #${ticketId}`}</DialogTitle><DialogDescription>Merchant-visible conversation. Replies stay in Liberty. Files use your existing secure document access.</DialogDescription></DialogHeader>
 {thread.isError?<p role="alert">Conversation unavailable. <Button onClick={()=>thread.refetch()}>Retry</Button></p>:!thread.data?<p role="status">Loading conversation…</p>:<><p className="whitespace-pre-wrap">{thread.data.description}</p><ol className="space-y-3">{thread.data.replies.map(r=><li key={r.id} className="rounded border p-3"><p className="text-xs text-muted-foreground">{r.author} · {new Date(r.createdAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{r.content}</p>{r.files?.map(f=><Button key={f.id} variant="ghost" className="underline" size="sm" onClick={()=>void openFile(f.id)}>Open {f.name}</Button>)}</li>)}</ol><form onSubmit={e=>{e.preventDefault();void reply()}} className="space-y-3"><label className="block">Reply<textarea className="block w-full min-h-28 border rounded bg-background p-2" required maxLength={5000} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
 <fieldset className="rounded border p-3 space-y-2"><legend className="text-sm font-semibold">Approved files · up to five</legend>{files.isError?<p role="alert">Files unavailable. <Button type="button" variant="outline" onClick={()=>files.refetch()}>Retry files</Button></p>:!files.data?<p role="status">Loading approved files…</p>:!files.data.files.length?<p className="text-sm text-muted-foreground">No approved merchant files are available. Use Documents to provide a requested file for review.</p>:files.data.files.map(f=><label className="flex items-start gap-2 text-sm" key={f.id}><input type="checkbox" checked={selected.includes(f.id)} disabled={!selected.includes(f.id)&&selected.length>=5} onChange={e=>setSelected(old=>e.target.checked?[...old,f.id]:old.filter(id=>id!==f.id))}/><span>{f.name} · {f.category}</span></label>)}</fieldset>
 {error&&<p role="alert">{error}</p>}<Button disabled={busy||["Resolved","Closed"].includes(thread.data.status)}>{busy?"Saving…":"Save reply"}</Button></form></>}
 </DialogContent></Dialog></>;
}
export type MerchantServiceData={milestone:{milestone:string|null;equipment:string|null;tracking:string|null;contactName:string|null;contactEmail:string|null;updatedAt:string|null};nextAction:{title:string;detail:string;destination:string}};
export function MerchantServiceSummary({data,onNavigate}:{data:MerchantServiceData;onNavigate?:(tab:string)=>void}){
 const m=data.milestone;
 return <section className="rounded-lg border bg-card p-5 space-y-3" data-testid="merchant-next-milestone"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Your next milestone</p><h2 className="text-lg font-semibold mt-1">{data.nextAction.title}</h2><p className="text-sm text-muted-foreground mt-1">{data.nextAction.detail}</p></div><dl className="grid gap-3 sm:grid-cols-3 text-sm"><div><dt className="text-muted-foreground">Equipment</dt><dd>{m.equipment||"Not recorded"}</dd></div><div><dt className="text-muted-foreground">Tracking</dt><dd>{m.tracking||"Not recorded"}</dd></div><div><dt className="text-muted-foreground">Your contact</dt><dd>{m.contactName||"Support team"}{m.contactEmail&&<><br/><a className="underline break-all" href={`mailto:${m.contactEmail}`}>{m.contactEmail}</a></>}</dd></div></dl>{onNavigate&&<div className="flex flex-wrap gap-2"><Button onClick={()=>onNavigate(data.nextAction.destination)}>View next step</Button><Button variant="outline" onClick={()=>onNavigate("documents")}>Secure documents</Button><Button variant="outline" onClick={()=>onNavigate("support")}>Get support</Button></div>}<p className="text-xs text-muted-foreground">{m.milestone?"Staff-reviewed milestone":"Next step based on your recorded account status"} · Last reviewed {m.updatedAt?new Date(m.updatedAt).toLocaleString():"Not recorded"}</p></section>;
}
export function MerchantServiceHome({onNavigate}:{onNavigate?:(tab:string)=>void}){
 const q=useCrmQuery<MerchantServiceData>({queryKey:["/api/merchant-portal/service-home"]});
 if(q.isError)return <p role="alert">Service status unavailable. <Button onClick={()=>q.refetch()}>Retry</Button></p>;
 if(!q.data)return <p role="status">Loading service status…</p>;
 return <MerchantServiceSummary data={q.data} onNavigate={onNavigate}/>;
}
