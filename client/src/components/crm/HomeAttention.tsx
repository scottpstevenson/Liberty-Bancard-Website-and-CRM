import {MetricDefinition} from './MetricDefinition';
import type {MetricContract} from '@shared/metric-contract';
import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
type Model={queues:{key:string;label:string;count:number;href:string;contract:MetricContract}[];asOf:string;scope:string};
type MarketingWork={items:{id:number;title:string;context:string}[]};
/** Marketing's own queue: campaigns whose current version nobody has approved yet. */
function MarketingQueue(){
 const read=useCrmQuery<MarketingWork>({queryKey:['/api/home/department-work/Marketing'],refetchInterval:60000});
 const items=read.data?.items??[],href='/dashboard/outbound-center?tab=campaigns';
 return <section data-testid="home-marketing-queue"><header><h2>Campaigns waiting for approval</h2><Link href={href}>Campaigns</Link></header>
 {read.isError?<Button variant="outline" className="m-4" onClick={()=>void read.refetch()}>Campaigns could not be loaded. Try again</Button>:read.isLoading?<p role="status">Loading campaigns…</p>:!items.length?<p>No campaign is waiting for approval.</p>:
 items.map(item=><Link key={item.id} href={href} className="liberty-step"><span>{item.title||'Untitled campaign'}<small>{item.context==='paused'?'Paused':'Draft'}</small></span></Link>)}
 </section>;
}
export function HomeAttention({department}:{department:string}){
 const read=useCrmQuery<Model>({queryKey:['/api/home/attention'],refetchInterval:60000});
 const first=department==='Operations'?'replies':['Finance','Executive'].includes(department)?'handoffs':'intake';
 const queues=[...(read.data?.queues??[])].sort((a,b)=>Number(b.key===first)-Number(a.key===first));
 return <>{department==='Marketing'&&<MarketingQueue/>}<section data-testid="home-attention"><header><h2>Needs attention</h2></header>
 {read.isError?<Button variant="outline" onClick={()=>void read.refetch()}>These counts could not be loaded. Try again</Button>:read.isLoading?<p role="status">Loading…</p>:<>
 {queues.map(q=><div key={q.key}><Link href={q.href} className="liberty-step"><span className="font-semibold tabular-nums">{q.count}</span><span>{q.label}</span></Link></div>)}
 {department==='Operations'&&<div className="liberty-unmeasured" data-testid="home-overdue-replies"><span><strong>Overdue replies: not measured.</strong> Messages do not have a reply deadline yet.</span><Link className="underline" href="/dashboard/comms-hub?filter=needs_reply">See messages that need a reply</Link></div>}
 <details className="px-4 py-2 text-sm text-muted-foreground">
   <summary className="cursor-pointer py-3">How counts are calculated</summary>
   <p className="mb-3">{read.data?.scope}</p>
   {queues.map(q=><MetricDefinition key={q.key} contract={q.contract}/>)}
 </details>
 </>}
 </section></>;
}
