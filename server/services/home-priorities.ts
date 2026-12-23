import {sql} from 'drizzle-orm';
import {db,pool} from '../db';
import {taskReadPredicate} from './task-read-authority';
import {operationsPrincipal} from './operations-authority';
import {contactReadPredicate} from './revenue-read-authority';
import {listRecentIntakeTriage} from './intake-center';
import {readOwnershipQueue} from './records-ownership-review';
import {WorkCommandError,type WorkActor} from './work-item-command';
export async function readHomeTaskPriorities(actor:WorkActor,asOf=new Date()){
 return db.transaction(async tx=>{
  const p=await operationsPrincipal(tx,actor);
  if(!p.email?.trim())throw new WorkCommandError('Assignment identity unavailable',409);
  const result=(await tx.execute(sql`WITH visible AS (
   SELECT tasks.id,tasks.title,c.company_name AS company,tasks.contact_id AS "contactId",tasks.priority,
    CASE WHEN tasks.due_date IS NULL THEN NULL ELSE to_char(tasks.due_date,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END AS "dueDate",
    coalesce((tasks.due_date AT TIME ZONE 'UTC')<${asOf}::timestamptz,false) AS overdue,
    CASE lower(coalesce(tasks.priority,'normal')) WHEN 'critical' THEN 4 WHEN 'urgent' THEN 3 WHEN 'high' THEN 2 WHEN 'low' THEN 0 ELSE 1 END AS severity,
    tasks.due_date AS due_sort
   FROM tasks LEFT JOIN contacts c ON c.id=tasks.contact_id
   WHERE ${taskReadPredicate({actor:{role:p.role??undefined,email:p.email},asOf,timezone:'America/New_York',states:['open','in_progress']})}
    AND coalesce(tasks.canonical_assignee,tasks.assigned_to) IN (${p.email},${p.id})
  ) SELECT count(*)::int AS "totalOpen",count(*) FILTER(WHERE overdue)::int AS "overdueCount",
   coalesce((SELECT jsonb_agg(row_to_json(top)) FROM (SELECT id,title,company,"contactId","dueDate",priority,overdue FROM visible
    ORDER BY overdue DESC,severity DESC,due_sort ASC NULLS LAST,id LIMIT 5) top),'[]'::jsonb) AS items FROM visible`)).rows[0];
  return {...result,items:result.items,asOf:asOf.toISOString(),scope:'Assigned to me; open authorized production tasks. Overdue first, then priority and deadline.'};
 });
}
/** Each card uses the same production/role cohort as its destination, not a capped browser sample. */
export async function readHomeAttention(actor:WorkActor){
 return db.transaction(async tx=>{
  const p=await operationsPrincipal(tx,actor),management=p.role==='admin'||p.role==='manager';
  const values:unknown[]=[],visible=contactReadPredicate({role:p.role??undefined,email:p.email},{limit:1,offset:0,recordClass:'production'},values);
  const replies=await pool.query(`SELECT count(*)::int total FROM tickets t LEFT JOIN contacts c ON c.id=t.contact_id
   WHERE crm_work_is_active('ticket',t.id) AND ((${visible}) OR (t.contact_id IS NULL AND ${management?'true':'false'}))
    AND coalesce(t.status,'New Ticket') NOT IN ('Resolved','Closed') AND t.sla_deadline<now()`,values);
  const queues:Array<{key:string;label:string;count:number;href:string}>=
   [{key:'replies',label:'Service requests past their response SLA',count:replies.rows[0].total,href:'/dashboard/support-hub?tab=tickets&ticketState=open&ticketSla=breached'}];
  if(management){const intake=await listRecentIntakeTriage('forms',p.role==='admin','attention');
   queues.push({key:'intake',label:'Website requests needing attention',count:intake[0]?.queue_total??0,href:'/dashboard/intake?tab=forms&intakeQueue=attention'});}
  const ownership=await readOwnershipQueue(actor,'awaiting_manager');
  queues.push({key:'handoffs',label:'Unassigned work needing ownership review',count:ownership.total,href:'/dashboard/tasks-appointments?tab=tasks&ownershipQueue=awaiting_manager'});
  return {queues,asOf:new Date().toISOString(),scope:'Authorized production queues across departments. Counts are independent; a request and its task can appear in different queues.'};
 });
}
