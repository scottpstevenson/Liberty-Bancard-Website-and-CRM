import {PageTitle} from "@/components/ui/page-header";
import {companyOrigin} from "@/lib/company-return";
import {useState} from "react";
import {Link,useSearch} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
import {apiRequest} from "@/lib/queryClient";
import {recruitmentStages,recruitmentOptions,type RecruitmentRow,type RecruitmentStage} from "@shared/partner-recruitment";
type Board={rows:RecruitmentRow[];counts:{stage:string;total:number}[];referralPolicy?:string};
export default function PartnerRecruitment(){
 const selection=new URLSearchParams(useSearch()).get('opportunityId');
 const [stage,setStage]=useState(""),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const query=useCrmQuery<Board>({queryKey:["/api/records/recruitment?"+new URLSearchParams({page:String(page),...(selection?{opportunityId:selection}:{}),...(stage?{stage}:{})})]});
 const counts=query.data?.counts??[],total=selection?(query.data?.rows.length??0):counts.filter(c=>!stage||c.stage===stage).reduce((n,c)=>n+c.total,0);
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
  {selection&&<p>Showing the selected recruitment opportunity. <Link className="underline" href="/dashboard/partner-recruitment">Show all recruitment</Link></p>}<p role="status">{message}</p><p className="text-sm text-muted-foreground">{query.data?.referralPolicy}</p>
  {query.isError?<p role="alert">Could not load recruitment. <Button onClick={()=>query.refetch()}>Retry</Button></p>:!query.data?<p role="status">Loading opportunities…</p>:<>
  {!query.data.rows.length&&<p className="rounded-lg border p-5">No opportunities in this view. Review an early sales opportunity in <Link href="/dashboard/pipeline" className="underline">Sales</Link> to classify it as partner recruitment.</p>}
  {query.data.rows.map(r=><article key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
    <div className="mr-auto min-w-0 break-words"><h2 className="font-semibold">{r.name}</h2><p>{r.stage} · {r.ownerName||(r.owner?"Owner name unavailable":"Unassigned")}</p>
    {r.companyId&&<Link state={companyOrigin()} className="underline" href={"/dashboard/companies/"+r.companyId}>View company</Link>}
    <details className="mt-3"><summary className="cursor-pointer min-h-11">Referred merchant opportunities</summary>{r.referralGroups?.length?r.referralGroups.map(group=><section key={group.orgId} className="space-y-2 py-2"><h3 className="font-medium">{group.orgName}</h3><ul>{group.merchants.map(m=><li key={m.id} className="py-1"><Link className="underline" href={`/dashboard/pipeline?id=${m.id}`}>{m.name||'Unnamed merchant opportunity'}</Link> · {m.stage}</li>)}</ul>{!group.merchants.length&&<p>No authorized merchant opportunities are explicitly referred by this organization.</p>}{group.hasMore&&<p>First five merchants. Open the partner workspace to review further referrals.</p>}</section>):<p>No recorded partner organization connects this recruitment opportunity to merchant referrals. Review the company relationship in the partner workspace; names alone do not establish a referral.</p>}{r.moreReferralGroups&&<p>First five organizations. Review further company associations in the partner workspace.</p>}</details></div>
    {recruitmentOptions(r.stage).map(next=><Button disabled={busy} key={next} variant={next==="Declined"?"outline":"default"} onClick={()=>void move(r,next)}>{next==="Declined"?"Decline":"Move to "+next}</Button>)}
  </article>)}
  <div className="flex items-center gap-2"><Button variant="outline" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>Page {page}<Button variant="outline" disabled={page*25>=total} onClick={()=>setPage(page+1)}>Next</Button></div></>}
 </section>;
}
