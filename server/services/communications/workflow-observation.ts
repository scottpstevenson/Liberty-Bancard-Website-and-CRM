import { sql } from 'drizzle-orm';
import { db } from '../../db';
import { workflowRuntime } from './contracts';
/** Historical success is never evidence of current credentials or heartbeat.
 * There is no persisted heartbeat/credential proof in workflow_runs today. */
export async function readWorkflowObservations(){
  const result=await db.execute(sql`SELECT w.id,w.enabled,w.retired_at,r.created_at AT TIME ZONE 'UTC' AS last_run_at,r.status,r.log,
    (SELECT max(completed_at) FROM workflow_runs s WHERE s.workflow_id=w.id AND s.status='completed'
      AND NOT EXISTS(SELECT 1 FROM (
        SELECT DISTINCT ON (CASE WHEN l.value->>'step' ~ '^[1-9][0-9]*$' THEN (l.value->>'step')||':'||coalesce(l.value->>'action','') ELSE 'ordinal:'||l.ordinality::text END) l.value
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.log)='array' THEN s.log ELSE '[]'::jsonb END) WITH ORDINALITY l
        ORDER BY CASE WHEN l.value->>'step' ~ '^[1-9][0-9]*$' THEN (l.value->>'step')||':'||coalesce(l.value->>'action','') ELSE 'ordinal:'||l.ordinality::text END,l.ordinality DESC
      ) latest WHERE latest.value->>'status' IN ('failed','blocked','unknown_outcome','queued_no_ghl'))) AT TIME ZONE 'UTC' AS last_success_at
    FROM workflows w LEFT JOIN LATERAL(SELECT created_at,status,log FROM workflow_runs r
      WHERE r.workflow_id=w.id ORDER BY created_at DESC,id DESC LIMIT 1) r ON true`);
  return new Map((result.rows as any[]).map(row=>{
    const latest=new Map<string,any>();
    if(Array.isArray(row.log))row.log.forEach((entry:any,index:number)=>latest.set(
      Number.isInteger(entry?.step)&&entry.step>0?`${entry.step}:${entry.action??''}`:`ordinal:${index}`,entry));
    const problems=[...latest.values()].some(entry=>['failed','blocked','unknown_outcome','queued_no_ghl'].includes(entry?.status));
    return [Number(row.id),{...workflowRuntime({enabled:!!row.enabled,retired:!!row.retired_at,
      lastRunAt:row.last_run_at ? new Date(row.last_run_at).toISOString():null,
      lastSuccessAt:row.last_success_at ? new Date(row.last_success_at).toISOString():null,
      lastOutcome:problems?'blocked':row.status,credentials:'unobserved',heartbeatAt:null},Date.now(),15*60*1000),
      reason:problems?'A recorded action needs review.':'Current credentials and heartbeat are not observed.',owner:'Not recorded'}];
  }));
}
