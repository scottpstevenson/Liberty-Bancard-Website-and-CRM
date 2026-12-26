import {metricContract} from '../../shared/metric-contract';
import {sql} from 'drizzle-orm';
import {db,pool} from '../db';
import {taskReadPredicate} from './task-read-authority';
import {operationsPrincipal} from './operations-authority';
import {contactReadPredicate} from './revenue-read-authority';
import {listRecentIntakeTriage,readTaskSubmissions,type TaskSubmission} from './intake-center';
import {readOwnershipQueue} from './records-ownership-review';
import {WorkCommandError,type WorkActor} from './work-item-command';
import { ownerEmailSql } from "./owner-email";
export async function readHomeTaskPriorities(actor:WorkActor,asOf=new Date()){
 let reviewer:string|null=null;
 const read=await db.transaction(async tx=>{
  const p=await operationsPrincipal(tx,actor);
  if(!p.email?.trim())throw new WorkCommandError('Assignment identity unavailable',409);
  const management=p.role==='admin'||p.role==='manager';
  if(management)reviewer=p.role!;
  const result=(await tx.execute(sql`WITH visible AS (
   SELECT tasks.id,tasks.title,c.company_name AS company,tasks.contact_id AS "contactId",tasks.priority,
    CASE WHEN ${management} OR ${ownerEmailSql(sql`c.assigned_to`,p.email)} THEN c.phone END AS phone,
    CASE WHEN ${management} OR ${ownerEmailSql(sql`d.owner`,p.email)} THEN d.stage END AS "dealStage",
    CASE WHEN ${management} OR ${ownerEmailSql(sql`d.owner`,p.email)} THEN d.total_volume::text END AS "monthlyVolume",
    CASE WHEN tasks.due_date IS NULL THEN NULL ELSE to_char(tasks.due_date,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END AS "dueDate",
    coalesce((tasks.due_date AT TIME ZONE 'UTC')<${asOf}::timestamptz,false) AS overdue,
    CASE lower(coalesce(tasks.priority,'normal')) WHEN 'critical' THEN 4 WHEN 'urgent' THEN 3 WHEN 'high' THEN 2 WHEN 'low' THEN 0 ELSE 1 END AS severity,
    tasks.due_date AS due_sort
   FROM tasks LEFT JOIN contacts c ON c.id=tasks.contact_id
   LEFT JOIN deals d ON d.id=tasks.deal_id AND d.archived_at IS NULL
   WHERE ${taskReadPredicate({actor:{role:p.role??undefined,email:p.email},asOf,timezone:'America/New_York',states:['open','in_progress']})}
    AND (${ownerEmailSql(sql`coalesce(tasks.canonical_assignee,tasks.assigned_to)`,p.email)} OR coalesce(tasks.canonical_assignee,tasks.assigned_to)=${p.id})
  ) SELECT count(*)::int AS "totalOpen",count(*) FILTER(WHERE overdue)::int AS "overdueCount",
   coalesce((SELECT jsonb_agg(row_to_json(top)) FROM (SELECT id,title,company,"contactId",phone,"dealStage","monthlyVolume","dueDate",priority,overdue FROM visible
    ORDER BY overdue DESC,severity DESC,due_sort ASC NULLS LAST,id LIMIT 5) top),'[]'::jsonb) AS items FROM visible`)).rows[0];
  const metric=(overdue:boolean)=>metricContract({name:overdue?'My overdue tasks':'My open tasks',object:'task',inclusion:['Currently authorized production tasks assigned to the signed-in account','Open or in-progress authority state',...(overdue?['Recorded due_date precedes the observation instant']:[])],exclusion:['Trashed tasks','Unavailable linked records','Completed or cancelled work','Other assignees'],ownerScope:'assigned to me',eventDate:overdue?'due_date':'current authority state',timezone:'America/New_York',source:['tasks','contacts','deals'],asOf:asOf.toISOString(),from:null,until:null,snapshot:'single_statement',filters:{taskState:'open',taskOwner:'mine',...(overdue?{due:'overdue'}:{})},drilldown:'/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine'+(overdue?'&due=overdue':''),availability:'observed',sampleSize:Number(overdue?result.overdueCount:result.totalOpen)});
  return {...result,metrics:{open:metric(false),overdue:metric(true)},items:result.items,asOf:asOf.toISOString(),scope:'Assigned to me; open authorized production tasks. Overdue first, then priority and deadline.'};
 });
 // Submissions are read by the staff who review them. Everyone else keeps the task's own words.
 const items=read.items as Array<{id:number}>;
 const about=reviewer?await readTaskSubmissions(items.map(item=>item.id),reviewer==='admin'):new Map<number,TaskSubmission>();
 return {...read,items:items.map(item=>({...item,submission:about.get(item.id)??null}))};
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
   [{key:'replies',label:'Support tickets past their due time',count:replies.rows[0].total,href:'/dashboard/support-hub?tab=tickets&ticketState=open&ticketSla=breached'}];
  if(management){const intake=await listRecentIntakeTriage('forms',p.role==='admin','attention');
   queues.push({key:'intake',label:'Website requests that need attention',count:intake[0]?.queue_total??0,href:'/dashboard/intake?tab=forms&intakeQueue=attention'});}
  const ownership=await readOwnershipQueue(actor,'awaiting_manager');
  queues.push({key:'handoffs',label:'Unassigned tasks only a manager can assign',count:ownership.total,href:'/dashboard/tasks-appointments?tab=tasks&ownershipQueue=awaiting_manager'});
  const asOf=new Date().toISOString();
  const defined=queues.map(q=>({...q,contract:metricContract({name:q.label,object:q.key==='replies'?'ticket':q.key==='intake'?'website_request':'ownership_review',inclusion:q.key==='replies'?['Open authorized production cases or unlinked staff cases','Recorded sla_deadline precedes the observation instant; this is a case deadline, not a per-message reply timer']:q.key==='intake'?['Recorded website requests in the attention queue under current staff authority']:['Current authorized ownership requests awaiting manager review'],exclusion:q.key==='replies'?['Resolved or closed cases','Trashed cases','Missing recorded deadlines']:['Unavailable records','Rows outside this exact destination cohort'],ownerScope:management?'staff':'currently owned',eventDate:q.key==='replies'?'sla_deadline':'current queue state',timezone:'America/New_York',source:q.key==='replies'?['tickets','contacts']:q.key==='intake'?['inbound_requests','intake_operations']:['crm_work_ownership_reviews'],asOf,from:null,until:null,snapshot:'separate_statements',filters:q.key==='replies'?{ticketState:'open',ticketSla:'breached'}:q.key==='intake'?{intakeQueue:'attention'}:{ownershipQueue:'awaiting_manager'},drilldown:q.href,availability:'observed',sampleSize:q.count})}));
  return {queues:defined,asOf,scope:'Authorized production queues across departments. Counts are independent; a request and its task can appear in different queues.'};
 });
}
