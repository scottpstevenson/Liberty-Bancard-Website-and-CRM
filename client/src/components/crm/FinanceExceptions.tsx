import {financeWorkspaceUrl} from "@/lib/crm-destination-state";
import {Link} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {formatBusinessDateTime} from "@shared/business-time";

type Exceptions={asOf:string;periods:Array<{period:string;count:number;line:string}>};
export function FinanceExceptions(){
 const review=useCrmQuery<Exceptions>({queryKey:["/api/finance-review/exceptions"],staleTime:0,refetchOnWindowFocus:true});
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-labelledby="finance-review-title">
   <h2 className="font-semibold" id="finance-review-title">Unmatched import lines</h2>
   {review.isError?<button className="min-h-11 underline" onClick={()=>review.refetch()}>Review unavailable · Retry</button>:
     !review.data?<p role="status">Checking reviewed imports…</p>:<>
       <details className="text-sm"><summary>How these lines are counted</summary><p>One latest revision per imported source line, without a verified match. Superseded originals and reviewed lines are excluded. Counts are grouped by the recorded accounting period; each link keeps that period and opens one of its unmatched lines. No payment or earned commission is inferred.</p></details><p className="text-sm text-muted-foreground">Latest revisions without a verified match · {formatBusinessDateTime(review.data.asOf)}</p>
       {!review.data.periods.length?<p>No unmatched lines in reviewed imports.</p>:
         <ul className="max-h-60 overflow-y-auto divide-y">{review.data.periods.map(p=>
           <li key={p.period}><Link className="flex min-h-11 items-center justify-between gap-3 underline" data-testid={"finance-exception-"+p.period}
             href={financeWorkspaceUrl("financialTab=revenue&reviewPeriod="+p.period+"&reviewLine="+p.line)}>
             <span>{p.period}</span><span>{p.count} {p.count===1?"line":"lines"} to review</span>
           </Link></li>)}</ul>}
     </>}
 </section>;
}
