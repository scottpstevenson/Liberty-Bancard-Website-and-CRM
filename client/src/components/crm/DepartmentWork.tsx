import { Link } from "wouter";
import { ArrowUpRight } from "lucide-react";
import { useCrmQuery } from "@/hooks/use-crm-query";

const queues:Record<string,[string,string,string]>={
  Sales:["Follow-ups due","No open sales follow-ups are due.","/dashboard/pipeline?id="],
  Operations:["Overdue tickets","No open tickets are past their response deadline.","/dashboard/support-hub?tab=tickets&id="],
  Marketing:["Campaigns awaiting review","No draft or paused campaigns need content approval.","/dashboard/outbound-center?tab=campaigns&reviewCampaign="],
  Finance:["Reconcile imports","No unconfirmed imports have unmatched rows.","/dashboard/reporting?tab=financial&financialTab=revenue&revenueView=reconcile&reviewImport="],
  Executive:["Won deals missing an owner or company","Every visible win has an owner and company.","/dashboard/pipeline?id="],
};
type Queue={department:string;asOf:string;items:Array<{id:number;title:string|null;context:string|null}>};
export function DepartmentWork({department}:{department:string}) {
  const read=useCrmQuery<Queue>({queryKey:["/api/home/department-work/"+department],refetchInterval:60000});
  const [title,empty,href]=queues[department];
  const data=read.data?.department===department?read.data:null;
  return <section data-testid="department-work">
    <header><h2>{title}</h2>{data&&!read.isError&&<span className="text-xs text-muted-foreground">Up to 5 · {new Date(data.asOf).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}</span>}</header>
    {read.isError?<button className="min-h-11 px-4 text-sm" onClick={()=>read.refetch()}>Queue unavailable · Retry</button>:
      !data?<p role="status">Loading work…</p>:data.items.length===0?<p>{empty}</p>:
        data.items.map(item=><Link key={item.id} className="liberty-step" href={href+item.id}>
          <span className="min-w-0 break-words">{item.title||"Record #"+item.id}<small>{item.context}</small></span>
          <ArrowUpRight size={16} aria-hidden="true"/>
        </Link>)}
  </section>
}
