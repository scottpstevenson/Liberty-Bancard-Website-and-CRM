import {CombinedTrash} from "@/components/crm/CombinedTrash";
import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {PageTitle} from "@/components/ui/page-header";
import {useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {RecoveryActions} from "@/components/crm/RecoveryActions";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

type Row={kind:"contact"|"deal";id:number;label:string;owner:string|null;archivedAt:string;archivedBy:string|null;recordClass:string;version:number|null;updatedAt:string|null};
import {useAuth} from "@/hooks/use-auth";
import {MasterTrashPanel} from "@/components/crm/MasterTrashPanel";
import {DraftTrashPanel} from "@/components/crm/DraftTrashPanel";
import {WorkTrashPanel} from "@/components/crm/WorkTrashPanel";
import {RequestTrashPanel} from "@/components/crm/RequestTrash";
import {Link,useSearch} from "wouter";

const sections=[
  ["all","All deleted records"],
  ["records","Contacts & deals"],["work","Tasks, tickets & RFIs"],
  ["masters","Companies & locations"],["requests","Requests"],["drafts","Campaigns & sequences"],
] as const;
export default function LocalArchive(){
  const {user}=useAuth();
  const search=new URLSearchParams(useSearch());
  const staff=user?.role==="admin"||user?.role==="manager";
  const available=sections.filter(([key])=>staff||key==="work");
  const current=available.find(([key])=>key===(search.get("section")??(search.get("state")==="archive"?"records":"all")))??available[0];
  return <section className="mx-auto max-w-6xl space-y-5 min-w-0">
    <header className="space-y-2"><PageTitle className="text-2xl font-semibold">Archive and Trash</PageTitle>
      <p className="max-w-3xl text-sm text-muted-foreground">Deleted records go to Trash. Archived records are kept apart from Trash. Restore puts a record back; emails and texts that were stopped do not start again.</p>
    </header>
    {staff&&<nav aria-label="Recovery by record type" className="flex flex-wrap gap-2">
      {available.map(([key,name])=><Link key={key} href={"/dashboard/trash?section="+key} data-testid={"trash-"+key} aria-current={current[0]===key?"page":undefined}
        className={"inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring "+(current[0]===key?"bg-primary text-primary-foreground":"bg-card border hover:bg-muted")}>{name}</Link>)}
    </nav>}
    <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-6" key={user?.id+":"+current[0]}>
      {current[0]==="all"?<CombinedTrash/>:current[0]==="work"?<WorkTrashPanel/>:current[0]==="masters"?<MasterTrashPanel/>:current[0]==="requests"?<RequestTrashPanel/>:current[0]==="drafts"?<DraftTrashPanel/>:<RecordRecovery key={search.toString()} archive={search.get("state")==="archive"}/>}
    </div>
  </section>
}
function RecordRecovery({archive}:{archive:boolean}){
  const initial="offset=0&state="+(archive?"archive":"trash");
  const [params,setParams]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [problem,setProblem]=useState("");
  useOperationsScopeReset(()=>{setBusy(false);setMessage("");setProblem("")});
  const deleted=new URLSearchParams(params).get("state")==="trash";
  const offset=Number(new URLSearchParams(params).get("offset"));
  const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/local-archive?"+params]});
  function page(next:number){const q=new URLSearchParams(params);q.set("offset",String(next));setParams(q.toString())}
  return <section className="space-y-4">
    <h2 className="text-lg font-semibold">Contacts and deals</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{
      e.preventDefault();const p=new URLSearchParams();
      new FormData(e.currentTarget).forEach((v,k)=>{if(v)p.set(k,String(v))});p.set("offset","0");setParams(p.toString());
    }}>
      <label className="flex-1 min-w-44">Record or owner<Input name="q" maxLength={200}/></label>
      <label>State<select name="state" defaultValue={archive?"archive":"trash"} className="block h-11 bg-card border rounded-md px-3"><option value="archive">Archive</option><option value="trash">Trash</option></select></label>
      <label>Type<select name="kind" className="block h-11 bg-card border rounded-md px-3"><option value="all">Both types</option><option value="contact">Contacts</option><option value="deal">Deals</option></select></label>
      <label>Changed by<Input name="by" maxLength={254}/></label>
      <label>From<Input type="date" name="from"/></label><label>Through<Input type="date" name="to"/></label>
      <Button>Search</Button><Button type="reset" variant="outline" onClick={()=>setParams(initial)}>Clear</Button>
    </form>
    {message&&<p role="status">{message}</p>}{problem&&<p role="alert">{problem} <Button onClick={()=>list.refetch()}>Refresh</Button></p>}
    {list.isError?<p role="alert">Records unavailable. Check your dates or try again. <Button onClick={()=>list.refetch()}>Retry</Button></p>:
      list.isLoading?<p role="status">Loading records…</p>:!list.data?.rows.length?<p>No {deleted?"deleted":"archived"} records match this view.</p>:
      <ul className="divide-y bg-card rounded-lg border">{list.data.rows.map(row=><li key={row.kind+row.id} className="p-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="min-w-0 break-words"><span className="text-xs uppercase tracking-wider text-muted-foreground">{row.kind} · {row.recordClass}</span>
          <h2 className="font-semibold">{row.label||"Record #"+row.id}</h2>
          <p className="text-sm text-muted-foreground">{row.owner||"Unassigned"} · {deleted?"Deleted":"Archived"} {new Date(row.archivedAt).toLocaleDateString()} by {row.archivedBy||"Unknown"}</p>
        </div>
        {deleted&&<PermanentDelete kind={row.kind} id={row.id} onChanged={()=>void list.refetch()}/>}<RecoveryActions kind={row.kind} ids={[row.id]} operations={["restore"]} onChanged={()=>{setMessage(row.label+" restored.");void list.refetch();if(list.data?.rows.length===1&&offset)page(offset-25)}}/>
      </li>)}</ul>}
    <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={!offset} onClick={()=>page(offset-25)}>Previous</Button>Page {1+offset/25}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>page(offset+25)}>Next</Button></div>
  </section>;
}
