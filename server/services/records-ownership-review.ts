import {commandWorkItems} from "./work-item-command";
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {tasks,users} from '../../shared/schema';
import {ownershipReview} from '../../shared/crm-records-contracts';
import {taskReadPredicate} from './task-read-authority';
import {recordsCommand,recordsActor,recordRows} from './records-command';
import {db} from '../db';
import {WorkCommandError,type WorkActor} from './work-item-command';
import { ownerEmailSql, sameOwnerEmail } from "./owner-email";
/** Bounded staff directory for name pickers. Agents learn staff identity only, never their record counts or ownership. */
/** A search returns its first 25 matches. Without a search it is the whole staff list, which screens use to put a name to every owner. */
export async function searchRecordsStaff(actor:WorkActor,q:string,reviewersOnly=false){
 return db.transaction(async tx=>{
  await recordsActor(tx,actor);
  const pattern='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  return recordRows(await tx.execute(sql`SELECT id,concat_ws(' ',first_name,last_name) AS name,email,role FROM users
   WHERE account_state='active' AND role IN ('admin','manager','agent') ${reviewersOnly?sql`AND role IN ('admin','manager')`:sql``}
   AND (lower(concat_ws(' ',first_name,last_name)) LIKE ${pattern} OR lower(email) LIKE ${pattern}) ORDER BY email,id LIMIT ${q.trim()?25:500}`));
 });
}
export async function requestOwnershipReview(actor:WorkActor,input:z.infer<typeof ownershipReview>){
 return recordsCommand(actor,input.commandId,'ownership_review_requested',input,async(tx,p)=>{
  const t=recordRows(await tx.execute(sql`SELECT id,authority_fence FROM tasks WHERE id=${input.taskId}
   AND ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'America/New_York',intakeReviewTaskId:input.taskId})} FOR SHARE`))[0];
  if(!t)throw new WorkCommandError('Task unavailable',404);
  if(t.authority_fence!==input.expectedFence)throw new WorkCommandError('Task changed. Reload before requesting review.',409);
  const assignee=recordRows(await tx.execute(sql`SELECT id FROM users WHERE id=${input.proposedAssignee} AND account_state='active' AND role IN ('admin','manager','agent') FOR SHARE`))[0];
  const reviewer=recordRows(await tx.execute(sql`SELECT id FROM users WHERE id=${input.reviewerId} AND account_state='active' AND role IN ('admin','manager') FOR SHARE`))[0];
  if(!assignee||!reviewer)throw new WorkCommandError('Choose active staff and an authorized manager',400);
  const prior=recordRows(await tx.execute(sql`SELECT id FROM crm_work_ownership_reviews WHERE task_id=${input.taskId} AND requested_by=${p.id} AND state='pending'`))[0];
  if(prior)throw new WorkCommandError('A pending ownership review already exists for this task',409);
  return recordRows(await tx.execute(sql`INSERT INTO crm_work_ownership_reviews(task_id,requested_by,proposed_assignee,reviewer_id,expected_fence,reason,command_id)
   VALUES(${input.taskId},${p.id},${input.proposedAssignee},${input.reviewerId},${input.expectedFence},${input.reason},${input.commandId}::uuid) RETURNING id,state,version`))[0];
 });
}
export async function readOwnershipReviews(actor:WorkActor){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  // Recheck task scope on every read, including after reassignment/revocation.
  return recordRows(await tx.execute(sql`SELECT coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email) AS "proposedName",
   coalesce(nullif(trim(concat_ws(' ',v.first_name,v.last_name)),''),v.email) AS "reviewerName",r.decision_reason AS "decisionReason",r.id,r.task_id AS "taskId",r.reason,r.state,r.version,r.requested_by AS "requestedBy",r.created_at AS "createdAt",
   r.proposed_assignee AS "proposedAssignee",r.reviewer_id AS "reviewerId" FROM crm_work_ownership_reviews r JOIN tasks ON tasks.id=r.task_id JOIN users u ON u.id=r.proposed_assignee JOIN users v ON v.id=r.reviewer_id
   WHERE ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'America/New_York'})}
   AND ${p.role==='agent'?sql`r.requested_by=${p.id}`:sql`true`} ORDER BY r.created_at DESC LIMIT 100`));
 });
}
/** Approve through the standard fenced task command, or resolve a separately completed handoff. Linked record ownership never changes here. */
export async function decideOwnershipReview(actor:WorkActor,id:number,input:{commandId:string;expectedVersion:number;decision:'approved'|'declined'|'resolved';reason:string}){
 return recordsCommand(actor,input.commandId,'ownership_review_decided',[id,input],async tx=>{
  const r=recordRows(await tx.execute(sql`SELECT * FROM crm_work_ownership_reviews WHERE id=${id} FOR UPDATE`))[0];
  if(!r)throw new WorkCommandError('Review unavailable',404);
  const reviewer=await recordsActor(tx,actor,true);
  if(reviewer.role!=='admin'&&actor.id!==r.reviewer_id)throw new WorkCommandError('Review unavailable',404);
  const visible=recordRows(await tx.execute(sql`SELECT id FROM tasks WHERE id=${r.task_id} AND ${taskReadPredicate({actor:reviewer,asOf:new Date(),timezone:'America/New_York'})}`));
  if(!visible.length)throw new WorkCommandError('Task unavailable',404);
  if(r.state!=='pending'||r.version!==input.expectedVersion)throw new WorkCommandError('Review changed. Reload before deciding.',409);
  if(input.decision==='approved'){
    await commandWorkItems({kind:'task',actor,commandId:input.commandId,items:[{id:r.task_id,expectedFence:r.expected_fence}],
      operation:'edit',updates:{assignedTo:r.proposed_assignee},context:{reviewId:id},
      eligible:async(_tx,before)=>['open','in_progress'].includes(before.authorityState)},tx);
  }
  const task=recordRows(await tx.execute(sql`SELECT canonical_assignee,assigned_to,authority_fence FROM tasks WHERE id=${r.task_id} AND deleted_at IS NULL FOR SHARE`))[0];
  const recipient=recordRows(await tx.execute(sql`SELECT email FROM users WHERE id=${r.proposed_assignee} AND account_state='active'`))[0];
  if(input.decision!=='declined'&&(!task||!recipient||task.authority_fence<=r.expected_fence||
    !sameOwnerEmail(task.canonical_assignee??task.assigned_to,recipient.email)))throw new WorkCommandError('Complete the authorized handoff first; this review cannot transfer ownership.',409);
  return recordRows(await tx.execute(sql`UPDATE crm_work_ownership_reviews SET state=${input.decision==='approved'?'resolved':input.decision},decision_reason=${input.reason},decided_by=${actor.id},decided_at=now(),version=version+1 WHERE id=${id} RETURNING id,state,version`))[0];
 },true);
}
/** Queue labels and row totals use one authorized statement snapshot. Claims still use the fenced work command. */
export async function readOwnershipQueue(actor:WorkActor,cohort:'unassigned'|'claimable'|'awaiting_manager',after=0){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor),management=(p.role==='admin'||p.role==='manager')&&!!p.email?.trim();
  const result=recordRows(await tx.execute(sql`WITH scoped AS (
   SELECT tasks.id,tasks.title,tasks.authority_fence AS fence,
    (${management} AND
      (tasks.contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts c WHERE c.id=tasks.contact_id AND ${ownerEmailSql(sql`c.assigned_to`,p.email)})) AND
      (tasks.deal_id IS NULL OR EXISTS(SELECT 1 FROM deals d LEFT JOIN contacts dc ON dc.id=d.contact_id WHERE d.id=tasks.deal_id AND ${ownerEmailSql(sql`d.owner`,p.email)}
        AND (d.contact_id IS NULL OR ${ownerEmailSql(sql`dc.assigned_to`,p.email)}) AND (tasks.contact_id IS NULL OR tasks.contact_id=d.contact_id))) AND
      (tasks.ticket_id IS NULL OR EXISTS(SELECT 1 FROM tickets t JOIN contacts tc ON tc.id=t.contact_id WHERE t.id=tasks.ticket_id AND ${ownerEmailSql(sql`tc.assigned_to`,p.email)}
        AND (tasks.contact_id IS NULL OR tasks.contact_id=t.contact_id))) AND
      NOT EXISTS(SELECT 1 FROM crm_work_ownership_reviews r WHERE r.task_id=tasks.id AND r.state='pending')) AS claimable
   FROM tasks WHERE ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'America/New_York',states:['open','in_progress']})}
    AND nullif(btrim(coalesce(tasks.canonical_assignee,tasks.assigned_to,'')),'') IS NULL
  ), chosen AS (SELECT * FROM scoped WHERE ${cohort==='claimable'?sql`claimable`:cohort==='awaiting_manager'?sql`NOT claimable`:sql`true`})
  SELECT (SELECT count(*)::int FROM scoped) AS unassigned,
   (SELECT count(*)::int FROM scoped WHERE claimable) AS claimable,
   (SELECT count(*)::int FROM scoped WHERE NOT claimable) AS awaiting_manager,
   (SELECT count(*)::int FROM chosen) AS total,
   coalesce((SELECT jsonb_agg(row_to_json(page)) FROM (SELECT id,title,fence,claimable FROM chosen WHERE id>${after} ORDER BY id LIMIT 26) page),'[]'::jsonb) AS items`))[0];
  const items=result.items.slice(0,25);
  return {...result,items,nextCursor:result.items.length>25?items[24].id:null,scope:'Open, authorized production tasks with no assignee. Counts and rows share one SQL snapshot.'};
 });
}
