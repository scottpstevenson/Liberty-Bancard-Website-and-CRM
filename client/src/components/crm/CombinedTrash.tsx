import {Link} from "wouter";
import {useState} from "react";
import {formatBusinessDateTime} from "@shared/business-time";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useOperationsScopeReset} from "@/hooks/use-operations-request";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {RecoveryActions} from "./RecoveryActions";
import {RecordChangeActions} from "./RecordChangeActions";
import {RequestTrashAction} from "./RequestTrash";
import {WorkTrashAction} from "./WorkTrashPanel";
import {PermanentDelete,useDeleteAccess} from "./PermanentDelete";
import {DraftTrashPanel} from "./DraftTrashPanel";
import {CrmDetailDrawer} from "./CrmPresentation";

const labels={contact:"Contact",deal:"Opportunity",company:"Company",location:"Location",task:"Task",ticket:"Ticket",rfi:"Information request",request:"Intake request",campaign:"Campaign",sequence:"Sequence",user:"User"};
type Row={kind:keyof typeof labels;id:string;label:string;deletedAt:string;deletedBy:string;fence:number};
export function CombinedTrash(){
 const [filter,setFilter]=useState("all"),[search,setSearch]=useState(""),[offset,setOffset]=useState(0),[detail,setDetail]=useState<Row>();
 const [from,setFrom]=useState(""),[until,setUntil]=useState("");
 const invalid=Boolean(from&&until&&from>until);
 const enabled=useDeleteAccess();
 const params=new URLSearchParams({q:search,offset:String(offset),kind:filter});
 if(from)params.set("from",from);
 if(until)params.set("until",until);
 const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/operations/trash?"+params],staleTime:0,enabled:!invalid});
 useOperationsScopeReset(()=>{setFilter("all");setFrom("");setUntil("");setSearch("");setOffset(0);setDetail(undefined)});
 function refresh(){setDetail(undefined);if(offset&&list.data?.rows.length===1)setOffset(offset-25);else void list.refetch()}
 function actions(row:Row){
  const id=Number(row.id),kind=row.kind;
  switch(kind){
   case "task":case "ticket":case "rfi":return <WorkTrashAction restore kind={kind} items={()=>[{id,authorityFence:row.fence}]} onComplete={refresh}/>;
   case "contact":case "deal":return <RecoveryActions kind={kind} ids={[id]} operations={["restore"]} onChanged={refresh}/>;
   case "company":case "location":return <RecordChangeActions kind={kind} ids={[id]} masterAction="restore" onChanged={refresh}/>;
   case "request":return <RequestTrashAction id={row.id} version={row.fence} label={row.label} restore onDone={refresh}/>;
   case "user":return <Link className="underline" href="/dashboard/admin-hub?area=users-access&tab=users">Review the replacement owner in User Management</Link>;
   default:return <Button variant="outline" onClick={()=>setDetail(row)}>Review restore</Button>;
  }
 }
 return <section className="space-y-4" aria-label="All deleted records">
 <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
 <label>Search Trash<Input type="search" placeholder="Record or person who deleted it" maxLength={200} value={search} onChange={e=>{setSearch(e.target.value);setOffset(0)}}/></label>
 <label>Record type<select className="block min-h-11 w-full rounded-md border bg-background px-3" value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0)}}><option value="all">All types</option>{Object.entries(labels).filter(([k])=>k!=="user"||enabled).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Deleted from (Eastern)<Input type="date" value={from} max={until||undefined} onChange={e=>{setFrom(e.target.value);setOffset(0)}}/></label>
 <label>Through (Eastern)<Input type="date" value={until} min={from||undefined} aria-invalid={invalid} onChange={e=>{setUntil(e.target.value);setOffset(0)}}/></label>
 </div>
 {invalid?<p role="alert">Choose an end date on or after the start date.</p>:list.isError?<p role="alert">Trash couldn’t be loaded. <Button onClick={()=>list.refetch()}>Retry</Button></p>:list.isLoading?<p role="status">Loading Trash…</p>:!list.data?.rows.length?<p>No deleted records match this view.</p>:
 <ul className="divide-y">{list.data.rows.map(row=><li key={row.kind+row.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
 <div className="min-w-0 break-words"><span className="text-sm text-muted-foreground">{labels[row.kind]}</span><h3 className="font-semibold">{row.label||labels[row.kind]}</h3>
 <p className="text-sm">Deleted by {row.deletedBy} · <time dateTime={row.deletedAt}>{formatBusinessDateTime(row.deletedAt)}</time></p></div>
 <div className="flex flex-wrap gap-2">{actions(row)}{row.kind!=="request"&&<PermanentDelete kind={row.kind} id={row.kind==="user"?row.id:Number(row.id)} onChanged={refresh}/>}</div>
 </li>)}</ul>}
 <nav className="flex items-center gap-3" aria-label="Trash pages"><Button variant="outline" disabled={!offset} onClick={()=>setOffset(offset-25)}>Previous</Button>Page {offset/25+1}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>setOffset(offset+25)}>Next</Button></nav>
 {detail&&<CrmDetailDrawer open onOpenChange={v=>{if(!v)refresh()}} title={detail.label} description="Review the draft before restoring it."><DraftTrashPanel focusDraft={{id:Number(detail.id),name:detail.label,status:"trashed",kind:detail.kind}}/></CrmDetailDrawer>}
 </section>
}
