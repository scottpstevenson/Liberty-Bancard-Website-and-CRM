import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useRef,useState} from "react";
import {useAuth} from "@/hooks/use-auth";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useArchiveReview} from "@/components/crm/ArchiveReview";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {RotateCcw} from "lucide-react";

type Row={kind:"contact"|"deal";id:number;label:string;owner:string|null;archivedAt:string;archivedBy:string|null;recordClass:string;version:number|null;updatedAt:string|null};
export default function LocalArchive(){
  const operationsRequest=useOperationsRequest();
  const {user}=useAuth();
  const [params,setParams]=useState("offset=0");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [problem,setProblem]=useState("");
  useOperationsScopeReset(()=>{setBusy(false);setMessage("");setProblem("")});
  const receipt=useRef({key:"",id:""});
  const {dialog,review}=useArchiveReview();
  const offset=Number(new URLSearchParams(params).get("offset"));
  const list=useCrmQuery<{rows:Row[];hasNext:boolean}>({queryKey:["/api/local-archive?"+params]});
  function page(next:number){const q=new URLSearchParams(params);q.set("offset",String(next));setParams(q.toString())}
  async function restore(row:Row){
    if(busy||!user)return;
    setBusy(true);setProblem("");setMessage("");
    try{
      const preview=await (await operationsRequest("POST","/api/operations/recovery/preview",{kind:row.kind,operation:"restore",ids:[row.id],filterSnapshot:Object.fromEntries(new URLSearchParams(params))})).json();
      if(preview.blocked)throw new Error(preview.results.find((r:any)=>r.reason)?.reason??"Restore is blocked.");
      if(!await review({kind:row.kind,ids:[row.id],action:"restore"}))return;
      const key=JSON.stringify([user.id,user.accountVersion,row.kind,preview.fingerprint]);
      if(receipt.current.key!==key)receipt.current={key,id:crypto.randomUUID()};
      await operationsRequest("POST","/api/operations/recovery/confirm",{commandId:receipt.current.id,selectionId:preview.id,fingerprint:preview.fingerprint,confirmed:true});
      setMessage(row.label+" restored.");receipt.current={key:"",id:""};
      await queryClient.invalidateQueries({predicate:q=>/^\/api\/(local-archive|contacts|deals|tasks|kpi|home|search)/.test(String(q.queryKey[0]))});
      if(list.data?.rows.length===1&&offset)page(offset-25);
    }catch(e){setProblem(e instanceof Error?e.message:"Restore could not be confirmed. Refresh the archive to check whether the record changed.")}finally{setBusy(false)}
  }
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
        <Button data-testid={`restore-${row.kind}-${row.id}`} disabled={busy} variant="outline" onClick={()=>restore(row)}><RotateCcw size={16} className="mr-2"/>Restore</Button>
      </li>)}</ul>}
    <div className="flex items-center gap-3"><Button variant="outline" disabled={!offset} onClick={()=>page(offset-25)}>Previous</Button>Page {1+offset/25}<Button variant="outline" disabled={!list.data?.hasNext} onClick={()=>page(offset+25)}>Next</Button></div>
    {dialog}
  </section>;
}
