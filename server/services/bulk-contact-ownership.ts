/** The existing contact bulk Assign writer, composed by legacy and reviewed UI.
 * No GHL/provider ownership is changed and no child assignment is cascaded. */
import {sql} from 'drizzle-orm';
import {recordsCommand,recordRows,type RecordsTx} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import {resolveWorkAssignee,WorkCommandError,type WorkActor} from './work-item-command';
import {auditChange} from './audit-change';
export async function assignContactOwners(actor:WorkActor,b:{commandId:string;owner:string;items:Array<{id:number;owner:string|null;email:string|null;updatedAt:string|null}>},existingTx?:RecordsTx){
 return recordsCommand(actor,b.commandId,'contact_owner_review',b,async(tx,p)=>{
  const recipient=await resolveWorkAssignee(b.owner,tx);if(recipient.role!=='agent')throw new WorkCommandError('Choose an active sales agent for contact ownership',400);
  const items=[...b.items].sort((a,b)=>a.id-b.id);
  if(!items.length||items.length>200||new Set(items.map(r=>r.id)).size!==items.length)throw new WorkCommandError('Select up to 200 distinct contacts',400);
  const rows=recordRows(await tx.execute(sql`SELECT id,assigned_to,email,updated_at AT TIME ZONE 'UTC' AS authority_updated_at,lifecycle_version FROM contacts WHERE id IN(${sql.join(items.map(r=>sql`${r.id}`),sql`,`)}) AND ${revenuePredicateSql(p,'contact',{recordClass:'production'})} ORDER BY id FOR UPDATE`));
  if(rows.length!==items.length)throw new WorkCommandError('Contact selection unavailable',404);
  if(rows.some((r,i)=>r.assigned_to!==items[i].owner||r.email!==items[i].email||(r.authority_updated_at?new Date(r.authority_updated_at).toISOString():null)!==items[i].updatedAt))throw new WorkCommandError('Contact owner or identity changed. Review again; no contacts changed.',409);
  let changed=0;for(const row of rows)if(row.assigned_to!==recipient.email){
   await tx.execute(sql`UPDATE contacts SET assigned_to=${recipient.email},updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond'),lifecycle_version=lifecycle_version+1 WHERE id=${row.id}`);
   await auditChange({userId:p.id,action:'contact_bulk_assigned',entityType:'contact',entityId:row.id,before:{assignedTo:row.assigned_to},after:{assignedTo:recipient.email},details:{commandId:b.commandId,providerEffects:false,childOwnersRetained:true}},tx);changed++;
  }
  return {changed,unchanged:rows.length-changed,ids:items.map(r=>r.id),providerEffects:false};
 },true,existingTx);
}
