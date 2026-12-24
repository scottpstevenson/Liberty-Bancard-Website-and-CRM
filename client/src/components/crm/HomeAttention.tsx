import {MetricDefinition} from './MetricDefinition';
import type {MetricContract} from '@shared/metric-contract';
import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
type Model={queues:{key:string;label:string;count:number;href:string;contract:MetricContract}[];asOf:string;scope:string};
export function HomeAttention({department}:{department:string}){
 const read=useCrmQuery<Model>({queryKey:['/api/home/attention'],refetchInterval:60000});
 const first=department==='Operations'?'replies':['Finance','Executive'].includes(department)?'handoffs':'intake';
 const queues=[...(read.data?.queues??[])].sort((a,b)=>Number(b.key===first)-Number(a.key===first));
 return <section data-testid="home-attention"><header><h2>Needs attention</h2></header>
 {read.isError?<Button variant="outline" onClick={()=>void read.refetch()}>Priority queues unavailable · Retry</Button>:read.isLoading?<p role="status">Loading priority queues…</p>:<>
 {queues.map(q=><div key={q.key}><Link href={q.href} className="liberty-step"><span className="font-semibold tabular-nums">{q.count}</span><span>{q.label}</span></Link></div>)}
 <details className="px-4 py-2 text-sm text-muted-foreground">
   <summary className="cursor-pointer py-3">How counts are calculated</summary>
   <p className="mb-3">{read.data?.scope}</p>
   {queues.map(q=><MetricDefinition key={q.key} contract={q.contract}/>)}
 </details>
 </>}
 </section>;
}
