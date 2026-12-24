import {formatBusinessDateTime} from "@shared/business-time";
import {TechnicalDetails} from "./TechnicalDetails";
import {FinanceJourney} from "./FinanceJourney";
import {AttributionRevenuePanel} from "./AttributionRevenuePanel";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {useUrlParam} from "@/hooks/use-url-param";
import {useEffect,useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useAuth} from "@/hooks/use-auth";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
// All supported review currencies have two decimal places. Keep signed cents exact.
function amount(cents:string){
 const value=BigInt(cents),absolute=value<0n?-value:value;
 return (value<0n?"−":"")+(absolute/100n).toLocaleString("en-US")+"."+String(absolute%100n).padStart(2,"0");
}
type Line={sourceKey:string;mid:string;amountCents:string;revision:number;replacesId?:number};
type Review={rows:Array<Line&{id:number;state:string;superseded:boolean;source:string;currency:string;contactId:number|null;companyId:number|null;dealId:number|null}>;reconciled:Array<{currency:string;amountCents:string}>;quarantined:Array<{currency:string;amountCents:string}>;asOf:string};
export function FinanceReviewPanel(){
 const apiRequest=useOperationsRequest();
 const {user}=useAuth();const [period,setPeriod]=useUrlParam("reviewPeriod",new Date().toISOString().slice(0,7),v=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)?v:undefined);
 const [line,setLine]=useUrlParam("reviewLine","",v=>/^[1-9]\d{0,18}$/.test(v)?v:undefined);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[lines,setLines]=useState<Line[]>([{sourceKey:"",mid:"",amountCents:"",revision:1}]);
 const command=useRef({body:"",id:crypto.randomUUID()});
 const q=useCrmQuery<Review>({queryKey:["/api/finance-review?period="+period],enabled:["admin","manager"].includes(user?.role??"")});
 useOperationsScopeReset(()=>{setBusy(false);setError("");setLines([{sourceKey:"",mid:"",amountCents:"",revision:1}]);command.current={body:"",id:crypto.randomUUID()};});
 useEffect(()=>{
  if(!q.data||!line||q.isError)return;
  const target=document.getElementById("finance-line-"+line);
  if(target){target.scrollIntoView({block:"center"});target.focus({preventScroll:true});}
 },[line,period,q.isError,!!q.data]);
 if(!["admin","manager"].includes(user?.role??""))return null;
 async function submit(form:HTMLFormElement){setBusy(true);setError("");try{const f=new FormData(form),body={source:f.get("source"),currency:f.get("currency"),period,lines};const encoded=JSON.stringify(body);if(command.current.body!==encoded)command.current={body:encoded,id:crypto.randomUUID()};await apiRequest("POST","/api/finance-review/import",{...body,id:command.current.id});await Promise.all([queryClient.invalidateQueries({queryKey:["/api/finance-review?period="+period]}),queryClient.invalidateQueries({queryKey:["/api/finance-review/exceptions"]})]);}catch(e){setError(e instanceof Error?e.message:"Import could not be confirmed; entries retained.")}finally{setBusy(false)}}
 return <section className="rounded-lg border bg-card p-4 space-y-4"><header><h2 className="text-lg font-semibold">Reconciled local imports</h2><p className="text-sm text-muted-foreground">Recorded currency, period and source are required. These are reviewed source amounts, separate from stored observations and modeled estimates. Payment execution is not observed.</p></header><label className="block max-w-48">Accounting period<Input type="month" required value={period} onChange={e=>{setLine("");setPeriod(e.target.value)}}/></label>
 {q.isError?<div role="alert"><p>Reviewed imports could not be refreshed. Retry before using these amounts.</p><Button onClick={()=>q.refetch()}>Retry reviewed imports</Button><TechnicalDetails text={q.error.message} testId="finance-review-read-details"/></div>:!q.data?<p role="status">Loading reviewed imports…</p>:<><div className="grid gap-3 sm:grid-cols-2"><div><h3 className="font-semibold">Reconciled, latest revisions</h3>{q.data.reconciled.length?q.data.reconciled.map(t=><p key={t.currency}>{t.currency} {amount(t.amountCents)}</p>):<p>Unavailable — no reconciled lines</p>}</div><div><h3 className="font-semibold">Unmatched / quarantined</h3>{q.data.quarantined.length?q.data.quarantined.map(t=><p key={t.currency}>{t.currency} {amount(t.amountCents)}</p>):<p>No quarantined lines</p>}</div></div><p className="text-xs text-muted-foreground">Source: reviewed source revisions · As of {formatBusinessDateTime(q.data.asOf)}</p>{line&&!q.data.rows.some(l=>String(l.id)===line)&&<p role="status">The selected line is no longer in this period.</p>}<details open={!!line||undefined}><summary className="cursor-pointer">Details, corrections and MID lineage ({q.data.rows.length} lines)</summary><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{["Line","Source","MID","Currency","Amount","Revision","State","Company / contact / deal"].map(h=><th className="text-left p-2" key={h}>{h}</th>)}</tr></thead><tbody>{q.data.rows.map(l=><tr key={l.id} id={"finance-line-"+l.id} tabIndex={-1} className={String(l.id)===line?"border-t bg-primary/10 text-foreground ring-2 ring-inset ring-primary":"border-t"}><td>{l.id}</td><td>{l.source}</td><td>{l.mid}</td><td>{l.currency}</td><td className="tabular-nums" title={l.amountCents+" cents"}>{amount(l.amountCents)}</td><td>{l.revision}</td><td>{l.superseded?"Superseded; original retained":l.state}</td><td>{l.companyId??"Unlinked"} / {l.contactId??"Unlinked"} / {l.dealId??"Unlinked"}</td></tr>)}</tbody></table></div></details></>}
 {line&&q.data?.rows.some(l=>String(l.id)===line)&&<FinanceJourney lineId={Number(line)} period={period}/>}
 <AttributionRevenuePanel period={period}/>
 <details><summary className="cursor-pointer font-semibold">Review source lines or submit a correction</summary><form className="space-y-3 mt-3" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}><div className="flex flex-wrap gap-3"><label>Source / processor statement<Input name="source" required maxLength={180}/></label><label>Recorded currency<select name="currency" required defaultValue="" className="block min-h-11 rounded border bg-background"><option value="" disabled>Choose currency</option>{["USD","CAD","EUR","GBP"].map(c=><option key={c}>{c}</option>)}</select></label></div>
 {lines.map((l,i)=><fieldset key={i} className="grid gap-2 sm:grid-cols-5 rounded border p-3"><legend>Source line {i+1}</legend>{([['sourceKey','Source line ID'],['mid','MID'],['amountCents','Signed cents'],['revision','Revision'],['replacesId','Replaces line ID']] as const).map(([k,label])=><label key={k}>{label}<Input required={k!=="replacesId"} value={l[k]??""} onChange={e=>setLines(prev=>prev.map((v,n)=>n===i?{...v,[k]:["revision","replacesId"].includes(k)?e.target.value?Number(e.target.value):undefined:e.target.value}:v))}/></label>)}</fieldset>)}<div className="flex gap-2"><Button type="button" variant="outline" onClick={()=>setLines([...lines,{sourceKey:"",mid:"",amountCents:"",revision:1}])}>Add source line</Button><Button disabled={busy}>{busy?"Reviewing…":"Review local import"}</Button></div><p className="text-xs">A correction names the previous line and next revision. Reimporting an identical source revision does not create another obligation. Unknown MIDs remain quarantined.</p></form></details>{error&&<div role="alert"><p>Import could not be confirmed. Your draft is retained; review saved lines before retrying.</p><TechnicalDetails text={error} testId="finance-review-import-details"/></div>}</section>;
}
