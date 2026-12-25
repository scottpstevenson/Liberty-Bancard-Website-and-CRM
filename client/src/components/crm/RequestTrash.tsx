import { humanErrorMessage } from "@/lib/api-error";
import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {toast} from "@/hooks/use-toast";
import {formatBusinessDateTime} from "@shared/crm-format";

type RequestRow={id:string;label:string;version:number;deletedAt:string};
export function RequestTrashAction({id,label,version,restore=false,onDone}:Omit<RequestRow,"deletedAt">&{restore?:boolean;onDone?:()=>void}){
 const [command,setCommand]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const title=restore?"Restore request":"Delete to Trash";
 async function confirm(){
  if(!command||busy)return;
  setBusy(true);setError("");
  try{
   const response=await apiRequest("POST","/api/records/request-trash",{id,version,operation:restore?"restore":"trash",commandId:command});
   const receipt=await response.json();
   if(receipt?.id!==id || receipt.version!==version+1 ||
       (restore ? receipt.deletedAt!==null : !receipt.deletedAt)){
    throw new Error("We could not confirm the change. Choose the button again to check. It will not run twice.");
   }
   setCommand("");
   toast({title:restore?"Restored to closed requests":"Request moved to Trash"});
   onDone?.();
   await queryClient.invalidateQueries({predicate:q=>/^\/api\/(home|lead-ops\/inbound-requests|intake-center|records\/(request-trash|intake))/.test(String(q.queryKey[0]))});
  }catch(e){setError(humanErrorMessage(e,"Refresh and try again."))}
  finally{setBusy(false)}
 }
 return <>
  <Button data-testid={restore?"restore-request":"trash-request"} variant="outline" className="min-h-11" onClick={()=>{setError("");setCommand(crypto.randomUUID())}}>{title}</Button>
  <Dialog open={!!command} onOpenChange={open=>{if(!open&&!busy)setCommand("")}}>
   <DialogContent><DialogHeader><DialogTitle className="break-words pr-8">{restore?"Restore":"Delete"} {label}{restore?"":" to Trash"}?</DialogTitle>
    <DialogDescription>{restore?"It goes back to the closed requests.":"It leaves the request lists. You can restore it from Trash."} What was submitted, the linked tasks and the history stay as they are.</DialogDescription>
   </DialogHeader>
   {error&&<p role="alert">{error}</p>}
   <div className="flex flex-wrap gap-2 justify-end"><Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>setCommand("")}>Cancel</Button><Button data-testid="confirm-request-trash" variant={restore?"default":"destructive"} className="min-h-11" disabled={busy} onClick={confirm}>{restore?"Confirm restore":"Move to Trash"}</Button></div>
   </DialogContent>
  </Dialog>
 </>
}
export function RequestTrashPanel(){
 const [offset,setOffset]=useState(0);
 const list=useCrmQuery<{rows:RequestRow[];hasNext:boolean}>({queryKey:["/api/records/request-trash?offset="+offset]});
 return <section className="space-y-3"><h2 className="text-lg font-semibold">Deleted requests</h2>
  <p className="text-sm text-muted-foreground">A restored request goes back to the closed requests with its history.</p>
  {list.isError?<p role="alert">These requests could not be loaded. <Button variant="outline" className="min-h-11" onClick={()=>list.refetch()}>Try again</Button></p>:list.isLoading?<p role="status">Loading requests…</p>:list.data?.rows.length?
  <ul className="divide-y rounded-lg bg-card border">{list.data.rows.map(row=><li key={row.id+":"+row.version} className="flex flex-wrap gap-3 justify-between items-center p-4"><div className="min-w-0 break-words"><h3 className="font-semibold">{row.label}</h3><p className="text-sm text-muted-foreground">Deleted {formatBusinessDateTime(row.deletedAt)}</p></div><RequestTrashAction {...row} restore onDone={()=>{if(offset&&list.data?.rows.length===1)setOffset(offset-25)}}/></li>)}</ul>:<p className="py-6 text-muted-foreground">{offset?"No deleted requests on this page.":"No deleted requests."}</p>}
  <div className="flex gap-2">{offset>0&&<Button variant="outline" onClick={()=>setOffset(offset-25)}>Previous</Button>}{list.data?.hasNext&&<Button variant="outline" onClick={()=>setOffset(offset+25)}>Next</Button>}</div>
 </section>
}
