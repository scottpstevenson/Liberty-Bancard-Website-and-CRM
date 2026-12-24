import {zonedRow} from "../services/zoned-row";
import {sanitizeAuditPayload} from "../services/audit-sanitizer";
import type {Express} from 'express';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {db} from '../db';
import {requireRole} from '../replit_integrations/auth';
import {serverError} from '../utils/server-error';
class SplitError extends Error {constructor(message:string,readonly status:number){super(message)}}
export function registerAgentSplitApprovalRoutes(app:Express){
 app.get('/api/agents/:id/split-approvals',requireRole('admin','manager'),async(req,res)=>{
  const id=z.coerce.number().int().positive().safeParse(req.params.id);if(!id.success)return res.status(400).json({message:'Invalid agent'});
  try{const rows=await db.execute(sql`SELECT id,old_percent AS "oldPercent",proposed_percent AS "proposedPercent",requested_by AS "requestedBy",requested_at AS "requestedAt",expires_at AS "expiresAt",approved_by AS "approvedBy",consumed_at AS "consumedAt",expected_updated_at AS "expectedUpdatedAt" FROM agent_split_approvals WHERE agent_id=${id.data} ORDER BY requested_at DESC,id DESC LIMIT 20`);res.set('Cache-Control','no-store').json({items:rows.rows.map(row=>zonedRow(row as Record<string,unknown>))});}catch(e){serverError(res,e)}
 });
 app.post('/api/agents/:id/split-approvals',requireRole('admin'),async(req,res)=>{
  const id=z.coerce.number().int().positive().safeParse(req.params.id),body=z.object({proposedPercent:z.number().int().min(0).max(100),expectedUpdatedAt:z.string().datetime().nullable()}).strict().safeParse(req.body);
  if(!id.success||!body.success)return res.status(400).json({message:'Reload the agent and choose a split from 0 to 100.'});
  try{const result=await db.transaction(async tx=>{
   const actor=String((req.user as any).id);
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('liberty-effective-admin-membership',0))`);
   const principal=(await tx.execute(sql`SELECT id,account_version FROM users WHERE id=${actor} AND role='admin' AND account_state='active' FOR SHARE`)).rows[0];
   if(!principal)throw new SplitError('Administrator unavailable',403);
   const before=(await tx.execute(sql`SELECT commission_split_percent,updated_at FROM agents WHERE id=${id.data} FOR UPDATE`)).rows[0];
   if(!before)throw new SplitError('Agent not found',404);
   if((before.updated_at?new Date(before.updated_at as string).toISOString():null)!==body.data.expectedUpdatedAt)throw new SplitError('Agent changed. Reload before requesting approval.',409);
   if(before.commission_split_percent===body.data.proposedPercent)throw new SplitError('Choose a different split.',409);
   const requestId=randomUUID();
   await tx.execute(sql`INSERT INTO agent_split_approvals(id,agent_id,expected_updated_at,old_percent,proposed_percent,requested_by,requester_version) VALUES(${requestId},${id.data},(SELECT updated_at FROM agents WHERE id=${id.data}),${before.commission_split_percent},${body.data.proposedPercent},${actor},${principal.account_version})`);
   await tx.execute(sql`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_state) VALUES(${actor},'agent.split.request','agent',${id.data},${JSON.stringify(sanitizeAuditPayload({requestId,oldPercent:before.commission_split_percent,proposedPercent:body.data.proposedPercent}))}::jsonb)`);
   return {id:requestId};
  });res.status(201).json(result);}catch(e){if(e instanceof SplitError)return res.status(e.status).json({message:e.message});serverError(res,e)}
 });
 app.post('/api/agents/:id/split-approvals/:requestId/approve',requireRole('admin'),async(req,res)=>{
  const id=z.coerce.number().int().positive().safeParse(req.params.id),requestId=z.string().uuid().safeParse(req.params.requestId);
  if(!id.success||!requestId.success||!z.object({}).strict().safeParse(req.body).success)return res.status(400).json({message:'Invalid approval'});
  try{await db.transaction(async tx=>{
   const actor=String((req.user as any).id);
   // Serialize with account lifecycle changes before locking the target profile.
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('liberty-effective-admin-membership',0))`);
   const before=(await tx.execute(sql`SELECT * FROM agents WHERE id=${id.data} FOR UPDATE`)).rows[0];
   const request=(await tx.execute(sql`SELECT * FROM agent_split_approvals WHERE id=${requestId.data} AND agent_id=${id.data} FOR UPDATE`)).rows[0];
   if(!before||!request)throw new SplitError('Approval not found',404);
   if(request.requested_by===actor)throw new SplitError('A different administrator must approve this change.',403);
   const principals=(await tx.execute(sql`SELECT id,role,account_state,account_version FROM users WHERE id IN (${actor},${request.requested_by}) ORDER BY id FOR SHARE`)).rows;
   const reviewer=principals.find(p=>p.id===actor),requester=principals.find(p=>p.id===request.requested_by);
   if(!reviewer||reviewer.role!=='admin'||reviewer.account_state!=='active')throw new SplitError('Administrator unavailable',403);
   if(!requester||requester.role!=='admin'||requester.account_state!=='active'||requester.account_version!==request.requester_version)throw new SplitError('Requesting administrator changed. Request approval again.',409);
   if(request.consumed_at||request.approved_by||new Date(request.expires_at as string).getTime()<=Date.now())throw new SplitError('Approval already used or expired.',409);
   const version=(await tx.execute(sql`SELECT a.updated_at IS NOT DISTINCT FROM r.expected_updated_at AS matches FROM agents a JOIN agent_split_approvals r ON r.agent_id=a.id WHERE r.id=${requestId.data}`)).rows[0];
   if(!version?.matches||before.commission_split_percent!==request.old_percent)throw new SplitError('Agent changed. Request approval again.',409);
   await tx.execute(sql`UPDATE agent_split_approvals SET approved_by=${actor},approved_at=now() WHERE id=${requestId.data}`);
   await tx.execute(sql`SELECT set_config('crm.agent_split_approval',${requestId.data},true)`);
   await tx.execute(sql`UPDATE agents SET commission_split_percent=${request.proposed_percent},updated_at=greatest(clock_timestamp(),coalesce(updated_at,clock_timestamp())+interval '1 millisecond') WHERE id=${id.data}`);
   await tx.execute(sql`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_state,after_state) VALUES(${actor},'agent.split.approve','agent',${id.data},${JSON.stringify(sanitizeAuditPayload({commissionSplitPercent:request.old_percent}))}::jsonb,${JSON.stringify(sanitizeAuditPayload({commissionSplitPercent:request.proposed_percent,requestId:requestId.data,requestedBy:request.requested_by}))}::jsonb)`);
  });res.json({approved:true});}catch(e){if(e instanceof SplitError)return res.status(e.status).json({message:e.message});serverError(res,e)}
 });
}
