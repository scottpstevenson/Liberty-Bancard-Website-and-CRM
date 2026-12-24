import { Link as DashboardLink } from "wouter";
import {PageTitle} from "@/components/ui/page-header";
import {useState} from "react";
import {useQuery,useMutation} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {CrmPage} from "@/components/crm/CrmPresentation";

const base="/api/admin/crm-directory";
const queues={ranked:"Best per website",leaders:"Named leaders",alternatives:"Other contacts",matching:"Match review",missing:"Businesses needing contacts",companies:"All businesses",contacts:"All contacts"};
const fields=["businesses","contacts","uncovered","reviewable","picks","leaders","strong","volumes","validated"] as const;
type Metric=typeof fields[number];
type Group=Record<Metric,string>&{industry:string;region:string;saved:string};
const factors={volume_points:"Monthly volume",role_points:"Decision role",industry_points:"Industry",ownership_points:"Independent",site_points:"Recent site evidence",email_points:"Recent email validation",address_points:"Location",phone_points:"Direct phone"};
type Merchant=Record<keyof typeof factors,number>&{
  source_id:number;kind:string;company_id:number|null;best_contact:number|null;company:string;host:string;
  region:string;industry:string;industry_source:string;person:string;title:string;phone:string;main_phone:string;decision:string;reason:string;
  score:number;identity_score:number;queue:string;volume:string;basis:string;email_status:string;
  evidence_at:string;email_validation_updated_at:string;last_contacted_at:string;last_contact_channel:string;call_attempts:number;suggested_id:number|null;
};
type ResponseData={ready:boolean;groups:Group[];items:Merchant[]};
const fmt=(n:number)=>n.toLocaleString("en-US");
const date=(s:string)=>s?new Date(s).toLocaleDateString():"Unknown";
const sum=(rows:Group[],key:Metric)=>rows.reduce((n,g)=>n+Number(g[key]),0);
const labels=(rows:Group[],key:"region"|"industry")=>Array.from(new Set(rows.map(g=>g[key]))).sort();

function guidance(x:Merchant){
  if(x.queue==="held")return "Hold · "+x.reason;
  if(x.queue==="match review"||x.decision==="review")return "Compare the business name and physical location";
  if(x.queue==="needs contact")return "Find a decision-maker in existing records";
  if(!x.role_points)return "Confirm who handles payments";
  if(!x.volume_points)return "Confirm monthly card volume";
  return "Review processing costs and equipment needs";
}
function payments(s:string){
  switch(s){
    case "Auto repair":case "Automotive":return "Repair invoices, deposits and high-ticket payments";
    case "Healthcare and dental":case "Medical spas":return "Patient balances and recurring plans";
    case "Restaurants":case "Food and beverage":return "Table payments, tips and POS integration";
    case "Construction and trades":return "Deposits, progress billing and remote invoices";
    case "Retail":return "Checkout speed and terminal costs";
    case "Fitness and recreation":return "Membership renewals and failed payments";
    case "Salons and spas":return "Appointment deposits and tips";
    default:return "Confirm payment channels and statement fees";
  }
}
function Entry({x}:{x:Merchant}){
  const id=x.kind==="contact"?x.source_id:x.best_contact;
  return <details className="group border-t">
    <summary className="grid cursor-pointer grid-cols-[3rem_1fr] items-center gap-3 px-3 py-4 hover:bg-muted/50 md:grid-cols-[3rem_2fr_1.3fr_1.6fr]">
      <strong className="rounded-lg bg-accent p-2 text-center text-accent-foreground">{x.score}</strong>
      <div className="min-w-0 break-words"><strong>{x.company||x.host||"Unnamed record"}</strong><p className="text-muted-foreground">{x.person||"No selected contact"} {x.title&&" · "+x.title}</p></div>
      <div className="col-start-2 md:col-auto">{x.industry} · {x.region}</div>
      <div className="col-start-2 md:col-auto">{guidance(x)} <span aria-hidden>⌄</span></div>
    </summary>
    <div className="grid gap-5 bg-muted/40 p-5 md:grid-cols-2">
      <div className="space-y-2 break-words">
        <strong>{x.kind} #{x.source_id} · {x.decision} {x.company_id&&"#"+x.company_id}</strong>
        {x.suggested_id&&<p>Possible business #{x.suggested_id}</p>}
        <p>{x.host||"No website"} · {x.phone||x.main_phone||"No phone"}</p>
        <p>Industry evidence · {x.industry_source}</p>
        <p>Monthly volume · {x.volume||"Unknown"} {x.volume&&"("+x.basis+")"}</p>
        <p>Payment needs to check · {payments(x.industry)}</p>
        <p>Email status · {x.email_status||"Unknown"} · Checked {date(x.email_validation_updated_at)}</p>
        <p>Last contact · {date(x.last_contacted_at)} {x.last_contact_channel} · Calls {x.call_attempts??"unknown"}</p>
        <p>Record updated · {date(x.evidence_at)}</p>
        {id&&<DashboardLink className="inline-block font-semibold underline" href={"/dashboard/contacts/"+id}>Open contact history</DashboardLink>}
      </div>
      <div><strong>Opportunity {x.score}/100 · Directory {x.identity_score}/100</strong>
        {Object.entries(factors).map(([k,v])=><div className="flex justify-between border-b py-1" key={k}><span>{v}</span><span>{x[k as keyof typeof factors]||"No points"}</span></div>)}
      </div>
    </div>
  </details>;
}

export default function MerchantOpportunities(){
  const [filter,set]=useState({industry:"",region:"",queue:"ranked",page:"0",search:""});
  const [text,type]=useState("");
  const [dimension,groupBy]=useState<"industry"|"region">("industry");
  const change=(next:Partial<typeof filter>)=>set({...filter,page:"0",...next});
  const query=useQuery<ResponseData>({queryKey:[base+"/merchants",filter],retry:false,refetchOnWindowFocus:false,
    queryFn:async()=> (await apiRequest("GET",base+"/merchants?"+new URLSearchParams(filter))).json()});
  const build=useMutation({mutationFn:()=>apiRequest("POST",base+"/refresh",{action:"refresh-directory-v1"}),
    onSuccess:()=>query.refetch(),onError:()=>query.refetch()});
  const data=query.data;
  const groups=data?.groups??[];
  const scope=groups.filter(g=>(!filter.region||g.region===filter.region)&&(!filter.industry||g.industry===filter.industry));
  const rows=labels(scope,dimension).map(label=>({label,groups:scope.filter(g=>g[dimension]===label)}))
    .sort((a,b)=>sum(b.groups,"picks")-sum(a.groups,"picks"));
  const control="min-w-0 max-w-full rounded-md border bg-background px-3 py-2";
  return <CrmPage className="space-y-5 text-sm">
    <DashboardLink href="/dashboard/contacts-leads?tab=people" className="text-muted-foreground">← People</DashboardLink>
    <header className="flex flex-wrap items-center justify-between gap-3"><div><PageTitle className="text-2xl font-semibold">Merchant Opportunities</PageTitle>
      <p className="text-muted-foreground">{groups.length?"Saved "+new Date(groups[0].saved).toLocaleString():"CRM inventory"} · Internal review only</p></div>
      {data&&<Button disabled={build.isPending} onClick={()=>build.mutate()}>{build.isPending?"Updating…":data.ready?"Refresh scores":"Build scores"}</Button>}</header>
    {build.isError&&<p role="alert">Could not confirm refresh. Check the saved time before retrying.</p>}
    {query.isError&&<Button onClick={()=>query.refetch()}>Retry inventory</Button>}
    {query.isLoading&&<p role="status">Loading scores…</p>}
    {data?.ready&&<>
      <div className="flex flex-wrap gap-2">{(["industry","region"] as const).map(k=><select key={k} className={control} aria-label={k==="industry"?"Industry":"State"} value={filter[k]} onChange={e=>change({[k]:e.target.value})}>
        <option value="">{k==="industry"?"All industries":"All states"}</option>{labels(groups,k).map(v=><option key={v}>{v}</option>)}</select>)}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{([["picks","Website picks"],["leaders","Named leaders"],["strong","Score 40+"],["uncovered","Businesses needing contacts"]] as const).map(([k,v],i)=>
        <div key={k} className={"rounded-xl border p-4 "+(!i?"bg-slate-900 text-white":"")}><p>{v}</p><strong className="text-2xl tabular-nums">{fmt(sum(scope,k))}</strong></div>)}</div>
      <section className="rounded-xl border p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Inventory by {dimension==="industry"?"industry":"state"}</h2>
        <Button variant="outline" onClick={()=>groupBy(dimension==="industry"?"region":"industry")}>{dimension==="industry"?"Show states":"Show industries"}</Button></div>
        <div className="max-h-72 overflow-auto"><table className="w-full text-right tabular-nums"><thead className="sticky top-0 bg-background"><tr>
          <th className="p-2 text-left">{dimension==="industry"?"Industry":"State"}</th>{["Businesses","Contacts","Reviewable","Website picks","Named leaders","40+","Volume scored","Recently validated"].map(h=><th key={h} className="whitespace-nowrap p-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map(r=><tr key={r.label} className="border-t"><td className="p-2 text-left">{r.label}</td>{fields.filter(k=>k!=="uncovered").map(k=><td key={k} className="p-2">{fmt(sum(r.groups,k))}</td>)}</tr>)}</tbody></table></div>
        <p className="mt-3 text-xs text-muted-foreground">One reviewable contact per website. The last four columns describe those picks. State uses business location first, then contact state. No permission to send is implied.</p>
      </section>
      <details><summary className="cursor-pointer font-semibold">Scoring and evidence</summary><p className="mt-2">Monthly volume up to 25, decision role 20, industry up to 15, independent ownership 10, recent website signals 10, recently validated aligned email 10, location 5 and direct phone 5. Unknowns earn zero. Estimates receive 50–90% weight. Website and email signals use a 90-day window. Florida breaks score ties. Scores are for prioritization only.</p></details>
      <section className="rounded-xl border">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3"><select className={control} aria-label="Review list" value={filter.queue} onChange={e=>change({queue:e.target.value})}>{Object.entries(queues).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
          <form className="flex min-w-0 gap-2" onSubmit={e=>{e.preventDefault();change({search:text.trim()})}}><input className={control} aria-label="Search list" placeholder="Business, website or name" maxLength={100} value={text} onChange={e=>type(e.target.value)}/><Button variant="outline">Search list</Button></form></div>
        {data.items.slice(0,50).map(x=><Entry key={x.kind+x.source_id} x={x}/>)}
        {!data.items.length&&<p className="p-4">No results for these filters.</p>}
        <div className="flex items-center justify-between border-t p-3"><Button variant="outline" disabled={filter.page==="0"} onClick={()=>change({page:String(Number(filter.page)-1)})}>Previous</Button>Page {Number(filter.page)+1} · 50 per page<Button variant="outline" disabled={data.items.length<=50} onClick={()=>change({page:String(Number(filter.page)+1)})}>Next</Button></div>
      </section>
    </>}
  </CrmPage>;
}
