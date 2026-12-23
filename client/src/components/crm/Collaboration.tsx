import {useEffect,useRef,useState} from "react";
import {Link,useSearch} from "wouter";
import {Check,ClipboardCheck,LockKeyhole,RefreshCw,UserPlus,UsersRound} from "lucide-react";
import {useAuth} from "@/hooks/use-auth";
import {apiRequest,protectedContextToken} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from "@/components/ui/dialog";

type Task={id:number;task:string;createdAt:string;acceptedAt:string|null;declinedAt:string|null;completedAt:string|null};
type Grant={id:number;kind:"company"|"deal";label:string;owner:string;member:string;grantedAt:string;expiresAt:string;tasks:Task[]};
type View={rows:Grant[];label?:string;ownerId?:string;people?:{id:string;name:string;email:string}[]};
type RecordRef={kind:"company"|"deal";recordId:number};
const path="/api/collaborations";
const date=(v:string)=>new Date(v).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});

function Collaboration({target,selected}:{target?:RecordRef;selected?:string}){
 const {user}=useAuth();
 const url=path+(target?"?kind="+target.kind+"&recordId="+target.recordId:selected?"?grantId="+encodeURIComponent(selected):"");
 const [data,setData]=useState<View>();
 const [problem,setProblem]=useState("");
 const [feedback,setFeedback]=useState("");
 const [pending,setPending]=useState(false);
 const [reload,setReload]=useState(0);
 const [member,setMember]=useState("");
 const [days,setDays]=useState(30);
 const [drafts,setDrafts]=useState<Record<number,string>>({});
 const [title,setTitle]=useState("");
 const [confirm,setConfirm]=useState<number>();
 const [filter,setFilter]=useState("");
 const receipt=useRef({key:"",id:""});
 const inFlight=useRef(false);
 useEffect(()=>{
  let controller:AbortController|undefined;
  let active=true;
  async function refresh(){
   controller?.abort();
   if(document.hidden){setData(undefined);return}
   const current=controller=new AbortController();
   try{
    const response=await fetch(url,{credentials:"include",cache:"no-store",signal:current.signal});
    if(!response.ok)throw new Error(String(response.status));
    const result:View=await response.json();
    if(active&&!current.signal.aborted){setProblem("");setData(result);
     setDrafts(current=>Object.fromEntries(result.rows.filter(row=>current[row.id]).map(row=>[row.id,current[row.id]])))}
   }catch(error){
    if(!active||current.signal.aborted)return;
    setData(undefined);setFeedback("");setProblem((error as Error).message==="404"?
     target?"Sharing requires an active owner and a verified record.":"Access ended or this record is unavailable.":"Unable to check access. Try again.");
   }
  }
  refresh();
  const timer=window.setInterval(refresh,10000);
  const hide=()=>{controller?.abort();setData(undefined)};
  window.addEventListener("focus",refresh);window.addEventListener("pagehide",hide);window.addEventListener("pageshow",refresh);
  document.addEventListener("visibilitychange",refresh);
  return ()=>{active=false;controller?.abort();clearInterval(timer);window.removeEventListener("focus",refresh);
   window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[url,reload]);
 async function send(fields:object,message:string){
  if(!user||inFlight.current)return false;
  const body={...fields,actorId:user.id,accountVersion:user.accountVersion};
  const key=JSON.stringify(body);
  if(receipt.current.key!==key)receipt.current={key,id:crypto.randomUUID()};
  inFlight.current=true;setPending(true);setFeedback("");
  try{
   await apiRequest("POST",path,{...body,commandId:receipt.current.id});
   receipt.current={key:"",id:""};setFeedback(message);setConfirm(undefined);
   return true;
  }catch{setFeedback("Change not confirmed. Check the current access and task status before retrying.");return false}
  finally{setData(undefined);setReload(n=>n+1);inFlight.current=false;setPending(false)}
 }
 const list=data?.rows.filter(row=>[row.label,row.owner,...row.tasks.map(t=>t.task)].join(" ").toLowerCase().includes(filter.trim().toLowerCase()))??[];
 return <div className="space-y-4 min-w-0" data-testid="collaboration">
  {!target&&<header className="flex flex-wrap justify-between items-center gap-3">
    <div><h1>Shared with me</h1><p className="text-sm text-muted-foreground mt-1">Record summaries and tasks that teammates shared with you.</p></div>
    {selected?<Link href="/dashboard/shared" className="underline text-sm">All shared records</Link>:
      <Input className="max-w-sm" aria-label="Find shared work" placeholder="Find a record, owner or task" value={filter} onChange={e=>setFilter(e.target.value)}/>}
  </header>}
  <div className="flex gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
    <LockKeyhole className="shrink-0 mt-0.5" size={16} aria-hidden="true"/>
    <p>{target?"Only the summary and tasks below are shared. Ownership, assigned agent and commission stay the same.":"Your access is limited to this shared view."} Files, underwriting details and private notes stay restricted.</p>
  </div>
  {feedback&&<p role="status" className="text-sm font-medium">{feedback}</p>}
  {problem?<div role="alert" className="flex gap-2 items-center flex-wrap text-sm">{problem}<Button variant="outline" onClick={()=>setReload(n=>n+1)}><RefreshCw size={15}/> Retry</Button></div>:
   !data?<p role="status">Checking access…</p>:<>
    {target&&<form className="grid gap-3" onSubmit={async e=>{
      e.preventDefault();
      if(await send({action:"share",days,...target,ownerId:data.ownerId,memberId:member,task:title.trim()||undefined},"Access granted.")){
       setMember("");setTitle("");
      }
    }}>
     <p className="text-sm font-semibold break-words">{data.label}</p>
     <label className="grid gap-1.5 text-sm">Teammate
      <select className="w-full min-w-0 rounded-md border bg-card h-11 px-2" value={member} required onChange={e=>setMember(e.target.value)} data-testid="share-teammate">
       <option value="">Choose a teammate</option>
       {data.people?.map(p=><option key={p.id} value={p.id}>{p.name?p.name+" · ":""}{p.email}</option>)}
      </select>
     </label>
     <label className="grid gap-1.5 text-sm">Access duration
      <select className="rounded-md border bg-card h-11 px-2" value={days} onChange={e=>setDays(Number(e.target.value))}>
       {[1,7,30,90].map(n=><option key={n} value={n}>{n===1?"24 hours":n+" days"}</option>)}
      </select>
     </label>
     <label className="grid gap-1.5 text-sm">Task (optional)
      <Input data-testid="share-task" maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Confirm installation window"/>
     </label>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <small className="text-muted-foreground">Keep sensitive information out of task titles.</small>
      <Button data-testid="confirm-share" disabled={pending||!member||!data.people?.some(x=>x.id===member)}>Share {target.kind}</Button>
     </div>
    </form>}
    {target&&<h3 className="font-semibold text-sm border-t pt-4">People with access · {list.length}</h3>}
    {!list.length&&<div className="rounded-lg border border-dashed text-center px-4 py-7">
      <UsersRound className="mx-auto text-muted-foreground mb-2" size={22}/>
      <p className="text-sm font-medium">{target?"No collaborators added":filter?"No matching records":"Nothing shared yet"}</p>
    </div>}
    <div className={target?"space-y-3":"grid gap-4 items-start xl:grid-cols-2"}>
    {list.map(row=><section key={row.id} className="min-w-0 rounded-xl border bg-card overflow-hidden" data-testid={"grant-"+row.id}>
     <header className="flex justify-between items-center gap-3 p-4">
      <div className="min-w-0 break-words">
       <p className="text-xs text-muted-foreground capitalize">{target?"Collaborator":row.kind}</p>
       <h2 className="font-semibold mt-1">{target?row.member:<Link className="hover:underline" href={"/dashboard/shared?grantId="+row.id}>{row.label}</Link>}</h2>
       <p className="text-sm text-muted-foreground mt-1">{target?"Shared "+date(row.grantedAt):"Owner · "+row.owner}</p>
       <p className="text-xs text-muted-foreground">Expires {date(row.expiresAt)}</p>
      </div>
      {target&&<Button variant="outline" type="button" disabled={pending} onClick={()=>setConfirm(row.id)}>Revoke</Button>}
     </header>
     {confirm===row.id&&<div className="p-4 border-t space-y-3 bg-muted/40">
       <p className="text-sm">Remove {row.member}’s access to this record and its shared tasks? History will be kept.</p>
       <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setConfirm(undefined)}>Cancel</Button>
       <Button variant="destructive" disabled={pending} onClick={()=>send({action:"revoke",grantId:row.id},"Access revoked.")}>Remove access</Button></div>
     </div>}
     {row.tasks.map(t=><div key={t.id} className="flex gap-3 items-center border-t flex-wrap p-4">
       {t.completedAt?<Check size={18} className="text-emerald-600"/>:<ClipboardCheck size={18} className="text-muted-foreground"/>}
       <div className="flex-1 min-w-32 break-words"><p className="font-medium text-sm">{t.task}</p>
        <p className="text-xs text-muted-foreground mt-1">{t.declinedAt?"Declined "+date(t.declinedAt):t.completedAt?"Completed "+date(t.completedAt):t.acceptedAt?"Accepted "+date(t.acceptedAt):"Awaiting acceptance"}</p></div>
       {!target&&!t.declinedAt&&!t.acceptedAt&&<Button variant="outline" disabled={pending} onClick={()=>send({action:"decline",grantId:row.id,taskId:t.id},"Task declined.")}>Decline</Button>}
       {!target&&!t.declinedAt&&!t.completedAt&&<Button disabled={pending} data-testid={t.acceptedAt?"complete-delegation":"accept-delegation"}
        onClick={()=>send({action:t.acceptedAt?"complete":"accept",grantId:row.id,taskId:t.id},t.acceptedAt?"Task completed.":"Task accepted.")}>
        {t.acceptedAt?"Complete task":"Accept task"}</Button>}
     </div>)}
     {target&&<form className="flex flex-wrap gap-2 border-t p-3" onSubmit={e=>{
      e.preventDefault();const value=String(new FormData(e.currentTarget).get("task")??"").trim();
      if(value)void send({action:"delegate",grantId:row.id,task:value},"Task delegated.").then(ok=>{if(ok)setDrafts(d=>({...d,[row.id]:""}))});
     }}><Input aria-label={"New task for "+row.member} name="task" value={drafts[row.id]??""} onChange={e=>setDrafts({...drafts,[row.id]:e.target.value})} required maxLength={180} placeholder="Add a task" className="min-w-36 flex-1"/>
      <Button disabled={pending} variant="outline">Delegate</Button></form>}
    </section>)}
    </div>
   </>}
 </div>;
}

export function ShareRecord(target:RecordRef){
 return <Dialog><DialogTrigger asChild><Button variant="outline" data-testid="share-record" className="gap-2"><UserPlus size={16}/>Share {target.kind}</Button></DialogTrigger>
   <DialogContent className="max-w-xl max-h-[88dvh] overflow-y-auto">
    <DialogHeader><DialogTitle>Collaborators</DialogTitle><DialogDescription>Grant or remove access for one {target.kind}.</DialogDescription></DialogHeader>
    <Collaboration key={protectedContextToken()+target.kind+target.recordId} target={target}/>
   </DialogContent></Dialog>
}
export default function SharedWork(){
 const params=new URLSearchParams(useSearch());
 const selected=params.get("grantId")??undefined;
 if(params.getAll("grantId").length>1||(selected!==undefined&&!/^[1-9]\d*$/.test(selected)))return <Link href="/dashboard/shared">Invalid link. Show shared records</Link>;
 return <Collaboration key={protectedContextToken()+":"+selected} selected={selected}/>;
}
