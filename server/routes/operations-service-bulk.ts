import type {Express} from "express";
import {sql,eq,inArray} from "drizzle-orm";
import {tickets} from "@shared/schema";
import {workSelection} from "@shared/work-item-commands";
import {createHash} from "node:crypto";
import {z} from "zod";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal,type OperationsTx} from "../services/operations-authority";
import {bindWorkActor,commandWorkItems,validateLinks,resolveWorkAssignee,WorkCommandError,type WorkActor} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
import { sameOwnerEmail } from '../services/owner-email';
const selection=z.object({items:workSelection.refine(items=>items.length<=100,'Select at most 100 page rows'),operation:z.enum(['resolve','assign']),assignedTo:z.string().min(1).max(190).optional()}).strict();
type Selection=z.infer<typeof selection>;
async function preview(tx:OperationsTx,actor:WorkActor,b:Selection,lock=false){
 const principal=await operationsPrincipal(tx,actor);
 if(b.operation==='assign'&&!['admin','manager'].includes(principal.role??''))throw new WorkCommandError('Assignment unavailable.',404);
 if((b.operation==='assign')!==!!b.assignedTo)throw new WorkCommandError('Choose the intended assignment.',400);
 const assignee=b.assignedTo?await resolveWorkAssignee(b.assignedTo,tx):null;
 const query=tx.select().from(tickets).where(inArray(tickets.id,b.items.map(i=>i.id))).orderBy(tickets.id);
 const rows=await query.for(lock?'update':'share');
 const results=[];
 for(const item of b.items){
  const row=rows.find(r=>r.id===item.id);let reason:string|null=null,snapshot:unknown=null;
  try{
   if(!row||!(await tx.execute(sql`SELECT crm_work_is_active('ticket',${row.id}) active`)).rows[0].active)throw new WorkCommandError('Ticket unavailable.',404);
   const links=await validateLinks(tx,row,principal,'production');
   if(principal.role==='agent'&&!row.contactId)throw new WorkCommandError('Ticket unavailable.',404);
   snapshot={row,contactOwner:links.contact?.assignedTo??null,assignee:assignee?.id??null};
   if(row.authorityFence!==item.expectedFence)reason='This ticket changed after you selected it. Reload the list and select it again.';
   else if(assignee&&links.contact&&!sameOwnerEmail(links.contact.assignedTo,assignee.email))reason='This ticket is linked to a contact, so it can only go to that contact\u2019s owner.';
   results.push({id:item.id,label:row.subject,eligible:!reason,reason,snapshot});
  }catch(e){if(!(e instanceof WorkCommandError))throw e;results.push({id:item.id,label:'Unavailable ticket',eligible:false,reason:'You no longer have access to this ticket.',snapshot:null})}
 }
 const fingerprint=createHash('sha256').update(JSON.stringify({actor,selection:b,results})).digest('hex');
 return {fingerprint,matched:results.length,eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length,results:results.map(({snapshot,...row})=>row),policy:'Every selected ticket must be ready, otherwise nothing changes. Nothing is sent to a merchant.'};
}
export function registerOperationsServiceBulk(app:Express){
 app.post('/api/operations/tickets/bulk-preview',requireRole('admin','manager','agent'),async(req,res)=>{try{
  const b=selection.parse(req.body),actor=bindWorkActor(req.user);
  const result=await db.transaction(tx=>preview(tx,actor,b));res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
 app.post('/api/operations/tickets/bulk-confirm',requireRole('admin','manager','agent'),async(req,res)=>{try{
  const {fingerprint,commandId,confirmed,...b}=selection.extend({fingerprint:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict().parse(req.body);
  const actor=bindWorkActor(req.user),intent=JSON.stringify({b,fingerprint,confirmed});
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,actor);
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':'+commandId},0))`);
   const prior=(await tx.execute(sql`SELECT fingerprint,receipt FROM crm_operations_receipts WHERE actor_id=${actor.id} AND command_id=${commandId}::uuid`)).rows[0];
   if(prior){if(prior.fingerprint!==intent)throw new WorkCommandError('Command already has another intent.',409);return {...prior.receipt as object,replayed:true}}
   const current=await preview(tx,actor,b,true);
   if(current.fingerprint!==fingerprint)throw new WorkCommandError('Selection or dependencies changed. Review all rows again; nothing changed.',409);
   if(current.blocked)throw new WorkCommandError('Remove blocked rows and review the selection again; nothing changed.',409);
   const command=await commandWorkItems({kind:'ticket',actor,items:b.items,commandId,updates:b.operation==='resolve'?{status:'Resolved'}:{assignedTo:b.assignedTo}},tx);
   const receipt={changed:command.changed,results:command.results,providerEffects:false};
   await tx.execute(sql`INSERT INTO crm_operations_receipts(actor_id,command_id,fingerprint,receipt) VALUES(${actor.id},${commandId}::uuid,${intent},${JSON.stringify(receipt)}::jsonb)`);
   return receipt;
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
}
