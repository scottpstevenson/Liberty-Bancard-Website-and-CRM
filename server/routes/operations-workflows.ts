import {sanitizeAuditPayload} from "../services/audit-sanitizer";
import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {createHash} from "node:crypto";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal,type OperationsTx} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
import {workflowDefinitionPin} from "../services/workflow-run-lease";
import {retryFailedWorkflowRun} from "../services/workflow-executor";
async function review(tx:OperationsTx,id:number){
 const run=(await tx.execute(sql`SELECT * FROM workflow_runs WHERE id=${id}`)).rows[0] as any;
 if(!run)throw new WorkCommandError("Run unavailable.",404);
 const workflow=(await tx.execute(sql`SELECT * FROM workflows WHERE id=${run.workflow_id} FOR SHARE`)).rows[0] as any;
 const actions=Array.isArray(workflow?.actions)?workflow.actions:[];
 const reason=!workflow||workflow.retired_at||!workflow.enabled?'Workflow unavailable or paused':
 !['failed','blocked'].includes(run.status)?'Only failed or blocked runs can be replayed':
 !actions.length||actions.some((a:any)=>!['create_task','create_audit_log'].includes(a?.type))?'Only local task and audit actions may be replayed here':
 !run.input_pin||run.input_pin!==workflowDefinitionPin(actions)?'Definition evidence is missing or changed':
 run.lease_expires_at&&new Date(run.lease_expires_at)>new Date()?'Another worker holds this run':
 (Array.isArray(run.log)?run.log:[]).some((e:any)=>e.status==='unknown_outcome'||e.reason==='workflow_definition_changed')?'Uncertain outcome requires investigation':null;
 const fingerprint=createHash('sha256').update(JSON.stringify({run,workflow})).digest('hex');
 return {runId:id,workflowId:run.workflow_id,fingerprint,eligible:!reason,reason,actions:actions.map((a:any)=>a.type),policy:'Completed steps keep their receipts. Only missing local effects are retried. No provider calls.',source:'workflow_runs + pinned workflows',status:run.status};
}
export function registerOperationsWorkflows(app:Express){
 app.get('/api/operations/workflow-owners',requireRole('admin','manager'),async(req,res)=>{try{
  const result=await db.transaction(async tx=>{await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);return (await tx.execute(sql`SELECT id,email FROM users WHERE account_state='active' AND role IN ('admin','manager') ORDER BY email,id`)).rows});
  res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get('/api/operations/workflow-runs/:id/replay',requireRole('admin','manager'),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().parse(req.params.id);
  const result=await db.transaction(async tx=>{await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);return review(tx,id)});
  res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
 app.post('/api/operations/workflow-runs/:id/replay',requireRole('admin','manager'),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().parse(req.params.id);
  const b=z.object({fingerprint:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict().parse(req.body);
  const actor=bindWorkActor(req.user),intent=JSON.stringify({id,...b});
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,actor,['admin','manager']);
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':'+b.commandId},0))`);
   const prior=(await tx.execute(sql`SELECT fingerprint,receipt FROM crm_operations_receipts WHERE actor_id=${actor.id} AND command_id=${b.commandId}::uuid`)).rows[0];
   if(prior){if(prior.fingerprint!==intent)throw new WorkCommandError('Command already used for another intent.',409);return {...prior.receipt as object,replayed:true}}
   const preview=await review(tx,id);
   if(preview.fingerprint!==b.fingerprint)throw new WorkCommandError('Run changed. Review again before confirming.',409);
   if(!preview.eligible)throw new WorkCommandError(preview.reason!,409);
   const outcome=await retryFailedWorkflowRun(id);
   const receipt={runId:id,...outcome,providerEffects:false};
   await tx.execute(sql`INSERT INTO crm_operations_receipts(actor_id,command_id,fingerprint,receipt) VALUES(${actor.id},${b.commandId}::uuid,${intent},${JSON.stringify(receipt)}::jsonb)`);
   return receipt;
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.patch('/api/operations/workflows/:id/owner',requireRole('admin','manager'),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().parse(req.params.id);
  const b=z.object({expectedVersion:z.number().int().positive(),ownerUserId:z.string().min(1)}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   const owner=(await tx.execute(sql`SELECT id FROM users WHERE id=${b.ownerUserId} AND account_state='active' AND role IN ('admin','manager') FOR SHARE`)).rows[0];
   if(!owner)throw new WorkCommandError('Choose an active staff owner.',409);
   const row=(await tx.execute(sql`UPDATE workflows SET trigger_config=coalesce(trigger_config,'{}'::jsonb)||jsonb_build_object('operationsOwnerUserId',${b.ownerUserId}::text),version=version+1 WHERE id=${id} AND version=${b.expectedVersion} RETURNING id,version`)).rows[0];
   if(!row)throw new WorkCommandError('Workflow changed. Refresh before assigning an owner.',409);
   await tx.execute(sql`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(${(req.user as any).id},'workflow_owner_updated','workflow',${id},${JSON.stringify(sanitizeAuditPayload({ownerUserId:b.ownerUserId,providerEffects:false}))}::jsonb)`);
   return row;
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
}
