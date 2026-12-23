import {useState} from "react";
import {useAuth} from "@/hooks/use-auth";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";

export function useDeleteAccess(){
 const {user}=useAuth();
 const admin=user?.role==="admin";
 const access=useCrmQuery<{enabled:boolean}>({queryKey:["/api/operations/permanent-delete"],enabled:admin,staleTime:60000});
 return admin&&access.data?.enabled===true;
}
type Preview={name:string;links:Array<{table:string;column:string;count:number;examples:string[]}>;blockers:string[];fingerprint:string};
export function PermanentDelete({kind,id,onChanged}:{kind:string;id:number|string;onChanged:()=>void}){
 const enabled=useDeleteAccess(),request=useOperationsRequest();
 const [open,setOpen]=useState(false),[preview,setPreview]=useState<Preview>(),[typed,setTyped]=useState(""),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 function reset(){setOpen(false);setPreview(undefined);setTyped("");setReason("");setFailed(false)}
 useOperationsScopeReset(reset);
 if(!enabled)return null;
 async function review(){
  reset();setOpen(true);setBusy(true);
  try{setPreview(await (await request("POST","/api/operations/permanent-delete/preview",{kind,id})).json())}
  catch{setFailed(true)}finally{setBusy(false)}
 }
 async function remove(){
  if(!preview||busy||typed!==preview.name||!reason||preview.blockers.length)return;
  setBusy(true);
  try{
   const response=await request("POST","/api/operations/permanent-delete/confirm",{kind,id,fingerprint:preview.fingerprint,typedName:typed,reason});
   if(!(await response.json()).deleted)throw Error();
   reset();onChanged();
  }catch{setPreview(undefined);setFailed(true)}finally{setBusy(false)}
 }
 return <><Button type="button" variant="destructive" onClick={review}>Delete permanently</Button>
 <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)reset()}}><DialogContent className="max-h-[85dvh] overflow-y-auto">
 <DialogHeader><DialogTitle className="mr-12 break-words text-left">Delete {preview?.name??kind} permanently?</DialogTitle>
 <DialogDescription>This cannot be undone. Copies in GoHighLevel, Gmail and other providers will remain.</DialogDescription></DialogHeader>
 {busy&&<p role="status">Checking this record…</p>}
 {failed&&<div role="alert">Couldn’t verify the change. Refresh Trash before trying again. <Button onClick={review}>Retry</Button></div>}
 {preview&&<>
 {kind==="user"&&<p>The login and personal profile will be removed. Past activity stays attributed to the deleted account.</p>}
 {preview.links.length>0&&<section><h3 className="font-semibold">Linked records</h3><ul>{preview.links.map(l=><li key={l.table+l.column} className="py-2"><details><summary className="cursor-pointer capitalize">{l.table.replaceAll("_"," ")} · {l.count} ({l.column.replaceAll("_"," ")})</summary>
 <ul className="max-h-48 overflow-auto pl-4">{l.examples.map((name,i)=><li key={i}>{name}</li>)}</ul>
 {l.count>l.examples.length&&<p>{l.count-l.examples.length} additional links have no displayed identifier. Review the full list in the source before proceeding.</p>}</details></li>)}</ul></section>}
 {preview.blockers.length?<ul role="alert">{preview.blockers.map(b=><li key={b}>{b}</li>)}</ul>:<>
 <label>Reason<select className="block w-full rounded-md border bg-background p-3" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Select a reason</option><option value="duplicate">Duplicate</option><option value="entered_in_error">Entered by mistake</option><option value="approved_request">Approved deletion request</option></select></label>
 <label>Type <strong>{preview.name}</strong> to confirm<Input autoComplete="off" value={typed} onChange={e=>setTyped(e.target.value)}/></label>
 <Button variant="destructive" disabled={busy||typed!==preview.name||!reason} onClick={remove}>Delete permanently</Button></>}
 </>}
 </DialogContent></Dialog></>
}
