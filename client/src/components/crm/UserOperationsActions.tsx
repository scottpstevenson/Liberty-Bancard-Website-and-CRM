import {useEffect,useId,useRef,useState} from "react";
import {plural} from "@shared/crm-format";
import {PermanentDelete,useDeleteAccess} from "./PermanentDelete";
import {ConfirmDialog} from "./ConfirmDialog";
import {CrmDetailDrawer} from "./CrmPresentation";
import {directorySelectClass} from "./DirectoryTableTools";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {requestProblem} from "@/lib/request-problem";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from "@/components/ui/dialog";

export type AccountUser={id:string;firstName:string|null;lastName:string|null;email:string|null;role:string|null;accountState?:string;accountVersion:number;team?:string|null;isTest?:boolean};
export type AccountAction="edit"|"role"|"deactivate"|"reactivate";
const OWNED=[["companies","company","companies"],["contacts","contact","contacts"],["deals","opportunity","opportunities"],["tasks","open task","open tasks"],["tickets","open ticket","open tickets"],["inbox","inbox conversation","inbox conversations"]] as const;
type Impact={inTrash?:boolean;fingerprint:string;user:{version:number};replacements:Array<{id:string;email:string;firstName?:string|null;lastName?:string|null}>}&Record<typeof OWNED[number][0],unknown[]>;
export const personName=(user:{firstName?:string|null;lastName?:string|null;email?:string|null})=>[user.firstName,user.lastName].filter(Boolean).join(" ").trim()||user.email||"Name not recorded";
const ROLES={
 admin:{label:"Administrator",access:"Everything, including user accounts, roles, settings and the audit log."},
 manager:{label:"Manager",access:"Every customer, opportunity, ticket and team report. Can’t manage user accounts or roles."},
 agent:{label:"Sales rep",access:"Only the customers and work they own."},
 merchant:{label:"Merchant",access:"The merchant portal for their own business. No access to the CRM."},
} as const;
export const roleLabel=(role:string|null)=>role&&role in ROLES?ROLES[role as keyof typeof ROLES].label:role?role.charAt(0).toUpperCase()+role.slice(1):"No role";
const roleAccess=(role:string|null)=>role&&role in ROLES?ROLES[role as keyof typeof ROLES].access:"Partner or affiliate pages only. No access to the CRM.";
const refresh=()=>queryClient.invalidateQueries({predicate:q=>/^\/api\/(auth\/user|admin\/users|operations|agents|tasks|tickets|contacts|deals|companies|collaborations|inbox)/.test(String(q.queryKey[0]))});
const ownedCount=(impact:Impact)=>OWNED.reduce((sum,[key])=>sum+impact[key].length,0);
const ownedText=(impact:Impact)=>OWNED.filter(([key])=>impact[key].length).map(([key,one,many])=>plural(impact[key].length,one,many)).join(", ");

type DialogProps={user:AccountUser;onClose:()=>void;onDone:(message:string)=>void};
/** One dialog at a time, owned by the page. The person is frozen when it opens, so a refreshed list cannot swap the subject;
 *  the saved version makes the server refuse a screen that has gone stale. */
export function UserAccountDialogs({action,user,onClose,onDone}:{action:AccountAction|null}&Omit<DialogProps,"user">&{user:AccountUser|null}){
 useOperationsScopeReset(onClose);
 if(!action||!user)return null;
 const props={user,onClose,onDone};
 return action==="edit"?<EditDialog key={user.id} {...props}/>:action==="role"?<RoleDialog key={user.id} {...props}/>:action==="deactivate"?<HandoffDialog key={user.id} {...props}/>:<ReactivateDialog key={user.id} {...props}/>;
}

function EditDialog({user,onClose,onDone}:DialogProps){
 const request=useOperationsRequest(),form=useId();
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[dirty,setDirty]=useState(false);
 async function save(element:HTMLFormElement){
  if(busy)return;setBusy(true);setProblem("");
  const f=new FormData(element);
  try{
   await request("PATCH",`/api/operations/users/${user.id}/profile`,{expectedVersion:user.accountVersion,firstName:f.get("firstName"),lastName:f.get("lastName"),email:f.get("email"),team:f.get("team")||null,isTest:f.get("isTest")==="on"});
   await refresh();onDone("Account details saved.");
  }catch(error){setProblem(requestProblem(error,"The change was not saved. Your entries are still here. Check your connection, then try again."))}finally{setBusy(false)}
 }
 return <CrmDetailDrawer open dirty={dirty} saving={busy} onOpenChange={open=>{if(!open)onClose()}} title="Edit account details" description={`${personName(user)} · role and sign-in are changed separately`}
  footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>{if(!dirty||window.confirm("Discard unsaved account changes?"))onClose()}}>Cancel</Button><Button type="submit" form={form} disabled={busy}>{busy?"Saving…":"Save"}</Button></>}>
  <form id={form} className="space-y-4" onChange={()=>setDirty(true)} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
   <label className="block space-y-1 text-sm font-medium">First name<Input name="firstName" required maxLength={120} defaultValue={user.firstName??""}/></label>
   <label className="block space-y-1 text-sm font-medium">Last name<Input name="lastName" required maxLength={120} defaultValue={user.lastName??""}/></label>
   <label className="block space-y-1 text-sm font-medium">Email<Input name="email" type="email" required maxLength={254} defaultValue={user.email??""} aria-describedby={form+"-email"}/><span id={form+"-email"} className="block text-xs font-normal text-muted-foreground">Can only change while this person owns no work. They sign in with the new address.</span></label>
   <label className="block space-y-1 text-sm font-medium">Team<Input name="team" maxLength={180} defaultValue={user.team??""}/></label>
   <label className="flex min-h-11 items-center gap-2 text-sm"><input name="isTest" type="checkbox" defaultChecked={user.isTest}/>Test account (keeps it out of the staff list)</label>
   {problem&&<p role="alert" className="text-sm text-destructive">{problem}</p>}
  </form>
 </CrmDetailDrawer>;
}

function RoleDialog({user,onClose,onDone}:DialogProps){
 const choices=(Object.keys(ROLES) as Array<keyof typeof ROLES>).filter(role=>role!==user.role);
 const [role,setRole]=useState<keyof typeof ROLES|"">(""),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const name=personName(user),loses=role==="merchant"||(role==="agent"&&user.role!=="merchant");
 const impact=useCrmQuery<Impact>({queryKey:[`/api/operations/users/${user.id}/impact`],enabled:role==="merchant"&&["admin","manager","agent"].includes(user.role??"")});
 const owned=impact.data?ownedCount(impact.data):0;
 async function save(){
  if(!role||busy)return;setBusy(true);setProblem("");
  try{
   await apiRequest("PUT",`/api/admin/users/${user.id}/role`,{role,expectedVersion:user.accountVersion});
   await refresh();onDone(`${name} is now ${/^[AE]/.test(ROLES[role].label)?"an":"a"} ${ROLES[role].label.toLowerCase()}.`);
  }catch(error){
   const stale=/changed\. Reload/.test(error instanceof Error?error.message:"");
   setProblem(stale?"Someone changed this account after you opened it. Close this, check the current role, then try again.":requestProblem(error,"The role was not changed. Check your connection, then try again."));
   if(stale)void refresh();
  }finally{setBusy(false)}
 }
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}><DialogContent data-testid="dialog-change-role">
  <DialogHeader><DialogTitle className="break-words">Change role for {name}</DialogTitle><DialogDescription>{user.email??"No email recorded"}</DialogDescription></DialogHeader>
  <div className="space-y-4 text-sm">
   <label className="block space-y-1 font-medium">New role<select autoFocus className={directorySelectClass+" block w-full font-normal"} value={role} onChange={e=>{setRole(e.target.value as typeof role);setProblem("")}} data-testid="select-new-role"><option value="">Choose a role…</option>{choices.map(key=><option key={key} value={key}>{ROLES[key].label}</option>)}</select></label>
   <dl className="divide-y rounded-md border">
    <div className="p-3"><dt className="font-medium">Now: {roleLabel(user.role)}</dt><dd className="text-muted-foreground">{roleAccess(user.role)}</dd></div>
    {role&&<div className="p-3" data-testid="text-new-role"><dt className="font-medium">After: {ROLES[role].label}</dt><dd className="text-muted-foreground">{ROLES[role].access}</dd></div>}
   </dl>
   {role&&<ul className="list-disc space-y-1 pl-5"><li>{name} is signed out everywhere and signs in again with the new role.</li>{loses&&<li>They lose access to records they don’t own.</li>}{role==="merchant"&&owned>0&&impact.data&&<li className="font-medium text-destructive">They still own {ownedText(impact.data)}. That work stays in their name and they can’t open it. To move it first, choose “Turn off login” instead.</li>}{role==="admin"&&<li>They can change other people’s roles, including yours.</li>}</ul>}
   {problem&&<p role="alert" className="text-destructive">{problem}</p>}
  </div>
  <DialogFooter className="crm-dialog-footer gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="button" disabled={!role||busy||(role==="merchant"&&impact.isLoading)} onClick={()=>void save()} data-testid="button-confirm-role">{busy?"Saving…":role?`Change to ${ROLES[role].label.toLowerCase()}`:"Change role"}</Button></DialogFooter>
 </DialogContent></Dialog>;
}

/** Turning off a login and handing over its work are one step. The same dialog finishes a handover later. */
function HandoffDialog({user,onClose,onDone}:DialogProps){
 const request=useOperationsRequest(),deleteEnabled=useDeleteAccess();
 const receipt=useRef(crypto.randomUUID()),alreadyOff=user.accountState==="deactivated",name=personName(user);
 const impact=useCrmQuery<Impact>({queryKey:[`/api/operations/users/${user.id}/impact`]});
 const [owner,setOwner]=useState(""),[busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[blocked,setBlocked]=useState(false),[leave,setLeave]=useState(false);
 useEffect(()=>{setProblem("");setLeave(false);setBlocked(false)},[owner]);
 const owned=impact.data?ownedCount(impact.data):0,cannotHandOver=blocked||impact.isError;
 async function run(){
  if(busy)return;setBusy(true);setProblem("");
  try{
   if(leave||!owned)await apiRequest("POST",`/api/admin/users/${user.id}/lifecycle`,{action:"deactivate",expectedVersion:impact.data?.user.version??user.accountVersion,...(leave?{leaveWork:true}:{})});
   else await request("POST",`/api/operations/users/${user.id}/handoff`,{replacementId:owner,expectedVersion:impact.data!.user.version,fingerprint:impact.data!.fingerprint,commandId:receipt.current});
   await refresh();
   onDone(alreadyOff?`${name}’s work was handed over.`:leave?`${name}’s login is off. Their work is still in their name.`:owned?`${name}’s work was handed over and the login is off.`:`${name}’s login is off.`);
  }catch(error){
   setProblem(requestProblem(error,"This could not be confirmed. Nothing is assumed to have changed. Reload the page and check the account before trying again."));
   if(owned&&!leave)setBlocked(true);
   receipt.current=crypto.randomUUID();void impact.refetch();
  }finally{setBusy(false)}
 }
 async function stage(restore:boolean){
  setBusy(true);setProblem("");
  try{await request("POST","/api/operations/permanent-delete/user-trash",{userId:user.id,replacementId:restore?user.id:owner,restore});await impact.refetch()}
  catch(error){setProblem(requestProblem(error,"Check that the handover finished and the new owner is right, then try again."))}finally{setBusy(false)}
 }
 const picker=impact.data&&<label className="block space-y-1 font-medium">Who takes over this work?<select className={directorySelectClass+" block w-full font-normal"} value={owner} onChange={e=>setOwner(e.target.value)} data-testid="select-replacement-owner"><option value="">Choose a person…</option>{impact.data.replacements.map(r=><option key={r.id} value={r.id}>{personName(r)}</option>)}</select></label>;
 const ready=impact.data?owned===0?!alreadyOff:leave||!!owner:leave;
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}><DialogContent data-testid="dialog-deactivate-user">
  <DialogHeader><DialogTitle className="break-words">{alreadyOff?`Hand over ${name}’s work`:`Turn off ${name}’s login`}</DialogTitle><DialogDescription>{alreadyOff?"The login stays off. Past activity stays in their name.":"They are signed out everywhere at once. Past activity stays in their name, and you can turn the login back on later."}</DialogDescription></DialogHeader>
  <div className="space-y-4 text-sm">
   {impact.isLoading?<p role="status">Checking what {name} owns…</p>:impact.isError?<p role="alert">{requestProblem(impact.error,"Their work could not be checked, so it can’t be handed over right now.")} <Button type="button" variant="outline" size="sm" onClick={()=>impact.refetch()}>Try again</Button></p>:impact.data&&(owned?<>
    <p><span className="font-medium">{name} owns {ownedText(impact.data)}.</span> All of it moves to the person you choose.</p>{picker}</>:<p>{alreadyOff?`${name} has no work left to hand over.`:`${name} doesn’t own any open work, so there is nothing to hand over.`}</p>)}
   {problem&&<p role="alert" className="text-destructive">{problem}</p>}
   {!alreadyOff&&cannotHandOver&&<label className="flex items-start gap-2 rounded-md border p-3"><input type="checkbox" className="mt-1" checked={leave} onChange={e=>setLeave(e.target.checked)} data-testid="checkbox-leave-work"/><span>Turn off the login now and leave the work in {name}’s name. Finish the handover afterwards from this same menu.</span></label>}
   {deleteEnabled&&alreadyOff&&impact.data&&owned===0&&<section className="space-y-2 border-t pt-4" aria-label="Delete this account">{impact.data.inTrash?<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>void stage(true)}>Restore from Trash</Button><PermanentDelete kind="user" id={user.id} onChanged={()=>{void queryClient.invalidateQueries();onClose()}}/></div>:<>{picker}<Button type="button" variant="destructive" disabled={!owner||busy} onClick={()=>void stage(false)}>Move user to Trash</Button></>}</section>}
   {!deleteEnabled&&<p className="text-muted-foreground">Accounts are never deleted, so the history always shows who did what.</p>}
  </div>
  <DialogFooter className="crm-dialog-footer gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{alreadyOff&&!owned?"Close":"Cancel"}</Button>{!(alreadyOff&&!owned)&&<Button type="button" variant={alreadyOff?"default":"destructive"} disabled={!ready||busy} onClick={()=>void run()} data-testid="button-confirm-deactivate">{busy?"Working…":alreadyOff?"Hand over work":leave||!owned?"Turn off login":"Hand over work and turn off login"}</Button>}</DialogFooter>
 </DialogContent></Dialog>;
}

function ReactivateDialog({user,onClose,onDone}:DialogProps){
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),name=personName(user);
 return <ConfirmDialog open title={`Turn ${name}’s login back on`} description={`${name} can sign in again as ${roleLabel(user.role).toLowerCase()}. Work that was handed over stays with its new owner, and nothing is sent to anyone.`}
  confirmLabel="Turn on login" busy={busy} problem={problem} onClose={onClose} testId="dialog-reactivate-user" onConfirm={async()=>{
   setBusy(true);setProblem("");
   try{await apiRequest("POST",`/api/admin/users/${user.id}/lifecycle`,{action:"reactivate",expectedVersion:user.accountVersion});await refresh();onDone(`${name}’s login is on.`)}
   catch(error){setProblem(requestProblem(error,"The login was not turned on. Check your connection, then try again."))}finally{setBusy(false)}
  }}/>;
}
