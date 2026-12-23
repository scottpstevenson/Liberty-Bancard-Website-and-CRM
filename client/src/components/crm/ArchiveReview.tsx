import {useRef,useState,useEffect} from "react";
import {useAuth} from "@/hooks/use-auth";
import {apiRequest} from "@/lib/queryClient";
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
          return setError("This selection changed. Reload the records and review them again.");
        setRows(result.rows);
      }).catch(()=>{if(resolve.current===done)setError("Unable to check these records. Close and refresh before trying again.")});
    });
  }
  const action=selection?.action==="restore"?"Restore":"Archive";
  const dialog=<Dialog open={!!selection} onOpenChange={open=>{if(!open)settle(false)}}>
    <DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{action} {selection?.ids.length} {selection?.kind}{selection?.ids.length===1?"":"s"}?</DialogTitle>
        <DialogDescription>{action==="Archive"?"These records will move out of the active view. You can restore them later.":"These records will return to the active view."} Archiving ends collaborator access. Restoring does not share records again. Linked history stays in Liberty. No changes will be sent to GoHighLevel or Payarc.</DialogDescription>
      </DialogHeader>
      {error?<p role="alert">{error}</p>:!rows.length?<p role="status">Checking records and ownership…</p>:
      <ul className="max-h-[45dvh] overflow-auto divide-y" aria-label="Selected records">{rows.map(item=><li key={item.id} className="py-3 break-words">
        <strong>{item.label||"Record #"+item.id}</strong><p className="text-sm text-muted-foreground">{item.owner||"Unassigned"}</p>
        {item.tasks!=null&&<p className="text-sm">{item.tasks} linked tasks{item.tickets!=null?" · "+item.tickets+" tickets · "+item.deals+" active deals":""}</p>}
      </li>)}</ul>}
      <DialogFooter><Button variant="outline" data-testid="cancel-local-change" onClick={()=>settle(false)}>Cancel</Button>
        <Button disabled={!rows.length||!!error} onClick={()=>settle(true)} data-testid="confirm-local-change">{action} in Liberty</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
  return {review,dialog};
}
