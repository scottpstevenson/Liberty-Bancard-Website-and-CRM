import {useRef,useState,useEffect} from "react";
import {useAuth} from "@/hooks/use-auth";
import {apiRequest} from "@/lib/queryClient";
import {plural} from "@shared/crm-format";
import {Button} from "@/components/ui/button";
import {Dialog,DialogHeader,DialogContent,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";

type Selection={kind:"contact"|"deal";ids:number[];action:"archive"|"restore"};
type Impact={id:number;label:string;owner:string|null;archivedAt:string|null;tasks?:number|null;tickets?:number;deals?:number};
export function useArchiveReview(){
  const {user}=useAuth();
  const [selection,setSelection]=useState<Selection|null>(null);
  const [rows,setRows]=useState<Impact[]>([]);
  const [error,setError]=useState("");
  const resolve=useRef<((approved:boolean)=>void)|null>(null);
  const settle=(approve:boolean)=>{
    resolve.current?.(approve);resolve.current=null;
    setSelection(null);setRows([]);setError("");
  };
  useEffect(()=>{settle(false);return ()=>{resolve.current?.(false);resolve.current=null}},[user?.id,user?.accountVersion]);
  function review(input:Selection){
    if(resolve.current)return Promise.resolve(false);
    setSelection(input);
    return new Promise<boolean>(done=>{
      resolve.current=done;
      apiRequest("POST","/api/local-archive/preview",{kind:input.kind,ids:input.ids}).then(r=>r.json()).then((result:{rows:Impact[]})=>{
        if(resolve.current!==done)return;
        if(result.rows.length!==input.ids.length||result.rows.some(row=>Boolean(row.archivedAt)!==(input.action==="restore")))
          return setError("Some of these records changed. Refresh the page and choose them again.");
        setRows(result.rows);
      }).catch(()=>{if(resolve.current===done)setError("We could not check these records. Close this, refresh the page and try again.")});
    });
  }
  const action=selection?.action==="restore"?"Restore":"Archive";
  const dialog=<Dialog open={!!selection} onOpenChange={open=>{if(!open)settle(false)}}>
    <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-xl">
      <DialogHeader><DialogTitle className="pr-8">{action} {plural(selection?.ids.length??0,selection?.kind??"record")}?</DialogTitle>
        <DialogDescription>{action==="Archive"?"They leave the active lists and people they were shared with lose access. Their history stays, and you can restore them later.":"They go back to the active lists. They are not shared again with anyone who lost access."} Nothing is sent to GoHighLevel or Payarc.</DialogDescription>
      </DialogHeader>
      {error?<p role="alert">{error}</p>:!rows.length?<p role="status">Checking these records…</p>:
      <ul className="min-h-0 flex-1 overflow-y-auto divide-y" aria-label="Selected records">{rows.map(item=><li key={item.id} className="py-3 break-words">
        <strong>{item.label||"Name not recorded"}</strong><p className="text-sm text-muted-foreground">{item.owner||"No owner"}</p>
        {item.tasks!=null&&<p className="text-sm">{plural(item.tasks,"task")}{item.tickets!=null?", "+plural(item.tickets,"ticket")+", "+plural(item.deals??0,"open deal"):""}</p>}
      </li>)}</ul>}
      <DialogFooter><Button variant="outline" data-testid="cancel-local-change" onClick={()=>settle(false)}>Cancel</Button>
        <Button disabled={!rows.length||!!error} onClick={()=>settle(true)} data-testid="confirm-local-change">{action}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
  return {review,dialog};
}
