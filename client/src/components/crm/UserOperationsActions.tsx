import {PermanentDelete,useDeleteAccess} from "./PermanentDelete";
import {CrmDetailDrawer} from './CrmPresentation';
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
type User={accountState?:string;id:string;firstName:string|null;lastName:string|null;email:string|null;accountVersion:number;team?:string|null;isTest?:boolean};
type Impact={inTrash?:boolean;fingerprint:string;user:{version:number};contacts:unknown[];deals:unknown[];tasks:unknown[];tickets:unknown[];companies:unknown[];inbox:unknown[];policy:string;replacements:Array<{id:string;email:string;firstName?:string;lastName?:string}>};
export function UserOperationsActions({user}:{user:User}){
 const enabled=useDeleteAccess();
 const [staging,setStaging]=useState(false),[owner,setOwner]=useState("");
 const apiRequest=useOperationsRequest();
 const [mode,setMode]=useState<"edit"|"impact"|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[dirty,setDirty]=useState(false),[status,setStatus]=useState("");
 const receipt=useRef(crypto.randomUUID());
 const impact=useCrmQuery<Impact>({queryKey:[`/api/operations/users/${user.id}/impact`],enabled:mode==="impact"||staging});
 useOperationsScopeReset(()=>{setStaging(false);setOwner("");setMode(null);setBusy(false);setError("");receipt.current=crypto.randomUUID();});
 async function save(form:HTMLFormElement){
  if(busy)return;setBusy(true);setError("");
  const f=new FormData(form);
  try{
   if(mode==="edit")await apiRequest("PATCH",`/api/operations/users/${user.id}/profile`,{expectedVersion:user.accountVersion,firstName:f.get("firstName"),lastName:f.get("lastName"),email:f.get("email"),team:f.get("team")||null,isTest:f.get("isTest")==="on"});
   else{
    if(!impact.data)throw new Error("Load the current impact first.");
    await apiRequest("POST",`/api/operations/users/${user.id}/handoff`,{replacementId:f.get("replacement"),expectedVersion:impact.data.user.version,fingerprint:impact.data.fingerprint,commandId:receipt.current});
   }
   await queryClient.invalidateQueries({predicate:q=>/^\/api\/(auth\/user|admin\/users|operations|tasks|tickets|contacts|deals|companies|collaborations|inbox)/.test(String(q.queryKey[0]))});setStatus("Account change saved.");setDirty(false);setMode(null);receipt.current=crypto.randomUUID();
  }catch(e){setError("Change could not be confirmed. Your form is retained. Refresh the account and review before retrying.")}finally{setBusy(false)}
 }
 const cancel=()=>{if(dirty&&!window.confirm("Discard unsaved account changes?"))return;setMode(null)};
 async function stage(restore:boolean){
  setBusy(true);setError("");
  try{await apiRequest("POST","/api/operations/permanent-delete/user-trash",{userId:user.id,replacementId:restore?user.id:owner,restore});setStatus(restore?"Restored to deactivated accounts.":"User moved to Trash.");await impact.refetch()}
  catch{setError("Check the replacement owner and completed handoff, then retry.")}finally{setBusy(false)}
 }
 return <>{enabled&&user.accountState==="deactivated"&&<><Button variant="outline" onClick={()=>setStaging(!staging)}>Delete user</Button>
 {staging&&<div className="space-y-2">{impact.isLoading?<p>Checking handoff…</p>:impact.isError?<Button onClick={()=>impact.refetch()}>Retry</Button>:impact.data?.inTrash?<><Button disabled={busy} onClick={()=>void stage(true)}>Restore user</Button><PermanentDelete kind="user" id={user.id} onChanged={()=>{setStaging(false);void queryClient.invalidateQueries()}}/></>:<>
 <label>Replacement from completed handoff<select className="block w-full border p-2" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Select replacement</option>{impact.data?.replacements.map(r=><option value={r.id} key={r.id}>{[r.firstName,r.lastName].filter(Boolean).join(" ")||r.email}</option>)}</select></label>
 <Button variant="destructive" disabled={!owner||busy} onClick={()=>void stage(false)}>Move user to Trash</Button></>}{error&&<p role="alert">{error}</p>}</div>}</>}<span role="status" aria-live="polite">{status}</span><div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" data-testid={`edit-user-${user.id}`} aria-label={`Edit account ${user.email??user.id}`} onClick={()=>{setDirty(false);setError("");setMode("edit")}}>Edit</Button><Button size="sm" variant="outline" aria-label={`Account actions for ${user.email??user.id}`} onClick={()=>{setDirty(false);setError("");setMode("impact")}}>Actions / owned work</Button></div>
 <CrmDetailDrawer open={mode!==null} dirty={dirty} saving={busy} onOpenChange={open=>{if(!open&&!busy)setMode(null)}} title={mode==="edit"?"Edit user account":"Review account actions"} description={`${user.email} · ${mode==="edit"?"Profile and team. Role and access changes use the explicit role control.":"Review current owned work before deactivating the login."}`}>
 <form className="space-y-3" onChange={()=>setDirty(true)} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
 {mode==="edit"?<><label className="block">First name<Input name="firstName" required maxLength={120} defaultValue={user.firstName??""}/></label><label className="block">Last name<Input name="lastName" required maxLength={120} defaultValue={user.lastName??""}/></label><label className="block">Email<Input name="email" type="email" required defaultValue={user.email??""}/></label><label className="block">Team<Input name="team" maxLength={180} defaultValue={user.team??""}/></label><label className="flex gap-2"><input name="isTest" type="checkbox" defaultChecked={user.isTest}/>Test identity (directory filter only)</label></>:
 impact.isError?<p role="alert">Impact unavailable. <Button type="button" onClick={()=>impact.refetch()}>Retry</Button></p>:!impact.data?<p role="status">Loading owned work…</p>:<><p>{impact.data.policy}</p><dl className="grid grid-cols-2 gap-2">{(["companies","contacts","deals","tasks","tickets","inbox"] as const).map(k=><div key={k}><dt className="capitalize">{k}</dt><dd>{impact.data![k].length}</dd></div>)}</dl><label className="block">Replacement owner<select name="replacement" required className="block w-full min-h-11 border rounded bg-background">{impact.data.replacements.map(u=><option key={u.id} value={u.id}>{u.email}</option>)}</select></label><label className="flex gap-2"><input type="checkbox" required/>I reviewed this local handoff and session revocation.</label></>}
 {error&&<p role="alert">{error}</p>}<div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancel</Button><Button disabled={busy||(mode==="impact"&&!impact.data)}>{busy?"Saving…":mode==="edit"?"Save profile":"Transfer work and deactivate login"}</Button></div>
 </form></CrmDetailDrawer></>;
}
