import {proposedResponseTarget} from '../../shared/intake-response-proposals';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {accountabilityCommand,responseClock} from '../../shared/crm-records-contracts';
import {recordsCommand,recordRows,recordsActor} from './records-command';
import {readIntakeSource,type IntakeKind} from './intake-center';
import {db} from '../db';
import {WorkCommandError,type WorkActor} from './work-item-command';
export async function readIntakeAccountability(actor:WorkActor,kind:IntakeKind,id:string){
 return db.transaction(async tx=>{
  const principal=await recordsActor(tx,actor,true);
  const source=await readIntakeSource(kind,id);if(!source||(source.source_class==='privacy_request'&&principal.role!=='admin'))throw new WorkCommandError('Request unavailable',404);
  const row=recordRows(await tx.execute(sql`SELECT * FROM crm_intake_accountability WHERE source_kind=${kind} AND source_id=${id}`))[0]??null;
  const due=recordRows(await tx.execute(sql`SELECT t.due_date AT TIME ZONE 'UTC' AS due
    FROM (SELECT ${source.request_id}::uuid AS request_id) origin
    LEFT JOIN intake_operations op ON op.source_kind=${kind} AND op.source_id=${id}
    LEFT JOIN inbound_request_work_links w ON w.request_id=COALESCE(origin.request_id,op.request_id) AND w.work_type='task'
    JOIN tasks t ON t.id=COALESCE(w.task_id,op.task_id) AND t.deleted_at IS NULL
    ORDER BY t.id LIMIT 1`))[0]?.due;
  return {proposedTarget:proposedResponseTarget(kind,source.source_type),accountability:row,clock:responseClock({receivedAt:new Date(source.received_at).toISOString(),responseDueAt:row?.response_due_at?new Date(row.response_due_at).toISOString():null,
   taskDueAt:due?new Date(due).toISOString():null,respondedAt:row?.responded_at?new Date(row.responded_at).toISOString():null,paused:!!row?.paused_at,closed:!!row?.closed_at}),
   policy:'Response target must be agreed and recorded separately from task completion. Pausing retains the original deadline; resuming may reveal overdue work.'};
 });
}
export async function saveIntakeAccountability(actor:WorkActor,input:z.infer<typeof accountabilityCommand>){
 return recordsCommand(actor,input.commandId,'intake_accountability',input,async(tx,principal)=>{
  const source=await readIntakeSource(input.sourceKind,input.sourceId);if(!source||(source.source_class==='privacy_request'&&principal.role!=='admin'))throw new WorkCommandError('Request unavailable',404);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.sourceKind+':'+input.sourceId},416))`);
  for(const id of new Set([input.ownerId,input.escalationOwnerId])){
   const u=recordRows(await tx.execute(sql`SELECT id FROM users WHERE id=${id} AND account_state='active' AND role IN ('admin','manager') FOR SHARE`))[0];
   if(!u)throw new WorkCommandError('An authorized intake reviewer must own and monitor this request',400);
  }
  const before=recordRows(await tx.execute(sql`SELECT * FROM crm_intake_accountability WHERE source_kind=${input.sourceKind} AND source_id=${input.sourceId} FOR UPDATE`))[0];
  if(before?.trashed_at)throw new WorkCommandError("Restore the request from Trash before editing.",409);
  if((before?.version??0)!==input.expectedVersion)throw new WorkCommandError('Request accountability changed. Reload before saving.',409);
  if(Date.parse(input.responseDueAt)<new Date(source.received_at).getTime())throw new WorkCommandError('Response target cannot precede receipt',400);
  return recordRows(await tx.execute(sql`INSERT INTO crm_intake_accountability(source_kind,source_id,next_action,owner_id,escalation_owner_id,response_due_at,responded_at,waiting_reason,paused_at,closed_at,updated_by)
   VALUES(${input.sourceKind},${input.sourceId},${input.nextAction},${input.ownerId},${input.escalationOwnerId},${input.responseDueAt}::timestamptz,
    ${input.responded?new Date():null},${input.waitingReason},${input.paused?new Date():null},${input.closed?new Date():null},${actor.id})
   ON CONFLICT(source_kind,source_id) DO UPDATE SET next_action=EXCLUDED.next_action,owner_id=EXCLUDED.owner_id,escalation_owner_id=EXCLUDED.escalation_owner_id,
    response_due_at=EXCLUDED.response_due_at,responded_at=CASE WHEN ${input.responded} THEN coalesce(crm_intake_accountability.responded_at,now()) ELSE NULL END,
    waiting_reason=EXCLUDED.waiting_reason,paused_at=EXCLUDED.paused_at,closed_at=EXCLUDED.closed_at,updated_by=EXCLUDED.updated_by,updated_at=now(),version=crm_intake_accountability.version+1 RETURNING *`))[0];
 },true);
}
