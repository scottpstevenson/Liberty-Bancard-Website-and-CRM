import {workflowRecoveryGuidance} from '../../../shared/workflow-recovery-guidance';
import { sql } from 'drizzle-orm';
import { db } from '../../db';
import { workflowRuntime } from './contracts';
/** The executor heartbeat comes only from the worker that runs waiting steps. `crm-deadline-checks` records a separate
 * watch row, so a fresh watch is never shown as a running executor. */
const WATCH_KEY='workflow_watch_heartbeat',WATCH_LATE_MS=15*60*1000;
/** Only the actual worker writes heartbeat evidence. Configuration is never credential proof. */
export async function recordWorkflowHeartbeat(){
 await db.execute(sql`INSERT INTO system_settings(key,value,updated_at)
 VALUES('workflow_executor_heartbeat',jsonb_build_object('observedAt',clock_timestamp(),'source','sla-worker.checkWaitingWorkflows'),now())
 ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`);
}
export async function readWorkflowObservations(){
  const result=await db.execute(sql`SELECT w.id,w.enabled,w.retired_at,w.actions,
    coalesce(u.email,w.trigger_config->>'operationsOwnerUserId','Not recorded') AS owner,
    h.value->>'observedAt' AS heartbeat_at,watch.value->>'observedAt' AS watched_at,r.created_at AT TIME ZONE 'UTC' AS last_run_at,r.status,r.log,
    (SELECT max(completed_at) FROM workflow_runs s WHERE s.workflow_id=w.id AND s.status='completed'
      AND NOT EXISTS(SELECT 1 FROM (
        SELECT DISTINCT ON (CASE WHEN l.value->>'step' ~ '^[1-9][0-9]*$' THEN (l.value->>'step')||':'||coalesce(l.value->>'action','') ELSE 'ordinal:'||l.ordinality::text END) l.value
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.log)='array' THEN s.log ELSE '[]'::jsonb END) WITH ORDINALITY l
        ORDER BY CASE WHEN l.value->>'step' ~ '^[1-9][0-9]*$' THEN (l.value->>'step')||':'||coalesce(l.value->>'action','') ELSE 'ordinal:'||l.ordinality::text END,l.ordinality DESC
      ) latest WHERE latest.value->>'status' IN ('failed','blocked','unknown_outcome','queued_no_ghl'))) AT TIME ZONE 'UTC' AS last_success_at
    FROM workflows w LEFT JOIN users u ON u.id=w.trigger_config->>'operationsOwnerUserId'
    LEFT JOIN system_settings h ON h.key='workflow_executor_heartbeat' LEFT JOIN system_settings watch ON watch.key=${WATCH_KEY} LEFT JOIN LATERAL(SELECT created_at,status,log FROM workflow_runs r
      WHERE r.workflow_id=w.id ORDER BY created_at DESC,id DESC LIMIT 1) r ON true`);
  return new Map((result.rows as any[]).map(row=>{
    const latest=new Map<string,any>();
    if(Array.isArray(row.log))row.log.forEach((entry:any,index:number)=>latest.set(
      Number.isInteger(entry?.step)&&entry.step>0?`${entry.step}:${entry.action??''}`:`ordinal:${index}`,entry));
    const problems=[...latest.values()].some(entry=>['failed','blocked','unknown_outcome','queued_no_ghl'].includes(entry?.status));
    const actions=Array.isArray(row.actions)?row.actions:[];
    const localOnly=actions.length>0&&actions.every((a:any)=>['create_task','create_audit_log'].includes(a?.type));
    const credentials=localOnly?'not_required':'unobserved';
    const watched=!!row.watched_at&&Date.now()-Date.parse(row.watched_at)<=WATCH_LATE_MS;
    const base=workflowRuntime({enabled:!!row.enabled,retired:!!row.retired_at,
      lastRunAt:row.last_run_at ? new Date(row.last_run_at).toISOString():null,
      lastSuccessAt:row.last_success_at ? new Date(row.last_success_at).toISOString():null,
      lastOutcome:problems?'blocked':row.status,credentials:localOnly?'valid':'unobserved',heartbeatAt:row.heartbeat_at},Date.now(),15*60*1000);
    return [Number(row.id),{...base,runtime:base.runtime==='Never recorded'&&watched?'Watched, steps not running':base.runtime,watchedAt:row.watched_at??null,
      configured:row.retired_at?'Retired':!actions.length?'Draft':row.enabled?'Published':'Paused',
      heartbeatAt:row.heartbeat_at??null,heartbeatSource:'sla-worker.checkWaitingWorkflows',credentials,
      credentialSource:localOnly?'Definition contains only local task/audit actions':'No current provider credential verification is recorded',
      blockedSteps:workflowRecoveryGuidance(row.log),
      reason:problems?'A recorded action needs review.':localOnly?'Local actions require no provider credentials.':'Provider credentials remain unobserved.',owner:row.owner}];
  }));
}
