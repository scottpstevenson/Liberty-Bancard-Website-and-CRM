import {useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {RecoveryActions} from "@/components/crm/RecoveryActions";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

type Row={kind:"contact"|"deal";id:number;label:string;owner:string|null;archivedAt:string;archivedBy:string|null;recordClass:string;version:number|null;updatedAt:string|null};
export default function LocalArchive(){
  const [params,setParams]=useState("offset=0");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [problem,setProblem]=useState("");
  useOperationsScopeReset(()=>{setBusy(false);setMessage("");setProblem("")});
  const offset=Number(new URLSearchParams(params).get("offset"));
  const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/local-archive?"+params]});
  function page(next:number){const q=new URLSearchParams(params);q.set("offset",String(next));setParams(q.toString())}
  return <section className="space-y-4">
    <header><h1>Archive and Trash</h1><p className="text-sm text-muted-foreground">Local records remain recoverable without automatic expiry. Archive and Trash are separate states. Permanent deletion is disabled. Restore retains history and never resumes outreach or changes provider originals.</p></header>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{
      e.preventDefault();const p=new URLSearchParams();
      new FormData(e.currentTarget).forEach((v,k)=>{if(v)p.set(k,String(v))});p.set("offset","0");setParams(p.toString());
    }}>
      <label className="flex-1 min-w-44">Record or owner<Input name="q" maxLength={200}/></label>
      <label>State<select name="state" className="block h-11 bg-card border rounded-md px-3"><option value="archive">Archive</option><option value="trash">Trash</option></select></label>
      <label>Type<select name="kind" className="block h-11 bg-card border rounded-md px-3"><option value="all">All records</option><option value="contact">Contacts</option><option value="deal">Deals</option></select></label>
      <label>Archived by<Input name="by" maxLength={254}/></label>
      <label>From<Input type="date" name="from"/></label><label>Through<Input type="date" name="to"/></label>
      <Button>Search</Button><Button type="reset" variant="outline" onClick={()=>setParams("offset=0")}>Clear</Button>
    </form>
    {message&&<p role="status">{message}</p>}{problem&&<p role="alert">{problem} <Button onClick={()=>list.refetch()}>Refresh</Button></p>}
    {list.isError?<p role="alert">Archive unavailable. Check your dates or try again. <Button onClick={()=>list.refetch()}>Retry</Button></p>:
      list.isLoading?<p role="status">Loading archive…</p>:!list.data?.rows.length?<p>No archived records match this view.</p>:
      <ul className="divide-y bg-card rounded-lg border">{list.data.rows.map(row=><li key={row.kind+row.id} className="p-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="min-w-0 break-words"><span className="text-xs uppercase tracking-wider text-muted-foreground">{row.kind} · {row.recordClass}</span>
          <h2 className="font-semibold">{row.label||"Record #"+row.id}</h2>
          <p className="text-sm text-muted-foreground">{row.owner||"Unassigned"} · Archived {new Date(row.archivedAt).toLocaleDateString()} by {row.archivedBy||"Unknown"}</p>
        </div>
        <RecoveryActions kind={row.kind} ids={[row.id]} operations={["restore"]} onChanged={()=>{setMessage(row.label+" restored.");void list.refetch();if(list.data?.rows.length===1&&offset)page(offset-25)}}/>
      </li>)}</ul>}
    <div className="flex items-center gap-3"><Button variant="outline" disabled={!offset} onClick={()=>page(offset-25)}>Previous</Button>Page {1+offset/25}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>page(offset+25)}>Next</Button></div>
  </section>;
}
