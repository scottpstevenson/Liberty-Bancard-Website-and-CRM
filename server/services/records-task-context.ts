import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordRows} from './records-command';
import {companyPredicate} from './company-authority';
import {taskReadPredicate} from './task-read-authority';
import {readTaskEvidence} from './task-evidence';
import {WorkCommandError,type WorkActor} from './work-item-command';
/** Relations are recorded IDs only. This projection never uses task prose,
 * shared email, business names or a company membership to grant sibling access. */
export async function readTaskRelationships(actor:WorkActor,taskId:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  const task=recordRows(await tx.execute(sql`SELECT tasks.id,tasks.contact_id,tasks.deal_id,
   CASE WHEN tasks.source='inbound_request' AND EXISTS(SELECT 1 FROM inbound_request_work_links l JOIN inbound_requests r ON r.id=l.request_id
    WHERE l.work_type='task' AND l.task_id=tasks.id AND r.source_category='manual_crm') THEN 'human' ELSE tasks.source END AS source FROM tasks WHERE tasks.id=${taskId} AND ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'UTC',intakeReviewTaskId:taskId})}`))[0];
  if(!task)throw new WorkCommandError('Task unavailable',404);
  const companies=recordRows(await tx.execute(sql`SELECT companies.id,companies.legal_name AS name FROM companies WHERE ${companyPredicate(p)} AND
   (EXISTS(SELECT 1 FROM contact_companies cc WHERE cc.company_id=companies.id AND cc.contact_id=${task.contact_id}) OR
    EXISTS(SELECT 1 FROM deals WHERE deals.id=${task.deal_id} AND deals.company_id=companies.id)) ORDER BY companies.id`));
  return {taskId,source:task.source??'manual',companies,policy:'Only recorded, authorized company relationships. A company link does not grant access to sibling people or opportunities.'};
 });
}
/** Explicit manual queue for missing/competing request relationships. */
export async function readTaskSourceReviewQueue(actor:WorkActor,after=0){
 const p=await db.transaction(tx=>recordsActor(tx,actor,true));
 const rows=recordRows(await db.execute(sql`SELECT tasks.id,tasks.title,tasks.contact_id FROM tasks
  LEFT JOIN LATERAL(SELECT count(DISTINCT request_id)::int AS n,coalesce(bool_or(r.contact_id IS NOT NULL AND tasks.contact_id IS NOT NULL AND r.contact_id<>tasks.contact_id),false) AS contact_mismatch FROM (
   SELECT request_id FROM inbound_request_work_links WHERE work_type='task' AND task_id=tasks.id
   UNION SELECT request_id FROM intake_operations WHERE task_id=tasks.id AND ready AND request_id IS NOT NULL) links LEFT JOIN inbound_requests r ON r.id=links.request_id) request_links ON true
  LEFT JOIN LATERAL(SELECT count(DISTINCT source_kind||':'||source_id)::int AS n,coalesce(bool_or(source_kind='forms' AND source_id<>request_id::text),false) AS source_mismatch FROM intake_operations WHERE task_id=tasks.id AND ready) source_links ON true
  WHERE tasks.source IN ('inbound_request','intake_center') AND tasks.id>${after} AND (request_links.n<>1 OR request_links.contact_mismatch OR source_links.n>1 OR source_links.source_mismatch) AND
  ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'UTC',states:['open','in_progress']})} ORDER BY tasks.id LIMIT 26`));
 const items=[];
 for(const r of rows.slice(0,25)){const evidence=await readTaskEvidence({taskId:r.id,taskContactId:r.contact_id,role:p.role});items.push({id:r.id,title:r.title,state:evidence.state,reason:evidence.reason});}
 return {items,nextCursor:rows.length>25?rows[24].id:null,policy:'Missing or competing request links require manual source verification. No contact match or link is inferred from email, name or description.'};
}
