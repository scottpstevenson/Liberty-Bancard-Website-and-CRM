import {useState} from 'react';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {decodeWorkerRuntime,workerObservationLabel,type WorkerRuntime} from "@shared/worker-runtime-state";
import {useCrmQuery} from '@/hooks/use-crm-query';
import {plainLabel} from '@/lib/plain-label';
const SENDING:Record<string,string>={paused:'Sending is paused.',activating:'Sending is being turned on.',unpaused:'Sending is not paused.'};
const JOB_STATE:Record<string,string>={'Not selected':'off','Selected, not ready':'on, not started','Queue unavailable':'on, could not be checked','Queue paused':'paused','Heartbeat stale':'on, but has gone quiet','Worker active; event/cron driven':'on',Observed:'on','Awaiting heartbeat':'on, not seen yet'};
export function WorkerRuntimeSummary(){
 const [expanded,setExpanded]=useState(false);
 const query=useCrmQuery<WorkerRuntime>({queryKey:['/api/admin/worker-heartbeats'],refetchInterval:30000});
 if(query.isPending)return <p role="status" className="text-sm">Loading background jobs…</p>;
 const data=decodeWorkerRuntime(query.data);
 const link='min-h-6 underline underline-offset-4 focus-visible:outline max-md:min-h-11';
 if(query.isError||!data)return <div role="status" className="text-sm"><p>Background jobs could not be loaded.</p><button className={link} onClick={()=>query.refetch()}>Try again</button></div>;
 return <div className="space-y-1 text-sm" data-testid="worker-runtime-summary">
  <p>{plural(data.heartbeats.filter(w=>w.expectedSelected).length,'background job')} switched on. {SENDING[data.pauseReason.state]??'Whether sending is on could not be read.'}</p>
  <p className="text-muted-foreground">Checked {formatBusinessDateTime(data.asOf)}.</p>
  <button className={link} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} data-testid="button-each-job">{expanded?'Hide':'Show'} each job</button>
  {expanded&&<div className="space-y-2 rounded-lg border bg-card p-4"><p className="text-muted-foreground">Profile: {data.backgroundProfile}. A running job does not mean its work is finished, and it does not allow sending.</p>
   <ul className="max-h-60 space-y-1 overflow-y-auto" aria-label="Background jobs">{data.heartbeats.map(w=><li key={w.queueName} className="break-words"><span className="font-medium">{plainLabel(w.queueName.replace(/-/g,'_'))}</span>: {JOB_STATE[workerObservationLabel(w)]}{w.lastSeenAt?`, ${formatBusinessDateTime(w.lastSeenAt)}`:''}</li>)}</ul></div>}
 </div>;
}
