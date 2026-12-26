import {useRef,useState} from "react";
import {Link,useLocation,useSearch} from "wouter";
import {Check,ClipboardCheck,LockKeyhole,RefreshCw,UserPlus,UsersRound} from "lucide-react";
import {useAuth} from "@/hooks/use-auth";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest,protectedContextToken} from "@/lib/queryClient";
import {requestProblem} from "@/lib/request-problem";
import {formatBusinessDate,formatBusinessDateTime} from "@shared/crm-format";
import {DetailList} from "@/components/crm/DisclosureRow";
import {PageTabs} from "@/components/crm/PageTabs";
import {Button} from "@/components/ui/button";
import {PageTitle} from "@/components/ui/page-header";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from "@/components/ui/dialog";

type Task={id:number;task:string;createdAt:string;acceptedAt:string|null;declinedAt:string|null;completedAt:string|null};
type Grant={id:number;kind:"company"|"deal";label:string;owner:string;member:string;grantedAt:string;expiresAt:string;tasks:Task[];dealId:number|null;companyId:number|null;summary?:Summary};
type Summary={business:string|null;tradingName?:string|null;industry:string|null;address:string|null;website:string|null;stage?:string;openedAt?:string|null;followUpAt?:string|null;goLiveAt?:string|null;live?:boolean};
type View={rows:Grant[];label?:string;ownerId?:string;people?:{id:string;name:string;email:string}[]};
type RecordRef={kind:"company"|"deal";recordId:number};
const path="/api/collaborations";
const date=(v:string)=>formatBusinessDateTime(v);
const views=[{value:"with-me",label:"Shared with me",testId:"tab-shared-with-me"},{value:"by-me",label:"Shared by me",testId:"tab-shared-by-me"}];
const recordHref=(row:Grant)=>row.kind==="deal"?"/dashboard/pipeline?id="+row.dealId:"/dashboard/companies/"+row.companyId;
const taskProgress=(tasks:Task[])=>{const open=tasks.filter(t=>!t.completedAt&&!t.declinedAt).length;return !tasks.length?"No tasks":open?open+(open===1?" open task":" open tasks"):"All tasks finished"};
function SharedSummary({row}:{row:Grant}){
 const facts=row.summary;
 if(!facts)return null;
 const day=(value:string|null|undefined)=>value?formatBusinessDate(value):null;
 const recorded=(value:string|null|undefined)=>value||"Not recorded";
 return <section aria-label="Summary" className="space-y-3 border-t p-4 text-sm" data-testid="shared-summary">
  <DetailList items={[["Business",recorded(facts.business)],["Trading name",facts.tradingName],["Stage",facts.stage],["Industry",recorded(facts.industry)],
   [row.kind==="deal"?"Location":"Address",recorded(facts.address)],["Website",facts.website],["Opened",day(facts.openedAt)],["Next follow-up",day(facts.followUpAt)],
   [facts.live?"Went live":"Expected to go live",day(facts.goLiveAt)],["Record owner",row.owner]]}/>
  <p className="text-xs text-muted-foreground">Read only. Ask {row.owner} for anything that is not shown here.</p>
 </section>;
}

function Collaboration({target,selected,byMe=false}:{target?:RecordRef;selected?:string;byMe?:boolean}){
 const manages=!!target||byMe;
 const {user}=useAuth();
 const url=path+(target?"?kind="+target.kind+"&recordId="+target.recordId:selected?"?grantId="+encodeURIComponent(selected):byMe?"?by=me":"");
 const read=useCrmQuery<View>({queryKey:[path,url],queryFn:async({signal})=>(await apiRequest("GET",url,undefined,undefined,signal)).json(),staleTime:0,refetchOnMount:"always",refetchOnWindowFocus:true,retry:false});
 const denied=read.isError&&String(read.error?.message).startsWith("404:");
 const data=denied?undefined:read.data;
 const problem=read.isError?(denied?"This record is not available. Your access may have ended.":"Access could not be checked. Try again."):"";
 const [feedback,setFeedback]=useState("");
 const [pending,setPending]=useState(false);

 const [member,setMember]=useState("");
 const [days,setDays]=useState(30);
 const [drafts,setDrafts]=useState<Record<number,string>>({});
 const [title,setTitle]=useState("");
 const [confirm,setConfirm]=useState<number>();
 const [filter,setFilter]=useState("");
 const receipt=useRef({key:"",id:""});
 const inFlight=useRef(false);
 async function send(fields:object,message:string){
  if(!user||inFlight.current)return false;
  const body={...fields,actorId:user.id,accountVersion:user.accountVersion};
  const key=JSON.stringify(body);
  if(receipt.current.key!==key)receipt.current={key,id:crypto.randomUUID()};
  const focused=document.activeElement as HTMLElement|null;
  inFlight.current=true;setPending(true);setFeedback("");
  try{
   await apiRequest("POST",path,{...body,commandId:receipt.current.id});
   receipt.current={key:"",id:""};setFeedback(message);setConfirm(undefined);
   return true;
  }catch(err){setFeedback(requestProblem(err,"This was not confirmed. Check the list below, then try again."));return false}
  finally{
   await read.refetch();inFlight.current=false;setPending(false);
   window.requestAnimationFrame(()=>{if(focused?.isConnected)focused.focus();else if('grantId' in fields){const heading=document.querySelector(`[data-testid="grant-${String(fields.grantId)}"] h2`) as HTMLElement|null;if(heading){heading.tabIndex=-1;heading.focus()}}});
  }
 }
 const list=data?.rows.filter(row=>[row.label,row.owner,row.member,...row.tasks.map(t=>t.task)].join(" ").toLowerCase().includes(filter.trim().toLowerCase()))??[];
 return <div className="space-y-4 min-w-0" data-testid="collaboration">
  {!target&&<header className="flex flex-wrap justify-between items-center gap-3">
    <p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">{byMe?"Records you own or shared, and who can see them. Access ends on the date shown, or when you remove it.":"Records and tasks teammates shared with you. Files, underwriting details, contact details and private notes are not included."}</p>
    {selected?<Link href="/dashboard/shared" className="underline text-sm">All shared records</Link>:
      <Input type="search" className="min-h-11 max-w-sm text-base sm:text-sm" aria-label="Find shared work" placeholder={byMe?"Find a record, teammate or task":"Find a record, owner or task"} value={filter} onChange={e=>setFilter(e.target.value)}/>}
  </header>}
  {target&&<p className="flex gap-2 text-sm text-muted-foreground"><LockKeyhole className="mt-0.5 shrink-0" size={16} aria-hidden="true"/>They see the business name, stage, industry, location and dates, and the tasks below. They do not see people, contact details, amounts, files, underwriting details or private notes. The owner does not change.</p>}
  {feedback&&<p role="status" className="text-sm font-medium">{feedback}</p>}
  {problem&&<div role="alert" className="flex gap-2 items-center flex-wrap text-sm">{problem}<Button variant="outline" onClick={()=>void read.refetch()}><RefreshCw size={15} aria-hidden="true"/> Try again</Button></div>}
   {!data?<p role="status">Checking access…</p>:<>
    {target&&<form className="grid gap-3" onSubmit={async e=>{
      e.preventDefault();
      if(await send({action:"share",days,...target,ownerId:data.ownerId,memberId:member,task:title.trim()||undefined},"Access granted.")){
       setMember("");setTitle("");
      }
    }}>
     <p className="text-sm font-semibold break-words">{data.label}</p>
     <label className="grid gap-1.5 text-sm">Teammate
      <select className="w-full min-w-0 rounded-md border bg-card h-11 px-2 text-base sm:text-sm" value={member} required onChange={e=>setMember(e.target.value)} data-testid="share-teammate">
       <option value="">Choose a teammate</option>
       {data.people?.map(p=><option key={p.id} value={p.id}>{!p.name?p.email:data.people!.filter(other=>other.name===p.name).length>1?p.name+" ("+p.email+")":p.name}</option>)}
      </select>
     </label>
     <label className="grid gap-1.5 text-sm">Access lasts
      <select className="rounded-md border bg-card h-11 px-2 text-base sm:text-sm" value={days} onChange={e=>setDays(Number(e.target.value))}>
       {[1,7,30,90].map(n=><option key={n} value={n}>{n===1?"24 hours":n+" days"}</option>)}
      </select>
     </label>
     <label className="grid gap-1.5 text-sm">Task (optional)
      <Input data-testid="share-task" maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} placeholder="For example, confirm the installation time"/>
     </label>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <small className="text-muted-foreground">Keep sensitive information out of task titles.</small>
      <Button data-testid="confirm-share" disabled={pending||!member||!data.people?.some(x=>x.id===member)}>Share {target.kind}</Button>
     </div>
    </form>}
    {target&&<h3 className="font-semibold text-sm border-t pt-4">People with access ({list.length})</h3>}
    {!list.length&&<div className="rounded-lg border border-dashed text-center px-4 py-7">
      <UsersRound className="mx-auto text-muted-foreground mb-2" size={22}/>
      <p className="text-sm font-medium">{target?"No one else has access yet":filter?"No matching records":byMe?"You have not shared anything":"Nothing shared yet"}</p>
      {!target&&<p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{filter?"Try a different name, or clear the search.":byMe?"Open a company or deal and choose Share to give a teammate access for a limited time.":"When a teammate shares a company or deal with you, it appears here. To share one of yours, open it and choose Share."}</p>}
    </div>}
    <div className={target||selected?"space-y-3":"grid gap-4 items-start xl:grid-cols-2"}>
    {list.map(row=><section key={row.id} className="min-w-0 rounded-xl border bg-card overflow-hidden" data-testid={"grant-"+row.id}>
     <header className="flex justify-between items-center gap-3 p-4">
      <div className="min-w-0 break-words">
       <p className="text-xs text-muted-foreground capitalize">{target?"Collaborator":row.kind}</p>
       <h2 className="font-semibold mt-1">{target?row.member:selected?row.summary?.business||row.label:<Link className="hover:underline" href={byMe?recordHref(row):"/dashboard/shared?grantId="+row.id}>{row.label}</Link>}</h2>
       <p className="text-sm text-muted-foreground mt-1">{target?"Shared "+date(row.grantedAt):byMe?"Shared with "+row.member+" on "+formatBusinessDate(row.grantedAt):selected?"Shared by "+row.owner+" on "+formatBusinessDate(row.grantedAt):"Owner: "+row.owner+" · "+taskProgress(row.tasks)}</p>
       <p className="text-xs text-muted-foreground">Expires {date(row.expiresAt)}</p>
      </div>
      {manages?<Button variant="outline" type="button" disabled={pending} onClick={()=>setConfirm(row.id)}>Remove access</Button>
       :!selected&&<Link className="inline-flex min-h-11 shrink-0 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted" href={"/dashboard/shared?grantId="+row.id} aria-label={"Open "+row.label}>Open</Link>}
     </header>
     {selected&&<SharedSummary row={row}/>}
     {selected&&<h3 className="border-t px-4 py-3 text-sm font-semibold">Shared tasks</h3>}
     {selected&&!row.tasks.length&&<p className="p-4 text-sm text-muted-foreground">No tasks were shared with this record.</p>}
     {confirm===row.id&&<div className="p-4 border-t space-y-3 bg-muted/40">
       <p className="text-sm">Remove {row.member}’s access to this record and its shared tasks? History will be kept.</p>
       <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setConfirm(undefined)}>Cancel</Button>
       <Button variant="destructive" disabled={pending} onClick={()=>send({action:"revoke",grantId:row.id},"Access removed.")}>Remove access</Button></div>
     </div>}
     {row.tasks.map(t=><div key={t.id} className="flex gap-3 items-center border-t flex-wrap p-4">
       {t.completedAt?<Check size={18} className="text-emerald-600"/>:<ClipboardCheck size={18} className="text-muted-foreground"/>}
       <div className="flex-1 min-w-32 break-words"><p className="font-medium text-sm">{t.task}</p>
        <p className="text-xs text-muted-foreground mt-1">{t.declinedAt?"Declined "+date(t.declinedAt):t.completedAt?"Completed "+date(t.completedAt):t.acceptedAt?"Accepted "+date(t.acceptedAt):"Not accepted yet"}</p></div>
       {!manages&&!t.declinedAt&&!t.completedAt&&<div className="flex justify-end gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
       {!t.acceptedAt&&<Button variant="outline" disabled={pending} onClick={()=>send({action:"decline",grantId:row.id,taskId:t.id},"Task declined.")}>Decline</Button>}
       <Button disabled={pending} data-testid={t.acceptedAt?"complete-delegation":"accept-delegation"}
        onClick={()=>send({action:t.acceptedAt?"complete":"accept",grantId:row.id,taskId:t.id},t.acceptedAt?"Task completed.":"Task accepted.")}>
        {t.acceptedAt?"Complete task":"Accept task"}</Button></div>}
     </div>)}
     {manages&&<form className="flex flex-wrap gap-2 border-t p-3" onSubmit={e=>{
      e.preventDefault();const value=String(new FormData(e.currentTarget).get("task")??"").trim();
      if(value)void send({action:"delegate",grantId:row.id,task:value},"Task added.").then(ok=>{if(ok)setDrafts(d=>({...d,[row.id]:""}))});
     }}><Input aria-label={"New task for "+row.member} name="task" value={drafts[row.id]??""} onChange={e=>setDrafts({...drafts,[row.id]:e.target.value})} required maxLength={180} placeholder="Add a task" className="min-w-36 flex-1"/>
      <Button disabled={pending} variant="outline">Add task</Button></form>}
    </section>)}
    </div>
   </>}
 </div>;
}

/** The same sharing form without its own dialog, for a record that is already open in one. */
export function ShareRecordPanel(target:RecordRef){
 return <Collaboration key={protectedContextToken()+target.kind+target.recordId} target={target}/>;
}
export function ShareRecord(target:RecordRef){
 return <Dialog><DialogTrigger asChild><Button variant="outline" data-testid="share-record" className="gap-2"><UserPlus size={16}/>Share {target.kind}</Button></DialogTrigger>
   <DialogContent className="max-w-xl max-h-[88dvh] overflow-y-auto">
    <DialogHeader><DialogTitle>Share this {target.kind}</DialogTitle><DialogDescription>Give a teammate access for a limited time, or remove it.</DialogDescription></DialogHeader>
    <ShareRecordPanel {...target}/>
   </DialogContent></Dialog>
}
export default function SharedWork(){
 const [,navigate]=useLocation();
 const params=new URLSearchParams(useSearch());
 const selected=params.get("grantId")??undefined;
 if(params.getAll("grantId").length>1||(selected!==undefined&&!/^[1-9]\d*$/.test(selected)))return <Link href="/dashboard/shared">This link is not valid. Show all shared records</Link>;
 const byMe=!selected&&params.get("view")==="by-me";
 const page=<Collaboration key={protectedContextToken()+":"+selected+byMe} selected={selected} byMe={byMe}/>;
 return <div className="space-y-4"><PageTitle>Shared records</PageTitle>
  {selected?page:<PageTabs label="Shared records" value={byMe?"by-me":"with-me"} tabs={views} onChange={value=>navigate("/dashboard/shared"+(value==="by-me"?"?view=by-me":""))}>{page}</PageTabs>}
 </div>;
}
