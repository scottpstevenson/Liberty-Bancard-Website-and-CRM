import {createHash} from 'node:crypto';
import {sql,eq} from 'drizzle-orm';
import {tasks,tickets,rfis} from '@shared/schema';
import type {WorkTrashIntent} from '@shared/work-trash';
import {db} from '../db';
import {operationsPrincipal,type OperationsTx} from './operations-authority';
import {WorkCommandError,validateLinks,type WorkActor} from './work-item-command';
import {taskReadPredicate} from './task-read-authority';
import {auditChange} from './audit-change';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tables={task:tasks,ticket:tickets,rfi:rfis};
async function inspect(tx:OperationsTx,actor:WorkActor,b:WorkTrashIntent,lock=false){
 const p=await operationsPrincipal(tx,actor);
 if(p.id!==b.expectedActorId||p.accountVersion!==b.expectedAccountVersion)throw new WorkCommandError('Account changed. Review the selection again.',409);
 if(b.items.length>1&&p.role==='agent')throw new WorkCommandError('Bulk Trash is available to management only.',404);
 const snapshots:any[]=[],results=[];
 for(const item of b.items){
  const table=tables[b.kind];
  const [row]=await tx.select().from(table).where(eq(table.id,item.id)).for(lock?'update':'share');
  try{
   if(!row)throw new WorkCommandError('Work unavailable.',404);
   await validateLinks(tx,row,p,'production',true);
   if(p.role==='agent'&&b.kind!=='task'&&!row.contactId)throw new WorkCommandError('Work unavailable.',404);
   if(b.kind==='task'){
    const visible=await tx.select({id:tasks.id}).from(tasks).where(sql`${tasks.id}=${row.id} AND ${taskReadPredicate({actor:{role:p.role??undefined,email:p.email},asOf:new Date(),timezone:'UTC',includeDeletedForCommand:true})}`);
    if(!visible.length)throw new WorkCommandError('Work unavailable.',404);
   }
   const trash=(await tx.execute(sql`SELECT * FROM crm_work_trash WHERE object_kind=${b.kind} AND object_id=${row.id} FOR ${sql.raw(lock?'UPDATE':'SHARE')}`)).rows[0];
   let reason:string|null=null;
   if(row.authorityFence!==item.expectedFence)reason='Work changed since selection. Reload and select it again.';
   else if(b.operation==='restore'&&!trash?.trashed_at||b.operation==='restore'&&trash?.restored_at)reason='This work is not in local Trash.';
   else if(b.operation==='trash'&&(trash&&!trash.restored_at||b.kind==='task'&&(row as any).deletedAt))reason='This work is already retired or in Trash.';
   if((row as any).ticketId&&!(await tx.execute(sql`SELECT crm_work_is_active('ticket',${(row as any).ticketId}) active`)).rows[0].active)reason='Linked case is in Trash. Restore that case first.';
   if(b.kind==='task'){
    const pending=(await tx.execute(sql`SELECT event_key FROM task_authority_events claim WHERE claim.task_id=${row.id} AND claim.event_type='native_delete_intent' AND NOT EXISTS(SELECT 1 FROM task_authority_events terminal WHERE terminal.task_id=claim.task_id AND terminal.command_key=claim.command_key AND terminal.event_type IN ('native_delete_blocked','native_delete_failed','native_delete_local_committed'))`)).rows;
    if(pending.length)reason='A native deletion is pending or uncertain. Reconcile its retained outcome first.';
   }
   const linked=b.kind==='ticket'?(await tx.execute(sql`SELECT id,authority_fence FROM tasks WHERE ticket_id=${row.id} AND deleted_at IS NULL ORDER BY id FOR SHARE`)).rows:[];
   if(b.operation==='trash'&&linked.length)reason='Linked tasks must be reviewed separately before this case can move to Trash. Nothing cascades.';
   snapshots.push({row,trash,linked});
   results.push({id:row.id,label:(row as any).title??(row as any).subject,eligible:!reason,reason});
  }catch(e){if(!(e instanceof WorkCommandError))throw e;snapshots.push(null);results.push({id:item.id,label:'Unavailable work',eligible:false,reason:'Work or a linked record is unavailable under your current authority.'});}
 }
 return {fingerprint:hash({actor,b,snapshots}),eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length,results,
  policy:'Local Trash only. Status, owner, deadlines, evidence and remote records are retained. No cascade. All selected rows must remain eligible.',snapshots};
}
export async function previewWorkTrash(actor:WorkActor,b:WorkTrashIntent){return db.transaction(async tx=>{const {snapshots,...view}=await inspect(tx,actor,b);return view;});}
export async function commandWorkTrash(actor:WorkActor,b:WorkTrashIntent,commandId:string,fingerprint?:string){
 return db.transaction(async tx=>{
  await operationsPrincipal(tx,actor);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':work-trash:'+commandId},0))`);
  const intentHash=hash({b,fingerprint:fingerprint??null});
  const prior=(await tx.execute(sql`SELECT * FROM crm_work_trash_receipts WHERE actor_id=${actor.id} AND command_id=${commandId}::uuid`)).rows[0];
  // Current authority is rechecked even for a lost-response replay.
  const current=await inspect(tx,actor,b,true);
  if(prior){if(prior.intent_hash!==intentHash)throw new WorkCommandError('Command ID has a different retained intent.',409);
   if(current.snapshots.some(s=>!s))throw new WorkCommandError('Current work authority unavailable.',404);
   const receipt=prior.result as {changed:number;items:{id:number;authorityFence:number}[];providerEffects:false};
   if(!receipt || !Array.isArray(receipt.items) || receipt.changed!==b.items.length ||
       receipt.items.length!==receipt.changed || receipt.providerEffects!==false)
     throw new WorkCommandError('Stored recovery receipt is incomplete. Refresh your work before continuing.',409);
   return {...receipt,replayed:true};}
  if(fingerprint&&current.fingerprint!==fingerprint)throw new WorkCommandError('Work or linked effects changed. Review the selection again; nothing changed.',409);
  if(current.blocked)throw new WorkCommandError(current.results.filter(r=>!r.eligible).map(r=>r.reason).join(' '),409);
  await tx.execute(sql`SELECT set_config('crm.work_trash_command','on',true)`);
  const items=[];
  for(const s of current.snapshots){const before=s.row,table=tables[b.kind];
   if(b.operation==='trash')await tx.execute(sql`INSERT INTO crm_work_trash(object_kind,object_id,trashed_by,reason) VALUES(${b.kind},${before.id},${actor.id},${b.reason}) ON CONFLICT(object_kind,object_id) DO UPDATE SET trashed_at=now(),trashed_by=excluded.trashed_by,reason=excluded.reason,restored_at=NULL,restored_by=NULL`);
   // Preserve status and all linked state. deletedAt is the existing task default-read authority.
   const values=b.kind==='task'?{deletedAt:b.operation==='trash'?new Date():null,authorityFence:before.authorityFence+1}:{authorityFence:before.authorityFence+1,updatedAt:new Date()};
   const [after]=await tx.update(table).set(values).where(eq(table.id,before.id)).returning();
   if(b.operation==='restore')await tx.execute(sql`UPDATE crm_work_trash SET restored_at=now(),restored_by=${actor.id} WHERE object_kind=${b.kind} AND object_id=${before.id}`);
   await auditChange({userId:actor.id,actorType:'user',action:'work_'+b.operation,entityType:b.kind,entityId:before.id,before,after,details:{reason:b.reason,commandId,providerEffects:false,cascade:false}},tx);
   items.push({id:before.id,authorityFence:after.authorityFence});
  }
  await tx.execute(sql`SELECT set_config('crm.work_trash_command','off',true)`);
  const result={changed:items.length,items,replayed:false,providerEffects:false};
  await tx.execute(sql`INSERT INTO crm_work_trash_receipts(actor_id,command_id,intent_hash,result) VALUES(${actor.id},${commandId}::uuid,${intentHash},${JSON.stringify(result)}::jsonb)`);return result;
 }).catch(e=>{if(e?.code==='23505'||e?.cause?.code==='23505')throw new WorkCommandError('Restoration conflicts with an existing active issue. Review both records; nothing changed.',409);throw e;});
}
export async function listWorkTrash(actor:WorkActor){return db.transaction(async tx=>{
 const p=await operationsPrincipal(tx,actor),items=[];
 // Return the complete authorized local Trash; inaccessible rows are never disclosed.
 for(const kind of ['task','ticket','rfi'] as const){
  const table=tables[kind];
  const rows=await tx.select().from(table).where(sql`EXISTS(SELECT 1 FROM crm_work_trash w WHERE w.object_kind=${kind} AND w.object_id=${table.id} AND w.restored_at IS NULL)`).orderBy(table.id);
  for(const row of rows){try{await validateLinks(tx,row,p,'production',true);if(p.role==='agent'&&kind!=='task'&&!row.contactId)continue;
    const intent={kind,operation:'restore' as const,items:[{id:row.id,expectedFence:row.authorityFence}],reason:'Review local restoration',expectedActorId:p.id,expectedAccountVersion:p.accountVersion};
    const view=await inspect(tx,actor,intent);if(!view.snapshots[0])continue;
    const state=view.snapshots[0].trash;items.push({kind,id:row.id,label:(row as any).title??(row as any).subject,authorityFence:row.authorityFence,status:row.status,trashedAt:state.trashed_at,reason:state.reason,restorable:!view.blocked});
   }catch(e){if(!(e instanceof WorkCommandError))throw e;}}
 }return {items,providerEffects:false};
});}
