import {PageTitle} from "@/components/ui/page-header";
import {companyOrigin} from "@/lib/company-return";
import {useState} from "react";
import {Link} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
import {apiRequest} from "@/lib/queryClient";
import {recruitmentStages,recruitmentOptions,type RecruitmentRow,type RecruitmentStage} from "@shared/partner-recruitment";
type Board={rows:RecruitmentRow[];counts:{stage:string;total:number}[]};
export default function PartnerRecruitment(){
 const [stage,setStage]=useState(""),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const query=useCrmQuery<Board>({queryKey:["/api/records/recruitment?"+new URLSearchParams({page:String(page),...(stage?{stage}:{})})]});
 const counts=query.data?.counts??[],total=counts.filter(c=>!stage||c.stage===stage).reduce((n,c)=>n+c.total,0);
 async function move(row:RecruitmentRow,next:RecruitmentStage){
  if(busy||!window.confirm("Move "+row.name+" to "+next+"? This updates the local partner pipeline only."))return;
  setBusy(true);
  try{
    await apiRequest("POST","/api/records/recruitment/"+row.id,{expectedStage:row.stage,expectedUpdatedAt:new Date(row.updatedAt).toISOString(),stage:next,commandId:crypto.randomUUID()});
    setMessage(row.name+" moved to "+next+".");
    if(page>1&&stage&&query.data?.rows.length===1)setPage(page-1);else await query.refetch();
  }catch(e){setMessage(e instanceof Error?e.message:"Could not update. Refresh and retry.");}
  finally{setBusy(false);}
 }
 return <section className="space-y-4 p-4 md:p-6">
  <header><PageTitle className="text-2xl font-semibold">Partner recruitment</PageTitle><p className="text-sm text-muted-foreground">Review potential partners separately from merchant deals and partner referrals.</p></header>
  <div className="flex flex-wrap gap-2">{["",...recruitmentStages].map(s=><Button key={s} variant={stage===s?"default":"outline"} aria-pressed={stage===s} onClick={()=>{setStage(s);setPage(1)}}>{s||"All stages"} {query.data&&!query.isError?counts.filter(c=>!s||c.stage===s).reduce((n,c)=>n+c.total,0):"—"}</Button>)}</div>
  <p role="status">{message}</p>
  {query.isError?<p role="alert">Could not load recruitment. <Button onClick={()=>query.refetch()}>Retry</Button></p>:!query.data?<p role="status">Loading opportunities…</p>:<>
  {!query.data.rows.length&&<p className="rounded-lg border p-5">No opportunities in this view. Review an early sales opportunity in <Link href="/dashboard/pipeline" className="underline">Sales</Link> to classify it as partner recruitment.</p>}
  {query.data.rows.map(r=><article key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
    <div className="mr-auto min-w-0 break-words"><h2 className="font-semibold">{r.name}</h2><p>{r.stage} · {r.owner||"Unassigned"}</p>
    {r.companyId&&<Link state={companyOrigin()} className="underline" href={"/dashboard/companies/"+r.companyId}>View company</Link>}</div>
    {recruitmentOptions(r.stage).map(next=><Button disabled={busy} key={next} variant={next==="Declined"?"outline":"default"} onClick={()=>void move(r,next)}>{next==="Declined"?"Decline":"Move to "+next}</Button>)}
  </article>)}
  <div className="flex items-center gap-2"><Button variant="outline" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>Page {page}<Button variant="outline" disabled={page*25>=total} onClick={()=>setPage(page+1)}>Next</Button></div></>}
 </section>;
}
