import {useAuth} from '@/hooks/use-auth';
import {useState} from "react";
import {Link} from "wouter";
import {ChevronDown,Layers3} from "lucide-react";
import {departments,departmentKeys,type Department} from "@shared/intake-departments";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {formatBusinessDateTime} from "@shared/crm-format";
import {plainLabel} from "@/lib/plain-label";
import {Button} from "@/components/ui/button";
import {IntakeRecordActions,intakeDeliveryStateLabel,type IntakeKind} from "./IntakeRecordActions";

const sources:Record<IntakeKind,string>={forms:"Forms",merchants:"Applications",applications:"Partner applications",referrals:"Referrals",introductions:"Introductions",merchant_referrals:"Merchant referrals"};
type Row={id:string;name:string|null;status:string|null;receipt_state:string|null;received_at:string;owner:string|null;task_id:number|null;due_at:string|null;deadline_open:boolean;staff_alert_state:string|null};
const filters={recent:"All submissions",attention:"Needs attention",unassigned:"Unassigned",overdue:"Overdue",due_today:"Due today",delivery:"Delivery issues"};
export function DepartmentQueues(){
 const {user}=useAuth();
 const [open,toggle]=useState(false);
 const [team,setTeam]=useState<Department>("sales");
 const [kind,setKind]=useState<IntakeKind>("forms");
 const [view,setView]=useState("recent");
 const [page,setPage]=useState(1);
 const query=new URLSearchParams({team,kind,view,page:String(page)});
 const data=useCrmQuery<{rows:Row[];total:number;recipient?:string}>({
   queryKey:["/api/intake-center/department?"+query],enabled:open,refetchInterval:open?60000:false,
 });
 const total=data.data?.total??0;
 return <section className="rounded-xl border bg-card">
   <button type="button" className="w-full flex items-center text-left gap-3 font-semibold min-h-14 px-4" data-testid="department-queues"
      aria-expanded={open} onClick={()=>toggle(!open)}><Layers3 size={18}/>Department queues<ChevronDown className={"ml-auto "+(open?"rotate-180":"")} size={18}/></button>
   {open&&<div className="border-t min-w-0">
     <div className="flex flex-wrap gap-1 p-3" role="group" aria-label="Department">
       {departmentKeys.map(key=><Button key={key} type="button" variant={team===key?"default":"ghost"} aria-pressed={team===key}
         data-testid={"department-"+key} onClick={()=>{setTeam(key);setKind(departments[key].kinds[0]);setPage(1)}}>{departments[key].title}</Button>)}
     </div>
     <div className="flex flex-wrap gap-3 px-4 pb-3 items-center">
       {departments[team].kinds.length>1&&<select className="rounded-md h-11 border px-2 bg-card text-base md:text-sm" value={kind} aria-label="Source"
         onChange={e=>{setKind(e.target.value as IntakeKind);setPage(1)}}>
         {departments[team].kinds.map(key=><option key={key} value={key}>{sources[key]}</option>)}
       </select>}
       <select className="rounded-md h-11 border px-2 bg-card text-base md:text-sm" value={view} aria-label="Department queue filter" onChange={e=>{setView(e.target.value);setPage(1)}}>
         {Object.entries(filters).map(([key,value])=><option key={key} value={key}>{value}</option>)}
       </select>
       {data.data&&!data.isError&&<p className="text-sm text-muted-foreground">{total} submission{total===1?"":"s"}{user?.role==='admin'&&data.data.recipient?` · Staff alerts go only to ${data.data.recipient}`:''}</p>}
     </div>
     {data.isError?<div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">These submissions could not be loaded.<Button variant="outline" onClick={()=>data.refetch()}>Try again</Button></div>:
      data.isLoading?<p className="p-4" role="status">Loading submissions…</p>:!data.data?.rows.length?<p className="p-4 text-sm text-muted-foreground">{view==="recent"?`Nothing has come in for ${departments[team].title} yet.`:"No submissions match this filter."}</p>:
       <ul className="divide-y border-t">{data.data.rows.map(row=><li key={row.id} className="grid gap-3 p-4 text-sm md:grid-cols-[1.2fr_1fr_1fr_auto] items-center">
         <div className="break-words"><strong className="capitalize">{row.name||sources[kind]}</strong><p className="text-muted-foreground">{formatBusinessDateTime(row.received_at)}</p></div>
         <div className="break-words"><p>{row.owner||"Unassigned"}</p><p className="text-muted-foreground">{row.due_at&&row.deadline_open?"Due "+formatBusinessDateTime(row.due_at):kind==="forms"&&row.status==="claimed"?"Request received":row.status?plainLabel(row.status):"Status not recorded"}</p></div>
         <div>Confirmation email to them<p className="text-muted-foreground">{row.receipt_state?intakeDeliveryStateLabel(row.receipt_state):"None sent"}</p>Alert to staff<p className="text-muted-foreground">{row.staff_alert_state?intakeDeliveryStateLabel(row.staff_alert_state):"None sent"}</p></div>
         <div className="flex items-center flex-wrap gap-2"><IntakeRecordActions kind={kind} id={row.id} label="Review"/>{row.task_id&&<Link className="underline" href={"/dashboard/tasks-appointments?tab=tasks&taskId="+row.task_id}>Open task</Link>}</div>
       </li>)}</ul>}
     {(page>1||total>24)&&<nav aria-label="Department pages" className="flex flex-wrap items-center gap-3 border-t p-3">
       <Button variant="outline" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>
       {!!total&&page<=Math.ceil(total/24)&&<span>Page {page} of {Math.ceil(total/24)}</span>}
       <Button variant="outline" data-testid="department-next" disabled={page*24>=total} onClick={()=>setPage(page+1)}>Next</Button>
     </nav>}
   </div>}
 </section>
}
