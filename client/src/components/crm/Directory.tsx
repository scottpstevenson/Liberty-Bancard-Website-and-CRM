import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { formatBusinessDateTime } from "@shared/crm-format";
import { Button } from "@/components/ui/button";

const endpoint = "/api/admin/crm-directory";
const views = {
  priority:"Named leaders by website", websites:"All website picks", matched:"Corroborated matches",
  linked:"Linked contacts", holds:"Business matches to review", duplicates:"Grouped duplicates",
  shared:"Shared email groups", people:"Active contacts", businesses:"Businesses", excluded:"Archived and other classes",
};
type Row = {
  affiliation_scope?: "branch" | "parent" | "held" | null;
  parent_name?: string | null; affiliation_evidence?: string | null;
  branch_business_id?: number | null; branch_location_id?: number | null;
  kind:string; source_id:number; label:string; score:number; decision:string; reason:string;
  representative_id:number; company_id:number|null; suggested_id:number|null; primary_contact:number|null;
  shared_email_group:number|null; record_class:string; leadership:boolean; name_match:boolean; domain_match:boolean;
};
type Inventory = Record<"shared_emails"|"archived"|"canonical"|"contacts"|"businesses"|"active"|"in_scope"|"locations"|"people"|"linked"|"matched"|"suggested"|"uncertain"|"reviewable"|"with_primary"|"websites"|"priority",string> & {saved:string|null;items:Row[]};

export function DirectoryPanel(){
  const [view,setView]=useState("priority");
  const [page,setPage]=useState(0);
  const query=useQuery<Inventory>({
    queryKey:[endpoint,view,page],retry:false,refetchOnWindowFocus:false,staleTime:0,
    queryFn:async()=> (await apiRequest("GET",endpoint+"?view="+view+"&page="+page)).json(),
  });
  const refresh=useMutation({
    mutationFn:()=>apiRequest("POST",endpoint+"/refresh",{action:"refresh-directory-v1"}),
    onSuccess:async()=>{setPage(0);await query.refetch();},
  });
  const d=query.data;
  if(!d) return <p>{query.isError?"Could not load directory.":"Loading directory…"}</p>;
  return <div className="space-y-3 pt-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span>{d.saved?"Saved "+formatBusinessDateTime(d.saved):"Nothing saved yet"}</span>
      <Button variant="outline" disabled={refresh.isPending} onClick={()=>refresh.mutate()}>
        {refresh.isPending?"Refreshing…":d.saved?"Refresh inventory":"Build inventory"}
      </Button>
    </div>
    {refresh.isError && <p role="alert">Could not confirm refresh. Reload the directory to check the saved time.</p>}
    {d.saved && <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {Object.entries({"Contact records":d.contacts,"Archived contacts":d.archived,"Canonical businesses":d.canonical,"Shared email groups":d.shared_emails,"Business records":d.businesses,"Active contacts":d.active,
          "Active people after grouping":d.people,"Production and canonical businesses":d.in_scope,
          "Locations after grouping":d.locations,"Linked contacts":d.linked,"Derived matches":d.matched,
          "Possible matches":d.suggested,"Conflicts or ambiguities":d.uncertain,
          "Contacts for review":d.reviewable,"Linked locations with a pick":d.with_primary,
          "Distinct website picks":d.websites,"Named leaders by website":d.priority}).map(([label,value])=>
            <div key={label} className="rounded-md bg-muted p-3"><div className="font-semibold text-lg">{Number(value).toLocaleString()}</div>{label}</div>)}
      </div>
      <p>Refresh after imports or edits. Scores measure evidence only. Review eligibility does not authorize outreach or confirm delivery.</p>
      <details><summary className="cursor-pointer">How scores and matches work</summary>
        Leadership or finance title +40, name in mailbox +20, aligned business email +30, linked business +10. Business scores use the highest linked score. Suppression and review holds apply separately. Exact matches require name, website, street, city and state. Groups preserve the original IDs.
      </details>
      <select aria-label="Directory view" className="max-w-full rounded border bg-background p-2" value={view} onChange={e=>{setView(e.target.value);setPage(0);}}>
        {Object.entries(views).map(([key,title])=><option key={key} value={key}>{title}</option>)}
      </select>
      <div className="overflow-auto max-h-96"><table className="w-full text-left"><thead><tr>
        {["Source","Score","Match","Review status","Group representative"].map(title=><th className="p-2" key={title}>{title}</th>)}
      </tr></thead><tbody>{d.items.slice(0,25).map(x=><tr className="border-t" key={x.kind+x.source_id}>
        <td className="p-2">{x.label}<div className="text-xs first-letter:uppercase">{String(x.kind).replace(/_/g," ")}{x.record_class==="production"?"":", "+(x.record_class==="unknown"?"not classified yet":"test record")}</div></td>
        <td className="p-2">{x.score}<div className="text-xs">{[x.leadership&&"Title",x.name_match&&"Name",x.domain_match&&"Domain"].filter(Boolean).join(" · ")}</div></td>
        <td className="p-2">{x.decision} {x.company_id?"#"+x.company_id:x.suggested_id?"Possible #"+x.suggested_id:""}
          {x.affiliation_scope && <div className="mt-1 text-xs">
            {x.affiliation_scope === "branch" ? (
              <>Branch of {x.parent_name}</>
            ) : x.affiliation_scope === "parent" ? (
              <>Parent company · {x.parent_name} · Branch unconfirmed</>
            ) : "Affiliation unconfirmed"}
            <div className="text-muted-foreground">{x.affiliation_evidence}</div>
          </div>}
        </td>
        <td className="p-2">{x.reason}{x.primary_contact?" · Primary #"+x.primary_contact:""}</td>
        <td className="p-2">#{x.representative_id}{x.shared_email_group && <div>Email group #{x.shared_email_group}</div>}</td></tr>)}</tbody></table>
        {!d.items.length&&<p>No records in this view.</p>}</div>
      <div className="flex items-center gap-3"><Button variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button>Page {page+1}
        <Button variant="outline" disabled={d.items.length<=25} onClick={()=>setPage(page+1)}>Next</Button></div>
    </>}
  </div>;
}

export function Directory(){
  const [open,setOpen]=useState(false);
  return <section className="rounded-lg border p-4">
    <button className="w-full text-left font-semibold" aria-expanded={open} onClick={()=>setOpen(!open)}>
      {open?"▾":"▸"} Business directory and saved scores
    </button>
    {open&&<DirectoryPanel/>}
  </section>;
}
