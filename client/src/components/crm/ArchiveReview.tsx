import {useRef,useState,useEffect} from "react";
import {useAuth} from "@/hooks/use-auth";
import {apiRequest} from "@/lib/queryClient";
import {plural} from "@shared/crm-format";
import {rememberOpener} from "@/lib/return-focus";
import {Button} from "@/components/ui/button";
import {Dialog,DialogHeader,DialogContent,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";

type Selection={kind:"contact"|"deal";ids:number[];action:"archive"|"restore"};
type Impact={id:number;label:string;owner:string|null;archivedAt:string|null;tasks?:number|null;tickets?:number;deals?:number};
export function useArchiveReview(){
  const {user}=useAuth();
  const [selection,setSelection]=useState<Selection|null>(null);
  const [rows,setRows]=useState<Impact[]>([]);
  const [error,setError]=useState("");
  const returnFocus=useRef<(event:Event)=>void>();
  const resolve=useRef<((approved:boolean)=>void)|null>(null);
  const settle=(approve:boolean)=>{
    resolve.current?.(approve);resolve.current=null;
    setSelection(null);setRows([]);setError("");
  };
  useEffect(()=>{settle(false);return ()=>{resolve.current?.(false);resolve.current=null}},[user?.id,user?.accountVersion]);
  function review(input:Selection){
    if(resolve.current)return Promise.resolve(false);
    returnFocus.current=rememberOpener();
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
  const action=selection?.action==="restore"?"Restore":"Archive",one=selection?.ids.length===1;
  const title=one&&rows[0]?.label?rows[0].label:one?`this ${selection?.kind}`:plural(selection?.ids.length??0,selection?.kind??"record");
  // Only what is there. A row of zeros tells nobody anything.
  const linked=(item:Impact)=>([[item.tasks,"task"],[item.tickets,"ticket"],[item.deals,"open deal"]] as const).filter(([n])=>n).map(([n,word])=>plural(n!,word)).join(", ");
  const dialog=<Dialog open={!!selection} onOpenChange={open=>{if(!open)settle(false)}}>
    <DialogContent onCloseAutoFocus={event=>returnFocus.current?.(event)} className="flex max-h-[85dvh] flex-col sm:max-w-xl">
      <DialogHeader><DialogTitle className="break-words pr-8">{action} {title}?</DialogTitle>
        <DialogDescription>{action==="Archive"?(one?"It leaves the active lists, and people it was shared with lose access. Its history stays, and you can restore it later.":"They leave the active lists, and people they were shared with lose access. Their history stays, and you can restore them later."):(one?"It goes back to the active lists. It is not shared again with anyone who lost access.":"They go back to the active lists. They are not shared again with anyone who lost access.")}</DialogDescription>
      </DialogHeader>
      {error?<p role="alert">{error}</p>:!rows.length?<p role="status">Checking these records…</p>:
      <ul className="min-h-0 flex-1 overflow-y-auto divide-y" aria-label="Selected records">{rows.map(item=><li key={item.id} className="py-3 break-words">
        {!one&&<strong>{item.label||"Name not recorded"}</strong>}<p className="text-sm text-muted-foreground">{item.owner?`Owner: ${item.owner}`:"No owner"}</p>
        {linked(item)&&<p className="text-sm">Linked: {linked(item)}</p>}
      </li>)}</ul>}
      <DialogFooter><Button variant="outline" className="min-h-11 lg:min-h-9" data-testid="cancel-local-change" onClick={()=>settle(false)}>Cancel</Button>
        <Button className="min-h-11 lg:min-h-9" disabled={!rows.length||!!error} onClick={()=>settle(true)} data-testid="confirm-local-change">{action}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
  return {review,dialog};
}
