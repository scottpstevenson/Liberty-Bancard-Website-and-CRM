import { humanErrorMessage } from "@/lib/api-error";
import { readDeadline } from "@/lib/read-deadline";
import {formatBusinessDate} from '@shared/crm-format';
import {PartnerCommissionLedger,type OrganizationCommission} from './PartnerCommissionLedger';
import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
export type PartnerPortalWorkspace={org:{id:number;name:string;commissionRate:number|null};people:Array<{id:number;contactName:string|null;partnerLabel:string;agreementDate:string|null}>;applications:Array<{id:string;partnerId:number;path:string;reviewStatus:string}>;contacts:Array<{id:number;firstName:string;lastName:string;companyName:string|null}>;deals:Array<{id:number;name?:string;stage:string;companyId:number|null;contactId:number|null}>;recruitment?:Array<{id:number;name:string;stage:string}>;referrals?:Array<{id:number;merchantName:string;status:string}>;commission?:OrganizationCommission;terms:string;asOf:string};
export function PartnerOrganizationSummary({data,onOlder=()=>{},onLatest=()=>{},older=false}:{data:PartnerPortalWorkspace;onOlder?:(id:number)=>void;onLatest?:()=>void;older?:boolean}){
 const open=data.deals.filter(d=>!["Closed Won","Closed Lost"].includes(d.stage)).length;
 const card="rounded-lg border bg-card p-4",heading="mb-2 font-semibold",empty="text-sm text-muted-foreground";
 const item="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2";
 const merchant=(id:number|null)=>data.contacts.find(c=>c.id===id)?.companyName;
 return <section className="space-y-4" data-testid="partner-organization-workspace">
  <dl className={`${card} grid gap-3 sm:grid-cols-3`}>{[["Referred merchants",data.contacts.length],["Open deals",open],["Won deals",data.deals.length-open-data.deals.filter(d=>d.stage==="Closed Lost").length]].map(([label,value])=><div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value}</dd></div>)}</dl>
  <section className={card}><h2 className={heading}>Your deals</h2>{data.deals.length?<ul className="divide-y text-sm">{data.deals.map(d=><li className={item} key={d.id}><span className="font-medium">{merchant(d.contactId)||d.name||"Merchant name not shared"}</span><span className="text-muted-foreground">{d.stage}</span></li>)}</ul>:<p className={empty}>No deals yet. They appear here when a merchant you referred starts with Liberty Bancard.</p>}</section>
  <section className={card}><h2 className={heading}>Referred merchants</h2>{data.contacts.length?<ul className="divide-y text-sm">{data.contacts.map(c=><li className={item} key={c.id}><span className="font-medium">{c.companyName||`${c.firstName} ${c.lastName}`}</span>{c.companyName&&<span className="text-muted-foreground">{c.firstName} {c.lastName}</span>}</li>)}</ul>:<p className={empty}>No merchants are linked to your organization yet.</p>}</section>
  <section className={card}><h2 className={heading}>Your agreement</h2><p className="text-sm">Commission rate: {data.org.commissionRate==null?"not recorded":`${data.org.commissionRate}%`}</p><p className="mt-1 text-sm text-muted-foreground">For earnings and payments, ask your Liberty Bancard representative for a statement.</p></section>
  {data.commission?<PartnerCommissionLedger data={data.commission} onOlder={onOlder} onLatest={onLatest} older={older}/>:<p role="alert" className="text-sm">Commissions could not be loaded. Refresh the page.</p>}
  {data.referrals&&data.referrals.length>0&&<section className={card}><h2 className={heading}>Referrals</h2><ul className="divide-y text-sm">{data.referrals.map(r=><li className={item} key={r.id}><span className="font-medium">{r.merchantName}</span><span className="text-muted-foreground">{words(r.status)}</span></li>)}</ul></section>}
  {data.recruitment&&data.recruitment.length>0&&<section className={card}><h2 className={heading}>Partners you introduced</h2><ul className="divide-y text-sm">{data.recruitment.map(d=><li className={item} key={d.id}><span className="font-medium">{d.name}</span><span className="text-muted-foreground">{d.stage}</span></li>)}</ul></section>}
  {data.people.length>0&&<section className={card}><h2 className={heading}>Your people</h2><ul className="divide-y text-sm">{data.people.map(p=>{const applied=data.applications.filter(a=>a.partnerId===p.id);return <li className={item} key={p.id}><span className="font-medium">{p.contactName||p.partnerLabel}</span><span className="text-muted-foreground">Agreement {p.agreementDate?formatBusinessDate(p.agreementDate):"date not recorded"}{applied.map(a=>`. Application ${words(a.reviewStatus).toLowerCase()}`)}</span></li>})}</ul></section>}
 </section>;
}
const words=(value:string)=>{const text=value.replaceAll("_"," ");return text.charAt(0).toUpperCase()+text.slice(1)};
class WorkspaceAccessChanged extends Error {}
export function PartnerOrganizationWorkspace({orgId,userId,onAccessLost}:{orgId:number;userId:number;onAccessLost:()=>void}){
 const [before,setBefore]=useState<number|null>(null);
 const callback=useRef(onAccessLost);callback.current=onAccessLost;
 const q=useQuery<PartnerPortalWorkspace>({queryKey:["/api/partner-org/workspace",orgId,userId,before],queryFn:async({signal})=>{
  const response=await fetch("/api/partner-org/workspace"+(before?"?commissionBefore="+before:""),{credentials:"include",cache:"no-store",signal:readDeadline(signal, 20000)});
  if([401,403,404].includes(response.status))throw new WorkspaceAccessChanged("Your partner access changed. Sign in again to continue.");
  if(!response.ok)throw new Error("Your partner records could not be loaded.");
  const data:PartnerPortalWorkspace=await response.json();if(data.org.id!==orgId)throw new WorkspaceAccessChanged("This session belongs to a different organization.");return data;
 },retry:false,staleTime:0,gcTime:0,refetchInterval:30000,refetchOnWindowFocus:true});
 useEffect(()=>{if(q.error instanceof WorkspaceAccessChanged)callback.current()},[q.error]);
 if(q.isError)return <p role="alert">{humanErrorMessage(q.error)} <Button variant="outline" className="min-h-11" onClick={()=>q.refetch()}>Try again</Button></p>;
 if(!q.data)return <p role="status">Loading your partner records…</p>;
 return <div className="space-y-4"><PartnerOrganizationSummary data={q.data} onOlder={setBefore} onLatest={()=>setBefore(null)} older={!!before}/></div>;
}
