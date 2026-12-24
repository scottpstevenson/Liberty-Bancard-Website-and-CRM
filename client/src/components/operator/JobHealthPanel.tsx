import {useCrmQuery} from '@/hooks/use-crm-query';
import {formatAge,formatBusinessDateTime,plural} from '@shared/crm-format';
import {inboxSourceLabel} from '@/lib/inbox-source-labels';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {CrmDataState} from '@/components/crm/CrmPresentation';
type Run='never_run'|'on_time'|'late';
type Group={count:number;oldestAt:string|null};
interface Health {asOf:string;deadlines:{run:Run;result:(Record<'deals'|'tickets'|'conversations'|'chargebacks'|'leads',Group>&{observedAt:string})|null};
 workflows:{run:Run;watch:{observedAt:string;waiting:number;due:number;interrupted:number;oldestDueAt:string|null}|null;stepsRunAt:string|null};
 directory:{state:'current'|'stale'|'never_built';savedAt:string|null;ageMs:number|null};
 sources:Array<{source:string;history:{state:'not_started'|'loading'|'done';percent:number};newestMessageAt:string|null;lastSyncAt:string|null}>;}
const runWords:Record<Run,string>={never_run:'Never recorded',on_time:'On time',late:'Late'};
const RunBadge=({run,words}:{run:Run|'warn'|'ok';words?:string})=><Badge variant={run==='late'||run==='warn'?'destructive':run==='never_run'?'secondary':'outline'}>{words??runWords[run as Run]}</Badge>;
const ago=(at:string|null|undefined)=>at?`${formatAge(at)} ago`:'Never recorded';
const lateKinds=[['deals','deal'],['tickets','ticket'],['conversations','conversation'],['chargebacks','chargeback'],['leads','lead']] as const;
/** What the CRM's own background checks last saved. Opening this page starts none of them. */
export function JobHealthPanel(){
 const query=useCrmQuery<Health>({queryKey:['/api/system/job-health'],refetchInterval:120_000});
 if(query.isPending)return <CrmDataState state="loading" message="Loading background checks…"/>;
 if(query.isError)return <CrmDataState state="unavailable" message="Background checks could not be read." onRetry={()=>void query.refetch()}/>;
 const {deadlines,workflows,directory,sources}=query.data,late=deadlines.result?lateKinds.map(([key,word])=>({key,word,...deadlines.result![key]})).filter(item=>item.count>0):[];
 const loading=sources.filter(source=>source.history.state!=='done');
 const card='min-w-0 space-y-1.5 rounded-lg border bg-card p-3 text-sm',head='flex flex-wrap items-center justify-between gap-2';
 return <section aria-labelledby="job-health-heading" className="space-y-2" data-testid="job-health-panel">
  <div className="flex items-center justify-between gap-2"><h2 id="job-health-heading" className="text-base font-semibold">Background checks</h2><Button variant="ghost" className="min-h-11" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh</Button></div>
  <div className="grid gap-3 md:grid-cols-2">
   <article className={card} data-testid="health-deadlines"><div className={head}><h3 className="font-medium">Deadlines</h3><RunBadge run={deadlines.run}/></div>
    {!deadlines.result?<p className="text-muted-foreground">No deadline check has been recorded yet.</p>:!late.length?<p>Nothing is overdue.</p>:<ul>{late.map(item=><li key={item.key}>{plural(item.count,item.word)} overdue{item.oldestAt&&<span className="text-muted-foreground">, oldest by {formatAge(item.oldestAt)}</span>}</li>)}</ul>}
    <p className="text-xs text-muted-foreground">Last check: {ago(deadlines.result?.observedAt)}. It only counts. No one is messaged.</p></article>
   <article className={card} data-testid="health-workflows"><div className={head}><h3 className="font-medium">Workflows</h3><RunBadge run={workflows.run}/></div>
    {workflows.watch?<p>{plural(workflows.watch.waiting,'run')} waiting, {workflows.watch.due} due now{workflows.watch.oldestDueAt&&workflows.watch.due>0?`, oldest late by ${formatAge(workflows.watch.oldestDueAt)}`:''}{workflows.watch.interrupted?`, ${workflows.watch.interrupted} interrupted`:''}.</p>:<p className="text-muted-foreground">No workflow check has been recorded yet.</p>}
    <p className="text-xs text-muted-foreground">Last check: {ago(workflows.watch?.observedAt)}. Waiting steps last ran: {workflows.stepsRunAt?ago(workflows.stepsRunAt):'never recorded'}.</p></article>
   <article className={card} data-testid="health-directory"><div className={head}><h3 className="font-medium">Merchant scores</h3><RunBadge run={directory.state==='current'?'ok':directory.state==='stale'?'warn':'never_run'} words={directory.state==='current'?'Up to date':directory.state==='stale'?'Out of date':'Never built'}/></div>
    <p>{directory.savedAt?`Last refreshed ${ago(directory.savedAt)}.`:'The merchant list has not been built yet.'}</p>{directory.state==='stale'&&<p className="text-destructive">Scores are more than 24 hours old. Check them before you use them.</p>}</article>
   <article className={card} data-testid="health-inbox"><div className={head}><h3 className="font-medium">Inbox history</h3><RunBadge run={loading.length?'warn':'ok'} words={loading.length?'Incomplete':'Loaded'}/></div>
    <ul className="space-y-1">{sources.map(source=><li key={source.source} className="flex flex-wrap justify-between gap-x-3"><span>{inboxSourceLabel(source.source)}</span>
     <span className="text-muted-foreground">{source.history.state==='done'?'Loaded':source.history.state==='loading'?`Loading, ${source.history.percent}%`:'Not started'} · newest {source.newestMessageAt?ago(source.newestMessageAt):'not recorded'}</span></li>)}</ul></article>
  </div><p className="text-xs text-muted-foreground">As of {formatBusinessDateTime(query.data.asOf)}</p></section>;
}
