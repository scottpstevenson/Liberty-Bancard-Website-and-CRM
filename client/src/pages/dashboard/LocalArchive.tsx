import {CombinedTrash} from "@/components/crm/CombinedTrash";
import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {PageTitle} from "@/components/ui/page-header";
import {useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {RecoveryActions} from "@/components/crm/RecoveryActions";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {TrashFilters,trashField} from "@/components/crm/TrashFilters";
import {useStaffNames} from "@/hooks/use-staff-names";
import {formatBusinessDateTime} from "@shared/crm-format";

type Row={kind:"contact"|"deal";id:number;label:string;owner:string|null;archivedAt:string;archivedBy:string|null;recordClass:string;version:number|null;updatedAt:string|null};
import {useAuth} from "@/hooks/use-auth";
import {MasterTrashPanel} from "@/components/crm/MasterTrashPanel";
import {DraftTrashPanel} from "@/components/crm/DraftTrashPanel";
import {WorkTrashPanel} from "@/components/crm/WorkTrashPanel";
import {RequestTrashPanel} from "@/components/crm/RequestTrash";
import {Link,useSearch} from "wouter";

const sections=[
  ["all","All deleted records","All"],
  ["records","Contacts and deals","Contacts"],["work","Tasks, tickets and information requests","Work"],
  ["masters","Companies and locations","Companies"],["requests","Requests","Requests"],["drafts","Campaigns and sequences","Campaigns"],
] as const;
export default function LocalArchive(){
  const {user}=useAuth();
  const search=new URLSearchParams(useSearch());
  const staff=user?.role==="admin"||user?.role==="manager";
  const available=sections.filter(([key])=>staff||key==="work");
  const current=available.find(([key])=>key===(search.get("section")??(search.get("state")==="archive"?"records":"all")))??available[0];
  return <section className="mx-auto max-w-6xl space-y-4 min-w-0">
    <header className="space-y-2"><PageTitle className="text-2xl font-semibold">Archive and Trash</PageTitle>
      <p className="max-w-3xl text-sm text-muted-foreground">Restoring puts a record back where it was. Emails, texts and reminders that were stopped do not start again.</p>
    </header>
    {staff&&<nav aria-label="Recovery by record type" className="flex flex-wrap gap-2">
      {available.map(([key,name,short])=><Link key={key} href={"/dashboard/trash?section="+key} data-testid={"trash-"+key} aria-current={current[0]===key?"page":undefined}
        aria-label={name} className={"inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring "+(current[0]===key?"bg-primary text-primary-foreground":"bg-card border hover:bg-muted")}><span className="md:hidden">{short}</span><span className="max-md:hidden">{name}</span></Link>)}
    </nav>}
    <div className="min-w-0" key={user?.id+":"+current[0]}>
      {current[0]==="all"?<CombinedTrash/>:current[0]==="work"?<WorkTrashPanel/>:current[0]==="masters"?<MasterTrashPanel/>:current[0]==="requests"?<RequestTrashPanel/>:current[0]==="drafts"?<DraftTrashPanel/>:<RecordRecovery key={search.toString()} archive={search.get("state")==="archive"}/>}
    </div>
  </section>
}
function RecordRecovery({archive}:{archive:boolean}){
  const initial="offset=0&state="+(archive?"archive":"trash");
  const [params,setParams]=useState(initial);
  const [formKey,setFormKey]=useState(0);
  const nameOf=useStaffNames(),current=new URLSearchParams(params),deleted=current.get("state")==="trash";
  const offset=Number(current.get("offset"));
  const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/local-archive?"+params]});
  function page(next:number){const q=new URLSearchParams(params);q.set("offset",String(next));setParams(q.toString())}
  return <section className="space-y-4">
    <h2 className="text-lg font-semibold">Contacts and deals</h2>
    <form key={formKey} className="space-y-3" onSubmit={e=>{
      e.preventDefault();const p=new URLSearchParams();
      new FormData(e.currentTarget).forEach((v,k)=>{if(v)p.set(k,String(v))});p.set("offset","0");setParams(p.toString());
    }}>
      <TrashFilters testId="trash-record-filters" count={["by","from","to"].filter(key=>current.get(key)).length+Number((current.get("kind")??"all")!=="all")}
        search={<label>Search<Input name="q" type="search" className="mt-1 min-h-11 font-normal" placeholder="Record or owner" maxLength={200}/></label>}>
        <label className="text-sm font-medium">Show<select name="state" defaultValue={archive?"archive":"trash"} className={trashField}><option value="archive">Archived</option><option value="trash">In Trash</option></select></label>
        <label className="text-sm font-medium">Type<select name="kind" className={trashField}><option value="all">Contacts and deals</option><option value="contact">Contacts</option><option value="deal">Deals</option></select></label>
        <label className="text-sm font-medium">Changed by<Input name="by" className="mt-1 min-h-11 font-normal" maxLength={254}/></label>
        <label className="text-sm font-medium">From<Input type="date" name="from" className="mt-1 min-h-11 font-normal"/></label><label className="text-sm font-medium">To<Input type="date" name="to" className="mt-1 min-h-11 font-normal"/></label>
      </TrashFilters>
      <div className="flex gap-2"><Button className="min-h-11">Search</Button>{params!==initial&&<Button type="button" className="min-h-11" variant="ghost" onClick={()=>{setParams(initial);setFormKey(k=>k+1)}}>Clear</Button>}</div>
    </form>
    {list.isError?<p role="alert">These records could not be loaded. Check the dates, or try again. <Button variant="outline" className="min-h-11" onClick={()=>list.refetch()}>Try again</Button></p>:
      list.isLoading?<p role="status">Loading records…</p>:!list.data?.rows.length?<p className="py-6 text-muted-foreground">{params!==initial?`No ${deleted?"deleted":"archived"} records match these filters.`:deleted?"No contacts or deals are in Trash.":"No contacts or deals are archived."}</p>:
      <ul className="divide-y rounded-lg border bg-card">{list.data.rows.map(row=><li key={row.kind+row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 break-words"><p className="text-sm text-muted-foreground">{row.kind==="deal"?"Deal":"Contact"}{row.recordClass==="production"?"":row.recordClass==="unknown"?", not approved yet":", test record"}</p>
          <h3 className="font-semibold">{row.label||"Name not recorded"}</h3>
          <p className="text-sm text-muted-foreground">{deleted?"Deleted":"Archived"} by {row.archivedBy?nameOf(row.archivedBy):"someone not recorded"}, {formatBusinessDateTime(row.archivedAt)}. {row.owner?`Owner: ${nameOf(row.owner)}`:"No owner"}.</p>
        </div>
        <div className="flex flex-wrap gap-2"><RecoveryActions kind={row.kind} ids={[row.id]} operations={["restore"]} onChanged={()=>{void list.refetch();if(list.data?.rows.length===1&&offset)page(offset-25)}}/>{deleted&&<PermanentDelete kind={row.kind} id={row.id} onChanged={()=>void list.refetch()}/>}</div>
      </li>)}</ul>}
    {(offset>0||list.data?.hasNext)&&<div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={!offset} onClick={()=>page(offset-25)}>Previous</Button>Page {1+offset/25}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>page(offset+25)}>Next</Button></div>}
  </section>;
}
