import {PageTitle} from "@/components/ui/page-header";
import {companyOrigin} from "@/lib/company-return";
import {useState} from "react";
import {Link,useSearch} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
import {plainError} from "@/lib/report-error";
import {apiRequest} from "@/lib/queryClient";
import {recruitmentStages,recruitmentOptions,type RecruitmentRow,type RecruitmentStage} from "@shared/partner-recruitment";
type Board={rows:RecruitmentRow[];counts:{stage:string;total:number}[];referralPolicy?:string};
export default function PartnerRecruitment(){
 const selection=new URLSearchParams(useSearch()).get('opportunityId');
 const [stage,setStage]=useState(""),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const query=useCrmQuery<Board>({queryKey:["/api/records/recruitment?"+new URLSearchParams({page:String(page),...(selection?{opportunityId:selection}:{}),...(stage?{stage}:{})})]});
 const counts=query.data?.counts??[],total=selection?(query.data?.rows.length??0):counts.filter(c=>!stage||c.stage===stage).reduce((n,c)=>n+c.total,0);
 const countOf=(s:string)=>{const n=counts.filter(c=>!s||c.stage===s).reduce((sum,c)=>sum+c.total,0);return query.data&&!query.isError&&n?` (${n})`:"";};
 async function move(row:RecruitmentRow,next:RecruitmentStage){
  if(busy||!window.confirm((next==="Declined"?"Decline "+row.name:"Move "+row.name+" to "+next)+"?"))return;
  setBusy(true);
  try{
    await apiRequest("POST","/api/records/recruitment/"+row.id,{expectedStage:row.stage,expectedUpdatedAt:new Date(row.updatedAt).toISOString(),stage:next,commandId:crypto.randomUUID()});
    setMessage(row.name+" moved to "+next+".");
    if(page>1&&stage&&query.data?.rows.length===1)setPage(page-1);else await query.refetch();
  }catch(e){setMessage(plainError(e));}
  finally{setBusy(false);}
 }
 return <section className="space-y-4 text-sm">
  <header><PageTitle className="text-2xl font-semibold">Partner recruitment</PageTitle><p className="mt-1 text-muted-foreground">People and firms you are signing up to refer merchants.</p></header>
  <label className="block sm:hidden"><span className="mb-1 block font-medium">Stage</span><select className="block min-h-11 w-full rounded-md border bg-background px-3 text-base" value={stage} onChange={e=>{setStage(e.target.value);setPage(1)}} data-testid="select-recruitment-stage">{["",...recruitmentStages].map(s=><option key={s} value={s}>{(s||"All stages")+countOf(s)}</option>)}</select></label>
  <div className="hidden flex-wrap gap-2 sm:flex">{["",...recruitmentStages].map(s=><Button key={s} variant={stage===s?"default":"outline"} aria-pressed={stage===s} onClick={()=>{setStage(s);setPage(1)}}>{(s||"All stages")+countOf(s)}</Button>)}</div>
  {selection&&<p>Showing one recruitment record. <Link className="underline" href="/dashboard/partner-recruitment">Show all</Link></p>}<p role="status">{message}</p>
  {query.isError?<p role="alert">Recruitment could not be loaded. <Button variant="outline" className="min-h-11" onClick={()=>query.refetch()}>Try again</Button></p>:!query.data?<p role="status">Loading recruitment…</p>:<>
  {!query.data.rows.length&&<p className="rounded-lg border p-5">No one at this stage. To add someone, open an early deal in <Link href="/dashboard/pipeline" className="underline">Sales</Link> and mark it as partner recruitment.</p>}
  {query.data.rows.map(r=><article key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
    <div className="mr-auto min-w-0 break-words"><h2 className="text-base font-semibold">{r.name}</h2><p className="text-muted-foreground">{r.stage}, {r.ownerName||r.owner||"no owner"}</p>
    {r.companyId&&<Link state={companyOrigin()} className="inline-flex min-h-11 items-center underline" href={"/dashboard/companies/"+r.companyId}>View company</Link>}
    <details><summary className="inline-flex min-h-11 cursor-pointer items-center">Merchants they referred</summary>{r.referralGroups?.length?r.referralGroups.map(group=><section key={group.orgId} className="space-y-2 py-2"><h3 className="font-medium">{group.orgName}</h3><ul>{group.merchants.map(m=><li key={m.id} className="py-1"><Link className="underline" href={`/dashboard/pipeline?id=${m.id}`}>{m.name||'Unnamed deal'}</Link>, {m.stage}</li>)}</ul>{!group.merchants.length&&<p>No merchants referred yet.</p>}{group.hasMore&&<p>First five merchants. Open the partner organization to see the rest.</p>}</section>):<p>No recorded partner organization connects this person to a referred merchant yet. Link them on the Partner organizations page.</p>}{r.moreReferralGroups&&<p>First five organizations. See the rest on the Partner organizations page.</p>}</details></div>
    {recruitmentOptions(r.stage).map(next=><Button className="min-h-11" disabled={busy} key={next} variant={next==="Declined"?"outline":"default"} onClick={()=>void move(r,next)}>{next==="Declined"?"Decline":"Move to "+next}</Button>)}
  </article>)}
  {(page>1||total>25)&&<div className="flex items-center gap-2 [&_button]:min-h-11"><Button variant="outline" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>Page {page}<Button variant="outline" disabled={page*25>=total} onClick={()=>setPage(page+1)}>Next</Button></div>}</>}
 </section>;
}
