import {financeWorkspaceUrl} from "@/lib/crm-destination-state";
import {monthLabel} from "@/lib/recorded-amount";
import {Link} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {formatBusinessDateTime,plural} from "@shared/crm-format";

type Exceptions={asOf:string;periods:Array<{period:string;count:number;line:string}>};
export function FinanceExceptions(){
 const review=useCrmQuery<Exceptions>({queryKey:["/api/finance-review/exceptions"],staleTime:0,refetchOnWindowFocus:true});
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-labelledby="finance-review-title">
   <h2 className="font-semibold" id="finance-review-title">Unmatched import lines</h2>
   {review.isError?<p role="alert">Unmatched lines could not be loaded. <button className="min-h-11 underline" onClick={()=>review.refetch()}>Try again</button></p>:
     !review.data?<p role="status">Checking statements…</p>:<>
       {!review.data.periods.length?<p>Every reviewed statement line is matched to a merchant.</p>:
         <ul className="max-h-60 overflow-y-auto divide-y">{review.data.periods.map(p=>
           <li key={p.period}><Link className="flex min-h-11 items-center justify-between gap-3 underline" data-testid={"finance-exception-"+p.period}
             href={financeWorkspaceUrl("financialTab=revenue&reviewPeriod="+p.period+"&reviewLine="+p.line)}>
             <span>{monthLabel(p.period)}</span><span>{plural(p.count,"line")} to match</span>
           </Link></li>)}</ul>}
       <details className="text-sm text-muted-foreground"><summary className="cursor-pointer">What is counted</summary><p>Statement lines that have no merchant yet, by statement month. Lines replaced by a correction are left out. As of {formatBusinessDateTime(review.data.asOf)}.</p></details>
     </>}
 </section>;
}
