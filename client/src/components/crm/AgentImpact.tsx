import {plural} from "@shared/crm-format";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {Button} from "@/components/ui/button";
export type AgentImpactFacts={name:string;login:{name:string;email:string|null;active:boolean}|null;manager:string|null;contacts:number;deals:number;tasks:number;merchants:number;unpaid_payouts:number;reason:string};
/** What an agent still has in their name. People are shown by name; a login's internal ID never reaches the screen. */
export function AgentImpact({id}:{id:number}){
 const q=useCrmQuery<AgentImpactFacts>({queryKey:[`/api/operations/agents/${id}/impact`]});
 if(q.isError)return <p role="alert" className="text-sm">What this agent holds could not be loaded. <Button type="button" size="sm" variant="outline" onClick={()=>q.refetch()}>Try again</Button></p>;
 if(!q.data)return <p role="status" className="text-sm text-muted-foreground">Checking what this agent holds…</p>;
 const d=q.data,work=[d.contacts&&plural(d.contacts,"contact"),d.deals&&plural(d.deals,"opportunity","opportunities"),d.tasks&&plural(d.tasks,"open task")].filter(Boolean).join(", ");
 return <dl className="divide-y rounded-md border text-sm" data-testid="agent-impact">{[
  ["Work in their name",work||"None"],
  ["Merchants assigned",d.merchants||"None"],
  ["Payouts still to be paid",d.unpaid_payouts||"None"],
  ["Manager",d.manager??"None"],
  ["Login",d.login?`${d.login.name} (${d.login.active?"on":"off"})`:"No login linked"],
 ].map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-x-4 px-3 py-2"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>)}</dl>;
}
