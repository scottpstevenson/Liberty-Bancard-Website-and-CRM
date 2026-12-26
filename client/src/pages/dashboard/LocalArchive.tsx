import {CombinedTrash} from "@/components/crm/CombinedTrash";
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
import {WorkTrashPanel} from "@/components/crm/WorkTrashPanel";
import {Link,useSearch} from "wouter";

/** Archived contacts and deals were never deleted, so they stay out of Trash and have their own list here. */
export default function LocalArchive(){
  const {user}=useAuth();
  const search=useSearch();
  const staff=user?.role==="admin"||user?.role==="manager";
  const archive=staff&&new URLSearchParams(search).get("state")==="archive";
  return <section className="mx-auto max-w-6xl space-y-4 min-w-0">
    <header className="space-y-2"><PageTitle className="text-2xl font-semibold">{archive?"Archived contacts and deals":"Trash"}</PageTitle>
      <p className="max-w-3xl text-sm text-muted-foreground">Restoring puts a record back where it was. Emails, texts and reminders that were stopped do not start again.{" "}
        {staff&&<Link href={archive?"/dashboard/trash":"/dashboard/trash?state=archive"} className="text-primary underline underline-offset-2" data-testid={archive?"link-trash":"link-archived"}>{archive?"Back to Trash":"Archived contacts and deals"}</Link>}</p>
    </header>
    <div className="min-w-0" key={user?.id+":"+archive}>{!staff?<WorkTrashPanel/>:archive?<ArchivedRecords/>:<CombinedTrash/>}</div>
  </section>
}
function ArchivedRecords(){
  const initial="offset=0&state=archive";
  const [params,setParams]=useState(initial);
  const [formKey,setFormKey]=useState(0);
  const nameOf=useStaffNames(),current=new URLSearchParams(params);
  const offset=Number(current.get("offset"));
  const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/local-archive?"+params]});
  function page(next:number){const q=new URLSearchParams(params);q.set("offset",String(next));setParams(q.toString())}
  return <section className="space-y-4">
    <form key={formKey} className="space-y-3" onSubmit={e=>{
      e.preventDefault();const p=new URLSearchParams();
      new FormData(e.currentTarget).forEach((v,k)=>{if(v)p.set(k,String(v))});p.set("offset","0");p.set("state","archive");setParams(p.toString());
    }}>
      <TrashFilters testId="trash-record-filters" count={["by","from","to"].filter(key=>current.get(key)).length+Number((current.get("kind")??"all")!=="all")}
        search={<label>Search<Input name="q" type="search" className="mt-1 min-h-11 font-normal" placeholder="Record or owner" maxLength={200}/></label>}>
        <label className="text-sm font-medium">Type<select name="kind" className={trashField}><option value="all">Contacts and deals</option><option value="contact">Contacts</option><option value="deal">Deals</option></select></label>
        <label className="text-sm font-medium">Changed by<Input name="by" className="mt-1 min-h-11 font-normal" maxLength={254}/></label>
        <label className="text-sm font-medium">From<Input type="date" name="from" className="mt-1 min-h-11 font-normal"/></label><label className="text-sm font-medium">To<Input type="date" name="to" className="mt-1 min-h-11 font-normal"/></label>
      </TrashFilters>
      <div className="flex gap-2"><Button className="min-h-11">Search</Button>{params!==initial&&<Button type="button" className="min-h-11" variant="ghost" onClick={()=>{setParams(initial);setFormKey(k=>k+1)}}>Clear</Button>}</div>
    </form>
    {list.isError?<p role="alert">These records could not be loaded. Check the dates, or try again. <Button variant="outline" className="min-h-11" onClick={()=>list.refetch()}>Try again</Button></p>:
      list.isLoading?<p role="status">Loading records…</p>:!list.data?.rows.length?<p className="py-6 text-muted-foreground">{params!==initial?"No archived records match these filters.":"No contacts or deals are archived."}</p>:
      <ul className="divide-y rounded-lg border bg-card">{list.data.rows.map(row=><li key={row.kind+row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 break-words"><p className="text-sm text-muted-foreground">{row.kind==="deal"?"Deal":"Contact"}{row.recordClass==="production"?"":row.recordClass==="unknown"?", not approved yet":", test record"}</p>
          <h3 className="font-semibold">{row.label||"Name not recorded"}</h3>
          <p className="text-sm text-muted-foreground">Archived by {row.archivedBy?nameOf(row.archivedBy):"someone not recorded"}, {formatBusinessDateTime(row.archivedAt)}. {row.owner?`Owner: ${nameOf(row.owner)}`:"No owner"}.</p>
        </div>
        <div className="flex flex-wrap gap-2"><RecoveryActions kind={row.kind} ids={[row.id]} operations={["restore"]} onChanged={()=>{void list.refetch();if(list.data?.rows.length===1&&offset)page(offset-25)}}/></div>
      </li>)}</ul>}
    {(offset>0||list.data?.hasNext)&&<div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={!offset} onClick={()=>page(offset-25)}>Previous</Button>Page {1+offset/25}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>page(offset+25)}>Next</Button></div>}
  </section>;
}
