import { formatBusinessDate, formatBusinessDateTime, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import { Link as DashboardLink } from "wouter";
import {PageTitle} from "@/components/ui/page-header";
import {useState} from "react";
import { RefreshCw, Search } from "lucide-react";
import {keepPreviousData,useQuery,useMutation} from "@tanstack/react-query";
import {toast} from "@/hooks/use-toast";
import {apiRequest} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Skeleton} from "@/components/ui/skeleton";
import {CrmPage} from "@/components/crm/CrmPresentation";
import {DirectoryFreshnessNotice} from "@/components/crm/DirectoryFreshness";
import type {DirectoryFreshness} from "@shared/directory-snapshot";
import {ReadAge, ReadProblem} from "@/components/crm/ReadAge";
import {nextActionLabel,nextActionReason} from "@/lib/directory-words";
import {useOwnerNames} from "@/hooks/use-owner-names";
import {plainLabel} from "@/lib/plain-label";

const base="/api/admin/crm-directory";
/** Priorities rebuild every night, so more than 30 hours means one was missed. */
const isOverADayOld=(saved:string|null|undefined)=>!!saved&&Date.now()-new Date(saved).getTime()>30*3_600_000;
const queues={work:"Requests and commitments",ready:"Ready for review",check_email:"Needs email check",research:"Needs research",ranked:"Best contact per website",leaders:"Named leaders",alternatives:"Other contacts",matching:"Matches to review",missing:"Businesses needing contacts",companies:"All businesses",contacts:"All contacts"};
const fields=["businesses","contacts","uncovered","reviewable","picks","leaders","strong","checks","volumes","validated"] as const;
type Metric=typeof fields[number];
type Group=Record<Metric,string>&{industry:string;region:string;saved:string};
const factors={volume_points:"Monthly volume",role_points:"Decision role",industry_points:"Industry",ownership_points:"Independent",site_points:"Recent site evidence",email_points:"Recent email validation",address_points:"Location",phone_points:"Phone"};
type Merchant=Record<keyof typeof factors,number>&{
  source_id:number;kind:string;company_id:number|null;best_contact:number|null;company:string;host:string;
  region:string;industry:string;industry_source:string;person:string;title:string;phone:string;main_phone:string;decision:string;reason:string;
  score:number;action:string;action_owner:string|null;due_at:string|null;action_reason:string;identity_score:number;queue:string;volume:string;basis:string;email_status:string;email_coverage?:string;domain_status?:string;domain_checked_at?:string;
  evidence_at:string;email_validation_updated_at:string;last_contacted_at:string;last_contact_channel:string;call_attempts:number;suggested_id:number|null;
};
type ResponseData={ready:boolean;groups:Group[];items:Merchant[];freshness?:DirectoryFreshness};
const PAGE=50;
const fmt=(n:number)=>n.toLocaleString("en-US");
const date=(s:string)=>s?formatBusinessDate(s):NOT_RECORDED;
const sum=(rows:Group[],key:Metric)=>rows.reduce((n,g)=>n+Number(g[key]),0);
const labels=(rows:Group[],key:"region"|"industry")=>Array.from(new Set(rows.map(g=>g[key]))).sort();
const known=(v:string,missing:string)=>!v||v==="Unknown"?missing:v;

const guidance=(x:Merchant)=>nextActionReason(x.action_reason);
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
const coverageLabels:Record<string,string>={missing:"No email",unvalidated:"Unvalidated",stale:"Validation expired",current:"Recently validated",unusable:"Unusable format or address",other:"Other validation result"};
const domainLabels:Record<string,string>={ok:"Mail server listed",a_only:"Address record only",dead_domain:"No mail route",dns_indeterminate:"DNS inconclusive"};
type Coverage=Record<"missing"|"unvalidated"|"stale"|"current"|"unusable"|"other"|"total",number>&{
  screening?:{total:number;domains:number;checkedAt:string;ok:number;a_only:number;dead_domain:number;dns_indeterminate:number}
};
function EmailCoverage({generation,reload}:{generation?:string;reload:()=>void}){
  const url=base+"/email-coverage";
  const query=useQuery<Coverage>({queryKey:[url,generation],staleTime:60000,retry:false,refetchOnWindowFocus:false,
    queryFn:async()=> (await apiRequest("GET",url)).json()});
  const save=useMutation({mutationFn:async(file:File)=>{
    if(file.size>70000) throw Error("Unexpected file");
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary="";
    for(const byte of bytes) binary+=String.fromCharCode(byte);
    await apiRequest("POST",url,{archive:btoa(binary)});
  },onSuccess:()=>{reload();return query.refetch();}});
  const d=query.data;
  if(!d) return query.isError?<ReadProblem error={query.error} subject="Email coverage" onRetry={()=>void query.refetch()} retrying={query.isFetching}/>:<Skeleton className="h-20 w-full"/>;
  const audit=d.screening;
  return <section aria-label="Email coverage" className="space-y-3 rounded-xl border bg-card p-4">
    <h2 className="font-semibold">Email coverage · {fmt(d.total)} ready by phone alone</h2>
    <p className="text-muted-foreground">All regions and industries, independent of list filters. Phone qualification does not establish email consent.</p>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{(["unvalidated","missing","stale","unusable","other","current"] as const).map(k=>
      <div key={k}><dt className="text-muted-foreground">{coverageLabels[k]}</dt><dd className="text-lg font-semibold tabular-nums">{fmt(d[k])}</dd></div>)}</dl>
    {audit?<div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">Domain screening · {date(audit.checkedAt)} · {fmt(audit.total)} contacts across {fmt(audit.domains)} domains</h3>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{(["ok","a_only","dead_domain","dns_indeterminate"] as const).map(k=>
        <div key={k}><dt className="text-muted-foreground">{domainLabels[k]}</dt><dd className="font-semibold tabular-nums">{fmt(audit[k])}</dd></div>)}</dl>
      <p className="text-muted-foreground">These counts reflect the screened group on that date. A mail server does not confirm individual mailboxes.</p>
    </div>:<div><label>Import approved domain screening <input type="file" accept=".gz" disabled={save.isPending} onChange={e=>{const file=e.target.files?.[0];if(file)save.mutate(file);e.target.value="";}}/></label>
      {save.isError&&<p role="alert">Could not confirm the import. Check the file and contact selection.</p>}</div>}
  </section>;
}
function Entry({x}:{x:Merchant}){
  const ownerName=useOwnerNames();
  const id=x.kind==="contact"?x.source_id:x.best_contact;
  const facts:[string,string][]=[
    ["Evidence score",String(x.score)+" / 100"],
    ["Website",x.host||NOT_RECORDED],
    ["Phone",x.phone_points===5?formatPhone(x.main_phone):x.phone?formatPhone(x.phone):NOT_RECORDED],
    ["Monthly volume",x.volume?x.volume+(x.basis&&x.basis!=="Recorded"?` (${x.basis.replace(" · ",", ").toLowerCase()} confidence)`:""):NOT_RECORDED],
    ["Payment needs to ask about",payments(x.industry)],
    ["Industry comes from",(x.industry_source||NOT_RECORDED).replace(" · ",", ")],
    ["Email coverage",coverageLabels[x.email_coverage??""]??NOT_RECORDED],
    ["Domain screening",x.domain_status&&x.domain_checked_at?(domainLabels[x.domain_status]??"Unknown")+" · "+date(x.domain_checked_at):NOT_RECORDED],
    ["Email check",x.email_coverage==="missing"?NOT_RECORDED:x.email_status?`${plainLabel(x.email_status)}, ${x.email_validation_updated_at?date(x.email_validation_updated_at):"date not recorded"}`:"Not checked"],
    ["Last contact",x.last_contacted_at?date(x.last_contacted_at)+(x.last_contact_channel?`, ${plainLabel(x.last_contact_channel).toLowerCase()}`:""):"None recorded"],
    ["Calls",x.call_attempts==null?NOT_RECORDED:fmt(x.call_attempts)],
    ["Record updated",date(x.evidence_at)],
  ];
  return <details className="group border-t">
    <summary className="grid min-h-14 cursor-pointer grid-cols-[6rem_1fr] items-center gap-x-3 px-3 py-2 hover:bg-muted/50 md:grid-cols-[6rem_2fr_1.3fr_1.6fr]">
      <strong className="rounded-lg bg-accent p-2 text-center text-xs text-accent-foreground">{nextActionLabel(x.action)}{x.score>0&&<span className="block text-xs">{x.score}/100</span>}</strong>
      <div className="min-w-0"><strong className="block break-words md:truncate">{x.company||x.host||"Unnamed record"}</strong><p className="text-muted-foreground md:truncate">{x.person||"No contact chosen"}{x.title?`, ${x.title}`:""}</p></div>
      <div className="col-start-2 text-muted-foreground md:col-auto">{known(x.industry,"Industry not recorded")}, {known(x.region,"state not recorded")}</div>
      <div className="col-start-2 md:col-auto">{guidance(x)}</div>
    </summary>
    <div className="grid gap-5 bg-muted/40 p-4 md:grid-cols-2">
      <div className="space-y-3">
        <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5">{facts.map(([k,v])=><div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
        <div className="flex flex-wrap gap-x-4">
          {id&&<DashboardLink className="inline-flex min-h-11 items-center font-semibold underline" href={"/dashboard/contacts/"+id}>Open contact</DashboardLink>}
          {(x.company_id??x.suggested_id)&&<DashboardLink className="inline-flex min-h-11 items-center font-semibold underline" href={"/dashboard/lead-ops/business/"+(x.company_id??x.suggested_id)}>{x.company_id?"Open business":"Open possible business match"}</DashboardLink>}
        </div>
      </div>
      <div className="space-y-1"><strong>Next step</strong><p>{guidance(x)}</p>
        <p className="text-muted-foreground">Owner: {x.action_owner?ownerName(x.action_owner):"Unassigned"}</p>
        <p className="text-muted-foreground">Due: {x.due_at?formatBusinessDateTime(x.due_at):"No date set"}</p>
      </div>
    </div>
  </details>;
}

export default function MerchantOpportunities(){
  const [filter,set]=useState({industry:"",region:"",queue:"contacts",page:"0",search:""});
  const [text,type]=useState("");
  const [dimension,groupBy]=useState<"industry"|"region">("industry");
  const change=(next:Partial<typeof filter>)=>set({...filter,page:"0",...next});
  // The last list stays on screen while a new filter or page loads, and after a failed refresh.
  const query=useQuery<ResponseData>({queryKey:[base+"/merchants",filter],retry:false,refetchOnWindowFocus:false,placeholderData:keepPreviousData,
    queryFn:async()=> (await apiRequest("GET",base+"/merchants?"+new URLSearchParams(filter))).json()});
  const build=useMutation({mutationFn:()=>apiRequest("POST",base+"/refresh",{action:"refresh-directory-v1"}),
    onSuccess:()=>{toast({title:"Priorities updated"})},onSettled:()=>query.refetch()});
  const data=query.data;
  const groups=data?.groups??[];
  const scope=groups.filter(g=>(!filter.region||g.region===filter.region)&&(!filter.industry||g.industry===filter.industry));
  const rows=labels(scope,dimension).map(label=>({label,groups:scope.filter(g=>g[dimension]===label)}))
    .sort((a,b)=>sum(b.groups,"picks")-sum(a.groups,"picks"));
  const control="h-11 min-w-0 max-w-full rounded-md border bg-background px-3 text-base md:h-9 md:text-sm";
  const filtered=Boolean(filter.industry||filter.region||filter.search);
  // On a phone the counts follow the list, so the businesses to call come first.
  const totals=(show:string)=><dl className={"flex flex-wrap gap-x-6 gap-y-1 "+show}>{([["picks","websites with a contact"],["leaders","named leaders"],["strong","ready for review"],["checks","need an email check"],["uncovered","businesses needing a contact"]] as const).map(([k,v])=>
        <div key={k} className="flex items-baseline gap-1.5"><dt className="order-2 text-muted-foreground">{v}</dt><dd className="text-base font-semibold tabular-nums">{fmt(sum(scope,k))}</dd></div>)}</dl>;
  return <CrmPage className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><PageTitle className="text-2xl font-semibold">Merchant opportunities</PageTitle>
      <p className="text-muted-foreground">People waiting for an answer come first, then tasks that are due. <span className="max-md:hidden">A place on this list is not permission to email or text.</span></p></div>
      {data&&<Button className="min-h-11 aria-disabled:opacity-60 md:min-h-9" aria-disabled={build.isPending} onClick={()=>{if(!build.isPending)build.mutate()}}><RefreshCw className={"mr-1.5 h-4 w-4"+(build.isPending?" motion-safe:animate-spin":"")} aria-hidden/>{build.isPending?"Updating priorities":data.ready?"Update priorities":"Build priorities"}</Button>}</header>
    {build.isError&&<p role="alert" className="text-destructive">The update could not be confirmed. Check when the priorities were last built before trying again.</p>}
    {query.isError&&!query.isPlaceholderData&&!data&&<ReadProblem error={query.error} subject="The opportunity list" onRetry={()=>void query.refetch()} retrying={query.isFetching}/>}
    <DirectoryFreshnessNotice freshness={query.data?.freshness}/>
    {query.isLoading&&<div role="status" aria-label="Loading opportunities" className="space-y-3"><Skeleton className="h-11 w-full"/><Skeleton className="h-20 w-full"/><Skeleton className="h-64 w-full"/></div>}
    {data&&!data.ready&&<p className="rounded-lg border p-4">No priorities have been built yet. Choose Build priorities to rank the records you already have.</p>}
    {data?.ready&&<>
      <EmailCoverage generation={groups[0]?.saved} reload={()=>void query.refetch()}/>
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 basis-full gap-2 sm:flex-1 sm:basis-0" onSubmit={e=>{e.preventDefault();change({search:text.trim()})}}>
          <div className="relative min-w-0 flex-1 sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden/>
          <Input className="h-11 pl-9 text-base md:h-9 md:text-sm" aria-label="Search this list" placeholder="Business, website or name" maxLength={100} value={text} onChange={e=>type(e.target.value)}/></div>
          <Button variant="outline" className="min-h-11 md:min-h-9">Search</Button></form>
        <select className={control+" max-md:w-full"} aria-label="List" value={filter.queue} onChange={e=>change({queue:e.target.value})}>{Object.entries(queues).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        {(["industry","region"] as const).map(k=><select key={k} className={control+" max-md:flex-1 max-md:basis-32"} aria-label={k==="industry"?"Industry":"State"} value={filter[k]} onChange={e=>change({[k]:e.target.value})}>
        <option value="">{k==="industry"?"All industries":"All states"}</option>{labels(groups,k).map(v=><option key={v} value={v}>{known(v,"Not recorded")}</option>)}</select>)}
        {filtered&&<Button variant="ghost" className="min-h-11 md:min-h-9" onClick={()=>{type("");change({industry:"",region:"",search:""})}}>Clear</Button>}
      </div>
      {totals("max-md:hidden")}
      <div className="flex flex-wrap items-center gap-x-3"><span className="text-xs text-muted-foreground">Priorities</span><ReadAge asOf={groups[0]?.saved} refreshing={query.isFetching||build.isPending} failed={query.isError}/>{isOverADayOld(groups[0]?.saved)&&<span role="status" className="text-xs text-amber-800 dark:text-amber-300">These priorities missed their nightly update.</span>}</div>
      <section aria-label="Opportunities" className="rounded-xl border" aria-busy={query.isPlaceholderData}>
        {data.items.slice(0,PAGE).map(x=><Entry key={x.kind+x.source_id} x={x}/>)}
        {!data.items.length&&<p className="p-6 text-center text-muted-foreground">{filtered?"Nothing matches these filters.":"Nothing is in this list right now."}</p>}
        {(filter.page!=="0"||data.items.length>PAGE)&&<div className="flex items-center justify-between border-t p-3"><Button variant="outline" className="min-h-11 md:min-h-9" disabled={filter.page==="0"||query.isPlaceholderData} onClick={()=>change({page:String(Number(filter.page)-1)})}>Previous</Button>Page {Number(filter.page)+1}<Button variant="outline" className="min-h-11 md:min-h-9" disabled={data.items.length<=PAGE||query.isPlaceholderData} onClick={()=>change({page:String(Number(filter.page)+1)})}>Next</Button></div>}
      </section>
      {totals("md:hidden")}
      <details className="rounded-xl border"><summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold">Totals by {dimension==="industry"?"industry":"state"} ({plural(rows.length,"row")})</summary>
        <div className="space-y-3 px-4 pb-4"><Button variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={()=>groupBy(dimension==="industry"?"region":"industry")}>{dimension==="industry"?"Show by state":"Show by industry"}</Button>
        <div className="max-h-96 overflow-auto"><table className="w-full text-right tabular-nums"><thead className="sticky top-0 bg-background"><tr>
          <th className="p-2 text-left">{dimension==="industry"?"Industry":"State"}</th>{["Businesses","Contacts","Can review","Websites","Named leaders","Ready for review","Needs email check","With volume","Email checked"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map(r=><tr key={r.label} className="border-t"><td className="p-2 text-left">{known(r.label,"Not recorded")}</td>{fields.filter(k=>k!=="uncovered").map(k=><td key={k} className="p-2">{fmt(sum(r.groups,k))}</td>)}</tr>)}</tbody></table></div>
        <p className="text-xs text-muted-foreground">One contact is counted per website. The last four columns describe those contacts. State comes from the business first, then the contact.</p></div>
      </details>
      <details className="rounded-xl border"><summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold">How priorities work</summary><p className="max-w-[75ch] px-4 pb-4">Anyone waiting for an answer comes first, then open tasks. Ready for review means the business is confirmed and there is a recently validated email or a plausible contact or business phone. A phone number has not necessarily been called. Confirmed affiliations with only an older or unchecked email need an email check. Other unresolved records need research. Within each group, points reflect confirmed affiliation (30), decision role (20), independence (10), recent website evidence (10), address (5), domain alignment (5), current email validation (10) and contact phone (10) or business line (5). Anything on hold stays on hold. Card volume and industry are shown for context and do not change the order. Check permission before contacting anyone.</p></details>
    </>}
  </CrmPage>;
}
