import {formatBusinessDate,formatBusinessDateTime,plural} from "@shared/crm-format";
import {businessDayKey} from "@shared/business-time";
import {centsAmount,monthLabel} from "@/lib/recorded-amount";
import {plainError} from "@/lib/report-error";
import {TechnicalDetails} from "./TechnicalDetails";
import {FinanceJourney} from "./FinanceJourney";
import {AttributionRevenuePanel} from "./AttributionRevenuePanel";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useUrlParam} from "@/hooks/use-url-param";
import {Link} from "wouter";
import {useEffect,useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useAuth} from "@/hooks/use-auth";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
type Line={sourceKey:string;mid:string;amountCents:string;revision:number;replacesId?:number};
type Draft={sourceKey:string;mid:string;amount:string;replacesId:string};
type Row=Line&{id:number;state:string;superseded:boolean;source:string;currency:string;recordedAt?:string;contactId:number|null;companyId:number|null;dealId:number|null;companyName?:string|null;contactName?:string|null};
type Review={rows:Row[];reconciled:Array<{currency:string;amountCents:string}>;quarantined:Array<{currency:string;amountCents:string}>;asOf:string};
const emptyDraft:Draft={sourceKey:"",mid:"",amount:"",replacesId:""};
/** "1,234.5" or "-12" to whole cents as text. All supported currencies have two decimal places. */
export function amountToCents(input:string):string|null{
 const m=/^([-−]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
 return m?String(BigInt((m[1]?"-":"")+m[2].replaceAll(",","")+(m[3]??"").padEnd(2,"0"))):null;
}
const totals=(list:Array<{currency:string;amountCents:string}>)=>list.map(t=><p className="tabular-nums" key={t.currency}>{centsAmount(t.amountCents,t.currency)} {t.currency}</p>);
/** `period` is the month the page around it shows. Without one the panel keeps its own month, saved in the address. */
export function FinanceReviewPanel({period:pagePeriod}:{period?:string}={}){
 const apiRequest=useOperationsRequest();
 const {user}=useAuth();const [ownPeriod,setPeriod]=useUrlParam("reviewPeriod",(businessDayKey(new Date())??new Date().toISOString()).slice(0,7),v=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)?v:undefined);
 const period=pagePeriod??ownPeriod;
 const [line,setLine]=useUrlParam("reviewLine","",v=>/^[1-9]\d{0,18}$/.test(v)?v:undefined);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[drafts,setDrafts]=useState<Draft[]>([emptyDraft]);
 const command=useRef({body:"",id:crypto.randomUUID()});
 const q=useCrmQuery<Review>({queryKey:["/api/finance-review?period="+period],enabled:["admin","manager"].includes(user?.role??"")});
 useOperationsScopeReset(()=>{setBusy(false);setError("");setDrafts([emptyDraft]);command.current={body:"",id:crypto.randomUUID()};});
 useEffect(()=>{
  if(!q.data||!line||q.isError)return;
  const target=document.getElementById("finance-line-"+line);
  if(target){target.scrollIntoView({block:"center"});target.focus({preventScroll:true});}
 },[line,period,q.isError,!!q.data]);
 if(!["admin","manager"].includes(user?.role??""))return null;
 const rows=q.data?.rows??[];
 async function submit(form:HTMLFormElement){
  const f=new FormData(form),lines:Line[]=[];
  for(const [i,d] of drafts.entries()){
   const amountCents=amountToCents(d.amount);
   if(amountCents===null){setError(`Line ${i+1}: enter an amount such as 125.00 or -12.50.`);return;}
   // A correction always takes the next version of the line it replaces.
   const replaced=d.replacesId?rows.find(r=>String(r.id)===d.replacesId):undefined;
   if(d.replacesId&&!replaced){setError(`Line ${i+1}: the line it corrects is no longer in ${monthLabel(period)}. Choose it again.`);return;}
   lines.push(replaced?{sourceKey:replaced.sourceKey,mid:d.mid.trim(),amountCents,revision:replaced.revision+1,replacesId:Number(replaced.id)}:{sourceKey:d.sourceKey.trim(),mid:d.mid.trim(),amountCents,revision:1});
  }
  setBusy(true);setError("");
  try{
   const body={source:f.get("source"),currency:f.get("currency"),period,lines};const encoded=JSON.stringify(body);
   if(command.current.body!==encoded)command.current={body:encoded,id:crypto.randomUUID()};
   await apiRequest("POST","/api/finance-review/import",{...body,id:command.current.id});setDrafts([emptyDraft]);
   await Promise.all([queryClient.invalidateQueries({queryKey:["/api/finance-review?period="+period]}),queryClient.invalidateQueries({queryKey:["/api/finance-review/exceptions"]})]);
  }catch(e){setError(plainError(e,"The lines were not saved. Your entries are still here; check the list above before trying again."))}finally{setBusy(false)}
 }
 return <section className="space-y-4" aria-labelledby="finance-review-panel-title"><header className="flex flex-wrap items-end justify-between gap-3"><h3 id="finance-review-panel-title" className="font-semibold">Reviewed statement lines{pagePeriod?` for ${monthLabel(pagePeriod)}`:""}</h3>{!pagePeriod&&<label className="block text-sm">Statement month<Input className="min-h-11 w-44" type="month" required value={period} onChange={e=>{setLine("");setPeriod(e.target.value)}}/></label>}</header>
 {q.isError?<div role="alert"><p>Reviewed lines could not be loaded. Try again before using these amounts.</p><Button onClick={()=>q.refetch()}>Try again</Button><TechnicalDetails text={q.error.message} testId="finance-review-read-details"/></div>:!q.data?<p role="status">Loading reviewed lines…</p>:<>
  <div className="grid gap-3 sm:grid-cols-2"><div><h4 className="text-sm text-muted-foreground">Matched to a merchant</h4>{q.data.reconciled.length?totals(q.data.reconciled):<p>No matched lines for {monthLabel(period)}</p>}</div><div><h4 className="text-sm text-muted-foreground">Waiting for a match</h4>{q.data.quarantined.length?totals(q.data.quarantined):<p>None</p>}</div></div>
  <p className="text-xs text-muted-foreground">As of {formatBusinessDateTime(q.data.asOf)}. These amounts carry the currency entered with the statement. They are not proof of payment.</p>
  {line&&!rows.some(l=>String(l.id)===line)&&<p role="status">The line in this link is not in {monthLabel(period)}.</p>}
  <details open={!!line||undefined}><summary className="min-h-11 cursor-pointer py-2">Lines and corrections ({plural(rows.length,"line")})</summary>
   {!rows.length?<p className="text-sm text-muted-foreground">No lines entered for {monthLabel(period)}.</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{["Line","Statement","MID","Amount","Version","Status","Merchant"].map(h=><th className="p-2 text-left font-medium" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(l=><tr key={l.id} id={"finance-line-"+l.id}
 tabIndex={-1} className={String(l.id)===line?"border-t bg-primary/10 text-foreground ring-2 ring-inset ring-primary":"border-t"}>
    <td className="p-2"><button type="button" className="min-h-9 text-left underline" onClick={()=>setLine(String(l.id))}>{l.sourceKey}</button></td><td className="p-2">{l.source}</td><td className="p-2">{l.mid}</td><td className="whitespace-nowrap p-2 tabular-nums">{centsAmount(l.amountCents,l.currency)} {l.currency}</td><td className="whitespace-nowrap p-2">{l.revision}{l.recordedAt?` · ${formatBusinessDate(l.recordedAt)}`:""}</td>
    <td className="p-2">{l.superseded?"Replaced by a correction":l.state==="reconciled"?"Matched":"Waiting for a match"}</td><td className="p-2">{l.companyId?<Link href={"/dashboard/companies/"+l.companyId}>{l.companyName??"Open company"}</Link>:l.contactId?<Link href={"/dashboard/contacts/"+l.contactId}>{l.contactName??"Open contact"}</Link>:"Not matched"}</td></tr>)}</tbody></table></div>}</details></>}
 {line&&rows.some(l=>String(l.id)===line)&&<FinanceJourney lineId={Number(line)} period={period}/>}
 <AttributionRevenuePanel period={period}/>
 <details><summary className="min-h-11 cursor-pointer py-2 font-semibold">Enter lines by hand or correct one</summary><form className="space-y-3 mt-3" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}><div className="flex flex-wrap gap-3"><label className="text-sm">Processor or statement name<Input name="source" required maxLength={180}/></label><label className="text-sm">Currency on the statement<select name="currency" required defaultValue="" className="block min-h-11 rounded border bg-background px-2 text-base sm:text-sm"><option value="" disabled>Choose currency</option>{["USD","CAD","EUR","GBP"].map(c=><option key={c}>{c}</option>)}</select></label></div>
 {drafts.map((d,i)=>{const set=(patch:Partial<Draft>)=>setDrafts(prev=>prev.map((v,n)=>n===i?{...v,...patch}:v));return <fieldset key={i} className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-4"><legend>Line {i+1}</legend>
  <label>Corrects an earlier line<select className="block min-h-11 w-full rounded border bg-background px-2 text-base sm:text-sm" value={d.replacesId} onChange={e=>{const old=rows.find(r=>String(r.id)===e.target.value);set({replacesId:e.target.value,...(old?{sourceKey:old.sourceKey,mid:old.mid}:{})})}}><option value="">No, this is a new line</option>{rows.filter(r=>!r.superseded).map(r=><option value={r.id} key={r.id}>{r.source} · {r.sourceKey} · {centsAmount(r.amountCents,r.currency)} {r.currency}</option>)}</select></label>
  <label>Line reference<Input required maxLength={180} disabled={!!d.replacesId} value={d.sourceKey} onChange={e=>set({sourceKey:e.target.value})}/></label>
  <label>MID<Input required maxLength={100} value={d.mid} onChange={e=>set({mid:e.target.value})}/></label>
  <label>Amount<Input required inputMode="decimal" placeholder="125.00" value={d.amount} onChange={e=>set({amount:e.target.value})}/></label></fieldset>})}
 <div className="flex flex-wrap gap-2"><Button className="min-h-11" type="button" variant="outline" onClick={()=>setDrafts([...drafts,emptyDraft])}>Add a line</Button><Button className="min-h-11" disabled={busy}>{busy?"Saving…":"Save lines"}</Button></div><p className="text-xs text-muted-foreground">A correction keeps the original and counts only the new amount. A line whose MID is not in the CRM waits for a match.</p></form></details>
 {error&&<p role="alert">{error}</p>}</section>;
}
