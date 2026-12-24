import type {Pool} from 'pg';
import {DEFAULT_SLA_RULES} from '../../../shared/sla-rules';
/**
 * Local deadline and workflow watch (capability group `crm-deadline-checks`).
 *
 * The full `sla-checks` worker mixes these reads with task creation, staff email, HighLevel email and workflow actions,
 * so it is deliberately NOT called from here. This file imports no sender, provider client, storage helper or queue: it
 * runs SELECTs inside a READ ONLY transaction, then saves two bounded rows in system_settings. It never creates a task or
 * notification, never moves a deal and never resumes a workflow step.
 */
export const DEADLINE_CHECK_KEY='crm_deadline_check';
export const WORKFLOW_WATCH_KEY='workflow_watch_heartbeat';
export const DEADLINE_CHECK_EVERY_MS=5*60_000;
export type DeadlineGroup={count:number;oldestAt:string|null;ids:number[]};
export type DeadlineCheck={observedAt:string;deals:DeadlineGroup&{byRule:Array<{name:string;stage:string;limitMinutes:number;count:number}>};
  tickets:DeadlineGroup;conversations:DeadlineGroup;chargebacks:DeadlineGroup;leads:DeadlineGroup;effects:'record_only'};
export type WorkflowWatch={observedAt:string;waiting:number;due:number;interrupted:number;oldestDueAt:string|null;effects:'record_only'};
const LISTED=20;
const group=(row:any):DeadlineGroup=>({count:Number(row?.count??0),oldestAt:row?.oldest?new Date(row.oldest).toISOString():null,ids:row?.ids??[]});
export async function runDeadlineChecks(pool:Pool,leadScoreThreshold=Number.parseInt(process.env.LEAD_SLA_SCORE_THRESHOLD??'40',10)||40){
 const client=await pool.connect();let deadlines:DeadlineCheck,workflows:WorkflowWatch;
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await client.query("SET LOCAL statement_timeout='20s'");
  const {rows:[clock]}=await client.query('SELECT clock_timestamp() AS at');const observedAt=clock.at.toISOString();
  const {rows:configured}=await client.query('SELECT name,entity_type,stage,max_duration_minutes,is_active FROM sla_configs ORDER BY id');
  // Same rule choice as the full worker: saved rules win, otherwise the built-in defaults.
  const rules=(configured.length?configured.filter(r=>r.is_active).map(r=>({name:r.name,entityType:r.entity_type,stage:r.stage,maxDurationMinutes:r.max_duration_minutes})):DEFAULT_SLA_RULES)
   .filter(r=>r.entityType==='deal'&&r.stage).slice(0,100);
  const {rows}=await client.query(`WITH rules AS (SELECT * FROM jsonb_to_recordset($1::jsonb) r(name text,stage text,"maxDurationMinutes" int)),
   late AS MATERIALIZED (SELECT d.id,r.name,r.stage,r."maxDurationMinutes" AS limit_minutes,d.updated_at+make_interval(mins=>r."maxDurationMinutes") AS due
    FROM rules r JOIN deals d ON d.stage=r.stage LEFT JOIN contacts c ON c.id=d.contact_id
    WHERE d.closed_at IS NULL AND d.archived_at IS NULL AND d.record_class='production' AND d.updated_at<(now() AT TIME ZONE 'UTC')-make_interval(mins=>r."maxDurationMinutes")
     AND NOT (r.stage='New Lead' AND c.id IS NOT NULL AND coalesce(c.email,'')='' AND coalesce(c.phone,'')=''))
   SELECT (SELECT count(DISTINCT id)::int FROM late) AS count,(SELECT min(due) AT TIME ZONE 'UTC' FROM late) AS oldest,
    (SELECT coalesce(jsonb_agg(id ORDER BY due),'[]') FROM (SELECT id,min(due) due FROM late GROUP BY id ORDER BY 2 LIMIT ${LISTED}) x) AS ids,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('name',name,'stage',stage,'limitMinutes',limit_minutes,'count',n) ORDER BY n DESC,name),'[]') FROM (SELECT name,stage,limit_minutes,count(*)::int n FROM late GROUP BY 1,2,3) y) AS by_rule`,[JSON.stringify(rules)]);
  const late=async(table:string,due:string,where:string,params:unknown[]=[])=>group((await client.query(
   `WITH late AS (SELECT x.id,${due} AS due FROM ${table} x WHERE ${due}<(now() AT TIME ZONE 'UTC') AND ${where})
    SELECT (SELECT count(*)::int FROM late) AS count,(SELECT min(due) AT TIME ZONE 'UTC' FROM late) AS oldest,
    (SELECT coalesce(jsonb_agg(id ORDER BY due),'[]') FROM (SELECT * FROM late ORDER BY due LIMIT ${LISTED}) s) AS ids`,params)).rows[0]);
  deadlines={observedAt,deals:{...group(rows[0]),byRule:rows[0].by_rule},
   tickets:await late('tickets','x.sla_deadline',"crm_work_is_active('ticket',x.id) AND x.resolved_at IS NULL AND coalesce(x.status,'') NOT IN('Resolved','Closed')"),
   conversations:await late('inbox_items','x.sla_due_at',"coalesce(x.status,'new')<>'resolved' AND EXISTS(SELECT 1 FROM contacts c WHERE c.id=x.contact_id AND c.archived_at IS NULL AND c.record_class='production')"),
   chargebacks:await late('chargebacks','x.response_deadline',"x.status NOT IN('Won','Lost')"),
   leads:await late('contacts','x.next_sla_due_at',"x.archived_at IS NULL AND x.record_class='production' AND x.lead_score>=$1",[leadScoreThreshold]),effects:'record_only'};
  const {rows:[runs]}=await client.query(`SELECT count(*) FILTER(WHERE status='waiting')::int AS waiting,
    count(*) FILTER(WHERE status='waiting' AND next_run_at<=(now() AT TIME ZONE 'UTC'))::int AS due,
    min(next_run_at) FILTER(WHERE status='waiting' AND next_run_at<=(now() AT TIME ZONE 'UTC')) AT TIME ZONE 'UTC' AS oldest,
    count(*) FILTER(WHERE status='running' AND lease_expires_at<now())::int AS interrupted FROM workflow_runs WHERE status IN('waiting','running')`);
  workflows={observedAt,waiting:runs.waiting,due:runs.due,interrupted:runs.interrupted,oldestDueAt:runs.oldest?.toISOString()??null,effects:'record_only'};
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK').catch(()=>undefined);throw error;}finally{client.release();}
 // The only writes in this job. An older overlapping run can never replace a newer result.
 await pool.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,now()),($3,$4::jsonb,now())
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE coalesce(system_settings.value->>'observedAt','')<=excluded.value->>'observedAt'`,
  [DEADLINE_CHECK_KEY,JSON.stringify(deadlines),WORKFLOW_WATCH_KEY,JSON.stringify(workflows)]);
 return {deadlines,workflows,providerEffects:0 as const,messagesSent:0 as const};
}
