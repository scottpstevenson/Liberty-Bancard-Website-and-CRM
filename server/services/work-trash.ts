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
export async function listWorkTrash(actor:WorkActor,options:{limit?:number;after?:string;kind?:'task'|'ticket'|'rfi';q?:string}={}){return db.transaction(async tx=>{
 const p=await operationsPrincipal(tx,actor),limit=options.limit??50;
 const [afterKind,afterId]=(options.after??'rfi:0').split(':'),agent=p.role==='agent';
 const contact=(id:ReturnType<typeof sql>)=>sql`EXISTS(SELECT 1 FROM contacts trash_contact WHERE trash_contact.id=${id} AND trash_contact.archived_at IS NULL AND trash_contact.record_class='production' AND (${!agent} OR lower(btrim(trash_contact.assigned_to))=lower(btrim(${p.email}::text))))`;
 const parts=(['rfi','task','ticket'] as const).map(kind=>{
  const table=tables[kind],name=kind==='rfi'?'rfis':kind==='task'?'tasks':'tickets',r=sql.raw(name);
  const label=sql.raw(name+'.'+(kind==='task'?'title':'subject'));
  const authority=kind==='task'?taskReadPredicate({actor:{role:p.role??undefined,email:p.email},asOf:new Date(),timezone:'UTC',includeDeletedForCommand:true}):sql`
   ((${r}.contact_id IS NULL AND ${!agent}) OR ${contact(sql`${r}.contact_id`)})
   ${kind==='rfi'?sql`AND (${r}.deal_id IS NULL OR EXISTS(SELECT 1 FROM deals trash_deal WHERE trash_deal.id=${r}.deal_id AND trash_deal.archived_at IS NULL AND trash_deal.record_class='production'
    AND (${!agent} OR lower(btrim(trash_deal.owner))=lower(btrim(${p.email}::text))) AND (${r}.contact_id IS NULL OR trash_deal.contact_id=${r}.contact_id) AND (trash_deal.contact_id IS NULL OR ${contact(sql`trash_deal.contact_id`)})))`:sql``}`;
  return sql`(SELECT ${kind}::text kind,${r}.id,${label} label,${r}.authority_fence AS "authorityFence",${r}.status,w.trashed_at AS "trashedAt",w.reason,
   coalesce(nullif(btrim(concat_ws(' ',u.first_name,u.last_name)),''),u.email,'Unavailable user') AS "deletedBy"
   FROM ${table} JOIN crm_work_trash w ON w.object_kind=${kind} AND w.object_id=${r}.id AND w.restored_at IS NULL LEFT JOIN users u ON u.id=w.trashed_by
   WHERE ${!options.kind||options.kind===kind} AND (${kind}::text,${r}.id)>(${afterKind}::text,${Number(afterId)}::integer) AND ${authority}
    AND strpos(lower(concat_ws(' ',${label},${r}.id::text)),lower(${options.q??''}::text))>0
   ORDER BY ${r}.id LIMIT ${limit+1})`;
 });
 const rows=(await tx.execute(sql`SELECT * FROM (${sql.join(parts,sql` UNION ALL `)}) visible ORDER BY kind,id LIMIT ${limit+1}`)).rows;
 const items=rows.slice(0,limit),last=items.at(-1);
 return {items,next:rows.length>limit&&last?last.kind+':'+last.id:null,limit,providerEffects:false};
});}
