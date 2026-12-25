import type {ReactNode} from 'react';
import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
export type AttentionQueue={key:string;label:string;href:string};
type Model={queues:(AttentionQueue&{count:number})[];asOf:string;scope:string};
/** What each number counts, in the words a person would use. */
const counted:Record<string,string>={
 replies:'Open support tickets whose due time has passed. Tickets with no due time are left out.',
 intake:'Website requests that still need an owner, an answer or a fix.',
 handoffs:'Open tasks with no owner that nobody can take for themselves, so a manager has to choose who gets them.',
};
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
export function HomeAttention({department,more}:{department:string;
 /** Other queues for the same list. It also receives the ones with nothing waiting, so they share one line. */
 more?:(clear:AttentionQueue[])=>ReactNode}){
 const read=useCrmQuery<Model>({queryKey:['/api/home/attention'],refetchInterval:60000});
 const first=department==='Operations'?'replies':['Finance','Executive'].includes(department)?'handoffs':'intake';
 const queues=[...(read.data?.queues??[])].sort((a,b)=>Number(b.key===first)-Number(a.key===first));
 const shown=more?queues.filter(q=>q.count>0):queues,clear=more?queues.filter(q=>q.count===0):[];
 return <>{department==='Marketing'&&<MarketingQueue/>}<section data-testid="home-attention"><header><h2>Needs attention</h2></header>
 {read.isError?<Button variant="outline" onClick={()=>void read.refetch()}>These counts could not be loaded. Try again</Button>:read.isLoading?<p role="status">Loading…</p>:<>
 {shown.map(q=><Link key={q.key} href={q.href} className="liberty-step"><span className="font-semibold tabular-nums">{q.count}</span><span>{q.label}</span></Link>)}
 {department==='Operations'&&<div className="liberty-unmeasured" data-testid="home-overdue-replies"><span><strong>Overdue replies: not measured.</strong> Messages do not have a reply deadline yet.</span><Link className="underline" href="/dashboard/comms-hub?filter=needs_reply">See messages that need a reply</Link></div>}
 </>}
 {more?.(clear)}
 {!!queues.length&&<details className="px-4 py-1 text-sm text-muted-foreground" data-testid="home-attention-counts">
   <summary className="cursor-pointer py-3">How these are counted</summary>
   <dl className="space-y-2 pb-3">{queues.map(q=><div key={q.key}><dt className="font-medium text-foreground">{q.label}</dt><dd>{counted[q.key]??'Everything waiting on the page it opens.'}</dd></div>)}
   {more&&<div><dt className="font-medium text-foreground">Everything else here</dt><dd>What is waiting right now on the page each line opens. One item can appear in more than one line.</dd></div>}</dl>
 </details>}
 </section></>;
}
